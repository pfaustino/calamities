import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  deathsFromText,
  isUsableTitle,
  listedEventsFromHtml,
  looksLikeNamedEvent,
  overlayKey,
  typeFromTitle,
  yearInCatalogRange,
  yearsFromText,
} from '../data/classify.ts'
import { calamitiesFromCatalog, type WikiCatalogFile } from '../data/wikiCatalog.ts'
import type { CalamityEvent } from '../data/types.ts'
import { formatDeaths, formatYear, formatYearRange, typeLabel } from '../data/years.ts'
import { Playback } from './Playback.ts'

function sampleEvent(id: string, year: number): CalamityEvent {
  return {
    id,
    name: id,
    year,
    yearEnd: null,
    lat: 40,
    lon: 20,
    place: 'Test',
    type: 'famine',
    deaths: 1000,
    deathsUncertain: true,
    era: 'ancient',
    url: 'https://en.wikipedia.org/wiki/Test',
    summary: 'A test calamity.',
  }
}

describe('formatYear', () => {
  it('formats BCE and CE without a year zero', () => {
    expect(formatYear(-1457)).toBe('1457 BCE')
    expect(formatYear(-1)).toBe('1 BCE')
    expect(formatYear(9)).toBe('9 CE')
    expect(formatYear(1944)).toBe('1944 CE')
  })

  it('formats ranges', () => {
    expect(formatYearRange(1942, 1943)).toBe('1942 CE – 1943 CE')
    expect(formatYearRange(-480, -480)).toBe('480 BCE')
  })

  it('marks uncertain death tolls', () => {
    expect(formatDeaths(null, true)).toBe('unknown')
    expect(formatDeaths(1100000, true)).toBe('est. 1,100,000')
    expect(formatDeaths(7800, false)).toBe('7,800')
  })

  it('labels calamity types', () => {
    expect(typeLabel('famine')).toBe('Famine')
    expect(typeLabel('other')).toBe('Other')
  })
})

describe('classify', () => {
  it('skips lists, disambiguation, and generic concept pages', () => {
    expect(isUsableTitle('List of famines')).toBe(false)
    expect(isUsableTitle('Bengal famine (disambiguation)')).toBe(false)
    expect(isUsableTitle('China')).toBe(false)
    expect(isUsableTitle('Famine')).toBe(false)
    expect(looksLikeNamedEvent('Bengal famine of 1943')).toBe(true)
    expect(looksLikeNamedEvent('Black Death')).toBe(true)
    expect(looksLikeNamedEvent('Holodomor')).toBe(true)
    expect(looksLikeNamedEvent('1556 Shaanxi earthquake')).toBe(true)
  })

  it('classifies type from title and source list', () => {
    expect(typeFromTitle('Bengal famine of 1943', 'famine')).toBe('famine')
    expect(typeFromTitle('Black Death', 'epidemic')).toBe('epidemic')
    expect(typeFromTitle('1931 China floods', null)).toBe('flood')
    expect(typeFromTitle('1906 San Francisco earthquake', null)).toBe('earthquake')
    expect(typeFromTitle('Hurricane Katrina', null)).toBe('cyclone')
    expect(typeFromTitle('Dust Bowl', null)).toBe('drought')
    expect(typeFromTitle('1883 eruption of Krakatoa', null)).toBe('other')
  })

  it('parses deaths without treating years as death tolls', () => {
    expect(deathsFromText('3,000,000')).toBe(3_000_000)
    expect(deathsFromText('est. 1.2 million')).toBe(1_200_000)
    expect(deathsFromText('1356 Lisbon earthquake')).toBeNull()
  })

  it('parses BCE years and ranges', () => {
    expect(yearsFromText('around 2200 BCE')).toEqual({ year: -2200, yearEnd: null })
    expect(yearsFromText('Bengal famine of 1943')).toEqual({ year: 1943, yearEnd: null })
    expect(yearsFromText('1942–1943')).toEqual({ year: 1942, yearEnd: 1943 })
    expect(yearInCatalogRange(-5330000)).toBe(false)
    expect(yearInCatalogRange(-2200)).toBe(true)
  })

  it('reads named events from a wikitable', () => {
    const html = `
      <table class="wikitable">
        <tr><th>Event</th><th>Year</th><th>Deaths</th></tr>
        <tr><td><a href="/wiki/Bengal_famine_of_1943">Bengal famine of 1943</a></td><td>1943</td><td>3,000,000</td></tr>
        <tr><td><a href="/wiki/China">China</a></td><td>1942</td><td>1,000</td></tr>
      </table>`
    const events = listedEventsFromHtml(html, 'famine')
    expect(events.map((event) => event.title)).toEqual(['Bengal famine of 1943'])
    expect(events[0].deaths).toBe(3_000_000)
    expect(overlayKey('Bengal famine of 1943')).toBe('bengalfamineof1943')
  })
})

describe('catalog', () => {
  it('has unique ids from the merged Wikipedia lists', () => {
    const root = dirname(fileURLToPath(import.meta.url))
    const raw = readFileSync(join(root, '../../public/data/wiki-calamities.json'), 'utf8')
    const all = calamitiesFromCatalog(JSON.parse(raw) as WikiCatalogFile)
    expect(all.length).toBeGreaterThan(700)
    const ids = all.map((event) => event.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(all.every((event) => event.summary.length > 0)).toBe(true)
    expect(all.every((event) => event.year !== 0)).toBe(true)
    expect(all.every((event) => event.yearEnd == null || event.yearEnd >= event.year)).toBe(true)
    expect(all.some((event) => event.type === 'famine')).toBe(true)
    expect(all.some((event) => event.type === 'epidemic')).toBe(true)
  })
})

describe('Playback', () => {
  const events = [
    sampleEvent('one', -2200),
    sampleEvent('two', 541),
    sampleEvent('three', 1347),
    sampleEvent('four', 1816),
    sampleEvent('five', 1918),
    sampleEvent('six', 1932),
    sampleEvent('seven', 1970),
    sampleEvent('eight', 2004),
  ]

  it('emits the first calamity while playing forward', () => {
    const playback = new Playback()
    playback.setEvents(events, 20_000)
    const seen: string[] = []
    playback.tick(50, (event) => seen.push(event.id))
    expect(seen[0]).toBe(events[0].id)
    expect(playback.focused?.id).toBe(events[0].id)
    expect(playback.focusing).toBe(true)
  })

  it('holds the playhead during dwell', () => {
    const playback = new Playback()
    playback.setEvents(events, 20_000)
    playback.tick(16, () => {})
    const year = playback.playhead
    const remain = playback.focusRemain
    playback.tick(40, () => {})
    expect(playback.playhead).toBe(year)
    expect(playback.focusRemain).toBeLessThan(remain)
  })

  it('steps backward and forward through the catalog', () => {
    const playback = new Playback()
    playback.setEvents(events, 20_000)
    playback.tick(16, () => {})
    const first = playback.focused
    expect(first).not.toBeNull()
    const second = playback.step(1)
    expect(second?.id).toBe(events[1].id)
    const back = playback.step(-1)
    expect(back?.id).toBe(events[0].id)
  })

  it('plays reverse after a direction change', () => {
    const playback = new Playback()
    playback.setEvents(events, 8_000)
    playback.tick(16, () => {})
    playback.step(1)
    playback.step(1)
    playback.focusing = false
    playback.focusRemain = 0
    playback.setDirection(-1)
    playback.playing = true
    const seen: string[] = []
    let guard = 0
    while (seen.length === 0 && guard < 200) {
      playback.tick(200, (event) => seen.push(event.id))
      guard += 1
    }
    expect(seen[0]).toBe(events[1].id)
  })
})
