import { test } from 'node:test'
import assert from 'node:assert/strict'
import { istAelter, modellVersion, neuereKennung } from '../src/shared/modellVersion.ts'
import { gueltigesModell, MODELLE_VORN, MODELLE_WEITERE, modellListe, modellName } from '../src/shared/modelle.ts'

test('Modellversionen: Familie und Nummer, älter und neuer; nach dem Herunterstufen bleibt die neuere', () => {
  assert.deepEqual(modellVersion('claude-opus-5-5'), { familie: 'opus', version: [5, 5] })
  assert.deepEqual(modellVersion('claude-opus-5'), { familie: 'opus', version: [5, 0] })
  assert.deepEqual(modellVersion('claude-haiku-4-5-20251001'), { familie: 'haiku', version: [4, 5] })
  assert.equal(modellVersion('<synthetic>'), null)
  assert.equal(istAelter('claude-opus-5', 'claude-opus-5-5'), true)
  assert.equal(istAelter('claude-opus-5-5', 'claude-opus-5'), false)
  assert.equal(istAelter('claude-opus-5-5', 'claude-opus-5-5'), false)
  assert.equal(istAelter('claude-sonnet-4-5', 'claude-opus-5-5'), false)
  assert.equal(istAelter(undefined, 'claude-opus-5-5'), false)
  assert.equal(neuereKennung('claude-opus-5-5', 'claude-opus-5'), 'claude-opus-5-5')
  assert.equal(neuereKennung('claude-opus-5', 'claude-opus-5-5'), 'claude-opus-5-5')
  assert.equal(neuereKennung(undefined, 'claude-opus-5'), 'claude-opus-5')
  assert.equal(neuereKennung('claude-opus-6', 'claude-opus-5-5'), 'claude-opus-6')
})

test('Modellwahl wie in der Claude-App: vorn Opus, Fable 5.2 und 5.1, Sonnet, Haiku, unter „Weitere Modelle“ Opus 5 und Fable 5', () => {
  assert.deepEqual(MODELLE_VORN, ['opus', 'claude-fable-5-2', 'claude-fable-5-1', 'sonnet', 'haiku'])
  assert.deepEqual(MODELLE_WEITERE, ['claude-opus-5', 'claude-fable-5'])
  assert.equal(modellName('opus', 'claude-opus-5-5'), 'Opus 5.5')
  assert.equal(modellName('haiku'), 'Haiku 5.5') // noch keine Antwort: die Version, die der Kurzname heute meint
  assert.equal(modellName('claude-fable-5-2'), 'Fable 5.2')
  assert.equal(modellName('claude-fable-5-1'), 'Fable 5.1')
  assert.equal(modellName('claude-opus-5'), 'Opus 5')
  assert.equal(modellName('claude-fable-5'), 'Fable 5')
  assert.equal(modellName('sonnet', 'claude-opus-5-5'), 'Sonnet 5.5') // fremde Kennung zählt nicht
})

test('Modellwahl lernt neue Fable-Versionen: die zwei neuesten vorn, die älteren unter „Weitere Modelle“', () => {
  assert.deepEqual(modellListe(['claude-fable-5-3']), { vorn: ['opus', 'claude-fable-5-3', 'claude-fable-5-2', 'sonnet', 'haiku'], weitere: ['claude-opus-5', 'claude-fable-5-1', 'claude-fable-5'] })
  // doppelt, mit Datum oder fremde Familie ändern nichts
  assert.deepEqual(modellListe(['claude-fable-5-2', 'claude-fable-5-0', 'claude-fable-5-1-20261101', 'claude-opus-6']), modellListe())
  assert.equal(modellName('claude-fable-5-3'), 'Fable 5.3')
  assert.ok(gueltigesModell('opus') && gueltigesModell('claude-fable-5-3') && gueltigesModell('claude-fable-6'))
  assert.ok(!gueltigesModell('fable; rm') && !gueltigesModell('') && !gueltigesModell(42))
})
