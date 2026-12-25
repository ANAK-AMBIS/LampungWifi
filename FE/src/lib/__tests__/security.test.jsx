import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { JsonLd, placeJsonLd } from '../../components/JsonLd.jsx'
import { ReviewCard } from '../../components/ui.jsx'
import { MAX_BODY_BYTES, changesPublicPlaces, isSafePath, readLimitedBody, upstreamHeaders } from '../apiProxy.js'
import { checkServerEnv, clientIpFrom, internalHeaders, visitorIp } from '../clientIp.js'
import { imageKind, shareableImageUrl } from '../images.js'
import { parsePlaceId } from '../placeId.js'

vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-forwarded-for': '1.2.3.4' }) }))
vi.mock('next/image', () => ({ default: ({ src }) => <img data-optimized src={src} alt="" /> }))

const fetchMock = vi.fn()
beforeEach(() => {
  process.env.INTERNAL_API_KEY = 'kunci'
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  delete process.env.INTERNAL_API_KEY
  delete process.env.BALAM_CLIENT_IP_READY
  vi.unstubAllGlobals()
})

describe('JSON-LD', () => {
  it('isi data tidak bisa menutup tag script', () => {
    const attack = '</script><script>alert(1)</script>'
    const html = renderToStaticMarkup(<JsonLd data={placeJsonLd({ id: 1, name: attack, map_context: attack }, 'https://a.id')} />)
    expect(html.match(/<\/script>/g)).toHaveLength(1)
    const json = html.replace(/^<script[^>]*>|<\/script>$/g, '')
    expect(JSON.parse(json).name).toBe(attack)
  })
})

describe('foto kiriman pengguna', () => {
  it.each(['HTTPS://evil.example/a.jpg', 'https://evil.example/a.jpg', 'http://i.ibb.co/a.jpg', 'data:image/svg+xml;base64,AA', '//evil.example/a.jpg', '/api/places/1/image?x=1', null])(
    'tidak menampilkan %s',
    (src) => {
      expect(imageKind(src)).toBeNull()
      expect(renderToStaticMarkup(<ReviewCard review={{ image_url: src, created_at: '2026-01-01' }} />)).not.toContain('<img')
    },
  )

  it('mengenali host yang diizinkan dan foto dari API', () => {
    expect(imageKind('HTTPS://I.IBB.CO/a.jpg')).toBe('remote')
    expect(imageKind('/api/reviews/12/image')).toBe('inline')
    expect(shareableImageUrl('/api/places/3/image', 'https://a.id')).toBe('https://a.id/api/places/3/image')
    expect(shareableImageUrl('data:image/png;base64,AA', 'https://a.id')).toBeNull()
  })
})

describe('id tempat', () => {
  it('hanya menerima bentuk baku', () => {
    expect(parsePlaceId('3')).toBe(3)
    for (const id of ['003', '3.0', '0', '-3', '3?n=0', '2%3Fn=0', '3e1', '9999999999', '']) expect(parsePlaceId(id)).toBeNull()
  })
})

describe('alamat pengunjung', () => {
  it('tidak percaya X-Forwarded-For dari pengunjung', () => {
    expect(visitorIp('9.9.9.9', '1.1.1.1', 0)).toBe('1.1.1.1')
    expect(visitorIp('9.9.9.9, 2.2.2.2', '10.0.0.1', 1)).toBe('2.2.2.2')
    process.env.BALAM_CLIENT_IP_READY = '1'
    expect(clientIpFrom(new Headers({ 'x-forwarded-for': '9.9.9.9', 'x-balam-client-ip': '1.1.1.1' }))).toBe('1.1.1.1')
  })

  it('tanpa alamat tetap dihitung, bukan dianggap render bersama', () => {
    expect(internalHeaders(new Headers())['x-client-ip']).toBe('unknown')
    expect(internalHeaders()).toEqual({ 'x-internal-key': 'kunci' })
  })

  it('server production butuh kunci dan jumlah proxy yang jelas', () => {
    expect(checkServerEnv({})).toHaveLength(2)
    expect(checkServerEnv({ INTERNAL_API_KEY: 'change-me-same-as-fe', TRUSTED_PROXY_HOPS: '0' })).toHaveLength(1)
    expect(checkServerEnv({ INTERNAL_API_KEY: 'abc', TRUSTED_PROXY_HOPS: '0' })).toEqual([])
  })
})

describe('proxy API', () => {
  it('membuang header internal kiriman pengunjung', () => {
    const headers = upstreamHeaders(new Headers({ 'x-internal-key': 'palsu', 'x-client-ip': '9.9.9.9', 'x-forwarded-for': '1.2.3.4', cookie: 'session=a', host: 'a.id' }))
    expect(headers.get('x-internal-key')).toBe('kunci')
    expect(headers.get('x-client-ip')).toBe('1.2.3.4')
    expect(headers.has('x-forwarded-for')).toBe(false)
    expect(headers.get('cookie')).toBe('session=a')
  })

  it('menolak segmen yang bisa mengubah tujuan', () => {
    expect(isSafePath(['places', '12', 'google-photo'])).toBe(true)
    for (const bad of ['..', '.', 'a/b', '%2e%2e', '2?n=0', '']) expect(isSafePath(['places', bad])).toBe(false)
  })

  it('berhenti membaca kiriman yang terlalu besar', async () => {
    let sent = 0
    const body = new ReadableStream({
      pull(controller) {
        sent += 1
        controller.enqueue(new Uint8Array(64 * 1024))
      },
    })
    expect(await readLimitedBody({ headers: new Headers(), body })).toBeNull()
    expect(sent * 64 * 1024).toBeLessThan(MAX_BODY_BYTES * 2)
    expect(await readLimitedBody({ headers: new Headers({ 'content-length': '99999999' }), body: null })).toBeNull()
  })

  it('menyegarkan daftar setelah moderasi', () => {
    expect(changesPublicPlaces(['admin', 'submissions', '1'])).toBe(true)
    expect(changesPublicPlaces(['reviews'])).toBe(true)
    expect(changesPublicPlaces(['admin', 'login'])).toBe(false)
    expect(changesPublicPlaces(['auth', 'logout'])).toBe(false)
  })
})

describe('data dari server', () => {
  const answer = (data) => Response.json({ data, meta: { source: 'memory', total: data.length } })

  it('hanya menyimpan daftar tanpa filter, sisanya dihitung per pengunjung', async () => {
    const { placesState, placeState } = await import('../serverApi.js')
    fetchMock.mockImplementation(async () => answer([]))
    await placesState({ limit: 6 })
    expect(fetchMock.mock.lastCall[1].next.revalidate).toBe(60)
    expect(fetchMock.mock.lastCall[1].headers).toEqual({ 'x-internal-key': 'kunci' })
    for (const load of [() => placesState({ q: 'kopi' }), () => placesState({ offset: 40 }), () => placeState(3)]) {
      await load()
      expect(fetchMock.mock.lastCall[1].cache).toBe('no-store')
      expect(fetchMock.mock.lastCall[1].headers['x-client-ip']).toBe('1.2.3.4')
    }
  })

  it('sitemap memuat semua tempat dan meng-escape alamat gambar', async () => {
    const page = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, image_url: i ? null : 'https://i.ibb.co/a.jpg?a=1&b=<x>' }))
    fetchMock.mockImplementation(async (url) => answer(url.searchParams.get('offset') === '100' ? [{ id: 101 }] : page))
    const { default: sitemap } = await import('../../../app/sitemap.ts')
    const entries = await sitemap()
    expect(entries.some((entry) => entry.url.endsWith('/places/101'))).toBe(true)
    const image = entries.find((entry) => entry.images).images[0]
    expect(image).toContain('&amp;b=')
    expect(image).not.toMatch(/[<>]/)
  })
})

describe('keluar', () => {
  it('melempar error kalau server gagal, supaya tidak terlihat sudah keluar', async () => {
    const React = await import('react')
    const { flushSync } = await import('react-dom')
    const { createRoot } = await import('react-dom/client')
    const { useAuth } = await import('../useAuth.js')
    fetchMock.mockImplementation(async (url) =>
      url === '/api/auth/me' ? Response.json({ user: { name: 'Budi' } }) : new Response('', { status: 429 }))
    let auth
    const Probe = () => { auth = useAuth(); return null }
    const root = createRoot(document.createElement('div'))
    flushSync(() => root.render(React.createElement(Probe)))
    await vi.waitFor(() => expect(auth.user?.name).toBe('Budi'))
    await expect(auth.signOut()).rejects.toThrow('Gagal keluar')
    expect(auth.user?.name).toBe('Budi')
    root.unmount()
  })
})
