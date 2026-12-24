"use client";

import { useEffect, useState } from "react";
import { getGooglePhoto } from "../api";

/** Foto dari Google Maps, diminta ulang setiap halaman dibuka. */
export function useGooglePhoto(place) {
  const [photo, setPhoto] = useState(null);
  const placeId = place?.google_place_id && !place.image_url ? place.id : null;

  useEffect(() => {
    if (!placeId) return;
    let active = true;
    getGooglePhoto(placeId)
      .then((response) => {
        if (active) setPhoto(response.data);
      })
      .catch(() => {}); // Tanpa foto, ikon kategori tetap tampil.
    return () => { active = false; };
  }, [placeId]);

  return placeId ? photo : null;
}

export function googleMapsPlaceUrl(name, googlePlaceId) {
  const query = new URLSearchParams({ api: "1", query: name, query_place_id: googlePlaceId });
  return `https://www.google.com/maps/search/?${query}`;
}

/** Atribusi wajib dari Google: nama pemilik foto dan tulisan "Google Maps". */
export function GooglePhotoCredit({ photo, place }) {
  return (
    <p className="google-credit">
      {photo.authors.length ? (
        <span>
          Foto:{" "}
          {photo.authors.map((author, index) => (
            <span key={`${author.name}-${index}`}>
              {index ? ", " : ""}
              {author.url ? (
                <a href={author.url} target="_blank" rel="noreferrer">{author.name}</a>
              ) : author.name}
            </span>
          ))}
        </span>
      ) : null}
      <a
        className="google-credit__source"
        href={googleMapsPlaceUrl(place.name, place.google_place_id)}
        target="_blank"
        rel="noreferrer"
        translate="no"
      >
        Google Maps
      </a>
    </p>
  );
}
