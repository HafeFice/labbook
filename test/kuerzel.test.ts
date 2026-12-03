import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatKuerzel } from '../src/renderer/src/kuerzel.ts'

const taste = (key: string, code: string, mit: { shift?: boolean; alt?: boolean; ctrl?: boolean } = {}) =>
  formatKuerzel({ key, code, ctrlKey: mit.ctrl ?? true, metaKey: false, shiftKey: !!mit.shift, altKey: !!mit.alt })

test('Tastenkürzel wie in PowerPoint und Word, deutsche und englische Tastatur', () => {
  // deutsch: Strg++ und Strg+# tief, Strg+Umschalt++ (meldet „*“) hoch, Ziffernblock wie die Plustaste
  assert.equal(taste('+', 'BracketRight'), 'tief')
  assert.equal(taste('+', 'NumpadAdd'), 'tief')
  assert.equal(taste('#', 'Backslash'), 'tief')
  assert.equal(taste('*', 'BracketRight', { shift: true }), 'hoch')
  // englisch: Strg+= tief, Strg+Umschalt+= („+“) hoch
  assert.equal(taste('=', 'Equal'), 'tief')
  assert.equal(taste('+', 'Equal', { shift: true }), 'hoch')
  // fett, kursiv, unterstrichen: Strg+B, I, U und wie im deutschen Word Strg+Umschalt+F, K, U
  assert.equal(taste('b', 'KeyB'), 'fett')
  assert.equal(taste('I', 'KeyI'), 'kursiv')
  assert.equal(taste('F', 'KeyF', { shift: true }), 'fett')
  assert.equal(taste('K', 'KeyK', { shift: true }), 'kursiv')
  assert.equal(taste('U', 'KeyU', { shift: true }), 'unterstrichen')
  assert.equal(taste(' ', 'Space'), 'ohne')
  // AltGr (Strg+Alt) bleibt Text, z. B. ~ auf der Plustaste; ohne Strg nichts; Strg+K ohne Umschalt sucht weiter
  assert.equal(taste('~', 'BracketRight', { alt: true }), null)
  assert.equal(taste('+', 'BracketRight', { ctrl: false }), null)
  assert.equal(taste('k', 'KeyK'), null)
})
