// A stand-in for Supabase, so the end-to-end tests need no account and no Docker.
// The database half is real: Postgres with our own migrations, called with the JWT's claims.
// The login half only imitates the Supabase Auth API, so also try the app against a real project.
import { createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDb, OWNER, runAs, STRANGER } from "./db.mts";
import { totp } from "./totp.mts";

const PORT = Number(process.env.FAKE_SUPABASE_PORT ?? 54399);
const BASE = `http://127.0.0.1:${PORT}`;
export const TEMPORARY_PASSWORD = "temporary-password-9f2k";

type Aal = "aal1" | "aal2";
type Factor = { id: string; friendly_name: string; status: "verified" | "unverified"; secret: string; created_at: string };
type User = { id: string; email: string; password: string; factors: Factor[] };
type Session = { id: string; userId: string; aal: Aal; refreshToken: string; factorId?: string };
type Claims = { sub: string; aal: Aal; session_id: string; exp: number };

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const signingKey = createPrivateKey(privateKey.export({ type: "pkcs8", format: "pem" }));
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "ES256", use: "sig", key_ops: ["verify"] };

let db: PGlite;
let users: User[];
let sessions: Session[];
let log: { method: string; path: string; body: string }[];
let files: Map<string, Buffer>; // what really lies in the storage bucket
let tickets: Map<string, { path: string; until: number }>;

async function reset() {
  await db?.close(); // each one holds a whole Postgres in memory
  db = await createTestDb();
  sessions = [];
  log = [];
  files = new Map();
  tickets = new Map();
  users = [OWNER, STRANGER].map((user) => ({ ...user, password: TEMPORARY_PASSWORD, factors: [] }));
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function accessToken(session: Session, user: User) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "ES256", typ: "JWT", kid: jwk.kid })}.${b64({
    iss: `${BASE}/auth/v1`,
    sub: user.id,
    aud: "authenticated",
    role: "authenticated",
    email: user.email,
    aal: session.aal,
    session_id: session.id,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = sign("sha256", Buffer.from(body), { key: signingKey, dsaEncoding: "ieee-p1363" });
  return `${body}.${signature.toString("base64url")}`;
}

const publicUser = (user: User) => ({
  id: user.id,
  aud: "authenticated",
  role: "authenticated",
  email: user.email,
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
  factors: user.factors.map(({ id, friendly_name, status, created_at }) => ({
    id,
    friendly_name,
    status,
    created_at,
    updated_at: created_at,
    factor_type: "totp",
  })),
});

const sessionBody = (session: Session, user: User) => ({
  access_token: accessToken(session, user),
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  refresh_token: session.refreshToken,
  user: publicUser(user),
});

type Reply = [status: number, body?: unknown];
const authError = (status: number, code: string, msg = code): Reply => [status, { code: status, error_code: code, msg }];

function caller(request: IncomingMessage) {
  const token = request.headers.authorization?.replace("Bearer ", "") ?? "";
  const [, payload] = token.split(".");
  if (!payload) return null;
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as Claims;
  const session = sessions.find((item) => item.id === claims.session_id);
  const user = users.find((item) => item.id === claims.sub);
  return session && user ? { claims, session, user } : null;
}

function base32Secret() {
  return Array.from(randomBytes(32), (byte) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[byte & 31]).join("");
}

async function auth(path: string, url: URL, request: IncomingMessage, body: Record<string, string>): Promise<Reply> {
  const { method } = request;
  if (path === "/.well-known/jwks.json") return [200, { keys: [jwk] }];
  if (path === "/settings") return [200, { disable_signup: true, external: { email: true } }];
  if (path === "/signup") return authError(422, "signup_disabled", "Signups not allowed for this instance");

  if (path === "/token" && url.searchParams.get("grant_type") === "password") {
    const user = users.find((item) => item.email === body.email && item.password === body.password);
    if (!user) return authError(400, "invalid_credentials", "Invalid login credentials");
    const session: Session = { id: randomUUID(), userId: user.id, aal: "aal1", refreshToken: randomUUID() };
    sessions.push(session);
    return [200, sessionBody(session, user)];
  }
  if (path === "/token") {
    const session = sessions.find((item) => item.refreshToken === body.refresh_token);
    if (!session) return authError(400, "refresh_token_not_found");
    session.refreshToken = randomUUID();
    return [200, sessionBody(session, users.find((item) => item.id === session.userId)!)];
  }

  const who = caller(request);
  if (!who) return authError(403, "session_not_found");
  const { session, user } = who;
  const needsAal2 = user.factors.some((factor) => factor.status === "verified") && session.aal !== "aal2";

  if (path === "/user" && method === "GET") return [200, publicUser(user)];
  if (path === "/user" && method === "PUT") {
    if (needsAal2) return authError(401, "insufficient_aal");
    if (body.password === user.password) return authError(422, "same_password");
    user.password = body.password;
    return [200, publicUser(user)];
  }
  if (path === "/logout") {
    const others = url.searchParams.get("scope") === "others";
    sessions = sessions.filter((item) => (others ? item === session || item.userId !== user.id : item !== session));
    return [204];
  }
  if (path === "/factors" && method === "POST") {
    if (needsAal2) return authError(403, "insufficient_aal");
    if (user.factors.some((factor) => factor.friendly_name === body.friendly_name)) {
      return authError(422, "mfa_factor_name_conflict");
    }
    const factor: Factor = {
      id: randomUUID(),
      friendly_name: body.friendly_name,
      status: "unverified",
      secret: base32Secret(),
      created_at: new Date().toISOString(),
    };
    user.factors.push(factor);
    const uri = `otpauth://totp/${encodeURIComponent(body.issuer)}:${user.email}?secret=${factor.secret}&issuer=${encodeURIComponent(body.issuer)}`;
    // Not a readable QR code, only something of the right shape.
    const cells = Array.from(randomBytes(625), (byte, i) =>
      byte & 1 ? `<rect x="${i % 25}" y="${Math.floor(i / 25)}" width="1" height="1"/>` : "",
    ).join("");
    const qr_code = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25">${cells}</svg>`;
    return [200, { id: factor.id, type: "totp", friendly_name: factor.friendly_name, totp: { qr_code, secret: factor.secret, uri } }];
  }

  const [, , factorId, action] = path.split("/");
  const factor = user.factors.find((item) => item.id === factorId);
  if (!factor) return authError(404, "mfa_factor_not_found");
  if (method === "DELETE") {
    if (factor.status === "verified" && session.aal !== "aal2") return authError(403, "insufficient_aal");
    user.factors = user.factors.filter((item) => item !== factor);
    // Like the real one: a session that was opened with this authenticator needs a code again.
    for (const item of sessions) if (item.factorId === factor.id) Object.assign(item, { aal: "aal1", factorId: undefined });
    return [200, { id: factor.id }];
  }
  if (action === "challenge") {
    return [200, { id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 }];
  }
  if (action === "verify") {
    const valid = [-30_000, 0, 30_000].some((shift) => totp(factor.secret, Date.now() + shift) === body.code);
    if (!valid) return authError(422, "mfa_verification_failed", "Invalid TOTP code entered");
    factor.status = "verified";
    session.aal = "aal2";
    session.factorId = factor.id;
    return [200, sessionBody(session, user)];
  }
  return authError(404, "not_found");
}

/** The part of PostgREST that the app uses: filters, order, limit, insert, upsert, update, delete, rpc. */
async function rest(path: string, url: URL, request: IncomingMessage, body: unknown): Promise<Reply> {
  const who = caller(request);
  const role = who ? ({ role: "authenticated", ...who.claims } as const) : ({ role: "anon" } as const);
  const name = (text: string) => {
    if (!/^[a-z0-9_]+$/.test(text)) throw new Error(`bad name: ${text}`);
    return `"${text}"`;
  };
  const params: unknown[] = [];
  const bind = (value: unknown) => {
    const isJson = typeof value === "object" && value !== null && !Array.isArray(value);
    params.push(isJson ? JSON.stringify(value) : value);
    return `$${params.length}`;
  };

  // PostgREST lets the database write the JSON, so dates and big numbers look exactly as they will live.
  const asJson = (sql: string) => `select coalesce(json_agg(result), '[]') as rows from (${sql}) result`;
  type Json = { rows: Record<string, unknown>[] };

  const rows = await runAs(db, role, async (tx) => {
    if (path.startsWith("/rpc/")) {
      const args = Object.entries(body as object).map(([key, value]) => `${name(key)} => ${bind(value)}`);
      const call = `public.${name(path.slice(5))}(${args})`;
      const { rows: found } = await tx.query<{ proretset: boolean; nothing: boolean }>(
        "select proretset, prorettype = 'void'::regtype as nothing from pg_proc where pronamespace = 'public'::regnamespace and proname = $1",
        [path.slice(5)],
      );
      // A function that returns a table gives rows. Any other gives its one value, without a wrapper.
      if (found[0]?.proretset) return (await tx.query<Json>(asJson(`select * from ${call}`), params)).rows[0].rows;
      const { rows: [{ value }] } = await tx.query<{ value: unknown }>(`select ${call} as value`, params);
      return found[0]?.nothing ? null : value;
    }

    const table = `public.${name(path.slice(1))}`;
    const jsonColumns = new Set(
      (
        await tx.query<{ column_name: string }>(
          "select attname as column_name from pg_attribute where attrelid = $1::regclass and atttypid = 'jsonb'::regtype",
          [table],
        )
      ).rows.map((row) => row.column_name),
    );
    const bindColumn = (column: string, value: unknown) =>
      bind(jsonColumns.has(column) && value !== null ? JSON.stringify(value) : value);

    const reserved = ["select", "order", "limit", "offset", "on_conflict", "columns"];
    const conditions = [...url.searchParams]
      .filter(([key]) => !reserved.includes(key))
      .map(([key, filter]) => {
        const [, not, operator, value] = /^(not\.)?(eq|gte|gt|lte|lt|is|in)\.(.*)$/.exec(filter)!;
        const column = name(key);
        const test =
          operator === "is"
            ? `${column} is ${value === "null" ? "null" : "true"}`
            : operator === "in"
              ? `${column} in (${value.slice(1, -1).split(",").map((item) => bind(item.replaceAll('"', "")))})`
              : `${column} ${{ eq: "=", gte: ">=", gt: ">", lte: "<=", lt: "<" }[operator]} ${bind(value)}`;
        return not ? `not (${test})` : test;
      });
    const where = () => (conditions.length ? ` where ${conditions.join(" and ")}` : "");

    if (request.method === "GET") {
      const columns = (url.searchParams.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : name(c)));
      const order = url.searchParams
        .get("order")
        ?.split(",")
        .map((part) => {
          const [column, direction, nulls] = part.split(".");
          return `${name(column)} ${direction === "desc" ? "desc" : "asc"}${nulls ? ` nulls ${nulls.replace("nulls", "")}` : ""}`;
        });
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const sql = `select ${columns} from ${table}${where()}${order ? ` order by ${order}` : ""} limit ${limit} offset ${offset}`;
      return (await tx.query<Json>(asJson(sql), params)).rows[0].rows;
    }
    if (request.method === "DELETE") {
      if (!conditions.length) throw new Error("delete without a filter");
      await tx.query(`delete from ${table}${where()}`, params);
      return [];
    }
    if (request.method === "PATCH") {
      if (!conditions.length) throw new Error("update without a filter");
      const changes = Object.entries(body as object).map(([key, value]) => `${name(key)} = ${bindColumn(key, value)}`);
      const returning = url.searchParams.get("select")?.split(",").map(name);
      const sql = `update ${table} set ${changes}${where()}${returning ? ` returning ${returning}` : ""}`;
      return (await tx.query<Record<string, unknown>>(sql, params)).rows;
    }

    const items = (Array.isArray(body) ? body : [body]) as Record<string, unknown>[];
    const keys = Object.keys(items[0]);
    const values = items.map((item) => `(${keys.map((key) => bindColumn(key, item[key]))})`);
    const conflict = url.searchParams.get("on_conflict")?.split(",").map(name);
    const merge = conflict && ` on conflict (${conflict}) do update set ${keys.map((key) => `${name(key)} = excluded.${name(key)}`)}`;
    await tx.query(`insert into ${table} (${keys.map(name)}) values ${values}${merge ?? ""}`, params);
    return [];
  });

  if (!Array.isArray(rows)) return rows === null ? [204] : [200, rows];
  if (!request.headers.accept?.includes("vnd.pgrst.object")) return [200, rows];
  if (rows.length === 1) return [200, rows[0]];
  return [406, { code: "PGRST116", message: "not one row", details: `The result contains ${rows.length} rows`, hint: null }];
}

/** Storage: signed addresses in and out, with our own policy on storage.objects deciding who gets one. */
async function storage(path: string, url: URL, request: IncomingMessage, raw: Buffer): Promise<Reply | Buffer> {
  const { method } = request;
  const who = caller(request);
  const role = who ? ({ role: "authenticated", ...who.claims } as const) : ({ role: "anon" } as const);
  const ticket = (file: string, seconds: number) => {
    const token = randomUUID();
    tickets.set(token, { path: file, until: Date.now() + seconds * 1000 });
    return token;
  };
  const valid = (file: string) => {
    const found = tickets.get(url.searchParams.get("token") ?? "");
    return found?.path === file && found.until > Date.now();
  };
  const visible = (file: string) =>
    runAs(db, role, async (tx) => (await tx.query("select 1 from storage.objects where name = $1", [file])).rows.length > 0);
  const missing: Reply = [404, { statusCode: "404", error: "not_found", message: "Object not found" }];
  const after = (prefix: string) => decodeURIComponent(path.slice(prefix.length));

  const upload = "/object/upload/sign/documents/";
  if (path.startsWith(upload) && method === "POST") {
    const file = after(upload);
    // The insert policy decides. The row appears for real when the file arrives.
    await runAs(db, role, async (tx) => {
      await tx.query("insert into storage.objects (bucket_id, name) values ('documents', $1)", [file]);
      await tx.rollback();
    });
    return [200, { url: `/object/upload/sign/documents/${file}?token=${ticket(file, 7200)}` }];
  }
  if (path.startsWith(upload) && method === "PUT") {
    const file = after(upload);
    if (!valid(file)) return [400, { statusCode: "400", error: "InvalidJWT", message: "invalid token" }];
    const form = await new Response(new Uint8Array(raw), { headers: { "content-type": request.headers["content-type"]! } }).formData();
    const body = Buffer.from(await (form.get("") as File).arrayBuffer());
    if (body.length > 21 * 1024 * 1024) return [413, { statusCode: "413", error: "Payload too large", message: "too large" }];
    files.set(file, body);
    await db.query("delete from storage.objects where name = $1", [file]);
    await db.query("insert into storage.objects (bucket_id, name) values ('documents', $1)", [file]);
    return [200, { Key: `documents/${file}` }];
  }

  const sign = "/object/sign/documents/";
  if (path.startsWith(sign) && method === "POST") {
    const file = after(sign);
    if (!(await visible(file))) return missing;
    const { expiresIn } = JSON.parse(raw.toString()) as { expiresIn: number };
    return [200, { signedURL: `/object/sign/documents/${file}?token=${ticket(file, expiresIn)}` }];
  }
  if (path.startsWith(sign) && method === "GET") {
    return valid(after(sign)) && files.has(after(sign)) ? files.get(after(sign))! : missing;
  }

  const info = "/object/info/documents/";
  if (path.startsWith(info)) {
    const file = after(info);
    return (await visible(file)) ? [200, { name: file, size: files.get(file)!.length }] : missing;
  }
  if (path === "/object/documents" && method === "DELETE") {
    const { prefixes } = JSON.parse(raw.toString()) as { prefixes: string[] };
    for (const file of prefixes) {
      const gone = await runAs(db, role, async (tx) =>
        (await tx.query("delete from storage.objects where name = $1 returning name", [file])).rows.length > 0,
      );
      if (gone) files.delete(file);
    }
    return [200, []];
  }
  return missing;
}

await reset();
createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks);
  const url = new URL(request.url!, BASE);
  // Storage answers pages on any site; what protects a file is its signed address.
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("access-control-allow-headers", "apikey, x-upsert, content-type");
  response.setHeader("access-control-allow-methods", "GET, PUT, POST, DELETE");
  if (request.method === "OPTIONS") return void response.writeHead(204).end();

  let reply: Reply;
  try {
    if (url.pathname.startsWith("/storage/v1")) {
      const answer = await storage(url.pathname.slice(11), url, request, raw);
      if (Buffer.isBuffer(answer)) return void response.writeHead(200).end(answer);
      response.writeHead(answer[0], { "content-type": "application/json" });
      return void response.end(JSON.stringify(answer[1]));
    }
    const text = raw.toString();
    const body = text ? JSON.parse(text) : {};
    if (url.pathname === "/test/reset") {
      await reset();
      reply = [204];
    } else if (url.pathname === "/test/log") {
      reply = [200, log];
    } else if (url.pathname === "/test/dump") {
      const tables = await Promise.all(["settings", "vault_keys", "vault_items", "documents", "transactions", "notes", "activity_log"].map((t) => db.query(`select * from public.${t}`)));
      reply = [200, tables.map((t) => t.rows)];
    } else if (url.pathname === "/test/files") {
      reply = [200, [...files].map(([path, body]) => ({ path, size: body.length, base64: body.subarray(0, 4096).toString("base64") }))];
    } else if (url.pathname === "/test/sql") {
      reply = [200, (await db.query(body.sql)).rows]; // lets a test move time or damage a row
    } else {
      log.push({ method: request.method!, path: url.pathname, body: text });
      reply = url.pathname.startsWith("/auth/v1")
        ? await auth(url.pathname.slice(8), url, request, body)
        : await rest(url.pathname.slice(8), url, request, body);
    }
  } catch (error) {
    const { code = "XX000", message } = error as { code?: string; message: string };
    reply = [code === "42501" ? 403 : 400, { code, message, details: null, hint: null }];
  }
  response.writeHead(reply[0], { "content-type": "application/json" });
  response.end(reply[1] === undefined ? undefined : JSON.stringify(reply[1]));
}).listen(PORT, "127.0.0.1", () => console.log(`Fake Supabase on ${BASE}`));
