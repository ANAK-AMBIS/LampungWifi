export const DEFAULT_IMAGE_HOSTS = "i.ibb.co,images.unsplash.com,lh3.googleusercontent.com";

/** Daftar host dari env, dipakai juga oleh next.config.js. */
export function imageHosts(value) {
  return (value || DEFAULT_IMAGE_HOSTS).split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
}

/**
 * Cara menampilkan foto kiriman pengguna:
 * "inline" = <img> biasa, "remote" = next/image, null = jangan ditampilkan.
 */
export function imageKind(src) {
  if (!src) return null;
  if (/^\/api\/(places|reviews)\/\d+\/image$/.test(src)) return "inline";
  if (/^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(src)) return "inline";
  try {
    const url = new URL(src);
    const known = imageHosts(process.env.NEXT_PUBLIC_IMAGE_HOSTS).includes(url.hostname);
    return url.protocol === "https:" && known ? "remote" : null;
  } catch {
    return null;
  }
}

/** Alamat lengkap untuk JSON-LD, Open Graph, dan sitemap. null = tidak bisa dibagikan. */
export function shareableImageUrl(src, siteUrl) {
  const kind = imageKind(src);
  if (!kind || src.startsWith("data:")) return null;
  return new URL(src, siteUrl).href;
}
