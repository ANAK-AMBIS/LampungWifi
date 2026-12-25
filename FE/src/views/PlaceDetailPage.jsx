"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createReview, getPlace, getReviews, submitWifiCredential, rateWifiCredential } from "../api";
import { bandOptions, localizeLabel, passwordSourceOptions } from "../lib/constants";
import { buildMapsUrl, formatDate, formatMbps } from "../lib/format";
import { useAuth } from "../lib/useAuth";
import {
  CategoryIcon,
  EmptyState,
  FacilityList,
  InfoBanner,
  LoadingGrid,
  RatingInline,
  ReviewCard,
  SectionHeader,
  StarMeter,
  StatusPill,
  UserImage,
} from "../components/ui";
import { imageKind } from "../lib/images.js";
import { GooglePhotoCredit, useGooglePhoto } from "../components/GooglePhoto";
import { LoginGate } from "../components/LoginGate";
import { StarInput } from "../components/FormControls";
import { useToast } from "../components/Toast";
import { UserBadge } from "../components/UserBadge";
import dynamic from "next/dynamic";
import { compressReviewImage } from "../lib/browserImage";

const SpeedTestWidget = dynamic(
  () => import("../components/SpeedTestWidget").then((m) => m.SpeedTestWidget),
  { ssr: false, loading: () => <LoadingGrid /> },
);

const maxReviewImageBytes = 350 * 1024;

const emptyPlaceState = {
  loading: true,
  error: "",
  place: null,
  source: "",
};

function BandBadge({ band }) {
  const tone = band === "5GHz" ? "info" : band === "2.4GHz" ? "success" : band === "6GHz" ? "warning" : "muted";
  return <StatusPill tone={tone}>{!band || band === "auto" ? "Band belum diketahui" : band}</StatusPill>;
}

export function PlaceDetailPage({ placeId, initialState = emptyPlaceState }) {
  const auth = useAuth();
  const [state, setState] = useState(initialState);
  const googlePhoto = useGooglePhoto(state.place);
  const [googlePhotoFailed, setGooglePhotoFailed] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    authorName: "",
    reviewTitle: "",
    ratingSpeed: 5,
    ratingComfort: 5,
    imageUrl: "",
    comment: "",
  });
  const [reviewMessage, setReviewMessage] = useState({ tone: "", text: "" });
  const [sendingReview, setSendingReview] = useState(false);
  const [moreReviews, setMoreReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [wifiForm, setWifiForm] = useState({ ssid: "", band: "auto", password: "", passwordSource: "", accessNotes: "" });
  const [wifiMessage, setWifiMessage] = useState({ tone: "", text: "" });
  const [sendingWifi, setSendingWifi] = useState(false);
  const [showAllWifi, setShowAllWifi] = useState(false);
  const [wifiRaters, setWifiRaters] = useState({}); // credId -> { rating, comment }
  const [memberDataLoaded, setMemberDataLoaded] = useState(false);
  const [memberDataFailed, setMemberDataFailed] = useState(false);
  const [wifiRateMsg, setWifiRateMsg] = useState({ tone: "", text: "" });

  async function loadMoreReviews() {
    setLoadingReviews(true);
    try {
      const page = await getReviews(placeId, { limit: 20, offset: place.reviews.length + moreReviews.length });
      setMoreReviews((current) => [...current, ...page.data]);
    } catch (error) {
      setReviewMessage({ tone: "danger", text: error.message });
    } finally {
      setLoadingReviews(false);
    }
  }

  async function refreshPlace() {
    const refreshed = await getPlace(placeId);
    setMoreReviews([]);
    setState((current) => ({
      ...current,
      place: refreshed.data,
      source: refreshed.meta.source,
    }));
  }

  async function handleReviewSubmit(event) {
    event.preventDefault();
    if (!auth.user) {
      setReviewMessage({
        tone: "danger",
        text: "Login Google diperlukan sebelum mengirim ulasan.",
      });
      return;
    }
    setSendingReview(true);
    setReviewMessage({ tone: "", text: "" });
    try {
      await createReview({
        placeId: Number(placeId),
        reviewTitle: reviewForm.reviewTitle,
        ratingSpeed: Number(reviewForm.ratingSpeed),
        ratingComfort: Number(reviewForm.ratingComfort),
        imageUrl: reviewForm.imageUrl,
        comment: reviewForm.comment,
      });
      await refreshPlace();
      setReviewForm({ authorName: "", reviewTitle: "", ratingSpeed: 5, ratingComfort: 5, imageUrl: "", comment: "" });
      setReviewMessage({ tone: "success", text: "Ulasan terkirim dan tampil di halaman." });
    } catch (error) {
      setReviewMessage({ tone: "danger", text: error.message });
    } finally {
      setSendingReview(false);
    }
  }

  async function handleReviewImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) { setReviewForm((c) => ({ ...c, imageUrl: "" })); return; }
    if (!file.type.startsWith("image/")) { setReviewMessage({ tone: "danger", text: "File harus berupa gambar." }); event.target.value = ""; return; }
    if (file.size > maxReviewImageBytes) { setReviewMessage({ tone: "danger", text: "Ukuran foto maksimal 350 KB." }); event.target.value = ""; return; }
    try {
      const imageUrl = await compressReviewImage(file);
      setReviewMessage({ tone: "", text: "" });
      setReviewForm((c) => ({ ...c, imageUrl }));
    } catch (error) { setReviewMessage({ tone: "danger", text: error.message }); }
  }

  async function handleWifiSubmit(event) {
    event.preventDefault();
    if (!auth.user) { setWifiMessage({ tone: "danger", text: "Login Google diperlukan sebelum mengirim WiFi." }); return; }
    if (!wifiForm.ssid.trim()) { setWifiMessage({ tone: "danger", text: "SSID wajib diisi." }); return; }
    if (wifiForm.password && !wifiForm.passwordSource) { setWifiMessage({ tone: "danger", text: "Sumber password wajib saat password diisi." }); return; }
    setSendingWifi(true); setWifiMessage({ tone: "", text: "" });
    try {
      await submitWifiCredential(placeId, {
        ssid: wifiForm.ssid.trim(),
        band: wifiForm.band,
        password: wifiForm.password || null,
        passwordSource: wifiForm.passwordSource || null,
      });
      await refreshPlace();
      setWifiForm({ ssid: "", band: "auto", password: "", passwordSource: "", accessNotes: "" });
      setWifiMessage({ tone: "success", text: "WiFi terkirim, menunggu moderasi admin." });
    } catch (error) { setWifiMessage({ tone: "danger", text: error.message }); } finally { setSendingWifi(false); }
  }

  async function handleWifiRating(credId) {
    const draft = wifiRaters[credId] || { rating: 5, comment: "" };
    if (!auth.user) { setWifiRateMsg({ tone: "danger", text: "Login diperlukan untuk rating WiFi." }); return; }
    if (draft.comment && draft.comment.length > 0 && draft.comment.length < 12) { setWifiRateMsg({ tone: "danger", text: "Komentar rating minimal 12 karakter." }); return; }
    try {
      await rateWifiCredential(credId, { rating: Number(draft.rating), comment: draft.comment || null });
      await refreshPlace();
      setWifiRateMsg({ tone: "success", text: "Rating WiFi terkirim!" });
      setWifiRaters((c) => ({ ...c, [credId]: { rating: 5, comment: "" } }));
    } catch (error) { setWifiRateMsg({ tone: "danger", text: error.message }); }
  }

  useEffect(() => {
    if (!state.error || state.place) return;
    let active = true;
    (async () => {
      try {
        const refreshed = await getPlace(placeId);
        if (!active) return;
        setState({ loading: false, error: "", place: refreshed.data, source: refreshed.meta.source });
      } catch { if (!active) return; }
    })();
    return () => { active = false; };
  }, [state.error, state.place, placeId]);

  // Halaman dirender server sebagai tamu, jadi SSID dan password tempat hype
  // masih tersensor. Ambil ulang begitu pengguna diketahui sudah login.
  const maskedForGuest = Boolean(state.place?.is_hype) && !memberDataLoaded;
  const shouldUnmask = Boolean(auth.user) && maskedForGuest;
  useEffect(() => {
    if (!shouldUnmask) return;
    let active = true;
    getPlace(placeId)
      .then((refreshed) => {
        if (!active) return;
        setState((current) => ({ ...current, place: refreshed.data, source: refreshed.meta.source }));
        setMemberDataLoaded(true);
      })
      .catch(() => {
        if (active) setMemberDataFailed(true);
      });
    return () => { active = false; };
  }, [shouldUnmask, placeId]);

  if (state.loading) {
    return <main className="page"><section className="section"><LoadingGrid /></section></main>;
  }
  if (state.error || !state.place) {
    return (
      <main className="page">
        <section className="section">
          <InfoBanner tone="danger">{state.error || "Tempat tidak ditemukan"}</InfoBanner>
          <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
            <button className="button button--primary" onClick={async () => {
              try {
                setState((c) => ({ ...c, loading: true, error: "" }));
                const r = await getPlace(placeId);
                setState({ loading: false, error: "", place: r.data, source: r.meta.source });
              } catch (e) { setState((c) => ({ ...c, loading: false, error: e.message })); }
            }}>Coba lagi</button>
            <Link href="/places" className="button button--ghost">Kembali ke daftar</Link>
          </div>
        </section>
      </main>
    );
  }

  const place = state.place;
  const wifiCreds = place.wifi_credentials || [];
  const visibleWifi = showAllWifi ? wifiCreds : wifiCreds.slice(0, 2);
  const needsLoginForPw = maskedForGuest;
  const hasOwnPhoto = Boolean(imageKind(place.image_url));
  const reviews = [...(place.reviews ?? []), ...moreReviews];
  const showGooglePhoto = Boolean(googlePhoto) && !googlePhotoFailed;

  return (
    <main className="page">
      <Link href="/places" className="back-link">
        <i className="hgi-stroke hgi-arrow-left-01" aria-hidden="true" />
        Semua tempat
      </Link>

      <article className={`detail-hero tone--${place.image_tone || "lagoon"}`}>
        <div className={`detail-hero__media tone-media${hasOwnPhoto || showGooglePhoto ? " detail-hero__media--photo" : ""}`}>
          {hasOwnPhoto ? (
            <UserImage src={place.image_url} alt={`Foto ${place.name}`} width={1180} height={480} sizes="(max-width: 1200px) 100vw, 1180px" priority />
          ) : showGooglePhoto ? (
            // Sengaja bukan next/image: pengoptimalnya menyimpan salinan, dan itu dilarang Google.
            <img src={googlePhoto.url} alt={`Foto ${place.name}`} referrerPolicy="no-referrer" onError={() => setGooglePhotoFailed(true)} />
          ) : (
            <CategoryIcon category={place.category} size={52} />
          )}
        </div>
        {showGooglePhoto ? <GooglePhotoCredit photo={googlePhoto} place={place} /> : null}
        <div className="detail-hero__content">
          <p>{localizeLabel(place.category)}, {place.district}</p>
          <h1>{place.name}</h1>
          <p>{place.address}</p>
          <div className="detail-hero__facts">
            <RatingInline place={place} />
            <span>
              <i className="hgi-stroke hgi-clock-01" aria-hidden="true" />
              {place.operating_hours || "Jam buka belum tersedia"}
            </span>
          </div>
          <FacilityList place={place} />
          {place.map_context ? <p>{place.map_context}</p> : null}
          <div className="detail-hero__actions">
            <a href={buildMapsUrl(place)} target="_blank" rel="noreferrer" className="button button--primary">
              <i className="hgi-stroke hgi-maps-location-01" aria-hidden="true" />
              Lihat di peta
            </a>
            <a href="#ulasan" className="button">Baca ulasan</a>
          </div>
          {place.submitter_name ? (
            <p className="contributor-credit">
              Ditambahkan oleh {place.submitter_name}{" "}
              <UserBadge role={place.submitter_role} isTrusted={place.submitter_is_trusted} />
            </p>
          ) : null}
        </div>
      </article>

      <div className="detail-layout">
        <aside className="detail-layout__side">
          <section className="panel">
            <h2>Akses WiFi</h2>
            {needsLoginForPw ? (
              auth.user ? (
                <p className="form-hint" role="status">
                  {memberDataFailed ? "Data WiFi gagal dimuat. Muat ulang halaman untuk mencoba lagi." : "Memuat data WiFi..."}
                </p>
              ) : (
                <LoginGate {...auth} message="SSID dan password tempat ini hanya untuk pengguna yang sudah masuk." />
              )
            ) : (
              <>
                <AccessRow label="Nama WiFi (SSID)" value={place.wifi_ssid} empty="Belum ada" copyable />
                <AccessRow label="Password" value={place.wifi_password} empty="Tidak ada password publik" copyable />
                {place.wifi_password && place.password_source ? (
                  <AccessRow label="Sumber password" value={localizeLabel(place.password_source)} />
                ) : null}
              </>
            )}
            <AccessRow label="Cara akses" value={localizeLabel(place.wifi_access_type)} empty="Belum diketahui" />
            {place.access_notes ? <AccessRow label="Catatan" value={place.access_notes} /> : null}
          </section>

          {place.related_places?.length ? (
            <section className="panel">
              <h2>Tempat lain di sekitar</h2>
              <div className="related-list">
                {place.related_places.map((item) => (
                  <Link key={item.id} href={`/places/${item.id}`} className="related-card">
                    <strong>{item.name}</strong>
                    <span>{item.wifi_speed_mbps ? `${formatMbps(item.wifi_speed_mbps)} Mbps` : "Belum ada data kecepatan"}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </aside>

        <div className="detail-layout__main">
          <section className="panel">
            <h2>Kecepatan dan kenyamanan</h2>
            <dl className="speed-summary">
              <SpeedItem label="Unduh" value={place.wifi_speed_mbps} unit="Mbps" />
              <SpeedItem label="Unggah" value={place.upload_mbps} unit="Mbps" />
              <SpeedItem label="Ping" value={place.ping_ms} unit="ms" />
            </dl>
            <div className="quality-grid">
              <StarMeter label="Kecepatan menurut pengunjung" value={place.avg_speed_rating} />
              <StarMeter label="Kenyamanan menurut pengunjung" value={place.avg_comfort_rating} />
            </div>
          </section>

          <section className="panel" id="wifi">
            <SectionHeader title="Jaringan WiFi di sini" description="SSID yang sudah diperiksa admin, dengan penilaian pengunjung." />
            {wifiCreds.length ? (
              <div className="wifi-cred-list">
                {visibleWifi.map((cred) => {
                  const draft = wifiRaters[cred.id] || { rating: 5, comment: "" };
                  const setDraft = (patch) => setWifiRaters((c) => ({ ...c, [cred.id]: { ...draft, ...patch } }));
                  return (
                    <div key={cred.id} className="wifi-cred-card">
                      <div className="wifi-cred-card__head">
                        <strong>{cred.ssid}</strong>
                        <BandBadge band={cred.band} />
                        <span className="wifi-cred-card__rating">
                          {cred.avg_rating ? `${Number(cred.avg_rating).toFixed(1)} / 5 (${cred.rating_count} penilaian)` : "Belum dinilai"}
                        </span>
                      </div>
                      <div>
                        {needsLoginForPw ? (
                          <AccessRow label="Password" value={auth.user ? "Memuat..." : "Masuk untuk melihat"} />
                        ) : (
                          <AccessRow label="Password" value={cred.password} empty="Jaringan terbuka" copyable />
                        )}
                        <p className="wifi-cred-card__meta">
                          {cred.password_source ? `${localizeLabel(cred.password_source)}. ` : ""}
                          Dikirim {cred.submitted_by_name}{" "}
                          <UserBadge role={cred.submitted_by_role} isTrusted={cred.submitted_by_is_trusted} />
                          {" "}pada {formatDate(cred.created_at)}
                        </p>
                      </div>
                      {cred.ratings?.length ? (
                        <div className="wifi-cred-card__ratings">
                          {cred.ratings.slice(0, 3).map((r) => (
                            <div key={r.id} className="wifi-rating-mini">
                              <strong>{r.rater_name}</strong>{" "}
                              <UserBadge role={r.rater_role} isTrusted={r.rater_is_trusted} />
                              {" "}{r.rating}/5{r.comment ? `: ${r.comment}` : ""} <small>{formatDate(r.created_at)}</small>
                            </div>
                          ))}
                          {cred.ratings.length > 3 ? <small>+{cred.ratings.length - 3} penilaian lain</small> : null}
                        </div>
                      ) : null}
                      {auth.user ? (
                        <details className="disclosure">
                          <summary>Nilai WiFi ini</summary>
                          <div className="disclosure__body">
                            <StarInput label="Penilaian" value={draft.rating} onChange={(rating) => setDraft({ rating })} />
                            <label className="field">
                              <span>Komentar (opsional, minimal 12 karakter)</span>
                              <input value={draft.comment} onChange={(e) => setDraft({ comment: e.target.value })} placeholder="Contoh: kencang di lantai dua" />
                            </label>
                            <button type="button" className="button button--primary" onClick={() => handleWifiRating(cred.id)}>Kirim penilaian</button>
                          </div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
                {wifiCreds.length > 2 ? (
                  <button type="button" className="button button--small" onClick={() => setShowAllWifi((v) => !v)}>
                    {showAllWifi ? "Tampilkan lebih sedikit" : `Lihat ${wifiCreds.length - 2} jaringan lainnya`}
                  </button>
                ) : null}
                {wifiRateMsg.text ? <InfoBanner tone={wifiRateMsg.tone}>{wifiRateMsg.text}</InfoBanner> : null}
              </div>
            ) : (
              <EmptyState title="Belum ada SSID terverifikasi" description="Tahu nama WiFi di sini? Tambahkan lewat formulir di bawah." />
            )}

            <details className="disclosure">
              <summary>Tambah jaringan WiFi</summary>
              <div className="disclosure__body">
                <LoginGate {...auth} message="Masuk dulu untuk menambahkan jaringan WiFi." />
                {auth.user ? (
                  <form className="review-form" onSubmit={handleWifiSubmit}>
                    <p className="form-hint">Admin memeriksa kiriman ini sebelum tampil.</p>
                    <div className="submit-form__grid">
                      <label className="field"><span>Nama WiFi (SSID)</span><input value={wifiForm.ssid} onChange={(e) => setWifiForm((c) => ({ ...c, ssid: e.target.value }))} placeholder="Contoh: KopiJiwa-5G" required maxLength={32} /></label>
                      <label className="field"><span>Band</span><select value={wifiForm.band} onChange={(e) => setWifiForm((c) => ({ ...c, band: e.target.value }))}>{bandOptions.map((b) => <option key={b} value={b}>{b === "auto" ? "Tidak tahu" : b}</option>)}</select></label>
                    </div>
                    <div className="submit-form__grid">
                      <label className="field"><span>Password (kosongkan jika terbuka)</span><input value={wifiForm.password} onChange={(e) => setWifiForm((c) => ({ ...c, password: e.target.value }))} placeholder="Hanya jika publik" /></label>
                      {wifiForm.password ? (
                        <label className="field"><span>Sumber password</span><select required value={wifiForm.passwordSource} onChange={(e) => setWifiForm((c) => ({ ...c, passwordSource: e.target.value }))}><option value="">Pilih sumber</option>{passwordSourceOptions.map((o) => <option key={o} value={o}>{localizeLabel(o)}</option>)}</select></label>
                      ) : null}
                    </div>
                    {wifiMessage.text ? <InfoBanner tone={wifiMessage.tone}>{wifiMessage.text}</InfoBanner> : null}
                    <button type="submit" className="button button--primary" disabled={sendingWifi}>{sendingWifi ? "Mengirim..." : "Kirim untuk ditinjau"}</button>
                  </form>
                ) : null}
              </div>
            </details>
          </section>

          <section className="panel" id="ulasan">
            <SectionHeader title="Ulasan pengunjung" />
            <div className="review-list">
              {reviews.length ? reviews.map((review) => <ReviewCard key={review.id} review={review} />) : <EmptyState title="Belum ada ulasan" description="Ulasan pertama membantu pengunjung berikutnya." />}
            </div>
            {reviews.length && reviews.length < place.review_count ? (
              <button type="button" className="button button--small" onClick={loadMoreReviews} disabled={loadingReviews}>
                {loadingReviews ? "Memuat..." : `Lihat ulasan lain (${place.review_count - reviews.length})`}
              </button>
            ) : null}
            <details className="disclosure">
              <summary>Tulis ulasan</summary>
              <div className="disclosure__body">
                <LoginGate {...auth} message="Masuk dulu untuk menulis ulasan." />
                {auth.user ? (
                  <form className="review-form" onSubmit={handleReviewSubmit}>
                    <p className="form-hint">Satu akun satu ulasan per tempat. Kiriman baru mengganti ulasanmu yang lama.</p>
                    <div className="submit-form__grid">
                      <StarInput label="Kecepatan" value={reviewForm.ratingSpeed} onChange={(ratingSpeed) => setReviewForm((c) => ({ ...c, ratingSpeed }))} />
                      <StarInput label="Kenyamanan" value={reviewForm.ratingComfort} onChange={(ratingComfort) => setReviewForm((c) => ({ ...c, ratingComfort }))} />
                    </div>
                    <label className="field"><span>Judul</span><input value={reviewForm.reviewTitle} onChange={(e) => setReviewForm((c) => ({ ...c, reviewTitle: e.target.value }))} placeholder="Contoh: WiFi kencang buat deadline" required /></label>
                    <label className="field"><span>Ulasan</span><textarea value={reviewForm.comment} onChange={(e) => setReviewForm((c) => ({ ...c, comment: e.target.value }))} placeholder="Ceritakan kestabilan koneksi, suasana, colokan, atau tempat duduk terbaik." required /></label>
                    <label className="field"><span>Foto (opsional, maksimal 350 KB)</span><input type="file" accept="image/*" onChange={handleReviewImageChange} /></label>
                    {reviewForm.imageUrl ? <img className="review-form__preview" src={reviewForm.imageUrl} alt="Pratinjau foto ulasan" /> : null}
                    <button type="submit" className="button button--primary" disabled={sendingReview}>{sendingReview ? "Mengirim..." : "Terbitkan ulasan"}</button>
                  </form>
                ) : null}
                {reviewMessage.text ? <InfoBanner tone={reviewMessage.tone}>{reviewMessage.text}</InfoBanner> : null}
              </div>
            </details>
          </section>

          <SpeedTestWidget
            place={place}
            placeId={place.id}
            initialStats={place.speed_stats}
            initialTests={place.speed_tests}
            approvedSsids={wifiCreds}
            onSaved={refreshPlace}
          />
        </div>
      </div>
    </main>
  );
}

function SpeedItem({ label, value, unit }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value ? <>{formatMbps(value)} <small>{unit}</small></> : "-"}</dd>
    </div>
  );
}

function AccessRow({ label, value, empty = "-", copyable = false }) {
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} disalin.`);
    } catch {
      toast.error("Tidak bisa menyalin otomatis. Salin manual, ya.");
    }
  }

  return (
    <div className="access-row">
      <div>
        <span>{label}</span>
        <strong>{value || empty}</strong>
      </div>
      {copyable && value ? (
        <button type="button" className="button button--small" onClick={copy} aria-label={`Salin ${label}`}>
          Salin
        </button>
      ) : null}
    </div>
  );
}
