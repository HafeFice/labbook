import { test } from 'node:test'
import assert from 'node:assert/strict'
import { istAelter, modellVersion, neuereKennung } from '../src/shared/modellVersion.ts'
import { festesModell, gueltigesModell, MODELLE_VORN, MODELLE_WEITERE, modellListe, modellName } from '../src/shared/modelle.ts'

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

test('Modellwahl: vorn das neueste Opus, zwei Fable, das neueste Sonnet und Haiku, der Rest unter „Weitere Modelle“', () => {
  assert.deepEqual(MODELLE_VORN, ['claude-opus-5-6', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-sonnet-5-6', 'haiku'])
  assert.deepEqual(MODELLE_WEITERE, ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5'])
  assert.deepEqual(MODELLE_VORN.map((m) => modellName(m)), ['Opus 5.6', 'Fable 5.2', 'Fable 5.1', 'Sonnet 5.6', 'Haiku 5.5'])
  assert.deepEqual(MODELLE_WEITERE.map((m) => modellName(m)), ['Opus 5.5', 'Opus 5', 'Sonnet 5.5', 'Fable 5'])
  assert.equal(modellName('haiku', 'claude-haiku-6'), 'Haiku 6') // Kurzname: was Claude Code gemeldet hat
  assert.equal(modellName('haiku', 'claude-opus-5-5'), 'Haiku 5.5') // fremde Kennung zählt nicht
})

test('Modellwahl: wer den Kurznamen gespeichert hatte, bleibt bei 5.5', () => {
  assert.equal(festesModell('opus'), 'claude-opus-5-5')
  assert.equal(festesModell('sonnet'), 'claude-sonnet-5-5')
  for (const m of ['haiku', 'claude-opus-5-6', 'claude-fable-5-2']) assert.equal(festesModell(m), m)
  assert.ok(MODELLE_WEITERE.includes(festesModell('opus')) && MODELLE_WEITERE.includes(festesModell('sonnet')))
})

test('Modellwahl lernt neue Versionen: die neuesten vorn, die älteren unter „Weitere Modelle“', () => {
  assert.deepEqual(modellListe(['claude-fable-5-3', 'claude-sonnet-6']), {
    vorn: ['claude-opus-5-6', 'claude-fable-5-3', 'claude-fable-5-2', 'claude-sonnet-6', 'haiku'],
    weitere: ['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5']
  })
  // doppelt, mit Datum, fremde Familie oder älter als die bekannten ändert nichts
  assert.deepEqual(modellListe(['claude-fable-5-2', 'claude-fable-5-0', 'claude-fable-5-1-20261101', 'claude-haiku-6', 'claude-opus-4-8', 'claude-sonnet-5']), modellListe())
  assert.equal(modellName('claude-fable-5-3'), 'Fable 5.3')
  assert.ok(gueltigesModell('opus') && gueltigesModell('claude-opus-5-6') && gueltigesModell('claude-fable-6'))
  assert.ok(!gueltigesModell('fable; rm') && !gueltigesModell('') && !gueltigesModell(42))
})
