export type WikiImage = {
  thumb: string
  full: string
}

const cache = new Map<string, WikiImage | null>()

export function wikiTitleFromUrl(url: string): string {
  const match = url.match(/\/wiki\/([^#?]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

export async function loadWikiImage(articleUrl: string): Promise<WikiImage | null> {
  const title = wikiTitleFromUrl(articleUrl)
  if (!title) return null
  if (cache.has(title)) return cache.get(title) ?? null
  try {
    const response = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`,
    )
    if (!response.ok) {
      cache.set(title, null)
      return null
    }
    const data = (await response.json()) as {
      thumbnail?: { source?: string }
      originalimage?: { source?: string }
    }
    const thumb = data.thumbnail?.source
    const full = data.originalimage?.source ?? thumb
    const image = thumb && full ? { thumb, full } : null
    cache.set(title, image)
    return image
  } catch {
    cache.set(title, null)
    return null
  }
}
