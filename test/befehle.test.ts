import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findeBefehle } from '../src/renderer/src/befehle.ts'

test('Befehle in der Suche: Wortanfänge, keine Treffer für Nummern', () => {
  assert.deepEqual(findeBefehle('stamm').map((b) => b.id), ['uebersicht'])
  assert.deepEqual(findeBefehle('neu').map((b) => b.id), ['neu'])
  assert.deepEqual(findeBefehle('pdf').map((b) => b.id), ['export'])
  assert.deepEqual(findeBefehle('ST201'), [])
  assert.deepEqual(findeBefehle('e'), [])
  assert.deepEqual(findeBefehle('neu', (id) => id !== 'neu'), [])
})
