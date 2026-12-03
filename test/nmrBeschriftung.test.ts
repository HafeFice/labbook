import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signalBereich, verteile } from '../src/shared/nmrBeschriftung.ts'

test('Beschriftungen: einzelne bleiben über dem Peak, dichte rücken um ihre Mitte auseinander', () => {
  assert.deepEqual(verteile([50, 200], 11, 0, 400), [50, 200])
  // drei Peaks im Abstand von 2 px: um die Mitte 102 verteilt
  assert.deepEqual(verteile([100, 102, 104], 11, 0, 400), [91, 102, 113])
  // nie enger als der Abstand, nie über den Rand
  const x = verteile([1, 2, 3, 4, 398, 399], 11, 0, 400)
  for (let i = 1; i < x.length; i++) assert.ok(x[i] - x[i - 1] >= 11 - 1e-9)
  assert.ok(x[0] >= 0 && x[x.length - 1] <= 400)
  // dichte Gruppe rechts, die an eine einzelne Beschriftung links von ihr stößt: nichts ragt über den rechten Rand
  // (17 Multiplett-Schilder eines echten Spektrums; vorher lag das letzte bei 1145 statt höchstens 1058)
  const schilder = [79, 243, 299, 410, 634, 639, 654, 668, 799, 808, 815, 829, 928, 958, 974, 992, 1023]
  const lage = verteile(schilder, 56.5, 44, 1058)
  for (let i = 1; i < lage.length; i++) assert.ok(lage[i] - lage[i - 1] >= 56.5 - 1e-9)
  assert.ok(lage[0] >= 44 && lage[lage.length - 1] <= 1058 + 1e-9)
  // mehr als hineinpasst: gleichmäßig über die Breite
  const voll = verteile(Array.from({ length: 50 }, (_, i) => 10 + i), 11, 0, 98)
  assert.equal(voll[0], 0)
  assert.equal(voll[voll.length - 1], 98)
})

test('Bereich mit Signal mit Rand, sonst alles', () => {
  // 0 bis 20 ppm in 2001 Punkten, Signal zwischen 9 und 1 ppm
  const werte = Array.from({ length: 2001 }, (_, i) => {
    const ppm = 20 - i * 0.01
    return ppm <= 9 && ppm >= 1 ? (Math.abs(ppm - 5) < 0.05 ? 100 : 10) : 0.5
  })
  const b = signalBereich(werte, 20, 0)
  assert.ok(b)
  assert.ok(b[0] > 9 && b[0] < 10, String(b[0]))
  assert.ok(b[1] < 1 && b[1] > 0, String(b[1]))
  assert.equal(signalBereich(Array.from({ length: 100 }, () => 1), 20, 0), null)
})
