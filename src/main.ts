import './style.css'
import { Narrator } from './audio/Narrator.ts'
import { loadCalamities } from './data/catalog.ts'
import type { CalamityEvent, CalamityType, Era } from './data/types.ts'
import { Globe } from './globe/Globe.ts'
import { Playback, travelMs } from './timeline/Playback.ts'
import { Hud } from './ui/Hud.ts'

const PLAY_DURATION_MS = 88_000

const globeRoot = document.querySelector<HTMLElement>('#globe')
const hudRoot = document.querySelector<HTMLElement>('#hud')
const startScreen = document.querySelector<HTMLElement>('#start-screen')
if (!globeRoot || !hudRoot || !startScreen) {
  throw new Error('Missing #globe, #hud, or #start-screen')
}

const narrator = new Narrator()
let started = false

const allEvents = await loadCalamities()
const globe = new Globe(globeRoot)
const playback = new Playback()
narrator.onHold = (hold) => {
  if (hold) {
    playback.focusing = true
    playback.focusRemain = 180_000
    return
  }
  if (playback.focusRemain > 400) playback.focusRemain = 400
}

let era: Era | 'all' = 'all'
let calamityType: CalamityType | 'all' = 'all'
let minDeaths = 0
let catalogStatus = ''

const hud = new Hud(hudRoot, {
  onSpeed: (speed) => {
    playback.speed = speed
  },
  onPlayToggle: () => {
    if (!started) {
      begin()
      return
    }
    playback.playing = !playback.playing
    hud.setPlaying(playback.playing)
    if (playback.playing) {
      hud.setStatus(catalogStatus)
      narrator.resume()
    } else {
      narrator.pause()
    }
  },
  onDirection: (direction) => {
    if (!started) begin()
    playback.setDirection(direction)
    playback.playing = true
    hud.setDirection(direction)
    hud.setPlaying(true)
    hud.setStatus(catalogStatus)
    narrator.resume()
  },
  onStep: (direction) => stepEvent(direction),
  onSeek: (fraction) => {
    const event = playback.seekFraction(fraction)
    globe.setCurrent(event)
    hud.setClock(playback.playhead)
    if (event) {
      globe.lookAt(event.lat, event.lon, 0.55)
      hud.showEvent(event)
      narrator.speak(event.summary)
    } else {
      hud.clearEvent()
      narrator.cancel()
    }
    syncStats()
  },
  onEra: (next) => {
    era = next
    applyCatalog()
  },
  onType: (next) => {
    calamityType = next
    applyCatalog()
  },
  onMinDeaths: (next) => {
    minDeaths = next
    applyCatalog()
  },
  onNarration: (enabled) => {
    narrator.setEnabled(enabled)
    if (enabled && playback.focused) narrator.speak(playback.focused.summary)
  },
})
narrator.onProgress = (fraction) => hud.scrollNarration(fraction)

function begin(): void {
  if (started || !startScreen) return
  started = true
  startScreen.remove()
  narrator.setEnabled(true)
  narrator.unlock()
  hud.setNarration(true)
  playback.playing = true
  hud.setPlaying(true)
  hud.setStatus(catalogStatus)
  narrator.resume()
}

startScreen.querySelector('button')?.addEventListener('click', () => begin())

function applyCatalog(): void {
  const filtered = allEvents.filter((event) => {
    if (era !== 'all' && event.era !== era) return false
    if (calamityType !== 'all' && event.type !== calamityType) return false
    if (minDeaths > 0 && (event.deaths ?? 0) < minDeaths) return false
    return true
  })
  playback.setEvents(filtered, PLAY_DURATION_MS)
  if (!started) playback.playing = false
  globe.setEvents(filtered)
  globe.setCurrent(null)
  hud.clearEvent()
  narrator.cancel()
  hud.setPlaying(playback.playing)
  hud.setDirection(playback.direction)
  hud.setClock(playback.playhead)
  hud.setFraction(playback.fraction())
  hud.setDensity(filtered, playback.sourceStart, playback.sourceEnd)
  catalogStatus = `${filtered.length.toLocaleString('en-US')} calamities · ${formatSpan(filtered)} · death tolls are estimates`
  hud.setStatus(catalogStatus)
  syncStats()
}

function formatSpan(events: CalamityEvent[]): string {
  if (events.length === 0) return 'no matches'
  const first = events[0]
  const last = events[events.length - 1]
  const start = first.year < 0 ? `${Math.abs(first.year)} BCE` : `${first.year} CE`
  const end = last.year < 0 ? `${Math.abs(last.year)} BCE` : `${last.year} CE`
  return `${start} – ${end}`
}

function onFocus(event: CalamityEvent, travel: number): void {
  globe.focus(event, travel)
  hud.showEvent(event)
  narrator.speak(event.summary)
  syncStats()
}

function stepEvent(direction: -1 | 1): void {
  const from = playback.focused
  const event = playback.step(direction)
  hud.setPlaying(false)
  hud.setDirection(playback.direction)
  if (!event) return
  const travel = from ? travelMs(from.lat, from.lon, event.lat, event.lon) : 900
  globe.focus(event, travel)
  hud.showEvent(event)
  narrator.speak(event.summary)
  hud.setClock(playback.playhead)
  hud.setFraction(playback.fraction())
  syncStats()
}

function syncStats(): void {
  let count = 0
  let deaths = 0
  const events = playback.events
  const cap = events.length
  for (let i = 0; i < cap; i += 1) {
    if (events[i].year <= playback.playhead) {
      count += 1
      deaths += events[i].deaths ?? 0
    }
  }
  hud.setStats(count, deaths)
}

let last = performance.now()
function frame(now: number): void {
  const dt = Math.min(100, now - last)
  last = now
  const ended = playback.tick(dt, onFocus)
  globe.update(dt / 1000)
  globe.render()
  hud.setClock(playback.playhead)
  hud.setFraction(playback.fraction())
  syncStats()
  if (ended) {
    hud.setPlaying(false)
    hud.setStatus(
      playback.direction === 1
        ? 'End of catalog — Reverse or scrub to go back'
        : 'Start of catalog — Forward to play ahead',
    )
  }
  requestAnimationFrame(frame)
}

applyCatalog()
requestAnimationFrame(frame)
