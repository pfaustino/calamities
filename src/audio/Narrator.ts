import { synthesizeEdgeTts } from './edgeTts.ts'

export class Narrator {
  enabled = true
  onHold: ((hold: boolean) => void) | null = null
  onProgress: ((fraction: number) => void) | null = null
  private readonly player = new Audio()
  private objectUrl: string | null = null
  private abort: AbortController | null = null
  private generation = 0
  private lastText = ''
  private paused = false

  constructor() {
    this.player.hidden = true
    this.player.setAttribute('playsinline', '')
    document.body.appendChild(this.player)
    this.player.addEventListener('ended', () => {
      this.onProgress?.(1)
      this.hold(false)
    })
    this.player.addEventListener('timeupdate', () => {
      if (this.paused || this.player.duration <= 0) return
      this.onProgress?.(this.player.currentTime / this.player.duration)
    })
    this.player.addEventListener('error', () => {
      if (this.enabled && this.player.src) this.hold(false)
    })
    window.addEventListener(
      'pointerdown',
      () => {
        if (this.enabled && this.lastText && this.player.paused) this.speak(this.lastText)
      },
      { once: true },
    )
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) this.cancel()
  }

  pause(): void {
    this.paused = true
    this.player.pause()
    window.speechSynthesis?.pause()
  }

  resume(): void {
    if (!this.enabled) return
    this.paused = false
    if (this.player.src && !this.player.ended) {
      void this.player.play()
      this.hold(true)
    }
    window.speechSynthesis?.resume()
  }

  speak(text: string): void {
    this.lastText = text
    this.paused = false
    this.stopPlayback()
    if (!this.enabled || !text) return
    const generation = (this.generation += 1)
    this.hold(true)
    void this.speakEdge(text, generation)
  }

  cancel(): void {
    this.generation += 1
    this.stopPlayback()
    this.onProgress?.(0)
    this.hold(false)
  }

  private stopPlayback(): void {
    this.abort?.abort()
    this.abort = null
    window.speechSynthesis?.cancel()
    this.player.pause()
    this.player.removeAttribute('src')
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
  }

  private hold(active: boolean): void {
    this.onHold?.(active)
  }

  private async speakEdge(text: string, generation: number): Promise<void> {
    this.abort = new AbortController()
    try {
      const blob = await fetchEdgeAudio(text, this.abort.signal)
      if (generation !== this.generation) return
      const url = URL.createObjectURL(blob)
      this.objectUrl = url
      this.player.src = url
      if (this.paused) return
      await this.player.play()
    } catch (error) {
      if (generation !== this.generation) return
      if (error instanceof DOMException && error.name === 'AbortError') return
      this.speakBrowser(text, generation)
    }
  }

  private speakBrowser(text: string, generation: number): void {
    const synth = window.speechSynthesis
    if (!synth || this.paused) {
      this.hold(false)
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-GB'
    utterance.rate = 0.95
    utterance.voice = pickUkMaleVoice(synth.getVoices())
    utterance.onboundary = (event) => {
      if (generation !== this.generation || text.length === 0) return
      this.onProgress?.(Math.min(1, event.charIndex / text.length))
    }
    utterance.onend = () => {
      if (generation !== this.generation) return
      this.onProgress?.(1)
      this.hold(false)
    }
    utterance.onerror = () => {
      if (generation === this.generation) this.hold(false)
    }
    synth.speak(utterance)
  }
}

async function fetchEdgeAudio(text: string, signal: AbortSignal): Promise<Blob> {
  if (import.meta.env.DEV) {
    const response = await fetch('/api/tts', { method: 'POST', body: text, signal })
    if (response.ok) return response.blob()
  }
  return synthesizeEdgeTts(text, signal)
}

export function pickUkMaleVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  let best: SpeechSynthesisVoice | null = null
  let bestScore = 0
  for (const voice of voices) {
    const label = `${voice.name} ${voice.lang}`.toLowerCase()
    let score = 0
    if (label.includes('ryan') && isUk(label, voice.lang)) score = 100
    else if (label.includes('thomas') && isUk(label, voice.lang)) score = 80
    else if (label.includes('george') && isUk(label, voice.lang)) score = 70
    else if (label.includes('uk english male')) score = 60
    else if (voice.lang.toLowerCase().startsWith('en-gb') && label.includes('male')) score = 50
    else if (voice.lang.toLowerCase().startsWith('en-gb') && !isUkFemale(label)) score = 30
    if (score > bestScore) {
      best = voice
      bestScore = score
    }
  }
  return best
}

function isUk(label: string, lang: string): boolean {
  return label.includes('uk') || label.includes('gb') || label.includes('united kingdom') || lang.toLowerCase().startsWith('en-gb')
}

function isUkFemale(label: string): boolean {
  return label.includes('female') || label.includes('sonia') || label.includes('libby') || label.includes('maisie')
}
