import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALTERNATIVEN, SONDER, einbuchstaben, peptid, tfaGruppen } from '../src/shared/peptid.ts'
import { VORLAGEN, felderAusStruktur, leseSmiles, peptidAusSmiles, peptidSmiles, summenformel } from '../src/shared/peptidSmiles.ts'
import { elemente } from '../src/shared/summenformel.ts'

const gleicheFormel = (a: Map<string, number>, b: Map<string, number>) => [...new Set([...a.keys(), ...b.keys()])].every((k) => (a.get(k) ?? 0) === (b.get(k) ?? 0))

test('Vorlagen: jede Struktur hat die Formel des Rests, den die App für die Masse nimmt', () => {
  for (const [schluessel, smiles] of Object.entries(VORLAGEN)) {
    let p: Record<string, unknown>
    if (schluessel.length === 1) p = { sequenz: schluessel, c_terminus: 'saeure' }
    else {
      const code = Object.entries(ALTERNATIVEN).find(([, l]) => l.some((b) => b.name === schluessel))?.[0]
      const sonder = SONDER.find((b) => b.name === schluessel)
      assert.ok(code || sonder, schluessel)
      p = { sequenz: code ?? 'G', c_terminus: 'saeure', bausteine: [{ pos: 1, name: schluessel, mw: '1', art: sonder ? 'sonder' : 'alt' }] }
    }
    const pe = peptid(p)
    assert.ok(pe && 'formel' in pe, schluessel)
    assert.ok(gleicheFormel(summenformel(leseSmiles(smiles)), elemente(pe.formel)!), `${schluessel}: ${pe.formel}`)
  }
})

test('SMILES lesen: Ringe, Klammern, Ladungen, aromatisch und Kekulé geben dieselbe Formel', () => {
  const f = (s: string) => Object.fromEntries(summenformel(leseSmiles(s)))
  assert.deepEqual(f('c1ccccc1O'), f('C1=CC=CC=C1O'))
  assert.deepEqual(f('c1ccccc1O'), { C: 6, H: 6, O: 1 })
  assert.deepEqual(f('C[N+](=O)[O-]'), { C: 1, H: 3, N: 1, O: 2 })
  assert.deepEqual(f('Cc1c[nH]cn1'), { C: 4, H: 6, N: 2 })
  assert.deepEqual(f('CC.Cl'), { C: 2, H: 7, Cl: 1 })
  assert.throws(() => leseSmiles('C1CC'), /Ring/)
  assert.throws(() => leseSmiles('C[Xx'), /\]/)
})

// erfundene Peptide (keine echten Sequenzen)
const PROBEN: Record<string, unknown>[] = [
  { sequenz: 'KAGPAY', n_terminus: 'Ac', bausteine: [{ pos: 1, name: 'Fmoc-Lys(Ac)-OH', mw: '410.5', art: 'alt' }, { pos: 2, name: 'Fmoc-D-Ala-OH', mw: '311.3', art: 'alt' }, { pos: 5, name: 'Fmoc-Aib-OH', mw: '325.4', art: 'sonder' }] },
  { sequenz: 'CWHRTI', harz: 'Wang', bausteine: [{ pos: 1, name: 'Fmoc-Cys(Acm)-OH', mw: '414.5', art: 'alt' }, { pos: 5, name: 'Fmoc-D-Thr(tBu)-OH', mw: '397.5', art: 'alt' }] },
  { sequenz: 'GSAF', c_terminus: 'hydrazid', bausteine: [{ pos: 3, name: 'Fmoc-β-Ala-OH', mw: '311.3', art: 'sonder' }] },
  { sequenz: 'DGSL', bausteine: [{ pos: 1, name: 'Fmoc-Asp(OMpe)-OH', mw: '439.5', art: 'alt' }, { pos: 2, bis: 3, name: 'Fmoc-Gly-Ser(ψMe,Mepro)-OH', mw: '410.4', art: 'psi' }] },
  { sequenz: 'PMQENVTYK' },
  { sequenz: 'CRRG', bausteine: [{ pos: 1, name: 'Fmoc-hCys(Trt)-OH', mw: '599.7', art: 'sonder' }, { pos: 2, name: 'Fmoc-hArg(Pbf)-OH', mw: '662.8', art: 'sonder' }, { pos: 3, name: 'Fmoc-norArg(Pbf)-OH', mw: '634.8', art: 'sonder' }] },
  { sequenz: 'VILAF', bausteine: [{ pos: 1, name: 'Fmoc-N-Me-Val-OH', mw: '353.4', art: 'sonder' }, { pos: 2, name: 'Fmoc-N-Me-Ile-OH', mw: '367.4', art: 'sonder' }, { pos: 3, name: 'Fmoc-N-Me-Leu-OH', mw: '367.4', art: 'sonder' }, { pos: 5, name: 'Fmoc-N-Me-Phe-OH', mw: '401.5', art: 'sonder' }] }
]

test('Peptid → SMILES → Peptid: dieselben Reste, nichts zu ändern', () => {
  for (const p of PROBEN) {
    const s = peptidSmiles(p)
    assert.ok('smiles' in s, JSON.stringify(s))
    const e = peptidAusSmiles(s.smiles)
    assert.ok(!('fehler' in e), `${p.sequenz}: ${'fehler' in e ? e.fehler : ''}`)
    assert.equal(felderAusStruktur(p, e), null, String(p.sequenz))
  }
  assert.match(String((peptidSmiles({ sequenz: 'AG', bausteine: [{ pos: 1, name: 'Fmoc-Xyz-OH', mw: '1', art: 'eigen' }] }) as { fehler: string }).fehler), /Fmoc-Xyz-OH/)
})

test('Struktur in fremder Schreibweise (andere Atomreihenfolge, Kekulé): Reste, D-Form und Enden erkannt', () => {
  // mit RDKit aus denselben Vorlagen erzeugt: zufällige Reihenfolge, Kekulé-Form wie aus ChemDraw
  const eins = peptidAusSmiles('C(NC(=O)[C@H]1N(CCC1)C(=O)CNC([C@@H](C)NC([C@H](CCCCNC(C)=O)NC(=O)C)=O)=O)(C)(C(N[C@H](C(=O)N)CC1=CC=C(C=C1)O)=O)C')
  assert.deepEqual(eins, {
    reste: [
      { schluessel: 'Fmoc-Lys(Ac)-OH', d: false },
      { schluessel: 'A', d: true },
      { schluessel: 'G', d: null },
      { schluessel: 'P', d: false },
      { schluessel: 'Fmoc-Aib-OH', d: null },
      { schluessel: 'Y', d: false }
    ],
    n_terminus: 'Ac',
    c_terminus: 'amid'
  })
  const zwei = peptidAusSmiles('C([C@H](NC(=O)[C@@H](NC([C@H](CC1N=CNC=1)NC(=O)[C@@H](NC(=O)[C@@H](N)CSCNC(C)=O)CC1C2C(NC=1)=CC=CC=2)=O)CCCNC(N)=N)[C@H](C)O)(N[C@H](C(O)=O)[C@H](CC)C)=O')
  assert.ok(!('fehler' in zwei))
  assert.deepEqual(zwei.reste.map((r) => `${r.schluessel}${r.d ? ' D' : ''}`), ['Fmoc-Cys(Acm)-OH', 'W', 'H', 'R', 'T D', 'I'])
  assert.equal(zwei.c_terminus, 'saeure')
  const drei = peptidAusSmiles('NCC(N[C@H](C(NCCC(N[C@H](C(=O)NN)CC1=CC=CC=C1)=O)=O)CO)=O')
  assert.ok(!('fehler' in drei))
  assert.deepEqual([drei.reste.map((r) => r.schluessel), drei.n_terminus, drei.c_terminus], [['G', 'S', 'Fmoc-β-Ala-OH', 'F'], 'frei', 'hydrazid'])
})

test('Struktur geändert: neue Reste in die Sequenz, Bausteine und Doppelkupplung bleiben, wo der Rest gleich ist', () => {
  const p = { sequenz: 'DAG', doppelt: [3], bausteine: [{ pos: 1, name: 'Fmoc-Asp(OMpe)-OH', mw: '439.5', art: 'alt' }] }
  // in ChemDraw: Ala an Position 2 zu D-Ala, Ende als Säure; Gegenion daneben stört nicht
  const e = peptidAusSmiles('N[C@@H](CC(=O)O)C(=O)N[C@H](C)C(=O)NCC(=O)O.OC(=O)C(F)(F)F')
  assert.ok(!('fehler' in e))
  const f = felderAusStruktur(p, e)
  assert.ok(f)
  assert.equal(f.sequenz, 'DAG')
  assert.deepEqual(f.bausteine, [
    { pos: 1, name: 'Fmoc-Asp(OMpe)-OH', mw: '439.5', art: 'alt' },
    { pos: 2, name: 'Fmoc-D-Ala-OH', mw: '311.3', art: 'alt' }
  ])
  assert.deepEqual(f.doppelt, [3])
  assert.equal(f.c_terminus, 'saeure')
  // ein Rest mehr am Ende, mit Sonderbaustein: Buchstabe des nächsten Verwandten
  const g = felderAusStruktur(p, peptidAusSmiles('N[C@@H](CC(=O)O)C(=O)N[C@@H](C)C(=O)NCC(=O)NC(C)(C)C(=O)N') as never)
  assert.ok(g)
  assert.equal(g.sequenz, 'DAGA')
  assert.deepEqual((g.bausteine as { pos: number; name: string }[]).map((b) => [b.pos, b.name]), [
    [1, 'Fmoc-Asp(OMpe)-OH'],
    [4, 'Fmoc-Aib-OH']
  ])
})

test('Nicht lesbar: cyclisch, verzweigt, unbekannter Rest', () => {
  // Cyclo-Gly-Gly (Diketopiperazin)
  assert.ok('fehler' in peptidAusSmiles('O=C1CNC(=O)CN1'))
  // unbekannter Rest (Benzoyl am N wäre kein Ac)
  assert.ok('fehler' in peptidAusSmiles('O=C(c1ccccc1)NCC(=O)O'))
  assert.ok('fehler' in peptidAusSmiles('C[Si](C)(C)C'))
  assert.ok('fehler' in peptidAusSmiles('C1C('))
})

test('Bausteine aus Veröffentlichungen (Sci. Rep. 2023, Chembiochem 2022, Chem. Sci. 2026): Rest nach der Abspaltung, Struktur hin und zurück, Zählung als Sonderrest', () => {
  const alt = (pos: number, name: string, mw: string) => ({ pos, name, mw, art: 'alt' })
  const p = { sequenz: 'KYWKG', bausteine: [alt(1, 'Fmoc-Lys(Biotin)-OH', '594.7'), alt(2, 'Fmoc-Tyr(Propargyl)-OH', '441.5'), alt(3, 'Fmoc-Trp(4-OMe)-OH', '456.5'), alt(4, 'Fmoc-Lys(Dns)-OH', '601.7')] }
  assert.equal(einbuchstaben(p), 'H-[K(Biotin)][Y(Propargyl)][W(4-OMe)][K(Dns)]G-NH2')
  const pe = peptid(p)
  assert.ok(pe && 'formel' in pe)
  // Summe der Reste (Aminosäure minus H2O) plus H und NH2 an den Enden: C16H26N4O3S + C12H11NO2 + C12H12N2O2 + C18H23N3O3S + C2H3NO + H + NH2
  // C 16+12+12+18+2, H 26+11+12+23+3 und H am N-Terminus und NH2 am Ende (+3), N 4+1+2+3+1 und NH2 (+1), O 3+2+2+3+1, S 1+1
  assert.equal(pe.formel, 'C60H78N12O11S2')
  const s = peptidSmiles(p)
  assert.ok('smiles' in s)
  const e = peptidAusSmiles(s.smiles)
  assert.ok(!('fehler' in e), 'fehler' in e ? e.fehler : '')
  assert.deepEqual(e.reste.map((r) => r.schluessel), ['Fmoc-Lys(Biotin)-OH', 'Fmoc-Tyr(Propargyl)-OH', 'Fmoc-Trp(4-OMe)-OH', 'Fmoc-Lys(Dns)-OH', 'G'])
  assert.equal(felderAusStruktur(p, e), null)
})

test('Homo- und Norarginin zählen wie Arg als basisch (TFA-Gegenionen), Homocystein bleibt ein Rest mit Thiol', () => {
  const p = { sequenz: 'RRC', n_terminus: 'Ac', bausteine: [{ pos: 1, name: 'Fmoc-hArg(Pbf)-OH', mw: '662.8', art: 'sonder' }, { pos: 2, name: 'Fmoc-norArg(Pbf)-OH', mw: '634.8', art: 'sonder' }, { pos: 3, name: 'Fmoc-hCys(Trt)-OH', mw: '599.7', art: 'sonder' }] }
  assert.deepEqual(tfaGruppen(p), ['hArg 1', 'norArg 2'])
  assert.equal(einbuchstaben(p), 'Ac-[hArg][norArg][hCys]-NH2')
})
