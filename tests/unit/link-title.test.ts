import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchTitle, isPublicAddress, readTitle } from "@/lib/link-title";

const page = (html: string, charset?: string) => readTitle(new TextEncoder().encode(html), charset);

describe("Page-এর শিরোনাম (M19)", () => {
  it("title, না থাকলে og:title, আর চিহ্নগুলো ঠিক করে", () => {
    expect(page("<html><head><title>\n  বাংলা &amp; English &#8211; &#x2714; </title>")).toBe("বাংলা & English – ✔");
    expect(page(`<title> </title><meta property="og:title" content="It's &quot;here&quot;">`)).toBe(`It's "here"`);
    expect(page("<p>কিছু নেই</p>")).toBeNull();
    expect(page(`<title>${"অ".repeat(500)}</title>`)).toHaveLength(200);
  });

  it("পুরনো encoding-ও পড়ে, অচেনা হলে UTF-8 ধরে", () => {
    const latin = new Uint8Array([...'<meta charset="iso-8859-1"><title>caf'].map((c) => c.charCodeAt(0)).concat(0xe9, 60, 47, 116, 105, 116, 108, 101, 62));
    expect(readTitle(latin)).toBe("café");
    expect(page("<title>ঠিক</title>", "no-such-encoding")).toBe("ঠিক");
  });
});

describe("Server নিজের network-এ ঢোকে না", () => {
  let server: Server;
  let base: string;
  let asked: string[];
  beforeAll(async () => {
    server = createServer((request, response) => {
      asked.push(request.url!);
      if (request.url === "/loop") return void response.writeHead(302, { location: "/loop" }).end();
      if (request.url === "/away") return void response.writeHead(301, { location: "/page" }).end();
      if (request.url === "/inside") return void response.writeHead(302, { location: "http://169.254.169.254/latest" }).end();
      if (request.url === "/file") return void response.writeHead(200, { "content-type": "application/json" }).end("{}");
      if (request.url === "/endless") {
        response.writeHead(200, { "content-type": "text/html" });
        const more = setInterval(() => response.write("x".repeat(64 * 1024)), 1);
        response.on("close", () => clearInterval(more));
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<head><title>পাওয়া গেল</title></head>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("ভেতরের ঠিকানা চেনে", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.20.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:a00:1", "224.0.0.1", "255.255.255.255", "localhost", ""]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1111"]) expect(isPublicAddress(address), address).toBe(true);
  });

  it("সরাসরি, নাম দিয়ে বা অন্য port-এ, কোনোভাবেই ভেতরের server ডাকে না", async () => {
    asked = [];
    const port = base.split(":")[2];
    for (const address of [`${base}/page`, `http://localhost:${port}/page`, "http://localhost/", "http://127.1/", "http://2130706433/", "http://[::1]/", "file:///etc/passwd", "ftp://example.com/", "http://user:pass@8.8.8.8/"]) {
      expect(await fetchTitle(address), address).toBeNull();
    }
    const anyPort = { address: isPublicAddress, port: () => true };
    expect(await fetchTitle(`http://localhost:${port}/page`, anyPort)).toBeNull(); // the name is looked up, and its address refused
    expect(asked).toEqual([]);
  });

  it("অনুমতি থাকলে পড়ে, redirect মানে, কিন্তু redirect দিয়ে ভেতরে ঢোকা যায় না", async () => {
    asked = [];
    const local = { address: (address: string) => address === "127.0.0.1", port: () => true };
    expect(await fetchTitle(`${base}/away`, local)).toBe("পাওয়া গেল");
    expect(await fetchTitle(`${base}/file`, local)).toBeNull();
    expect(await fetchTitle(`${base}/inside`, local)).toBeNull();
    expect(await fetchTitle(`${base}/endless`, local)).toBeNull(); // stops after half a megabyte
    asked = [];
    expect(await fetchTitle(`${base}/loop`, local)).toBeNull();
    expect(asked).toHaveLength(5);
  });
});
