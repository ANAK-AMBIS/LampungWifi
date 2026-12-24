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
const PAGE_SIZE = 100;

async function getAllPlaces(filters, signal) {
  const query = { ...filtersToQuery(filters), limit: PAGE_SIZE, signal };
  const first = await getPlaces({ ...query, offset: 0 });
  const total = first.meta.total ?? first.data.length;
  const offsets = [];
  for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) offsets.push(offset);
  const rest = await Promise.all(offsets.map((offset) => getPlaces({ ...query, offset })));
  return [first, ...rest].flatMap((page) => page.data);
}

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
  if (place.wifi_available === false) root.append(element("span", "", "WiFi belum pasti"));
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
  const [state, setState] = useState({ loading: true, error: "", items: [] });

  useEffect(() => {
    let instance = null;
    let disposed = false;
    import("leaflet")
      .then((L) => {
        if (disposed) return;
        instance = L.map(containerRef.current, { center: CITY_CENTER, zoom: 12, zoomSnap: 0.5, scrollWheelZoom: false });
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
    getAllPlaces(filters, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setState({ loading: false, error: "", items });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, error: error.message, items: [] });
      });
    return () => controller.abort();
  }, [filters]);

  useEffect(() => {
    if (!map) return undefined;
    const { L, instance } = map;
    const layer = L.featureGroup();
    for (const { place, position } of withCoordinates(state.items)) {
      // Titik kecil untuk yang WiFi-nya belum pasti, supaya peta tidak penuh label.
      const icon = place.wifi_available === false
        ? { html: element("span", "map-dot"), iconSize: [24, 24] }
        : {
            html: element("span", "map-marker", place.wifi_speed_mbps ? formatMbps(place.wifi_speed_mbps) : "WiFi"),
            iconSize: [52, 36],
            iconAnchor: [26, 40],
            popupAnchor: [0, -36],
          };
      L.marker(position, {
        icon: L.divIcon({ className: "", ...icon }),
        zIndexOffset: place.wifi_available === false ? 0 : 1000,
        title: place.name,
        alt: place.name,
        riseOnHover: true,
      })
        .bindPopup(() => popupContent(place, router.push), { maxWidth: 240 })
        .addTo(layer);
    }
    layer.addTo(instance);
    if (layer.getLayers().length) {
      instance.fitBounds(layer.getBounds(), { padding: [28, 28], maxZoom: 15 });
    }
    return () => layer.remove();
  }, [map, state.items, router]);

  const shown = withCoordinates(state.items).length;
  const missing = state.items.length - shown;
  const hasUnknown = state.items.some((place) => place.wifi_available === false);

  return (
    <div className="places-map">
      {state.error ? <InfoBanner tone="danger">{state.error}</InfoBanner> : null}
      <div ref={containerRef} className="places-map__canvas" role="region" aria-label="Peta tempat WiFi" />
      <p className="places-map__note" role="status">
        {state.loading
          ? "Memuat tempat..."
          : [
              shown ? "Angka di peta adalah kecepatan unduh dalam Mbps." : !state.error && "Tidak ada tempat yang bisa ditampilkan di peta.",
              hasUnknown && "Titik kecil: WiFi belum pasti.",
              missing > 0 && `${missing} tempat belum punya titik lokasi.`,
            ].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}
