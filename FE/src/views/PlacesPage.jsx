"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getPlaces } from "../api";
import {
  accessTypeOptions,
  categoryOptions,
  localizeLabel,
} from "../lib/constants";
import { filtersToQuery } from "../lib/filters";
import { localizeSpeed } from "../lib/pageLabels";
import {
  EmptyState,
  InfoBanner,
  LoadingGrid,
  PlaceCard,
} from "../components/ui";
import { FilterSelect } from "../components/FilterSelect";
import { PlacesMap } from "../components/PlacesMap";

const emptyState = {
  loading: true,
  error: "",
  source: "",
  items: [],
  total: 0,
};

const defaultFilters = {
  q: "",
  category: "all",
  accessType: "all",
  speed: "all",
  outlets: false,
  open24: false,
  wifi: false,
  offset: 0,
};

function buildQueryString(filters) {
  const next = new URLSearchParams();
  if (filters.q) next.set("q", filters.q);
  if (filters.category !== "all") next.set("category", filters.category);
  if (filters.accessType !== "all") next.set("accessType", filters.accessType);
  if (filters.speed !== "all") next.set("speed", filters.speed);
  if (filters.outlets) next.set("outlets", "true");
  if (filters.open24) next.set("open24", "true");
  if (filters.wifi) next.set("wifi", "true");
  if (filters.offset > 0) next.set("offset", String(filters.offset));
  return next.toString();
}

function placesUrl(filters, view) {
  const query = new URLSearchParams(buildQueryString(filters));
  if (view === "peta") query.set("view", view);
  const qs = query.toString();
  return `/places${qs ? `?${qs}` : ""}`;
}

export function PlacesPage({
  filters: initialFilters = defaultFilters,
  initialState = emptyState,
  initialView = "daftar",
}) {
  const router = useRouter();
  const [filters, setFilters] = useState(initialFilters);
  const [state, setState] = useState(initialState);
  const [view, setView] = useState(initialView);
  const [showFilters, setShowFilters] = useState(false);
  const [fetchId, setFetchId] = useState(0);
  const isFirstRender = useRef(true);

  const activeFilters = [
    filters.q && { key: "q", label: `Kata kunci: ${filters.q}` },
    filters.category !== "all" && { key: "category", label: localizeLabel(filters.category) },
    filters.accessType !== "all" && { key: "accessType", label: localizeLabel(filters.accessType) },
    filters.speed !== "all" && { key: "speed", label: localizeSpeed(filters.speed) },
    filters.outlets && { key: "outlets", label: "Colokan" },
    filters.open24 && { key: "open24", label: "24 jam" },
    filters.wifi && { key: "wifi", label: "WiFi aktif" },
  ].filter(Boolean);

  const offset = filters.offset ?? 0;
  const pageSize = 12;
  const currentPage = Math.floor(offset / pageSize) + 1;
  const totalPages = Math.max(1, Math.ceil(state.total / pageSize));
  const hasPrev = offset > 0;
  const hasNext = offset + pageSize < state.total;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFilters(initialFilters);
  }, [initialFilters]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    let active = true;
    const controller = new AbortController();

    async function load() {
      setState((current) => ({ ...current, loading: true, error: "" }));
      try {
        const query = filtersToQuery(filters);
        const response = await getPlaces({
          ...query,
          limit: pageSize,
          offset: offset,
          signal: controller.signal,
        });
        if (!active) return;
        setState({
          loading: false,
          error: "",
          source: response.meta.source,
          items: response.data,
          total: response.meta.total ?? response.data.length,
        });
      } catch (error) {
        if (error.name === "AbortError") return;
        if (!active) return;
        setState({
          loading: false,
          error: error.message,
          source: "",
          items: [],
          total: 0,
        });
      }
    }

    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [fetchId, filters, offset]);

  function updateFilters(nextFilters) {
    router.replace(placesUrl(nextFilters, view), { scroll: false });
    setFilters(nextFilters);
    setFetchId((id) => id + 1);
    setShowFilters(false);
  }

  function applyFilters(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    updateFilters({
      ...filters,
      category: String(formData.get("category") ?? "all"),
      accessType: String(formData.get("accessType") ?? "all"),
      speed: String(formData.get("speed") ?? "all"),
      wifi: formData.get("wifi") === "on",
      outlets: formData.get("outlets") === "on",
      open24: formData.get("open24") === "on",
      offset: 0,
    });
  }

  function removeFilter(key) {
    updateFilters({ ...filters, [key]: defaultFilters[key], offset: 0 });
  }

  function resetFilters() {
    updateFilters({ ...defaultFilters });
  }

  // Disimpan di URL supaya tetap di peta saat kembali dari halaman detail.
  function changeView(nextView) {
    setView(nextView);
    router.replace(placesUrl(filters, nextView), { scroll: false });
  }

  function goToPage(direction) {
    const nextOffset =
      direction === "next" ? offset + pageSize : Math.max(0, offset - pageSize);
    const nextFilters = { ...filters, offset: nextOffset };
    router.replace(placesUrl(nextFilters, view), { scroll: false });
    setFilters(nextFilters);
    setFetchId((id) => id + 1);
  }

  return (
    <main className="page page--list">
      <section className="section section--list">
        <div className="section-header">
          <div>
            <h1>{filters.q ? `Hasil untuk “${filters.q}”` : "Temukan tempat WiFi"}</h1>
            <p>Bandingkan kecepatan, fasilitas, dan jam buka tempat WiFi publik di Bandar Lampung.</p>
          </div>
        </div>

        <div className="places-layout">
          <button
            type="button"
            className="button button--small places-filter-toggle"
            aria-expanded={showFilters}
            aria-controls="filter-tempat"
            onClick={() => setShowFilters((c) => !c)}
          >
            <i className="hgi-stroke hgi-filter-horizontal" aria-hidden="true" />
            {showFilters ? "Tutup filter" : activeFilters.length ? `Filter (${activeFilters.length})` : "Filter"}
          </button>

          <aside
            id="filter-tempat"
            className={`places-filters${showFilters ? " places-filters--open" : ""}`}
          >
            <div className="filter-panel">
              <h2 className="sr-only">Filter</h2>
              {/* key: isi formulir ikut kembali saat filter dihapus dari luar. */}
              <form key={buildQueryString({ ...filters, offset: 0 })} className="filter-form" onSubmit={applyFilters}>
                <FilterSelect
                  label="Kategori"
                  name="category"
                  defaultValue={filters.category}
                  options={[
                    { value: "all", label: "Semua kategori" },
                    ...categoryOptions.map((item) => ({ value: item, label: localizeLabel(item) })),
                  ]}
                />
                <FilterSelect
                  label="Jenis akses"
                  name="accessType"
                  defaultValue={filters.accessType}
                  options={[
                    { value: "all", label: "Semua akses" },
                    ...accessTypeOptions.map((item) => ({ value: item, label: localizeLabel(item) })),
                  ]}
                />
                <FilterSelect
                  label="Kecepatan"
                  name="speed"
                  defaultValue={filters.speed}
                  options={[
                    { value: "all", label: "Semua kecepatan" },
                    { value: "steady", label: "Stabil (20+ Mbps)" },
                    { value: "fast", label: "Cepat (50+ Mbps)" },
                    { value: "ultra", label: "Sangat cepat (100+ Mbps)" },
                  ]}
                />
                <label className="checkbox-field">
                  <input type="checkbox" name="outlets" defaultChecked={filters.outlets} />
                  <span>Ada colokan</span>
                </label>
                <label className="checkbox-field">
                  <input type="checkbox" name="open24" defaultChecked={filters.open24} />
                  <span>Buka 24 jam</span>
                </label>
                <label className="checkbox-field">
                  <input type="checkbox" name="wifi" defaultChecked={filters.wifi} />
                  <span>WiFi aktif</span>
                </label>
                <div className="filter-form__actions">
                  <button type="submit" className="button button--primary">
                    Terapkan
                  </button>
                </div>
              </form>
            </div>
          </aside>

          <div className="places-toolbar">
            <div className="places-header">
              <p className="results-count" role="status">
                {state.loading ? "Memuat..." : `${state.total} tempat ditemukan`}
              </p>
              <div className="places-header__actions">
                <div className="segmented" role="group" aria-label="Tampilan hasil">
                  <button type="button" aria-pressed={view === "daftar"} onClick={() => changeView("daftar")}>Daftar</button>
                  <button type="button" aria-pressed={view === "peta"} onClick={() => changeView("peta")}>Peta</button>
                </div>
              </div>
            </div>

            {activeFilters.length ? (
              <div className="active-filters">
                {activeFilters.map(({ key, label }) => (
                  <button key={key} type="button" className="filter-tag" aria-label={`Hapus filter ${label}`} onClick={() => removeFilter(key)}>
                    {label}
                    <i className="hgi-stroke hgi-cancel-01" aria-hidden="true" />
                  </button>
                ))}
                <button type="button" className="filter-tag filter-tag--clear" onClick={resetFilters}>
                  Hapus semua
                </button>
              </div>
            ) : null}
          </div>

          {/* Results */}
          {view === "peta" ? (
            <PlacesMap filters={filters} />
          ) : (
            <div className="places-results">
              {state.error ? (
                <InfoBanner tone="danger">{state.error}</InfoBanner>
              ) : null}
              {/* Kartu lama tetap ada selama memuat, supaya tinggi halaman dan posisi layar tidak berubah. */}
              {state.loading && !state.items.length ? (
                <LoadingGrid />
              ) : state.error ? null : state.items.length ? (
                <div className={`place-grid${state.loading ? " place-grid--loading" : ""}`} aria-busy={state.loading}>
                  {state.items.map((place) => (
                    <PlaceCard key={place.id} place={place} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Tidak ada tempat yang cocok"
                  description="Coba hapus sebagian filter, atau tambahkan tempat yang kamu tahu."
                  action={
                    activeFilters.length ? (
                      <button type="button" className="button button--primary" onClick={resetFilters}>
                        Hapus semua filter
                      </button>
                    ) : null
                  }
                />
              )}

              {totalPages > 1 ? (
                <nav className="pagination" aria-label="Halaman">
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => goToPage("prev")}
                    disabled={!hasPrev}
                  >
                    Sebelumnya
                  </button>
                  <span className="pagination__info">
                    Halaman {currentPage} dari {totalPages}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => goToPage("next")}
                    disabled={!hasNext}
                  >
                    Selanjutnya
                  </button>
                </nav>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
