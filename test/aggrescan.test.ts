import { test } from 'node:test'
import assert from 'node:assert/strict'
import { A3V, aggrescan, fensterbreite, hotSpots, HST } from '../src/shared/aggrescan.ts'

const nah = (a: number, b: number) => Math.abs(a - b) < 1e-9

test('AGGRESCAN: Skala aus Additional file 1, Fenster nach Länge', () => {
  assert.equal(Object.keys(A3V).length, 20)
  assert.equal(A3V.I, 1.822)
  assert.equal(A3V.D, -1.836)
  assert.deepEqual([3, 75, 76, 175, 176, 300, 301].map(fensterbreite), [5, 5, 7, 7, 9, 9, 11])
})

test('AGGRESCAN: Fenstermittel mit gedachten Resten an beiden Enden, Rand übernimmt das erste bzw. letzte Fenster', () => {
  // 7 Reste, Fenster 5; Kette 0..8 mit N = (K+R)/2, C = (D+E)/2
  const codes = ['A', 'I', 'V', 'G', 'F', 'L', 'S']
  const kette = [(A3V.K + A3V.R) / 2, ...codes.map((c) => A3V[c]), (A3V.D + A3V.E) / 2]
  const mittel = (c: number) => (kette[c - 2] + kette[c - 1] + kette[c] + kette[c + 1] + kette[c + 2]) / 5
  const a = aggrescan(codes)!
  assert.equal(a.fenster, 5)
  // Rest 1 steht nie in der Mitte: Wert des ersten Fensters (Mitte 2); Rest 7 der des letzten (Mitte 6)
  const erwartet = [mittel(2), mittel(2), mittel(3), mittel(4), mittel(5), mittel(6), mittel(6)]
  a.profil.forEach((x, i) => assert.ok(nah(x, erwartet[i]), `Rest ${i + 1}`))
  const summe = erwartet.reduce((s, x) => s + x, 0)
  assert.ok(nah(a.na4vSS, (summe / 7) * 100))
})

test('AGGRESCAN: nur die 20 Aminosäuren, mindestens drei Reste', () => {
  assert.equal(aggrescan(['A', 'X', 'G']), null)
  assert.equal(aggrescan(['A', 'G']), null)
  assert.ok(aggrescan(['A', 'G', 'V']))
})

test('Hot Spots: mindestens 5 Reste über dem Schwellenwert, Prolin unterbricht', () => {
  const codes = 'AAAAAAPAAAAAAAAG'.split('')
  const profil = codes.map((c) => (c === 'G' ? -1 : 1))
  // Reste 1–6 (6 lang), Prolin an 7, Reste 8–15 (8 lang); G an 16 unter dem Schwellenwert
  assert.deepEqual(hotSpots(codes, profil, 0), [
    { von: 1, bis: 6 },
    { von: 8, bis: 15 }
  ])
  assert.deepEqual(hotSpots(['A', 'A', 'A', 'A'], [1, 1, 1, 1], 0), [])
})

test('AGGRESCAN: Rechenbeispiel aus der Hilfedatei (Additional file 2) und Schwellenwert', () => {
  // a4v(F) in DAEFRHDSGYEVHH = (-0,036 - 1,412 + 1,754 - 1,240 - 1,033) / 5 = -0,3934
  const a = aggrescan('DAEFRHDSGYEVHH'.split(''))!
  assert.equal(a.fenster, 5)
  assert.equal(Math.round(a.profil[3] * 10000) / 10000, -0.3934)
  assert.equal(HST, -0.02)
})
