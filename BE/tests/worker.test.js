import { beforeAll, describe, expect, it } from "vitest";
import { createSessionToken } from "../src/session.js";
import worker from "../worker/index.ts";
import { createFakeD1 } from "./helpers.js";

const env = {
  ADMIN_TOKEN: "worker-admin-token",
  SESSION_SECRET: "worker-session-secret",
  CORS_ORIGIN: "https://balamwifi.my.id",
};
const origin = "https://balamwifi.my.id";
let ip = 0;

function call(path, { method = "GET", body, headers = {}, bindings = env } = {}) {
  ip += 1;
  return worker.fetch(
    new Request(`https://api.example${path}`, {
      method,
      headers: { "cf-connecting-ip": `10.0.0.${ip}`, ...(method === "GET" ? {} : { origin }), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }),
    bindings,
  );
}
const cookie = (email) => ({ cookie: `session=${createSessionToken(env.SESSION_SECRET, { name: "Budi", email })}` });
const admin = { authorization: `Bearer ${env.ADMIN_TOKEN}` };

beforeAll(() => {
  env.DB = createFakeD1();
});

describe("Worker", () => {
  it("menolak jalan tanpa database atau dengan token contoh", async () => {
    expect((await call("/api/health", { bindings: { ...env, DB: undefined } })).status).toBe(503);
    const bindings = { ...env, ADMIN_TOKEN: "change-this-admin-token" };
    const headers = { authorization: "Bearer change-this-admin-token" };
    expect((await call("/api/admin/users", { bindings, headers })).status).toBe(503);
    expect((await call("/api/admin/users")).status).toBe(401);
  });

  it("menolak origin asing dan penulisan tanpa origin dari browser yang login", async () => {
    expect((await call("/api/places", { headers: { origin: "http://localhost:3000" } })).status).toBe(403);
    const headers = { ...cookie("a@example.com"), origin: "" };
    expect((await call("/api/reviews", { method: "POST", body: {}, headers })).status).toBe(403);
  });

  it("menjalankan alur kiriman, ulasan, dan speedtest", async () => {
    const place = { name: "Kafe Worker", category: "Library", address: "Jl. Contoh 1", district: "Kedaton", latitude: -5.38, longitude: 105.25, wifiSsid: "Rahasia" };
    const created = await call("/api/places", { method: "POST", body: place, headers: cookie("a@example.com") });
    expect(created.status).toBe(201);
    const { id } = (await created.json()).data;

    const speed = { downloadMbps: 50, claimedSsid: "x", userLatitude: -5.38, userLongitude: 105.25 };
    const hidden = await call(`/api/places/${id}/speedtest`, { method: "POST", body: speed, headers: cookie("a@example.com") });
    expect(hidden.status).toBe(404);
    expect(await hidden.text()).not.toContain("Rahasia");

    expect((await call(`/api/admin/submissions/${id}`, { method: "PATCH", body: { status: "approved" }, headers: admin })).status).toBe(200);
    const review = { placeId: id, reviewTitle: "Judul", ratingSpeed: 4, ratingComfort: 4, comment: "Komentar cukup panjang" };
    const send = () => call("/api/reviews", { method: "POST", body: review, headers: cookie("a@example.com") });
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(200);
    const ok = await call(`/api/places/${id}/speedtest`, { method: "POST", body: { ...speed, claimedSsid: "Rahasia" }, headers: cookie("a@example.com") });
    expect(ok.status).toBe(201);
    expect((await (await call(`/api/places/${id}`)).json()).data.review_count).toBe(1);
  });

  it("mematikan session setelah logout, juga untuk admin", async () => {
    const headers = cookie("keluar@example.com");
    expect((await (await call("/api/auth/me", { headers })).json()).user.email).toBe("keluar@example.com");
    await call("/api/auth/logout", { method: "POST", headers });
    expect((await (await call("/api/auth/me", { headers })).json()).user).toBeNull();

    const login = await call("/api/admin/login", { method: "POST", body: { token: env.ADMIN_TOKEN } });
    const session = login.headers.get("set-cookie").split(";")[0];
    expect(session).not.toContain(env.ADMIN_TOKEN);
    expect((await call("/api/admin/users", { headers: { cookie: session } })).status).toBe(200);
    expect((await call("/api/admin/logout", { method: "POST", headers: { cookie: session } })).status).toBe(200);
    expect((await call("/api/admin/users", { headers: { cookie: session } })).status).toBe(401);
  });

  it("membatasi tebakan token admin", async () => {
    const headers = { "cf-connecting-ip": "7.7.7.7" };
    const guess = () => call("/api/admin/login", { method: "POST", body: { token: "tebak" }, headers });
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await guess()).status);
    expect(statuses.at(-2)).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  });
});
