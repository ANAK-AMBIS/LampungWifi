// Bentuk data yang diterima API, dipakai bersama oleh Express (src/index.js)
// dan Worker (worker/index.ts).
import { z } from "zod";
import { isGooglePlaceId } from "./googlePlaces.js";
import { normalizeImageUrl } from "./images.js";

const MAX_ID = 2_147_483_647;
const MAX_RAW_SUMMARY_CHARS = 8_000;

/** Id database dari URL. Bentuk lain seperti "003" atau "3.0" ditolak (null). */
export function parseId(value) {
  if (!/^[1-9]\d{0,9}$/.test(String(value ?? ""))) return null;
  const id = Number(value);
  return id <= MAX_ID ? id : null;
}

const imageUrlSchema = z
  .string()
  .transform((value, ctx) => {
    if (!value) return "";
    const url = normalizeImageUrl(value);
    if (url) return url;
    ctx.addIssue({
      code: "custom",
      message: "Gambar harus berupa foto kecil (maksimal 150 KB) atau tautan dari host yang diizinkan",
    });
    return z.NEVER;
  })
  .nullable()
  .optional();

const rawSummarySchema = z
  .record(z.string(), z.unknown())
  .refine((value) => JSON.stringify(value).length <= MAX_RAW_SUMMARY_CHARS, "rawSummary terlalu besar")
  .nullable()
  .optional();

const categoryOptions = [
  "Cafe / Coffee Shop",
  "Coworking Space",
  "Library",
  "Campus Lounge",
  "Restaurant",
  "Rest Area",
];

// null = lepas tautan ke Google Maps.
export const googlePlaceSchema = z.object({
  googlePlaceId: z.string().refine(isGooglePlaceId, "Place ID tidak valid").nullable(),
});

const bandOptions = ["2.4GHz", "5GHz", "6GHz", "auto"];

export const placeSubmissionSchema = z
  .object({
    name: z.string().min(3).max(120),
    category: z.enum(categoryOptions),
    address: z.string().min(6).max(180),
    district: z.string().min(2).max(80),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    wifiAvailable: z.boolean().default(true),
    wifiAccessType: z.string().max(80).optional().nullable(),
    wifiPassword: z.string().max(80).optional().nullable(),
    wifiSsid: z.string().max(32).optional().nullable(),
    wifiBand: z.enum(bandOptions).optional().nullable(),
    isHype: z.boolean().optional(),
    passwordSource: z.string().max(80).optional().nullable(),
    accessNotes: z.string().max(220).optional().nullable(),
    wifiSpeedMbps: z.number().min(0).max(1000).nullable().optional(),
    uploadMbps: z.number().min(0).max(1000).nullable().optional(),
    pingMs: z.number().int().min(0).max(1000).nullable().optional(),
    hasPowerOutlets: z.boolean().default(false),
    open24Hours: z.boolean().default(false),
    quietZone: z.boolean().default(false),
    ambienceLabel: z.string().max(40).optional().nullable(),
    mapContext: z.string().max(180).optional().nullable(),
    operatingHours: z.string().max(180).optional().nullable(),
    imageTone: z.string().max(40).optional().nullable(),
    imageUrl: imageUrlSchema,
    submitterName: z.string().min(2).max(80),
    submitterEmail: z
      .union([z.string().email().max(120), z.literal(""), z.null()])
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.wifiPassword && !value.passwordSource) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "password_source wajib saat password WiFi diisi",
        path: ["passwordSource"],
      });
    }
  });

export const reviewSchema = z.object({
  placeId: z.number().int().positive(),
  authorName: z.string().min(2).max(80),
  authorEmail: z.string().email().max(120),
  reviewTitle: z.string().min(4).max(100),
  ratingSpeed: z.number().int().min(1).max(5),
  ratingComfort: z.number().int().min(1).max(5),
  imageUrl: imageUrlSchema,
  comment: z.string().min(12).max(400),
});

export const moderationSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

export const userUpdateSchema = z
  .object({
    role: z.enum(["admin", "member"]).optional(),
    isTrusted: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.role === "admin" && value.isTrusted === true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Admin tidak perlu di-flag trusted",
        path: ["isTrusted"],
      });
    }
  });

export const wifiCredentialSchema = z
  .object({
    placeId: z.number().int().positive(),
    ssid: z.string().min(1).max(32),
    password: z.string().max(80).optional().nullable(),
    band: z.enum(bandOptions).optional().nullable(),
    passwordSource: z.string().max(80).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.password && !value.passwordSource) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "password_source wajib saat password diisi",
        path: ["passwordSource"],
      });
    }
  });

export const wifiRatingSchema = z.object({
  credentialId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(12).max(400).optional().nullable(),
});

export const speedTestSchema = z.object({
  downloadMbps: z.number().min(0).max(1000),
  uploadMbps: z.number().min(0).max(1000).nullable().optional(),
  pingMs: z.number().int().min(0).max(1000).nullable().optional(),
  jitterMs: z.number().min(0).max(1000).nullable().optional(),
  loadedLatencyMs: z.number().int().min(0).max(1000).nullable().optional(),
  packetLoss: z.number().min(0).max(1).nullable().optional(),
  durationMs: z.number().int().min(100).max(120000).nullable().optional(),
  rawSummary: rawSummarySchema,
  claimedSsid: z.string().min(1).max(32),
  userLatitude: z.number().min(-90).max(90),
  userLongitude: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(10000).nullable().optional(),
  verifyToken: z.string().max(500).nullable().optional(),
});

// haversine helpers for geofence (mirrors src/lib/geo.js)
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
export function parseBoolean(value, defaultValue = false) {
  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value === "boolean") {
    return value;
  }

  return String(value).toLowerCase() === "true";
}

function cleanNullableString(value) {
  if (typeof value !== "string") {
    return value ?? null;
  }

  const cleaned = value.trim().replace(/\s+/g, " ");
  return cleaned.length ? cleaned : null;
}

export function parseJson(schema, body) {
  return schema.parse({
    ...body,
    wifiPassword: cleanNullableString(body.wifiPassword),
    wifiSsid: cleanNullableString(body.wifiSsid),
    wifiBand: cleanNullableString(body.wifiBand),
    passwordSource: cleanNullableString(body.passwordSource),
    wifiAccessType: cleanNullableString(body.wifiAccessType),
    accessNotes: cleanNullableString(body.accessNotes),
    ambienceLabel: cleanNullableString(body.ambienceLabel),
    mapContext: cleanNullableString(body.mapContext),
    operatingHours: cleanNullableString(body.operatingHours),
    imageTone: cleanNullableString(body.imageTone),
    imageUrl: cleanNullableString(body.imageUrl),
    submitterEmail: cleanNullableString(body.submitterEmail),
    ssid: cleanNullableString(body.ssid),
    password: cleanNullableString(body.password),
    band: cleanNullableString(body.band),
    comment: cleanNullableString(body.comment),
  });
}

export function parseLimit(value, defaultValue = 100) {
  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return defaultValue;
  }

  return Math.min(Math.max(Math.trunc(parsed), 1), 100);
}

export function parseOffset(value, defaultValue = 0) {
  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0) {
    return defaultValue;
  }

  return Math.trunc(parsed);
}

/** Isi permintaan speedtest boleh memakai camelCase atau snake_case. */
export function parseSpeedTest(body) {
  const fields = {
    downloadMbps: "download_mbps",
    uploadMbps: "upload_mbps",
    pingMs: "ping_ms",
    jitterMs: "jitter_ms",
    loadedLatencyMs: "loaded_latency_ms",
    packetLoss: "packet_loss",
    durationMs: "duration_ms",
    rawSummary: "raw_summary",
    claimedSsid: "claimed_ssid",
    userLatitude: "user_latitude",
    userLongitude: "user_longitude",
    accuracyM: "accuracy_m",
    verifyToken: "verify_token",
  };
  return speedTestSchema.parse(
    Object.fromEntries(
      Object.entries(fields).map(([camel, snake]) => [camel, body?.[camel] ?? body?.[snake]]),
    ),
  );
}
