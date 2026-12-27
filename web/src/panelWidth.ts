// Width of the editor's right-hand panel (properties, YAML, history…), set with its splitter.
// The layout also caps the column at 45vw so the canvas keeps most of the screen.
export const panelWidthLimits = { min: 300, max: 800, default: 380, step: 10, largeStep: 50 } as const

export function panelWidthMax(viewport: number) {
  return Math.max(panelWidthLimits.min, Math.min(panelWidthLimits.max, Math.floor(viewport * 0.45)))
}

export function clampPanelWidth(value: number, viewport: number) {
  if (!Number.isFinite(value)) return Math.min(panelWidthLimits.default, panelWidthMax(viewport))
  return Math.max(panelWidthLimits.min, Math.min(panelWidthMax(viewport), Math.round(value)))
}

export function storedPanelWidth(raw: string | null) {
  const value = Number(raw)
  return raw && Number.isFinite(value) ? Math.max(panelWidthLimits.min, Math.min(panelWidthLimits.max, Math.round(value))) : panelWidthLimits.default
}

// The panel sits on the right, so its width is the distance from the pointer to the layout's right edge.
export function panelWidthFromPointer(layoutRight: number, clientX: number, viewport: number) {
  return clampPanelWidth(layoutRight - clientX, viewport)
}

// Arrow keys move the splitter: left widens the panel, right narrows it. Returns null for other keys.
export function panelWidthFromKey(width: number, key: string, largeStep: boolean, viewport: number) {
  const step = largeStep ? panelWidthLimits.largeStep : panelWidthLimits.step
  if (key === 'ArrowLeft') return clampPanelWidth(width + step, viewport)
  if (key === 'ArrowRight') return clampPanelWidth(width - step, viewport)
  if (key === 'Home') return panelWidthLimits.min
  if (key === 'End') return panelWidthMax(viewport)
  return null
}
