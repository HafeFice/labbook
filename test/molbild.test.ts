import { test } from 'node:test'
import assert from 'node:assert/strict'
import { liesMolfile, molfileAlsSvg } from '../src/shared/molbild.ts'

// erfundenes Beispiel: 4-Chlor-2-cyanobenzoesäure, Koordinaten wie von Indigo, Ring kekulisiert
const MOL = `
  -INDIGO-01010000002D

 12 12  0  0  0  0  0  0  0  0999 V2000
   -1.5000    0.8660    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
   -1.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
   -1.5000   -0.8660    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.5000   -0.8660    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.5000   -0.8660    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    2.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    3.0000    0.0000    0.0000 Cl  0  0  0  0  0  0  0  0  0  0  0  0
    1.5000    0.8660    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.5000    0.8660    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    0.0000    1.7321    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
   -0.5000    2.5981    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0  0  0  0
  2  3  2  0  0  0  0
  2  4  1  0  0  0  0
  4  5  2  0  0  0  0
  5  6  1  0  0  0  0
  6  7  2  0  0  0  0
  7  8  1  0  0  0  0
  7  9  1  0  0  0  0
  9 10  2  0  0  0  0
 10  4  1  0  0  0  0
 10 11  1  0  0  0  0
 11 12  3  0  0  0  0
M  CHG  1   3  -1
M  END
`

test('Strukturbild: Molfile lesen, Heteroatome mit H und Ladung, Doppel- und Dreifachbindungen', () => {
  const m = liesMolfile(MOL)!
  assert.equal(m.atome.length, 12)
  assert.equal(m.bindungen.length, 12)
  assert.equal(m.atome[2].ladung, -1)
  const svg = molfileAlsSvg(MOL)!
  assert.match(svg, /^<svg /)
  // OH an der Säure, O⁻, Cl, N ohne H
  assert.ok(svg.includes('>OH<') || svg.includes('H<tspan dy="0">O'), svg)
  assert.ok(svg.includes('Cl'))
  assert.ok(/>N</.test(svg))
  assert.ok(svg.includes('−'))
  // 12 Bindungen: 3 doppelte im Ring + 1 doppelte außen je 2 Striche, die dreifache 3, die übrigen 1
  assert.equal((svg.match(/<line /g) ?? []).length, 7 + 2 * 4 + 3 - 0)
})
