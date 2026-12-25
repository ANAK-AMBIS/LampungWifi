import { cache } from "react";
import { headers } from "next/headers";
import { internalHeaders } from "./clientIp.js";
import { buildQuery } from "./query";

const API_SERVER_URL = process.env.API_SERVER_URL ?? "http://localhost:8787";

async function request(path, params, init) {
  try {
    const response = await fetch(new URL(`/api${path}${buildQuery(params)}`, API_SERVER_URL), init);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      const details = payload.details?.map((item) => item.message).join(", ");
      throw new Error(details || payload.error || `Gagal fetch ${path}: ${response.status}`);
    }

    return payload;
  } catch (e) {
    if (e.message?.includes("fetch failed") || e.message?.includes("ECONNREFUSED")) {
      console.error(`[ssr] API tidak terjangkau (${API_SERVER_URL}${path}):`, e.cause?.code ?? e.message);
      throw new Error("Server data sedang tidak bisa dihubungi. Coba lagi sebentar lagi.", { cause: e });
    }
    throw e;
  }
}

/** Hasil yang sama untuk semua orang, disimpan sampai ada perubahan data. */
function requestShared(path, params, revalidate = 60) {
  return request(path, params, {
    headers: internalHeaders(),
    next: { revalidate, tags: ["places"] },
  });
}

/** Tidak disimpan, dan dihitung ke batas permintaan pengunjung yang membuka halaman. */
async function requestForVisitor(path, params) {
  return request(path, params, {
    headers: internalHeaders(await headers()),
    cache: "no-store",
  });
}

/** Hanya daftar tanpa filter yang disimpan. Kata pencarian tidak ada habisnya. */
export function isSharedList(filters = {}) {
  return Object.entries(filters).every(
    ([key, value]) => value === undefined || key === "limit" || (key === "wifi" && value === "false"),
  );
}

export async function placesState(filters) {
  try {
    const response = await (isSharedList(filters) ? requestShared : requestForVisitor)("/places", filters);
    return {
      loading: false,
      error: "",
      source: response.meta.source,
      items: response.data,
      total: response.meta.total ?? response.data.length,
    };
  } catch (error) {
    return {
      loading: false,
      error: error.message,
      source: "",
      items: [],
      total: 0,
    };
  }
}

// cache(): metadata dan isi halaman memakai satu permintaan yang sama.
export const placeState = cache(async (placeId) => {
  try {
    const response = await requestForVisitor(`/places/${placeId}`);
    return {
      loading: false,
      error: "",
      source: response.meta.source,
      place: response.data,
    };
  } catch (error) {
    return {
      loading: false,
      error: error.message,
      source: "",
      place: null,
    };
  }
});

/** Semua tempat yang tampil, untuk sitemap. */
export async function allPlaces() {
  const pageSize = 100;
  const places = [];
  for (let offset = 0; offset < 5000; offset += pageSize) {
    const page = await requestShared("/places", { wifi: "false", limit: pageSize, offset }, 3600);
    places.push(...page.data);
    if (page.data.length < pageSize) break;
  }
  return places;
}
