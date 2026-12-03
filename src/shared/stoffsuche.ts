// Vorschläge beim Eintippen eines Stoffnamens: aus der eingebauten Stoffliste (gängige Reagenzien und Lösungsmittel
// mit Abkürzungen, src/shared/stoffliste.ts) und aus dem Chemikalienkataster. Steht ein Stoff in beiden (gleiche CAS),
// wird daraus ein Vorschlag mit Lagerplatz. Die Molmasse rechnet die App aus der Summenformel.
import type { KatasterStoff } from './typen'
import { molmasseText } from './summenformel.ts'

export type ListenStoff = {
  name: string
  kuerzel: string[] // Abkürzungen und andere Namen, z. B. DIPEA, DIEA, Hünig-Base
  en?: string[] // englische Namen, nur zum Suchen; gespeichert wird name oder ein Kürzel
  formel: string
  cas: string
  rolle: string
  dichte?: string // g/mL, nur mit Beleg (dichteQuelle)
  dichteQuelle?: string
}

export type StoffVorschlag = {
  schluessel: string
  name: string
  kuerzel: string[]
  en?: string[]
  formel?: string
  mw?: string
  dichte?: string
  dichteQuelle?: string
  cas?: string
  rolle?: string
  ort?: string // Lagerplatz im Kataster
  menge?: string
  reinheit?: string
  hersteller?: string
  ghs?: string // Gefahrensymbole aus dem Kataster als Text
  nr?: string // aus diesem eigenen Eintrag (quelle eintrag)
  anzahl?: number // in so vielen eigenen Einträgen
  quelle: 'liste' | 'kataster' | 'beide' | 'eintrag'
}

// Stoffe aus den eigenen Einträgen dazu, nur wo weder Liste noch Kataster den Stoff schon haben (gleiche CAS oder gleicher
// Name, auch als Kürzel); deren Werte gehen vor, weil sie geprüft sind
export function mitEintraegen(alle: StoffVorschlag[], eigene: { name: string; mw?: string; dichte?: string; cas?: string; nr: string; anzahl?: number }[]): StoffVorschlag[] {
  const cas = new Set(alle.map((s) => s.cas).filter(Boolean))
  const namen = new Set(alle.flatMap((s) => [s.name, ...s.kuerzel, ...(s.en ?? [])]).map(normal))
  const dazu: StoffVorschlag[] = []
  for (const e of eigene) {
    if ((e.cas && cas.has(e.cas)) || namen.has(normal(e.name))) continue
    namen.add(normal(e.name))
    dazu.push({ schluessel: `eintrag:${e.nr}:${e.name}`, name: e.name, kuerzel: [], ...(e.mw ? { mw: e.mw } : {}), ...(e.dichte ? { dichte: e.dichte } : {}), ...(e.cas ? { cas: e.cas } : {}), nr: e.nr, ...(e.anzahl ? { anzahl: e.anzahl } : {}), quelle: 'eintrag' })
  }
  return [...alle, ...dazu]
}

export function vereine(liste: ListenStoff[], kataster: KatasterStoff[]): StoffVorschlag[] {
  const ausListe = new Map<string, StoffVorschlag>()
  const alle: StoffVorschlag[] = []
  for (const s of liste) {
    const v: StoffVorschlag = {
      schluessel: `liste:${s.cas}:${s.name}`,
      name: s.name,
      kuerzel: s.kuerzel,
      en: s.en,
      formel: s.formel,
      mw: molmasseText(s.formel) ?? undefined,
      dichte: s.dichte,
      dichteQuelle: s.dichteQuelle,
      cas: s.cas,
      rolle: s.rolle,
      quelle: 'liste'
    }
    ausListe.set(s.cas, v)
    alle.push(v)
  }
  kataster.forEach((k, i) => {
    const gleich = k.cas ? ausListe.get(k.cas) : undefined
    if (gleich && gleich.quelle === 'liste') {
      // derselbe Stoff: Name und Daten aus der Liste, dazu wo er steht
      gleich.quelle = 'beide'
      gleich.ort = k.ort
      gleich.menge = k.menge
      gleich.reinheit = k.reinheit
      gleich.hersteller = k.hersteller
      gleich.ghs = k.ghs
      if (!gleich.kuerzel.includes(k.name) && k.name !== gleich.name) gleich.kuerzel = [...gleich.kuerzel, k.name]
      return
    }
    alle.push({
      schluessel: `kataster:${i}`,
      name: k.name,
      kuerzel: [],
      formel: k.formel,
      mw: k.formel ? (molmasseText(k.formel) ?? undefined) : undefined,
      cas: k.cas,
      ort: k.ort,
      menge: k.menge,
      reinheit: k.reinheit,
      hersteller: k.hersteller,
      ghs: k.ghs,
      quelle: 'kataster'
    })
  })
  return alle
}

// Vergleich ohne Groß/klein, Leer- und Satzzeichen, Umlaute wie ohne Punkte, tiefgestellte Ziffern wie normale
// (NEt₃ findet NEt3)
export function normal(t: string): string {
  return t
    .replace(/[₀-₉]/g, (z) => String(z.charCodeAt(0) - 0x2080))
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .replace(/[\s\-,()'’[\]·.]/g, '')
}

function wertung(e: string, s: StoffVorschlag): number {
  const namen = [s.name, ...s.kuerzel, ...(s.en ?? [])].map(normal)
  let best = 0
  for (const [i, n] of namen.entries()) {
    const kurz = i > 0
    if (n === e) best = Math.max(best, 100)
    else if (n.startsWith(e)) best = Math.max(best, kurz ? 80 : 70)
    else if (n.includes(e)) best = Math.max(best, e.length >= 3 ? 30 : 0)
  }
  // auch Wortanfänge im Namen ("chlorid" findet "Thionylchlorid" nur als Teil, "Ethyl" am Wortanfang höher)
  for (const n of [s.name, ...(s.en ?? [])]) for (const wort of n.split(/[\s\-,()]+/)) if (wort && normal(wort).startsWith(e)) best = Math.max(best, 50)
  if (s.cas && normal(s.cas) === e) best = Math.max(best, 100)
  return best
}

export function sucheStoffe(eingabe: string, stoffe: StoffVorschlag[], max = 8): StoffVorschlag[] {
  const e = normal(eingabe)
  if (!e) return []
  return stoffe
    .map((s) => ({ s, w: wertung(e, s) }))
    .filter((x) => x.w > 0)
    .sort((a, b) => b.w - a.w || (a.s.quelle === 'kataster' ? 1 : 0) - (b.s.quelle === 'kataster' ? 1 : 0) || a.s.name.length - b.s.name.length)
    .slice(0, max)
    .map((x) => x.s)
}

// Der englische Name, über den die Eingabe den Stoff gefunden hat (für den Hinweis in der Vorschlagsliste)
export function englischerName(eingabe: string, s: StoffVorschlag): string | undefined {
  const e = normal(eingabe)
  if (!e || !s.en?.length) return undefined
  if ([s.name, ...s.kuerzel].some((n) => normal(n).startsWith(e))) return undefined
  return s.en.find((n) => normal(n).startsWith(e)) ?? s.en.find((n) => n.split(/[\s\-,()]+/).some((w) => w && normal(w).startsWith(e))) ?? s.en.find((n) => normal(n).includes(e))
}

// Welcher Name des Stoffs zur Eingabe passt: die Abkürzung, wenn man sie tippt (DIP → DIPEA), sonst der Name. So wird
// gespeichert, was man in der Vorschlagsliste sieht.
export function passenderName(eingabe: string, s: StoffVorschlag): string {
  const e = normal(eingabe)
  const genau = [s.name, ...s.kuerzel].find((n) => normal(n) === e)
  if (genau) return genau
  if (normal(s.name).startsWith(e)) return s.name
  return s.kuerzel.find((k) => normal(k).startsWith(e)) ?? s.name
}

// Ein Stoff aus der Tabelle in Stoffliste und Kataster (P4, Hinweis beim Darüberfahren): gleiche CAS oder genau
// derselbe Name (auch ein Kürzel); liste ist der Eintrag mit Formel und Molmasse, lager alle Fundorte im Kataster
// Verzeichnis je Stoffliste (einmal gebaut, solange es dieselbe Liste ist): seit 08.11.2026 kommen alle Bestandslisten
// dazu (rund 3000 Einträge), und imBestand läuft beim Zeichnen für jede Zeile der Tabelle
const verzeichnisse = new WeakMap<StoffVorschlag[], { nachCas: Map<string, StoffVorschlag[]>; nachName: Map<string, StoffVorschlag[]>; stelle: Map<StoffVorschlag, number> }>()
function verzeichnis(stoffe: StoffVorschlag[]) {
  let v = verzeichnisse.get(stoffe)
  if (v) return v
  const nachCas = new Map<string, StoffVorschlag[]>()
  const nachName = new Map<string, StoffVorschlag[]>()
  const stelle = new Map<StoffVorschlag, number>()
  const dazu = (m: Map<string, StoffVorschlag[]>, k: string, s: StoffVorschlag) => {
    if (!k) return
    const l = m.get(k)
    if (l) {
      if (!l.includes(s)) l.push(s)
    } else m.set(k, [s])
  }
  stoffe.forEach((s, i) => {
    stelle.set(s, i)
    if (s.cas) dazu(nachCas, normal(s.cas), s)
    for (const x of [s.name, ...s.kuerzel]) dazu(nachName, normal(x), s)
  })
  v = { nachCas, nachName, stelle }
  verzeichnisse.set(stoffe, v)
  return v
}

export function imBestand(name: string, cas: string, stoffe: StoffVorschlag[]): { liste?: StoffVorschlag; lager: StoffVorschlag[] } {
  const n = normal(name)
  const c = normal(cas)
  const v = verzeichnis(stoffe)
  const direkt = new Set<StoffVorschlag>([...(c ? (v.nachCas.get(c) ?? []) : []), ...(n ? (v.nachName.get(n) ?? []) : [])])
  // derselbe Stoff in einer zweiten Box steht im Kataster unter seinem eigenen Namen: über die CAS des Treffers dazu
  const treffer = new Set(direkt)
  for (const s of direkt) if (s.cas) for (const x of v.nachCas.get(normal(s.cas)) ?? []) treffer.add(x)
  // in der Reihenfolge der Liste, wie vorher
  const liste = [...treffer].sort((a, b) => (v.stelle.get(a) ?? 0) - (v.stelle.get(b) ?? 0))
  return { liste: liste.find((s) => s.formel) ?? liste[0], lager: liste.filter((s) => s.ort) }
}

// kurzer Lagerort für die Marke im Vorschlag: der Platz, bei einer anderen Liste als dem eigenen Kataster mit deren
// Kürzel („2-107 KS · HU“), damit ein Platz der HU-Liste nicht wie ein eigener aussieht (Prüfung vom 08.11.2026)
export function ortKurz(ort: string): string {
  const teile = ort.split(' · ')
  const letzte = teile[teile.length - 1]
  if (teile.length > 1 && /-(?:Liste|Bestand)$/.test(letzte)) return `${teile[0]} · ${letzte.replace(/-(?:Liste|Bestand)$/, '')}`
  if (teile.length === 1 && /-(?:Liste|Bestand)$/.test(letzte)) return letzte.replace(/-(?:Liste|Bestand)$/, '')
  return teile[0]
}

// GHS-Piktogramme mit ihrer Bedeutung (Bezeichnungen nach der CLP-Verordnung, kurz)
export const GHS_NAMEN: Record<string, string> = {
  GHS01: 'Explosiv',
  GHS02: 'Entzündbar',
  GHS03: 'Brandfördernd',
  GHS04: 'Gas unter Druck',
  GHS05: 'Ätzend',
  GHS06: 'Giftig',
  GHS07: 'Reizend, gesundheitsschädlich',
  GHS08: 'Gesundheitsgefahr',
  GHS09: 'Umweltgefährlich'
}

// Codes aus dem Text der Spalte Gefahrensymbole, ohne Doppelte, in Nummernfolge
export function ghsCodes(text: string): string[] {
  return [...new Set([...text.matchAll(/GHS\s*0?([1-9])\b/gi)].map((m) => `GHS0${m[1]}`))].sort()
}
