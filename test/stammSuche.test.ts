import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leseStammSuche, passtSuche } from '../src/shared/stammSuche.ts'

// erfundene Einträge
const A = { nr: 'AB201', titel: 'Amidkupplung', stoffe: ['HATU', 'DIPEA', 'Benzoesäure'], bedingungen: 'DMF, RT, 16 h', ausbeuten: [78] }
const B = { nr: 'AB202', titel: 'Veresterung', stoffe: ['Methanol', 'H₂SO₄'], ausbeuten: [55, 62] }
const C = { nr: 'AB203', titel: 'Kupplung ohne Ausbeute', stoffe: ['HATU'] }

test('Stammbaum-Suche: Nummer, Wörter, Ausbeute', () => {
  assert.deepEqual(leseStammSuche('ab201'), { nummer: 'AB201', woerter: [] })
  assert.deepEqual(leseStammSuche('Ausbeute > 70 %'), { ausbeute: { op: '>', wert: 70 }, woerter: [] })
  assert.deepEqual(leseStammSuche('HATU ausbeute ≥ 60'), { ausbeute: { op: '>=', wert: 60 }, woerter: ['HATU'] })
  assert.equal(leseStammSuche('   '), null)
  const hatu = leseStammSuche('HATU')!
  assert.deepEqual([A, B, C].filter((e) => passtSuche(hatu, e)).map((e) => e.nr), ['AB201', 'AB203'])
  const gut = leseStammSuche('Ausbeute > 70 %')!
  assert.deepEqual([A, B, C].filter((e) => passtSuche(gut, e)).map((e) => e.nr), ['AB201'])
  assert.deepEqual([A, B, C].filter((e) => passtSuche(leseStammSuche('< 60')!, e)).map((e) => e.nr), ['AB202'])
  assert.deepEqual([A, B, C].filter((e) => passtSuche(leseStammSuche('hatu > 70')!, e)).map((e) => e.nr), ['AB201'])
  assert.deepEqual([A, B, C].filter((e) => passtSuche(leseStammSuche('dmf')!, e)).map((e) => e.nr), ['AB201'])
})
