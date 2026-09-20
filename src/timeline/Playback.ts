import type { CalamityEvent } from '../data/types.ts'
import { angularDistanceDeg } from '../data/years.ts'

const MAX_GAP_YEARS = 25
const CRUISE_LEAD_YEARS = 6
const MAX_EVENTS_PER_TICK = 8

export type Direction = 1 | -1

export function travelMs(fromLat: number, fromLon: number, toLat: number, toLon: number): number {
  const deg = angularDistanceDeg(fromLat, fromLon, toLat, toLon)
  return 450 + 1600 * Math.min(1, deg / 160)
}

export function dwellMs(event: CalamityEvent): number {
  const deaths = event.deaths ?? 800
  return Math.min(6200, 2400 + Math.log10(deaths + 1) * 850)
}

export class Playback {
  events: CalamityEvent[] = []
  playhead = 0
  playing = true
  direction: Direction = 1
  speed = 1
  playDurationMs = 90_000
  sourceStart = 0
  sourceEnd = 1
  /** Next event index to focus in the current direction. */
  cursor = 0
  focusing = false
  focusRemain = 0
  focused: CalamityEvent | null = null
  private lookLat = 30
  private lookLon = 31.2

  setEvents(events: CalamityEvent[], playDurationMs: number): void {
    this.events = events
    this.playDurationMs = playDurationMs
    this.focusing = false
    this.focusRemain = 0
    this.focused = null
    this.direction = 1
    this.playing = true
    if (events.length === 0) {
      this.sourceStart = 0
      this.sourceEnd = 1
      this.playhead = 0
      this.cursor = 0
      return
    }
    this.sourceStart = events[0].year
    this.sourceEnd = Math.max(events[events.length - 1].year, this.sourceStart + 1)
    this.playhead = this.sourceStart
    this.cursor = 0
    this.lookLat = events[0].lat
    this.lookLon = events[0].lon
  }

  fraction(): number {
    return (this.playhead - this.sourceStart) / (this.sourceEnd - this.sourceStart)
  }

  seekFraction(fraction: number): CalamityEvent | null {
    const t = Math.min(1, Math.max(0, fraction))
    this.playhead = this.sourceStart + t * (this.sourceEnd - this.sourceStart)
    this.focusing = false
    this.focusRemain = 0
    this.syncCursor()
    this.focused = this.lastAtOrBefore(this.playhead)
    if (this.focused) {
      this.lookLat = this.focused.lat
      this.lookLon = this.focused.lon
    }
    return this.focused
  }

  setDirection(direction: Direction): void {
    if (this.direction === direction) return
    this.direction = direction
    this.syncCursorFromFocused()
  }

  step(direction: Direction): CalamityEvent | null {
    if (this.events.length === 0) return null
    const current = this.focused ?? this.lastAtOrBefore(this.playhead)
    let index = current ? this.events.indexOf(current) : this.lastIndexAtOrBefore(this.playhead)
    index += direction
    if (index < 0 || index >= this.events.length) return null
    this.direction = direction
    this.playing = false
    this.focusEvent(this.events[index], false)
    return this.events[index]
  }

  tick(dtMs: number, onFocus: (event: CalamityEvent, travel: number) => void): boolean {
    if (!this.playing || this.events.length === 0) return false

    if (this.focusing) {
      this.focusRemain -= dtMs
      if (this.focusRemain <= 0) this.focusing = false
      return false
    }

    const span = this.sourceEnd - this.sourceStart
    const rate = (span / this.playDurationMs) * this.speed
    this.compressGap()
    this.playhead += this.direction * dtMs * rate

    let emitted = 0
    while (emitted < MAX_EVENTS_PER_TICK) {
      const next = this.peek()
      if (!next) break
      const crossed = this.direction === 1 ? this.playhead >= next.year : this.playhead <= next.year
      if (!crossed) break
      const travel = this.focusEvent(next, true)
      onFocus(next, travel)
      emitted += 1
      if (this.focusing) break
    }

    if (this.direction === 1 && this.playhead >= this.sourceEnd && this.cursor >= this.events.length) {
      this.playhead = this.sourceEnd
      this.playing = false
      return true
    }
    if (this.direction === -1 && this.playhead <= this.sourceStart && this.cursor < 0) {
      this.playhead = this.sourceStart
      this.playing = false
      return true
    }

    return false
  }

  private focusEvent(event: CalamityEvent, autoDwell: boolean): number {
    const travel = travelMs(this.lookLat, this.lookLon, event.lat, event.lon)
    this.playhead = event.year
    this.focused = event
    this.lookLat = event.lat
    this.lookLon = event.lon
    this.cursor = this.events.indexOf(event) + this.direction
    if (autoDwell) {
      const dwellScale = 1 / Math.min(1.6, Math.max(0.7, this.speed))
      this.focusRemain = travel + dwellMs(event) * dwellScale
      this.focusing = true
    } else {
      this.focusing = false
      this.focusRemain = 0
    }
    return travel
  }

  private peek(): CalamityEvent | null {
    if (this.cursor < 0 || this.cursor >= this.events.length) return null
    return this.events[this.cursor]
  }

  private compressGap(): void {
    const next = this.peek()
    if (!next) return
    const gap = (next.year - this.playhead) * this.direction
    if (gap > MAX_GAP_YEARS) {
      this.playhead = next.year - this.direction * CRUISE_LEAD_YEARS
    }
  }

  private syncCursor(): void {
    if (this.direction === 1) this.cursor = this.lastIndexAtOrBefore(this.playhead) + 1
    else this.cursor = this.lastIndexAtOrBefore(this.playhead)
  }

  private syncCursorFromFocused(): void {
    if (this.focused) {
      const index = this.events.indexOf(this.focused)
      this.cursor = index + this.direction
      return
    }
    this.syncCursor()
  }

  lastAtOrBefore(year: number): CalamityEvent | null {
    const index = this.lastIndexAtOrBefore(year)
    return index >= 0 ? this.events[index] : null
  }

  private lastIndexAtOrBefore(year: number): number {
    let lo = 0
    let hi = this.events.length - 1
    let found = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (this.events[mid].year <= year) {
        found = mid
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    return found
  }
}
