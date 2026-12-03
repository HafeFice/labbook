import { test } from 'node:test'
import assert from 'node:assert/strict'
import { einbuchstaben, einheiten, epsilon280, gravy, harz_mg, kupplung, kupplungen, ladung, leseSequenz, peptid, pI, pseudoprolin, tfaGruppen, tfaVorschlag, TFA_MW } from '../src/shared/peptid.ts'

const nahe = (a: number | null | undefined, b: number, d = 0.01) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) <= d, `${a} statt ${b}`)

test('Sequenz: nur die 20 Einbuchstabencodes, Rest gemeldet', () => {
  assert.deepEqual(leseSequenz('ac de-1 xz'), { sequenz: 'ACDE', unbekannt: ['X', 'Z'] })
})

test('Einwaage wie im SPPS Planner (Gly, 100 µmol, Vorgaben)', () => {
  const k = kupplung({ sequenz: 'G' }, einheiten({ sequenz: 'G' })[0])
  // von Hand nach compute_row: n(AS) = 0,1 mmol · 4 = 0,4 mmol
  nahe(k.as_mg, 0.4 * 297.3)
  nahe(k.aktivator.mg, 0.1 * 4 * 380.23)
  assert.equal(k.aktivator.uL, null)
  nahe(k.additiv!.mg, 0.1 * 4 * 142.11)
  nahe(k.base!.uL, (0.1 * 8 * 129.24) / 0.742)
  nahe(k.gesamt_mL, 2)
  const fest = (0.4 * 297.3 + 0.1 * 4 * 380.23 + 0.1 * 4 * 142.11) / 1200
  nahe(k.loesungsmittel_mL, 2 - k.base!.uL / 1000 - fest, 1e-6)
  nahe(harz_mg({ massstab_umol: '100', beladung_mmol_g: '0.4' }), 250)
  // flüssiger Aktivator (DIC) als Volumen, ohne Feststoffabzug
  const dic = kupplung({ sequenz: 'G', aktivator: 'DIC', feststoffvolumen: false }, einheiten({ sequenz: 'G' })[0])
  nahe(dic.aktivator.uL, (0.1 * 4 * 126.2) / 0.806)
  nahe(dic.loesungsmittel_mL, 2 - (dic.base!.uL + dic.aktivator.uL!) / 1000, 1e-6)
})

test('Kupplungen von C nach N, Doppelkupplung und eigene Bedingungen je Position', () => {
  const p = { sequenz: 'AGK', doppelt: [2], bedingungen: [{ pos: 1, aequiv_as: '6' }] }
  const k = kupplungen(p)
  assert.deepEqual(k.map((x) => x.einheit.codes.join('')), ['K', 'G', 'A'])
  assert.equal(k[1].einheit.doppelt, true)
  nahe(k[2].as_mg, 0.1 * 6 * 311.3)
})

test('Pseudoprolin wie im SPPS Planner: Masse aus Nachbar, Ser-Rest und Acetonid', () => {
  const e = einheiten({ sequenz: 'AS' })
  assert.deepEqual(pseudoprolin(e[0], 'S'), { name: 'Fmoc-Ala-Ser(ψMe,Mepro)-OH', mw: Math.round((311.3 + 87.08 + 40.05) * 10) / 10 })
  const psi = einheiten({ sequenz: 'GAS', bausteine: [{ pos: 2, bis: 3, art: 'psi', name: 'Fmoc-Ala-Ser(ψMe,Mepro)-OH', mw: '438.4' }] })
  assert.deepEqual(psi.map((x) => x.codes.join('')), ['G', 'AS'])
})

test('Peptid: Formel, Masse und Enden', () => {
  // Glycylglycin C4H8N2O3, 132,12 g/mol, monoisotopisch 132,0535
  const gg = peptid({ sequenz: 'GG', harz: 'Wang' })
  assert.ok(gg && 'formel' in gg)
  assert.equal(gg.formel, 'C4H8N2O3')
  nahe(gg.mw, 132.12)
  nahe(gg.mono, 132.0535, 0.0005)
  const amid = peptid({ sequenz: 'GG' })
  assert.ok(amid && 'formel' in amid && amid.formel === 'C4H9N3O2')
  const ac = peptid({ sequenz: 'G', n_terminus: 'Ac', c_terminus: 'amid' })
  assert.ok(ac && 'formel' in ac && ac.formel === 'C4H8N2O2')
  // Schutzgruppe, die TFA übersteht, bleibt in der Formel; eine säurelabile nicht
  const acm = peptid({ sequenz: 'C', harz: 'Wang', bausteine: [{ pos: 1, art: 'alt', name: 'Fmoc-Cys(Acm)-OH', mw: '414.5' }] })
  assert.ok(acm && 'formel' in acm && acm.formel === 'C6H12N2O3S')
  const mmt = peptid({ sequenz: 'C', harz: 'Wang', bausteine: [{ pos: 1, art: 'alt', name: 'Fmoc-Cys(Mmt)-OH', mw: '616.8' }] })
  assert.ok(mmt && 'formel' in mmt && mmt.formel === 'C3H7NO2S')
  // eigener Baustein: Formel unbekannt
  const eigen = peptid({ sequenz: 'GA', bausteine: [{ pos: 2, art: 'eigen', name: 'Fmoc-Xaa-OH', mw: '500' }] })
  assert.deepEqual(eigen, { fehlt: ['[Xaa]'] })
})

test('Einbuchstabencode mit Enden und Sonderbausteinen', () => {
  assert.equal(einbuchstaben({ sequenz: 'ACDEF', n_terminus: 'Ac', bausteine: [{ pos: 3, art: 'sonder', name: 'Fmoc-Aib-OH', mw: '325.4' }] }), 'Ac-AC[Aib]EF-NH2')
  assert.equal(einbuchstaben({ sequenz: 'KG', harz: 'Wang', bausteine: [{ pos: 1, art: 'alt', name: 'Fmoc-Lys(Ac)-OH', mw: '410.5' }] }), 'H-[K(Ac)]G-OH')
})

test('TFA-Gegenionen: freier N-Terminus und basische Seitenketten', () => {
  assert.equal(tfaVorschlag({ sequenz: 'KRHG' }), 4)
  assert.deepEqual(tfaGruppen({ sequenz: 'KRHG' }), ['N-Terminus', 'Lys 1', 'Arg 2', 'His 3'])
  assert.equal(tfaVorschlag({ sequenz: 'KRHG', n_terminus: 'Ac' }), 3)
  assert.equal(tfaVorschlag({ sequenz: 'KG', bausteine: [{ pos: 1, art: 'alt', name: 'Fmoc-Lys(Ac)-OH', mw: '410.5' }] }), 1)
  nahe(TFA_MW, 114.02)
})

test('Ladung, pI, GRAVY und ε280', () => {
  // nur die Enden: pI genau zwischen 8,6 und 3,6
  nahe(pI({ sequenz: 'GG', harz: 'Wang' }), 6.1, 0.001)
  assert.ok(ladung({ sequenz: 'KKK' }, 7) > 3)
  assert.equal(pI({ sequenz: 'GG', n_terminus: 'Ac', c_terminus: 'amid' }), null)
  nahe(gravy({ sequenz: 'IV' }), (4.5 + 4.2) / 2)
  assert.equal(gravy({ sequenz: 'GA', bausteine: [{ pos: 2, art: 'sonder', name: 'Fmoc-Aib-OH', mw: '325.4' }] }), null)
  assert.deepEqual(epsilon280({ sequenz: 'WYCC' }), { cystin: 5500 + 1490 + 125, reduziert: 6990 })
})
