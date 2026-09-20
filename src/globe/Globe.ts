import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { CalamityEvent } from '../data/types.ts'
import {
  CAMERA_DISTANCE,
  GLOBE_RADIUS,
  latLonToVector3,
  START_LAT,
  START_LON,
} from './geo.ts'
import { EventLabels } from './EventLabels.ts'
import { EventMarks } from './EventMarks.ts'

export class Globe {
  readonly renderer: THREE.WebGLRenderer
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  readonly marks: EventMarks
  readonly labels: EventLabels
  private readonly scene = new THREE.Scene()
  private readonly homePos = new THREE.Vector3()
  private readonly container: HTMLElement
  private readonly lookFrom = new THREE.Vector3()
  private readonly lookTo = new THREE.Vector3()
  private readonly sphFrom = new THREE.Spherical()
  private readonly sphTo = new THREE.Spherical()
  private readonly sphNow = new THREE.Spherical()
  private looking = false
  private lookElapsed = 0
  private lookDuration = 1
  private pinchStart = 0
  private pinching = false

  constructor(container: HTMLElement) {
    this.container = container
    this.scene.background = new THREE.Color(0x070505)

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.02
    this.renderer.domElement.style.touchAction = 'none'
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      40,
    )
    latLonToVector3(START_LAT, START_LON, CAMERA_DISTANCE, this.homePos)
    this.camera.position.copy(this.homePos)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.enableZoom = true
    this.controls.minDistance = 1.45
    this.controls.maxDistance = 6.5
    this.controls.target.set(0, 0, 0)
    this.controls.touches.ONE = THREE.TOUCH.ROTATE
    this.controls.touches.TWO = THREE.TOUCH.PAN
    this.controls.update()
    this.controls.addEventListener('start', this.onUserControl)

    this.scene.add(this.makeEarth())
    this.scene.add(this.makeAtmosphere())

    this.marks = new EventMarks()
    this.scene.add(this.marks.group)
    this.labels = new EventLabels()
    this.scene.add(this.labels.group)

    this.bindPinchZoom()
    window.addEventListener('resize', this.onResize)
  }

  setEvents(events: CalamityEvent[]): void {
    this.marks.setEvents(events)
  }

  setCurrent(event: CalamityEvent | null): void {
    this.marks.setCurrent(event)
  }

  focus(event: CalamityEvent, travelMs: number): void {
    this.lookAt(event.lat, event.lon, travelMs / 1000)
    this.marks.setCurrent(event)
    this.marks.pulse(event)
    this.labels.clear()
    this.labels.spawn(event, Math.max(2.4, travelMs / 1000 + 2))
  }

  lookAt(lat: number, lon: number, durationSec: number): void {
    this.lookFrom.copy(this.camera.position)
    latLonToVector3(lat, lon, this.lookFrom.length(), this.lookTo)
    this.lookElapsed = 0
    this.lookDuration = Math.max(0.28, durationSec)
    this.looking = true
  }

  resetView(): void {
    this.looking = false
    this.camera.position.copy(this.homePos)
    this.controls.target.set(0, 0, 0)
    this.controls.update()
  }

  update(dtSec: number): void {
    if (this.looking) this.advanceLook(dtSec)
    this.marks.update(dtSec)
    this.labels.update(dtSec)
    this.controls.update()
  }

  render(): void {
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize)
    this.unbindPinchZoom()
    this.controls.removeEventListener('start', this.onUserControl)
    this.controls.dispose()
    this.marks.dispose()
    this.renderer.dispose()
  }

  private advanceLook(dtSec: number): void {
    this.lookElapsed += dtSec
    const t = Math.min(1, this.lookElapsed / this.lookDuration)
    const eased = t * t * (3 - 2 * t)
    this.sphFrom.setFromVector3(this.lookFrom)
    this.sphTo.setFromVector3(this.lookTo)
    let dTheta = this.sphTo.theta - this.sphFrom.theta
    if (dTheta > Math.PI) dTheta -= Math.PI * 2
    if (dTheta < -Math.PI) dTheta += Math.PI * 2
    this.sphNow.radius = this.sphFrom.radius + (this.sphTo.radius - this.sphFrom.radius) * eased
    this.sphNow.phi = this.sphFrom.phi + (this.sphTo.phi - this.sphFrom.phi) * eased
    this.sphNow.theta = this.sphFrom.theta + dTheta * eased
    this.camera.position.setFromSpherical(this.sphNow)
    if (t >= 1) this.looking = false
  }

  private onUserControl = (): void => {
    this.looking = false
  }

  private makeEarth(): THREE.Mesh {
    const geometry = new THREE.SphereGeometry(GLOBE_RADIUS, 96, 64)
    const fallback = new THREE.MeshBasicMaterial({ color: 0x1a3d5c })
    const earth = new THREE.Mesh(geometry, fallback)
    const loader = new THREE.TextureLoader()
    const url = `${import.meta.env.BASE_URL}textures/earth.jpg`
    loader.load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      texture.needsUpdate = true
      const mapped = new THREE.MeshBasicMaterial({ map: texture })
      earth.material = mapped
      fallback.dispose()
    })
    return earth
  }

  private makeAtmosphere(): THREE.Mesh {
    return new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS * 1.045, 64, 48),
      new THREE.MeshBasicMaterial({
        color: 0x6b3a28,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    )
  }

  private bindPinchZoom(): void {
    window.addEventListener('touchstart', this.onPinchStart, { passive: true })
    window.addEventListener('touchmove', this.onPinchMove, { passive: false })
    window.addEventListener('touchend', this.onPinchEnd, { passive: true })
    window.addEventListener('touchcancel', this.onPinchEnd, { passive: true })
  }

  private unbindPinchZoom(): void {
    window.removeEventListener('touchstart', this.onPinchStart)
    window.removeEventListener('touchmove', this.onPinchMove)
    window.removeEventListener('touchend', this.onPinchEnd)
    window.removeEventListener('touchcancel', this.onPinchEnd)
  }

  private onPinchStart = (event: TouchEvent): void => {
    if (event.touches.length !== 2 || touchesOnRange(event)) {
      this.pinching = false
      this.controls.enableRotate = true
      return
    }
    this.pinching = true
    this.pinchStart = touchDistance(event.touches[0], event.touches[1])
    this.controls.enableRotate = false
  }

  private onPinchMove = (event: TouchEvent): void => {
    if (!this.pinching || event.touches.length !== 2) return
    event.preventDefault()
    const distance = touchDistance(event.touches[0], event.touches[1])
    if (this.pinchStart <= 0 || distance <= 0) return
    const ratio = distance / this.pinchStart
    this.pinchStart = distance
    this.controls.dollyOut(Math.pow(ratio, this.controls.zoomSpeed))
    this.controls.update()
  }

  private onPinchEnd = (event: TouchEvent): void => {
    if (event.touches.length >= 2) return
    this.pinching = false
    this.controls.enableRotate = true
  }

  private onResize = (): void => {
    const width = this.container.clientWidth
    const height = Math.max(1, this.container.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
  }
}

function touchDistance(a: Touch, b: Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
}

function touchesOnRange(event: TouchEvent): boolean {
  for (let i = 0; i < event.touches.length; i += 1) {
    const target = event.touches[i].target
    if (target instanceof HTMLElement && target.closest('input[type="range"]')) return true
  }
  return false
}
