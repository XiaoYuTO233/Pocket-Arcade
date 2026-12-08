import { oceanGeneration, oceanPhysics } from './config'

export const viewDistance = oceanGeneration.visible
export const waterWidth = oceanPhysics.waterWidth
export const topSpeed = oceanPhysics.maxSpeed
export const warningDistance = {
  standard: topSpeed * oceanGeneration.ordinaryWarning,
  complex: topSpeed * oceanGeneration.complexWarning,
}

export interface OceanCamera {
  width: number
  height: number
  center: number
  horizon: number
  contact: number
  nearScale: number
}

export function oceanCamera(width: number, height: number): OceanCamera {
  return {
    width,
    height,
    center: width / 2,
    horizon: height * 0.27,
    contact: height * 0.82,
    nearScale: Math.min(width * 0.82, height * 1.8) / waterWidth,
  }
}

export function project(camera: OceanCamera, x: number, depth: number) {
  const perspective = 24 / (24 + depth)
  const scale = camera.nearScale * perspective
  return {
    x: camera.center + x * scale,
    y: camera.horizon + (camera.contact - camera.horizon) * perspective,
    scale,
  }
}
