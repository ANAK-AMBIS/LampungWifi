import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import { isSameName, matchCandidate } from "../src/googleMatch.js";
import { createGooglePlaces, pickPhoto } from "../src/googlePlaces.js";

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

describe("pencocokan kafe", () => {
  const place = { name: "Nuju Coffee Kedaton", latitude: -5.37661, longitude: 105.2486 };
  const good = {
    id: GOOGLE_ID,
    name: "Nuju Coffee - Kedaton",
    location: { latitude: -5.3767, longitude: 105.2487 },
    types: ["coffee_shop", "food"],
    businessStatus: "OPERATIONAL",
  };

  it("menerima nama dan lokasi yang sama", () => {
    expect(matchCandidate(place, [good]).match.id).toBe(GOOGLE_ID);
  });

  it.each([
    ["nama lain", { name: "Kopi Kenangan Kedaton" }],
    ["cabang yang jauh", { location: { latitude: -5.42, longitude: 105.2487 } }],
    ["sudah tutup", { businessStatus: "CLOSED_PERMANENTLY" }],
    ["bukan kafe", { types: ["clothing_store"] }],
    ["tanpa lokasi", { location: undefined }],
  ])("menolak %s", (_label, change) => {
    const result = matchCandidate(place, [{ ...good, ...change }]);
    expect(result.match).toBeNull();
    expect(result.reason).toBeTruthy();
  });

  it("menolak kalau ada dua calon yang sama kuat", () => {
    expect(matchCandidate(place, [good, { ...good, id: "lain" }]).match).toBeNull();
  });

  it("tidak menganggap kata umum sebagai bukti", () => {
    expect(isSameName("Kedai Kopi", "Kedai Kopi Tole")).toBe(false);
    expect(isSameName("El's Coffee House", "Els Coffee")).toBe(true);
  });
});

describe("pemilihan foto", () => {
  const make = (name, widthPx, heightPx, author) => ({
    name, widthPx, heightPx, authorAttributions: [{ displayName: author }],
  });

  it("mendahulukan foto dari kafenya, lalu urutan Google", () => {
    const visitor = make("a", 4000, 3000, "Sari");
    const owner = make("b", 4000, 3000, "Nuju Coffee");
    expect(pickPhoto([visitor, owner], "Nuju Coffee").name).toBe("b");
    expect(pickPhoto([visitor], "Nuju Coffee").name).toBe("a");
  });

  it("melewati foto tegak dan foto kecil", () => {
    expect(pickPhoto([make("a", 3000, 4000, "Nuju Coffee"), make("b", 800, 500, "x")], "Nuju Coffee")).toBeNull();
    expect(pickPhoto(undefined, "Nuju Coffee")).toBeNull();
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
