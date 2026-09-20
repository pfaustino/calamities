import * as THREE from 'three'
import type { CalamityEvent } from '../data/types.ts'
import { GLOBE_RADIUS, latLonToVector3 } from './geo.ts'

type Slot = {
  sprite: THREE.Sprite
  material: THREE.SpriteMaterial
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  texture: THREE.CanvasTexture
  active: boolean
  age: number
  lifetime: number
}

const POOL = 12
const CANVAS_W = 512
const CANVAS_H = 128
const LABEL_LIFT = 1.06

export class EventLabels {
  readonly group = new THREE.Group()
  private readonly slots: Slot[] = []
  private readonly tmpPos = new THREE.Vector3()
  private cursor = 0

  constructor() {
    for (let i = 0; i < POOL; i += 1) {
      const canvas = document.createElement('canvas')
      canvas.width = CANVAS_W
      canvas.height = CANVAS_H
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not create event label canvas')
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      })
      const sprite = new THREE.Sprite(material)
      sprite.visible = false
      sprite.scale.set(0.42, 0.105, 1)
      sprite.renderOrder = 5
      this.group.add(sprite)
      this.slots.push({
        sprite,
        material,
        canvas,
        ctx,
        texture,
        active: false,
        age: 0,
        lifetime: 3,
      })
    }
  }

  spawn(event: CalamityEvent, lifetimeSec: number): void {
    const slot = this.slots[this.cursor % POOL]
    this.cursor += 1
    latLonToVector3(event.lat, event.lon, GLOBE_RADIUS * LABEL_LIFT, this.tmpPos)
    slot.sprite.position.copy(this.tmpPos)
    drawLabel(slot.ctx, event.name)
    slot.texture.needsUpdate = true
    slot.active = true
    slot.age = 0
    slot.lifetime = Math.max(2.2, lifetimeSec)
    slot.material.opacity = 1
    slot.sprite.visible = true
  }

  update(dtSec: number): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i]
      if (!slot.active) continue
      slot.age += dtSec
      const t = slot.age / slot.lifetime
      if (t >= 1) {
        slot.active = false
        slot.sprite.visible = false
        slot.material.opacity = 0
        continue
      }
      slot.material.opacity = t > 0.75 ? (1 - t) / 0.25 : 1
    }
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.active = false
      slot.sprite.visible = false
      slot.material.opacity = 0
    }
  }
}

function drawLabel(ctx: CanvasRenderingContext2D, text: string): void {
  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)
  ctx.font = '700 36px "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 8
  ctx.strokeStyle = 'rgba(12, 8, 6, 0.92)'
  ctx.fillStyle = '#f4e6c8'
  ctx.strokeText(text, CANVAS_W / 2, CANVAS_H / 2)
  ctx.fillText(text, CANVAS_W / 2, CANVAS_H / 2)
}
