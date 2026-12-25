// Token session bertanda tangan HMAC, dipakai bersama oleh Express dan Worker.
import crypto from "node:crypto";

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** Bandingkan dua string rahasia tanpa membocorkan selisih waktu. */
export function safeEqual(left, right) {
  const a = crypto.createHash("sha256").update(String(left ?? "")).digest();
  const b = crypto.createHash("sha256").update(String(right ?? "")).digest();
  return crypto.timingSafeEqual(a, b);
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(secret, content) {
  return crypto.createHmac("sha256", secret).update(content).digest("base64url");
}

export function createSessionToken(secret, user, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: user.email,
    name: user.name,
    email: user.email,
    picture: user.picture ?? "",
    role: user.role ?? "member",
    isTrusted: user.role === "admin" ? false : Boolean(user.isTrusted),
    iat: nowSeconds,
    exp: nowSeconds + SESSION_MAX_AGE_SECONDS,
  });
  return `${header}.${payload}.${sign(secret, `${header}.${payload}`)}`;
}

/** Kembalikan isi session, atau null bila tidak sah atau kedaluwarsa. */
export function readSessionToken(secret, token, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!secret || !token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  if (!safeEqual(signature, sign(secret, `${header}.${payload}`))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString());
    // Token lama belum punya exp, jadi umurnya dihitung dari iat.
    const expiresAt = Number(session.exp ?? session.iat + SESSION_MAX_AGE_SECONDS);
    if (!Number.isFinite(expiresAt) || nowSeconds >= expiresAt) return null;
    return session;
  } catch {
    return null;
  }
}

// ── Session admin ─────────────────────────────────
export const ADMIN_SESSION_MAX_AGE_SECONDS = 24 * 60 * 60;

// Kuncinya ikut ADMIN_TOKEN: mengganti token langsung mematikan semua session admin.
function adminSessionKey(secret, adminToken) {
  return crypto.createHmac("sha256", adminToken).update(`admin-session:${secret ?? ""}`).digest("hex");
}

export function createAdminSession(secret, adminToken, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    jti: crypto.randomUUID(),
    iat: nowSeconds,
    exp: nowSeconds + ADMIN_SESSION_MAX_AGE_SECONDS,
  });
  const signature = sign(adminSessionKey(secret, adminToken), `${header}.${payload}`);
  return `${header}.${payload}.${signature}`;
}

export function readAdminSession(secret, adminToken, token) {
  return adminToken ? readSessionToken(adminSessionKey(secret, adminToken), token) : null;
}

/** Yang disimpan saat logout hanya sidik jarinya, bukan token yang masih bisa dipakai. */
export function sessionFingerprint(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/** Kapan token berhenti berlaku, untuk membersihkan catatan logout. */
export function sessionExpiry(session) {
  return new Date(Number(session.exp ?? session.iat + SESSION_MAX_AGE_SECONDS) * 1000);
}
