export interface CameraBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface CameraViewport {
  x: number
  y: number
  width: number
  height: number
}

export interface FitViewportOptions {
  minZoom: number
  maxZoom: number
  padding: number
}

export interface FittedViewport {
  zoom: number
  x: number
  y: number
  belowReadableFloor: boolean
}

const finiteOrZero = (value: number) => Number.isFinite(value) ? value : 0

export function fitViewport(bounds: CameraBounds, viewport: CameraViewport, options: FitViewportOptions): FittedViewport {
  const width = Math.max(0, finiteOrZero(bounds.width))
  const height = Math.max(0, finiteOrZero(bounds.height))
  const x = finiteOrZero(bounds.x)
  const y = finiteOrZero(bounds.y)
  const viewportWidth = finiteOrZero(viewport.width)
  const viewportHeight = finiteOrZero(viewport.height)
  const centerX = finiteOrZero(viewport.x) + viewportWidth / 2
  const centerY = finiteOrZero(viewport.y) + viewportHeight / 2
  const padding = Math.max(0, finiteOrZero(options.padding))
  const maxZoom = Math.min(1, Math.max(0, finiteOrZero(options.maxZoom)))
  const minZoom = Math.max(0, finiteOrZero(options.minZoom))
  const availableWidth = viewportWidth - padding * 2
  const availableHeight = viewportHeight - padding * 2

  if (availableWidth <= 0 || availableHeight <= 0) {
    return { zoom: 1, x: centerX - x - width / 2, y: centerY - y - height / 2, belowReadableFloor: false }
  }

  const fitted = Math.min(width > 0 ? availableWidth / width : Infinity, height > 0 ? availableHeight / height : Infinity)
  const zoom = Math.min(maxZoom, fitted)
  return {
    zoom,
    x: centerX - (x + width / 2) * zoom,
    y: centerY - (y + height / 2) * zoom,
    belowReadableFloor: fitted < minZoom,
  }
}

export function fitCanvasHeight(bounds: CameraBounds, viewportWidth: number, padding: number, maxHeight: number): number {
  const width = Math.max(0, finiteOrZero(bounds.width))
  const height = Math.max(0, finiteOrZero(bounds.height))
  const availableWidth = finiteOrZero(viewportWidth) - Math.max(0, finiteOrZero(padding)) * 2
  if (width <= 0 || height <= 0 || availableWidth <= 0) return maxHeight
  return Math.min(maxHeight, availableWidth * height / width + Math.max(0, finiteOrZero(padding)) * 2)
}
