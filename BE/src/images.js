// Aturan gambar kiriman pengguna, dipakai bersama oleh Express dan Worker.

const DEFAULT_IMAGE_HOSTS = "i.ibb.co,images.unsplash.com,lh3.googleusercontent.com";
const INLINE_IMAGE =
  /^data:(image\/(?:png|jpeg|webp|gif|avif));base64,([A-Za-z0-9+/]+={0,2})$/;

/** Sekitar 150 KB setelah didekode. */
export const MAX_INLINE_IMAGE_CHARS = 200_000;

function allowedHosts() {
  return (process.env.IMAGE_REMOTE_HOSTS || DEFAULT_IMAGE_HOSTS)
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/** URL gambar yang boleh disimpan, sudah dinormalkan. null = ditolak. */
export function normalizeImageUrl(value) {
  if (/^data:/i.test(value)) {
    return value.length <= MAX_INLINE_IMAGE_CHARS && INLINE_IMAGE.test(value) ? value : null;
  }
  try {
    const url = new URL(value);
    const allowed =
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      allowedHosts().includes(url.hostname);
    return allowed && url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}

/** Isi gambar data: sebagai byte, atau null kalau formatnya tidak dikenal (mis. SVG). */
export function decodeInlineImage(value) {
  const match = INLINE_IMAGE.exec(value ?? "");
  return match ? { type: match[1], bytes: Buffer.from(match[2], "base64") } : null;
}

export const INLINE_IMAGE_HEADERS = {
  "Cache-Control": "private, max-age=300",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
};

/** Ganti gambar data: dengan alamat endpoint-nya, supaya daftar tidak membawa isi gambar. */
export function linkInlineImage(row, basePath) {
  return /^data:/i.test(row?.image_url ?? "")
    ? { ...row, image_url: `${basePath}/${row.id}/image` }
    : row;
}
