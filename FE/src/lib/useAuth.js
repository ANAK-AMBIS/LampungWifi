"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

// Status login dipakai bersama semua komponen, supaya /api/auth/me cukup
// dipanggil sekali per kunjungan. undefined = masih diperiksa, null = belum login.
let currentUser;
let pending = null;
const listeners = new Set();

function setUser(user) {
  currentUser = user;
  listeners.forEach((notify) => notify());
}

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

function loadUser() {
  if (currentUser !== undefined || pending) return;
  pending = fetch("/api/auth/me")
    .then((res) => res.json())
    .then((data) => setUser(data.user ?? null))
    .catch(() => setUser(null))
    .finally(() => {
      pending = null;
    });
}

export function useAuth() {
  const user = useSyncExternalStore(subscribe, () => currentUser, () => undefined);

  useEffect(loadUser, []);

  const signIn = useCallback(() => {
    window.location.href = "/api/auth/google";
  }, []);

  const signOut = useCallback(async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Gagal keluar. Coba lagi.");
    setUser(null);
  }, []);

  return { user, signIn, signOut, configured: true };
}
