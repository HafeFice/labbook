// Peptid und Struktur (Wunsch vom 26.10.2026: die Sequenz soll als Struktur in ChemDraw aufgehen und eine in
// ChemDraw geänderte Struktur wieder als Sequenz ankommen). Der Weg geht über SMILES, die ChemDraw lesen und schreiben
// kann: peptidSmiles baut das fertige Peptid (nach der Abspaltung, ohne Gegenionen) aus Vorlagen je Rest,
// peptidAusSmiles läuft eine Struktur das Rückgrat entlang und erkennt jeden Rest an seiner Vorlage, D oder L an der
// Stereochemie am α-C. Verzweigte, cyclische oder unbekannte Strukturen werden nicht erkannt (dann bleibt alles, wie es
// ist). Die Vorlagen sind die freien Aminosäuren in L-Form, das N vorn, die Säure als C(=O)O am Ende; ihre Stereo-
// deskriptoren sind mit RDKit (CIP) geprüft, ihre Summenformeln minus H2O gleichen den Resten in peptid.ts (Test).
import { ALTERNATIVEN, STANDARD, SONDER, alsD, einheiten, istD, leseSequenz, mitNeuerSequenz, type PeptidRoh } from './peptid.ts'
import { t } from './sprache.ts'

// Vorlage je Rest: Schlüssel ist der Einbuchstabencode (proteinogen, Schutzgruppe fällt ab) oder der Name des
// Bausteins, dessen Seitenkette die Abspaltung übersteht
export const VORLAGEN: Record<string, string> = {
  A: 'N[C@@H](C)C(=O)O',
  R: 'N[C@@H](CCCNC(=N)N)C(=O)O',
  N: 'N[C@@H](CC(N)=O)C(=O)O',
  D: 'N[C@@H](CC(=O)O)C(=O)O',
  C: 'N[C@@H](CS)C(=O)O',
  E: 'N[C@@H](CCC(=O)O)C(=O)O',
  Q: 'N[C@@H](CCC(N)=O)C(=O)O',
  G: 'NCC(=O)O',
  H: 'N[C@@H](Cc1c[nH]cn1)C(=O)O',
  I: 'N[C@@H]([C@@H](C)CC)C(=O)O',
  L: 'N[C@@H](CC(C)C)C(=O)O',
  K: 'N[C@@H](CCCCN)C(=O)O',
  M: 'N[C@@H](CCSC)C(=O)O',
  F: 'N[C@@H](Cc1ccccc1)C(=O)O',
  P: 'N1[C@@H](CCC1)C(=O)O',
  S: 'N[C@@H](CO)C(=O)O',
  T: 'N[C@@H]([C@@H](C)O)C(=O)O',
  W: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)O',
  Y: 'N[C@@H](Cc1ccc(O)cc1)C(=O)O',
  V: 'N[C@@H](C(C)C)C(=O)O',
  // Schutzgruppen, die die Abspaltung mit TFA überstehen
  'Fmoc-Lys(Ac)-OH': 'N[C@@H](CCCCNC(C)=O)C(=O)O',
  'Fmoc-Lys(Dde)-OH': 'N[C@@H](CCCCNC(C)=C1C(=O)CC(C)(C)CC1=O)C(=O)O',
  'Fmoc-Lys(ivDde)-OH': 'N[C@@H](CCCCNC(CC(C)C)=C1C(=O)CC(C)(C)CC1=O)C(=O)O',
  'Fmoc-Lys(Alloc)-OH': 'N[C@@H](CCCCNC(=O)OCC=C)C(=O)O',
  'Fmoc-Lys(N3)-OH': 'N[C@@H](CCCCN=[N+]=[N-])C(=O)O',
  'Fmoc-Cys(Acm)-OH': 'N[C@@H](CSCNC(C)=O)C(=O)O',
  'Fmoc-Cys(StBu)-OH': 'N[C@@H](CSSC(C)(C)C)C(=O)O',
  'Fmoc-Cys(tBu)-OH': 'N[C@@H](CSC(C)(C)C)C(=O)O',
  'Fmoc-Asp(OAll)-OH': 'N[C@@H](CC(=O)OCC=C)C(=O)O',
  'Fmoc-Glu(OAll)-OH': 'N[C@@H](CCC(=O)OCC=C)C(=O)O',
  'Fmoc-Met(O)-OH': 'N[C@@H](CCS(C)=O)C(=O)O',
  'Fmoc-Tyr(PO3H2)-OH': 'N[C@@H](Cc1ccc(OP(=O)(O)O)cc1)C(=O)O',
  // aus der Literatur (27.10.2026), Strukturen mit RDKit geprüft (CIP, Formel)
  'Fmoc-Tyr(Propargyl)-OH': 'N[C@@H](Cc1ccc(OCC#C)cc1)C(=O)O',
  'Fmoc-Trp(4-OMe)-OH': 'N[C@@H](Cc1c[nH]c2cccc(OC)c12)C(=O)O',
  'Fmoc-Lys(Biotin)-OH': 'N[C@@H](CCCCNC(=O)CCCC[C@@H]1SC[C@@H]2NC(=O)N[C@@H]21)C(=O)O',
  'Fmoc-Lys(Dns)-OH': 'N[C@@H](CCCCNS(=O)(=O)c1cccc2c1cccc2N(C)C)C(=O)O',
  // Sonderbausteine
  'Fmoc-β-Ala-OH': 'NCCC(=O)O',
  'Fmoc-Gaba-OH': 'NCCCC(=O)O',
  'Fmoc-Ahx-OH': 'NCCCCCC(=O)O',
  'Fmoc-Aib-OH': 'NC(C)(C)C(=O)O',
  'Fmoc-Sar-OH': 'N(C)CC(=O)O',
  'Fmoc-Abu-OH': 'N[C@@H](CC)C(=O)O',
  'Fmoc-Dab(Boc)-OH': 'N[C@@H](CCN)C(=O)O',
  'Fmoc-Dap(Boc)-OH': 'N[C@@H](CN)C(=O)O',
  'Fmoc-Orn(Boc)-OH': 'N[C@@H](CCCN)C(=O)O',
  'Fmoc-Cit-OH': 'N[C@@H](CCCNC(N)=O)C(=O)O',
  'Fmoc-Nle-OH': 'N[C@@H](CCCC)C(=O)O',
  'Fmoc-Nva-OH': 'N[C@@H](CCC)C(=O)O',
  'Fmoc-Hyp(tBu)-OH': 'N1C[C@H](O)C[C@H]1C(=O)O',
  'Fmoc-1Nal-OH': 'N[C@@H](Cc1cccc2ccccc12)C(=O)O',
  'Fmoc-2Nal-OH': 'N[C@@H](Cc1ccc2ccccc2c1)C(=O)O',
  'Fmoc-Phg-OH': 'N[C@@H](c1ccccc1)C(=O)O',
  'Fmoc-hPhe-OH': 'N[C@@H](CCc1ccccc1)C(=O)O',
  'Fmoc-Cha-OH': 'N[C@@H](CC1CCCCC1)C(=O)O',
  'Fmoc-Pen(Trt)-OH': 'N[C@@H](C(C)(C)S)C(=O)O',
  'Fmoc-AEEA-OH': 'NCCOCCOCC(=O)O',
  'Fmoc-N-Me-Ala-OH': 'N(C)[C@@H](C)C(=O)O',
  'Fmoc-N-Me-Phe-OH': 'N(C)[C@@H](Cc1ccccc1)C(=O)O',
  'Fmoc-N-Me-Val-OH': 'N(C)[C@@H](C(C)C)C(=O)O',
  'Fmoc-N-Me-Ile-OH': 'N(C)[C@@H]([C@@H](C)CC)C(=O)O',
  'Fmoc-N-Me-Leu-OH': 'N(C)[C@@H](CC(C)C)C(=O)O',
  'Fmoc-hCys(Trt)-OH': 'N[C@@H](CCS)C(=O)O',
  'Fmoc-hArg(Pbf)-OH': 'N[C@@H](CCCCNC(=N)N)C(=O)O',
  'Fmoc-norArg(Pbf)-OH': 'N[C@@H](CCNC(=N)N)C(=O)O',
  'Fmoc-Orn(Alloc)-OH': 'N[C@@H](CCCNC(=O)OCC=C)C(=O)O',
  'Fmoc-Orn(N3)-OH': 'N[C@@H](CCCN=[N+]=[N-])C(=O)O',
  'Fmoc-Ser(Prg)-OH': 'N[C@@H](COCC#C)C(=O)O',
  'Fmoc-Phe(4-NO2)-OH': 'N[C@@H](Cc1ccc(cc1)[N+](=O)[O-])C(=O)O',
  'Fmoc-Dip-OH': 'N[C@@H](C(c1ccccc1)c1ccccc1)C(=O)O',
  'Fmoc-Chg-OH': 'N[C@@H](C1CCCCC1)C(=O)O',
  'Fmoc-Tic-OH': 'N1Cc2ccccc2C[C@H]1C(=O)O',
  'Fmoc-Thz-OH': 'N1CSC[C@H]1C(=O)O',
  'Fmoc-4-Abz-OH': 'Nc1ccc(cc1)C(=O)O'
}
// andere Namen für denselben Rest nach der Abspaltung
const GLEICHER_REST: Record<string, string> = { 'Fmoc-Tyr(PO(OBzl)OH)-OH': 'Fmoc-Tyr(PO3H2)-OH' }
// Buchstabe in der Sequenz für einen erkannten Sonderbaustein (der nächste Verwandte; zählt sonst nirgends)
const STATT: Record<string, string> = {
  'Fmoc-β-Ala-OH': 'A', 'Fmoc-Gaba-OH': 'G', 'Fmoc-Ahx-OH': 'G', 'Fmoc-Aib-OH': 'A', 'Fmoc-Sar-OH': 'G', 'Fmoc-Abu-OH': 'A',
  'Fmoc-Dab(Boc)-OH': 'K', 'Fmoc-Dap(Boc)-OH': 'K', 'Fmoc-Orn(Boc)-OH': 'K', 'Fmoc-Cit-OH': 'R', 'Fmoc-Nle-OH': 'L', 'Fmoc-Nva-OH': 'V',
  'Fmoc-Hyp(tBu)-OH': 'P', 'Fmoc-1Nal-OH': 'F', 'Fmoc-2Nal-OH': 'F', 'Fmoc-Phg-OH': 'F', 'Fmoc-hPhe-OH': 'F', 'Fmoc-Cha-OH': 'F',
  'Fmoc-Pen(Trt)-OH': 'C', 'Fmoc-AEEA-OH': 'G', 'Fmoc-N-Me-Ala-OH': 'A', 'Fmoc-N-Me-Phe-OH': 'F', 'Fmoc-N-Me-Val-OH': 'V', 'Fmoc-N-Me-Ile-OH': 'I', 'Fmoc-N-Me-Leu-OH': 'L', 'Fmoc-hCys(Trt)-OH': 'C', 'Fmoc-hArg(Pbf)-OH': 'R', 'Fmoc-norArg(Pbf)-OH': 'R',
  'Fmoc-Orn(Alloc)-OH': 'K', 'Fmoc-Orn(N3)-OH': 'K', 'Fmoc-Ser(Prg)-OH': 'S', 'Fmoc-Phe(4-NO2)-OH': 'F', 'Fmoc-Dip-OH': 'F',
  'Fmoc-Chg-OH': 'G', 'Fmoc-Tic-OH': 'F', 'Fmoc-Thz-OH': 'C', 'Fmoc-4-Abz-OH': 'G'
}
const BUCHSTABE_VON: Record<string, string> = {
  'Fmoc-Lys(Ac)-OH': 'K', 'Fmoc-Lys(Dde)-OH': 'K', 'Fmoc-Lys(ivDde)-OH': 'K', 'Fmoc-Lys(Alloc)-OH': 'K', 'Fmoc-Lys(N3)-OH': 'K',
  'Fmoc-Cys(Acm)-OH': 'C', 'Fmoc-Cys(StBu)-OH': 'C', 'Fmoc-Cys(tBu)-OH': 'C', 'Fmoc-Asp(OAll)-OH': 'D', 'Fmoc-Glu(OAll)-OH': 'E',
  'Fmoc-Met(O)-OH': 'M', 'Fmoc-Tyr(PO3H2)-OH': 'Y', 'Fmoc-Tyr(Propargyl)-OH': 'Y', 'Fmoc-Trp(4-OMe)-OH': 'W',
  'Fmoc-Lys(Biotin)-OH': 'K', 'Fmoc-Lys(Dns)-OH': 'K'
}

/* ---------- SMILES lesen (genug für ChemDraw und die Vorlagen) ---------- */

type Atom = { el: string; arom: boolean; ladung: number; hFest: number | null; chiral: '@' | '@@' | null; reihe: (number | 'H')[] }
type Bindung = { a: number; b: number; ordnung: number } // 1, 2, 3; aromatisch 1.5
export type Graph = { atome: Atom[]; bindungen: Bindung[]; nachbarn: number[][] }

const ORGANISCH = /^(Cl|Br|B|C|N|O|P|S|F|I|b|c|n|o|p|s)/
export function leseSmiles(smiles: string): Graph {
  const atome: Atom[] = []
  const bindungen: Bindung[] = []
  const stapel: number[] = []
  const ringe = new Map<number, { atom: number; ordnung: number | null; platz: number }>()
  let vorher = -1
  let ordnung: number | null = null
  let i = 0
  const verbinde = (a: number, b: number, o: number | null) => {
    const arom = atome[a].arom && atome[b].arom
    bindungen.push({ a, b, ordnung: o ?? (arom ? 1.5 : 1) })
  }
  const neuesAtom = (atom: Atom) => {
    const n = atome.length
    atome.push(atom)
    if (vorher >= 0) {
      verbinde(vorher, n, ordnung)
      atome[vorher].reihe.push(n)
      atome[n].reihe.push(vorher)
    }
    // implizites H einer Klammer steht in der Reihenfolge direkt nach dem vorigen Atom (bzw. vorn)
    if (atom.hFest) for (let k = 0; k < atom.hFest; k++) atom.reihe.push('H')
    vorher = n
    ordnung = null
  }
  while (i < smiles.length) {
    const z = smiles[i]
    if (z === '(') {
      stapel.push(vorher)
      i++
    } else if (z === ')') {
      vorher = stapel.pop() ?? -1
      i++
    } else if (z === '.') {
      vorher = -1
      i++
    } else if ('-=#$:/\\'.includes(z)) {
      ordnung = z === '=' ? 2 : z === '#' ? 3 : z === '$' ? 4 : z === ':' ? 1.5 : 1
      if (z === '/' || z === '\\') ordnung = null
      i++
    } else if (/[0-9%]/.test(z)) {
      let nr: number
      if (z === '%') {
        nr = Number(smiles.slice(i + 1, i + 3))
        i += 3
      } else {
        nr = Number(z)
        i++
      }
      const offen = ringe.get(nr)
      if (offen) {
        ringe.delete(nr)
        verbinde(offen.atom, vorher, ordnung ?? offen.ordnung)
        atome[offen.atom].reihe[offen.platz] = vorher
        atome[vorher].reihe.push(offen.atom)
      } else {
        // Platz in der Reihenfolge des öffnenden Atoms freihalten, bis der Ring geschlossen ist
        atome[vorher].reihe.push(-1)
        ringe.set(nr, { atom: vorher, ordnung, platz: atome[vorher].reihe.length - 1 })
      }
      ordnung = null
    } else if (z === '[') {
      const ende = smiles.indexOf(']', i)
      if (ende < 0) throw new Error(t('SMILES: ] fehlt'))
      const innen = smiles.slice(i + 1, ende)
      const m = /^(\d*)([A-Z][a-z]?|[bcnops]|se|as|\*)(@@|@)?(H\d*)?([+-]+\d*)?(?::\d+)?$/.exec(innen)
      if (!m) throw new Error(t('SMILES: Atom [{atom}] nicht verstanden', { atom: innen }))
      const sym = m[2]
      const arom = sym === sym.toLowerCase() && sym !== '*'
      const h = m[4] ? (m[4].length > 1 ? Number(m[4].slice(1)) : 1) : 0
      let ladung = 0
      if (m[5]) {
        const zeichen = m[5][0] === '+' ? 1 : -1
        const zahl = /\d+/.exec(m[5])?.[0]
        ladung = zeichen * (zahl ? Number(zahl) : m[5].length)
      }
      const el = arom ? sym[0].toUpperCase() + sym.slice(1) : sym
      // ein [H] als eigenes Atom: zählt beim Nachbarn als H in der Reihenfolge
      if (el === 'H' && !m[4]) {
        if (vorher >= 0) atome[vorher].reihe.push('H')
        i = ende + 1
        ordnung = null
        continue
      }
      neuesAtom({ el, arom, ladung, hFest: h, chiral: (m[3] as '@' | '@@' | undefined) ?? null, reihe: [] })
      i = ende + 1
    } else {
      const m = ORGANISCH.exec(smiles.slice(i))
      if (!m) throw new Error(t('SMILES: Zeichen "{zeichen}" an Stelle {stelle} nicht verstanden', { zeichen: z, stelle: i + 1 }))
      const sym = m[1]
      const arom = sym === sym.toLowerCase()
      neuesAtom({ el: arom ? sym.toUpperCase() : sym, arom, ladung: 0, hFest: null, chiral: null, reihe: [] })
      i += sym.length
    }
  }
  if (ringe.size) throw new Error(t('SMILES: Ring nicht geschlossen'))
  const nachbarn: number[][] = atome.map(() => [])
  for (const b of bindungen) {
    nachbarn[b.a].push(b.b)
    nachbarn[b.b].push(b.a)
  }
  return { atome, bindungen, nachbarn }
}

// implizite H nach den üblichen Wertigkeiten (für die Summenformel)
const WERTIG: Record<string, number[]> = { B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6], F: [1], Cl: [1], Br: [1], I: [1] }
export function summenformel(g: Graph): Map<string, number> {
  const z = new Map<string, number>()
  const plus = (el: string, n: number) => z.set(el, (z.get(el) ?? 0) + n)
  g.atome.forEach((a, i) => {
    plus(a.el, 1)
    let h = a.hFest ?? 0
    if (a.hFest === null) {
      const summe = g.bindungen.filter((b) => b.a === i || b.b === i).reduce((s, b) => s + (b.ordnung === 1.5 ? 1 : b.ordnung), 0) + (a.arom ? 1 : 0)
      const w = (WERTIG[a.el] ?? [0]).find((v) => v >= summe) ?? summe
      h = w - summe
    }
    h += a.reihe.filter((x) => x === 'H').length - (a.hFest ?? 0)
    if (h > 0) plus('H', h)
  })
  return z
}

/* ---------- Peptid → SMILES ---------- */

// Schlüssel des Rests nach der Abspaltung: Buchstabe (Seitenkettenschutz fällt ab) oder Name des Bausteins
function restSchluessel(name: string, code: string, art: string): string | null {
  const basis = GLEICHER_REST[alsD(name, false)] ?? alsD(name, false)
  if (art === 'sonder') return VORLAGEN[name] ? name : null
  if (art === 'eigen') return null
  if (VORLAGEN[basis] && BUCHSTABE_VON[basis]) return basis
  return code
}

// Schlüssel und D-Form aller Reste des Peptids (N → C); null, wenn ein eigener Baustein ohne Vorlage dabei ist
export function resteSchluessel(p: PeptidRoh): { schluessel: string; d: boolean }[] | { fehlt: string } {
  const aus: { schluessel: string; d: boolean }[] = []
  for (const e of einheiten(p)) {
    if (e.art === 'psi') {
      for (const c of e.codes) aus.push({ schluessel: c, d: false })
      continue
    }
    // D-Ala aus der Liste der Sonderbausteine ist dasselbe wie Ala in der D-Form
    if (e.name === 'Fmoc-D-Ala-OH') {
      aus.push({ schluessel: 'A', d: true })
      continue
    }
    const s = restSchluessel(e.name, e.codes[0], e.art)
    if (!s) return { fehlt: e.name }
    aus.push({ schluessel: s, d: istD(e.name) })
  }
  return aus
}

const spiegeln = (s: string) => s.replace(/@@?/g, (x) => (x === '@@' ? '@' : '@@'))

// SMILES des fertigen Peptids (ohne Gegenionen) oder was fehlt
export function peptidSmiles(p: PeptidRoh): { smiles: string } | { fehler: string } {
  const r = resteSchluessel(p)
  if ('fehlt' in r) return { fehler: t('Für {baustein} kennt die App keine Struktur.', { baustein: r.fehlt }) }
  if (!r.length) return { fehler: t('Die Sequenz ist leer.') }
  const n = (p.n_terminus === 'Ac' ? 'CC(=O)' : '') + r.map((x) => {
    const v = VORLAGEN[x.schluessel]
    return (x.d ? spiegeln(v) : v).replace(/O$/, '')
  }).join('')
  const ende = typeof p.c_terminus === 'string' && ['amid', 'saeure', 'hydrazid'].includes(p.c_terminus) ? p.c_terminus : null
  const c = { amid: 'N', saeure: 'O', hydrazid: 'NN' }[ende ?? endeNachHarz(p)]
  return { smiles: n + c }
}
// C-Terminus nach dem Harz wie in peptid.ts (ohne Zirkelbezug auf die Liste der Harze)
function endeNachHarz(p: PeptidRoh): 'amid' | 'saeure' | 'hydrazid' {
  const h = String(p.harz ?? 'Rink Amide MBHA')
  return /amide|sieber/i.test(h) ? 'amid' : /hydrazin/i.test(h) ? 'hydrazid' : 'saeure'
}

/* ---------- SMILES → Peptid ---------- */

type Vorlage = { schluessel: string; g: Graph; n: number; c: number; ca: number | null; etikett: string[]; grad: number[] }
// Kennzeichen eines Atoms für den Vergleich: Element; bei C und bei O an einem C dazu, ob es eine Mehrfachbindung
// hat (unabhängig von aromatischer oder Kekulé-Schreibweise und von Ladungen); N ohne, wegen der Tautomere (Arg, His)
function etiketten(g: Graph): string[] {
  return g.atome.map((a, i) => {
    const mehrfach = a.arom || g.bindungen.some((b) => (b.a === i || b.b === i) && b.ordnung > 1)
    if (a.el === 'C') return mehrfach ? 'C=' : 'C'
    if (a.el === 'O') return g.nachbarn[i].some((x) => g.atome[x].el === 'C') && mehrfach ? 'O=' : 'O'
    return a.el
  })
}
let vorlagenCache: Vorlage[] | null = null
function vorlagen(): Vorlage[] {
  if (vorlagenCache) return vorlagenCache
  vorlagenCache = Object.entries(VORLAGEN)
    .map(([schluessel, s]) => {
      const voll = leseSmiles(s)
      // das letzte Atom ist das OH der Säure; ohne es bleibt der Rest mit N (Atom 0) und dem Carbonyl-C
      const oh = voll.atome.length - 1
      const c = voll.nachbarn[oh][0]
      const behalten = voll.atome.map((_, i) => i).filter((i) => i !== oh)
      const g = teilgraph(voll, behalten)
      const cNeu = behalten.indexOf(c)
      const ca = g.nachbarn[cNeu].find((x) => g.atome[x].el === 'C' && g.atome[x].chiral) ?? null
      return { schluessel, g, n: 0, c: cNeu, ca, etikett: etiketten(g), grad: g.nachbarn.map((x) => x.length) }
    })
    .sort((a, b) => b.g.atome.length - a.g.atome.length)
  return vorlagenCache
}
function teilgraph(g: Graph, behalten: number[]): Graph {
  const neu = new Map(behalten.map((alt, i) => [alt, i]))
  const atome = behalten.map((i) => ({ ...g.atome[i], reihe: g.atome[i].reihe.map((x) => (x === 'H' ? 'H' : (neu.get(x) ?? -1))) }))
  const bindungen = g.bindungen.filter((b) => neu.has(b.a) && neu.has(b.b)).map((b) => ({ a: neu.get(b.a)!, b: neu.get(b.b)!, ordnung: b.ordnung }))
  const nachbarn: number[][] = atome.map(() => [])
  for (const b of bindungen) {
    nachbarn[b.a].push(b.b)
    nachbarn[b.b].push(b.a)
  }
  return { atome, bindungen, nachbarn }
}

// Vorlage an einem N des Rückgrats anlegen: Abbildung Vorlage → Struktur oder null. Grade müssen genau stimmen, nur
// das N darf eine Bindung mehr haben (zum vorigen Rest oder Ac), das Carbonyl-C genau eine mehr (zum nächsten Rest
// oder zum Ende)
function lege(v: Vorlage, g: Graph, et: string[], n0: number, belegt: Set<number>): number[] | null {
  const m: number[] = new Array(v.g.atome.length).fill(-1)
  const benutzt = new Set<number>()
  const passt = (t: number, x: number) => {
    if (et[x] !== v.etikett[t] || belegt.has(x) || benutzt.has(x)) return false
    const d = g.nachbarn[x].length
    if (t === v.n) return d === v.grad[t] || d === v.grad[t] + 1
    if (t === v.c) return d === v.grad[t] + 1
    return d === v.grad[t]
  }
  // Reihenfolge: Breitensuche von N aus, jedes Atom mit einem schon gelegten Nachbarn
  const reihe: { t: number; von: number }[] = []
  const gesehen = new Set([v.n])
  for (let k = 0, q = [v.n]; k < q.length; k++)
    for (const y of v.g.nachbarn[q[k]])
      if (!gesehen.has(y)) {
        gesehen.add(y)
        q.push(y)
        reihe.push({ t: y, von: q[k] })
      }
  if (!passt(v.n, n0)) return null
  m[v.n] = n0
  benutzt.add(n0)
  const schritt = (k: number): boolean => {
    if (k === reihe.length) return true
    const { t, von } = reihe[k]
    for (const x of g.nachbarn[m[von]]) {
      if (!passt(t, x)) continue
      // alle schon gelegten Nachbarn in der Vorlage müssen auch in der Struktur Nachbarn sein
      if (v.g.nachbarn[t].some((u) => m[u] >= 0 && !g.nachbarn[x].includes(m[u]))) continue
      m[t] = x
      benutzt.add(x)
      if (schritt(k + 1)) return true
      m[t] = -1
      benutzt.delete(x)
    }
    return false
  }
  return schritt(0) ? m : null
}

// Lage der Nachbarn um ein Stereozentrum in der Reihenfolge ziel: gleich oder gespiegelt zur Angabe @/@@
function chiralitaet(reihe: (number | 'H')[], tag: '@' | '@@', ziel: (number | 'H')[]): '@' | '@@' | null {
  if (reihe.length !== 4 || ziel.length !== 4) return null
  const pos = ziel.map((x) => reihe.indexOf(x))
  if (pos.some((p) => p < 0)) return null
  let tausch = 0
  const p = [...pos]
  for (let i = 0; i < 4; i++)
    for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) tausch++
  return tausch % 2 === 0 ? tag : tag === '@' ? '@@' : '@'
}

export type ErkannterRest = { schluessel: string; d: boolean | null } // d null: ohne Stereoangabe
export type Erkannt = { reste: ErkannterRest[]; n_terminus: 'frei' | 'Ac'; c_terminus: 'amid' | 'saeure' | 'hydrazid' }

// Peptid aus einer Struktur (SMILES, z. B. aus ChemDraw): linear, nur bekannte Reste; Gegenionen und andere Teile
// neben der größten Struktur werden übergangen
export function peptidAusSmiles(smiles: string): Erkannt | { fehler: string } {
  let g: Graph
  try {
    g = leseSmiles(smiles)
  } catch (e) {
    return { fehler: e instanceof Error ? e.message : String(e) }
  }
  // größter zusammenhängender Teil
  const teil = new Array(g.atome.length).fill(-1)
  let anzahl = 0
  const groesse: number[] = []
  for (let s = 0; s < g.atome.length; s++) {
    if (teil[s] >= 0) continue
    let n = 0
    for (let k = 0, q = [s]; k < q.length; k++) {
      if (teil[q[k]] >= 0) continue
      teil[q[k]] = anzahl
      n++
      for (const y of g.nachbarn[q[k]]) if (teil[y] < 0) q.push(y)
    }
    groesse.push(n)
    anzahl++
  }
  const haupt = groesse.indexOf(Math.max(...groesse))
  const im = g.atome.map((_, i) => i).filter((i) => teil[i] === haupt)
  const et = etiketten(g)
  let beste: (Erkannt & { abgedeckt: number }) | null = null
  let weit = { rest: 0, n: -1 }
  for (const start of im.filter((i) => g.atome[i].el === 'N')) {
    const r = laufe(g, et, start)
    if ('weit' in r) {
      if (r.weit > weit.rest) weit = { rest: r.weit, n: start }
      continue
    }
    if (r.abgedeckt === im.length && (!beste || r.reste.length > beste.reste.length)) beste = r
  }
  if (!beste) return { fehler: weit.rest ? t('Die Struktur lässt sich nicht als lineares Peptid lesen (Rest {rest} unbekannt oder verzweigt).', { rest: weit.rest + 1 }) : t('Die Struktur lässt sich nicht als lineares Peptid lesen.') }
  return { reste: beste.reste, n_terminus: beste.n_terminus, c_terminus: beste.c_terminus }
}

function laufe(g: Graph, et: string[], start: number): (Erkannt & { abgedeckt: number }) | { weit: number } {
  const belegt = new Set<number>()
  const reste: ErkannterRest[] = []
  let n = start
  let nEnde: 'frei' | 'Ac' = 'frei'
  for (;;) {
    let gefunden: { v: Vorlage; m: number[] } | null = null
    for (const v of vorlagen()) {
      const m = lege(v, g, et, n, belegt)
      if (m) {
        gefunden = { v, m }
        break
      }
    }
    if (!gefunden) return { weit: reste.length }
    const { v, m } = gefunden
    // N-Terminus: das erste N hat höchstens eine Acetylgruppe als zusätzlichen Nachbarn
    if (!reste.length) {
      const fremd = g.nachbarn[n].filter((x) => !m.includes(x))
      if (fremd.length) {
        const ac = fremd[0]
        const nb = g.nachbarn[ac]
        const o = nb.find((x) => et[x] === 'O=' && g.nachbarn[x].length === 1)
        const me = nb.find((x) => g.atome[x].el === 'C' && g.nachbarn[x].length === 1)
        if (fremd.length > 1 || g.atome[ac].el !== 'C' || nb.length !== 3 || o === undefined || me === undefined) return { weit: 0 }
        for (const x of [ac, o, me]) belegt.add(x)
        nEnde = 'Ac'
      }
    }
    for (const x of m) belegt.add(x)
    // D oder L am α-C: Lage der Nachbarn wie in der Vorlage (gleich: L) oder gespiegelt
    let d: boolean | null = null
    if (v.ca !== null) {
      const x = m[v.ca]
      const tv = v.g.atome[v.ca]
      const tx = g.atome[x]
      if (tx.chiral && tv.chiral) {
        const zielV = tv.reihe.map((y) => (y === 'H' ? 'H' : m[y]))
        const lage = chiralitaet(tx.reihe, tx.chiral, zielV as (number | 'H')[])
        if (lage) d = lage !== tv.chiral
      }
    }
    reste.push({ schluessel: v.schluessel, d })
    // weiter am Carbonyl-C: nächstes N oder das Ende
    const c = m[v.c]
    const weiter = g.nachbarn[c].filter((x) => !belegt.has(x))
    if (weiter.length !== 1) return { weit: reste.length }
    const y = weiter[0]
    const grad = g.nachbarn[y].length
    if (g.atome[y].el === 'O' && grad === 1) {
      belegt.add(y)
      return { reste, n_terminus: nEnde, c_terminus: 'saeure', abgedeckt: belegt.size }
    }
    if (g.atome[y].el !== 'N') return { weit: reste.length }
    if (grad === 1) {
      belegt.add(y)
      return { reste, n_terminus: nEnde, c_terminus: 'amid', abgedeckt: belegt.size }
    }
    const z = g.nachbarn[y].find((x) => x !== c)
    if (grad === 2 && z !== undefined && g.atome[z].el === 'N' && g.nachbarn[z].length === 1) {
      belegt.add(y)
      belegt.add(z)
      return { reste, n_terminus: nEnde, c_terminus: 'hydrazid', abgedeckt: belegt.size }
    }
    n = y
  }
}

/* ---------- erkannte Struktur → Felder des Peptid-Ansatzes ---------- */

const gleicheReste = (a: { schluessel: string; d: boolean }[], b: { schluessel: string; d: boolean }[]) =>
  a.length === b.length && a.every((x, i) => x.schluessel === b[i].schluessel && x.d === b[i].d)

// Neue Werte der Felder aus einer erkannten Struktur (null: nichts zu ändern). Wo ein Rest gleich bleibt, bleibt auch
// der Baustein des Eintrags (z. B. Asp(OMpe), Dmb-Gly, ein Pseudoprolin: im fertigen Peptid sieht man sie nicht);
// sonst der Standardbaustein, bei D-Form Fmoc-D-…, bei Sonderbausteinen und bleibenden Schutzgruppen ihr Name.
export function felderAusStruktur(p: PeptidRoh, e: Erkannt): Record<string, unknown> | null {
  const jetzt = resteSchluessel(p)
  const bisher = 'fehlt' in jetzt ? null : jetzt
  // ohne Stereoangabe: wie bisher an dieser Stelle, sonst L
  const neu = e.reste.map((r, i) => ({ schluessel: r.schluessel, d: r.d ?? (bisher?.[i]?.schluessel === r.schluessel ? bisher[i].d : false) }))
  const nGleich = (p.n_terminus === 'Ac' ? 'Ac' : 'frei') === e.n_terminus
  const cJetzt = typeof p.c_terminus === 'string' && ['amid', 'saeure', 'hydrazid'].includes(p.c_terminus) ? p.c_terminus : endeNachHarz(p)
  if (bisher && gleicheReste(bisher, neu) && nGleich && cJetzt === e.c_terminus) return null
  // Einheiten des Eintrags je Rest (ein Pseudoprolin deckt zwei Reste)
  const einheitVonRest: { pos: number; erster: boolean; spanne: number }[] = []
  for (const u of einheiten(p)) u.codes.forEach((_, k) => einheitVonRest.push({ pos: u.pos, erster: k === 0, spanne: u.codes.length }))
  const alteBausteine = Array.isArray(p.bausteine) ? (p.bausteine as Record<string, unknown>[]) : []
  let sequenz = ''
  const bausteine: Record<string, unknown>[] = []
  for (let i = 0; i < neu.length; i++) {
    const r = neu[i]
    const pos = i + 1
    const alt = bisher && einheitVonRest[i]
    // gleicher Rest wie bisher an dieser Stelle (beim Pseudoprolin beide): Baustein des Eintrags bleibt
    const gleich = alt && alt.erster && bisher!.slice(i, i + alt.spanne).every((x, k) => neu[i + k] && x.schluessel === neu[i + k].schluessel && x.d === neu[i + k].d)
    if (gleich) {
      const seqAlt = leseSequenz(String(p.sequenz ?? '')).sequenz
      sequenz += seqAlt.slice(i, i + alt.spanne)
      const b = alteBausteine.find((x) => Number(x.pos) === alt.pos)
      if (b) bausteine.push({ ...b, pos, ...(b.bis !== undefined ? { bis: pos + alt.spanne - 1 } : {}) })
      i += alt.spanne - 1
      continue
    }
    if (r.schluessel.length === 1) {
      sequenz += r.schluessel
      if (r.d) bausteine.push({ pos, name: alsD(STANDARD[r.schluessel].name, true), mw: String(STANDARD[r.schluessel].mw), art: 'alt' })
      continue
    }
    const buchstabe = BUCHSTABE_VON[r.schluessel]
    if (buchstabe) {
      sequenz += buchstabe
      const name = alsD(r.schluessel, r.d)
      const mw = mwVon(r.schluessel)
      bausteine.push({ pos, name, mw: String(mw), art: 'alt' })
      continue
    }
    const s = SONDER.find((x) => x.name === r.schluessel)
    sequenz += STATT[r.schluessel] ?? 'G'
    if (s) bausteine.push({ pos, name: s.name, mw: String(s.mw), art: 'sonder' })
  }
  const rest = mitNeuerSequenz(p, sequenz) ?? {
    sequenz,
    doppelt: p.doppelt,
    bedingungen: p.bedingungen,
    checkliste: p.checkliste
  }
  return {
    ...rest,
    sequenz,
    bausteine: bausteine.length ? bausteine : undefined,
    n_terminus: e.n_terminus === 'Ac' ? 'Ac' : undefined,
    c_terminus: e.c_terminus
  }
}
// Molmasse eines Bausteins mit bleibender Schutzgruppe aus der Liste der App
function mwVon(name: string): number {
  for (const l of Object.values(ALTERNATIVEN)) {
    const b = l.find((x) => x.name === name)
    if (b) return b.mw
  }
  return 0
}
