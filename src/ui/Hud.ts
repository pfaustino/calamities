import type { CalamityEvent, CalamityType, Era } from '../data/types.ts'
import { loadWikiImage } from '../data/wikiImage.ts'
import { eraLabel, formatDeaths, formatYear, formatYearRange, typeLabel } from '../data/years.ts'
import { TimelineDensity } from './TimelineDensity.ts'

export type HudHandlers = {
  onSpeed: (speed: number) => void
  onPlayToggle: () => void
  onDirection: (direction: 1 | -1) => void
  onStep: (direction: -1 | 1) => void
  onSeek: (fraction: number) => void
  onEra: (era: Era | 'all') => void
  onType: (type: CalamityType | 'all') => void
  onMinDeaths: (minDeaths: number) => void
  onNarration: (enabled: boolean) => void
}

export class Hud {
  private readonly clockEl: HTMLElement
  private readonly statusEl: HTMLElement
  private readonly cardEl: HTMLElement
  private readonly cardTitleEl: HTMLElement
  private readonly cardPanel: HTMLElement
  private readonly eventsEl: HTMLElement
  private readonly deathsEl: HTMLElement
  private readonly scrubber: HTMLInputElement
  private readonly playBtn: HTMLButtonElement
  private readonly density: TimelineDensity
  private readonly expandEl: HTMLElement
  private readonly expandImg: HTMLImageElement
  private seeking = false
  private photoToken = 0
  private overThumb = false
  private overExpand = false
  private hideExpandTimer = 0

  constructor(root: HTMLElement, handlers: HudHandlers) {
    root.innerHTML = `
      <div class="hud-top">
        <section class="panel controls">
          <header class="panel-head">
            <h1>Calamity Atlas</h1>
            <button type="button" class="panel-toggle" aria-expanded="true">Collapse</button>
          </header>
          <div class="panel-body">
            <p class="lede">Wikipedia’s named famines, epidemics, floods, and disasters over millennia, plotted on a globe. The camera turns to each event; the card shows the first paragraph of the article as narration. This is not a battle globe (see Death Atlas) and not a live hazard feed (see World Disasters).</p>
            <div class="row" role="group" aria-label="Playback">
              <button type="button" id="dir-reverse" title="Play backward">◀ Reverse</button>
              <button type="button" id="play-toggle" title="Space" aria-keyshortcuts="Space">Pause</button>
              <button type="button" id="dir-forward" class="active" title="Play forward">Forward ▶</button>
            </div>
            <div class="row" role="group" aria-label="Playback speed">
              <button type="button" data-speed="0.5">0.5×</button>
              <button type="button" data-speed="1" class="active">1×</button>
              <button type="button" data-speed="2">2×</button>
              <button type="button" data-speed="4">4×</button>
            </div>
            <p class="note keys">Space pause/play. ← previous · → next. Reverse and Forward run time in that direction.</p>
            <div class="row" role="group" aria-label="Era">
              <button type="button" data-era="all" class="active">All eras</button>
              <button type="button" data-era="ancient">Ancient</button>
              <button type="button" data-era="medieval">Medieval</button>
              <button type="button" data-era="early-modern">Early modern</button>
              <button type="button" data-era="industrial">Industrial</button>
              <button type="button" data-era="modern">Modern</button>
            </div>
            <div class="row" role="group" aria-label="Calamity type">
              <button type="button" data-type="all" class="active">All types</button>
              <button type="button" data-type="famine">Famine</button>
              <button type="button" data-type="epidemic">Epidemic</button>
              <button type="button" data-type="flood">Flood</button>
              <button type="button" data-type="earthquake">Earthquake</button>
              <button type="button" data-type="cyclone">Cyclone</button>
              <button type="button" data-type="drought">Drought</button>
              <button type="button" data-type="other">Other</button>
            </div>
            <div class="row" role="group" aria-label="Minimum deaths">
              <button type="button" data-deaths="0" class="active">All events</button>
              <button type="button" data-deaths="10000">≥ 10k dead</button>
              <button type="button" data-deaths="50000">≥ 50k dead</button>
              <button type="button" data-deaths="100000">≥ 100k dead</button>
            </div>
            <div class="row" role="group" aria-label="Spoken narration">
              <button type="button" id="narrate-off">Narration off</button>
              <button type="button" id="narrate-on" class="active">Speak (UK male)</button>
            </div>
          </div>
        </section>
        <section class="panel card" id="details-card">
          <header class="panel-head">
            <h2 id="card-title">Calamity</h2>
            <button type="button" class="panel-toggle" aria-expanded="true">Collapse</button>
          </header>
          <div class="panel-body" id="event-card">
            <p class="muted">Waiting for a calamity</p>
          </div>
        </section>
      </div>
      <div class="hud-bottom">
        <div class="panel timeline">
          <header class="panel-head">
            <div id="clock">—</div>
            <button type="button" class="panel-toggle" aria-expanded="true">Collapse</button>
          </header>
          <div class="panel-body">
            <div class="clock-row">
              <div class="stats">
                <span>Shown <strong id="stat-events">0</strong></span>
                <span>Deaths (est.) <strong id="stat-deaths">0</strong></span>
              </div>
            </div>
            <div class="density-legend" aria-hidden="true">
              <span class="ancient">Ancient</span>
              <span class="medieval">Medieval</span>
              <span class="early-modern">Early modern</span>
              <span class="industrial">Industrial</span>
              <span class="modern">Modern</span>
            </div>
            <canvas id="timeline-density" class="density" width="800" height="48" aria-hidden="true"></canvas>
            <input id="scrubber" type="range" min="0" max="1000" value="0" />
            <p class="status" id="status">Loading catalog…</p>
            <p class="attr">Named-event lists and article text from Wikipedia (CC BY-SA). Death tolls are often estimates and can be disputed. Globe: NASA Blue Marble / land shallow topography. Battles live on <a href="https://pfaustino.github.io/death-atlas/" target="_blank" rel="noreferrer">Death Atlas</a>; modern instrumented hazards live on <a href="https://pfaustino.github.io/disasters/" target="_blank" rel="noreferrer">World Disasters</a>.</p>
          </div>
        </div>
      </div>
    `

    this.clockEl = root.querySelector('#clock') as HTMLElement
    this.statusEl = root.querySelector('#status') as HTMLElement
    this.cardEl = root.querySelector('#event-card') as HTMLElement
    this.cardTitleEl = root.querySelector('#card-title') as HTMLElement
    this.cardPanel = root.querySelector('#details-card') as HTMLElement
    this.eventsEl = root.querySelector('#stat-events') as HTMLElement
    this.deathsEl = root.querySelector('#stat-deaths') as HTMLElement
    this.scrubber = root.querySelector('#scrubber') as HTMLInputElement
    this.playBtn = root.querySelector('#play-toggle') as HTMLButtonElement
    const densityCanvas = root.querySelector('#timeline-density') as HTMLCanvasElement
    this.density = new TimelineDensity(densityCanvas)
    this.expandEl = document.createElement('div')
    this.expandEl.id = 'photo-expand'
    this.expandEl.innerHTML = `<img alt="" />`
    document.body.appendChild(this.expandEl)
    this.expandImg = this.expandEl.querySelector('img') as HTMLImageElement
    this.expandImg.addEventListener('mouseenter', () => {
      this.overExpand = true
      this.syncExpand()
    })
    this.expandImg.addEventListener('mouseleave', () => {
      this.overExpand = false
      this.syncExpand()
    })

    root.querySelectorAll<HTMLButtonElement>('.panel-toggle').forEach((button) => {
      button.addEventListener('click', () => this.togglePanel(button))
    })
    root.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((button) => {
      button.addEventListener('click', () => {
        this.setToggleGroup('[data-speed]', button)
        handlers.onSpeed(Number(button.dataset.speed))
      })
    })
    root.querySelectorAll<HTMLButtonElement>('[data-era]').forEach((button) => {
      button.addEventListener('click', () => {
        this.setToggleGroup('[data-era]', button)
        handlers.onEra((button.dataset.era ?? 'all') as Era | 'all')
      })
    })
    root.querySelectorAll<HTMLButtonElement>('[data-type]').forEach((button) => {
      button.addEventListener('click', () => {
        this.setToggleGroup('[data-type]', button)
        handlers.onType((button.dataset.type ?? 'all') as CalamityType | 'all')
      })
    })
    root.querySelectorAll<HTMLButtonElement>('[data-deaths]').forEach((button) => {
      button.addEventListener('click', () => {
        this.setToggleGroup('[data-deaths]', button)
        handlers.onMinDeaths(Number(button.dataset.deaths))
      })
    })
    this.playBtn.addEventListener('click', () => handlers.onPlayToggle())
    root.querySelector('#dir-reverse')?.addEventListener('click', () => handlers.onDirection(-1))
    root.querySelector('#dir-forward')?.addEventListener('click', () => handlers.onDirection(1))
    root.querySelector('#narrate-off')?.addEventListener('click', (event) => {
      this.setToggleGroup('#narrate-off, #narrate-on', event.currentTarget as HTMLButtonElement)
      handlers.onNarration(false)
    })
    root.querySelector('#narrate-on')?.addEventListener('click', (event) => {
      this.setToggleGroup('#narrate-off, #narrate-on', event.currentTarget as HTMLButtonElement)
      handlers.onNarration(true)
    })
    window.addEventListener('keydown', (event) => this.onKeyDown(event, handlers))

    this.scrubber.addEventListener('pointerdown', () => {
      this.seeking = true
    })
    this.scrubber.addEventListener('pointerup', () => {
      this.seeking = false
    })
    this.scrubber.addEventListener('input', () => {
      handlers.onSeek(Number(this.scrubber.value) / 1000)
    })
  }

  setPlaying(playing: boolean): void {
    this.playBtn.textContent = playing ? 'Pause' : 'Play'
  }

  setNarration(enabled: boolean): void {
    document.querySelector('#narrate-on')?.classList.toggle('active', enabled)
    document.querySelector('#narrate-off')?.classList.toggle('active', !enabled)
  }

  setDirection(direction: 1 | -1): void {
    const reverse = document.querySelector('#dir-reverse')
    const forward = document.querySelector('#dir-forward')
    reverse?.classList.toggle('active', direction === -1)
    forward?.classList.toggle('active', direction === 1)
  }

  setStatus(text: string): void {
    this.statusEl.textContent = text
  }

  setClock(year: number): void {
    this.clockEl.textContent = formatYear(year)
  }

  setFraction(fraction: number): void {
    if (this.seeking) return
    this.scrubber.value = String(Math.round(fraction * 1000))
  }

  setStats(eventsShown: number, deaths: number): void {
    this.eventsEl.textContent = eventsShown.toLocaleString('en-US')
    this.deathsEl.textContent = deaths.toLocaleString('en-US')
  }

  setDensity(events: CalamityEvent[], start: number, end: number): void {
    this.density.setEvents(events, start, end)
  }

  showEvent(event: CalamityEvent): void {
    this.cardTitleEl.textContent = event.name
    this.cardPanel.classList.add('live')
    this.cardEl.innerHTML = `
      <p class="mag ${event.era}">${escapeHtml(formatYearRange(event.year, event.yearEnd))}</p>
      <p class="fight">${escapeHtml(typeLabel(event.type))}</p>
      <dl>
        <div><dt>Place</dt><dd>${escapeHtml(event.place)}</dd></div>
        <div><dt>Deaths</dt><dd>${escapeHtml(formatDeaths(event.deaths, event.deathsUncertain))}</dd></div>
        <div><dt>Era</dt><dd>${escapeHtml(eraLabel(event.era))}</dd></div>
      </dl>
      <div class="card-photo" hidden></div>
      <p class="narration">${escapeHtml(event.summary)}</p>
      <a href="${escapeHtml(event.url)}" target="_blank" rel="noreferrer">Wikipedia</a>
    `
    void this.loadPhoto(event)
  }

  scrollNarration(fraction: number): void {
    const el = this.cardEl.querySelector<HTMLElement>('.narration')
    if (!el) return
    const t = Math.min(1, Math.max(0, fraction))
    if (t <= 0) {
      this.cardEl.scrollTop = 0
      return
    }
    const spokenY =
      el.getBoundingClientRect().top -
      this.cardEl.getBoundingClientRect().top +
      this.cardEl.scrollTop +
      el.offsetHeight * t
    const padding = 40
    const top = this.cardEl.scrollTop
    const bottom = top + this.cardEl.clientHeight
    if (spokenY > bottom - padding) this.cardEl.scrollTop = spokenY - this.cardEl.clientHeight + padding
    else if (spokenY < top + padding) this.cardEl.scrollTop = Math.max(0, spokenY - padding)
  }

  private async loadPhoto(event: CalamityEvent): Promise<void> {
    const token = (this.photoToken += 1)
    const slot = this.cardEl.querySelector<HTMLElement>('.card-photo')
    const image = await loadWikiImage(event.url)
    if (token !== this.photoToken || !slot || !image) return
    slot.hidden = false
    slot.innerHTML = `<img src="${escapeHtml(image.thumb)}" alt="${escapeHtml(event.name)}" />`
    const thumb = slot.querySelector('img')
    if (!thumb) return
    thumb.addEventListener('mouseenter', () => {
      this.overThumb = true
      this.expandImg.src = image.full
      this.expandImg.alt = event.name
      this.syncExpand()
    })
    thumb.addEventListener('mouseleave', () => {
      this.overThumb = false
      this.syncExpand()
    })
  }

  private syncExpand(): void {
    window.clearTimeout(this.hideExpandTimer)
    if (this.overThumb || this.overExpand) {
      this.expandEl.classList.add('show')
      return
    }
    this.hideExpandTimer = window.setTimeout(() => this.hideExpand(), 160)
  }

  private hideExpand(): void {
    this.overThumb = false
    this.overExpand = false
    this.expandEl.classList.remove('show')
    this.expandImg.removeAttribute('src')
  }

  clearEvent(): void {
    this.photoToken += 1
    this.cardTitleEl.textContent = 'Calamity'
    this.cardPanel.classList.remove('live')
    this.cardEl.innerHTML = `<p class="muted">Waiting for a calamity</p>`
    this.hideExpand()
  }

  private onKeyDown(event: KeyboardEvent, handlers: HudHandlers): void {
    if (isEditableTarget(event.target)) return
    if (event.code === 'Space') {
      if (event.repeat) return
      event.preventDefault()
      handlers.onPlayToggle()
      return
    }
    if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault()
      handlers.onStep(event.code === 'ArrowLeft' ? -1 : 1)
    }
  }

  private togglePanel(button: HTMLButtonElement): void {
    const panel = button.closest('.panel')
    if (!panel) return
    const collapsed = panel.classList.toggle('collapsed')
    button.textContent = collapsed ? 'Expand' : 'Collapse'
    button.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  }

  private setToggleGroup(selector: string, active: HTMLButtonElement): void {
    active.parentElement?.querySelectorAll<HTMLButtonElement>(selector).forEach((button) => {
      button.classList.toggle('active', button === active)
    })
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (target as HTMLInputElement).type
  return type === 'text' || type === 'search' || type === 'checkbox'
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
