import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    eraFromYear,
    listedEventsFromHtml,
    looksLikeNamedEvent,
    overlayKey,
    slugId,
    typeFromTitle,
    yearFromWikidataTime,
    yearInCatalogRange,
    yearsFromText,
  type ListedEvent,
} from '../src/data/classify.ts'
import { DEATH_OVERLAY, COORD_OVERLAY } from '../src/data/deathOverlay.ts'
import type { CalamityEvent, CalamityType } from '../src/data/types.ts'

const UA = 'CalamityAtlas/0.1 (https://github.com/pfaustino/calamities; Wikipedia catalog build)'
const WIKI_API = 'https://en.wikipedia.org/w/api.php'
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php'
const PAGE_BATCH = 20
const ENTITY_BATCH = 40

const LISTS: { page: string; type: CalamityType | null }[] = [
  { page: 'List_of_famines', type: 'famine' },
  { page: 'List_of_epidemics', type: 'epidemic' },
  { page: 'List_of_deadliest_floods', type: 'flood' },
  { page: 'List_of_natural_disasters_by_death_toll', type: null },
]

type WikiPage = {
  pageid?: number
  title?: string
  missing?: string
  extract?: string
  coordinates?: { lat: number; lon: number }[]
  pageprops?: { wikibase_item?: string }
}

type WikiQuery = {
  query?: {
    pages?: Record<string, WikiPage>
    redirects?: { from: string; to: string }[]
  }
}

type WikiClaim = {
  mainsnak?: {
    datavalue?: {
      value?:
        | { latitude?: number; longitude?: number; time?: string; amount?: string; id?: string }
        | string
    }
  }
}

type WikiEntity = {
  id?: string
  labels?: { en?: { value?: string } }
  claims?: Record<string, WikiClaim[]>
}

type OutFile = {
  source: string
  fetchedAt: string
  listed: number
  kept: number
  skipped: number
  calamities: CalamityEvent[]
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function wikiGet(url: string): Promise<unknown> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(45_000),
    })
    if (response.ok) return response.json()
    if (response.status === 429 || response.status >= 500) {
      await delay(600 * (attempt + 1))
      continue
    }
    throw new Error(`${response.status} ${url}`)
  }
  throw new Error(`Failed ${url}`)
}

function firstParagraph(extract: string | undefined): string {
  if (!extract) return ''
  const para = extract.split(/\n\n/)[0]?.replaceAll(/\s+/g, ' ').trim() ?? ''
  return para.slice(0, 1200)
}

function claimValues(entity: WikiEntity | undefined, prop: string): WikiClaim[] {
  return entity?.claims?.[prop] ?? []
}

function coordFromEntity(entity: WikiEntity | undefined): { lat: number; lon: number } | null {
  const value = claimValues(entity, 'P625')[0]?.mainsnak?.datavalue?.value
  if (!value || typeof value === 'string') return null
  if (typeof value.latitude !== 'number' || typeof value.longitude !== 'number') return null
  if (!Number.isFinite(value.latitude) || !Number.isFinite(value.longitude)) return null
  return { lat: value.latitude, lon: value.longitude }
}

function yearFromEntity(entity: WikiEntity | undefined): number | null {
  for (const prop of ['P585', 'P580', 'P582']) {
    const value = claimValues(entity, prop)[0]?.mainsnak?.datavalue?.value
    const time = typeof value === 'object' && value ? value.time : undefined
    const year = yearFromWikidataTime(time)
    if (year != null) return year
  }
  return null
}

function relatedPlaceIds(entity: WikiEntity | undefined): string[] {
  const ids: string[] = []
  for (const prop of ['P276', 'P1427', 'P131', 'P17']) {
    for (const claim of claimValues(entity, prop)) {
      const value = claim.mainsnak?.datavalue?.value
      const id = typeof value === 'object' && value ? value.id : undefined
      if (id) ids.push(id)
    }
  }
  return ids.slice(0, 8)
}

function coordFromPlaces(entity: WikiEntity | undefined, places: Map<string, WikiEntity>): {
  lat: number
  lon: number
} | null {
  const direct = coordFromEntity(entity)
  if (direct) return direct
  for (const id of relatedPlaceIds(entity)) {
    const coord = coordFromEntity(places.get(id))
    if (coord) return coord
  }
  return null
}

function deathsFromEntity(entity: WikiEntity | undefined): number | null {
  const value = claimValues(entity, 'P1120')[0]?.mainsnak?.datavalue?.value
  const amount = typeof value === 'object' && value ? value.amount : undefined
  if (!amount) return null
  const n = Number(amount)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

function placeFromTitle(name: string): string {
  const numbered = name.match(/^\d{3,4}\s+(.+?)\s+(?:earthquake|flood|cyclone|hurricane|typhoon|famine|drought)\b/i)
  if (numbered) return numbered[1]
  const paren = name.match(/\(([^)]+)\)\s*$/)
  if (paren && !/disambiguation|identifier|\d{3,}/i.test(paren[1])) return paren[1]
  const leading = name.match(
    /^(.+?)\s+(?:famine|flood|earthquake|drought|epidemic|pandemic|plague|cyclone|hurricane|typhoon) of\b/i,
  )
  if (leading) return leading[1].replace(/^Great\s+/i, '').trim()
  const of = name.match(
    /\b(?:famine|flood|earthquake|cyclone|hurricane|typhoon|drought|epidemic|pandemic|plague|outbreak) (?:in|of) (.+?)(?: \(|$)/i,
  )
  if (of) return of[1]
  return name
}

function placeFromEntity(entity: WikiEntity | undefined, places: Map<string, WikiEntity>, fallback: string): string {
  for (const id of relatedPlaceIds(entity)) {
    const label = places.get(id)?.labels?.en?.value
    if (label) return label
  }
  return fallback
}

function isChildList(title: string, type: CalamityType | null): boolean {
  if (!/^lists? of /i.test(title) && !/^timeline of /i.test(title)) return false
  if (type === 'famine') return /famine/i.test(title)
  if (type === 'epidemic') return /epidemic|pandemic|outbreak|plague/i.test(title)
  if (type === 'flood') return /^list of (floods|flash floods|tsunamis)$/i.test(title)
  return /deadliest tropical cyclones|volcanic eruptions by death toll|^list of tsunamis$/i.test(title)
}

async function listedFromPage(page: string, type: CalamityType | null): Promise<{ events: ListedEvent[]; childLists: string[] }> {
  const htmlData = (await wikiGet(
    `${WIKI_API}?action=parse&page=${page}&prop=text&redirects=1&format=json`,
  )) as { parse?: { text?: { '*': string }; title?: string } }
  const html = htmlData.parse?.text?.['*'] ?? ''
  const fromTables = listedEventsFromHtml(html, type)
  const linkData = (await wikiGet(
    `${WIKI_API}?action=parse&page=${page}&prop=links&redirects=1&format=json`,
  )) as { parse?: { links?: { ns: number; exists?: string; '*': string }[] } }
  const extra: ListedEvent[] = []
  const childLists: string[] = []
  const seen = new Set(fromTables.map((item) => item.title))
  for (const link of linkData.parse?.links ?? []) {
    if (link.ns !== 0 || link.exists === undefined) continue
    const title = link['*']
    if (isChildList(title, type)) {
      childLists.push(title.replaceAll(' ', '_'))
      continue
    }
    if (!looksLikeNamedEvent(title) || seen.has(title)) continue
    seen.add(title)
    extra.push({
      title,
      type: typeFromTitle(title, type),
      year: yearsFromText(title)?.year ?? null,
      yearEnd: yearsFromText(title)?.yearEnd ?? null,
      deaths: null,
    })
  }
  return { events: fromTables.concat(extra), childLists: [...new Set(childLists)].slice(0, 12) }
}

async function queryPages(titles: string[]): Promise<Map<string, WikiPage>> {
  const pages = new Map<string, WikiPage>()
  for (let i = 0; i < titles.length; i += PAGE_BATCH) {
    const batch = titles.slice(i, i + PAGE_BATCH)
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      redirects: '1',
      prop: 'extracts|coordinates|pageprops',
      exintro: '1',
      explaintext: '1',
      exlimit: '20',
      coprimary: 'all',
      titles: batch.join('|'),
    })
    const data = (await wikiGet(`${WIKI_API}?${params.toString()}`)) as WikiQuery
    const byTitle = new Map<string, WikiPage>()
    for (const page of Object.values(data.query?.pages ?? {})) {
      if (page.title) byTitle.set(page.title, page)
    }
    const redirected = new Map<string, string>()
    for (const item of data.query?.redirects ?? []) redirected.set(item.from, item.to)
    for (const title of batch) {
      const resolved = redirected.get(title) ?? title
      const page = byTitle.get(resolved)
      if (page) pages.set(title, page)
    }
    await delay(120)
    if (i > 0 && i % 200 === 0) console.log(`pages ${i}/${titles.length}`)
  }
  return pages
}

async function queryEntities(ids: string[]): Promise<Map<string, WikiEntity>> {
  const entities = new Map<string, WikiEntity>()
  const unique = [...new Set(ids.filter(Boolean))]
  for (let i = 0; i < unique.length; i += ENTITY_BATCH) {
    const batch = unique.slice(i, i + ENTITY_BATCH)
    const params = new URLSearchParams({
      action: 'wbgetentities',
      format: 'json',
      props: 'claims|labels',
      languages: 'en',
      ids: batch.join('|'),
    })
    const data = (await wikiGet(`${WIKIDATA_API}?${params.toString()}`)) as {
      entities?: Record<string, WikiEntity>
    }
    for (const [id, entity] of Object.entries(data.entities ?? {})) {
      entities.set(id, entity)
    }
    await delay(120)
  }
  return entities
}

async function main(): Promise<void> {
  console.log('Fetching Wikipedia calamity lists…')
  const merged = new Map<string, ListedEvent>()
  for (const list of LISTS) {
    console.log(`List: ${list.page}`)
    const { events: rows, childLists } = await listedFromPage(list.page, list.type)
    console.log(`  named events: ${rows.length}; child lists: ${childLists.length}`)
    for (const child of childLists) {
      const nested = await listedFromPage(child, list.type)
      console.log(`    ${child}: ${nested.events.length}`)
      rows.push(...nested.events)
      await delay(120)
    }
    for (const row of rows) {
      const key = overlayKey(row.title)
      const existing = merged.get(key)
      if (!existing) {
        merged.set(key, row)
        continue
      }
      if (existing.year == null && row.year != null) existing.year = row.year
      if (existing.yearEnd == null && row.yearEnd != null) existing.yearEnd = row.yearEnd
      if (existing.deaths == null && row.deaths != null) existing.deaths = row.deaths
    }
  }

  const listed = [...merged.values()]
  const titles = listed.map((item) => item.title)
  console.log(`Unique listed titles: ${titles.length}`)
  const pages = await queryPages(titles)
  const qids = [...pages.values()].map((page) => page.pageprops?.wikibase_item).filter((id): id is string => Boolean(id))
  console.log(`Wikidata ids: ${qids.length}`)
  const entities = await queryEntities(qids)
  const extraIds: string[] = []
  for (const entity of entities.values()) extraIds.push(...relatedPlaceIds(entity))
  const related = await queryEntities(extraIds)

  const calamities: CalamityEvent[] = []
  const seenIds = new Set<string>()
  const skipReasons = { coord: 0, year: 0, summary: 0 }
  let skipped = 0
  for (const row of listed) {
    const page = pages.get(row.title)
    const qid = page?.pageprops?.wikibase_item
    const entity = qid ? entities.get(qid) : undefined
    const pageCoord = page?.coordinates?.[0]
      ? { lat: page.coordinates[0].lat, lon: page.coordinates[0].lon }
      : null
    const extraCoord = COORD_OVERLAY[overlayKey(row.title)] ?? COORD_OVERLAY[overlayKey(page?.title ?? row.title)]
    const coord = pageCoord ?? coordFromPlaces(entity, related) ?? extraCoord ?? null
    const summary = firstParagraph(page?.extract)
    const years = yearsFromText(row.title) ?? yearsFromText(summary)
    const year = row.year ?? yearFromEntity(entity) ?? years?.year ?? null
    if (!coord || year == null || !yearInCatalogRange(year) || !summary) {
      if (!coord) skipReasons.coord += 1
      else if (year == null || !yearInCatalogRange(year)) skipReasons.year += 1
      else skipReasons.summary += 1
      skipped += 1
      continue
    }
    const overlayDeaths = DEATH_OVERLAY[overlayKey(row.title)] ?? DEATH_OVERLAY[overlayKey(page?.title ?? row.title)]
    const deaths = deathsFromEntity(entity) ?? row.deaths ?? overlayDeaths ?? null
    let id = slugId(row.title)
    if (seenIds.has(id)) id = `${id}-${Math.abs(year)}`
    seenIds.add(id)
    let yearEnd = row.yearEnd ?? years?.yearEnd ?? null
    if (yearEnd != null && yearEnd < year) yearEnd = null
    calamities.push({
      id,
      name: page?.title ?? row.title,
      year,
      yearEnd,
      lat: coord.lat,
      lon: coord.lon,
      place: extraCoord?.place ?? placeFromEntity(entity, related, placeFromTitle(row.title)),
      type: row.type,
      deaths,
      deathsUncertain: true,
      era: eraFromYear(year),
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent((page?.title ?? row.title).replaceAll(' ', '_'))}`,
      summary,
    })
  }
  calamities.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year
    return a.name.localeCompare(b.name)
  })

  const out: OutFile = {
    source: LISTS.map((list) => `https://en.wikipedia.org/wiki/${list.page}`).join(' | '),
    fetchedAt: new Date().toISOString(),
    listed: titles.length,
    kept: calamities.length,
    skipped,
    calamities,
  }
  const root = dirname(fileURLToPath(import.meta.url))
  const dest = join(root, '..', 'public', 'data', 'wiki-calamities.json')
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, `${JSON.stringify(out)}\n`)
  console.log(
    `Wrote ${calamities.length} calamities (${skipped} skipped: ${skipReasons.coord} no coords, ${skipReasons.year} no year, ${skipReasons.summary} no summary) → ${dest}`,
  )
}

void main()
