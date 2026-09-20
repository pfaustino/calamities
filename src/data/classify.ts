import type { CalamityType, Era } from './types.ts'

const EVENT_NAME =
  /famine|hunger|starvation|holodomor|epidemic|pandemic|plague|outbreak|cholera|influenza|smallpox|typhus|ebola|malaria|measles|polio|hiv|aids|cocoliztli|yellow fever|spanish flu|black death|covid|flood|inundation|deluge|tsunami|earthquake|seismic|cyclone|hurricane|typhoon|tropical storm|drought|dust bowl|eruption|volcano|avalanche|tornado|wildfire|heat wave|blizzard|landslide|lahar|kiloyear|tenmei|kanki|ky[oō]h[oō]|temmei|seca|ill years|hardship|potato blight|rinderpest|locust/i

const GENERIC_TITLES = new Set([
  'famine',
  'epidemic',
  'pandemic',
  'plague',
  'flood',
  'earthquake',
  'drought',
  'cyclone',
  'hurricane',
  'typhoon',
  'tsunami',
  'volcano',
  'avalanche',
  'tornado',
  'wildfire',
  'heat wave',
  'natural disaster',
  'disaster',
  'starvation',
  'hunger',
  'cholera',
  'influenza',
  'smallpox',
  'typhus',
  'malaria',
  'measles',
  'china',
  'india',
  'europe',
  'africa',
  'asia',
  'japan',
  'russia',
  'egypt',
  'ireland',
  'france',
  'italy',
  'spain',
  'germany',
  'united states',
  'england',
  'wikipedia',
])

export function overlayKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/^https:\/\/en\.wikipedia\.org\/wiki\//, '')
    .replaceAll('_', ' ')
    .replaceAll(/[^a-z0-9]+/g, '')
}

export function isUsableTitle(title: string): boolean {
  if (!title) return false
  if (title.includes('(disambiguation)')) return false
  if (title.includes('(identifier)')) return false
  if (/^lists? of /i.test(title)) return false
  if (title.includes(':')) return false
  const key = overlayKey(title)
  if (!key || GENERIC_TITLES.has(title.toLowerCase())) return false
  return true
}

export function looksLikeNamedEvent(title: string): boolean {
  if (!isUsableTitle(title)) return false
  if (EVENT_NAME.test(title)) return true
  if (/\b(?:c\.\s*)?\d{3,4}\s*(?:BCE|BC|CE|AD)?\b/i.test(title)) return true
  if (/^\d{3,4}/.test(title)) return true
  return false
}

export function eraFromYear(year: number): Era {
  if (year < 500) return 'ancient'
  if (year < 1500) return 'medieval'
  if (year < 1800) return 'early-modern'
  if (year < 1914) return 'industrial'
  return 'modern'
}

export function typeFromTitle(title: string, sourceType: CalamityType | null): CalamityType {
  const t = title.toLowerCase()
  if (/famine|hunger|starvation|holodomor|potato blight/.test(t)) return 'famine'
  if (
    /epidemic|pandemic|plague|outbreak|cholera|influenza|smallpox|typhus|ebola|malaria|measles|polio|hiv|aids|cocoliztli|yellow fever|spanish flu|black death|covid|rinderpest/.test(
      t,
    )
  ) {
    return 'epidemic'
  }
  if (/flood|inundation|deluge|tsunami/.test(t)) return 'flood'
  if (/earthquake|seismic/.test(t)) return 'earthquake'
  if (/cyclone|hurricane|typhoon|tropical storm/.test(t)) return 'cyclone'
  if (/drought|dust bowl|seca/.test(t)) return 'drought'
  if (sourceType) return sourceType
  return 'other'
}

export function slugId(title: string): string {
  return title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
    .slice(0, 80)
}

export function yearsFromText(text: string): { year: number; yearEnd: number | null } | null {
  if (!text) return null
  const centuryBc = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+century\s+BC\b/i)
  if (centuryBc) return { year: -(Number(centuryBc[1]) * 100 - 50), yearEnd: null }
  const rangeBc = text.match(/\b(\d{1,4})\s*[–-]\s*(\d{1,4})\s*(?:BCE|BC)\b/i)
  if (rangeBc) return { year: -Number(rangeBc[1]), yearEnd: -Number(rangeBc[2]) }
  const bc = text.match(/\b(\d{1,4})\s*(?:BCE|BC)\b/i)
  if (bc) return { year: -Number(bc[1]), yearEnd: null }
  const ad = text.match(/\b(?:AD|A\.D\.)\s+(\d{1,4})\b/)
  if (ad) return { year: Number(ad[1]), yearEnd: null }
  const range = text.match(/\b((?:1[0-9]{3}|20[0-2][0-9]))\s*[–-]\s*((?:1[0-9]{3}|20[0-2][0-9]|present))\b/)
  if (range) {
    const end = range[2] === 'present' ? null : Number(range[2])
    return { year: Number(range[1]), yearEnd: end }
  }
  const month = text.match(
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+(\d{3,4})\b/,
  )
  if (month) {
    const n = Number(month[1])
    if (n >= 1 && n <= 2026) return { year: n, yearEnd: null }
  }
  const dated = text.match(
    /\b(?:in|on|from|during|dated|occurred|took place|struck|began)\s+(?:the\s+)?(\d{3,4})\b/i,
  )
  if (dated) {
    const n = Number(dated[1])
    if (n >= 100 && n <= 2026) return { year: n, yearEnd: null }
  }
  const four = text.match(/\b(1[0-9]{3}|20[0-2][0-9])\b/)
  if (four) return { year: Number(four[1]), yearEnd: null }
  const early = text.match(/\b([4-9]\d{2})\b/)
  if (early) return { year: Number(early[1]), yearEnd: null }
  return null
}

export function yearInCatalogRange(year: number): boolean {
  return year >= -12_000 && year <= 2026 && year !== 0
}

export function deathsFromText(text: string): number | null {
  if (!text) return null
  const million = text.match(/\b(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*million\b/i)
  if (million) return Math.round(Number(million[1]) * 1_000_000)
  const oneMillion = text.match(/\b(\d+(?:\.\d+)?)\s*million\b/i)
  if (oneMillion) return Math.round(Number(oneMillion[1]) * 1_000_000)
  const range = text.match(/\b(\d{1,3}(?:,\d{3})+)\s*[–-]\s*(\d{1,3}(?:,\d{3})+)\b/)
  if (range) return Number(range[1].replaceAll(',', ''))
  const comma = text.match(/\b(\d{1,3}(?:,\d{3})+)\b/)
  if (comma) return Number(comma[1].replaceAll(',', ''))
  const big = text.match(/\b([1-9]\d{4,8})\b/)
  if (big) return Number(big[1])
  return null
}

export function yearFromWikidataTime(value: string | undefined): number | null {
  if (!value) return null
  const m = value.match(/^([+-])(\d{1,16})-/)
  if (!m) return null
  const n = Number(m[2])
  if (!Number.isFinite(n) || n === 0) return null
  return m[1] === '-' ? -n : n
}

export function wikiHrefTitle(href: string): string | null {
  const match = href.match(/\/wiki\/([^#?]+)/)
  if (!match) return null
  try {
    return decodeURIComponent(match[1]).replaceAll('_', ' ')
  } catch {
    return match[1].replaceAll('_', ' ')
  }
}

export type ListedEvent = {
  title: string
  type: CalamityType
  year: number | null
  yearEnd: number | null
  deaths: number | null
}

function cellText(html: string): string {
  return html
    .replaceAll(/<br\s*\/?>/gi, ' ')
    .replaceAll(/<[^>]+>/g, ' ')
    .replaceAll(/&nbsp;/g, ' ')
    .replaceAll(/&amp;/g, '&')
    .replaceAll(/\s+/g, ' ')
    .trim()
}

function titlesInHtml(html: string): string[] {
  const titles: string[] = []
  const seen = new Set<string>()
  for (const match of html.matchAll(/href="(\/wiki\/[^"#?]+)"/g)) {
    const title = wikiHrefTitle(match[1])
    if (!title || seen.has(title) || !isUsableTitle(title)) continue
    seen.add(title)
    titles.push(title)
  }
  return titles
}

function pickRowTitle(html: string): string | null {
  const titles = titlesInHtml(html)
  return titles.find((title) => looksLikeNamedEvent(title)) ?? null
}

export function listedEventsFromHtml(html: string, sourceType: CalamityType | null): ListedEvent[] {
  const events: ListedEvent[] = []
  const seen = new Set<string>()
  const tables = html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)
  for (const table of tables) {
    const body = table[1]
    if (!/wikitable|sortable/i.test(table[0].slice(0, 400))) continue
    const rows = body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)
    for (const row of rows) {
      const title = pickRowTitle(row[1])
      if (!title || seen.has(title)) continue
      const text = cellText(row[1])
      const years = yearsFromText(title) ?? yearsFromText(text)
      const deaths = deathsFromText(text)
      seen.add(title)
      events.push({
        title,
        type: typeFromTitle(title, sourceType),
        year: years?.year ?? null,
        yearEnd: years?.yearEnd ?? null,
        deaths,
      })
    }
  }
  if (events.length >= 20) return events
  for (const match of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const title = pickRowTitle(match[1])
    if (!title || seen.has(title)) continue
    const text = cellText(match[1])
    const years = yearsFromText(title) ?? yearsFromText(text)
    seen.add(title)
    events.push({
      title,
      type: typeFromTitle(title, sourceType),
      year: years?.year ?? null,
      yearEnd: years?.yearEnd ?? null,
      deaths: deathsFromText(text),
    })
  }
  return events
}
