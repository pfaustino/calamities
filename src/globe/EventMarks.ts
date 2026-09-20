import * as THREE from 'three'
import type { CalamityEvent } from '../data/types.ts'
import { deathsToRadius, eraColor, GLOBE_RADIUS, latLonToVector3 } from './geo.ts'

const SURFACE_LIFT = 1.008
const PULSE_LIFT = 1.012

type Pulse = {
  mesh: THREE.Mesh
  material: THREE.MeshBasicMaterial
  active: boolean
  age: number
  lifetime: number
  maxScale: number
}

export class EventMarks {
  readonly group = new THREE.Group()
  private mesh: THREE.InstancedMesh | null = null
  private events: CalamityEvent[] = []
  private readonly dummy = new THREE.Object3D()
  private readonly tmpPos = new THREE.Vector3()
  private readonly tmpColor = new THREE.Color()
  private readonly hidden = new THREE.Color(0x000000)
  private readonly pulses: Pulse[]
  private pulseCursor = 0
  private currentId: string | null = null

  constructor() {
    this.pulses = []
    const geometry = new THREE.RingGeometry(0.55, 1, 48)
    for (let i = 0; i < 8; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xffd978,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.visible = false
      mesh.renderOrder = 3
      mesh.frustumCulled = false
      this.group.add(mesh)
      this.pulses.push({ mesh, material, active: false, age: 0, lifetime: 1, maxScale: 0.08 })
    }
  }

  setEvents(events: CalamityEvent[]): void {
    this.clearMesh()
    this.events = events
    if (events.length === 0) return

    const geometry = new THREE.CircleGeometry(1, 24)
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.InstancedMesh(geometry, material, events.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.renderOrder = 1

    for (let i = 0; i < events.length; i += 1) {
      this.writeInstance(mesh, i, events[i], false)
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(events.length * 3), 3)
    for (let i = 0; i < events.length; i += 1) {
      eraColor(events[i].era, this.tmpColor)
      mesh.setColorAt(i, this.hidden)
    }
    mesh.instanceColor.needsUpdate = true
    this.group.add(mesh)
    this.mesh = mesh
    this.currentId = null
  }

  setCurrent(event: CalamityEvent | null): void {
    const mesh = this.mesh
    if (!mesh || !mesh.instanceColor) return
    const id = event?.id ?? null
    if (id === this.currentId) return
    this.currentId = id
    for (let i = 0; i < this.events.length; i += 1) {
      const item = this.events[i]
      const visible = id != null && item.id === id
      this.writeInstance(mesh, i, item, visible)
      if (visible) {
        eraColor(item.era, this.tmpColor)
        mesh.setColorAt(i, this.tmpColor)
      } else {
        mesh.setColorAt(i, this.hidden)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
  }

  pulse(event: CalamityEvent): void {
    this.clearPulses()
    const slot = this.pulses[this.pulseCursor % this.pulses.length]
    this.pulseCursor += 1
    latLonToVector3(event.lat, event.lon, GLOBE_RADIUS * PULSE_LIFT, this.tmpPos)
    slot.mesh.position.copy(this.tmpPos)
    slot.mesh.lookAt(0, 0, 0)
    slot.mesh.scale.setScalar(0.01)
    slot.mesh.visible = true
    slot.active = true
    slot.age = 0
    slot.lifetime = 2.4
    slot.maxScale = deathsToRadius(event.deaths) * 2.4
    eraColor(event.era, this.tmpColor)
    slot.material.color.copy(this.tmpColor)
    slot.material.opacity = 0.95
  }

  update(dtSec: number): void {
    for (let i = 0; i < this.pulses.length; i += 1) {
      const slot = this.pulses[i]
      if (!slot.active) continue
      slot.age += dtSec
      const t = slot.age / slot.lifetime
      if (t >= 1) {
        slot.active = false
        slot.mesh.visible = false
        continue
      }
      const eased = 1 - (1 - t) * (1 - t)
      slot.mesh.scale.setScalar(0.01 + slot.maxScale * eased)
      slot.material.opacity = 0.95 * (1 - t)
    }
  }

  dispose(): void {
    this.clearMesh()
  }

  private writeInstance(mesh: THREE.InstancedMesh, index: number, event: CalamityEvent, visible: boolean): void {
    latLonToVector3(event.lat, event.lon, GLOBE_RADIUS * SURFACE_LIFT, this.tmpPos)
    this.dummy.position.copy(this.tmpPos)
    this.dummy.lookAt(0, 0, 0)
    const scale = visible ? deathsToRadius(event.deaths) : 0
    this.dummy.scale.setScalar(scale)
    this.dummy.updateMatrix()
    mesh.setMatrixAt(index, this.dummy.matrix)
  }

  private clearMesh(): void {
    if (!this.mesh) return
    this.group.remove(this.mesh)
    this.mesh.geometry.dispose()
    const material = this.mesh.material
    if (Array.isArray(material)) material.forEach((item) => item.dispose())
    else material.dispose()
    this.mesh.dispose()
    this.mesh = null
    this.events = []
    this.currentId = null
  }

  private clearPulses(): void {
    for (const slot of this.pulses) {
      slot.active = false
      slot.mesh.visible = false
      slot.material.opacity = 0
    }
  }
}
