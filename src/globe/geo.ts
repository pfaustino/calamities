import * as THREE from 'three'

export const GLOBE_RADIUS = 1
export const START_LAT = 30.0
export const START_LON = 31.2
export const CAMERA_DISTANCE = 3.9

const DEG = Math.PI / 180

export function latLonToVector3(
  lat: number,
  lon: number,
  radius: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const phi = (90 - lat) * DEG
  const theta = (lon + 180) * DEG
  const sinPhi = Math.sin(phi)
  return target.set(
    -radius * sinPhi * Math.cos(theta),
    radius * Math.cos(phi),
    radius * sinPhi * Math.sin(theta),
  )
}

export function deathsToRadius(deaths: number | null): number {
  const n = Math.max(1, deaths ?? 800)
  const radius = 0.012 + 0.018 * Math.log10(n)
  return Math.min(0.09, Math.max(0.016, radius))
}

export function eraColor(era: string, target: THREE.Color): THREE.Color {
  if (era === 'ancient') return target.setHex(0xc9a227)
  if (era === 'medieval') return target.setHex(0xb86b3d)
  if (era === 'early-modern') return target.setHex(0x7d9b76)
  if (era === 'industrial') return target.setHex(0x6a8caf)
  return target.setHex(0xc41e3a)
}
