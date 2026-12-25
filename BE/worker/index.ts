// @ts-nocheck
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import crypto from "node:crypto";
import { z } from "zod";
import { createStore } from "../src/db.js";
import { isPlaceholderSecret, positiveNumber } from "../src/env.js";
import { PublicError } from "../src/errors.js";
import { INLINE_IMAGE_HEADERS, decodeInlineImage, linkInlineImage } from "../src/images.js";
import { adminReviews, adminSubmissions, publicPlaceDetail, publicPlaceSummary, publicReviews, publicSpeedTests, stripPrivate } from "../src/publicView.js";
import {
  haversineMeters,
  moderationSchema,
  parseBoolean,
  parseId,
  parseJson,
  parseLimit,
  parseOffset,
  parseSpeedTest,
  placeSubmissionSchema,
  reviewSchema,
  userUpdateSchema,
  wifiCredentialSchema,
  wifiRatingSchema,
} from "../src/requestSchemas.js";
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  createAdminSession,
  readAdminSession,
  readSessionToken,
  safeEqual,
  sessionExpiry,
  sessionFingerprint,
} from "../src/session.js";

type Env = {
  DB: D1Database;
  // Hanya "development" yang melonggarkan aturan. Kosong berarti production.
  ENVIRONMENT?: string;
  ADMIN_TOKEN?: string;
  SESSION_SECRET?: string;
  CORS_ORIGIN?: string;
  SPEEDTEST_MAX_DISTANCE_M?: string;
};

const app = new Hono<{ Bindings: Env }>();

const isProduction = (env: Env) => env.ENVIRONMENT !== "development";

/** Rahasia dari env. Nilai contoh dianggap belum diisi. */
function secret(value: string | undefined) {
  const cleaned = value?.trim();
  return cleaned && !isPlaceholderSecret(cleaned) ? cleaned : undefined;
}

// Batas per isolate. Untuk batas yang ketat, pakai Rate Limiting Rules di Cloudflare.
const hits = new Map<string, { count: number; reset: number }>();
const WINDOW_MS = 15 * 60 * 1000;
function overLimit(bucket: string, client: string, max: number) {
  const now = Date.now();
  if (hits.size > 10_000) {
    for (const [key, entry] of hits) if (now > entry.reset) hits.delete(key);
  }
  const key = `${bucket}:${client}`;
  const entry = hits.get(key);
  if (!entry || now > entry.reset) {
    hits.set(key, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

app.onError((error, c) => {
  if (error instanceof z.ZodError) {
    return c.json(
      { error: "Validation failed", details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) },
      400,
    );
  }
  if (error instanceof PublicError) return c.json({ error: error.message }, error.status);
  console.error(error);
  return c.json({ error: "Internal server error" }, 500);
});

app.use(secureHeaders());
app.use(async (c, next) => {
  const origin = c.req.header("origin") ?? "";
  const allowed = (c.env.CORS_ORIGIN ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const trusted = !isProduction(c.env) || allowed.includes(origin);
  if (origin && !trusted) return c.json({ error: "CORS origin not allowed" }, 403);
  if (origin) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Access-Control-Allow-Credentials", "true");
    c.header("Vary", "Origin");
  }
  if (c.req.method === "OPTIONS") {
    c.header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    c.header("Access-Control-Allow-Headers", "Content-Type,Authorization");
    return c.body(null, 204);
  }

  // cf-connecting-ip ditulis Cloudflare. X-Forwarded-For bisa diisi siapa saja.
  const client = c.req.header("cf-connecting-ip") ?? "unknown";
  const isWrite = c.req.method !== "GET" && c.req.method !== "HEAD";
  const isLogout = c.req.path === "/api/auth/logout";
  if (!isLogout && overLimit("all", client, 300)) return c.json({ error: "Too many requests" }, 429);
  if (isWrite && !isLogout && overLimit("write", client, 20)) return c.json({ error: "Too many submissions" }, 429);

  // CSRF: penulisan dari browser yang sudah login wajib membawa Origin.
  const hasSessionCookie = Boolean(getCookie(c, "session") || getCookie(c, "admin_session"));
  if (isWrite && isProduction(c.env) && !origin && hasSessionCookie) {
    return c.json({ error: "CSRF check failed" }, 403);
  }

  // Respons bisa berbeda per pengguna, jadi tidak boleh disimpan cache bersama.
  c.header("Cache-Control", "private, no-store");
  await next();
});
app.use(bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ error: "Kiriman terlalu besar" }, 413) }));

app.use(async (c, next) => {
  if (!c.env.DB) return c.json({ error: "Database belum dihubungkan" }, 503);
  const store = await createStore(c.env);
  c.set("store", store);

  const active = async (token, read) => {
    const session = token ? read(token) : null;
    return session && !(await store.isSessionRevoked(sessionFingerprint(token))) ? session : null;
  };
  const adminToken = secret(c.env.ADMIN_TOKEN);
  const sessionSecret = secret(c.env.SESSION_SECRET);
  c.set("session", await active(getCookie(c, "session"), (token) => readSessionToken(sessionSecret, token)));

  const authorization = c.req.header("authorization") ?? "";
  const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (bearer && adminToken && !safeEqual(bearer, adminToken) && tooManyAdminAttempts(c)) {
    return c.json({ error: "Terlalu banyak percobaan token admin, coba lagi nanti" }, 429);
  }
  c.set(
    "isAdmin",
    Boolean(adminToken) &&
      ((Boolean(bearer) && safeEqual(bearer, adminToken)) ||
        Boolean(await active(getCookie(c, "admin_session"), (token) => readAdminSession(sessionSecret, adminToken, token)))),
  );
  await next();
});

function tooManyAdminAttempts(c) {
  const client = c.req.header("cf-connecting-ip") ?? "unknown";
  return overLimit("admin", client, 10) || overLimit("admin", "all", 200);
}

/** Id dari URL, atau 404 untuk bentuk yang tidak wajar. */
function idParam(c, name = "id") {
  const id = parseId(c.req.param(name));
  if (id === null) throw new PublicError(404, "Not found");
  return id;
}

async function jsonBody(c) {
  const body = await c.req.json().catch(() => {
    throw new PublicError(400, "JSON tidak valid");
  });
  return body && typeof body === "object" ? body : {};
}

function requireUser(c) {
  const session = c.get("session");
  if (!session) throw new PublicError(401, "Login required");
  return session;
}

// Tempat yang belum disetujui hanya boleh dilihat admin.
async function visiblePlace(c) {
  const place = await c.get("store").getPlaceById(idParam(c), { isAuthenticated: Boolean(c.get("session")) });
  if (!place || (place.status !== "approved" && !c.get("isAdmin"))) throw new PublicError(404, "Place not found");
  return place;
}

app.get("/api/health", (c) =>
  c.json({ status: "ok", mode: c.get("store").mode, timestamp: new Date().toISOString() }));

// ── auth ──
app.get("/api/auth/me", (c) => {
  const user = c.get("session");
  if (!user) return c.json({ user: null });
  return c.json({ user: { name: user.name, email: user.email, picture: user.picture, role: user.role ?? "member", isTrusted: Boolean(user.isTrusted) } });
});

async function endSession(c, cookieName, session) {
  const token = getCookie(c, cookieName);
  if (token && session) await c.get("store").revokeSession(sessionFingerprint(token), sessionExpiry(session));
  deleteCookie(c, cookieName, { path: "/" });
  return c.json({ ok: true });
}
app.post("/api/auth/logout", (c) => endSession(c, "session", c.get("session")));
app.post("/api/admin/logout", (c) =>
  endSession(c, "admin_session", readAdminSession(secret(c.env.SESSION_SECRET), secret(c.env.ADMIN_TOKEN), getCookie(c, "admin_session"))));

app.post("/api/admin/login", async (c) => {
  const adminToken = secret(c.env.ADMIN_TOKEN);
  if (!adminToken) return c.json({ error: "Admin access is not configured" }, 503);
  const { token } = await jsonBody(c);
  if (!token || !safeEqual(token, adminToken)) {
    if (tooManyAdminAttempts(c)) return c.json({ error: "Terlalu banyak percobaan token admin, coba lagi nanti" }, 429);
    return c.json({ error: "Invalid admin token" }, 401);
  }
  setCookie(c, "admin_session", createAdminSession(secret(c.env.SESSION_SECRET), adminToken), {
    httpOnly: true,
    secure: isProduction(c.env),
    sameSite: "Lax",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
    path: "/",
  });
  return c.json({ message: "Admin session created" });
});

// ── tempat ──
app.get("/api/places", async (c) => {
  const query = c.req.query();
  const store = c.get("store");
  const result = await store.listPlaces({
    q: query.q,
    category: query.category,
    accessType: query.accessType,
    speed: query.speed,
    outlets: parseBoolean(query.outlets),
    open24: parseBoolean(query.open24),
    wifiAvailable: parseBoolean(query.wifi, true),
    status: c.get("isAdmin") ? query.status : "approved",
    limit: parseLimit(query.limit),
    offset: parseOffset(query.offset),
  });
  const isAuthenticated = Boolean(c.get("session"));
  return c.json({
    data: result.places.map((place) => publicPlaceSummary(place, { isAuthenticated })),
    meta: { source: store.mode, count: result.places.length, total: result.total },
  });
});

app.post("/api/places", async (c) => {
  const user = requireUser(c);
  const parsed = parseJson(placeSubmissionSchema, { ...(await jsonBody(c)), submitterName: user.name, submitterEmail: user.email });
  const submission = await c.get("store").createPlaceSubmission(parsed);
  return c.json({ data: publicPlaceSummary(submission, { isAuthenticated: true }), message: "Spot submitted for moderation" }, 201);
});

app.get("/api/places/:id", async (c) => {
  const place = await visiblePlace(c);
  return c.json({ data: publicPlaceDetail(place, { isAuthenticated: Boolean(c.get("session")) }), meta: { source: c.get("store").mode } });
});

function sendInlineImage(c, record) {
  const visible = record && (record.status === "approved" || c.get("isAdmin"));
  const image = visible ? decodeInlineImage(record.image_url) : null;
  if (!image) return c.json({ error: "Image not found" }, 404);
  return c.body(image.bytes, 200, { ...INLINE_IMAGE_HEADERS, "Content-Type": image.type });
}
app.get("/api/places/:id/image", async (c) => sendInlineImage(c, await c.get("store").getPlaceImage(idParam(c))));
app.get("/api/reviews/:id/image", async (c) => sendInlineImage(c, await c.get("store").getReviewImage(idParam(c))));

app.get("/api/places/:id/reviews", async (c) => {
  const place = await visiblePlace(c);
  const store = c.get("store");
  const result = await store.listReviews(place.id, { limit: parseLimit(c.req.query("limit"), 20), offset: parseOffset(c.req.query("offset")) });
  return c.json({ data: publicReviews(result.data), meta: { source: store.mode, total: result.total } });
});

app.post("/api/reviews", async (c) => {
  const user = requireUser(c);
  const parsed = reviewSchema.parse({ ...(await jsonBody(c)), authorName: user.name, authorEmail: user.email });
  const { review, updated } = await c.get("store").saveReview(parsed);
  return c.json({ data: publicReviews([review])[0], message: updated ? "Review updated" : "Review published" }, updated ? 200 : 201);
});

// ── WiFi ──
app.get("/api/places/:id/wifi", async (c) => {
  const place = await visiblePlace(c);
  const store = c.get("store");
  const result = await store.listWifiCredentials(place.id, {
    isAuthenticated: Boolean(c.get("session")),
    limit: parseLimit(c.req.query("limit"), 50),
    offset: parseOffset(c.req.query("offset")),
  });
  return c.json({ data: stripPrivate(result.data), meta: { source: store.mode, total: result.total } });
});

app.post("/api/places/:id/wifi", async (c) => {
  const user = requireUser(c);
  const placeId = idParam(c);
  const parsed = parseJson(wifiCredentialSchema, { ...(await jsonBody(c)), placeId });
  const cred = await c.get("store").createWifiCredential({ ...parsed, submittedByName: user.name, submittedByEmail: user.email });
  return c.json({ data: stripPrivate(cred), message: "WiFi submitted for moderation" }, 201);
});

app.post("/api/wifi/:credId/ratings", async (c) => {
  const user = requireUser(c);
  const parsed = parseJson(wifiRatingSchema, { ...(await jsonBody(c)), credentialId: idParam(c, "credId") });
  const rating = await c.get("store").rateWifiCredential(parsed.credentialId, { raterName: user.name, raterEmail: user.email, rating: parsed.rating, comment: parsed.comment });
  return c.json({ data: stripPrivate(rating), message: "Rating published" }, 201);
});

// ── speedtest ──
app.get("/api/places/:id/speedtest", async (c) => {
  const place = await visiblePlace(c);
  const store = c.get("store");
  const result = await store.listSpeedTests(place.id, { limit: parseLimit(c.req.query("limit"), 20), offset: parseOffset(c.req.query("offset")) });
  return c.json({
    data: publicSpeedTests(result.data, { isHype: Boolean(place.is_hype), isAuthenticated: Boolean(c.get("session")) }),
    meta: { source: store.mode, total: result.total, stats: result.stats },
  });
});

app.post("/api/places/:id/speedtest", async (c) => {
  const user = requireUser(c);
  const placeId = idParam(c);
  const parsed = parseSpeedTest(await jsonBody(c));
  const store = c.get("store");
  const place = await store.getPlaceById(placeId, { isAuthenticated: true });
  if (place?.status !== "approved") return c.json({ error: "Place not found" }, 404);
  if (place.latitude == null || place.longitude == null) return c.json({ error: "Koordinat tempat belum diatur, speedtest diblok. Hubungi admin." }, 403);

  const creds = await store.listWifiCredentials(placeId, { isAuthenticated: true, limit: 100 });
  let ssids = creds.data.map((cred) => cred.ssid).filter(Boolean);
  if (!ssids.length && place.wifi_ssid) ssids = [place.wifi_ssid];
  if (!ssids.length) return c.json({ error: "Tempat ini belum punya SSID terverifikasi, speedtest diblok. Admin perlu approve SSID dulu." }, 403);
  if (!ssids.includes(parsed.claimedSsid)) return c.json({ error: `SSID tidak terdaftar untuk lokasi ini. Pilih salah satu: ${ssids.join(", ")}` }, 403);

  const maxDistance = positiveNumber(c.env.SPEEDTEST_MAX_DISTANCE_M, 150);
  if (parsed.accuracyM != null && parsed.accuracyM > maxDistance) {
    return c.json({ error: `Lokasi kurang akurat (±${Math.round(parsed.accuracyM)}m). Aktifkan GPS atau pindah ke dekat jendela, lalu coba lagi.` }, 403);
  }
  const distance = Math.round(haversineMeters(Number(place.latitude), Number(place.longitude), parsed.userLatitude, parsed.userLongitude));
  if (!(distance <= maxDistance)) {
    return c.json({ error: `Di luar jangkauan (${distance}m > ${maxDistance}m). Mendekat ke lokasi untuk speedtest.`, distance, maxDistance }, 403);
  }

  const ip = c.req.header("cf-connecting-ip");
  const ipHash = ip ? crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16) : null;
  const tester = { testerName: user.name, testerEmail: user.email, ipHash };
  const record = await store.createSpeedTest({ ...parsed, placeId, testedByName: user.name, testedByEmail: user.email, distanceM: distance }, tester);
  return c.json({ data: stripPrivate(record), message: "Speedtest tercatat" }, 201);
});

// ── admin ──
app.use("/api/admin/*", async (c, next) => {
  if (!secret(c.env.ADMIN_TOKEN)) return c.json({ error: "Admin access is not configured" }, 503);
  if (!c.get("isAdmin")) return c.json({ error: "Unauthorized" }, 401);
  await next();
});

app.get("/api/admin/submissions", async (c) => {
  const store = c.get("store");
  return c.json({ data: adminSubmissions(await store.listAdminSubmissions()), meta: { source: store.mode } });
});
app.patch("/api/admin/submissions/:id", async (c) => {
  const { status } = moderationSchema.parse(await jsonBody(c));
  const updated = await c.get("store").updateSubmissionStatus(idParam(c), status);
  if (!updated) return c.json({ error: "Submission not found" }, 404);
  return c.json({ data: linkInlineImage(updated, "/api/places"), message: `Submission ${status}` });
});
app.get("/api/admin/wifi", async (c) => {
  const store = c.get("store");
  return c.json({ data: await store.listAdminWifiCredentials(), meta: { source: store.mode } });
});
app.patch("/api/admin/wifi/:id", async (c) => {
  const { status } = moderationSchema.parse(await jsonBody(c));
  const updated = await c.get("store").updateWifiCredentialStatus(idParam(c), status);
  if (!updated) return c.json({ error: "Credential not found" }, 404);
  return c.json({ data: updated, message: `WiFi ${status}` });
});
app.get("/api/admin/reviews", async (c) => {
  const store = c.get("store");
  const result = await store.listAdminReviews({ limit: parseLimit(c.req.query("limit"), 50), offset: parseOffset(c.req.query("offset")) });
  return c.json({ data: adminReviews(result.data), meta: { source: store.mode, total: result.total } });
});
app.delete("/api/admin/reviews/:id", async (c) => {
  const id = idParam(c);
  const placeId = await c.get("store").deleteReview(id);
  if (!placeId) return c.json({ error: "Review not found" }, 404);
  return c.json({ data: { id, place_id: placeId }, message: "Review deleted" });
});
app.get("/api/admin/users", async (c) => {
  const store = c.get("store");
  return c.json({ data: await store.listUsers(), meta: { source: store.mode } });
});
app.patch("/api/admin/users/:id", async (c) => {
  const parsed = userUpdateSchema.parse(await jsonBody(c));
  const updated = await c.get("store").updateUser(idParam(c), parsed);
  if (!updated) return c.json({ error: "User not found" }, 404);
  return c.json({ data: updated, message: "User updated" });
});

app.all("*", (c) => c.json({ error: "Not found" }, 404));

export default app;
