export type Era = 'ancient' | 'medieval' | 'early-modern' | 'industrial' | 'modern'

export type CalamityType = 'famine' | 'epidemic' | 'flood' | 'earthquake' | 'cyclone' | 'drought' | 'other'

export type CalamityEvent = {
  id: string
  name: string
  year: number
  yearEnd: number | null
  lat: number
  lon: number
  place: string
  type: CalamityType
  deaths: number | null
  deathsUncertain: boolean
  era: Era
  url: string
  summary: string
}
