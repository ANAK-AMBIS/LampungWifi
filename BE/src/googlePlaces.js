// Penghubung ke Google Places API (New).
// Aturan Google: hanya Place ID yang boleh disimpan. Nama foto, URL foto, dan
// atribusinya harus diminta ulang setiap kali foto ditampilkan.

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

export function createGooglePlaces({
  apiKey,
  dailyPhotoLimit = 30,
  fetchImpl = (...args) => fetch(...args),
  now = () => new Date(),
} = {}) {
  const key = apiKey?.trim();
  let photoDay = "";
  let photosToday = 0;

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
  function takePhotoQuota() {
    const today = now().toISOString().slice(0, 10);
    if (today !== photoDay) {
      photoDay = today;
      photosToday = 0;
    }
    if (photosToday >= dailyPhotoLimit) return false;
    photosToday += 1;
    return true;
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
        fieldMask: "places.id,places.displayName,places.formattedAddress",
      });
      return (result.places ?? []).map((item) => ({
        id: item.id,
        name: item.displayName?.text ?? "",
        address: item.formattedAddress ?? "",
      }));
    },

    /** Foto pertama sebuah tempat, atau null kalau tidak ada atau kuota habis. */
    async getPhoto(googlePlaceId) {
      if (!key || !isGooglePlaceId(googlePlaceId)) return null;
      if (!takePhotoQuota()) return null;

      const details = await call(`places/${googlePlaceId}`, { fieldMask: "photos" });
      const photo = details.photos?.[0];
      if (!photo?.name) return null;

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
    },
  };
}
