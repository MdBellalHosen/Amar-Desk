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
type Session = { id: string; userId: string; aal: Aal; refreshToken: string };
type Claims = { sub: string; aal: Aal; session_id: string; exp: number };

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const signingKey = createPrivateKey(privateKey.export({ type: "pkcs8", format: "pem" }));
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key", alg: "ES256", use: "sig", key_ops: ["verify"] };

let db: PGlite;
let users: User[];
let sessions: Session[];
let log: { method: string; path: string; body: string }[];

async function reset() {
  db = await createTestDb();
  sessions = [];
  log = [];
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
    sessions = sessions.filter((item) => item !== session);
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
    return [200, sessionBody(session, user)];
  }
  return authError(404, "not_found");
}

/** Just enough of PostgREST for the calls the app makes. */
async function rest(path: string, url: URL, request: IncomingMessage, body: Record<string, unknown>): Promise<Reply> {
  const who = caller(request);
  const role = who ? ({ role: "authenticated", ...who.claims } as const) : ({ role: "anon" } as const);
  const name = (text: string) => {
    if (!/^[a-z_]+$/.test(text)) throw new Error("bad name");
    return `"${text}"`;
  };
  const single = request.headers.accept?.includes("vnd.pgrst.object");
  const value = (input: unknown) => (typeof input === "object" && input ? JSON.stringify(input) : input);

  const rows = await runAs(db, role, async (tx) => {
    if (path.startsWith("/rpc/")) {
      const args = Object.keys(body).map((key, i) => `${name(key)} => $${i + 1}`);
      return (await tx.query(`select * from public.${name(path.slice(5))}(${args})`, Object.values(body).map(value))).rows;
    }
    const table = name(path.slice(1));
    if (request.method === "GET") {
      const columns = (url.searchParams.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : name(c)));
      return (await tx.query(`select ${columns} from public.${table}`)).rows;
    }
    const columns = Object.keys(body).map(name);
    const conflict = name(url.searchParams.get("on_conflict")!);
    await tx.query(
      `insert into public.${table} (${columns}) values (${columns.map((_, i) => `$${i + 1}`)})
       on conflict (${conflict}) do update set ${columns.map((c) => `${c} = excluded.${c}`)}`,
      Object.values(body).map(value),
    );
    return [];
  });
  return [200, single ? rows[0] : rows];
}

await reset();
createServer(async (request, response) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  const url = new URL(request.url!, BASE);
  let reply: Reply;
  try {
    const body = text ? JSON.parse(text) : {};
    if (url.pathname === "/test/reset") {
      await reset();
      reply = [204];
    } else if (url.pathname === "/test/log") {
      reply = [200, log];
    } else if (url.pathname === "/test/dump") {
      const tables = await Promise.all(["settings", "vault_keys", "tasks"].map((t) => db.query(`select * from public.${t}`)));
      reply = [200, tables.map((t) => t.rows)];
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
