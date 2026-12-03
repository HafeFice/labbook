// Rechnung zur Stöchiometrie eines Ansatzes im Datenformat v2 (Nextcloud\Claude\LABORBUCH_DATENFORMAT.md).
// Berechnetes wird nie gespeichert, nur angezeigt. Steht ein Wert eingetragen da und die Rechnung ergibt
// etwas anderes, werden beide gezeigt; Rundung auf die eingetragenen Stellen ist keine Abweichung
// ("120" µL gegen berechnet 120,1 µL).
// OFFEN: mit stoich.py und labcalc.py aus SynthPlanner abgleichen; hier nach den Regeln des Datenformats.
// Einheiten intern: mg, µL, mmol, g/mol, g/mL, mol/L. Es gilt mg / (g/mol) = mmol und µL · g/mL = mg.
// Gehalt (gehalt_prozent, z. B. 60 bei NaH in Mineralöl, 37 bei konz. HCl): Masse und Volumen gelten für die
// eingesetzte Ware, Stoffmenge und Äquivalente für den reinen Stoff; die Dichte ist die der Ware.

import type { Aenderung, Pfad } from './typen'
import { t } from './sprache.ts'

export type Quelle = 'eingetragen' | 'berechnet'

export type Groesse = {
  zahl: number
  quelle: Quelle
  feld?: string // bei eingetragenen Werten: aus welchem Feld
  text?: string // bei eingetragenen Werten: so, wie er eingetippt wurde
  berechnet?: number // bei eingetragenen Werten: was die Rechnung ergibt, wenn sie abweicht
}

export type ZeileErgebnis = {
  index: number
  name: string
  rolle: string
  bezug: boolean
  mmol: Groesse | null
  mg: Groesse | null
  uL: Groesse | null
  aequiv: Groesse | null
  konz_M: Groesse | null
  hinweise: string[]
}

export type ProduktErgebnis = {
  index: number
  id: string
  theoretisch_mg: Groesse | null
  ausbeute_mg: Groesse | null
  ausbeute_mmol: Groesse | null
  ausbeute_prozent: Groesse | null
}

export type AnsatzErgebnis = {
  bezug_mmol: number | null // Bezugssubstanz des Ansatzes (Stufe 1)
  bezug_stufe: Record<number, number | null> // je Stufe die Stoffmenge, nach der sie rechnet (eigene oder die des Ansatzes)
  // je Stufe und Variante (Schlüssel „Stufe|Buchstabe“), seit 10.11.2026: eine Variante mit eigener Bezugssubstanz rechnet
  // nach ihr, sonst nach der allgemeinen der Stufe (nBezugFuer)
  bezug_variante: Record<string, number | null>
  zeilen: ZeileErgebnis[]
  produkte: ProduktErgebnis[]
  hinweise: string[]
}

type Roh = Record<string, unknown>

// Stufe einer Zeile oder eines Produkts: 2, 3 …; ohne Feld (oder unsinnig) Stufe 1
export function stufeVon(r: unknown): number {
  const s = Number((r as Roh | null | undefined)?.stufe)
  return Number.isInteger(s) && s > 1 ? s : 1
}

// Bezugssubstanz je Stufe (Wunsch vom 28.10.2026, Reiter für Folgeschritte als Stufen): Eine Stufe ab 2 kann
// eine eigene haben, meist das Produkt der Stufe davor mit seiner eingesetzten Menge. Dann gelten Äquivalente,
// Konzentrationen und die Ausbeute ihrer Produkte zu ihr, wie auf den Folien des Nutzers. Ohne eigene rechnet die Stufe zur
// Bezugssubstanz des Ansatzes (Stufe 1), wie bisher. Ältere Einträge, deren einzige Bezugssubstanz in einer späteren
// Stufe steht, rechnen weiter ganz zu ihr. Ergebnis: Index der Zeile, -1 ohne, -2 bei mehr als einer.
// Buchstabe der Variante einer Zeile (Parallelreaktion), leer ohne
export function varianteVon(r: unknown): string {
  const v = (r as Roh | null)?.variante
  return typeof v === 'string' ? v.trim() : ''
}

// variante: seit 10.11.2026 hat eine Variante (Parallelreaktion mit eigenen Mengen, z. B. zusammengeführte Ansätze)
// ihre eigene Bezugssubstanz; ohne eigene gilt die allgemeine (Zeilen ohne Variante). Ohne Variante zählen zuerst die
// Bezugssubstanzen ohne Variante, gibt es keine, wie bisher alle.
export function bezugIndex(stoffe: unknown[], stufe: number, variante = ''): number {
  const alle = stoffe.map((s, i) => ((s as Roh | null)?.bezug === true ? i : -1)).filter((i) => i >= 0)
  const eins = (l: number[]) => (l.length === 1 ? l[0] : l.length > 1 ? -2 : -1)
  const regel = (liste: number[]) => {
    const in_ = (s: number) => liste.filter((i) => stufeVon(stoffe[i]) === s)
    if (stufe > 1 && in_(stufe).length) return eins(in_(stufe))
    if (in_(1).length) return eins(in_(1))
    return eins(liste)
  }
  const v = variante.trim()
  if (v) {
    const eigene = alle.filter((i) => varianteVon(stoffe[i]) === v)
    if (eigene.length) return regel(eigene)
  }
  const allgemein = alle.filter((i) => !varianteVon(stoffe[i]))
  return regel(allgemein.length ? allgemein : alle)
}

// Einheit für eine Spalte, in der die Werte meist zwischen 1 und 999 stehen: nach dem mittleren Wert (Median), damit
// ein einzelnes Lösungsmittel nicht alles umstellt. schwellen: ab diesem Wert (interne Einheit) die nächste Einheit;
// Ergebnis ist der Index der Einheit (0 = kleinste). Masse in mg mit [1000]: 1000 mg → g.
export function passendeEinheit(werte: (number | null | undefined)[], schwellen: number[]): number {
  const v = werte.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0).sort((a, b) => a - b)
  if (!v.length) return 0
  const h = Math.floor(v.length / 2)
  const mitte = v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2
  return schwellen.filter((s) => mitte >= s).length
}

// Punkt und Komma als Dezimalzeichen; alles andere ist keine Zahl
export function leseZahl(x: unknown): number | null {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null
  if (typeof x !== 'string') return null
  const t = x.trim()
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return null
  return parseFloat(t.replace(',', '.'))
}

// Eingetragene Zahl als Text in eine andere Einheit (mal 10^n), genau wie von Hand: nur das Komma wandert, damit
// nichts gerundet wird ("122,1" mg → "0,1221" g). Das Dezimalzeichen bleibt, wie es eingetippt war.
export function verschiebeKomma(x: unknown, n: number): string | null {
  const t = String(x ?? '').trim()
  const m = /^([-+]?)(\d*)(?:([.,])(\d*))?$/.exec(t)
  if (!m || leseZahl(t) === null) return null
  const zeichen = m[3] ?? '.'
  let ziffern = (m[2] || '') + (m[4] || '')
  let komma = (m[2] || '').length + n
  if (komma < 0) {
    ziffern = '0'.repeat(-komma) + ziffern
    komma = 0
  }
  if (komma > ziffern.length) ziffern += '0'.repeat(komma - ziffern.length)
  const ganz = ziffern.slice(0, komma).replace(/^0+(?=\d)/, '') || '0'
  // Nullen am Ende fallen weg, außer sie standen eingetippt hinter dem Komma ("122,10" mg → "0,12210" g)
  const rest = ziffern.slice(komma)
  const stellenBleiben = m[4] ? rest.length : rest.replace(/0+$/, '').length
  return m[1] + ganz + (stellenBleiben > 0 ? zeichen + rest.slice(0, stellenBleiben) : '')
}

function stellen(x: unknown): number {
  const m = /[.,](\d+)\s*$/.exec(String(x))
  return m ? m[1].length : 0
}

// Weicht der berechnete Wert vom eingetragenen ab, auch nach Rundung auf die eingetragenen Stellen?
export function weichtAb(eingetragen: unknown, berechnet: number): boolean {
  const e = leseZahl(eingetragen)
  if (e === null) return false
  const toleranz = 0.5 * 10 ** -stellen(eingetragen)
  return Math.abs(berechnet - e) > toleranz * (1 + 1e-9)
}

// Eingetragene Werte stehen intern in mg, µL oder mmol; für den Vergleich zurück in die Einheit des Felds
const FAKTOR: Record<string, number> = { menge_g: 1000, volumen_mL: 1000, stoffmenge_umol: 0.001, stoffmenge_mol: 1000, ausbeute_g: 1000 }

function eingetragen(roh: Roh, feld: string): Groesse | null {
  const z = leseZahl(roh[feld])
  if (z === null) return null
  return { zahl: z * (FAKTOR[feld] ?? 1), quelle: 'eingetragen', feld, text: String(roh[feld]) }
}

function eingetragenEins(roh: Roh, felder: string[]): Groesse | null {
  for (const feld of felder) {
    const g = eingetragen(roh, feld)
    if (g) return g
  }
  return null
}

function berechnet(zahl: number | null): Groesse | null {
  return zahl === null || !Number.isFinite(zahl) ? null : { zahl, quelle: 'berechnet' }
}

// Eingetragenen Wert behalten und eine abweichende Rechnung dazuschreiben; ohne Eintrag die Rechnung
function vergleiche(e: Groesse | null, rechnung: number | null): Groesse | null {
  if (!e) return berechnet(rechnung)
  const faktor = (e.feld && FAKTOR[e.feld]) || 1
  if (rechnung !== null && Number.isFinite(rechnung) && weichtAb(e.text, rechnung / faktor)) return { ...e, berechnet: rechnung }
  return e
}

function mal(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : a * b
}

function durch(a: number | null, b: number | null): number | null {
  return a === null || b === null || b === 0 ? null : a / b
}

// Anteil des reinen Stoffs an der Ware (1 ohne Angabe oder bei unsinnigem Wert)
export function gehaltAnteil(roh: Roh): number {
  const g = leseZahl(roh.gehalt_prozent)
  return g !== null && g > 0 && g <= 100 ? g / 100 : 1
}

const MASSE = ['menge_mg', 'menge_g']
const VOLUMEN = ['volumen_uL', 'volumen_mL']
const STOFFMENGE = ['stoffmenge_mmol', 'stoffmenge_umol', 'stoffmenge_mol']

// Steht in der Zeile irgendeine Menge (Masse, Volumen oder Stoffmenge)?
function hatMenge(roh: Roh): boolean {
  return [...MASSE, ...VOLUMEN, ...STOFFMENGE].some((f) => leseZahl(roh[f]) !== null)
}

// Stoffmenge einer Zeile aus dem, was eingetragen ist (ohne Äquivalente)
function stoffmengeAusMenge(roh: Roh, mw: number | null, dichte: number | null, konz: number | null): { mmol: number; aus: string } | null {
  const anteil = gehaltAnteil(roh)
  const n = eingetragenEins(roh, STOFFMENGE)
  if (n) return { mmol: n.zahl, aus: n.feld! }
  const m = eingetragenEins(roh, MASSE)
  if (m && mw) return { mmol: (m.zahl * anteil) / mw, aus: m.feld! }
  const v = eingetragenEins(roh, VOLUMEN)
  if (v && dichte && mw) return { mmol: (v.zahl * dichte * anteil) / mw, aus: v.feld! }
  if (v && konz) return { mmol: (konz * v.zahl) / 1000, aus: v.feld! }
  return null
}

export function rechneAnsatz(ansatz: Roh): AnsatzErgebnis {
  const stoffe = (Array.isArray(ansatz.stoffe) ? ansatz.stoffe : []) as Roh[]
  const produkte = (Array.isArray(ansatz.produkte) ? ansatz.produkte : []) as Roh[]
  const hinweise: string[] = []

  const stufen = [...new Set([1, ...stoffe.map(stufeVon), ...produkte.map(stufeVon)])].sort((a, b) => a - b)
  const bezugStufe: Record<number, number | null> = {}
  const bezugVariante: Record<string, number | null> = {}
  const gerechnet = new Map<number, number | null>()
  // Varianten mit eigener Bezugssubstanz rechnen nach ihr (zuerst, ohne Hinweise; die allgemeine Rechnung folgt unten)
  const mitEigenem = [...new Set(stoffe.filter((x) => x?.bezug === true).map(varianteVon).filter(Boolean))]
  // haben alle Bezugssubstanzen eine Variante, fehlt die allgemeine nicht, sondern es gibt keine
  const nurVarianten = mitEigenem.length > 0 && !stoffe.some((x) => x?.bezug === true && !varianteVon(x))
  for (const v of mitEigenem) {
    for (const s of stufen) {
      const i = bezugIndex(stoffe, s, v)
      if (i < 0 || varianteVon(stoffe[i]) !== v) {
        bezugVariante[`${s}|${v}`] = null
        if (i === -2) hinweise.push(t('Mehr als eine Bezugssubstanz in Variante {v}, Äquivalente dieser Variante werden nicht gerechnet.', { v }))
        continue
      }
      const theoretischV = s > 1 && stufeVon(stoffe[i]) === s && !hatMenge(stoffe[i])
      if (!gerechnet.has(i)) {
        const n = stoffmengeAusMenge(stoffe[i], leseZahl(stoffe[i].mw), leseZahl(stoffe[i].dichte), leseZahl(stoffe[i].konz_M))
        gerechnet.set(i, n ? n.mmol : null)
      }
      const voreV = stufen.filter((x) => x < s).at(-1)
      bezugVariante[`${s}|${v}`] = theoretischV && voreV !== undefined ? (bezugVariante[`${voreV}|${v}`] ?? null) : gerechnet.get(i)!
    }
  }
  for (const s of stufen) {
    const i = bezugIndex(stoffe, s)
    if (nurVarianten) {
      bezugStufe[s] = null
      continue
    }
    if (i === -1 && stoffe.length && s === 1) hinweise.push(t('Keine Bezugssubstanz (bezug: true) gesetzt, Äquivalente werden nicht gerechnet.'))
    if (i === -2) hinweise.push(s === 1 ? t('Mehr als eine Bezugssubstanz gesetzt, Äquivalente werden nicht gerechnet.') : t('Mehr als eine Bezugssubstanz in Stufe {stufe}, Äquivalente dieser Stufe werden nicht gerechnet.', { stufe: s }))
    if (i < 0) {
      bezugStufe[s] = null
      continue
    }
    // Regel (28.10.2026): Hat die Bezugssubstanz einer späteren Stufe keine Mengenangabe, wurde mit der
    // theoretischen Ausbeute von 100 % aus der Stufe davor gerechnet; die Stufe rechnet dann mit deren Stoffmenge
    const theoretisch = s > 1 && stufeVon(stoffe[i]) === s && !hatMenge(stoffe[i])
    if (!gerechnet.has(i)) {
      const b = stoffe[i]
      const n = stoffmengeAusMenge(b, leseZahl(b.mw), leseZahl(b.dichte), leseZahl(b.konz_M))
      gerechnet.set(i, n ? n.mmol : null)
      // die leere erste Zeile eines neuen Eintrags braucht noch keinen Hinweis, solange alle Zeilen leer sind; stehen
      // schon andere Stoffe darunter, sagen, warum nichts gerechnet wird
      const leer = !String(b.name ?? '').trim()
      if (!n && !theoretisch && leer && stoffe.some((x) => String(x?.name ?? '').trim()))
        hinweise.push(t('Die Bezugssubstanz (Zeile {n}) ist noch leer; ohne sie werden keine Mengen gerechnet.', { n: i + 1 }))
      else if (!n && !theoretisch && !leer) hinweise.push(stufeVon(b) === 1 ? t('Für die Bezugssubstanz fehlt eine Menge (und ggf. die Molmasse).') : t('Für die Bezugssubstanz von Stufe {stufe} fehlt eine Menge (und ggf. die Molmasse).', { stufe: stufeVon(b) }))
    }
    const vorige = stufen.filter((x) => x < s).at(-1)
    bezugStufe[s] = theoretisch && vorige !== undefined ? (bezugStufe[vorige] ?? null) : gerechnet.get(i)!
  }
  const nBezugVon = (r: unknown): number | null => {
    const v = varianteVon(r)
    const k = `${stufeVon(r)}|${v}`
    return v && k in bezugVariante ? bezugVariante[k] : (bezugStufe[stufeVon(r)] ?? null)
  }

  const zeilen = stoffe.map((roh, index): ZeileErgebnis => {
    const r = roh ?? {}
    const nBezug = nBezugVon(r)
    const mw = leseZahl(r.mw)
    const dichte = leseZahl(r.dichte)
    const konz = leseZahl(r.konz_M)
    const rolle = String(r.rolle ?? '')
    const mgEin = eingetragenEins(r, MASSE)
    const uLEin = eingetragenEins(r, VOLUMEN)
    const aequivEin = eingetragen(r, 'aequiv')
    const z: ZeileErgebnis = {
      index,
      name: String(r.name ?? ''),
      rolle,
      bezug: r.bezug === true,
      mmol: null,
      mg: null,
      uL: null,
      aequiv: null,
      konz_M: konz ? eingetragen(r, 'konz_M') : null,
      hinweise: []
    }

    if (rolle === 'loesungsmittel') {
      // Volumen aus der Konzentration bezogen auf die Bezugssubstanz, oder die Konzentration aus dem Volumen
      z.uL = vergleiche(uLEin, konz && nBezug !== null ? (nBezug / konz) * 1000 : null)
      if (uLEin && !konz && nBezug !== null) z.konz_M = berechnet(nBezug / (uLEin.zahl / 1000))
      z.mg = mgEin
      return z
    }

    const ausMenge = stoffmengeAusMenge(r, mw, dichte, konz)
    const n = ausMenge ? ausMenge.mmol : mal(aequivEin ? aequivEin.zahl : null, nBezug)
    const aus = ausMenge ? ausMenge.aus : aequivEin ? 'aequiv' : null
    const mgRechnung = durch(mal(n, mw), gehaltAnteil(r))
    const uLRechnung = dichte ? durch(mgRechnung, dichte) : konz ? mal(durch(n, konz), 1000) : null

    z.mmol = vergleiche(eingetragenEins(r, STOFFMENGE), n)
    z.mg = aus && MASSE.includes(aus) ? mgEin : vergleiche(mgEin, mgRechnung)
    z.uL = aus && VOLUMEN.includes(aus) ? uLEin : vergleiche(uLEin, uLRechnung)
    z.aequiv = z.bezug ? vergleiche(aequivEin, 1) : vergleiche(aequivEin, aus === 'aequiv' ? null : durch(n, nBezug))
    if (n !== null && mw === null && !mgEin) z.hinweise.push(t('Molmasse fehlt, die Masse lässt sich nicht rechnen.'))
    return z
  })

  const produktErgebnisse = produkte.map((roh, index): ProduktErgebnis => {
    const r = roh ?? {}
    const mw = leseZahl(r.mw)
    const mg = eingetragenEins(r, ['ausbeute_mg', 'ausbeute_g'])
    // Annahme: ein Produkt je Bezugssubstanz (1 : 1), bei Produkten späterer Stufen die Bezugssubstanz ihrer Stufe
    const theo = mal(nBezugVon(r), mw)
    return {
      index,
      id: String(r.id ?? ''),
      theoretisch_mg: berechnet(theo),
      ausbeute_mg: mg,
      ausbeute_mmol: berechnet(mg ? durch(mg.zahl, mw) : null),
      ausbeute_prozent: vergleiche(eingetragen(r, 'ausbeute_prozent'), mg && theo ? (mg.zahl / theo) * 100 : null)
    }
  })

  return { bezug_mmol: bezugStufe[1] ?? null, bezug_stufe: bezugStufe, bezug_variante: bezugVariante, zeilen, produkte: produktErgebnisse, hinweise }
}

// Stoffmenge, nach der eine Zeile rechnet: die ihrer Variante, wenn diese eine eigene Bezugssubstanz hat, sonst die ihrer Stufe
export function nBezugFuer(e: AnsatzErgebnis, r: unknown): number | null {
  const v = varianteVon(r)
  const k = `${stufeVon(r)}|${v}`
  return v && e.bezug_variante && k in e.bezug_variante ? e.bezug_variante[k] : (e.bezug_stufe[stufeVon(r)] ?? null)
}

// Was man für eine Zeile auswiegt oder abmisst (Wunsch vom 30.10.2026: fett wie auf seinen Folien): eine
// eingetragene Menge (Volumen vor Masse), sonst bei Lösungsmitteln, Flüssigkeiten (Dichte) und Lösungen (Konzentration)
// das Volumen, sonst die Masse
// Eigener Name einer Stufe (Feld stufennamen des Ansatzes, Wunsch vom 02.11.2026: z. B. „Stufe 2, 2. Versuch“,
// wenn ein Schritt nicht geklappt hat und als weitere Stufe neu angesetzt wird), sonst null
export function stufenName(ansatz: Roh | undefined, n: number): string | null {
  const namen = ansatz?.stufennamen
  const v = namen && typeof namen === 'object' ? (namen as Roh)[String(n)] : undefined
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

// Text einer Stufe (Feld stufentexte des Ansatzes, Schlüssel ist die Nummer; seit 09.11.2026 für den Baustein
// „Tabelle mit Beschreibung“): Markdown wie die Beschreibung, leer heißt kein Text
export function stufenText(ansatz: Roh | undefined, n: number): string {
  const texte = ansatz?.stufentexte
  const v = texte && typeof texte === 'object' && !Array.isArray(texte) ? (texte as Roh)[String(n)] : undefined
  return typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v)
}

// Stufen, zu denen ein Text steht, aufsteigend
export function stufenMitText(ansatz: Roh | undefined): number[] {
  const texte = ansatz?.stufentexte
  if (!texte || typeof texte !== 'object' || Array.isArray(texte)) return []
  return Object.keys(texte as Roh)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1 && stufenText(ansatz, n).trim() !== '')
    .sort((a, b) => a - b)
}

export function auszuwiegen(roh: Roh, z: ZeileErgebnis): 'mg' | 'uL' | null {
  if (z.rolle === 'loesungsmittel') return z.uL ? 'uL' : null
  if (z.uL?.quelle === 'eingetragen') return 'uL'
  if (z.mg?.quelle === 'eingetragen') return 'mg'
  if (z.uL && (leseZahl(roh.dichte) !== null || leseZahl(roh.konz_M) !== null)) return 'uL'
  return z.mg ? 'mg' : z.uL ? 'uL' : null
}

/* ---------- Eintragen: die Äquivalente sind die Referenz ---------- */

const MENGEN = [...MASSE, ...VOLUMEN, ...STOFFMENGE]

function hat(r: Roh, feld: string): boolean {
  return r[feld] !== undefined && r[feld] !== null && r[feld] !== ''
}

// Stoffmenge (mmol) aus einer eingetippten Menge in der Einheit ihres Felds
function stoffmengeAus(r: Roh, feld: string, wert: unknown): number | null {
  const z = leseZahl(wert)
  const mw = leseZahl(r.mw)
  const dichte = leseZahl(r.dichte)
  const konz = leseZahl(r.konz_M)
  if (z === null) return null
  const uL = feld === 'volumen_mL' ? z * 1000 : z
  const anteil = gehaltAnteil(r)
  switch (feld) {
    case 'menge_mg':
      return mw ? (z * anteil) / mw : null
    case 'menge_g':
      return mw ? (z * 1000 * anteil) / mw : null
    case 'volumen_uL':
    case 'volumen_mL':
      return dichte && mw ? (uL * dichte * anteil) / mw : konz ? (konz * uL) / 1000 : null
    case 'stoffmenge_mmol':
      return z
    case 'stoffmenge_umol':
      return z / 1000
    case 'stoffmenge_mol':
      return z * 1000
    default:
      return null
  }
}

// Menge einer Zeile in der Einheit eines Felds, gerechnet aus Äquivalenten (bzw. Konzentration) und Bezug
function mengeAusAequiv(r: Roh, feld: string, nBezug: number): number | null {
  const mw = leseZahl(r.mw)
  const dichte = leseZahl(r.dichte)
  const konz = leseZahl(r.konz_M)
  if (r.rolle === 'loesungsmittel') {
    const uL = konz ? (nBezug / konz) * 1000 : null
    return feld === 'volumen_uL' ? uL : feld === 'volumen_mL' && uL !== null ? uL / 1000 : null
  }
  const aequiv = leseZahl(r.aequiv)
  if (aequiv === null) return null
  const mmol = aequiv * nBezug
  const mg = mw ? (mmol * mw) / gehaltAnteil(r) : null
  const uL = mg !== null && dichte ? mg / dichte : konz ? (mmol / konz) * 1000 : null
  const werte: Record<string, number | null> = {
    menge_mg: mg,
    menge_g: mg === null ? null : mg / 1000,
    volumen_uL: uL,
    volumen_mL: uL === null ? null : uL / 1000,
    stoffmenge_mmol: mmol,
    stoffmenge_umol: mmol * 1000,
    stoffmenge_mol: mmol / 1000
  }
  return werte[feld] ?? null
}

// Zahl als Text mit so wenigen Nachkommastellen (mindestens 2, höchstens 6), dass die Rückrechnung wieder den
// eingetippten Wert ergibt; Nullen am Ende fallen weg (1.20 → 1.2)
function gleich(eingetippt: unknown, zurueck: number | null): boolean {
  const e = leseZahl(eingetippt)
  // auf die eingetippten Stellen und höchstens 0,05 % daneben, damit die Anzeige dieselbe Zahl zeigt
  return e !== null && zurueck !== null && !weichtAb(eingetippt, zurueck) && Math.abs(zurueck - e) <= 0.0005 * Math.abs(e)
}

function knapp(zahl: number, passt: (text: string) => boolean): string {
  for (let d = 2; d <= 6; d++) {
    const t = String(Number(zahl.toFixed(d)))
    if (passt(t)) return t
  }
  return String(Number(zahl.toPrecision(8)))
}

export type Eintragung = {
  aenderungen: Aenderung[] // alles, was gespeichert wird, auch der eingetippte Wert selbst
  gesetzt: string[] // Felder der bearbeiteten Zeile, die neu gesetzt wurden (für die Herkunft)
  hinweis: string // für die Meldung, z. B. "als 1.22 Äq. gespeichert; DIPEA folgt"
}

// Wert in Zeile `zeile` eintragen (leer = Feld entfernen). Die Äquivalente sind die Referenz (Entscheidung
// vom 22.10.2026): bei allen Stoffen außer der Bezugssubstanz wird nur gespeichert, wie viel Äquivalente es sind;
// Masse, Volumen und Stoffmenge rechnet die App. Eine eingetippte Menge wird in Äquivalente umgerechnet, so genau,
// dass die Rückrechnung wieder die eingetippte Zahl ergibt. Beim Lösungsmittel ist die Konzentration die Referenz.
// Ändert sich die Stoffmenge der Bezugssubstanz, bekommen Zeilen, die noch eine Menge gespeichert haben, ihre
// Äquivalente (bezogen auf den bisherigen Bezug, sonst den neuen) und folgen ab dann. Ohne Stoffmenge der
// Bezugssubstanz (oder ohne Molmasse) lässt sich nicht umrechnen; dann wird die Menge so gespeichert, wie sie
// eingetippt wurde.
export function trageEin(ansatz: Roh, ap: Pfad, zeile: number, feld: string, wert: unknown): Eintragung {
  const stoffe = (Array.isArray(ansatz.stoffe) ? ansatz.stoffe : []) as Roh[]
  const s = stoffe[zeile] ?? {}
  const aenderungen: Aenderung[] = []
  const gesetzt: string[] = []
  const hinweise: string[] = []
  const pfad = (i: number, f: string) => [...ap, 'stoffe', i, f]
  const setze = (i: number, f: string, w: unknown) => {
    if (w === undefined || w === null || w === '') {
      if (hat(stoffe[i] ?? {}, f)) aenderungen.push({ art: 'entferne', pfad: pfad(i, f) })
    } else {
      aenderungen.push({ art: 'setze', pfad: pfad(i, f), wert: w })
      if (i === zeile) gesetzt.push(f)
    }
  }
  const entferne = (i: number, felder: string[]) => {
    for (const f of felder) if (hat(stoffe[i] ?? {}, f) && !(i === zeile && gesetzt.includes(f))) aenderungen.push({ art: 'entferne', pfad: pfad(i, f) })
  }
  const ergebnis = () => ({ aenderungen, gesetzt, hinweis: hinweise.join('; ') })
  const leer = wert === undefined || wert === null || wert === ''
  const vorher = rechneAnsatz(ansatz)
  // die Stoffmenge, nach der diese Zeile rechnet: Bezugssubstanz ihrer Stufe, sonst die des Ansatzes
  const nBezug = nBezugFuer(vorher, s)
  const lm = s.rolle === 'loesungsmittel'

  if (s.bezug !== true) {
    if (leer || !(MENGEN.includes(feld) || feld === 'aequiv' || feld === 'konz_M')) {
      setze(zeile, feld, wert)
      return ergebnis()
    }
    if (lm) {
      if (feld === 'konz_M') {
        setze(zeile, feld, wert)
        entferne(zeile, VOLUMEN)
      } else if (VOLUMEN.includes(feld) && nBezug && leseZahl(wert)) {
        const faktor = feld === 'volumen_mL' ? 1000 : 1
        const konz = nBezug / ((leseZahl(wert)! * faktor) / 1000)
        const k = knapp(konz, (x) => gleich(wert, ((nBezug / Number(x)) * 1000) / faktor))
        setze(zeile, 'konz_M', k)
        entferne(zeile, MENGEN)
        hinweise.push(t('als {wert} M gespeichert', { wert: k }))
      } else {
        setze(zeile, feld, wert)
        entferne(zeile, ['konz_M', ...MENGEN.filter((f) => f !== feld)])
      }
      return ergebnis()
    }
    if (feld === 'aequiv') {
      setze(zeile, feld, wert)
      entferne(zeile, MENGEN)
      return ergebnis()
    }
    if (feld === 'konz_M') {
      setze(zeile, feld, wert)
      return ergebnis()
    }
    const n = stoffmengeAus(s, feld, wert)
    if (n !== null && nBezug) {
      const q = knapp(n / nBezug, (x) => {
        const zurueck = mengeAusAequiv({ ...s, aequiv: x }, feld, nBezug)
        return gleich(wert, zurueck)
      })
      setze(zeile, 'aequiv', q)
      entferne(zeile, MENGEN)
      hinweise.push(t('als {wert} Äq. gespeichert', { wert: q }))
    } else {
      // ohne Bezug keine Äquivalente: die Menge zählt, bis die Bezugssubstanz eine hat
      setze(zeile, feld, wert)
      entferne(zeile, ['aequiv', ...MENGEN.filter((f) => f !== feld)])
    }
    return ergebnis()
  }

  // Bezugssubstanz: ihre Menge ist die eine eingetragene Menge, alles andere richtet sich danach
  setze(zeile, feld, wert)
  if (!leer && MENGEN.includes(feld)) entferne(zeile, MENGEN.filter((f) => f !== feld))
  if (![...MENGEN, 'mw', 'dichte', 'konz_M', 'gehalt_prozent'].includes(feld)) return ergebnis()
  const neueZeile: Roh = { ...s }
  for (const f of MENGEN) if (f !== feld && !leer && MENGEN.includes(feld)) delete neueZeile[f]
  if (leer) delete neueZeile[feld]
  else neueZeile[feld] = wert
  const nNeu = nBezugFuer(rechneAnsatz({ ...ansatz, stoffe: stoffe.map((x, i) => (i === zeile ? neueZeile : x)) }), s)
  const nRef = nBezug ?? nNeu
  if (nNeu === null || nRef === null) return ergebnis()
  const folgen: string[] = []
  stoffe.forEach((r, i) => {
    // es folgen nur die Zeilen, die nach dieser Bezugssubstanz rechnen (ihre Stufe, bei Stufe 1 auch Stufen ohne eigene)
    if (i === zeile || !r || r.bezug === true || bezugIndex(stoffe, stufeVon(r), varianteVon(r)) !== zeile) return
    const mengen = MENGEN.filter((f) => hat(r, f))
    if (!mengen.length) return
    const name = String(r.name ?? t('Zeile {n}', { n: i + 1 }))
    if (r.rolle === 'loesungsmittel') {
      if (!hat(r, 'konz_M')) {
        const v = mengen.find((f) => VOLUMEN.includes(f))
        if (!v) return
        const faktor = v === 'volumen_mL' ? 1000 : 1
        const konz = nRef / ((leseZahl(r[v])! * faktor) / 1000)
        if (!Number.isFinite(konz)) return
        aenderungen.push({ art: 'setze', pfad: pfad(i, 'konz_M'), wert: knapp(konz, (k) => gleich(r[v], ((nRef / Number(k)) * 1000) / faktor)) })
      }
      entferne(i, mengen)
      folgen.push(name)
      return
    }
    if (!hat(r, 'aequiv')) {
      // nur eine Menge: in Äquivalente umrechnen, bezogen auf den bisherigen Bezug (sonst den neuen)
      const f = mengen.find((x) => stoffmengeAus(r, x, r[x]) !== null)
      if (!f) return
      const n = stoffmengeAus(r, f, r[f])!
      const q = knapp(n / nRef, (x) => {
        const zurueck = mengeAusAequiv({ ...r, aequiv: x }, f, nRef)
        return gleich(r[f], zurueck)
      })
      aenderungen.push({ art: 'setze', pfad: pfad(i, 'aequiv'), wert: q })
    }
    entferne(i, mengen)
    folgen.push(name)
  })
  if (folgen.length) hinweise.push(folgen.length === 1 ? t('{namen} folgt den Äquivalenten', { namen: folgen.join(', ') }) : t('{namen} folgen den Äquivalenten', { namen: folgen.join(', ') }))
  return ergebnis()
}

// Reinheit steht als Text im Eintrag („96“, „> 95 % (LCMS)“). In einer Spalte mit dem Kopf „Reinheit [%]“ steht das
// Prozentzeichen im Kopf: dort ohne. Wo es keinen Kopf gibt (Folie), bekommt eine bloße Zahl das Zeichen dazu.
export function reinheitOhneProzent(text: string): string {
  return text.replace(/\s*%/g, '')
}
export function reinheitMitProzent(text: string): string {
  return /^\s*[<>≥≤~]?\s*\d+(?:[.,]\d+)?\s*$/.test(text) ? `${text.trim()} %` : text
}
