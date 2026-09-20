import type { CalamityEvent } from './types.ts'

export type WikiCatalogFile = {
  source: string
  fetchedAt: string
  listed: number
  kept: number
  skipped: number
  calamities: CalamityEvent[]
}

export function calamitiesFromCatalog(data: WikiCatalogFile): CalamityEvent[] {
  return data.calamities
    .map((event) => {
      if (event.yearEnd == null || event.yearEnd >= event.year) return event
      return { ...event, yearEnd: null }
    })
    .sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year
      return a.name.localeCompare(b.name)
    })
}

export async function loadWikiCalamities(): Promise<CalamityEvent[]> {
  const url = `${import.meta.env.BASE_URL}data/wiki-calamities.json`
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Could not load calamity catalog (${response.status})`)
  }
  return calamitiesFromCatalog((await response.json()) as WikiCatalogFile)
}

export { loadWikiCalamities as loadCalamities }
