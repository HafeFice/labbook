import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formelTeile } from '../src/shared/formel.ts'

// tiefgestellte Stücke in eckigen Klammern, zum leichten Vergleichen
const zeige = (t: string) => formelTeile(t).map((x) => (x.tief ? `[${x.text}]` : x.text)).join('')

test('Zahlen in Formeln tiefgestellt wie in ChemDraw', () => {
  assert.equal(zeige('H2O'), 'H[2]O')
  assert.equal(zeige('C7H6O2'), 'C[7]H[6]O[2]')
  assert.equal(zeige('Ac2O'), 'Ac[2]O')
  assert.equal(zeige('C16H19Cl2NO2'), 'C[16]H[19]Cl[2]NO[2]')
  assert.equal(zeige('Et3N'), 'Et[3]N')
  assert.equal(zeige('Boc2O'), 'Boc[2]O')
  assert.equal(zeige('Pd(PPh3)4'), 'Pd(PPh[3])[4]')
  assert.equal(zeige('Pd2(dba)3'), 'Pd[2](dba)[3]')
  assert.equal(zeige('[Ir(cod)Cl]2'), '[Ir(cod)Cl][2]')
  assert.equal(zeige('SOCl2'), 'SOCl[2]')
  assert.equal(zeige('CuSO4·5H2O'), 'CuSO[4]·5H[2]O')
  assert.equal(zeige('THF/H2O 4:1'), 'THF/H[2]O 4:1')
  assert.equal(zeige('NaHCO3 (ges.)'), 'NaHCO[3] (ges.)')
  assert.equal(zeige('DMSO-d6'), 'DMSO-d[6]')
  assert.equal(zeige('CDCl3'), 'CDCl[3]')
})

test('Namen, Nummern und Angaben bleiben', () => {
  for (const t of ['2,6-Lutidin', '4-Fluorphenyl', 'ST201-A', 'TR212', 'ST203', '1M HCl', 'EDC HCl', 'ACN/EtOH', 'Ansatz2', 'Probe2', 'Kat2', 'Tween 20', 'Ethanol 96%', 'N,N-Dimethylformamid', 'DIPEA'])
    assert.equal(zeige(t), t, t)
})

test('Produktnamen: Fraktionen (F3) bleiben, Formeln im Namen und Chemikalien werden tiefgestellt', () => {
  const produkt = (t: string) => formelTeile(t, true).map((x) => (x.tief ? `[${x.text}]` : x.text)).join('')
  assert.equal(produkt('ST203 F3'), 'ST203 F3')
  assert.equal(produkt('ST203 F1, F2, F4, F5'), 'ST203 F1, F2, F4, F5')
  assert.equal(produkt('Ac2O'), 'Ac[2]O')
  // bei Chemikalien (ohne bezeichnung) bleibt alles wie bisher
  assert.equal(zeige('F2'), 'F[2]')
})
