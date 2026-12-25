// Penghubung ke Google Places API (New).
// Aturan Google: hanya Place ID yang boleh disimpan. Nama foto, URL foto, dan
// atribusinya harus diminta ulang setiap kali foto ditampilkan.

import { isSameName } from "./googleMatch.js";

const API_BASE = "https://places.googleapis.com/v1";
const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{10,300}$/;
const TIMEOUT_MS = 8000;

export function isGooglePlaceId(value) {
  return PLACE_ID_PATTERN.test(String(value ?? ""));
}

/** Google kadang mengirim URL tanpa skema ("//maps.google.com/..."). */
function safeHttpsUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value, "https://maps.google.com");
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** Cukup tajam dan mendatar untuk kotak foto yang lebar. */
function fitsBanner({ widthPx, heightPx }) {
  if (!widthPx || !heightPx) return true;
  return widthPx >= 1200 && widthPx >= heightPx * 1.2;
}

/** Foto dari akun kafenya sendiri didahulukan, lalu urutan dari Google. */
export function pickPhoto(photos, placeName) {
  const usable = (photos ?? []).filter((photo) => photo.name && fitsBanner(photo));
  const byOwner = usable.find((photo) =>
    photo.authorAttributions?.some((author) => isSameName(placeName, author.displayName)),
  );
  return byOwner ?? usable[0] ?? null;
}

export function createGooglePlaces({
  apiKey,
  dailyPhotoLimit = 30,
  fetchImpl = (...args) => fetch(...args),
  now = () => new Date(),
} = {}) {
  const key = apiKey?.trim();
  let photoDay = "";
  let photosToday = 0;
  // Satu pengunjung tidak boleh menghabiskan jatah harian semua orang.
  const dailyPerClient = Math.max(1, Math.ceil(dailyPhotoLimit / 5));
  let photosPerClient = new Map();
  const inFlight = new Map();

  async function call(path, { fieldMask, ...init } = {}) {
    const response = await fetchImpl(`${API_BASE}/${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        ...(fieldMask ? { "X-Goog-FieldMask": fieldMask } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Google Places menjawab ${response.status}`);
    }
    return response.json();
  }

  // Rem biaya sederhana per proses. Batas utamanya tetap kuota di Google Cloud.
  function takePhotoQuota(client) {
    const today = now().toISOString().slice(0, 10);
    if (today !== photoDay) {
      photoDay = today;
      photosToday = 0;
      photosPerClient = new Map();
    }
    const used = photosPerClient.get(client) ?? 0;
    if (photosToday >= dailyPhotoLimit || used >= dailyPerClient) return false;
    photosToday += 1;
    photosPerClient.set(client, used + 1);
    return true;
  }

  async function fetchPhoto(googlePlaceId, placeName) {
    const details = await call(`places/${googlePlaceId}`, { fieldMask: "photos" });
    const photo = pickPhoto(details.photos, placeName);
    if (!photo) return null;

    const media = await call(
      `${photo.name}/media?maxWidthPx=1200&skipHttpRedirect=true`,
    );
    const url = safeHttpsUrl(media.photoUri);
    if (!url) return null;

    return {
      url,
      authors: (photo.authorAttributions ?? [])
        .filter((author) => author.displayName)
        .map((author) => ({
          name: author.displayName,
          url: safeHttpsUrl(author.uri),
        })),
    };
  }

  return {
    configured: Boolean(key),

    /** Calon tempat di Google Maps, untuk dipilih admin. */
    async searchCandidates(place) {
      const body = {
        textQuery: [place.name, place.address].filter(Boolean).join(", "),
        languageCode: "id",
        regionCode: "ID",
        pageSize: 5,
      };
      if (place.latitude != null && place.longitude != null) {
        body.locationBias = {
          circle: {
            center: {
              latitude: Number(place.latitude),
              longitude: Number(place.longitude),
            },
            radius: 1000,
          },
        };
      }
      const result = await call("places:searchText", {
        method: "POST",
        body: JSON.stringify(body),
        fieldMask:
          "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.businessStatus",
      });
      return (result.places ?? []).map((item) => ({
        id: item.id,
        name: item.displayName?.text ?? "",
        address: item.formattedAddress ?? "",
        location: item.location,
        types: item.types,
        businessStatus: item.businessStatus,
      }));
    },

    /**
     * Foto terbaik sebuah tempat, atau null kalau tidak ada yang layak atau kuota habis.
     * Permintaan yang datang bersamaan untuk tempat yang sama digabung jadi satu.
     */
    async getPhoto(googlePlaceId, placeName, client = "anon") {
      if (!key || !isGooglePlaceId(googlePlaceId)) return null;
      const running = inFlight.get(googlePlaceId);
      if (running) return running;
      if (!takePhotoQuota(client)) return null;
      const request = fetchPhoto(googlePlaceId, placeName).finally(() => inFlight.delete(googlePlaceId));
      inFlight.set(googlePlaceId, request);
      return request;
    },
  };
}
