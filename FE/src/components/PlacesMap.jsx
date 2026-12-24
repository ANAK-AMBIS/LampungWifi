"use client";

import "leaflet/dist/leaflet.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getPlaces } from "../api";
import { localizeLabel } from "../lib/constants";
import { filtersToQuery } from "../lib/filters";
import { formatMbps } from "../lib/format";
import { withCoordinates } from "../lib/geo";
import { InfoBanner } from "./ui";

const CITY_CENTER = [-5.427, 105.2615];
// Batas tertinggi yang diterima API untuk sekali minta.
const MAX_PLACES = 100;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  // textContent, bukan innerHTML: nama dan alamat ditulis oleh pengguna.
  if (text) node.textContent = text;
  return node;
}

function popupContent(place, openPlace) {
  const root = element("div", "map-popup");
  root.append(
    element("strong", "", place.name),
    element("span", "", localizeLabel(place.category)),
  );
  if (place.address) root.append(element("span", "", place.address));
  const link = element("a", "button button--primary button--small", "Lihat detail");
  link.href = `/places/${place.id}`;
  link.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    openPlace(link.getAttribute("href"));
  });
  root.append(link);
  return root;
}

/** Peta semua tempat yang cocok dengan filter, tidak dibagi per halaman. */
export function PlacesMap({ filters }) {
  const router = useRouter();
  const containerRef = useRef(null);
  const [map, setMap] = useState(null);
  const [state, setState] = useState({ loading: true, error: "", items: [], total: 0 });

  useEffect(() => {
    let instance = null;
    let disposed = false;
    import("leaflet")
      .then((L) => {
        if (disposed) return;
        instance = L.map(containerRef.current, { center: CITY_CENTER, zoom: 12, scrollWheelZoom: false });
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(instance);
        setMap({ L, instance });
      })
      .catch(() => {
        if (!disposed) setState((current) => ({ ...current, error: "Peta gagal dimuat. Coba lagi atau pakai tampilan daftar." }));
      });
    return () => {
      disposed = true;
      instance?.remove();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getPlaces({ ...filtersToQuery(filters), limit: MAX_PLACES, offset: 0, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!controller.signal.aborted) setState({ loading: false, error: "", items: data, total: meta.total ?? data.length });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, error: error.message, items: [], total: 0 });
      });
    return () => controller.abort();
  }, [filters]);

  useEffect(() => {
    if (!map) return undefined;
    const { L, instance } = map;
    const layer = L.featureGroup();
    for (const { place, position } of withCoordinates(state.items)) {
      const label = element("span", "map-marker", place.wifi_speed_mbps ? formatMbps(place.wifi_speed_mbps) : "WiFi");
      L.marker(position, {
        icon: L.divIcon({ className: "", html: label, iconSize: [52, 36], iconAnchor: [26, 40], popupAnchor: [0, -36] }),
        title: place.name,
        alt: place.name,
        riseOnHover: true,
      })
        .bindPopup(() => popupContent(place, router.push), { maxWidth: 240 })
        .addTo(layer);
    }
    layer.addTo(instance);
    if (layer.getLayers().length) {
      instance.fitBounds(layer.getBounds(), { padding: [48, 48], maxZoom: 15 });
    }
    return () => layer.remove();
  }, [map, state.items, router]);

  const shown = withCoordinates(state.items).length;
  const missing = state.items.length - shown;

  return (
    <div className="places-map">
      {state.error ? <InfoBanner tone="danger">{state.error}</InfoBanner> : null}
      <div ref={containerRef} className="places-map__canvas" role="region" aria-label="Peta tempat WiFi" />
      <p className="places-map__note" role="status">
        {state.loading
          ? "Memuat tempat..."
          : [
              shown ? "Angka di peta adalah kecepatan unduh dalam Mbps." : !state.error && "Tidak ada tempat yang bisa ditampilkan di peta.",
              missing > 0 && `${missing} tempat belum punya titik lokasi.`,
              state.total > state.items.length && `Menampilkan ${state.items.length} dari ${state.total} tempat, persempit dengan filter.`,
            ].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}
