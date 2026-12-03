// Mengen einer Verbindung im Stammbaum (Wunsch vom 25.10.2026): wie viel davon hergestellt wurde (isolierte
// Menge der Produktzeilen), wie viel in Folgereaktionen eingesetzt wurde (eingetragen oder aus den Äquivalenten
// gerechnet, dieselbe Rechnung wie die Tabelle) und was theoretisch noch da sein müsste. Alles hier ist berechnet;
// gespeichert wird nichts.
// Eine Zeile gehört zur Verbindung über die Struktur (InChIKey-Gerüst ihres SMILES), über einen Verweis auf eine
// Produkt-ID (Feld quelle, z. B. AB010-A) oder über die Molmasse (nur wenn genau eine Zeile im Ansatz passt). Bei
// Produkten zählt auch: der Eintrag hat laut Schema nur dieses eine Produkt und der Ansatz nur eine Produktzeile.
// Was sich nicht zuordnen lässt oder ohne Menge ist, bleibt offen und wird genannt, nie geschätzt.
import { rechneAnsatz, leseZahl } from './stoechiometrie.ts'
import { molmasse } from './summenformel.ts'

type Roh = Record<string, unknown>
export type Zuordnung = 'struktur' | 'verweis' | 'molmasse' | 'einziges'
export type BilanzZeile = {
  nr: string
  ansatz: string // Name oder Kennung des Ansatzes
  name: string // wie in der Zeile; leer, wenn dort keiner steht
  mg: number | null
  mmol: number | null
  quelle: 'eingetragen' | 'berechnet' | null // Herkunft der Menge
  zuordnung: Zuordnung
  prozent?: number | null // nur bei hergestellt: Ausbeute wie in der Tabelle (eingetragen oder aus Masse und Theorie)
}
export type Bilanz = {
  hergestellt: BilanzZeile[]
  eingesetzt: BilanzZeile[]
  ohneZeile: string[] // Einträge, in denen keine Zeile zur Verbindung passt
  ohneMenge: string[] // zugeordnet, aber ohne Menge, z. B. "AB010 A"
  uebrig_mmol: number | null
  uebrig_mg: number | null
  nichtGelesen?: string[] // Einträge, die sich gerade nicht lesen ließen (setzt die Oberfläche, nicht mengenbilanz)
}
export type BilanzKnoten = { schluessel: string; formel?: string; erzeugtIn: string[]; verwendetIn: string[] }

// Abweichung der Molmasse, die noch als gleich gilt (Tabellen haben meist zwei Stellen, Rechner runden verschieden)
const MW_TOLERANZ = 0.15

const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))

export function mengenbilanz(
  k: BilanzKnoten,
  eintraege: Map<string, Roh>, // Nummer → Felder des Eintrags
  schluesselVon: (smiles: string) => string | undefined, // InChIKey-Gerüst (erster Block)
  einzigesProdukt: (nr: string) => boolean // laut Schema ist k das einzige Produkt dieses Eintrags
): Bilanz {
  const mwK = k.formel ? molmasse(k.formel.replace(/\s+/g, '')) : null
  const passtMw = (mw: number | null) => mwK !== null && mw !== null && Math.abs(mw - mwK) <= MW_TOLERANZ
  const gleicheStruktur = (r: Roh) => typeof r.smiles === 'string' && !!r.smiles && schluesselVon(r.smiles) === k.schluessel
  const ansatzName = (a: Roh, i: number) => text(a.name) || text(a.id) || String.fromCharCode(65 + i)
  const bilanz: Bilanz = { hergestellt: [], eingesetzt: [], ohneZeile: [], ohneMenge: [], uebrig_mmol: null, uebrig_mg: null }
  const produktIds = new Set<string>()
  // IDs und Nummern, die im selben Ansatz auch andere Produkte tragen (weitere Produkte haben seit 07.11.2026 dieselbe
  // Nummer): ein Verweis darauf zählt nur, wenn auch die Molmasse passt und kein anderes Produkt mit dieser ID dieselbe
  // Molmasse hat (Isomere; sonst würde derselbe Verbrauch bei beiden gezählt, gefunden am 08.11.2026)
  const auchAndere = new Set<string>()
  const andereMw = new Map<string, number[]>()
  const merkeAndere = (k: string, mw: number | null) => {
    auchAndere.add(k)
    if (mw !== null) andereMw.set(k, [...(andereMw.get(k) ?? []), mw])
  }

  // je Ansatz die passenden Zeilen: erst über die Struktur, dann (Verweis), dann über eine eindeutige Molmasse; eine
  // Zeile mit mehrdeutigem Verweis (zwei gleich schwere Produkte mit derselben ID) zählt auch über die Molmasse nicht
  const passende = (zeilen: Roh[], verweis: ((r: Roh) => boolean) | null, mehrdeutig: (r: Roh) => boolean = () => false): { i: number; wie: Zuordnung }[] => {
    const struktur = zeilen.map((r, i) => ({ r, i })).filter(({ r }) => gleicheStruktur(r))
    if (struktur.length) return struktur.map(({ i }) => ({ i, wie: 'struktur' }))
    if (verweis) {
      const v = zeilen.map((r, i) => ({ r, i })).filter(({ r }) => verweis(r))
      if (v.length) return v.map(({ i }) => ({ i, wie: 'verweis' }))
    }
    const mw = zeilen.map((r, i) => ({ r, i })).filter(({ r }) => r.rolle !== 'loesungsmittel' && passtMw(leseZahl(r.mw)) && !mehrdeutig(r))
    return mw.length === 1 ? [{ i: mw[0].i, wie: 'molmasse' }] : []
  }

  for (const nr of k.erzeugtIn) {
    const f = eintraege.get(nr)
    let gefunden = false
    liste(f?.ansaetze).forEach((a, ai) => {
      const produkte = liste(a.produkte)
      let treffer = passende(produkte, null)
      if (!treffer.length && produkte.length === 1 && einzigesProdukt(nr)) treffer = [{ i: 0, wie: 'einziges' }]
      if (!treffer.length) return
      produkte.forEach((p, j) => {
        if (treffer.some((t) => t.i === j)) return
        const mw = leseZahl(p.mw)
        if (text(p.id)) merkeAndere(text(p.id).toUpperCase(), mw)
        merkeAndere(nr.toUpperCase(), mw)
      })
      const r = rechneAnsatz(a)
      for (const t of treffer) {
        gefunden = true
        const p = produkte[t.i]
        if (text(p.id)) produktIds.add(text(p.id).toUpperCase())
        const e = r.produkte[t.i]
        const mg = e?.ausbeute_mg?.zahl ?? null
        const mmol = e?.ausbeute_mmol?.zahl ?? (mg !== null && mwK ? mg / mwK : null)
        bilanz.hergestellt.push({ nr, ansatz: ansatzName(a, ai), name: text(p.name), mg, mmol, quelle: mg !== null ? 'eingetragen' : null, zuordnung: t.wie, prozent: e?.ausbeute_prozent?.zahl ?? null })
        if (mg === null && mmol === null) bilanz.ohneMenge.push(`${nr} ${ansatzName(a, ai)}`)
      }
    })
    if (!gefunden) bilanz.ohneZeile.push(nr)
  }

  // Verweis: quelle nennt eine der Produkt-IDs oben oder den Eintrag, in dem die Verbindung entstand
  const erzeugt = new Set(k.erzeugtIn.map((x) => x.toUpperCase()))
  const mehrdeutig = (r: Roh) => {
    const q = text(r.quelle).trim().toUpperCase()
    const mw = leseZahl(r.mw)
    return !!q && auchAndere.has(q) && mw !== null && (andereMw.get(q) ?? []).some((m) => Math.abs(m - mw) <= MW_TOLERANZ)
  }
  const verweist = (r: Roh) => {
    const q = text(r.quelle).trim().toUpperCase()
    if (!q || !(produktIds.has(q) || erzeugt.has(q))) return false
    return !auchAndere.has(q) || (passtMw(leseZahl(r.mw)) && !mehrdeutig(r))
  }
  for (const nr of k.verwendetIn) {
    const f = eintraege.get(nr)
    let gefunden = false
    liste(f?.ansaetze).forEach((a, ai) => {
      const stoffe = liste(a.stoffe)
      const treffer = passende(stoffe, verweist, mehrdeutig)
      if (!treffer.length) return
      const r = rechneAnsatz(a)
      for (const t of treffer) {
        gefunden = true
        const z = r.zeilen[t.i]
        const mg = z?.mg?.zahl ?? null
        const mmol = z?.mmol?.zahl ?? null
        const quelle = z?.mg?.quelle ?? z?.mmol?.quelle ?? null
        bilanz.eingesetzt.push({ nr, ansatz: ansatzName(a, ai), name: text(stoffe[t.i].name), mg, mmol, quelle, zuordnung: t.wie })
        if (mg === null && mmol === null) bilanz.ohneMenge.push(`${nr} ${ansatzName(a, ai)}`)
      }
    })
    if (!gefunden) bilanz.ohneZeile.push(nr)
  }

  // übrig nur, wenn eine hergestellte Menge bekannt ist; unbekannte Mengen stehen in ohneMenge/ohneZeile
  const summe = (z: BilanzZeile[], feld: 'mmol' | 'mg') => z.reduce((s, x) => s + (x[feld] ?? 0), 0)
  if (bilanz.hergestellt.some((x) => x.mmol !== null)) {
    bilanz.uebrig_mmol = summe(bilanz.hergestellt, 'mmol') - summe(bilanz.eingesetzt, 'mmol')
    bilanz.uebrig_mg = mwK ? bilanz.uebrig_mmol * mwK : null
  }
  return bilanz
}
