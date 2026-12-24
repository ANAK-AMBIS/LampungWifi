import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { createGooglePlaces } from "../src/googlePlaces.js";

process.env.NODE_ENV = "test";
process.env.ADMIN_TOKEN = "test-admin-token";
process.env.SESSION_SECRET = "test-session-secret";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
process.env.DATABASE_URL = "";
process.env.GOOGLE_PLACES_API_KEY = "test-places-key";

const GOOGLE_ID = "ChIJ2fzCmcW7j4AR2JzfXBBoh6E";
const admin = { Authorization: "Bearer test-admin-token" };

function fakeGoogle(photos) {
  return vi.fn(async (url) => {
    const body = url.includes(":searchText")
      ? { places: [{ id: GOOGLE_ID, displayName: { text: "Kopi Uji" }, formattedAddress: "Jl. Uji" }] }
      : url.includes("/media")
        ? { photoUri: "https://lh3.googleusercontent.com/uji" }
        : { photos };
    return { ok: true, status: 200, json: async () => body };
  });
}

const photo = {
  name: `places/${GOOGLE_ID}/photos/abc`,
  authorAttributions: [{ displayName: "Sari", uri: "//maps.google.com/maps/contrib/1" }],
};

describe("createGooglePlaces", () => {
  it("mengembalikan foto beserta nama pemiliknya, dan key hanya di header", async () => {
    const fetchImpl = fakeGoogle([photo]);
    const result = await createGooglePlaces({ apiKey: "rahasia", fetchImpl }).getPhoto(GOOGLE_ID);
    expect(result).toEqual({
      url: "https://lh3.googleusercontent.com/uji",
      authors: [{ name: "Sari", url: "https://maps.google.com/maps/contrib/1" }],
    });
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(url).not.toContain("rahasia");
      expect(init.headers["X-Goog-Api-Key"]).toBe("rahasia");
    }
  });

  it("berhenti memanggil Google saat batas harian habis, lalu mulai lagi besoknya", async () => {
    let day = "2026-01-01";
    const fetchImpl = fakeGoogle([photo]);
    const places = createGooglePlaces({
      apiKey: "k", dailyPhotoLimit: 1, fetchImpl, now: () => new Date(`${day}T10:00:00Z`),
    });
    expect(await places.getPhoto(GOOGLE_ID)).not.toBeNull();
    expect(await places.getPhoto(GOOGLE_ID)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    day = "2026-01-02";
    expect(await places.getPhoto(GOOGLE_ID)).not.toBeNull();
  });

  it("tidak memanggil Google tanpa key", async () => {
    const fetchImpl = fakeGoogle([photo]);
    expect(await createGooglePlaces({ fetchImpl }).getPhoto(GOOGLE_ID)).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("rute foto Google", () => {
  let request;
  beforeAll(async () => {
    vi.resetModules();
    request = supertest((await import("../src/index.js")).default);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("pencocokan hanya untuk admin", async () => {
    await request.get("/api/admin/google-places").expect(401);
    await request.get("/api/admin/google-places/2/candidates").expect(401);
    await request.patch("/api/admin/google-places/2").send({ googlePlaceId: GOOGLE_ID }).expect(401);
  });

  it("admin mencari, menghubungkan, lalu foto tampil untuk publik", async () => {
    vi.stubGlobal("fetch", fakeGoogle([photo]));
    const found = await request.get("/api/admin/google-places/2/candidates").set(admin).expect(200);
    expect(found.body.data[0]).toEqual({ id: GOOGLE_ID, name: "Kopi Uji", address: "Jl. Uji" });

    expect((await request.get("/api/places/2/google-photo").expect(200)).body.data).toBeNull();
    await request.patch("/api/admin/google-places/2").set(admin).send({ googlePlaceId: "../x" }).expect(400);
    await request.patch("/api/admin/google-places/2").set(admin).send({ googlePlaceId: GOOGLE_ID }).expect(200);

    const shown = await request.get("/api/places/2/google-photo").expect(200);
    expect(shown.body.data.authors[0].name).toBe("Sari");
    expect(shown.headers["cache-control"]).toContain("no-store");
  });

  it("halaman tetap aman saat Google error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403 })));
    const { body } = await request.get("/api/places/2/google-photo").expect(200);
    expect(body.data).toBeNull();
  });
});
