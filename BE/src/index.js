import cookieParser from "cookie-parser";
import cors from "cors";
import crypto from "node:crypto";
import dotenv from "dotenv";
import express from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { isIP } from "node:net";
import helmet from "helmet";
import { OAuth2Client } from "google-auth-library";
import { z } from "zod";
import { createStore } from "./db.js";
import { PublicError } from "./errors.js";
import { checkEnv, positiveNumber } from "./env.js";
import { createGooglePlaces } from "./googlePlaces.js";
import { INLINE_IMAGE_HEADERS, decodeInlineImage, linkInlineImage } from "./images.js";
import {
  adminReviews,
  adminSubmissions,
  publicPlaceDetail,
  publicPlaceSummary,
  publicReviews,
  publicSpeedTests,
  stripPrivate,
} from "./publicView.js";
import {
  googlePlaceSchema,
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
} from "./requestSchemas.js";
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  createAdminSession,
  createSessionToken,
  readAdminSession,
  readSessionToken,
  safeEqual,
  sessionExpiry,
  sessionFingerprint,
} from "./session.js";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";

const envCheck = checkEnv(process.env);
if (envCheck.warnings.length) console.warn("[env]", envCheck.warnings.join("; "));
if (envCheck.errors.length) console.error("[env]", envCheck.errors.join("; "));
if (envCheck.fatal.length) {
  console.error("[env] Server tidak dijalankan:", envCheck.fatal.join("; "));
  process.exit(1);
}

// Force in-memory store for tests to avoid external DB dependencies
if (process.env.NODE_ENV === "test") {
  process.env.DATABASE_URL = "";
}

const app = express();
// Hanya diisi kalau server ini berada tepat di belakang reverse proxy. Permintaan
// dari FE dikenali lewat INTERNAL_API_KEY, bukan lewat X-Forwarded-For.
app.set("trust proxy", positiveNumber(process.env.TRUST_PROXY_HOPS, 0));
const store = await createStore();
const port = Number(process.env.PORT ?? 8787);
const googlePlaces = createGooglePlaces({
  apiKey: process.env.GOOGLE_PLACES_API_KEY,
  dailyPhotoLimit: positiveNumber(process.env.GOOGLE_PHOTOS_DAILY_LIMIT, 30),
});
const adminToken = process.env.ADMIN_TOKEN?.trim();
const internalApiKey = process.env.INTERNAL_API_KEY?.trim();
const maxSpeedTestDistance = positiveNumber(process.env.SPEEDTEST_MAX_DISTANCE_M, 150);
const googleClientId =
  process.env.GOOGLE_CLIENT_ID?.trim() ||
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
const defaultCorsOrigin = isProduction ? false : true;

// ── Session helpers ───────────────────────────────
// Tanpa SESSION_SECRET dipakai kunci acak, supaya session tidak bisa dipalsukan.
const sessionSecret =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString("hex");

/** Session yang masih berlaku: tanda tangannya benar dan belum dipakai logout. */
async function activeSession(token, read) {
  const session = typeof token === "string" ? read(token) : null;
  if (!session) return null;
  return (await store.isSessionRevoked(sessionFingerprint(token))) ? null : session;
}

async function endSession(token, read) {
  const session = typeof token === "string" ? read(token) : null;
  if (session) await store.revokeSession(sessionFingerprint(token), sessionExpiry(session));
}

const readUserToken = (token) => readSessionToken(sessionSecret, token);
const readAdminToken = (token) => readAdminSession(sessionSecret, adminToken, token);

// ── OAuth client ──────────────────────────────────
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const oauthClient =
  googleClientId && process.env.GOOGLE_CLIENT_SECRET
    ? new OAuth2Client(
        googleClientId,
        process.env.GOOGLE_CLIENT_SECRET,
        `${siteUrl}/api/auth/google/callback`,
      )
    : null;

function hasAdminHeader(request) {
  const header = request.get("authorization") ?? "";
  return Boolean(adminToken) && header.startsWith("Bearer ") && safeEqual(header.slice(7).trim(), adminToken);
}

// Tempat yang belum disetujui hanya boleh dilihat admin.
async function findVisiblePlace(request) {
  const place = await store.getPlaceById(request.params.id, {
    isAuthenticated: Boolean(request.session),
  });
  if (!place) return null;
  return place.status === "approved" || request.isAdmin ? place : null;
}

function requireAdmin(request, response, next) {
  if (!adminToken) {
    response.status(503).json({ error: "Admin access is not configured" });
    return;
  }
  if (!request.isAdmin) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}

function requireGoogleUser(request, response, next) {
  const user = request.session;
  if (!user) {
    response.status(401).json({ error: "Login required" });
    return;
  }
  request.googleUser = {
    name: user.name,
    email: user.email,
    picture: user.picture,
    role: user.role ?? "member",
    isTrusted: user.role === "admin" ? false : Boolean(user.isTrusted),
  };
  next();
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:", "blob:", "i.ibb.co", "images.unsplash.com", "lh3.googleusercontent.com"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        connectSrc: ["'self'", "https://*.cloudflare.com", "https://api.fontshare.com", "https://cdn.hugeicons.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://api.fontshare.com", "https://cdn.hugeicons.com"],
        fontSrc: ["'self'", "https:", "data:"],
      },
      reportOnly: true,
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(
  cors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : defaultCorsOrigin,
    credentials: true,
  }),
);
// Request logging
app.use((request, response, next) => {
  const start = Date.now();
  response.on("finish", () => {
    const duration = Date.now() - start;
    if (request.method !== "OPTIONS") {
      // Query login Google berisi kode sekali pakai, jadi tidak ikut dicatat.
      const url = request.originalUrl.startsWith("/api/auth/") ? request.path : request.originalUrl;
      console.log(`${request.method} ${url} ${response.statusCode} ${duration}ms`);
    }
  });
  next();
});

// Permintaan dari server Next membawa INTERNAL_API_KEY dan alamat pengunjungnya.
// Tanpa kunci itu, alamat diambil dari koneksi supaya tidak bisa dipalsukan.
app.use((request, _response, next) => {
  const key = request.get("x-internal-key");
  request.isInternal = Boolean(internalApiKey && key) && safeEqual(key, internalApiKey);
  const forwarded = request.isInternal ? request.get("x-client-ip") : request.ip;
  request.clientIp = isIP(forwarded ?? "") ? forwarded : null;
  // Render halaman yang hasilnya disimpan Next tidak mewakili satu pengunjung.
  request.isSharedRender = request.isInternal && !forwarded;
  next();
});

function clientKey(request) {
  return request.clientIp ? ipKeyGenerator(request.clientIp) : "unknown";
}

function limiter(options) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: clientKey,
    validate: { xForwardedForHeader: false },
    ...options,
  });
}

const generalLimiter = limiter({
  max: positiveNumber(process.env.RATE_LIMIT_MAX, 300),
  // Logout harus selalu bisa, juga saat batas sudah habis.
  skip: (request) => request.isSharedRender || request.path === "/api/auth/logout",
  message: { error: "Too many requests, please try again later" },
});

// Dihitung per akun, supaya pengguna di WiFi yang sama tidak saling menghabiskan jatah.
const mutationLimiter = limiter({
  max: 20,
  keyGenerator: (request) =>
    request.session?.email ? `user:${request.session.email}` : clientKey(request),
  message: { error: "Too many submissions, please try again later" },
});

const adminAttempt = {
  skip: (request) => request.path !== "/api/admin/login" && !request.get("authorization"),
  requestWasSuccessful: (_request, response) => response.statusCode !== 401,
  skipSuccessfulRequests: true,
  message: { error: "Terlalu banyak percobaan token admin, coba lagi nanti" },
};
const adminLimiters = [
  limiter({ ...adminAttempt, max: 10 }),
  // Batas gabungan, untuk tebakan yang disebar dari banyak alamat.
  limiter({ ...adminAttempt, max: 200, keyGenerator: () => "all" }),
];

const allowedOrigins = new Set(
  [...(process.env.CORS_ORIGIN ?? "").split(","), process.env.NEXT_PUBLIC_SITE_URL ?? ""]
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean),
);

// CSRF: browser selalu mengirim Origin saat menulis, jadi harus dari web kita sendiri.
function csrfCheck(request, response, next) {
  if (!isProduction || ["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    next();
    return;
  }
  const origin = request.get("origin");
  const isBrowserSession = Boolean(request.cookies?.session || request.cookies?.admin_session);
  if (origin ? allowedOrigins.has(origin) : !isBrowserSession) {
    next();
    return;
  }
  response.status(403).json({ error: "CSRF check failed" });
}

app.use(generalLimiter);
app.use(adminLimiters);
app.use(express.json({ limit: "512kb" }));
app.use(cookieParser());
app.use("/api", csrfCheck);
app.use("/api", async (request, _response, next) => {
  try {
    request.session = await activeSession(request.cookies?.session, readUserToken);
    request.isAdmin =
      hasAdminHeader(request) ||
      Boolean(await activeSession(request.cookies?.admin_session, readAdminToken));
  } catch (error) {
    // Kalau catatan logout tidak bisa dibaca, anggap belum login.
    console.error("[session] pemeriksaan gagal:", error.message);
    request.session = null;
    request.isAdmin = hasAdminHeader(request);
  }
  next();
});

for (const name of ["id", "credId"]) {
  app.param(name, (request, response, next, value) => {
    const id = parseId(value);
    if (id === null) {
      response.status(404).json({ error: "Not found" });
      return;
    }
    request.params[name] = id;
    next();
  });
}

// Respons API bisa berbeda per pengguna, jadi tidak boleh disimpan cache bersama.
app.use("/api", (_request, response, next) => {
  response.set("Cache-Control", "private, no-store");
  next();
});

app.get("/api/health", async (_request, response) => {
  response.json({
    status: "ok",
    mode: store.mode,
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/admin/login", (request, response) => {
  if (!adminToken) {
    response.status(503).json({ error: "Admin access is not configured" });
    return;
  }

  const { token } = request.body ?? {};

  if (!token || !safeEqual(token, adminToken)) {
    response.status(401).json({ error: "Invalid admin token" });
    return;
  }

  response.cookie("admin_session", createAdminSession(sessionSecret, adminToken), {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS * 1000,
    path: "/",
  });

  response.json({ message: "Admin session created" });
});

app.post("/api/admin/logout", async (request, response) => {
  await endSession(request.cookies?.admin_session, readAdminToken);
  response.clearCookie("admin_session", { path: "/" });
  response.json({ ok: true });
});

// ── OAuth 2.0 ─────────────────────────────────────
const oauthStateCookie = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/api/auth",
};

app.get("/api/auth/google", (request, response) => {
  if (!oauthClient) {
    response.status(503).json({ error: "OAuth tidak dikonfigurasi" });
    return;
  }
  // Cookie state harus dibuat di host yang sama dengan callback (mis. www -> tanpa www).
  const host = request.get("x-forwarded-host");
  if (host && host !== new URL(siteUrl).host && !request.query.canonical) {
    response.redirect(`${siteUrl}/api/auth/google?canonical=1`);
    return;
  }
  const state = crypto.randomBytes(24).toString("base64url");
  response.cookie("oauth_state", state, {
    ...oauthStateCookie,
    maxAge: 10 * 60 * 1000,
  });
  const url = oauthClient.generateAuthUrl({
    state,
    scope: ["openid", "email", "profile"],
    prompt: "select_account",
    redirect_uri: `${siteUrl}/api/auth/google/callback`,
  });
  response.redirect(url);
});

app.get("/api/auth/google/callback", async (request, response, next) => {
  try {
    if (!oauthClient) {
      response.status(503).json({ error: "OAuth tidak dikonfigurasi" });
      return;
    }
    const { code, state } = request.query;
    const expectedState = request.cookies?.oauth_state;
    response.clearCookie("oauth_state", oauthStateCookie);
    if (!state || !expectedState || !safeEqual(state, expectedState)) {
      response
        .status(400)
        .json({ error: "Sesi login tidak valid atau kedaluwarsa. Silakan login ulang." });
      return;
    }
    if (!code) {
      response.status(400).json({ error: "Missing authorization code" });
      return;
    }
    const { tokens } = await oauthClient.getToken(code);
    const ticket = await oauthClient.verifyIdToken({
      idToken: tokens.id_token,
      audience: googleClientId,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || payload.email_verified === false) {
      response.status(401).json({ error: "Email tidak terverifikasi" });
      return;
    }
    const dbUser = await store.upsertUser({
      name: payload.name ?? payload.email,
      email: payload.email,
      picture: payload.picture ?? "",
    });
    const session = createSessionToken(sessionSecret, {
      name: payload.name ?? payload.email,
      email: payload.email,
      picture: payload.picture ?? "",
      role: dbUser.role,
      isTrusted: dbUser.is_trusted,
    });
    response.cookie("session", session, {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_SECONDS * 1000,
      path: "/",
    });
    response.redirect("/dashboard");
  } catch (error) {
    console.error("[oauth] callback error:", error.message);
    next(error);
  }
});

app.get("/api/auth/me", (request, response) => {
  const user = request.session;
  if (!user) {
    response.json({ user: null });
    return;
  }
  response.json({
    user: {
      name: user.name,
      email: user.email,
      picture: user.picture,
      role: user.role ?? "member",
      isTrusted: user.role === "admin" ? false : Boolean(user.isTrusted),
    },
  });
});

app.post("/api/auth/logout", async (request, response) => {
  await endSession(request.cookies?.session, readUserToken);
  response.clearCookie("session", { path: "/" });
  response.json({ ok: true });
});

app.get(
  "/api/auth/me/submissions",
  requireGoogleUser,
  async (request, response, next) => {
    try {
      const submissions = await store.listUserSubmissions(
        request.googleUser.email,
      );
      response.json({ data: submissions.map((place) => publicPlaceSummary(place, { isAuthenticated: true })) });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/auth/me/reviews",
  requireGoogleUser,
  async (request, response, next) => {
    try {
      const reviews = await store.listUserReviews(request.googleUser.email);
      response.json({ data: publicReviews(reviews) });
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/places", async (request, response, next) => {
  try {
    const filters = {
      q: request.query.q,
      category: request.query.category,
      accessType: request.query.accessType,
      speed: request.query.speed,
      outlets: parseBoolean(request.query.outlets),
      open24: parseBoolean(request.query.open24),
      wifiAvailable: parseBoolean(request.query.wifi, true),
      // Selain admin, hanya tempat yang sudah disetujui yang boleh dilihat.
      status: request.isAdmin ? request.query.status : "approved",
      limit: parseLimit(request.query.limit),
      offset: parseOffset(request.query.offset),
    };

    const result = await store.listPlaces(filters);
    const isAuthenticated = Boolean(request.session);
    response.json({
      data: result.places.map((place) =>
        publicPlaceSummary(place, { isAuthenticated }),
      ),
      meta: {
        source: store.mode,
        count: result.places.length,
        total: result.total,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/places/:id", async (request, response, next) => {
  try {
    const isAuth = Boolean(request.session);
    const place = await findVisiblePlace(request);

    if (!place) {
      response.status(404).json({ error: "Place not found" });
      return;
    }

    response.json({
      data: publicPlaceDetail(place, { isAuthenticated: isAuth }),
      meta: {
        source: store.mode,
      },
    });
  } catch (error) {
    next(error);
  }
});

// Foto Google Maps, hanya untuk tempat yang belum punya foto sendiri.
// Gagal atau kuota habis = data null, supaya halaman tetap memakai ikon kategori.
app.get("/api/places/:id/google-photo", async (request, response, next) => {
  try {
    const place = await findVisiblePlace(request);
    if (!place) {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    let photo = null;
    if (place.google_place_id && !place.image_url) {
      try {
        photo = await googlePlaces.getPhoto(place.google_place_id, place.name, clientKey(request));
      } catch (error) {
        console.error("[google-places] foto gagal:", error.message);
      }
    }
    response.json({ data: photo });
  } catch (error) {
    next(error);
  }
});

app.get("/api/places/:id/reviews", async (request, response) => {
  const place = await findVisiblePlace(request);
  if (!place) {
    response.status(404).json({ error: "Place not found" });
    return;
  }
  const result = await store.listReviews(place.id, {
    limit: parseLimit(request.query.limit, 20),
    offset: parseOffset(request.query.offset),
  });
  response.json({ data: publicReviews(result.data), meta: { source: store.mode, total: result.total } });
});

// Foto kiriman pengguna yang tersimpan sebagai data: di database.
function sendInlineImage(request, response, record) {
  const visible = record && (record.status === "approved" || request.isAdmin);
  const image = visible ? decodeInlineImage(record.image_url) : null;
  if (!image) {
    response.status(404).json({ error: "Image not found" });
    return;
  }
  response.set(INLINE_IMAGE_HEADERS).type(image.type).send(image.bytes);
}

app.get("/api/places/:id/image", async (request, response) => {
  sendInlineImage(request, response, await store.getPlaceImage(request.params.id));
});

app.get("/api/reviews/:id/image", async (request, response) => {
  sendInlineImage(request, response, await store.getReviewImage(request.params.id));
});

// ── Wifi credentials per place ─────────────────────
app.get("/api/places/:id/wifi", async (request, response, next) => {
  try {
    const placeId = request.params.id;
    const place = await findVisiblePlace(request);
    if (!place) {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    const isAuth = Boolean(request.session);
    const result = await store.listWifiCredentials(placeId, {
      isAuthenticated: isAuth,
      limit: parseLimit(request.query.limit, 50),
      offset: parseOffset(request.query.offset, 0),
    });
    response.json({ data: stripPrivate(result.data), meta: { source: store.mode, total: result.total } });
  } catch (error) {
    next(error);
  }
});

app.post("/api/places/:id/wifi", mutationLimiter, requireGoogleUser, async (request, response, next) => {
  try {
    const placeId = request.params.id;
    const parsed = parseJson(wifiCredentialSchema, { ...request.body, placeId });
    const cred = await store.createWifiCredential({
      placeId,
      ssid: parsed.ssid,
      password: parsed.password,
      band: parsed.band,
      passwordSource: parsed.passwordSource,
      submittedByName: request.googleUser.name,
      submittedByEmail: request.googleUser.email,
    });
    response.status(201).json({ data: stripPrivate(cred), message: "WiFi submitted for moderation" });
  } catch (error) {
    next(error);
  }
});

app.post("/api/wifi/:credId/ratings", mutationLimiter, requireGoogleUser, async (request, response, next) => {
  try {
    const parsed = parseJson(wifiRatingSchema, { ...request.body, credentialId: request.params.credId });
    const rating = await store.rateWifiCredential(parsed.credentialId, {
      raterName: request.googleUser.name,
      raterEmail: request.googleUser.email,
      rating: parsed.rating,
      comment: parsed.comment,
    });
    response.status(201).json({ data: stripPrivate(rating), message: "Rating published" });
  } catch (error) {
    next(error);
  }
});

// ── Speedtest (Cloudflare) ───────────────────────
app.get("/api/places/:id/speedtest", async (request, response, next) => {
  try {
    const placeId = request.params.id;
    // verify place exists
    const place = await findVisiblePlace(request);
    if (!place) {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    const result = await store.listSpeedTests(placeId, {
      limit: parseLimit(request.query.limit, 20),
      offset: parseOffset(request.query.offset, 0),
    });
    const data = publicSpeedTests(result.data, {
      isHype: Boolean(place.is_hype),
      isAuthenticated: Boolean(request.session),
    });
    response.json({ data, meta: { source: store.mode, total: result.total, stats: result.stats } });
  } catch (error) {
    next(error);
  }
});

app.post("/api/places/:id/speedtest", mutationLimiter, requireGoogleUser, async (request, response, next) => {
  try {
    const placeId = request.params.id;
    const parsed = parseSpeedTest(request.body);

    // ── Geofence + SSID strict hygiene ──────────────────
    const placeForCheck = await store.getPlaceById(placeId, { isAuthenticated: true });
    if (placeForCheck?.status !== "approved") {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    if (placeForCheck.latitude == null || placeForCheck.longitude == null) {
      response.status(403).json({ error: "Koordinat tempat belum diatur — speedtest diblok. Hubungi admin." });
      return;
    }
    // SSID must be one of approved wifi_credentials for this place
    let approvedSsids = [];
    try {
      const creds = await store.listWifiCredentials(placeId, { isAuthenticated: true, limit: 100 });
      approvedSsids = (creds?.data ?? []).map((c) => c.ssid).filter(Boolean);
      // fallback: legacy single wifi_ssid if no credentials table yet
      if (!approvedSsids.length && placeForCheck.wifi_ssid) approvedSsids = [placeForCheck.wifi_ssid];
    } catch {
      if (placeForCheck.wifi_ssid) approvedSsids = [placeForCheck.wifi_ssid];
    }
    if (!approvedSsids.length) {
      response.status(403).json({ error: "Tempat ini belum punya SSID terverifikasi — speedtest diblok. Admin perlu approve SSID dulu." });
      return;
    }
    if (!parsed.claimedSsid || !approvedSsids.includes(parsed.claimedSsid)) {
      response.status(403).json({ error: `SSID tidak terdaftar untuk lokasi ini. Pilih salah satu: ${approvedSsids.join(", ")}` });
      return;
    }
    // Geofence: user must be within maxSpeedTestDistance
    const distM = haversineMeters(
      Number(placeForCheck.latitude),
      Number(placeForCheck.longitude),
      Number(parsed.userLatitude),
      Number(parsed.userLongitude),
    );
    if (!Number.isFinite(distM)) {
      response.status(400).json({ error: "Koordinat user tidak valid" });
      return;
    }
    if (parsed.accuracyM != null && parsed.accuracyM > maxSpeedTestDistance) {
      response.status(403).json({
        error: `Lokasi kurang akurat (±${Math.round(parsed.accuracyM)}m). Aktifkan GPS atau pindah ke dekat jendela, lalu coba lagi.`,
      });
      return;
    }
    if (distM > maxSpeedTestDistance) {
      response.status(403).json({
        error: `Di luar jangkauan (${Math.round(distM)}m > ${maxSpeedTestDistance}m). Mendekat ke lokasi untuk speedtest.`,
        distance: Math.round(distM),
        maxDistance: maxSpeedTestDistance,
      });
      return;
    }
    // optional future: verifyToken from router hardware
    // if (parsed.verifyToken) { ... HMAC verify ... }

    const ipRaw = request.clientIp;
    const ipHash = ipRaw ? crypto.createHash("sha256").update(String(ipRaw)).digest("hex").slice(0, 16) : null;
    const record = await store.createSpeedTest(
      {
        placeId,
        downloadMbps: parsed.downloadMbps,
        uploadMbps: parsed.uploadMbps,
        pingMs: parsed.pingMs,
        jitterMs: parsed.jitterMs,
        loadedLatencyMs: parsed.loadedLatencyMs,
        packetLoss: parsed.packetLoss,
        durationMs: parsed.durationMs,
        rawSummary: parsed.rawSummary,
        testedByName: request.googleUser.name,
        testedByEmail: request.googleUser.email,
        claimedSsid: parsed.claimedSsid,
        userLatitude: parsed.userLatitude,
        userLongitude: parsed.userLongitude,
        accuracyM: parsed.accuracyM ?? null,
        distanceM: Math.round(distM),
      },
      { testerName: request.googleUser.name, testerEmail: request.googleUser.email, ipHash },
    );
    response.status(201).json({ data: stripPrivate(record), message: "Speedtest tercatat" });
  } catch (error) {
    next(error);
  }
});

app.post(
  "/api/places",
  mutationLimiter,
  requireGoogleUser,
  async (request, response, next) => {
    try {
      const parsed = parseJson(placeSubmissionSchema, {
        ...request.body,
        submitterName: request.googleUser.name,
        submitterEmail: request.googleUser.email,
      });
      const submission = await store.createPlaceSubmission(parsed);

      response.status(201).json({
        data: publicPlaceSummary(submission, { isAuthenticated: true }),
        message: "Spot submitted for moderation",
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post(
  "/api/reviews",
  mutationLimiter,
  requireGoogleUser,
  async (request, response, next) => {
    try {
      const parsed = reviewSchema.parse({
        ...request.body,
        authorName: request.googleUser.name,
        authorEmail: request.googleUser.email,
      });
      const { review, updated } = await store.saveReview(parsed);

      response.status(updated ? 200 : 201).json({
        data: publicReviews([review])[0],
        message: updated ? "Review updated" : "Review published",
      });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/admin/submissions",
  requireAdmin,
  async (_request, response, next) => {
    try {
      const data = adminSubmissions(await store.listAdminSubmissions());
      response.json({
        data,
        meta: {
          source: store.mode,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/admin/wifi", requireAdmin, async (_request, response, next) => {
  try {
    const data = await store.listAdminWifiCredentials();
    response.json({ data, meta: { source: store.mode } });
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/wifi/:id", requireAdmin, async (request, response, next) => {
  try {
    const parsed = moderationSchema.parse(request.body);
    const updated = await store.updateWifiCredentialStatus(request.params.id, parsed.status);
    if (!updated) {
      response.status(404).json({ error: "Credential not found" });
      return;
    }
    response.json({ data: updated, message: `WiFi ${parsed.status}` });
  } catch (error) {
    next(error);
  }
});

app.patch(
  "/api/admin/submissions/:id",
  requireAdmin,
  async (request, response, next) => {
    try {
      const parsed = moderationSchema.parse(request.body);
      const updated = await store.updateSubmissionStatus(
        request.params.id,
        parsed.status,
      );

      if (!updated) {
        response.status(404).json({ error: "Submission not found" });
        return;
      }

      response.json({
        data: linkInlineImage(updated, "/api/places"),
        message: `Submission ${parsed.status}`,
      });
    } catch (error) {
      next(error);
    }
  },
  );

app.get("/api/admin/reviews", requireAdmin, async (request, response) => {
  const result = await store.listAdminReviews({
    limit: parseLimit(request.query.limit, 50),
    offset: parseOffset(request.query.offset),
  });
  response.json({ data: adminReviews(result.data), meta: { source: store.mode, total: result.total } });
});

app.delete("/api/admin/reviews/:id", requireAdmin, async (request, response) => {
  const placeId = await store.deleteReview(request.params.id);
  if (!placeId) {
    response.status(404).json({ error: "Review not found" });
    return;
  }
  response.json({ data: { id: request.params.id, place_id: placeId }, message: "Review deleted" });
});

app.get("/api/admin/google-places", requireAdmin, async (_request, response, next) => {
  try {
    response.json({
      data: await store.listGooglePlaceLinks(),
      meta: { configured: googlePlaces.configured },
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/google-places/:id/candidates", requireAdmin, async (request, response, next) => {
  try {
    if (!googlePlaces.configured) {
      response.status(503).json({ error: "GOOGLE_PLACES_API_KEY belum diisi" });
      return;
    }
    const place = await store.getPlaceById(request.params.id, { isAuthenticated: true });
    if (!place) {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    try {
      response.json({ data: await googlePlaces.searchCandidates(place) });
    } catch (error) {
      console.error("[google-places] pencarian gagal:", error.message);
      response.status(502).json({ error: "Google Maps tidak bisa dihubungi. Cek API key dan kuotanya." });
    }
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/google-places/:id", requireAdmin, async (request, response, next) => {
  try {
    const { googlePlaceId } = googlePlaceSchema.parse(request.body);
    const updated = await store.setGooglePlaceId(request.params.id, googlePlaceId);
    if (!updated) {
      response.status(404).json({ error: "Place not found" });
      return;
    }
    response.json({ data: updated });
  } catch (error) {
    next(error);
  }
});

app.get(
  "/api/admin/users",
  requireAdmin,
  async (_request, response, next) => {
    try {
      const data = await store.listUsers();
      response.json({ data, meta: { source: store.mode } });
    } catch (error) {
      next(error);
    }
  },
);

app.patch(
  "/api/admin/users/:id",
  requireAdmin,
  mutationLimiter,
  async (request, response, next) => {
    try {
      const parsed = userUpdateSchema.parse(request.body);
      const updated = await store.updateUser(request.params.id, {
        role: parsed.role,
        isTrusted: parsed.isTrusted,
      });
      if (!updated) {
        response.status(404).json({ error: "User not found" });
        return;
      }
      response.json({ data: updated, message: "User updated" });
    } catch (error) {
      if (error instanceof z.ZodError) {
        response.status(400).json({ error: "Validation failed", details: error.issues });
        return;
      }
      next(error);
    }
  },
);

app.use((error, _request, response, next) => {
  void next;

  if (error instanceof z.ZodError) {
    response.status(400).json({
      error: "Validation failed",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  // Pesan dari PublicError dan body-parser (JSON rusak, terlalu besar) bukan rahasia,
  // tapi objek error body-parser membawa isi permintaan, jadi tidak dicatat.
  if (error.status >= 400 && error.status < 500) {
    const message =
      error.type === "entity.parse.failed" ? "JSON tidak valid"
      : error.type === "entity.too.large" ? "Kiriman terlalu besar"
      : error instanceof PublicError ? error.message
      : "Permintaan tidak valid";
    response.status(error.status).json({ error: message });
    return;
  }

  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});

export default app;

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.log(
      `BalamWiFi API running on http://localhost:${port} (${store.mode})`,
    );
  });
}
