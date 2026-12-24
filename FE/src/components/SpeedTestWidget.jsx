"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { getSpeedHistory, saveSpeedResult } from "../api";
import { useAuth } from "../lib/useAuth";
import { formatDate, formatMbps } from "../lib/format";
import { haversineMeters, formatDistance, getCurrentPosition } from "../lib/geo";
import { InfoBanner, SectionHeader, StatusPill, MetricTile } from "./ui";
import { LoginGate } from "./LoginGate";
import { UserBadge } from "./UserBadge";

// kuota ringkas ~35-45MB, tanpa packetLoss & tanpa 100MB+ chunks
const COMPACT_MEASUREMENTS = [
  { type: "latency", numPackets: 1 },
  { type: "download", bytes: 1e5, count: 1, bypassMinDuration: true },
  { type: "latency", numPackets: 10 },
  { type: "download", bytes: 1e5, count: 5 },
  { type: "download", bytes: 1e6, count: 4 },
  { type: "upload", bytes: 1e5, count: 4 },
  { type: "upload", bytes: 1e6, count: 3 },
  { type: "download", bytes: 1e7, count: 3 },
  { type: "upload", bytes: 1e7, count: 2 },
];

const MAX_DISTANCE_M = Number(process.env.NEXT_PUBLIC_SPEEDTEST_MAX_DISTANCE_M ?? 150);

export function SpeedTestWidget({ place, placeId: placeIdProp, initialStats, initialTests, approvedSsids: approvedSsidsProp, onSaved }) {
  const auth = useAuth();
  const engineRef = useRef(null);
  const lastUpdateRef = useRef(0);
  const [status, setStatus] = useState("idle"); // idle | checking | running | paused | finished | error | saving
  const [live, setLive] = useState({ dl: null, ul: null, ping: null, jitter: null, progress: 0, phase: "" });
  const [history, setHistory] = useState(initialTests || []);
  const [stats, setStats] = useState(initialStats || null);
  const [msg, setMsg] = useState({ tone: "", text: "" });
  const [showAll, setShowAll] = useState(false);

  // Geofence + SSID strict
  const placeId = place?.id ?? placeIdProp;
  const placeLat = place?.latitude ?? null;
  const placeLng = place?.longitude ?? null;
  const hasCoords = placeLat != null && placeLng != null && Number.isFinite(Number(placeLat)) && Number.isFinite(Number(placeLng));
  // approvedSsids: dari props atau dari place.wifi_credentials
  const rawApproved = approvedSsidsProp ?? place?.wifi_credentials ?? [];
  const approvedSsids = Array.isArray(rawApproved)
    ? rawApproved.map((c) => (typeof c === "string" ? c : c.ssid)).filter(Boolean)
    : [];
  // fallback legacy single ssid if no wifi_credentials table
  const effectiveSsids = approvedSsids.length ? approvedSsids : (place?.wifi_ssid ? [place.wifi_ssid] : []);

  const [selectedSsid, setSelectedSsid] = useState("");
  const [confirmConnected, setConfirmConnected] = useState(false);
  const [geo, setGeo] = useState({ status: "idle", distance: null, accuracy: null, lat: null, lng: null, error: "" });
  const [checkingGeo, setCheckingGeo] = useState(false);

  // auto-select first ssid when list loads
  const effectiveSsidsKey = effectiveSsids.join(",");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!selectedSsid && effectiveSsids.length === 1) setSelectedSsid(effectiveSsids[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effectiveSsidsKey stabilizes array dep
  }, [effectiveSsidsKey, selectedSsid]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await getSpeedHistory(placeId, { limit: showAll ? 20 : 5 });
      setHistory(res.data || []);
      if (res.meta?.stats) setStats(res.meta.stats);
    } catch {
      // ignore - widget tetap jalan tanpa history
    }
  }, [placeId, showAll]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!initialTests || initialTests.length === 0) {
        if (active) await fetchHistory();
      } else {
        if (active) {
          if (initialStats) setStats(initialStats);
          setHistory(initialTests);
        }
      }
    })();
    return () => { active = false; };
  }, [fetchHistory, initialTests, initialStats]);

  useEffect(() => {
    return () => {
      if (engineRef.current) {
        try { engineRef.current.pause(); } catch { void 0; }
        engineRef.current = null;
      }
    };
  }, []);

  async function checkLocation() {
    if (!hasCoords) {
      setGeo({ status: "error", distance: null, accuracy: null, lat: null, lng: null, error: "Koordinat tempat belum diatur. Hubungi admin." });
      return null;
    }
    setCheckingGeo(true);
    setGeo((c) => ({ ...c, status: "checking", error: "" }));
    setMsg({ tone: "", text: "" });
    try {
      const pos = await getCurrentPosition({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = pos.coords.accuracy ?? null;
      const dist = haversineMeters(Number(placeLat), Number(placeLng), lat, lng);
      const ok = dist <= MAX_DISTANCE_M;
      setGeo({ status: ok ? "ok" : "out", distance: dist, accuracy, lat, lng, error: ok ? "" : `Di luar jangkauan (${formatDistance(dist)} > ${formatDistance(MAX_DISTANCE_M)}). Mendekat ke lokasi.` });
      if (!ok) {
        setMsg({ tone: "danger", text: `Kamu ${formatDistance(dist)} dari ${place?.name ?? "lokasi"} (±${accuracy ? Math.round(accuracy) + "m" : "?"}). Mendekat dalam ${formatDistance(MAX_DISTANCE_M)} untuk speedtest.` });
      } else {
        setMsg({ tone: "success", text: `Lokasi terverifikasi: ${formatDistance(dist)} dari ${place?.name ?? "lokasi"} (±${accuracy ? Math.round(accuracy) + "m" : "?"}).` });
      }
      return { lat, lng, accuracy, dist, ok };
    } catch (e) {
      const text = e.message || "Gagal mendapatkan lokasi";
      setGeo({ status: "error", distance: null, accuracy: null, lat: null, lng: null, error: text });
      setMsg({ tone: "danger", text });
      return null;
    } finally {
      setCheckingGeo(false);
    }
  }

  async function startTest() {
    if (!auth.user) {
      setMsg({ tone: "danger", text: "Login Google diperlukan untuk menyimpan hasil speedtest." });
      return;
    }
    // SSID strict gate
    if (!effectiveSsids.length) {
      setMsg({ tone: "danger", text: "Tempat ini belum punya SSID terverifikasi, jadi speedtest diblok. Admin perlu approve SSID dulu." });
      return;
    }
    if (!selectedSsid) {
      setMsg({ tone: "danger", text: "Pilih SSID yang kamu pakai sekarang." });
      return;
    }
    if (!effectiveSsids.includes(selectedSsid)) {
      setMsg({ tone: "danger", text: `SSID tidak terdaftar untuk lokasi ini. Pilih: ${effectiveSsids.join(", ")}` });
      return;
    }
    if (!confirmConnected) {
      setMsg({ tone: "danger", text: "Centang konfirmasi bahwa kamu terhubung ke SSID tersebut sekarang." });
      return;
    }
    if (!hasCoords) {
      setMsg({ tone: "danger", text: "Koordinat tempat belum diatur, jadi speedtest diblok. Hubungi admin." });
      return;
    }
    // Geofence gate — always re-check fresh location before running
    setStatus("checking");
    setMsg({ tone: "muted", text: "Memeriksa lokasi..." });
    const loc = await checkLocation();
    if (!loc || !loc.ok) {
      setStatus("error");
      if (loc && !loc.ok) {
        // msg already set
      } else if (!loc) {
        // error already set
      }
      return;
    }

    setMsg({ tone: "", text: "" });
    setStatus("running");
    setLive({ dl: null, ul: null, ping: null, jitter: null, progress: 0, phase: "Memulai..." });

    try {
      const { default: SpeedTest } = await import("@cloudflare/speedtest");
      if (engineRef.current) {
        try { engineRef.current.pause(); } catch { void 0; }
      }
      const engine = new SpeedTest({
        autoStart: false,
        measurements: COMPACT_MEASUREMENTS,
        measureDownloadLoadedLatency: true,
        measureUploadLoadedLatency: true,
      });
      engineRef.current = engine;

      engine.onRunningChange = (running) => {
        if (engine.isFinished) return;
        setStatus(running ? "running" : "paused");
      };

      engine.onResultsChange = () => {
        const now = Date.now();
        if (now - lastUpdateRef.current < 200) return;
        lastUpdateRef.current = now;
        const dlBps = engine.results.getDownloadBandwidth();
        const ulBps = engine.results.getUploadBandwidth();
        const ping = engine.results.getUnloadedLatency();
        const jitter = engine.results.getUnloadedJitter?.();
        let phase = "Mengukur...";
        try {
          const dlPoints = engine.results.getDownloadBandwidthPoints?.() || [];
          const ulPoints = engine.results.getUploadBandwidthPoints?.() || [];
          const totalSteps = COMPACT_MEASUREMENTS.reduce((s, m) => s + (m.count || 0), 0);
          const doneSteps = dlPoints.length + ulPoints.length;
          const pct = Math.min(95, Math.round((doneSteps / totalSteps) * 100));
          if (dlBps && !ulBps) phase = "Download...";
          else if (ulBps) phase = "Upload...";
          else if (ping) phase = "Ping...";
          setLive({
            dl: dlBps ? dlBps / 1e6 : null,
            ul: ulBps ? ulBps / 1e6 : null,
            ping: ping ?? null,
            jitter: jitter ?? null,
            progress: pct,
            phase,
          });
        } catch { setLive((c) => ({ ...c, dl: dlBps ? dlBps / 1e6 : c.dl, ul: ulBps ? ulBps / 1e6 : c.ul, ping: ping ?? c.ping, jitter: jitter ?? c.jitter })); }
      };

      engine.onFinish = async (results) => {
        try {
          const summary = results.getSummary();
          const dlMbps = summary.download ? summary.download / 1e6 : results.getDownloadBandwidth() ? results.getDownloadBandwidth() / 1e6 : 0;
          const ulMbps = summary.upload ? summary.upload / 1e6 : results.getUploadBandwidth() ? results.getUploadBandwidth() / 1e6 : null;
          const pingMs = summary.latency ?? results.getUnloadedLatency() ?? null;
          const jitterMs = summary.jitter ?? results.getUnloadedJitter?.() ?? null;
          const durationMs = results.getTotalDurationMs?.() ?? null;

          setLive((c) => ({ ...c, dl: dlMbps, ul: ulMbps, ping: pingMs, jitter: jitterMs, progress: 100, phase: "Selesai" }));
          setStatus("saving");
          setMsg({ tone: "muted", text: "Menyimpan hasil ke sistem..." });

          let safeRaw = summary;
          try {
            const serialized = JSON.stringify(summary);
            if (serialized.length > 400_000) {
              safeRaw = {
                download: summary.download ?? null,
                upload: summary.upload ?? null,
                latency: summary.latency ?? null,
                jitter: summary.jitter ?? null,
                packetLoss: summary.packetLoss ?? null,
                latencyPoints: Array.isArray(summary.latencyPoints) ? summary.latencyPoints.slice(0, 20) : undefined,
              };
              if (JSON.stringify(safeRaw).length > 400_000) safeRaw = null;
            }
          } catch {
            safeRaw = null;
          }

          await saveSpeedResult(placeId, {
            downloadMbps: Math.round(dlMbps * 10) / 10,
            uploadMbps: ulMbps != null ? Math.round(ulMbps * 10) / 10 : null,
            pingMs: pingMs != null ? Math.round(pingMs) : null,
            jitterMs: jitterMs != null ? Math.round(jitterMs * 10) / 10 : null,
            durationMs: durationMs != null ? Math.round(durationMs) : null,
            rawSummary: safeRaw,
            claimedSsid: selectedSsid,
            userLatitude: loc.lat,
            userLongitude: loc.lng,
            accuracyM: loc.accuracy != null ? Math.round(loc.accuracy) : null,
          });

          setStatus("finished");
          setMsg({ tone: "success", text: `Hasil tersimpan: ${dlMbps.toFixed(1)} Mbps ↓ / ${ulMbps ? ulMbps.toFixed(1) + " Mbps ↑" : "-"} · ping ${pingMs ? Math.round(pingMs) + " ms" : "-"} · SSID ${selectedSsid} · ${formatDistance(loc.dist)}` });
          await fetchHistory();
          if (onSaved) onSaved();
        } catch (err) {
          if (err.message?.includes("Batas 3 tes")) {
            setMsg({ tone: "danger", text: err.message });
            setStatus("error");
          } else if (err.message?.includes("SSID") || err.message?.includes("jangkauan") || err.message?.includes("Koordinat")) {
            setMsg({ tone: "danger", text: err.message });
            setStatus("error");
          } else {
            setMsg({ tone: "danger", text: err.message || "Gagal menyimpan hasil" });
            setStatus("error");
          }
        }
      };

      engine.onError = (e) => {
        setMsg({ tone: "danger", text: String(e) || "Speedtest error" });
        setStatus("error");
      };

      engine.play();
    } catch (e) {
      setMsg({ tone: "danger", text: e.message || "Gagal memulai speedtest" });
      setStatus("error");
    }
  }

  function handlePause() {
    if (!engineRef.current) return;
    if (status === "running") {
      engineRef.current.pause();
      setStatus("paused");
    } else if (status === "paused") {
      engineRef.current.play();
      setStatus("running");
    }
  }

  function handleRestart() {
    if (engineRef.current) {
      try { engineRef.current.restart(); engineRef.current.pause(); } catch { void 0; }
    }
    setStatus("idle");
    setLive({ dl: null, ul: null, ping: null, jitter: null, progress: 0, phase: "" });
    setMsg({ tone: "", text: "" });
    // keep geo verification but allow re-check
  }

  const isRunning = status === "running" || status === "paused" || status === "saving" || status === "checking";
  const dlDisplay = live.dl != null ? `${formatMbps(live.dl)} Mbps` : "-";
  const ulDisplay = live.ul != null ? `${formatMbps(live.ul)} Mbps` : "-";
  const pingDisplay = live.ping != null ? `${Math.round(live.ping)} ms` : "-";
  const jitterDisplay = live.jitter != null ? `${Number(live.jitter).toFixed(1)} ms` : "-";

  const ssidGateOk = effectiveSsids.length > 0 && selectedSsid && effectiveSsids.includes(selectedSsid) && confirmConnected;
  const canStart = auth.user && ssidGateOk && hasCoords && effectiveSsids.length > 0 && !isRunning;

  return (
    <article className="panel">
      <SectionHeader
        title="Tes kecepatan"
        description={`Ukur WiFi langsung dari lokasi. Kamu harus berada dalam ${formatDistance(MAX_DISTANCE_M)} dan terhubung ke WiFi tempat ini.`}
        action={stats?.count ? <StatusPill tone="muted">{stats.count} tes dalam 30 hari</StatusPill> : null}
      />

      {stats?.count ? (
        <dl className="speed-summary">
          <div><dt>Rata-rata unduh</dt><dd>{stats.avg_download != null ? <>{formatMbps(stats.avg_download)} <small>Mbps</small></> : "-"}</dd></div>
          <div><dt>Rata-rata unggah</dt><dd>{stats.avg_upload != null ? <>{formatMbps(stats.avg_upload)} <small>Mbps</small></> : "-"}</dd></div>
          <div><dt>Rata-rata ping</dt><dd>{stats.avg_ping != null ? <>{Math.round(stats.avg_ping)} <small>ms</small></> : "-"}</dd></div>
        </dl>
      ) : null}

      {!hasCoords ? (
        <InfoBanner>Tes belum tersedia karena koordinat tempat ini belum diisi admin.</InfoBanner>
      ) : effectiveSsids.length === 0 ? (
        <InfoBanner>Tes belum tersedia karena belum ada SSID yang disetujui admin untuk tempat ini.</InfoBanner>
      ) : !auth.user ? (
        <LoginGate {...auth} message="Masuk dulu untuk menjalankan tes kecepatan." />
      ) : (
        <>
          <div className="speedtest-gate speedtest-steps">
            <label className="field">
              <span>1. WiFi yang kamu pakai sekarang</span>
              <select value={selectedSsid} onChange={(e) => setSelectedSsid(e.target.value)} required>
                <option value="">Pilih SSID</option>
                {effectiveSsids.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="speedtest-gate__check">
              <input type="checkbox" checked={confirmConnected} onChange={(e) => setConfirmConnected(e.target.checked)} />
              <span>2. Saya sudah terhubung ke <strong>{selectedSsid || "WiFi yang dipilih"}</strong></span>
            </label>
            <div className="speedtest-gate__row">
              <button type="button" className="button button--small" onClick={checkLocation} disabled={checkingGeo}>
                {checkingGeo ? "Memeriksa..." : geo.status === "ok" ? "Cek ulang lokasi" : "3. Cek lokasi"}
              </button>
              <span role="status" className={`speedtest-gate__status${geo.status === "ok" ? " speedtest-gate__status--ok" : geo.status === "out" || geo.status === "error" ? " speedtest-gate__status--bad" : ""}`}>
                {geo.status === "idle" ? "Izinkan akses lokasi saat diminta browser." : null}
                {geo.status === "checking" ? "Memeriksa lokasi..." : null}
                {geo.status === "ok" ? `${formatDistance(geo.distance)} dari lokasi, siap dites` : null}
                {geo.status === "out" ? `${formatDistance(geo.distance)} dari lokasi, terlalu jauh` : null}
                {geo.status === "error" ? geo.error : null}
              </span>
            </div>
            {geo.accuracy != null && geo.accuracy > 80 ? <small className="speedtest-gate__status speedtest-gate__status--warn">Akurasi lokasi rendah (±{Math.round(geo.accuracy)} m). Coba dekat jendela atau di luar ruangan.</small> : null}
          </div>

          {status !== "idle" ? (
            <>
              <div className="quality-grid speedtest-gauge">
                <MetricTile label="Unduh" value={dlDisplay} />
                <MetricTile label="Unggah" value={ulDisplay} />
                <MetricTile label="Ping" value={pingDisplay} />
                <MetricTile label="Jitter" value={jitterDisplay} />
              </div>
              <div className="speedtest-progress">
                <div className="speedtest-progress__track" role="progressbar" aria-label="Kemajuan tes" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(live.progress)}>
                  <div className={`speedtest-progress__bar${status === "error" ? " speedtest-progress__bar--error" : status === "finished" ? " speedtest-progress__bar--done" : ""}`} style={{ width: `${live.progress}%` }} />
                </div>
                <span className="speedtest-progress__label">{live.phase} {isRunning ? `${live.progress}%` : ""} {status === "paused" ? "(dijeda)" : ""} {status === "checking" ? "(memeriksa lokasi)" : ""}</span>
              </div>
            </>
          ) : null}

          {msg.text ? <InfoBanner tone={msg.tone} style={{ marginBottom: 12 }}>{msg.text}</InfoBanner> : null}

          <div className="speedtest-actions">
            {status === "idle" || status === "finished" || status === "error" || status === "checking" ? (
              <button type="button" className="button button--primary" onClick={startTest} disabled={!canStart || checkingGeo}>
                {status === "finished" ? "Tes lagi" : status === "error" ? "Coba lagi" : "Mulai tes"}
              </button>
            ) : null}
            {status === "running" || status === "paused" ? (
              <>
                <button type="button" className="button" onClick={handlePause}>{status === "paused" ? "Lanjutkan" : "Jeda"}</button>
                <button type="button" className="button button--ghost" onClick={handleRestart}>Ulangi</button>
              </>
            ) : null}
          </div>
          {!ssidGateOk ? <p className="form-hint">Pilih SSID dan centang konfirmasi untuk mulai.</p> : null}
          <small className="speedtest-note">Sekitar 25 detik dan 40 MB kuota, maksimal 3 tes per jam di tiap lokasi. Hasil dikirim ke Cloudflare dan disimpan di BalamWiFi bersama lokasi dan SSID untuk audit.</small>
        </>
      )}

      <div className="speedtest-history">
        <h3 className="speedtest-history__head">Riwayat tes</h3>
        {history.length ? (
          <>
            <div className="speedtest-history__list">
              {history.map((t) => (
                <div key={t.id} className="speedtest-history__row">
                  <div className="speedtest-history__values">
                    <strong>{formatMbps(t.download_mbps)} Mbps unduh</strong>
                    {t.upload_mbps != null ? <span>{formatMbps(t.upload_mbps)} Mbps unggah</span> : null}
                    {t.ping_ms != null ? <span>{t.ping_ms} ms ping</span> : null}
                    {t.claimed_ssid ? <span className="speedtest-history__ssid">{t.claimed_ssid}</span> : null}
                    <div className="speedtest-history__meta">
                      {t.tested_by_name}{" "}
                      <UserBadge role={t.tested_by_role} isTrusted={t.tested_by_is_trusted} />
                      {" "}{formatDate(t.created_at)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {stats && stats.total > 5 ? (
              <button type="button" className="button button--small speedtest-history__toggle" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Tampilkan 5 saja" : `Lihat semua (${stats.total})`}
              </button>
            ) : null}
          </>
        ) : (
          <p className="speedtest-empty">Belum ada tes di tempat ini.</p>
        )}
      </div>
    </article>
  );
}
