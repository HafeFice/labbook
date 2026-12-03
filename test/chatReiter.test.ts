import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALLGEMEIN, basisVon, gueltigerSchluessel, reiterNr, reiterSchluessel, reiterVon } from '../src/main/chatAblage.ts'

test('Reiter: weitere Gespräche eines Eintrags als <Eintrag>~2 usw.', () => {
  assert.ok(gueltigerSchluessel('ST300~2'))
  assert.ok(gueltigerSchluessel(`${ALLGEMEIN}~3`))
  assert.ok(!gueltigerSchluessel('ST300~1'))
  assert.ok(!gueltigerSchluessel('ST300~0'))
  assert.ok(!gueltigerSchluessel('ST300~1000'))
  assert.ok(!gueltigerSchluessel('ST300~2~3'))
  assert.ok(!gueltigerSchluessel('~2'))
  assert.ok(!gueltigerSchluessel('../ST300~2'))
  assert.equal(basisVon('ST300~2'), 'ST300')
  assert.equal(basisVon('Probe-7'), 'Probe-7')
  assert.equal(reiterNr('ST300~12'), 12)
  assert.equal(reiterNr('ST300'), 1)
  assert.equal(reiterSchluessel('ST300', 1), 'ST300')
  assert.equal(reiterSchluessel('ST300', 4), 'ST300~4')
})

test('Reiter eines Eintrags aus den Dateien der Ablage', () => {
  const dateien = ['ST300.jsonl', 'ST300~3.jsonl', 'ST300~2.jsonl', 'ST3000~2.jsonl', 'ST300~1.jsonl', 'zustaendig.json', `${ALLGEMEIN}~2.jsonl`]
  assert.deepEqual(reiterVon('', 'ST300', dateien), [1, 2, 3])
  assert.deepEqual(reiterVon('', 'ST301', dateien), [1])
  assert.deepEqual(reiterVon('', ALLGEMEIN, dateien), [1, 2])
})
