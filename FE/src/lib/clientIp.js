/** Header internal dari server.js. Nilai dari pengunjung selalu ditimpa. */
export const CLIENT_IP_HEADER = "x-balam-client-ip";

/**
 * Alamat pengunjung. hops = jumlah reverse proxy milik sendiri di depan server ini.
 * Tiap proxy menambah satu alamat di ujung kanan, jadi sisanya tidak dipercaya.
 */
export function visitorIp(forwardedFor, socketAddress, hops) {
  if (hops > 0) {
    const chain = String(forwardedFor ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    const ip = chain.at(-hops);
    if (ip) return ip;
  }
  return socketAddress ?? "";
}

/** Alamat pengunjung di dalam route dan halaman Next. */
export function clientIpFrom(headers) {
  if (process.env.BALAM_CLIENT_IP_READY === "1") return headers.get(CLIENT_IP_HEADER) ?? "";
  // next dev, atau platform yang menulis X-Forwarded-For sendiri.
  return visitorIp(headers.get("x-forwarded-for"), "", 1);
}

/** Header yang membuat BE menghitung batas permintaan per pengunjung. */
export function internalHeaders(headers) {
  const key = process.env.INTERNAL_API_KEY?.trim();
  if (!key) return {};
  // Tanpa alamat yang jelas pun tetap dihitung, bukan dianggap render bersama.
  return headers
    ? { "x-internal-key": key, "x-client-ip": clientIpFrom(headers) || "unknown" }
    : { "x-internal-key": key };
}

/** Pengaturan yang wajib ada sebelum server production jalan. */
export function checkServerEnv(env) {
  const problems = [];
  const key = env.INTERNAL_API_KEY?.trim() ?? "";
  if (!key || /^change[-_ ]/i.test(key)) {
    problems.push("INTERNAL_API_KEY belum diisi. Isi nilai acak yang sama dengan di BE");
  }
  if (!/^\d+$/.test(env.TRUSTED_PROXY_HOPS ?? "")) {
    problems.push(
      "TRUSTED_PROXY_HOPS belum diisi. Isi 0 kalau pengunjung terhubung langsung, atau 1 kalau ada nginx, Caddy, atau Cloudflare Tunnel di depannya",
    );
  }
  return problems;
}
