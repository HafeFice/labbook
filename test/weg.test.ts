import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aehnlicheReaktionen, formelAenderung, gesamtausbeute, kantenSchluessel, laengsterWeg, vorstufen, wocheVon, wochenEnde } from '../src/shared/weg.ts'
import type { Kante } from '../src/shared/stammbaum.ts'

// erfundener Baum: A → B → C → D, dazu E → C (konvergent) und D → B (Kreis, z. B. wieder entschützt)
const k = (von: string, nach: string, nr: string): Kante => ({ von, nach, nr: [nr], art: 'struktur' })
const KANTEN = [k('A', 'B', 'AB201'), k('B', 'C', 'AB202'), k('E', 'C', 'AB203'), k('C', 'D', 'AB204'), k('D', 'B', 'AB205')]

test('Weg: alle Vorstufen mit Tiefe, Kreise nur einmal', () => {
  const v = vorstufen(KANTEN, 'D')
  assert.deepEqual([...v.knoten].sort(), ['A', 'B', 'C', 'D', 'E'])
  assert.equal(v.kanten.get('C→D'), 1)
  assert.equal(v.kanten.get('B→C'), 2)
  assert.equal(v.kanten.get('E→C'), 2)
  assert.equal(v.kanten.get('A→B'), 3)
  assert.deepEqual([...vorstufen(KANTEN, 'A').knoten], ['A'])
})

test('Weg: längste lineare Folge bis zum Ziel', () => {
  assert.deepEqual(laengsterWeg(KANTEN, 'D').map(kantenSchluessel), ['A→B', 'B→C', 'C→D'])
  assert.deepEqual(laengsterWeg(KANTEN, 'C').map(kantenSchluessel), ['A→B', 'B→C'])
  assert.deepEqual(laengsterWeg(KANTEN, 'A'), [])
})

test('Gesamtausbeute: Produkt der Stufen, Spanne bei Wiederholungen, keine bei fehlender Stufe', () => {
  const g = gesamtausbeute([[80], [50, 70], [90]])!
  assert.ok(Math.abs(g.min - 36) < 1e-9)
  assert.ok(Math.abs(g.max - 50.4) < 1e-9)
  assert.equal(gesamtausbeute([[80], []]), null)
  assert.equal(gesamtausbeute([]), null)
})

test('Zeitleiste: Montag und Sonntag der Woche', () => {
  assert.equal(wocheVon('2026-11-07'), '2026-11-02') // Samstag
  assert.equal(wocheVon('2026-11-02'), '2026-11-02') // Montag
  assert.equal(wocheVon('2026-11-08'), '2026-11-02') // Sonntag
  assert.equal(wocheVon('2027-01-01'), '2026-12-28') // über den Jahreswechsel
  assert.equal(wocheVon(''), null)
  assert.equal(wochenEnde('2026-12-28'), '2027-01-03')
})

test('Ähnliche Reaktionen: gleiche Änderung der Summenformel', () => {
  assert.equal(formelAenderung('C7 H9 N O2', 'C9 H11 N O3'), '+C2H2O') // Acetylierung
  assert.equal(formelAenderung('C10H19NO2', 'C5H11N'), '−C5H8O2') // Boc ab
  assert.equal(formelAenderung('C8H8O2', 'C7H6O2'), '−CH2') // Methylester verseift
  assert.equal(formelAenderung('C6H6', 'C6H6'), null)
  const formel: Record<string, string> = { a1: 'C7H9NO', a2: 'C9H11NO2', b1: 'C6H7N', b2: 'C8H9NO', c1: 'C6H6', c2: 'C6H5Cl' }
  const kanten: Kante[] = [k('a1', 'a2', 'AB301'), k('b1', 'b2', 'AB302'), k('c1', 'c2', 'AB303')]
  const r = aehnlicheReaktionen(kanten, (id) => formel[id], 'a2')
  assert.deepEqual(r.map((x) => [x.aenderung, x.nr]), [['+C2H2O', ['AB302']]])
  assert.deepEqual(aehnlicheReaktionen(kanten, (id) => formel[id], 'c2').map((x) => x.nr), [[]])
})
