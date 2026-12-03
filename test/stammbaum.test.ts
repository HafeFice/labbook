import { test } from 'node:test'
import assert from 'node:assert/strict'
import { baueStammbaum, folgePfeilen, schwereAtome, teileKet, teileReaktion, KNOTEN_B, KNOTEN_H, type Reaktion } from '../src/shared/stammbaum.ts'

// erfundene Synthese: A → B (ST201), B + C → D (ST202), D → E (ST204); dazu ST203 ohne Struktur, das laut
// Stoffname das Produkt von ST202 einsetzt
const t = (k: string) => ({ schluessel: k, smiles: k.toLowerCase() })
const reaktionen = [
  { nr: 'ST201', edukte: [t('A')], produkte: [t('B')] },
  { nr: 'ST202', edukte: [t('B'), t('C')], produkte: [t('D')] },
  { nr: 'ST204', edukte: [t('D')], produkte: [t('E')] },
  { nr: 'ST210', edukte: [t('X')], produkte: [t('Y')] }
]

test('Stammbaum: Produkt eines Eintrags wird Edukt des nächsten, Ebenen von links nach rechts', () => {
  const s = baueStammbaum(reaktionen, [{ nr: 'ST203', ziel: 'ST202-A', art: 'name' }])
  const k = new Map(s.knoten.map((x) => [x.id, x]))
  assert.deepEqual(k.get('B')!.erzeugtIn, ['ST201'])
  assert.deepEqual(k.get('B')!.verwendetIn, ['ST202'])
  assert.ok(k.get('A')!.x < k.get('B')!.x && k.get('B')!.x < k.get('D')!.x && k.get('D')!.x < k.get('E')!.x)
  // C ist ein Ausgangsstoff und steht direkt vor D, nicht ganz links
  assert.equal(k.get('C')!.x, k.get('D')!.x - (k.get('D')!.x - k.get('B')!.x))
  // ST203 als Platzhalter hinter D
  assert.ok(k.has('nr:ST203') && k.get('nr:ST203')!.x > k.get('D')!.x)
  assert.equal(s.kanten.find((x) => x.nach === 'nr:ST203')!.art, 'verweis')
  // zwei getrennte Gruppen, die große zuerst und ohne Überlappung untereinander
  assert.equal(s.gruppen, 2)
  assert.ok(k.get('X')!.y > Math.max(k.get('A')!.y, k.get('E')!.y))
  for (const a of s.knoten)
    for (const b of s.knoten)
      if (a !== b && a.x === b.x) assert.ok(Math.abs(a.y - b.y) >= 100, `${a.id} ${b.id}`)
  assert.ok(s.breite >= 4 * KNOTEN_B)
})

test('Zweistufiges Schema: Ausgangsstoff zeigt auf die Zwischenstufe, nicht direkt aufs Endprodukt', () => {
  const s = baueStammbaum([{ nr: 'ST220', edukte: [t('A'), t('R'), t('B')], produkte: [t('B'), t('C')] }])
  const k = s.kanten.map((x) => `${x.von}>${x.nach}`).sort()
  assert.deepEqual(k, ['A>B', 'B>C', 'R>B'])
  // zwei Zwischenstufen: Reihenfolge unbekannt, alle Pfeile bleiben
  const z = baueStammbaum([{ nr: 'ST221', edukte: [t('A'), t('B'), t('C')], produkte: [t('B'), t('C'), t('D')] }])
  assert.ok(z.kanten.some((x) => x.von === 'A' && x.nach === 'D'))
})

test('Schritte: Pfeile nur innerhalb eines Schemas bzw. einer Stufe, nicht quer durch den Eintrag', () => {
  // ST230: Ansatz A setzt A1 zu P1 um, Ansatz B A2 zu P2 (je ein Schema); ST231: dreistufig X → Y → Z → W
  const s = baueStammbaum([
    { nr: 'ST230', edukte: [t('A1'), t('A2')], produkte: [t('P1'), t('P2')], schritte: [{ edukte: ['A1'], produkte: ['P1'] }, { edukte: ['A2'], produkte: ['P2'] }] },
    { nr: 'ST231', edukte: [t('X'), t('Y'), t('Z')], produkte: [t('Y'), t('Z'), t('W')], schritte: [{ edukte: ['X'], produkte: ['Y'] }, { edukte: ['Y'], produkte: ['Z'] }, { edukte: ['Z'], produkte: ['W'] }] }
  ])
  assert.deepEqual(s.kanten.map((x) => `${x.von}>${x.nach}`).sort(), ['A1>P1', 'A2>P2', 'X>Y', 'Y>Z', 'Z>W'])
})

const leer = (): { edukte: string[]; produkte: string[] } => ({ edukte: [], produkte: [] })

test('Pfeil aus nur einem Ansatz: Schild mit Ansatz (ST260-C), aus mehreren oder bei nur einem Ansatz ohne', () => {
  // ST260: Ansätze A und B oxidieren S zu P, Ansatz C ist eine Testreaktion P → Q; ST261 hat nur Ansatz A
  const s = baueStammbaum([
    {
      nr: 'ST260',
      edukte: [t('S'), t('P')],
      produkte: [t('P'), t('Q')],
      schritte: [
        { edukte: ['S'], produkte: ['P'], ansatz: 'A' },
        { edukte: ['S'], produkte: ['P'], ansatz: 'B' },
        { edukte: ['P'], produkte: ['Q'], ansatz: 'C' }
      ],
      je: { A: { edukte: ['S'], produkte: ['P'] }, B: { edukte: ['S'], produkte: ['P'] }, C: { edukte: ['P'], produkte: ['Q'] } }
    },
    { nr: 'ST261', edukte: [t('Q')], produkte: [t('W')], schritte: [{ edukte: ['Q'], produkte: ['W'], ansatz: 'A' }], je: { A: { edukte: ['Q'], produkte: ['W'] } } }
  ])
  const k = new Map(s.kanten.map((x) => [`${x.von}>${x.nach}`, x]))
  assert.equal(k.get('S>P')!.ansatz, undefined)
  assert.deepEqual(k.get('P>Q')!.ansatz, { ST260: 'C' })
  assert.equal(k.get('Q>W')!.ansatz, undefined)
})

test('Verweis auf einen Ansatz: STxxx-B zeigt auf das Produkt von Ansatz B, ohne Struktur auf einen eigenen Platzhalter', () => {
  const reaktionen = [
    // ST240: nur Ansatz A hat ein Schema (Produkt P); ST241 setzt in A das Produkt von ST240-A ein, in B das von ST240-B
    { nr: 'ST240', edukte: [t('S')], produkte: [t('P')], je: { A: { edukte: ['S'], produkte: ['P'] }, B: leer() } },
    { nr: 'ST241', edukte: [t('P')], produkte: [t('Q')], schritte: [{ edukte: ['P'], produkte: ['Q'] }], je: { A: { edukte: ['P'], produkte: ['Q'] }, B: leer() } }
  ]
  const s = baueStammbaum(reaktionen, [
    { nr: 'ST241', ziel: 'ST240-A', art: 'quelle', ansatz: 'A' },
    { nr: 'ST241', ziel: 'ST240-B', art: 'quelle', ansatz: 'B' },
    { nr: 'ST242', ziel: 'ST240-M', art: 'quelle', ansatz: 'A' } // kein Ansatz M: das ganze Produkt von ST240
  ])
  const k = s.kanten.map((x) => `${x.von}>${x.nach}`).sort()
  // P → Q steht schon im Schema (kein zusätzlicher Verweispfeil); ST240-B ohne Struktur → Platzhalter von ST241-B
  assert.deepEqual(k, ['P>Q', 'P>nr:ST242', 'S>P', 'nr:ST240-B>nr:ST241-B'])
  const platz = s.knoten.find((x) => x.id === 'nr:ST240-B')!
  assert.deepEqual(platz.erzeugtIn, ['ST240'])
  assert.deepEqual(s.knoten.find((x) => x.id === 'nr:ST241-B')!.erzeugtIn, ['ST241'])
})

test('Produkt ohne lesbare Struktur: über die Molmasse der Zeile mit quelle unter den Edukten des Folgeeintrags gefunden', () => {
  // ST250 zeichnet das Produkt allgemein (mit R), ST251 setzt es laut quelle ein; in seinem Schema steht es als K
  const f = (k: string, formel: string) => ({ schluessel: k, smiles: k.toLowerCase(), formel })
  const quelle = { nr: 'ST250', edukte: [f('D', 'C6H5Cl2N3O2')], produkte: [], je: { A: { edukte: ['D'], produkte: [] } } }
  const folge = { nr: 'ST251', edukte: [f('K', 'C9H13ClN4O2'), f('Z', 'C5H10O')], produkte: [f('L', 'C10H15ClN4O2')], schritte: [{ edukte: ['K', 'Z'], produkte: ['L'] }] }
  const verweis = { nr: 'ST251', ziel: 'ST250-A', art: 'quelle' as const, ansatz: 'A', mw: 244.68 }
  const s = baueStammbaum([quelle, folge], [verweis])
  assert.deepEqual(s.kanten.map((x) => `${x.von}>${x.nach}:${x.art}`).sort(), ['D>K:verweis', 'K>L:struktur', 'Z>L:struktur'])
  assert.deepEqual(s.knoten.find((x) => x.id === 'K')!.erzeugtIn, ['ST250'])
  assert.ok(!s.knoten.some((x) => x.id.startsWith('nr:')))
  // ein weiterer Verweis darauf (ST252, ohne lesbares Schema) landet beim gefundenen K, nicht bei einem Platzhalter
  const w = baueStammbaum([quelle, folge], [{ ...verweis, nr: 'ST252', mw: undefined }, verweis])
  assert.ok(w.kanten.some((x) => x.von === 'K' && x.nach === 'nr:ST252'))
  assert.ok(!w.knoten.some((x) => x.id === 'nr:ST250-A'))
  // zwei Edukte mit derselben Molmasse: nicht raten, Platzhalter
  const z = baueStammbaum([quelle, { ...folge, edukte: [f('K', 'C9H13ClN4O2'), f('K2', 'C9H13ClN4O2')], schritte: [{ edukte: ['K', 'K2'], produkte: ['L'] }] }], [verweis])
  assert.ok(z.knoten.some((x) => x.id === 'nr:ST250-A'))
})

test('Anordnung: lange Pfeile laufen über Wegpunkte zwischen den Kästen, nicht durch sie; wenig Kreuzungen', () => {
  // A → B → C → D (ST301 bis ST303) und A → D direkt (ST304): der lange Pfeil bekommt in den Ebenen von B und C je
  // einen Wegpunkt; dazu zwei Edukte X, Y, die über Kreuz in zwei Produkte gehen
  const s = baueStammbaum([
    { nr: 'ST301', edukte: [t('A')], produkte: [t('B')] },
    { nr: 'ST302', edukte: [t('B')], produkte: [t('C')] },
    { nr: 'ST303', edukte: [t('C')], produkte: [t('D')] },
    { nr: 'ST304', edukte: [t('A')], produkte: [t('D')] },
    { nr: 'ST305', edukte: [t('X'), t('Y')], produkte: [t('P')] },
    { nr: 'ST306', edukte: [t('Y'), t('X')], produkte: [t('Q')] }
  ])
  const k = new Map(s.knoten.map((x) => [x.id, x]))
  const lang = s.kanten.find((x) => x.von === 'A' && x.nach === 'D')!
  assert.equal(lang.punkte?.length, 2)
  assert.deepEqual(lang.punkte!.map((p) => p.x), [k.get('B')!.x, k.get('C')!.x])
  // der Wegpunkt liegt neben B bzw. C, nicht in ihrem Kasten
  for (const [p, n] of lang.punkte!.map((p, i) => [p, k.get(i ? 'C' : 'B')!] as const)) assert.ok(p.y < n.y - 4 || p.y > n.y + KNOTEN_H + 4, `${p.y} ${n.y}`)
  assert.equal(s.kanten.find((x) => x.von === 'A' && x.nach === 'B')!.punkte, undefined)
  // Kästen überlappen nicht
  for (const a of s.knoten) for (const b of s.knoten) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= KNOTEN_B || Math.abs(a.y - b.y) >= KNOTEN_H, `${a.id} ${b.id}`)
})

test('Reaktions-SMILES zerlegen, kleine Teile erkennen', () => {
  assert.deepEqual(teileReaktion('CCO.OC(=O)c1ccccc1>Cl>CCOC(=O)c1ccccc1'), { edukte: ['CCO', 'OC(=O)c1ccccc1'], produkte: ['CCOC(=O)c1ccccc1'] })
  assert.equal(teileReaktion('CCO'), null)
  assert.equal(schwereAtome('O=C([O-])C(F)(F)F'), 7)
  assert.equal(schwereAtome('[Na+]'), 1)
  assert.equal(schwereAtome('Clc1ccccc1'), 7)
})

test('Schema als KET zerlegen: Text und R-Reste weg, Mittel über dem Pfeil zählen nicht', () => {
  // erfundenes zweistufiges Schema: Benzol → Toluol → Benzoesäure, über den Pfeilen Text und ein Reagenz
  const mol = (labels: string[], x: number, y = 0) => ({ type: 'molecule', atoms: labels.map((label, i) => ({ label, location: [x + i * 0.1, y, 0] })), bonds: [] })
  const ket = {
    root: {
      nodes: [
        { $ref: 'mol0' }, { $ref: 'mol1' }, { $ref: 'mol2' }, { $ref: 'mol3' }, { $ref: 'mol4' }, { $ref: 'mol5' },
        { type: 'arrow', data: { mode: 'open-angle', pos: [{ x: 3, y: 0 }, { x: 5, y: 0 }] } },
        { type: 'arrow', data: { mode: 'open-angle', pos: [{ x: 9, y: 0 }, { x: 11, y: 0 }] } }
      ]
    },
    mol0: mol(['C', 'C', 'C', 'C', 'C', 'C'], 1),
    mol1: mol(['C', 'C', 'C', 'C', 'C', 'C', 'C'], 7),
    mol2: mol(['C', 'C', 'C', 'C', 'C', 'C', 'C', 'O', 'O'], 13),
    mol3: mol(['Toluol\r80°C'], 4, -1),
    mol4: mol(['C', 'N', 'C', 'C', 'C', 'C'], 10, 1),
    mol5: mol(['C', 'R', 'C'], 0)
  }
  const t = teileKet(JSON.stringify(ket))!
  const n = (s: string) => JSON.parse(s).mol0.atoms.length
  assert.deepEqual(t.edukte.map(n), [6, 7])
  assert.deepEqual(t.produkte.map(n), [7, 9])
  // zwei Pfeile in einer Reihe: Stufen in Reihenfolge, damit eine Kette daraus wird
  assert.deepEqual(t.stufen!.map((s) => s.map(n)), [[6], [7], [9]])
  // ein Pfeil oder Pfeile in zwei Reihen: keine Stufen
  const einPfeil = { ...ket, root: { nodes: ket.root.nodes.filter((x, i) => i !== 7) } }
  assert.equal(teileKet(JSON.stringify(einPfeil))!.stufen, undefined)
  const zweiReihen = { ...ket, root: { nodes: [...ket.root.nodes.slice(0, 7), { type: 'arrow', data: { pos: [{ x: 9, y: -6 }, { x: 11, y: -6 }] } }] } }
  assert.equal(teileKet(JSON.stringify(zweiReihen))!.stufen, undefined)
  // senkrechter Pfeil: nicht raten
  const schief = { ...ket, root: { nodes: [{ $ref: 'mol0' }, { type: 'arrow', data: { pos: [{ x: 3, y: 0 }, { x: 3, y: -3 }] } }] } }
  assert.equal(teileKet(JSON.stringify(schief)), null)
  assert.equal(teileKet('kein json'), null)
})

test('Gedächtnis-Netz: erreichbar von INDEX.md, Anordnung immer gleich und im Rahmen', async () => {
  const { erreichbar, ordneNetz } = await import('../src/shared/netz.ts')
  const kanten = [
    { von: 'INDEX.md', nach: 'A/AKTUELL.md' },
    { von: 'A/AKTUELL.md', nach: 'A/REGELN.md' },
    { von: 'B/alt.md', nach: 'A/REGELN.md' }
  ]
  const t = erreichbar(['INDEX.md', 'A/AKTUELL.md', 'A/REGELN.md', 'B/alt.md'], kanten, 'INDEX.md')
  assert.equal(t.get('A/REGELN.md'), 2)
  assert.equal(t.has('B/alt.md'), false)
  const eingabe = ['INDEX.md', 'A/AKTUELL.md', 'A/REGELN.md', 'B/alt.md'].map((id) => ({ id, gruppe: id.split('/')[0], gewicht: 1 }))
  const a = ordneNetz(eingabe, kanten, 'INDEX.md', 800, 600)
  const b = ordneNetz(eingabe, kanten, 'INDEX.md', 800, 600)
  assert.deepEqual(a, b)
  for (const k of a) assert.ok(k.x >= 30 && k.x <= 770 && k.y >= 30 && k.y <= 570)
  assert.equal(a.find((k) => k.id === 'B/alt.md')!.tiefe, null)
})

test('Peptid als Knoten mit Einbuchstabencode statt Struktur', () => {
  const s = baueStammbaum([{ nr: 'ST260', edukte: [], produkte: [{ schluessel: 'pep:H-AGK-NH2', smiles: '', formel: 'C11H22N4O3', text: 'H-AGK-NH2' }] }])
  const k = s.knoten.find((x) => x.id === 'pep:H-AGK-NH2')
  assert.ok(k)
  assert.equal(k.text, 'H-AGK-NH2')
  assert.deepEqual(k.erzeugtIn, ['ST260'])
})

test('Verweis auf eine eigene Ansatznummer (ST240_2) findet den Ansatz, auch mit angehängtem Produkt', () => {
  const reaktionen = [
    { nr: 'ST240', edukte: [t('S')], produkte: [t('P')], nummern: { ST240_1: 'A', ST240_2: 'B' }, je: { A: leer(), B: { edukte: ['S'], produkte: ['P'] } } },
    { nr: 'ST241', edukte: [t('P')], produkte: [t('Q')], schritte: [{ edukte: ['P'], produkte: ['Q'] }] }
  ]
  const s = baueStammbaum(reaktionen, [{ nr: 'ST241', ziel: 'ST240_2', art: 'quelle', ansatz: 'A' }])
  const k = s.kanten.map((x) => `${x.von}>${x.nach}`).sort()
  // Ansatz B von ST240 hat die Struktur: P → Q ist schon im Schema, kein Platzhalter für ST240_2 nötig
  assert.ok(k.includes('P>Q'))
  assert.ok(!k.some((x) => x.includes('nr:ST240_2')), 'kein Platzhalter-Knoten mit der eigenen Nummer')
  const s2 = baueStammbaum(reaktionen, [{ nr: 'ST241', ziel: 'ST240_1', art: 'quelle', ansatz: 'A' }])
  // Ansatz A ohne Struktur: eigener Platzhalter nach der Nummer des Eintrags und dem Buchstaben
  assert.ok(s2.kanten.some((x) => x.von === 'nr:ST240-A'))
})

// Screening in einem Ansatz mit vier Varianten, das Schema zeigt nur eine (Rückmeldung vom 23.11.2026); der Folgeeintrag
// hat je Variante einen eigenen Ansatz
const screening = (): Reaktion[] => [
  { nr: 'ST306', edukte: [t('A')], produkte: [t('B')] },
  {
    nr: 'ST307',
    edukte: [t('B')],
    produkte: [t('C1')],
    schritte: [{ edukte: ['B'], produkte: ['C1'], ansatz: 'A' }],
    je: { A: { edukte: ['B'], produkte: ['C1'] } },
    tabelle: [
      { ...t('C1'), ansatz: 'A', id: 'ST307-A1' },
      { ...t('C2'), ansatz: 'A', id: 'ST307-B1' },
      { ...t('C3'), ansatz: 'A', id: 'ST307-C1' }
    ]
  },
  {
    nr: 'ST308',
    edukte: [t('C1'), t('C2'), t('C3')],
    produkte: [t('D1'), t('D2'), t('D3')],
    schritte: [
      { edukte: ['C1'], produkte: ['D1'], ansatz: 'A' },
      { edukte: ['C2'], produkte: ['D2'], ansatz: 'B' },
      { edukte: ['C3'], produkte: ['D3'], ansatz: 'C' }
    ],
    je: { A: { edukte: ['C1'], produkte: ['D1'] }, B: { edukte: ['C2'], produkte: ['D2'] }, C: { edukte: ['C3'], produkte: ['D3'] } }
  }
]

test('Produkte aus der Tabelle: Varianten, die das Schema nicht zeigt, stehen neben dem gezeichneten Produkt', () => {
  const s = baueStammbaum(screening(), [
    { nr: 'ST308', ziel: 'ST307-A1', art: 'quelle', ansatz: 'A' },
    { nr: 'ST308', ziel: 'ST307-B1', art: 'quelle', ansatz: 'B' },
    { nr: 'ST308', ziel: 'ST307-C1', art: 'quelle', ansatz: 'C' }
  ])
  const k = new Map(s.knoten.map((x) => [x.id, x]))
  const pfeile = s.kanten.map((x) => `${x.von}>${x.nach}`).sort()
  assert.deepEqual(pfeile, ['A>B', 'B>C1', 'B>C2', 'B>C3', 'C1>D1', 'C2>D2', 'C3>D3'])
  assert.equal(s.gruppen, 1, 'alles hängt zusammen, keine eigenen Grüppchen je Ansatz')
  assert.deepEqual(k.get('C2')!.erzeugtIn, ['ST307'])
  assert.equal(k.get('C2')!.smiles, 'c2')
  // die drei Varianten untereinander in derselben Ebene, die Folgeprodukte dahinter
  assert.ok(k.get('C1')!.x === k.get('C2')!.x && k.get('C2')!.x === k.get('C3')!.x)
  assert.equal(new Set(['C1', 'C2', 'C3'].map((id) => k.get(id)!.y)).size, 3)
  assert.ok(k.get('C1')!.y < k.get('C2')!.y && k.get('C2')!.y < k.get('C3')!.y, 'Varianten in der Reihenfolge des Eintrags von oben nach unten')
  assert.ok(k.get('D2')!.x > k.get('C2')!.x)
  // ST307 hat nur einen Ansatz: Schild ohne Buchstaben; ST308 je Ansatz
  assert.equal(s.kanten.find((x) => x.nach === 'C2')!.ansatz, undefined)
  assert.deepEqual(s.kanten.find((x) => x.nach === 'D2')!.ansatz, { ST308: 'B' })
})

test('Verweis auf eine Produkt-ID der Tabelle: genau dieses Produkt, nicht alle des Eintrags', () => {
  const r: Reaktion[] = [...screening(), { nr: 'ST309', edukte: [t('Q')], produkte: [t('R')], schritte: [{ edukte: ['Q'], produkte: ['R'] }] }]
  const s = baueStammbaum(r, [{ nr: 'ST309', ziel: 'ST307-B1', art: 'quelle' }])
  const von = s.kanten.filter((x) => x.nach === 'R' && x.art === 'verweis').map((x) => x.von)
  assert.deepEqual(von, ['C2'])
})

test('Eintrag ohne Schema: Produkte aus der Tabelle nur über Verweise, dann mit Struktur statt Platzhalter', () => {
  const r = [
    { nr: 'ST310', edukte: [], produkte: [], tabelle: [{ ...t('X'), ansatz: 'A', id: 'ST310' }] },
    { nr: 'ST311', edukte: [t('Y')], produkte: [t('Z')], schritte: [{ edukte: ['Y'], produkte: ['Z'] }] },
    { nr: 'ST312', edukte: [], produkte: [], tabelle: [{ ...t('W'), ansatz: 'A' }] }
  ]
  const s = baueStammbaum(r, [{ nr: 'ST311', ziel: 'ST310', art: 'quelle' }])
  const k = new Map(s.knoten.map((x) => [x.id, x]))
  assert.ok(!k.has('nr:ST310'), 'kein Platzhalter, die Struktur steht in der Tabelle')
  assert.equal(k.get('X')!.smiles, 'x')
  assert.deepEqual(k.get('X')!.erzeugtIn, ['ST310'])
  assert.ok(s.kanten.some((x) => x.von === 'X' && x.nach === 'Z' && x.art === 'verweis'))
  assert.ok(!k.has('W'), 'ohne Schema und ohne Verweis kein einzelner Kasten')
  // zwei Ansätze ohne Schema: STxxx-B findet den Ansatz über die Tabelle
  const r2 = [{ nr: 'ST313', edukte: [], produkte: [], tabelle: [{ ...t('U'), ansatz: 'A' }, { ...t('V'), ansatz: 'B' }] }, r[1]]
  const s2 = baueStammbaum(r2, [{ nr: 'ST311', ziel: 'ST313-B', art: 'quelle' }])
  assert.deepEqual(s2.kanten.filter((x) => x.nach === 'Z' && x.art === 'verweis').map((x) => x.von), ['V'])
})

test('Verweis auf einen Eintrag mit mehreren Produkten: ein Stoff, gefunden über das Schema oder die Molmasse', () => {
  const r = [
    {
      nr: 'ST320',
      edukte: [t('S')],
      produkte: [{ ...t('P1'), formel: 'C2H6O' }, { ...t('P2'), formel: 'C3H8O' }],
      tabelle: [
        { ...t('P1'), formel: 'C2H6O', ansatz: 'A', id: 'ST320' },
        { ...t('P2'), formel: 'C3H8O', ansatz: 'A', id: 'ST320' }
      ]
    },
    { nr: 'ST321', edukte: [t('P1')], produkte: [t('Q')], schritte: [{ edukte: ['P1'], produkte: ['Q'] }] },
    { nr: 'ST322', edukte: [t('X')], produkte: [t('Y')], schritte: [{ edukte: ['X'], produkte: ['Y'] }] }
  ]
  const s = baueStammbaum(r, [
    { nr: 'ST321', ziel: 'ST320', art: 'quelle', mw: 46.07 },
    { nr: 'ST322', ziel: 'ST320', art: 'quelle', mw: 60.1 }
  ])
  const gestrichelt = s.kanten.filter((x) => x.art === 'verweis').map((x) => `${x.von}>${x.nach}`)
  // ST321 setzt P1 laut Schema ein: kein gestrichelter Pfeil von P2 dazu; ST322 bekommt nur P2 (Molmasse 60,1)
  assert.deepEqual(gestrichelt, ['P2>Y'])
  // zwei Zeilen mit Verweis auf denselben Eintrag, eine Verbindung gezeichnet, die andere nicht: die andere bekommt
  // ihren Pfeil (erst die Molmasse, dann das Schema)
  const s2 = baueStammbaum(r, [
    { nr: 'ST321', ziel: 'ST320', art: 'quelle', mw: 46.07 },
    { nr: 'ST321', ziel: 'ST320', art: 'quelle', mw: 60.1 }
  ])
  assert.deepEqual(s2.kanten.filter((x) => x.art === 'verweis').map((x) => `${x.von}>${x.nach}`), ['P2>Q'])
})

test('Zwischenstufe aus der Tabelle hängt am Edukt ihrer Stufe, nicht an allen Stoffen des Schemas', () => {
  // Schema als ein Schritt gelesen: S und M beide links, E rechts; die Tabelle sagt: Stufe 2 macht I aus M
  const r: Reaktion[] = [
    {
      nr: 'ST330',
      edukte: [t('S'), t('M')],
      produkte: [t('E')],
      schritte: [{ edukte: ['S', 'M'], produkte: ['E'] }],
      tabelle: [
        { ...t('S'), rolle: 'edukt', ansatz: 'A' },
        { ...t('E'), ansatz: 'A', stufe: 3 },
        { ...t('I'), ansatz: 'A', stufe: 2 },
        { ...t('M'), rolle: 'edukt', ansatz: 'A', stufe: 2 },
        { ...t('I'), rolle: 'edukt', ansatz: 'A', stufe: 3 }
      ]
    }
  ]
  const s = baueStammbaum(r)
  assert.deepEqual(s.kanten.filter((x) => x.nach === 'I').map((x) => x.von), ['M'])
  // Edukte aus der Tabelle werden keine eigenen Kästen und keine Produkte
  assert.deepEqual(s.knoten.find((x) => x.id === 'I')!.erzeugtIn, ['ST330'])
  assert.deepEqual(s.knoten.find((x) => x.id === 'S')!.erzeugtIn, [])
})

// Erfundene Schemata für folgePfeilen: jede Struktur ist ein Rechteck aus n Kohlenstoffatomen (Bindungslänge 0,5) mit
// der Mitte (x, y); der Name steht als Zahl der Atome im Ergebnis (jede Struktur hat eine andere)
function schema(mole: [n: number, x: number, y: number, hoch?: number][], pfeile: [number, number, number, number][], sonder: [string, number, number][] = []) {
  const ket: Record<string, unknown> = {}
  const nodes: unknown[] = []
  mole.forEach(([n, x, y, hoch = 3], i) => {
    const breit = Math.ceil(n / hoch)
    const atoms = Array.from({ length: n }, (_, j) => ({ label: 'C', location: [x + ((j % breit) - (breit - 1) / 2) * 0.5, y + (Math.floor(j / breit) - (hoch - 1) / 2) * 0.5, 0] }))
    const bonds = Array.from({ length: n - 1 }, (_, j) => ({ type: 1, atoms: [j, j + 1] })).filter((b) => (b.atoms[0] % breit) + 1 < breit)
    ket[`mol${i}`] = { type: 'molecule', atoms, bonds }
    nodes.push({ $ref: `mol${i}` })
  })
  sonder.forEach(([label, x, y], i) => {
    ket[`s${i}`] = { type: 'molecule', atoms: [{ label, location: [x, y, 0] }], bonds: [] }
    nodes.push({ $ref: `s${i}` })
  })
  for (const [x1, y1, x2, y2] of pfeile) nodes.push({ type: 'arrow', data: { mode: 'open-angle', pos: [{ x: x1, y: y1 }, { x: x2, y: y2 }] } })
  return JSON.stringify({ root: { nodes }, ...ket })
}
const gelesen = (ket: string) => {
  const zahl = (einzeln: string) => (JSON.parse(einzeln) as { mol0: { atoms: unknown[] } }).mol0.atoms.length
  const f = folgePfeilen(ket)!
  return f.schritte.map((s) => `${s.edukte.map(zahl).sort((a, b) => a - b).join('+')}>${s.produkte.map(zahl).sort((a, b) => a - b).join('+')}`).sort()
}

test('folgePfeilen: parallele Reihen werden je Reihe gelesen, nicht kreuzweise', () => {
  // Reihe B mit zwei Pfeilen (Säure → Säurechlorid → Amid), Reihe A darüber ohne Säure, Reihe C darunter; über dem
  // zweiten Pfeil ein Amin als Mittel
  const k = schema(
    [
      [13, 8, 3], [25, 17, 3],
      [14, 2, 0], [15, 8, 0], [26, 17, 0],
      [16, 2, -3], [17, 8, -3], [28, 17, -3],
      [12, 12, 1.5, 2]
    ],
    [[4, 0, 6, 0], [10, 0, 13.5, 0]]
  )
  assert.deepEqual(gelesen(k), ['13>25', '14>15', '15>26', '16>17', '17>28'])
})

test('folgePfeilen: eine Legende unter dem Schema zählt nicht, zwei Pfeile in einer Reihe bleiben eine Kette', () => {
  // Hauptreihe 13 → 19 → 20; darunter vier kleine Strukturen (Varianten A bis D) mit ihren Buchstaben davor
  const k = schema(
    [[13, 1.5, 0], [19, 6.8, 0], [20, 12, 0], [8, 2.2, -3.2, 2], [9, 5.5, -3.2, 2], [10, 8.4, -3.2, 2], [11, 11.6, -3.2, 2]],
    [[2.7, 0, 4.5, 0], [8.1, 0, 9.9, 0]],
    [['B', 1.3, -3], ['C', 4.3, -3]]
  )
  assert.deepEqual(gelesen(k), ['13>19', '19>20'])
})

test('folgePfeilen: Pfeile in mehreren Reihen und eine Verzweigung', () => {
  // unten: 16 → 30 → 24; von 30 geht ein zweiter Pfeil schräg darüber zu 31, von dort weiter zu 19
  const k = schema(
    [[16, 1.9, -4.7], [30, 9, -4.9, 6], [24, 15.5, -4.7, 4], [31, 16, -1.9, 8], [19, 22.8, -1.6]],
    [[4, -4.8, 6, -4.8], [10.7, -4.7, 13.1, -4.7], [10.6, -3.2, 13.2, -3.2], [17.9, -1.8, 20.7, -1.8]]
  )
  assert.deepEqual(gelesen(k), ['16>30', '30>24', '30>31', '31>19'])
  // zwei getrennte Reihen: jede für sich
  const zwei = schema([[29, 3, 0], [45, 14, 0, 4], [46, 5, -4, 4], [41, 20, -4, 4], [17, 8, 2, 2]], [[6.7, 0, 8.9, 0], [10.7, -4, 15.1, -4]])
  assert.deepEqual(gelesen(zwei), ['29>45', '46>41'])
})

test('folgePfeilen: senkrechte Pfeile bilden eine Kette nach unten', () => {
  const k = schema([[31, 3, 0], [55, 15, 0, 5], [49, 15, -4.5, 4], [45, 15, -9, 4], [19, 7.5, 1.5, 2]], [[6.1, 0, 9.1, 0], [14.6, -2, 14.6, -2.9], [14.6, -6.2, 14.6, -7.1]])
  assert.deepEqual(gelesen(k), ['31>55', '49>45', '55>49'])
})

test('folgePfeilen: zwei Pfeile direkt hintereinander sind ein Schritt; gestapelte Edukte neben der Achse zählen beide', () => {
  assert.deepEqual(gelesen(schema([[25, 2, 0, 4], [20, 10.5, 0, 4]], [[3.9, 0, 6.3, 0], [6.5, 0, 8.1, 0]])), ['25>20'])
  // der Pfeil zeigt zwischen zwei übereinander stehende Edukte
  assert.deepEqual(gelesen(schema([[18, 2, 1.2, 2], [19, 2, -1.2, 2], [40, 12, 0, 4]], [[5, 0, 8, 0]])), ['18+19>40'])
  // ohne Pfeil kein Ergebnis
  assert.equal(folgePfeilen(schema([[18, 2, 0]], [])), null)
})

test('Verweis auf einen Stoff, der nicht als Edukt gezeichnet ist: Pfeil nur zu den Produkten seiner Stufe', () => {
  // Kette S → M → E; X (aus ST340) steht in Stufe 1 in der Tabelle neben S, im Schema über dem Pfeil
  const r: Reaktion[] = [
    { nr: 'ST340', edukte: [t('W')], produkte: [t('X')] },
    {
      nr: 'ST341',
      edukte: [t('S')],
      produkte: [t('M'), t('E')],
      schritte: [
        { edukte: ['S'], produkte: ['M'], ansatz: 'A' },
        { edukte: ['M'], produkte: ['E'], ansatz: 'A' }
      ],
      je: { A: { edukte: ['S'], produkte: ['E'] } },
      tabelle: [
        { ...t('S'), rolle: 'edukt', ansatz: 'A' },
        { ...t('X'), rolle: 'edukt', ansatz: 'A' },
        { ...t('M'), rolle: 'edukt', ansatz: 'A', stufe: 2 }
      ]
    }
  ]
  const s = baueStammbaum(r, [{ nr: 'ST341', ziel: 'ST340', art: 'quelle', ansatz: 'A' }])
  assert.deepEqual(s.kanten.filter((x) => x.art === 'verweis').map((x) => `${x.von}>${x.nach}`), ['X>M'])
  // ohne Edukte derselben Stufe in der Tabelle bleibt es beim Endprodukt des Ansatzes
  const ohne: Reaktion[] = [r[0], { ...r[1], tabelle: [] }]
  assert.deepEqual(baueStammbaum(ohne, [{ nr: 'ST341', ziel: 'ST340', art: 'quelle', ansatz: 'A' }]).kanten.filter((x) => x.art === 'verweis').map((x) => `${x.von}>${x.nach}`), ['X>E'])
})
