import type { CalamityType } from './types.ts'

/** Integer calendar year. Negative values are BCE with no year 0 (−1 is 1 BCE). */

export function formatYear(year: number): string {
  if (!Number.isFinite(year)) return '—'
  const y = Math.trunc(year)
  if (y < 0) return `${Math.abs(y)} BCE`
  return `${y} CE`
}

export function formatYearRange(start: number, end: number | null): string {
  if (end == null || end === start) return formatYear(start)
  return `${formatYear(start)} – ${formatYear(end)}`
}

export function formatDeaths(count: number | null, uncertain: boolean): string {
  if (count == null) return 'unknown'
  const n = count.toLocaleString('en-US')
  return uncertain ? `est. ${n}` : n
}

export function eraLabel(era: string): string {
  if (era === 'ancient') return 'Ancient'
  if (era === 'medieval') return 'Medieval'
  if (era === 'early-modern') return 'Early modern'
  if (era === 'industrial') return 'Industrial'
  if (era === 'modern') return 'Modern'
  return era
}

export function typeLabel(type: CalamityType): string {
  if (type === 'famine') return 'Famine'
  if (type === 'epidemic') return 'Epidemic'
  if (type === 'flood') return 'Flood'
  if (type === 'earthquake') return 'Earthquake'
  if (type === 'cyclone') return 'Cyclone'
  if (type === 'drought') return 'Drought'
  return 'Other'
}

export function angularDistanceDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = (lat1 * Math.PI) / 180
  const p2 = (lat2 * Math.PI) / 180
  const dLat = p2 - p1
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) ** 2
  return (2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))) * 180) / Math.PI
}
