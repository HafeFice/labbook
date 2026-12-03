import { test } from 'node:test'
import assert from 'node:assert/strict'
import { teileKuerzel } from '../src/shared/tippText.ts'

test('Tooltips: Kürzel am Ende nach „ · “ wird abgetrennt, Erklärungen mit „ · “ bleiben Text (08.11.2026)', () => {
  assert.deepEqual(teileKuerzel('Fett · Strg+B'), { text: 'Fett', kuerzel: 'Strg+B' })
  // eine einzelne Taste (Laborbuch NMR)
  assert.deepEqual(teileKuerzel('Zoomen: Bereich aufziehen · Z'), { text: 'Zoomen: Bereich aufziehen', kuerzel: 'Z' })
  assert.deepEqual(teileKuerzel('Hineinzoomen · +'), { text: 'Hineinzoomen', kuerzel: '+' })
  assert.deepEqual(teileKuerzel('Name\nErklärung in zwei Sätzen. · K'), { text: 'Name\nErklärung in zwei Sätzen.', kuerzel: 'K' })
  assert.deepEqual(teileKuerzel('Hochgestellt · Strg+Umschalt+Plus'), { text: 'Hochgestellt', kuerzel: 'Strg+Umschalt+Plus' })
  assert.deepEqual(teileKuerzel('Rückgängig: Stoff · Strg+Z'), { text: 'Rückgängig: Stoff', kuerzel: 'Strg+Z' })
  assert.deepEqual(teileKuerzel('Ziehen zum Sortieren, Rechtsklick für mehr · Alt+↑/↓'), { text: 'Ziehen zum Sortieren, Rechtsklick für mehr', kuerzel: 'Alt+↑/↓' })
  assert.deepEqual(teileKuerzel('Kasten verschieben: ziehen · ↑/↓'), { text: 'Kasten verschieben: ziehen', kuerzel: '↑/↓' })
  assert.deepEqual(teileKuerzel('Ziehen: drehen · Rechtsklick: verschieben · Mausrad: zoomen'), { text: 'Ziehen: drehen · Rechtsklick: verschieben · Mausrad: zoomen', kuerzel: '' })
  assert.deepEqual(teileKuerzel('Senden · Enter'), { text: 'Senden', kuerzel: 'Enter' })
  assert.deepEqual(teileKuerzel('Nur Text'), { text: 'Nur Text', kuerzel: '' })
})
