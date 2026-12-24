import { describe, it, expect } from "vitest";
import {
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  readSessionToken,
} from "../src/session.js";

const user = { name: "Budi", email: "budi@example.com" };

describe("session token", () => {
  it("membaca token yang sah", () => {
    expect(readSessionToken("rahasia", createSessionToken("rahasia", user)).email).toBe(user.email);
  });

  it("menolak kunci yang salah, kunci kosong, dan token yang diubah", () => {
    const token = createSessionToken("rahasia", user);
    expect(readSessionToken("lain", token)).toBeNull();
    expect(readSessionToken("", token)).toBeNull();
    expect(readSessionToken("rahasia", `${token}x`)).toBeNull();
  });

  it("menolak token yang kedaluwarsa", () => {
    const token = createSessionToken("rahasia", user, 1000);
    expect(readSessionToken("rahasia", token, 1000 + SESSION_MAX_AGE_SECONDS - 1)).not.toBeNull();
    expect(readSessionToken("rahasia", token, 1000 + SESSION_MAX_AGE_SECONDS)).toBeNull();
  });
});
