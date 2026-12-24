import Link from "next/link";

export const metadata = {
  title: "Kontak | BalamWiFi",
  description:
    "Punya info WiFi publik yang valid? Kirim lewat formulir komunitas BalamWiFi supaya bisa ditinjau dan tampil di direktori.",
  openGraph: {
    title: "Kontak | BalamWiFi",
    description: "Kirim tempat atau koreksi data WiFi publik Bandar Lampung.",
    type: "website",
  },
};

export default function Page() {
  return (
    <main className="static-page">
      <section className="static-card">
        <h1>Kirim tempat atau koreksi data.</h1>
        <p>
          Punya info WiFi publik yang valid? Kirim lewat formulir komunitas
          supaya bisa ditinjau dan tampil di direktori.
        </p>
        <p>
          Setiap kiriman ditinjau admin sebelum tampil. Login Google dipakai
          untuk mencegah spam dan mencantumkan nama kontributor.
        </p>
        <div className="static-card__actions">
          <Link href="/submit" className="button button--primary">
            Kirim tempat
          </Link>
          <Link href="/rules" className="button">
            Baca aturan
          </Link>
        </div>
      </section>
    </main>
  );
}
