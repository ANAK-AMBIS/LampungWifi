"use client";

import { useEffect, useState } from "react";
import { getGooglePlaceCandidates, getGooglePlaceLinks, setGooglePlaceLink } from "../api";
import { googleMapsPlaceUrl } from "./GooglePhoto";
import { InfoBanner, SectionHeader, StatusPill } from "./ui";

/** Admin memilih tempat Google Maps yang cocok, supaya fotonya tidak salah tempat. */
export function GooglePlacesPanel() {
  const [places, setPlaces] = useState([]);
  const [configured, setConfigured] = useState(true);
  const [candidates, setCandidates] = useState(null); // { placeId, items }
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getGooglePlaceLinks()
      .then((response) => {
        if (!active) return;
        setPlaces(response.data);
        setConfigured(response.meta.configured);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      });
    return () => { active = false; };
  }, []);

  async function run(placeId, action) {
    setBusyId(placeId);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusyId(null);
    }
  }

  const search = (placeId) => run(placeId, async () => {
    const response = await getGooglePlaceCandidates(placeId);
    setCandidates({ placeId, items: response.data });
  });

  const link = (placeId, googlePlaceId) => run(placeId, async () => {
    await setGooglePlaceLink(placeId, googlePlaceId);
    setPlaces((current) => current.map((place) => (
      place.id === placeId ? { ...place, google_place_id: googlePlaceId } : place
    )));
    setCandidates(null);
  });

  return (
    <div className="admin-queue google-places">
      <SectionHeader
        title="Foto dari Google Maps"
        description="Cocokkan tempat yang belum punya foto. Fotonya tampil di halaman detail."
      />
      {error ? <InfoBanner tone="danger">{error}</InfoBanner> : null}
      {!configured ? (
        <InfoBanner>Isi GOOGLE_PLACES_API_KEY di BE/.env lalu restart server untuk mulai mencari.</InfoBanner>
      ) : null}
      {places.filter((place) => !place.has_photo).map((place) => (
        <article key={place.id} className="google-places__item">
          <div className="google-places__row">
            <div>
              <h3>{place.name}</h3>
              <p>{place.address}</p>
            </div>
            {place.google_place_id ? <StatusPill tone="success">Terhubung</StatusPill> : null}
            <div className="google-places__actions">
              {place.google_place_id ? (
                <>
                  <a className="button button--small" href={googleMapsPlaceUrl(place.name, place.google_place_id)} target="_blank" rel="noreferrer">Lihat</a>
                  <button type="button" className="button button--small" disabled={busyId === place.id} onClick={() => link(place.id, null)}>Lepas</button>
                </>
              ) : (
                <button type="button" className="button button--small" disabled={!configured || busyId === place.id} onClick={() => search(place.id)}>
                  {busyId === place.id ? "Mencari..." : "Cari tempat"}
                </button>
              )}
            </div>
          </div>
          {candidates?.placeId === place.id ? (
            candidates.items.length ? (
              <ul className="google-places__candidates">
                {candidates.items.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.name}</strong>
                      <p>{item.address}</p>
                      <a href={googleMapsPlaceUrl(item.name, item.id)} target="_blank" rel="noreferrer">Cek di peta</a>
                    </div>
                    <button type="button" className="button button--small button--primary" disabled={busyId === place.id} onClick={() => link(place.id, item.id)}>Pakai ini</button>
                  </li>
                ))}
                <li className="google-credit"><span className="google-credit__source" translate="no">Google Maps</span></li>
              </ul>
            ) : <p>Tidak ada tempat yang cocok.</p>
          ) : null}
        </article>
      ))}
    </div>
  );
}
