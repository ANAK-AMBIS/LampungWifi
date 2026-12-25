import { beforeAll, describe, expect, it } from "vitest";
import supertest from "supertest";
import { databaseConfig } from "../src/databaseConfig.js";
import { checkEnv } from "../src/env.js";
import { createSessionToken } from "../src/session.js";
import { PNG } from "./helpers.js";

process.env.NODE_ENV = "test";
process.env.ADMIN_TOKEN = "test-admin-token";
process.env.SESSION_SECRET = "test-session-secret";
process.env.INTERNAL_API_KEY = "test-internal-key";
process.env.RATE_LIMIT_MAX = "100";
process.env.DATABASE_URL = "";

const admin = { Authorization: "Bearer test-admin-token" };
let ipCount = 0;
let request;

// Tiap permintaan memakai alamat berbeda, kecuali tes yang menguji batasnya.
const visitor = (ip = `10.1.${Math.floor(ipCount / 250)}.${(ipCount++ % 250) + 1}`) => ({
  "x-internal-key": "test-internal-key",
  "x-client-ip": ip,
});
const login = (email) =>
  `session=${createSessionToken("test-session-secret", { name: "Budi", email })}`;

const submission = {
  name: "Kafe Uji",
  category: "Cafe / Coffee Shop",
  address: "Jl. Contoh No. 1",
  district: "Kedaton",
  latitude: -5.38,
  longitude: 105.25,
};
const review = {
  placeId: 1,
  reviewTitle: "Judul ulasan",
  ratingSpeed: 4,
  ratingComfort: 4,
  comment: "Komentar yang cukup panjang",
};

beforeAll(async () => {
  request = supertest((await import("../src/index.js")).default);
});

describe("batas permintaan", () => {
  it("tidak bisa dihindari dengan X-Forwarded-For palsu", async () => {
    const statuses = await Promise.all(
      Array.from({ length: 101 }, (_, i) =>
        request.get("/api/health").set("X-Forwarded-For", `9.9.9.${i}`).then((r) => r.status),
      ),
    );
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
    // Kunci internal yang salah tidak memberi jatah baru.
    await request.get("/api/health").set({ "x-internal-key": "salah", "x-client-ip": "8.8.8.8" }).expect(429);
    // Pengunjung lain dan render bersama tetap dilayani.
    await request.get("/api/health").set(visitor("8.8.8.8")).expect(200);
    await request.get("/api/health").set("x-internal-key", "test-internal-key").expect(200);
    // Logout tetap bisa.
    await request.post("/api/auth/logout").expect(200);
  });

  it("menghentikan tebakan token admin, tapi tidak pemakaian yang benar", async () => {
    const ip = visitor("7.7.7.7");
    for (let i = 0; i < 10; i += 1) {
      await request.post("/api/admin/login").set(ip).send({ token: `tebak-${i}` }).expect(401);
    }
    await request.post("/api/admin/login").set(ip).send({ token: "tebak" }).expect(429);
    await request.get("/api/admin/users").set(ip).set("Authorization", "Bearer tebak").expect(429);
    for (let i = 0; i < 12; i += 1) {
      await request.get("/api/admin/users").set(visitor("7.7.7.8")).set(admin).expect(200);
    }
  });
});

describe("session", () => {
  it("tidak bisa dipakai lagi setelah logout", async () => {
    const cookie = login("keluar@example.com");
    await request.get("/api/auth/me/reviews").set(visitor()).set("Cookie", cookie).expect(200);
    await request.post("/api/auth/logout").set(visitor()).set("Cookie", cookie).expect(200);
    await request.get("/api/auth/me/reviews").set(visitor()).set("Cookie", cookie).expect(401);
  });

  it("admin memakai session acak, bukan token aslinya, dan bisa keluar", async () => {
    const response = await request.post("/api/admin/login").set(visitor()).send({ token: "test-admin-token" }).expect(200);
    const cookie = response.headers["set-cookie"][0].split(";")[0];
    expect(cookie).not.toContain("test-admin-token");
    await request.get("/api/admin/users").set(visitor()).set("Cookie", cookie).expect(200);
    await request.post("/api/admin/logout").set(visitor()).set("Cookie", cookie).expect(200);
    await request.get("/api/admin/users").set(visitor()).set("Cookie", cookie).expect(401);
    await request.get("/api/admin/users").set(visitor()).set("Cookie", "admin_session=test-admin-token").expect(401);
  });

  it("mengabaikan cookie berbentuk JSON", async () => {
    const cookie = `session=${encodeURIComponent('j:{"a":1}')}`;
    const { body } = await request.get("/api/auth/me").set(visitor()).set("Cookie", cookie).expect(200);
    expect(body.user).toBeNull();
  });
});

describe("gambar", () => {
  const submit = (imageUrl) =>
    request.post("/api/places").set(visitor()).set("Cookie", login("foto@example.com")).send({ ...submission, imageUrl });

  it.each([
    "http://i.ibb.co/a.jpg",
    "HTTPS://evil.example/a.jpg",
    "https://i.ibb.co.evil.example/a.jpg",
    "https://i.ibb.co@evil.example/a.jpg",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/png,<script>",
    `data:image/png;base64,${"A".repeat(200_000)}`,
    "javascript:alert(1)",
  ])("menolak %.40s", async (imageUrl) => {
    await submit(imageUrl).expect(400);
  });

  it("menormalkan host yang diizinkan", async () => {
    const { body } = await submit("HTTPS://I.IBB.CO/a.jpg").expect(201);
    expect(body.data.image_url).toBe("https://i.ibb.co/a.jpg");
  });

  it("tidak ikut di daftar, dan baru bisa dibuka setelah disetujui", async () => {
    const { body } = await submit(PNG).expect(201);
    const { id, image_url: url } = body.data;
    expect(url).toBe(`/api/places/${id}/image`);
    await request.get(url).set(visitor()).expect(404);
    await request.get(url).set(visitor()).set(admin).expect(200);

    const queue = await request.get("/api/admin/submissions").set(visitor()).set(admin).expect(200);
    expect(queue.text).not.toContain("data:image");
    await request.patch(`/api/admin/submissions/${id}`).set(visitor()).set(admin).send({ status: "approved" }).expect(200);
    const image = await request.get(url).set(visitor()).expect(200);
    expect(image.headers["content-type"]).toBe("image/png");
    expect(image.headers["x-content-type-options"]).toBe("nosniff");

    await request.patch(`/api/admin/submissions/${id}`).set(visitor()).set(admin).send({ status: "rejected" }).expect(200);
    await request.get(url).set(visitor()).expect(404);
  });

  it("ulasan dengan foto juga hanya membawa alamatnya", async () => {
    const send = () =>
      request.post("/api/reviews").set(visitor()).set("Cookie", login("ulas@example.com")).send({ ...review, imageUrl: PNG });
    const { body } = await send().expect(201);
    expect(body.data.image_url).toBe(`/api/reviews/${body.data.id}/image`);
    await send().expect(200);
    const detail = await request.get("/api/places/1").set(visitor()).expect(200);
    expect(detail.text).not.toContain("data:image");
    await request.get(body.data.image_url).set(visitor()).expect(200);

    await request.delete(`/api/admin/reviews/${body.data.id}`).set(visitor()).expect(401);
    await request.delete(`/api/admin/reviews/${body.data.id}`).set(visitor()).set(admin).expect(200);
    await request.get(body.data.image_url).set(visitor()).expect(404);
  });
});

describe("speedtest", () => {
  const result = { downloadMbps: 50, claimedSsid: "x", userLatitude: -5.38, userLongitude: 105.25 };
  const send = (id, body) =>
    request.post(`/api/places/${id}/speedtest`).set(visitor()).set("Cookie", login("cepat@example.com")).send(body);

  it("tidak membocorkan tempat yang belum disetujui", async () => {
    const { body } = await request
      .post("/api/places").set(visitor()).set("Cookie", login("rahasia@example.com"))
      .send({ ...submission, wifiSsid: "SSID-Rahasia" }).expect(201);
    const response = await send(body.data.id, result).expect(404);
    expect(response.text).not.toContain("SSID-Rahasia");
    await send(999_999, result).expect(404);
  });

  it("menolak lokasi yang tidak akurat dan ringkasan yang terlalu besar", async () => {
    const { body } = await request.get("/api/places/4").set(visitor()).expect(200);
    const near = {
      downloadMbps: 50,
      claimedSsid: "Nuri-5G",
      userLatitude: body.data.latitude,
      userLongitude: body.data.longitude,
    };
    await send(4, { ...near, accuracyM: 5000 }).expect(403);
    await send(4, { ...near, rawSummary: { a: "x".repeat(9000) } }).expect(400);
    await send(4, { ...near, accuracyM: 20 }).expect(201);
  });
});

describe("permintaan yang tidak wajar", () => {
  it.each(["003", "3.0", "0", "-1", "1e3", "99999999999"])("id %s dijawab 404", async (id) => {
    await request.get(`/api/places/${id}`).set(visitor()).expect(404);
  });

  it("JSON rusak dijawab 400 dan kiriman raksasa 413", async () => {
    const post = (body) => request.post("/api/reviews").set(visitor()).set("Content-Type", "application/json").send(body);
    await post("{rusak").expect(400);
    await post(JSON.stringify({ a: "x".repeat(600_000) })).expect(413);
  });

  it("ulasan untuk tempat yang tidak ada dijawab 404, bukan 500", async () => {
    await request.post("/api/reviews").set(visitor()).set("Cookie", login("a@example.com")).send({ ...review, placeId: 99999 }).expect(404);
  });
});

describe("pengaturan server", () => {
  const good = { NODE_ENV: "production", ADMIN_TOKEN: "a1b2", SESSION_SECRET: "c3d4", INTERNAL_API_KEY: "e5f6" };

  it("menolak rahasia contoh dan kunci internal kosong di production", () => {
    expect(checkEnv(good).fatal).toEqual([]);
    expect(checkEnv({ ...good, ADMIN_TOKEN: "change-this-admin-token" }).fatal).toHaveLength(1);
    expect(checkEnv({ ...good, SESSION_SECRET: "change-me-32chars-random" }).fatal).toHaveLength(1);
    expect(checkEnv({ ...good, INTERNAL_API_KEY: "" }).fatal).toHaveLength(1);
    expect(checkEnv({ ADMIN_TOKEN: "change-this-admin-token" }).fatal).toEqual([]);
  });

  it("selalu memeriksa sertifikat database yang bukan lokal", () => {
    const ssl = (url) => databaseConfig(url).ssl;
    expect(ssl("postgres://u:p@localhost:5432/db")).toBe(false);
    expect(ssl("postgres://u:p@db.example.com/db")).toEqual({ rejectUnauthorized: true });
    // Nama host yang hanya mirip localhost tetap diperiksa.
    expect(ssl("postgres://u:p@localhost.evil.example/db")).toEqual({ rejectUnauthorized: true });
    expect(ssl("postgres://localhost:p@db.example.com/db")).toEqual({ rejectUnauthorized: true });
    const config = databaseConfig("postgres://u:p@db.example.com/db?sslmode=no-verify");
    expect(config.ssl).toEqual({ rejectUnauthorized: true });
    expect(config.connectionString).not.toContain("sslmode");
    expect(ssl("postgres://u:p@db:5432/db?sslmode=disable")).toBe(false);
  });
});
