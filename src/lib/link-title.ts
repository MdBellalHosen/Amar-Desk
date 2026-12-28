import "server-only";
import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

// Reads the title of a web page for a bookmark. The server makes this request, so it must never be
// turned against the server's own network: only public addresses and the usual web ports are allowed,
// checked again at every redirect, and checked on the address that is really connected to.

const PRIVATE = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // also where cloud servers keep their own secrets
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  PRIVATE.addSubnet(network, bits, "ipv4");
}
for (const [network, bits] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  PRIVATE.addSubnet(network, bits, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  return family !== 0 && !PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4");
}

/** Tests let their own local server through. The app itself never passes this. */
type Rules = { address: (address: string) => boolean; port: (port: string) => boolean };
const PUBLIC_ONLY: Rules = { address: isPublicAddress, port: (port) => port === "" };

const TIME_MS = 6000;
const MAX_REDIRECTS = 4;
const MAX_BYTES = 512 * 1024;

/** The title, or null when there is none to be had. Never throws: a bookmark is saved either way. */
export async function fetchTitle(address: string, rules: Rules = PUBLIC_ONLY): Promise<string | null> {
  const signal = AbortSignal.timeout(TIME_MS);
  try {
    let url = new URL(address);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const answer = await read(url, rules, signal);
      if ("title" in answer) return answer.title;
      url = new URL(answer.redirect, url);
    }
  } catch {
    // Not reachable, too slow, or not allowed.
  }
  return null;
}

type Answer = { title: string | null } | { redirect: string };

function read(url: URL, rules: Rules, signal: AbortSignal): Promise<Answer> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const allowed =
    /^https?:$/.test(url.protocol) && !url.username && rules.port(url.port) && (isIP(host) === 0 || rules.address(host));
  if (!allowed) return Promise.reject(new Error("This address is not allowed"));

  // The connection uses exactly the addresses that were checked here, so a name cannot change its answer in between.
  const checkedLookup: LookupFunction = (hostname, options, done) => {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return done(error, "", 0);
      if (addresses.length === 0 || !addresses.every((item) => rules.address(item.address))) {
        return done(new Error("This address is not allowed"), "", 0);
      }
      if (options.all) done(null, addresses);
      else done(null, addresses[0].address, addresses[0].family);
    });
  };

  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        lookup: checkedLookup,
        signal,
        agent: false,
        headers: {
          accept: "text/html,application/xhtml+xml",
          "accept-encoding": "identity",
          "accept-language": "bn,en;q=0.8",
          "user-agent": "Mozilla/5.0 (compatible; AmarDesk)",
        },
      },
      (response) => {
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          response.destroy();
          return resolve({ redirect: headers.location });
        }
        const type = headers["content-type"] ?? "";
        if (statusCode !== 200 || !/html/i.test(type)) {
          response.destroy();
          return resolve({ title: null });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () => {
          response.destroy();
          resolve({ title: readTitle(Buffer.concat(chunks), /charset=["']?([\w-]+)/i.exec(type)?.[1]) });
        };
        response.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= MAX_BYTES || chunk.includes("</head>")) finish();
        });
        response.on("end", finish);
        response.on("error", reject);
      },
    );
    request.on("error", reject);
    request.end();
  });
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };

const decodeEntities = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : Number.parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** <title> first, then og:title. The result is only ever shown as plain text. */
export function readTitle(page: Uint8Array, charset?: string): string | null {
  const plain = new TextDecoder("latin1").decode(page.subarray(0, 4096));
  const encoding = charset ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(plain)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(encoding).decode(page);
  } catch {
    html = new TextDecoder().decode(page); // an encoding that does not exist
  }
  const og = /<meta[^>]+property=["']og:title["'][^>]*>/i.exec(html)?.[0];
  const candidates = [/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1], og && /content=(["'])(.*?)\1/is.exec(og)?.[2]];
  for (const text of candidates) {
    const clean = decodeEntities(text ?? "").replace(/\s+/g, " ").trim();
    if (clean) return [...clean].slice(0, 200).join("");
  }
  return null;
}
