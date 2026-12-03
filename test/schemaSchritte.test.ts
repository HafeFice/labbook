// Produkte und Edukte späterer Schritte eines gezeichneten Schemas in ihre Stufe (seit 18.11.2026)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aenderungenAusSchema, alsTeil, schritteAusKet, teileMitSchritten } from '../src/shared/schemaTeile.ts'

// Molekül als Rechteck aus vier Atomen um (x, y); das Etikett des ersten Atoms steht für die Summenformel im Test
const mol = (x: number, y: number, formel: string, b = 2, h = 1.2) => ({
  type: 'molecule',
  atoms: [
    { label: formel, location: [x - b, y - h, 0] },
    { label: 'C', location: [x + b, y - h, 0] },
    { label: 'C', location: [x + b, y + h, 0] },
    { label: 'C', location: [x - b, y + h, 0] }
  ],
  bonds: []
})
const pfeil = (x0: number, y0: number, x1: number, y1: number) => ({ type: 'arrow', data: { mode: 'open-angle', pos: [{ x: x0, y: y0, z: 0 }, { x: x1, y: y1, z: 0 }] } })
const ket = (teile: Record<string, unknown>, pfeile: unknown[]) => JSON.stringify({ root: { nodes: [...Object.keys(teile).map((r) => ({ $ref: r })), ...pfeile] }, ...teile })

test('Zwei Schritte nebeneinander: Zwischenprodukt Schritt 1, Endprodukt Schritt 2, Reagenz am zweiten Pfeil Edukt 2', () => {
  const k = ket(
    { mol0: mol(2, -2.5, 'A'), mol1: mol(27, -2.5, 'C'), mol2: mol(16, -2.5, 'B'), mol3: mol(21.8, 1.5, 'R', 1, 0.8) },
    [pfeil(5.9, -2.4, 12.5, -2.4), pfeil(19.9, -2.4, 23.7, -2.4)]
  )
  const s = schritteAusKet(k)
  assert.deepEqual(s.get('mol2'), { seite: 'produkt', schritt: 1 })
  assert.deepEqual(s.get('mol1'), { seite: 'produkt', schritt: 2 })
  assert.deepEqual(s.get('mol0'), { seite: 'edukt', schritt: 1 })
  assert.deepEqual(s.get('mol3'), { seite: 'edukt', schritt: 2 })
})

test('Zweiter Schritt senkrecht darunter wie in den eigenen Schemata', () => {
  const k = ket({ mol0: mol(2, 0, 'A'), mol1: mol(16, 0, 'B'), mol2: mol(16, -10, 'C') }, [pfeil(5, 0, 12, 0), pfeil(16, -2, 16, -7.5)])
  const s = schritteAusKet(k)
  assert.equal(s.get('mol1')?.schritt, 1)
  assert.deepEqual(s.get('mol2'), { seite: 'produkt', schritt: 2 })
})

test('Ein Schritt oder keine eindeutige Kette: keine Angabe (alles bleibt in Stufe 1)', () => {
  assert.equal(schritteAusKet(ket({ mol0: mol(0, 0, 'A'), mol1: mol(10, 0, 'B') }, [pfeil(3, 0, 7, 0)])).size, 0)
  // zwei getrennte Reaktionen nebeneinander: zwei Anfänge
  const zwei = ket({ a: mol(0, 0, 'A'), b: mol(10, 0, 'B'), c: mol(0, -10, 'C'), d: mol(10, -10, 'D') }, [pfeil(3, 0, 7, 0), pfeil(3, -10, 7, -10)])
  assert.equal(schritteAusKet(zwei).size, 0)
  assert.equal(schritteAusKet('kein json').size, 0)
})

test('Teile aus der RXN-Datei bekommen den Schritt über die Summenformel; daraus wird die Stufe', async () => {
  const k = ket({ mol0: mol(2, -2.5, 'C5H10O'), mol1: mol(27, -2.5, 'C7H12O'), mol2: mol(16, -2.5, 'C9H14O2') }, [pfeil(5.9, -2.4, 12.5, -2.4), pfeil(19.9, -2.4, 23.7, -2.4)])
  // Formel des einzelnen Moleküls: im Test das Etikett seines ersten Atoms
  const formel = async (m: string) => {
    const x = JSON.parse(m) as Record<string, { atoms: { label: string }[] }>
    const ref = Object.keys(x).find((r) => r !== 'root')!
    return x[ref].atoms[0].label
  }
  const teile = await teileMitSchritten(
    k,
    [alsTeil('edukt', 'A', '86.13', 'C5 H10 O'), alsTeil('produkt', 'C', '112.17', 'C7 H12 O'), alsTeil('produkt', 'B', '154.21', 'C9 H14 O2')],
    formel
  )
  assert.deepEqual(teile.map((t) => t.schritt), [undefined, 2, undefined])
  const ops = aenderungenAusSchema(['ansaetze', 0], { id: 'A', stoffe: [], produkte: [] }, teile, 'AB201')
  const produkte = ops.filter((o) => o.art === 'haengeAn' && o.pfad.at(-1) === 'produkte').map((o) => (o as { wert: Record<string, unknown> }).wert)
  assert.equal(produkte.find((p) => p.smiles === 'C')?.stufe, 2)
  assert.equal(produkte.find((p) => p.smiles === 'B')?.stufe, undefined)
})
