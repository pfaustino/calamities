import type { CalamityEvent } from '../data/types.ts'
import { eraLabel } from '../data/years.ts'

const MAX_WIDTH = 2048
const ERA_RGB: Record<string, string> = {
  ancient: '201, 162, 39',
  medieval: '184, 107, 61',
  'early-modern': '125, 155, 118',
  industrial: '106, 140, 175',
  modern: '196, 30, 58',
}

export class TimelineDensity {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private events: CalamityEvent[] = []
  private start = 0
  private end = 1
  private readonly observer: ResizeObserver

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) throw new Error('Could not create timeline density canvas')
    this.ctx = ctx
    this.observer = new ResizeObserver(() => this.draw())
    this.observer.observe(canvas)
  }

  setEvents(events: CalamityEvent[], start: number, end: number): void {
    this.events = events
    this.start = start
    this.end = Math.max(end, start + 1)
    this.draw()
  }

  private draw(): void {
    const cssW = Math.max(1, Math.floor(this.canvas.clientWidth))
    const cssH = Math.max(1, Math.floor(this.canvas.clientHeight))
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = Math.min(MAX_WIDTH, Math.max(1, Math.round(cssW * dpr)))
    const height = Math.max(1, Math.round(cssH * dpr))
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }

    const ctx = this.ctx
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = 'rgba(201, 162, 39, 0.08)'
    ctx.fillRect(0, 0, width, height)

    const span = this.end - this.start
    const cap = this.events.length
    for (let i = 0; i < cap; i += 1) {
      const event = this.events[i]
      const t = (event.year - this.start) / span
      const x = Math.round(Math.min(1, Math.max(0, t)) * (width - 1))
      const deaths = event.deaths ?? 800
      const h = Math.min(height - 2, 6 + Math.log10(deaths + 1) * 7)
      const rgb = ERA_RGB[event.era] ?? ERA_RGB.modern
      ctx.fillStyle = `rgba(${rgb}, 0.85)`
      ctx.fillRect(x, height - h, 2, h)
    }

    ctx.fillStyle = 'rgba(244, 230, 200, 0.35)'
    ctx.font = `${Math.max(10, Math.round(11 * dpr))}px "Segoe UI", sans-serif`
    ctx.textBaseline = 'top'
    const eras = [
      { year: -1000, label: eraLabel('ancient') },
      { year: 800, label: eraLabel('medieval') },
      { year: 1600, label: eraLabel('early-modern') },
      { year: 1850, label: eraLabel('industrial') },
      { year: 1940, label: eraLabel('modern') },
    ]
    for (const era of eras) {
      const t = (era.year - this.start) / span
      if (t < 0.02 || t > 0.98) continue
      const x = Math.round(t * (width - 1))
      ctx.fillText(era.label, x + 4, 2)
    }
  }
}
