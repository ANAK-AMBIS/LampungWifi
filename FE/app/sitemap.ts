import type { MetadataRoute } from 'next'
import { shareableImageUrl } from '../src/lib/images.js'
import { allPlaces } from '../src/lib/serverApi.js'

export const revalidate = 3600

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://balamwifi.my.id'

const staticPages: Array<{
  url: string
  priority: number
  changeFrequency: 'daily' | 'weekly' | 'monthly'
}> = [
  { url: '', priority: 1, changeFrequency: 'weekly' },
  { url: '/places', priority: 0.9, changeFrequency: 'daily' },
  { url: '/rules', priority: 0.7, changeFrequency: 'monthly' },
  { url: '/submit', priority: 0.6, changeFrequency: 'monthly' },
  { url: '/about', priority: 0.5, changeFrequency: 'monthly' },
  { url: '/contact', priority: 0.4, changeFrequency: 'monthly' },
  { url: '/whats-new', priority: 0.3, changeFrequency: 'weekly' },
]

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = staticPages.map((page) => ({
    url: `${baseUrl}${page.url}`,
    lastModified: new Date(),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }))

  const places: Array<{ id: number; updated_at?: string; image_url?: string | null }> =
    await allPlaces().catch(() => [])
  const dynamicEntries: MetadataRoute.Sitemap = places.map((place) => {
    // Next menulis alamat gambar apa adanya ke XML, jadi harus di-escape di sini.
    const image = shareableImageUrl(place.image_url, baseUrl)
    return {
    url: `${baseUrl}/places/${place.id}`,
    lastModified: place.updated_at ? new Date(place.updated_at) : new Date(),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
    ...(image ? { images: [escapeXml(image)] } : {}),
    }
  })

  return [...staticEntries, ...dynamicEntries]
}
