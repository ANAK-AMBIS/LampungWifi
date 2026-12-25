"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SubmitPlaceForm } from "../../src/components/SubmitPlaceForm";
import { EmptyState, StatusPill } from "../../src/components/ui";
import { UserBadge } from "../../src/components/UserBadge";
import { localizeLabel } from "../../src/lib/constants";
import { useToast } from "../../src/components/Toast";
import { useAuth } from "../../src/lib/useAuth";

const statusLabels = {
  approved: { label: "Disetujui", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
  pending: { label: "Menunggu", tone: "warning" },
};

export default function DashboardPage() {
  const { user, signOut } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const signingOut = useRef(false);
  const [submissions, setSubmissions] = useState(null);
  const [reviews, setReviews] = useState(null);
  const [tab, setTab] = useState("overview");

  useEffect(() => {
    if (user === null) {
      // Baru saja keluar: ke beranda, bukan ke halaman login lagi.
      router.replace(signingOut.current ? "/" : "/api/auth/google");
      return;
    }
    if (!user || tab !== "overview") return;

    fetch("/api/auth/me/submissions")
      .then((r) => r.json())
      .then((d) => setSubmissions(d.data ?? []))
      .catch(() => setSubmissions([]));

    fetch("/api/auth/me/reviews")
      .then((r) => r.json())
      .then((d) => setReviews(d.data ?? []))
      .catch(() => setReviews([]));
  }, [user, router, tab]);

  if (!user) {
    return (
      <main className="static-page">
        <section className="static-card" role="status">
          <p>Memeriksa sesi...</p>
        </section>
      </main>
    );
  }

  const isLoaded = submissions !== null && reviews !== null;

  function handleSignOut() {
    signingOut.current = true;
    signOut().catch(() => {
      signingOut.current = false;
      toast.error("Gagal keluar, kamu masih masuk. Coba lagi.");
    });
  }

  return (
    <main className="static-page dashboard">
      <section className="static-card dashboard-profile">
        <div className="dashboard-profile__person">
          {user.picture ? (
            <img className="dashboard-avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="dashboard-avatar" aria-hidden="true">{user.name?.charAt(0) ?? "?"}</span>
          )}
          <div>
            <h1>Hai, {user.name?.split(" ")[0]}!</h1>
            <p>{user.email} <UserBadge role={user.role} isTrusted={user.isTrusted} /></p>
          </div>
          <button type="button" className="button button--small" onClick={handleSignOut}>Keluar</button>
        </div>
        <div className="segmented" role="group" aria-label="Bagian dashboard">
          <button type="button" aria-pressed={tab === "overview"} onClick={() => setTab("overview")}>Kontribusi saya</button>
          <button type="button" aria-pressed={tab === "submit"} onClick={() => setTab("submit")}>Tambah tempat</button>
        </div>
      </section>

      {tab === "submit" ? (
        <section className="static-card"><SubmitPlaceForm /></section>
      ) : !isLoaded ? (
        <section className="static-card" role="status"><p>Memuat data...</p></section>
      ) : (
        <>
          <dl className="dashboard-stats">
            <div><dt>Tempat dikirim</dt><dd>{submissions.length}</dd></div>
            <div><dt>Disetujui</dt><dd>{submissions.filter((s) => s.status === "approved").length}</dd></div>
            <div><dt>Ulasan ditulis</dt><dd>{reviews.length}</dd></div>
          </dl>

          <section className="static-card">
            <h2>Tempat yang kamu kirim</h2>
            {submissions.length === 0 ? (
              <EmptyState
                title="Belum ada tempat"
                description="Tahu tempat ber-WiFi yang belum terdaftar? Kirim yang pertama."
                action={<button type="button" className="button button--primary" onClick={() => setTab("submit")}>Tambah tempat</button>}
              />
            ) : (
              <ul className="dashboard-list">
                {submissions.map((item) => {
                  const status = statusLabels[item.status] ?? statusLabels.pending;
                  return (
                    <li key={item.id} className="dashboard-item">
                      <div>
                        {item.status === "approved" ? (
                          <Link href={`/places/${item.id}`}>{item.name}</Link>
                        ) : <strong>{item.name}</strong>}
                        <p>{localizeLabel(item.category)}, dikirim {formatDate(item.created_at)}</p>
                      </div>
                      <StatusPill tone={status.tone}>{status.label}</StatusPill>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="static-card">
            <h2>Ulasan kamu</h2>
            {reviews.length === 0 ? (
              <EmptyState
                title="Belum ada ulasan"
                description="Ceritakan WiFi di tempat yang pernah kamu kunjungi."
                action={<Link href="/places" className="button button--primary">Cari tempat</Link>}
              />
            ) : (
              <ul className="dashboard-list">
                {reviews.map((item) => (
                  <li key={item.id} className="dashboard-item">
                    <div>
                      <Link href={`/places/${item.place_id}#ulasan`}>{item.review_title || "Tanpa judul"}</Link>
                      <p>{item.comment}</p>
                      <p>Kecepatan {item.rating_speed}/5, kenyamanan {item.rating_comfort}/5, {formatDate(item.created_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function formatDate(dateString) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const now = new Date();
  const diff = now - date;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) return "hari ini";
  if (days === 1) return "kemarin";
  if (days < 7) return `${days} hari lalu`;
  if (days < 30) return `${Math.floor(days / 7)} minggu lalu`;
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
