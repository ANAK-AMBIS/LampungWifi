// Aturan proxy /api/* dari Next ke server BE.
import { internalHeaders } from "./clientIp.js";

export const MAX_BODY_BYTES = 512 * 1024;

// Hanya header ini yang diteruskan. Header internal dan X-Forwarded-For dari
// pengunjung sengaja tidak ikut.
const FORWARDED_HEADERS = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "cookie",
  "origin",
  "user-agent",
  "x-requested-with",
];
const DROPPED_RESPONSE_HEADERS = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "transfer-encoding",
];

/** Semua rute API hanya memakai huruf, angka, dan tanda hubung. */
export function isSafePath(segments) {
  return segments.every((segment) => /^[A-Za-z0-9_-]+$/.test(segment));
}

export function upstreamHeaders(source) {
  const headers = new Headers(internalHeaders(source));
  for (const name of FORWARDED_HEADERS) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  const host = source.get("x-forwarded-host") ?? source.get("host");
  if (host) headers.set("x-forwarded-host", host);
  return headers;
}

export function downstreamHeaders(source) {
  const headers = new Headers(source);
  for (const name of DROPPED_RESPONSE_HEADERS) headers.delete(name);
  return headers;
}

/** Baca isi permintaan, berhenti begitu melewati batas. null = terlalu besar. */
export async function readLimitedBody(request, limit = MAX_BODY_BYTES) {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  if (!request.body) return new Uint8Array();
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Penulisan yang mengubah daftar tempat publik (tag cache "places"). */
export function changesPublicPlaces([resource, scope]) {
  if (resource === "reviews") return true;
  return resource === "admin" && !["login", "logout"].includes(scope);
}
