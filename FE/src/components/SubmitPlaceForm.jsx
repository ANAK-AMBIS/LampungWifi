"use client";

import Link from "next/link";
import { useState } from "react";
import { createPlace } from "../api";
import {
  accessTypeOptions,
  bandOptions,
  categoryOptions,
  defaultSubmissionForm,
  imageToneOptions,
  imageToneLabels,
  localizeLabel,
  passwordSourceOptions,
} from "../lib/constants";
import { SelectField } from "./FormControls";
import { LocationPicker } from "./LocationPicker";
import { compressReviewImage } from "../lib/browserImage";
import { useAuth } from "../lib/useAuth";
import { useToast } from "./Toast";

// Batas panjang alamat di server.
const maxAddressLength = 180;

// Dipakai formulir dan ringkasan yang tampil sebelum login.
const formSteps = [
  { number: 1, title: "Lokasi", description: "Pilih titik di peta, lalu alamat dan kecamatan terisi otomatis." },
  { number: 2, title: "WiFi", description: "Isi yang kamu tahu saja. Password tidak wajib." },
  { number: 3, title: "Fasilitas dan foto", description: "Centang yang benar-benar ada di lokasi." },
];

function FormStep({ number, title, description, children }) {
  return (
    <section className="form-section">
      <div className="form-section-header">
        <span className="form-section-number" aria-hidden="true">{number}</span>
        <div>
          <h3 className="form-section-title">{title}</h3>
          <p className="form-section-description">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function ToggleCard({ name, checked, onChange, title, hint }) {
  return (
    <label className="toggle-card">
      <input type="checkbox" name={name} checked={checked} onChange={onChange} />
      <div>
        <strong>{title}</strong>
        <span>{hint}</span>
      </div>
    </label>
  );
}

export function SubmitPlaceForm() {
  const auth = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(defaultSubmissionForm);
  const [submitting, setSubmitting] = useState(false);
  const [sentName, setSentName] = useState("");
  const [sourceMissing, setSourceMissing] = useState(false);

  function updateField(event) {
    const { name, value, type, checked } = event.target;
    if (name === "passwordSource" || name === "wifiPassword") setSourceMissing(false);
    setForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function handleLocationPick({ latitude, longitude, district, address }) {
    setForm((current) => ({
      ...current,
      latitude: String(latitude),
      longitude: String(longitude),
      district: district || current.district,
      address: address ? address.slice(0, maxAddressLength) : current.address,
    }));
  }

  async function handleImageChange(event) {
    const file = event.target.files?.[0];
    if (!file) {
      setForm((current) => ({ ...current, imageUrl: "" }));
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      event.target.value = "";
      return;
    }
    try {
      const imageUrl = await compressReviewImage(file);
      if (imageUrl.length > 900_000) {
        toast.error("Foto terlalu besar setelah dikompresi, coba foto lain.");
        setForm((current) => ({ ...current, imageUrl: "" }));
        event.target.value = "";
        return;
      }
      setForm((current) => ({ ...current, imageUrl }));
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!auth.user) {
      toast.error("Login Google diperlukan sebelum mengirim tempat.");
      return;
    }
    if (form.wifiPassword && !form.passwordSource) {
      setSourceMissing(true);
      toast.error("Pilih sumber password dulu.");
      return;
    }
    setSubmitting(true);

    try {
      await createPlace({
        ...form,
        passwordSource: form.wifiPassword ? form.passwordSource : "",
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        wifiSpeedMbps: form.wifiSpeedMbps ? Number(form.wifiSpeedMbps) : null,
        uploadMbps: form.uploadMbps ? Number(form.uploadMbps) : null,
        pingMs: form.pingMs ? Number(form.pingMs) : null,
      });

      setSentName(form.name);
      window.scrollTo({ top: 0 });
      setForm(defaultSubmissionForm);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (sentName) {
    return (
      <div className="submit-done" role="status">
        <i className="hgi-stroke hgi-checkmark-circle-02" aria-hidden="true" />
        <h2>{sentName} sudah terkirim</h2>
        <p>Admin akan meninjaunya sebelum tampil di direktori. Statusnya bisa dilihat di dashboard.</p>
        <div className="static-card__actions">
          <Link href="/dashboard" className="button button--primary">Lihat status</Link>
          <button type="button" className="button" onClick={() => setSentName("")}>Tambah tempat lain</button>
        </div>
      </div>
    );
  }

  if (auth.user === null) {
    return (
      <div className="submit-locked">
        <div className="submit-locked__intro">
          <h2>Masuk untuk mulai mengisi</h2>
          <p>Masuk dulu supaya isian kamu tidak hilang. Setelah itu ada tiga bagian yang diisi.</p>
          <button type="button" className="button button--primary" onClick={auth.signIn}>
            Masuk dengan Google
          </button>
        </div>
        {formSteps.map((step) => (
          <FormStep key={step.number} {...step} />
        ))}
      </div>
    );
  }

  return (
    <form className="submit-form" onSubmit={handleSubmit}>
      <FormStep {...formSteps[0]}>
        <LocationPicker onPick={handleLocationPick} />
        <label className="field">
          <span>Nama tempat</span>
          <input name="name" value={form.name} onChange={updateField} minLength={3} maxLength={120} required />
        </label>
        <label className="field">
          <span>Alamat</span>
          <input name="address" value={form.address} onChange={updateField} minLength={6} maxLength={maxAddressLength} required />
        </label>
        <div className="submit-form__grid">
          <label className="field">
            <span>Kecamatan</span>
            <input name="district" value={form.district} onChange={updateField} minLength={2} maxLength={80} required />
          </label>
          <div className="field">
            <span>Kategori</span>
            <SelectField
              name="category"
              ariaLabel="Kategori"
              value={form.category}
              onChange={updateField}
              options={categoryOptions.map((item) => ({ value: item, label: localizeLabel(item) }))}
            />
          </div>
        </div>
      </FormStep>

      <FormStep {...formSteps[1]}>
        <div className="submit-form__grid">
          <label className="field">
            <span>Nama WiFi (SSID)</span>
            <input name="wifiSsid" value={form.wifiSsid} onChange={updateField} placeholder="Contoh: CafeWiFi-5G" maxLength={32} />
          </label>
          <div className="field">
            <span>Cara akses</span>
            <SelectField
              name="wifiAccessType"
              ariaLabel="Cara akses"
              value={form.wifiAccessType}
              onChange={updateField}
              options={accessTypeOptions.map((item) => ({ value: item, label: localizeLabel(item) }))}
            />
          </div>
        </div>
        <div className="submit-form__grid">
          <label className="field">
            <span>Password (opsional)</span>
            <input name="wifiPassword" value={form.wifiPassword} onChange={updateField} placeholder="Hanya jika boleh dibagikan" maxLength={80} autoComplete="off" />
          </label>
          {form.wifiPassword ? (
            <div className="field">
              <span>Sumber password (wajib)</span>
              <SelectField
                name="passwordSource"
                ariaLabel="Sumber password"
                value={form.passwordSource}
                onChange={updateField}
                placeholder="Pilih sumber"
                allowEmpty
                options={passwordSourceOptions.map((item) => ({ value: item, label: localizeLabel(item) }))}
              />
              {sourceMissing ? <small className="field-error" role="alert">Pilih dari mana password ini didapat.</small> : null}
            </div>
          ) : null}
        </div>
        <label className="field">
          <span>Catatan akses (opsional)</span>
          <textarea name="accessNotes" value={form.accessNotes} onChange={updateField} maxLength={220} placeholder="Contoh: tanya kasir setelah pesan." />
        </label>
      </FormStep>

      <FormStep {...formSteps[2]}>
        <div className="toggle-grid">
          <ToggleCard name="wifiAvailable" checked={form.wifiAvailable} onChange={updateField} title="WiFi aktif" hint="Matikan kalau sedang tidak berfungsi." />
          <ToggleCard name="hasPowerOutlets" checked={form.hasPowerOutlets} onChange={updateField} title="Colokan listrik" hint="Bisa dipakai pengunjung." />
          <ToggleCard name="quietZone" checked={form.quietZone} onChange={updateField} title="Area tenang" hint="Nyaman untuk fokus atau rapat online." />
          <ToggleCard name="open24Hours" checked={form.open24Hours} onChange={updateField} title="Buka 24 jam" hint="Termasuk malam hari." />
        </div>
        <label className="field">
          <span>Jam buka (opsional)</span>
          <input name="operatingHours" value={form.operatingHours} onChange={updateField} maxLength={180} placeholder="Contoh: Senin-Jumat 08:00-22:00" />
        </label>
        <label className="field">
          <span>Foto tempat (opsional)</span>
          <input type="file" accept="image/*" onChange={handleImageChange} />
        </label>
        {form.imageUrl ? (
          <img className="submit-form__preview" src={form.imageUrl} alt="Pratinjau foto tempat" />
        ) : null}
      </FormStep>

      <details className="disclosure" onInvalidCapture={(event) => { event.currentTarget.open = true; }}>
        <summary>Detail tambahan (opsional)</summary>
        <div className="disclosure__body">
          <div className="submit-form__grid submit-form__grid--triple">
            <label className="field">
              <span>Unduh (Mbps)</span>
              <input type="number" inputMode="decimal" min="0" max="1000" step="any" name="wifiSpeedMbps" value={form.wifiSpeedMbps} onChange={updateField} placeholder="45" />
            </label>
            <label className="field">
              <span>Unggah (Mbps)</span>
              <input type="number" inputMode="decimal" min="0" max="1000" step="any" name="uploadMbps" value={form.uploadMbps} onChange={updateField} placeholder="20" />
            </label>
            <label className="field">
              <span>Ping (ms)</span>
              <input type="number" inputMode="numeric" min="0" max="1000" step="1" name="pingMs" value={form.pingMs} onChange={updateField} placeholder="12" />
            </label>
          </div>
          <div className="submit-form__grid">
            <div className="field">
              <span>Band WiFi</span>
              <SelectField
                name="wifiBand"
                ariaLabel="Band WiFi"
                value={form.wifiBand}
                onChange={updateField}
                options={bandOptions.map((band) => ({ value: band, label: band === "auto" ? "Tidak tahu" : band }))}
              />
            </div>
            <label className="field">
              <span>Suasana</span>
              <input name="ambienceLabel" value={form.ambienceLabel} onChange={updateField} maxLength={40} placeholder="Contoh: santai, ramai saat sore" />
            </label>
          </div>
          <label className="field">
            <span>Patokan lokasi</span>
            <textarea name="mapContext" value={form.mapContext} onChange={updateField} maxLength={180} placeholder="Contoh: lantai 2, seberang gerbang kampus." />
          </label>
          {form.imageUrl ? null : (
            <div className="field">
              <span>Warna kartu saat belum ada foto</span>
              <SelectField
                name="imageTone"
                ariaLabel="Warna kartu"
                value={form.imageTone}
                onChange={updateField}
                options={imageToneOptions.map((tone) => ({ value: tone, label: imageToneLabels[tone] || tone }))}
              />
            </div>
          )}
          <ToggleCard name="isHype" checked={form.isHype} onChange={updateField} title="Batasi SSID dan password" hint="Hanya pengguna yang sudah masuk yang bisa melihatnya." />
        </div>
      </details>

      <button type="submit" className="button button--primary submit-form__send" disabled={submitting}>
        {submitting ? "Mengirim..." : "Kirim untuk ditinjau"}
      </button>
    </form>
  );
}
