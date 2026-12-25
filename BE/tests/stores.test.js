import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createD1Store } from "../src/d1.js";
import { createMemoryStore, createPostgresStore } from "../src/db.js";
import { createFakeD1 } from "./helpers.js";

// Isi TEST_DATABASE_URL dengan database kosong untuk ikut menguji PostgreSQL.
const stores = {
  memory: async () => createMemoryStore(),
  d1: async () => createD1Store(createFakeD1()),
  ...(process.env.TEST_DATABASE_URL
    ? {
        postgres: async () => {
          process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
          return createPostgresStore();
        },
      }
    : {}),
};

const run = Date.now();

describe.each(Object.keys(stores))("store %s", (name) => {
  let store;
  let count = 0;

  beforeAll(async () => {
    store = await stores[name]();
    await store.initialize();
  });
  afterAll(() => store.close?.());

  async function place(extra = {}) {
    count += 1;
    const created = await store.createPlaceSubmission({
      name: `Tempat ${run}-${count}`,
      category: "Library",
      address: "Jl. Contoh No. 1",
      district: "Kedaton",
      latitude: -5.38,
      longitude: 105.25,
      wifiAvailable: true,
      submitterName: "Sari",
      submitterEmail: "sari@example.com",
      ...extra,
    });
    await store.updateSubmissionStatus(created.id, "approved");
    return created.id;
  }

  const review = (placeId, email, extra = {}) =>
    store.saveReview({
      placeId,
      authorName: "Budi",
      authorEmail: email,
      reviewTitle: "Judul ulasan",
      ratingSpeed: 5,
      ratingComfort: 5,
      comment: "Komentar yang cukup panjang",
      ...extra,
    });

  it("menyimpan satu ulasan per anggota per tempat", async () => {
    const id = await place();
    expect((await review(id, "a@example.com")).updated).toBe(false);
    const second = await review(id, "a@example.com", { ratingSpeed: 1, ratingComfort: 1, comment: "Berubah pikiran sekarang" });
    expect(second.updated).toBe(true);
    await review(id, "b@example.com");

    const detail = await store.getPlaceById(id);
    expect(detail.review_count).toBe(2);
    expect(detail.avg_rating).toBe(3);
    expect(detail.reviews.map((item) => item.comment)).toContain("Berubah pikiran sekarang");
  });

  it("membatasi ulasan di detail dan bisa membuka sisanya", async () => {
    const id = await place();
    for (let i = 0; i < 23; i += 1) await review(id, `m${i}@example.com`);
    expect((await store.getPlaceById(id)).reviews).toHaveLength(20);
    const rest = await store.listReviews(id, { limit: 20, offset: 20 });
    expect(rest.data).toHaveLength(3);
    expect(rest.total).toBe(23);
  });

  it("menghapus ulasan dan menghitung ulang nilainya", async () => {
    const id = await place();
    const { review: saved } = await review(id, "a@example.com");
    const list = await store.listAdminReviews({ limit: 100 });
    expect(list.data.find((item) => item.id === saved.id).place_name).toContain("Tempat");
    expect(await store.deleteReview(saved.id)).toBe(id);
    expect(await store.deleteReview(saved.id)).toBeNull();
    expect((await store.getPlaceById(id)).review_count).toBe(0);
  });

  it("menolak ulasan untuk tempat yang belum disetujui dengan 404", async () => {
    const id = await place();
    await store.updateSubmissionStatus(id, "rejected");
    await expect(review(id, "a@example.com")).rejects.toMatchObject({ status: 404 });
  });

  const credential = async (placeId, ssid, password) => {
    const cred = await store.createWifiCredential({
      placeId,
      ssid,
      password,
      passwordSource: "Dari kasir",
      submittedByName: "Budi",
      submittedByEmail: "budi@example.com",
    });
    return cred.id;
  };
  const wifiOf = async (id) => {
    const detail = await store.getPlaceById(id, { isAuthenticated: true });
    return [detail.wifi_ssid, detail.wifi_password];
  };

  it("mencabut WiFi yang ditolak dan kembali ke kredensial sebelumnya", async () => {
    const id = await place({ wifiSsid: "Asli", wifiPassword: "asli-123", passwordSource: "Dari kasir" });
    const cred = await credential(id, "Baru", "baru-123");
    await store.updateWifiCredentialStatus(cred, "approved");
    expect(await wifiOf(id)).toEqual(["Baru", "baru-123"]);
    await store.updateWifiCredentialStatus(cred, "rejected");
    expect(await wifiOf(id)).toEqual(["Asli", "asli-123"]);
  });

  it("mengosongkan WiFi kalau tidak ada kredensial lain", async () => {
    const id = await place();
    const cred = await credential(id, "Satu", "satu-123");
    await store.updateWifiCredentialStatus(cred, "approved");
    await store.updateWifiCredentialStatus(cred, "rejected");
    expect(await wifiOf(id)).toEqual([null, null]);
  });

  it("menolak kiriman yang belum disetujui tanpa mengubah WiFi yang tampil", async () => {
    const id = await place({ wifiSsid: "Asli", wifiPassword: "asli-123", passwordSource: "Dari kasir" });
    const cred = await credential(id, "Asli", "asli-123");
    await store.updateWifiCredentialStatus(cred, "rejected");
    expect(await wifiOf(id)).toEqual(["Asli", "asli-123"]);
  });

  it("tidak menerima penilaian WiFi untuk tempat yang ditolak", async () => {
    const id = await place();
    const cred = await credential(id, "Satu", "satu-123");
    await store.updateWifiCredentialStatus(cred, "approved");
    const rate = (raterEmail) => store.rateWifiCredential(cred, { raterName: "Budi", raterEmail, rating: 4 });
    await rate("a@example.com");
    await expect(rate("a@example.com")).rejects.toMatchObject({ status: 409 });
    await store.updateSubmissionStatus(id, "rejected");
    await expect(rate("b@example.com")).rejects.toMatchObject({ status: 404 });
  });

  it("menghitung satu suara per anggota di ringkasan speedtest", async () => {
    const id = await place();
    const test = (email, downloadMbps) =>
      store.createSpeedTest({
        placeId: id,
        downloadMbps,
        testedByName: "Budi",
        testedByEmail: email,
        claimedSsid: "Satu",
        rawSummary: { a: 1 },
      });
    await test("a@example.com", 20);
    await test("b@example.com", 30);
    for (let i = 0; i < 3; i += 1) await test("curang@example.com", 1000);
    await expect(test("curang@example.com", 1000)).rejects.toMatchObject({ status: 429 });

    const { stats, data, total } = await store.listSpeedTests(id);
    expect(total).toBe(5);
    expect(stats).toMatchObject({ count: 5, testers: 3, avg_download: 30, total: 5 });
    if (name !== "memory") expect(data[0]).not.toHaveProperty("raw_summary");
    expect((await store.getPlaceById(id)).speed_stats.avg_download).toBe(30);
  });

  it("mengingat session yang sudah keluar", async () => {
    const key = `sidik-${run}`;
    expect(await store.isSessionRevoked(key)).toBe(false);
    await store.revokeSession(key, new Date(Date.now() + 60_000));
    await store.revokeSession(key, new Date(Date.now() + 60_000));
    expect(await store.isSessionRevoked(key)).toBe(true);
  });
});
