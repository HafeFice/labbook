import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leseDauer, zeigeRest } from '../src/shared/timer.ts'

test('Timer: Eingabe der Dauer', () => {
  const min = 60_000
  assert.equal(leseDauer('10'), 10 * min)
  assert.equal(leseDauer('1,5'), 90_000)
  assert.equal(leseDauer('90 s'), 90_000)
  assert.equal(leseDauer('2h'), 120 * min)
  assert.equal(leseDauer('2 h 30'), 150 * min)
  assert.equal(leseDauer('1 h 30 min'), 90 * min)
  assert.equal(leseDauer('5 min 30'), 330_000)
  assert.equal(leseDauer('1:30'), 90_000)
  assert.equal(leseDauer('1:30:00'), 90 * min)
  assert.equal(leseDauer('3 Std'), 180 * min)
  for (const falsch of ['', '0', 'abc', '10 x', '-5', '49 h', '5 min 30 s 2']) assert.equal(leseDauer(falsch), null, falsch)
})

test('Timer: Rest anzeigen', () => {
  assert.equal(zeigeRest(0), '0:00')
  assert.equal(zeigeRest(1), '0:01')
  assert.equal(zeigeRest(59_001), '1:00')
  assert.equal(zeigeRest(10 * 60_000), '10:00')
  assert.equal(zeigeRest(3600_000 + 5_000), '1:00:05')
})
