"use client";

import { legalRules } from "../lib/constants";
import { SubmitPlaceForm } from "../components/SubmitPlaceForm";

export function SubmitPage() {
  return (
    <main className="page">
      <section className="section section--list">
        <div className="section-header">
          <div>
            <h1>Tambahkan tempat WiFi publik</h1>
            <p>
              Bantu komunitas Bandar Lampung menemukan internet yang jelas tanpa
              melanggar privasi. Setiap kiriman masuk moderasi sebelum tampil di
              direktori publik.
            </p>
          </div>
        </div>

        <div className="page-split">
          <aside className="page-split__side">
            <div className="filter-panel">
              <h2>Panduan kontribusi</h2>
              <ul className="policy-list">
                {legalRules.map((rule) => (
                  <li key={rule} className="policy-list__item">
                    <span className="policy-list__dot" aria-hidden="true" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <div className="panel submit-panel">
            <SubmitPlaceForm />
          </div>
        </div>
      </section>
    </main>
  );
}
