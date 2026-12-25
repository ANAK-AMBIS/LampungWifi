import { revalidateTag } from "next/cache";
import {
  changesPublicPlaces,
  downstreamHeaders,
  isSafePath,
  readLimitedBody,
  upstreamHeaders,
} from "../../../src/lib/apiProxy.js";

const API_SERVER_URL = process.env.API_SERVER_URL ?? "http://localhost:8787";

async function fetchUpstream(targetUrl, init, canRetry) {
  try {
    return await fetch(targetUrl, { ...init, signal: AbortSignal.timeout(15000) });
  } catch (error) {
    // Koneksi lama yang diputus BE. Penulisan tidak diulang, supaya tidak tersimpan dua kali.
    if (!canRetry || error.name === "TimeoutError") throw error;
    await new Promise((resolve) => setTimeout(resolve, 300));
    return fetch(targetUrl, { ...init, signal: AbortSignal.timeout(15000) });
  }
}

// Proxy semua request /api/* ke server BE (Express).
async function proxy(request, { params }) {
  const { path } = await params;
  if (!isSafePath(path)) return Response.json({ error: "Not found" }, { status: 404 });

  const isRead = request.method === "GET" || request.method === "HEAD";
  const body = isRead ? undefined : await readLimitedBody(request);
  if (body === null) return Response.json({ error: "Kiriman terlalu besar" }, { status: 413 });

  const targetUrl = new URL(`/api/${path.join("/")}`, API_SERVER_URL);
  targetUrl.search = new URL(request.url).search;

  let response;
  try {
    response = await fetchUpstream(
      targetUrl,
      {
        method: request.method,
        headers: upstreamHeaders(request.headers),
        body: body?.byteLength ? body : undefined,
        cache: "no-store",
        redirect: "manual",
      },
      isRead,
    );
  } catch (error) {
    console.error(`[proxy] ${request.method} ${targetUrl.pathname} gagal:`, error?.cause?.code ?? error?.message);
    return Response.json({ error: "Server sedang tidak bisa dihubungi" }, { status: 502 });
  }

  // expire: 0 = langsung hilang, supaya tempat yang ditolak tidak sempat tampil lagi.
  if (!isRead && response.ok && changesPublicPlaces(path)) {
    revalidateTag("places", { expire: 0 });
  }

  return new Response(response.body, {
    status: response.status,
    headers: downstreamHeaders(response.headers),
  });
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
