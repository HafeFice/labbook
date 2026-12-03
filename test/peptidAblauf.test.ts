import { test } from 'node:test'
import assert from 'node:assert/strict'
import { abgehakt, alsD, bekannterBaustein, checkliste, einbuchstaben, istD, kupplung, einheiten, mitNeuerSequenz, ohnePosition, peptid, stammloesungen, stellen, vorlage } from '../src/shared/peptid.ts'

const nahe = (a: number | null | undefined, b: number, d = 0.01) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) <= d, `${a} statt ${b}`)

test('Einwaage: Nachkommastellen und Art der Vorlage aus dem Eintrag', () => {
  assert.equal(stellen({}), 0)
  assert.equal(stellen({ stellen: '1' }), 1)
  assert.equal(stellen({ stellen: '2' }), 2)
  assert.equal(stellen({ stellen: 'x' }), 0)
  assert.equal(vorlage({}), 'einzeln')
  assert.equal(vorlage({ vorlage: 'stamm' }), 'stamm')
})

test('Stammlösungen: Volumina je Kupplung, Ansetzen mit Überschuss, Doppelkupplung zählt doppelt', () => {
  // 100 µmol, 4 Äq. AS (0,5 M), HATU 4 Äq. (0,5 M), Oxyma 4 Äq. (0,5 M), DIPEA 8 Äq. pur, Endkonz. 0,2 M
  const p = { sequenz: 'GA', doppelt: [2] }
  const { stamm, je } = stammloesungen(p)
  const gly = je.find((x) => x.k.einheit.codes[0] === 'G')!
  nahe(gly.as_uL, 800) // 0,4 mmol / 0,5 M
  nahe(gly.aktivator_uL, 800)
  nahe(gly.additiv_uL, 800)
  nahe(gly.base_uL, ((0.8 * 129.24) / 0.742) * 1, 0.01) // pur: Masse durch Dichte
  // 0,2 M bei 0,4 mmol wären 2 mL; die Lösungen allein sind schon mehr, also nichts auffüllen und dünner
  assert.equal(gly.lm_uL, 0)
  nahe(gly.konz_M, 0.4 / ((800 * 3 + (0.8 * 129.24) / 0.742) / 1000), 1e-6)
  // ansetzen: Gly einmal, Ala doppelt (Position 2 ist die erste Kupplung), je 10 % mehr
  const s = (name: string) => stamm.find((x) => x.name === name)!
  assert.equal(s('Fmoc-Gly-OH').kupplungen, 1)
  assert.equal(s('Fmoc-Ala-OH').kupplungen, 2)
  nahe(s('Fmoc-Ala-OH').mmol, 0.4 * 2 * 1.1, 1e-9)
  nahe(s('Fmoc-Ala-OH').mg, 0.88 * 311.3, 1e-6)
  nahe(s('Fmoc-Ala-OH').mL, 0.88 / 0.5, 1e-9)
  nahe(s('HATU').mmol, 0.4 * 3 * 1.1, 1e-9)
  const dipea = s('DIPEA (DIEA)')
  assert.equal(dipea.konz, null)
  nahe(dipea.uL_pur, (0.8 * 3 * 1.1 * 129.24) / 0.742, 1e-6)
  assert.deepEqual([...new Set(stamm.map((x) => x.art))], ['as', 'aktivator', 'additiv', 'base'])
  // verdünntere Endkonzentration: dann wird bis zur Zielkonzentration aufgefüllt
  const q = stammloesungen({ sequenz: 'G', konz_M: '0.1', stamm_base_M: '2' }).je[0]
  nahe(q.base_uL, 400) // 0,8 mmol / 2 M
  nahe(q.lm_uL, 4000 - 800 * 3 - 400)
  nahe(q.konz_M, 0.1, 1e-9)
  // fester Aktivator mit "pur": nimmt die Vorgabe 0,5 M
  nahe(stammloesungen({ sequenz: 'G', stamm_aktivator_M: 'pur' }).je[0].aktivator_uL, 800)
})

test('Checkliste: je Zyklus Entschützung 2×, Kupplung (2× bei Doppelkupplung), Capping; Abschluss', () => {
  const z = checkliste({ sequenz: 'AG', doppelt: [1], n_terminus: 'Ac' })
  assert.equal(z.length, 3)
  // Syntheserichtung: zuerst Gly (Position 2)
  assert.equal(z[0].einheit!.pos, 2)
  assert.deepEqual(z[0].schritte.map((s) => s.key), ['2:e1', '2:e2', '2:k1', '2:c'])
  assert.deepEqual(z[1].schritte.map((s) => s.key), ['1:e1', '1:e2', '1:k1', '1:k2', '1:c'])
  assert.deepEqual(z[2].schritte.map((s) => s.key), ['n:e1', 'n:e2', 'n:ac', 'n:ab'])
  assert.deepEqual(checkliste({ sequenz: '' }), [])
  assert.deepEqual(abgehakt({ checkliste: { '2:e1': '2026-10-26 15:30' } }), { '2:e1': '2026-10-26 15:30' })
  assert.deepEqual(abgehakt({ checkliste: ['x'] }), {})
})

test('Neue Sequenz und Position entfernen: Haken der Checkliste wandern mit wie die Bausteine', () => {
  const p = { sequenz: 'AGK', doppelt: [3], bausteine: [{ pos: 3, name: 'Fmoc-Lys(Ac)-OH', mw: '410.5', art: 'alt' }], checkliste: { '3:e1': 'a', '2:k1': 'b', 'n:ab': 'c' } }
  const neu = mitNeuerSequenz(p, 'AGKW')!
  assert.equal(neu.sequenz, 'AGKW')
  assert.deepEqual(neu.checkliste, p.checkliste)
  const anders = mitNeuerSequenz(p, 'AVK')!
  assert.deepEqual(anders.checkliste, { '3:e1': 'a', 'n:ab': 'c' })
  assert.equal(mitNeuerSequenz(p, 'a g k'), null)
  const ohne = ohnePosition(p, 1)
  assert.equal(ohne.sequenz, 'GK')
  assert.deepEqual(ohne.doppelt, [2])
  assert.deepEqual((ohne.bausteine as { pos: number }[])[0].pos, 2)
  assert.deepEqual(ohne.checkliste, { '2:e1': 'a', '1:k1': 'b', 'n:ab': 'c' })
})

test('D-Form, Dmb-Gly und Phosphotyrosin: Rest, Einbuchstabencode und Masse', () => {
  assert.equal(alsD('Fmoc-Leu-OH', true), 'Fmoc-D-Leu-OH')
  assert.equal(alsD('Fmoc-D-Leu-OH', false), 'Fmoc-Leu-OH')
  assert.ok(istD('Fmoc-D-Lys(Boc)-OH') && !istD('Fmoc-Lys(Boc)-OH'))
  const p = { sequenz: 'LGK', bausteine: [{ pos: 1, name: 'Fmoc-D-Leu-OH', mw: '353.4', art: 'alt' }, { pos: 2, name: 'Fmoc-(Dmb)Gly-OH', mw: '447.5', art: 'alt' }] }
  // D-Leu klein, Dmb fällt ab: gleiche Formel wie LGK
  assert.equal(einbuchstaben(p), 'H-lGK-NH2')
  assert.deepEqual(peptid(p), peptid({ sequenz: 'LGK' }))
  nahe(kupplung(p, einheiten(p)[1]).as_mg, 0.4 * 447.5)
  // D-Lys(Ac): Rest wie Lys(Ac), mit D- in der Klammer
  assert.equal(einbuchstaben({ sequenz: 'K', bausteine: [{ pos: 1, name: 'Fmoc-D-Lys(Ac)-OH', mw: '410.5', art: 'alt' }] }), 'H-[D-K(Ac)]-NH2')
  // Phosphotyrosin: P in der Formel, monoisotopische Masse mit 31P
  const py = peptid({ sequenz: 'GY', bausteine: [{ pos: 2, name: 'Fmoc-Tyr(PO3H2)-OH', mw: '483.4', art: 'alt' }] })
  assert.ok(py && 'formel' in py)
  assert.equal(py.formel, 'C11H16N3O6P') // Gly-pTyr-NH2: C2H3NO + C9H10NO5P + H + NH2
  assert.ok(py.mono !== null)
  nahe(py.mono, 11 * 12 + 16 * 1.00782503207 + 3 * 14.0030740048 + 6 * 15.99491461956 + 30.97376163, 1e-6)
})

test('Bausteine nach Namen: Standard, andere Schutzgruppe, D-Form, Sonderbaustein, Unbekanntes', () => {
  assert.deepEqual(bekannterBaustein('Fmoc-Leu-OH', 'L'), { name: 'Fmoc-Leu-OH', mw: 353.4, art: 'std' })
  assert.deepEqual(bekannterBaustein('Fmoc-D-Leu-OH', 'L'), { name: 'Fmoc-D-Leu-OH', mw: 353.4, art: 'alt' })
  assert.deepEqual(bekannterBaustein('Fmoc-(Dmb)Gly-OH', 'G'), { name: 'Fmoc-(Dmb)Gly-OH', mw: 447.5, art: 'alt' })
  assert.deepEqual(bekannterBaustein('Fmoc-Aib-OH', 'A'), { name: 'Fmoc-Aib-OH', mw: 325.4, art: 'sonder' })
  assert.equal(bekannterBaustein('Fmoc-Xyz-OH', 'A'), null)
  // eine Schutzgruppe, die zu einer anderen Aminosäure gehört, passt nicht
  assert.equal(bekannterBaustein('Fmoc-Lys(Boc)-OH', 'A'), null)
})
