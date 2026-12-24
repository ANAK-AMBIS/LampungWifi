import { describe, it, expect, beforeAll } from "vitest";
import supertest from "supertest";
import { createSessionToken } from "../src/session.js";

process.env.NODE_ENV = "test";
process.env.ADMIN_TOKEN = "test-admin-token";
process.env.SESSION_SECRET = "test-session-secret";
process.env.GOOGLE_CLIENT_ID = "test-client-id";
process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
process.env.DATABASE_URL = "";

const PRIVATE =
  /"(submitter_email|author_email|submitted_by_email|rater_email|tested_by_email|ip_hash|user_latitude|user_longitude|accuracy_m|raw_summary)"/;
const admin = { Authorization: "Bearer test-admin-token" };
const session = `session=${createSessionToken("test-session-secret", {
  name: "Budi",
  email: "budi@example.com",
})}`;

let request;

beforeAll(async () => {
  const module = await import("../src/index.js");
  request = supertest(module.default);
});

describe("data pribadi", () => {
  it("tidak ikut di daftar tempat, termasuk password WiFi", async () => {
    const { text, body } = await request.get("/api/places").expect(200);
    expect(text).not.toMatch(PRIVATE);
    expect(text).not.toContain('"wifi_password"');
    for (const place of body.data.filter((p) => p.is_hype && p.wifi_ssid)) {
      expect(place.wifi_ssid).toContain("Login");
    }
  });

  it("tidak ikut di detail tempat, WiFi, dan hasil speedtest", async () => {
    const { body } = await request.get("/api/places/1").expect(200);
    const wifi = await request.get("/api/places/1/wifi").set("Cookie", session).expect(200);
    const saved = await request
      .post("/api/places/1/speedtest")
      .set("Cookie", session)
      .send({
        downloadMbps: 50,
        claimedSsid: wifi.body.data[0].ssid,
        userLatitude: body.data.latitude,
        userLongitude: body.data.longitude,
        accuracyM: 10,
      })
      .expect(201);
    expect(saved.text).not.toMatch(PRIVATE);

    const detail = await request.get("/api/places/1").expect(200);
    const tests = await request.get("/api/places/1/speedtest").expect(200);
    expect(detail.body.data.reviews.length).toBeGreaterThan(0);
    expect(tests.body.data).toHaveLength(1);
    // Tempat 1 adalah tempat hype, jadi SSID disembunyikan dari tamu.
    expect(tests.body.data[0].claimed_ssid).toBeNull();
    for (const response of [detail, tests, wifi]) {
      expect(response.text).not.toMatch(PRIVATE);
    }
  });
});

describe("tempat yang belum disetujui", () => {
  it("disembunyikan dari publik", async () => {
    const { body } = await request.get("/api/places?status=all").expect(200);
    expect(body.data.every((p) => p.status === "approved")).toBe(true);
    for (const path of ["", "/wifi", "/speedtest"]) {
      await request.get(`/api/places/7${path}`).expect(404);
    }
  });

  it("tetap bisa dilihat admin", async () => {
    const { body } = await request.get("/api/places?status=pending").set(admin).expect(200);
    expect(body.data.length).toBeGreaterThan(0);
    await request.get("/api/places/7").set(admin).expect(200);
  });
});

describe("login Google dan cache", () => {
  it("memakai state dan menolak callback tanpa state yang cocok", async () => {
    const start = await request.get("/api/auth/google").expect(302);
    const state = new URL(start.headers.location).searchParams.get("state");
    expect(start.headers["set-cookie"][0]).toContain(`oauth_state=${state}`);
    await request.get("/api/auth/google/callback?code=x").expect(400);
    await request
      .get("/api/auth/google/callback?code=x&state=salah")
      .set("Cookie", `oauth_state=${state}`)
      .expect(400);
  });

  it("melarang cache bersama", async () => {
    const response = await request.get("/api/auth/me").expect(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
  });
});
