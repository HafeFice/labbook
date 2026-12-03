import { test } from 'node:test'
import assert from 'node:assert/strict'
import { erwarteteMassen, groessterTeil } from '../src/shared/massen.ts'

const nah = (ist: number, soll: number, stellen = 4) => assert.ok(Math.abs(ist - soll) < 10 ** -stellen, `${ist} statt ${soll}`)

test('Erwartete Massen: Benzoesäure (Vergleich mit den bekannten Werten)', () => {
  const m = erwarteteMassen('C7H6O2')!
  nah(m.mono, 122.036779)
  nah(m.mh, 123.044056)
  nah(m.mna, 145.025997)
  nah(m.mMinusH, 121.029503)
  assert.deepEqual(m.muster, [])
})

test('Erwartete Massen: Isotopenmuster von Cl und Br', () => {
  const cl = erwarteteMassen('C6H5Cl')!
  nah(cl.mono, 112.007978)
  assert.equal(cl.muster.length, 2)
  nah(cl.muster[1].plus, 1.99705)
  assert.equal(Math.round(cl.muster[1].anteil), 32)
  const br2 = erwarteteMassen('CH2Br2')!
  assert.deepEqual(br2.muster.map((p) => Math.round(p.anteil)), [51, 100, 49])
  assert.equal(erwarteteMassen('C2H6Hg'), null)
  assert.equal(erwarteteMassen('Unsinn'), null)
})

test('Erwartete Massen: bei Salzen zählt der größte Teil', () => {
  const zaehle = (s: string) => (s.match(/[A-Z]/g) ?? []).length
  assert.equal(groessterTeil('Cl.CCN(CC)CC', zaehle), 'CCN(CC)CC')
  assert.equal(groessterTeil('OC(=O)C(F)(F)F.NCC(=O)NCC(=O)NCC(=O)NCC(=O)O', zaehle), 'NCC(=O)NCC(=O)NCC(=O)NCC(=O)O')
})
