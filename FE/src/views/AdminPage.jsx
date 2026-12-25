"use client";

import { useEffect, useState } from "react";
import {
  getAdminSubmissions,
  updateSubmissionStatus,
  getAdminWifi,
  updateWifiStatus,
  getAdminUsers,
  updateUser,
  getAdminReviews,
  deleteReview,
  logoutAdmin,
} from "../api";
import { localizeLabel } from "../lib/constants";
import { formatDate, formatMbps } from "../lib/format";
import {
  EmptyState,
  InfoBanner,
  LoadingGrid,
  MetricTile,
  SectionHeader,
  StatusPill,
  UserImage,
} from "../components/ui";
import { GooglePlacesPanel } from "../components/GooglePlacesPanel";
import { UserBadge } from "../components/UserBadge";
import { localizeStatus } from "../lib/pageLabels";

export function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [state, setState] = useState({
    loading: true,
    error: "",
    source: "",
    stats: null,
    submissions: [],
  });
  const [wifiQueue, setWifiQueue] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [busyWifiId, setBusyWifiId] = useState(null);
  const [users, setUsers] = useState(null);
  const [busyUserId, setBusyUserId] = useState(null);
  const [reviews, setReviews] = useState({ items: [], total: 0 });
  const [busyReviewId, setBusyReviewId] = useState(null);
  const [tab, setTab] = useState("places");

  useEffect(() => {
    let active = true;

    async function loadQueue() {
      try {
        setState((current) => ({ ...current, loading: true, error: "" }));
        const [response, wifiRes, usersRes, reviewsRes] = await Promise.all([
          getAdminSubmissions(),
          getAdminWifi().catch(() => ({ data: [] })),
          getAdminUsers().catch(() => ({ data: [] })),
          getAdminReviews().catch(() => ({ data: [], meta: { total: 0 } })),
        ]);

        if (!active) {
          return;
        }

        setState({
          loading: false,
          error: "",
          source: response.meta.source,
          stats: response.data.stats,
          submissions: response.data.submissions,
        });
        setWifiQueue(Array.isArray(wifiRes.data) ? wifiRes.data : wifiRes.data || []);
        setUsers(Array.isArray(usersRes.data) ? usersRes.data : []);
        setReviews({ items: reviewsRes.data, total: reviewsRes.meta.total });
      } catch (error) {
        if (!active) {
          return;
        }

        setState({
          loading: false,
          error: error.message,
          source: "",
          stats: null,
          submissions: [],
        });
      }
    }

    loadQueue();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  async function handleLogin(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const token = String(formData.get("adminToken") ?? "").trim();

    if (!token) {
      setLoginError("Token tidak boleh kosong");
      return;
    }

    setLoginError("");

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        setLoginError(payload.error || "Token tidak valid");
        return;
      }

      setIsAuthenticated(true);
    } catch (error) {
      setLoginError(error.message);
    }
  }

  async function handleLogout() {
    try {
      await logoutAdmin();
      setState({ loading: false, error: "", source: "", stats: null, submissions: [] });
      setIsAuthenticated(false);
    } catch (error) {
      setState((current) => ({ ...current, error: `Gagal keluar, kamu masih masuk. ${error.message}` }));
    }
  }

  async function removeReview(review) {
    if (!window.confirm(`Hapus ulasan "${review.review_title}" dari ${review.author_name}? Ini tidak bisa dibatalkan.`)) return;
    setBusyReviewId(review.id);
    try {
      await deleteReview(review.id);
      setReviews((current) => ({
        items: current.items.filter((item) => item.id !== review.id),
        total: current.total - 1,
      }));
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyReviewId(null);
    }
  }

  async function loadMoreReviews() {
    try {
      const page = await getAdminReviews({ offset: reviews.items.length });
      setReviews((current) => ({ items: [...current.items, ...page.data], total: page.meta.total }));
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    }
  }

  async function moderate(placeId, status) {
    setBusyId(placeId);
    try {
      await updateSubmissionStatus(placeId, status);
      const refreshed = await getAdminSubmissions();
      setState({
        loading: false,
        error: "",
        source: refreshed.meta.source,
        stats: refreshed.data.stats,
        submissions: refreshed.data.submissions,
      });
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyId(null);
    }
  }

  async function moderateWifi(credId, status) {
    setBusyWifiId(credId);
    try {
      await updateWifiStatus(credId, status);
      const wifiRes = await getAdminWifi();
      setWifiQueue(Array.isArray(wifiRes.data) ? wifiRes.data : []);
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyWifiId(null);
    }
  }

  async function saveUserRole(userId, patch) {
    setBusyUserId(userId);
    try {
      await updateUser(userId, patch);
      setUsers((current) =>
        current.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
      );
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <main className="page">
      <section className="section">
        <SectionHeader
          title="Moderasi"
          description="Periksa kiriman warga sebelum tampil di direktori."
          action={
            state.stats ? (
              <button type="button" className="button button--small" onClick={handleLogout}>Keluar dari admin</button>
            ) : null
          }
        />

        {state.error ? (
          <InfoBanner tone="danger">{state.error}</InfoBanner>
        ) : null}
        {loginError ? (
          <InfoBanner tone="danger">{loginError}</InfoBanner>
        ) : null}
        {!state.loading && !state.stats ? <form className="admin-token-form" onSubmit={handleLogin}>
          <label className="field">
            <span>Token admin</span>
            <input
              name="adminToken"
              type="password"
              placeholder="Tempel ADMIN_TOKEN"
              autoComplete="off"
            />
          </label>
          <button type="submit" className="button button--primary">
            Masuk
          </button>
        </form> : null}
        {state.loading ? (
          <LoadingGrid />
        ) : !state.stats ? null : (
          <>
            <div className="admin-metrics">
              <MetricTile
                label="Tempat disetujui"
                value={String(state.stats?.total_spots ?? 0)}
              />
              <MetricTile
                label="Menunggu tinjauan"
                value={String(state.stats?.pending_submissions ?? 0)}
              />
              <MetricTile
                label="Ditolak"
                value={String(state.stats?.rejected_submissions ?? 0)}
              />
              <MetricTile
                label="Kontributor aktif"
                value={String(state.stats?.active_contributors ?? 0)}
              />
            </div>

            <div className="segmented" role="group" aria-label="Bagian moderasi">
              {[
                ["places", "Tempat", state.submissions.length],
                ["wifi", "WiFi", wifiQueue.length],
                ["photos", "Foto Google"],
                ["reviews", "Ulasan"],
                ["users", "Pengguna"],
              ].map(([key, label, count]) => (
                <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
                  {label}{count ? <span className="segmented__count">{count}</span> : null}
                </button>
              ))}
            </div>

            {tab === "wifi" ? <div className="admin-queue">
              <SectionHeader title="WiFi baru" description="SSID dan password dari pengguna untuk tempat yang sudah terdaftar." />
              {wifiQueue.length ? wifiQueue.map((c) => (
                <article key={c.id} className="submission-card">
                  <div className="submission-card__copy">
                    <div className="submission-card__head"><div><h3>{c.ssid} <StatusPill tone="info">{c.band}</StatusPill></h3><p>Tempat #{c.place_id}, password: {c.password || "tanpa password"}</p></div><StatusPill tone="warning">{localizeStatus(c.status)}</StatusPill></div>
                    <div className="submission-card__meta">
                      <StatusPill tone="muted">
                        {c.submitted_by_name}
                        <UserBadge role={c.submitted_by_role} isTrusted={c.submitted_by_is_trusted} />
                      </StatusPill>
                      <StatusPill tone="muted">{c.submitted_by_email}</StatusPill>
                      <StatusPill tone="muted">{localizeLabel(c.password_source) || "tanpa sumber"}</StatusPill>
                    </div>
                    <small>Dibuat {formatDate(c.created_at)}</small>
                  </div>
                  <div className="submission-card__actions">
                    <button type="button" className="button button--primary" disabled={busyWifiId === c.id} onClick={() => moderateWifi(c.id, "approved")}>Setujui WiFi</button>
                    <button type="button" className="button button--ghost" disabled={busyWifiId === c.id} onClick={() => moderateWifi(c.id, "rejected")}>Tolak</button>
                  </div>
                </article>
              )) : <EmptyState title="Antrean kosong" description="Tidak ada WiFi yang menunggu persetujuan." />}
            </div> : null}

            {tab === "photos" ? <GooglePlacesPanel /> : null}

            {tab === "reviews" ? <div className="admin-queue">
              <SectionHeader title="Ulasan" description="Ulasan langsung tampil tanpa ditinjau. Hapus yang berisi spam atau data pribadi." />
              {reviews.items.length ? reviews.items.map((review) => (
                <article key={review.id} className="submission-card">
                  <div className="submission-card__copy">
                    <div className="submission-card__head">
                      <div><h3>{review.review_title}</h3><p>{review.place_name}</p></div>
                    </div>
                    <p>Kecepatan {review.rating_speed}/5, kenyamanan {review.rating_comfort}/5</p>
                    <p>{review.comment}</p>
                    <UserImage className="submission-card__photo" src={review.image_url} alt="Foto ulasan" width={320} height={180} />
                    <small>{review.author_name}{review.author_email ? ` (${review.author_email})` : ""}, {formatDate(review.created_at)}</small>
                  </div>
                  <div className="submission-card__actions">
                    <button type="button" className="button button--ghost" disabled={busyReviewId === review.id} onClick={() => removeReview(review)}>
                      {busyReviewId === review.id ? "Menghapus..." : "Hapus ulasan"}
                    </button>
                  </div>
                </article>
              )) : <EmptyState title="Belum ada ulasan" description="Ulasan pengunjung akan muncul di sini." />}
              {reviews.items.length < reviews.total ? (
                <button type="button" className="button button--small" onClick={loadMoreReviews}>Lihat ulasan lain ({reviews.total - reviews.items.length})</button>
              ) : null}
            </div> : null}

            {tab === "places" ? <div className="admin-queue">
              <SectionHeader title="Tempat baru" description="Pastikan alamat, cara akses, dan sumber password jelas." />
              {state.submissions.length ? null : (
                <EmptyState title="Antrean kosong" description="Tidak ada tempat yang menunggu persetujuan." />
              )}
              {state.submissions.map((submission) => (
                <article key={submission.id} className="submission-card">
                  <div className="submission-card__copy">
                    <div className="submission-card__head">
                      <div>
                        <h3>{submission.name}</h3>
                        <p>{submission.address}, {submission.district}</p>
                      </div>
                      <StatusPill
                        tone={
                          submission.status === "pending" ? "warning" : "danger"
                        }
                      >
                        {localizeStatus(submission.status)}
                      </StatusPill>
                    </div>
                    <div className="submission-card__meta">
                      <StatusPill tone="muted">
                        {localizeLabel(submission.category)}
                      </StatusPill>
                      <StatusPill tone="muted">
                        {submission.submitter_name ||
                          "Pengirim tidak diketahui"}
                        <UserBadge role={submission.submitter_role} isTrusted={submission.submitter_is_trusted} />
                      </StatusPill>
                      <StatusPill tone="info">
                        {submission.wifi_speed_mbps
                          ? `${formatMbps(submission.wifi_speed_mbps)} Mbps`
                          : "Kecepatan menunggu"}
                      </StatusPill>
                      {submission.is_hype ? <StatusPill tone="warning">HYPE</StatusPill> : null}
                    </div>
                    <p>
                      {submission.access_notes || "Belum ada catatan akses."}
                    </p>
                    {submission.map_context ? <p>Patokan: {submission.map_context}</p> : null}
                    {submission.operating_hours ? <p>Jam buka: {submission.operating_hours}</p> : null}
                    <UserImage className="submission-card__photo" src={submission.image_url} alt={`Foto ${submission.name}`} width={320} height={180} />
                    <small>
                      Dibuat {formatDate(submission.created_at)}. Password WiFi:{" "}
                      {submission.wifi_password || "tidak ada"}. Sumber
                      password:{" "}
                      {localizeLabel(submission.password_source) ||
                        "belum diisi"}
                      {submission.wifi_ssid ? `, SSID: ${submission.wifi_ssid} (${submission.wifi_band})` : ""}
                    </small>
                  </div>
                  <div className="submission-card__actions">
                    <button
                      type="button"
                      className="button button--primary"
                      disabled={busyId === submission.id}
                      onClick={() => moderate(submission.id, "approved")}
                    >
                      Setujui
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      disabled={busyId === submission.id}
                      onClick={() => moderate(submission.id, "rejected")}
                    >
                      Tolak
                    </button>
                  </div>
                </article>
              ))}
            </div> : null}
          </>
        )}
      </section>

      {state.stats && tab === "users" ? <section className="admin-queue">
        <SectionHeader
          title="Pengguna"
          description="Atur peran dan tanda akun terpercaya."
        />
        {users === null ? (
          <LoadingGrid />
        ) : users.length === 0 ? (
          <p style={{ color: "var(--text-secondary)" }}>Belum ada pengguna terdaftar.</p>
        ) : (
          <div className="users-table-wrap">
            <table className="users-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Peran</th>
                  <th>Terpercaya</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isAdmin = u.role === "admin";
                  return (
                    <tr key={u.id}>
                      <td>
                        {u.name}
                        <UserBadge role={u.role} isTrusted={u.is_trusted} />
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <select
                          aria-label={`Peran ${u.name}`}
                          value={u.role}
                          disabled={busyUserId === u.id}
                          onChange={(e) =>
                            saveUserRole(u.id, {
                              role: e.target.value,
                              isTrusted:
                                e.target.value === "admin" ? false : u.is_trusted,
                            })
                          }
                        >
                          <option value="member">Anggota</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>
                      <td>
                        <label className="checkbox-field">
                          <input
                            type="checkbox"
                            checked={Boolean(u.is_trusted)}
                            disabled={busyUserId === u.id || isAdmin}
                            onChange={(e) =>
                              saveUserRole(u.id, { isTrusted: e.target.checked })
                            }
                          />
                          <span>
                            {isAdmin
                              ? "Tidak perlu untuk admin"
                              : "Centang biru"}
                          </span>
                        </label>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section> : null}
    </main>
  );
}
