import { test } from 'node:test'
import assert from 'node:assert/strict'

test('Größe der Oberfläche: Strg+Plus, Strg+Minus, Strg+0 erkannt, andere Tasten nicht', async () => {
  const { zoomTaste, ZOOM_STUFEN, ZOOM_VORGABE } = await import('../src/main/zoomTasten.ts')
  const taste = (key: string, code = '', control = true, alt = false) => zoomTaste({ type: 'keyDown', control, meta: false, alt, key, code })
  assert.equal(taste('+'), 1)
  assert.equal(taste('=', 'Equal'), 1)
  assert.equal(taste('', 'NumpadAdd'), 1)
  assert.equal(taste('-'), -1)
  assert.equal(taste('0'), 0)
  assert.equal(taste('k'), null)
  assert.equal(taste('+', '', false), null) // ohne Strg
  assert.equal(taste('+', '', true, true), null) // Alt Gr
  assert.equal(zoomTaste({ type: 'keyUp', control: true, meta: false, alt: false, key: '+', code: '' }), null)
  assert.ok(ZOOM_STUFEN.includes(ZOOM_VORGABE))
  // im Textfeld gehören Strg+Plus/Minus dem Feld (Rückmeldung vom 03.12.2026), Strg+0 setzt weiter zurück
  const imText = (key: string, code = '') => zoomTaste({ type: 'keyDown', control: true, meta: false, alt: false, key, code }, true)
  assert.equal(imText('+'), null)
  assert.equal(imText('-'), null)
  assert.equal(imText('', 'NumpadAdd'), null)
  assert.equal(imText('0'), 0)
})
