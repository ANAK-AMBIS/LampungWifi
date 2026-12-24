"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "../lib/useAuth";
import { UserBadge } from "./UserBadge";

const whatsNewStorageKey = "balamwifi_seen_whats_new";
const whatsNewChangedEvent = "balamwifi_whats_new_changed";

export function ScrollOnRouteChange() {
  const pathname = usePathname();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [pathname]);

  return null;
}

// ScrollOnRouteChange hanya bereaksi saat pathname berubah. Tautan yang cuma
// mengganti filter di halaman yang sama harus menggulir ke atas sendiri.
export function FooterLink({ href, children }) {
  const isSamePage = href.split("?")[0] === usePathname();

  function handleNavigate() {
    if (isSamePage) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <Link href={href} scroll={!isSamePage} onNavigate={handleNavigate}>
      {children}
    </Link>
  );
}

const navLinks = [
  { href: "/places", label: "Cari WiFi" },
  { href: "/submit", label: "Tambah tempat" },
  { href: "/rules", label: "Aturan" },
];

const tabLinks = [
  { href: "/", label: "Beranda", icon: "hgi-home-03" },
  { href: "/places", label: "Cari", icon: "hgi-search-01" },
  { href: "/submit", label: "Tambah", icon: "hgi-add-circle" },
  { href: "/rules", label: "Aturan", icon: "hgi-information-circle" },
];

function isActivePath(pathname, href) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function MainNav() {
  const pathname = usePathname();
  return (
    <nav className="topbar-nav" aria-label="Navigasi utama">
      {navLinks.map((link) => (
        <Link key={link.href} href={link.href} aria-current={isActivePath(pathname, link.href) ? "page" : undefined}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function MobileTabbar() {
  const pathname = usePathname();
  return (
    <nav className="tabbar" aria-label="Navigasi bawah">
      {tabLinks.map((link) => (
        <Link key={link.href} href={link.href} aria-current={isActivePath(pathname, link.href) ? "page" : undefined}>
          <i className={`hgi-stroke ${link.icon}`} aria-hidden="true" />
          <span>{link.label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function TopbarLogin() {
  const { user, signIn } = useAuth();

  return (
    <div className="topbar__login">
      {user ? (
        <Link href="/dashboard" className="login-button" title={user.email} aria-label={`Akun ${user.name}`}>
          {user.picture ? <img src={user.picture} alt="" /> : <i className="hgi-stroke hgi-user-circle" aria-hidden="true" />}
          <span>{user.name}</span>
          <UserBadge role={user.role} isTrusted={user.isTrusted} />
        </Link>
      ) : (
        <button
          type="button"
          className="button button--primary button--small"
          onClick={signIn}
        >
          Masuk
        </button>
      )}
    </div>
  );
}

export function TopbarSearch() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (pathname === "/places") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setQuery(searchParams.get("q") || "");
    } else {
      setQuery("");
    }
  }, [pathname, searchParams]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    // Pertahankan filter di halaman daftar, tapi mulai lagi dari halaman pertama.
    const params = new URLSearchParams(pathname === "/places" ? searchParams.toString() : "");
    params.delete("offset");
    if (query.trim()) {
      params.set("q", query.trim());
    } else {
      params.delete("q");
    }
    router.push(`/places?${params.toString()}`);
  }

  // Beranda sudah punya pencarian besar di hero.
  if (pathname === "/") return null;

  return (
    <form className="topbar-search" role="search" onSubmit={handleSearchSubmit}>
      <i className="hgi-stroke hgi-search-01" aria-hidden="true" />
      <input
        type="search"
        aria-label="Cari tempat"
        placeholder="Cari tempat..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
    </form>
  );
}

export function WhatsNewModal({ version }) {
  const seenWhatsNewVersion = useSyncExternalStore(
    subscribeWhatsNew,
    readSeenWhatsNewVersion,
    () => version,
  );
  const showWhatsNew = seenWhatsNewVersion !== version;

  function closeWhatsNew() {
    dismissWhatsNew(version);
  }

  if (!showWhatsNew) {
    return null;
  }

  return (
    <aside className="whats-new" aria-labelledby="whats-new-title">
        <h2 id="whats-new-title">Ada yang baru di BalamWiFi</h2>
        <p>Login Google sudah aktif untuk mengirim tempat dan menilai WiFi.</p>
        <div className="whats-new__actions">
          <Link
            href="/whats-new"
            className="button button--primary button--small"
            onClick={closeWhatsNew}
          >
            Lihat update
          </Link>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={closeWhatsNew}
          >
            Tutup
          </button>
        </div>
    </aside>
  );
}

function subscribeWhatsNew(onStoreChange) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(whatsNewChangedEvent, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(whatsNewChangedEvent, onStoreChange);
  };
}

// Cadangan di memori kalau localStorage diblokir (mode privat).
let dismissedWhatsNewVersion = "";

function dismissWhatsNew(version) {
  dismissedWhatsNewVersion = version;
  try {
    window.localStorage.setItem(whatsNewStorageKey, version);
  } catch {
    // Tetap tertutup untuk sesi ini lewat cadangan di memori.
  }
  window.dispatchEvent(new Event(whatsNewChangedEvent));
}

function readSeenWhatsNewVersion() {
  try {
    return window.localStorage.getItem(whatsNewStorageKey) ?? dismissedWhatsNewVersion;
  } catch {
    return dismissedWhatsNewVersion;
  }
}
