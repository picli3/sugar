import test from 'node:test'
import assert from 'node:assert/strict'
import { clampPanelWidth, panelWidthFromKey, panelWidthFromPointer, panelWidthLimits, panelWidthMax, storedPanelWidth } from '../src/panelWidth.ts'

test('the panel never exceeds 800 px or 45% of the viewport, nor goes under 300 px', () => {
  assert.equal(panelWidthMax(2560), 800)
  assert.equal(panelWidthMax(1440), 648)
  assert.equal(panelWidthMax(600), 300)
  assert.equal(clampPanelWidth(1000, 1440), 648)
  assert.equal(clampPanelWidth(120, 1440), 300)
  assert.equal(clampPanelWidth(412.6, 1440), 413)
  assert.equal(clampPanelWidth(Number.NaN, 1440), panelWidthLimits.default)
})

test('stored widths keep the saved preference within the absolute limits', () => {
  assert.equal(storedPanelWidth(null), 380)
  assert.equal(storedPanelWidth(''), 380)
  assert.equal(storedPanelWidth('abc'), 380)
  assert.equal(storedPanelWidth('520'), 520)
  assert.equal(storedPanelWidth('5000'), 800)
  assert.equal(storedPanelWidth('10'), 300)
})

test('dragging the splitter measures from the right edge of the layout', () => {
  assert.equal(panelWidthFromPointer(1440, 1000, 1440), 440)
  assert.equal(panelWidthFromPointer(1440, 200, 1440), 648)
  assert.equal(panelWidthFromPointer(1440, 1400, 1440), 300)
})

test('arrow keys widen to the left and narrow to the right; Home and End jump to the limits', () => {
  assert.equal(panelWidthFromKey(400, 'ArrowLeft', false, 1440), 410)
  assert.equal(panelWidthFromKey(400, 'ArrowRight', false, 1440), 390)
  assert.equal(panelWidthFromKey(400, 'ArrowLeft', true, 1440), 450)
  assert.equal(panelWidthFromKey(305, 'ArrowRight', true, 1440), 300)
  assert.equal(panelWidthFromKey(640, 'ArrowLeft', true, 1440), 648)
  assert.equal(panelWidthFromKey(400, 'Home', false, 1440), 300)
  assert.equal(panelWidthFromKey(400, 'End', false, 1440), 648)
  assert.equal(panelWidthFromKey(400, 'Enter', false, 1440), null)
})
