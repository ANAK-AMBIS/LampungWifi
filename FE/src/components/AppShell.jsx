import Link from "next/link";
import { Suspense } from "react";
import {
  FooterLink,
  MainNav,
  MobileTabbar,
  ScrollOnRouteChange,
  TopbarLogin,
  TopbarSearch,
  WhatsNewModal,
} from "./AppShellClient";
import { appVersion } from "../lib/version";

const footerSections = [
  {
    title: "Cari cepat",
    wide: true,
    links: [
      { href: "/places?speed=fast", label: "50 Mbps ke atas" },
      { href: "/places?outlets=true", label: "Ada colokan" },
      { href: "/places?open24=true", label: "Buka 24 jam" },
    ],
  },
  {
    title: "Jelajahi",
    links: [
      { href: "/places", label: "Cari WiFi" },
      { href: "/rules", label: "Aturan" },
      { href: "/submit", label: "Tambah tempat" },
    ],
  },
  {
    title: "Lainnya",
    links: [
      { href: "/whats-new", label: "Yang baru" },
      { href: "/about", label: "Tentang" },
      { href: "/contact", label: "Kontak" },
    ],
  },
];

export function AppShell({ children }) {
  return (
    <>
      <a href="#konten" className="skip-link">Langsung ke konten</a>
      <div className="app-shell">
        <ScrollOnRouteChange />
        <header className="topbar">
          <Link href="/" className="brand" aria-label="BalamWiFi, beranda">
            <i className="hgi-stroke hgi-wifi-01 brand__mark" aria-hidden="true" />
            <span className="brand__wordmark">BalamWiFi</span>
          </Link>
          <MainNav />
          <Suspense fallback={null}>
            <TopbarSearch />
          </Suspense>
          <TopbarLogin />
        </header>

        <div id="konten" tabIndex={-1}>{children}</div>
      </div>

      <footer className="footer">
        <div className="footer__inner">
          <div className="footer__main">
            <div className="footer__brand">
              <h3>BalamWiFi</h3>
              <p className="footer__tagline">
                <span>Temukan tempatmu terhubung.</span>
                <span>Bandar Lampung, selalu online.</span>
              </p>
            </div>
            {footerSections.map((section) => (
              <nav
                key={section.title}
                className={`footer__nav${section.wide ? " footer__nav--wide" : ""}`}
                aria-label={section.title}
              >
                <h4>{section.title}</h4>
                {section.links.map((link) => (
                  <FooterLink key={link.href} href={link.href}>
                    {link.label}
                  </FooterLink>
                ))}
              </nav>
            ))}
          </div>
          <div className="footer__bottom">
            <span>&copy; 2026 BalamWiFi</span>
            <span>Dibuat untuk warga Bandar Lampung.</span>
          </div>
        </div>
      </footer>

      <MobileTabbar />
      <WhatsNewModal version={appVersion} />
    </>
  );
}
