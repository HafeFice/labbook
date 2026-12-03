// Volltextsuche über alle Einträge: Kopf, Stoffe (Name, CAS, Herkunft), Produkte, Ansatznamen und der Text der
// Notiz (ohne Dateiliste und eingebettete Dateien). Mehrere Wörter müssen alle vorkommen, egal wo im Eintrag.
// Groß-/Kleinschreibung zählt nicht, tiefgestellte Ziffern zählen wie normale (H₂O findet H2O und umgekehrt).
import { readFileSync, statSync } from 'node:fs'
import { eintragsDatei, ladeListe, teileFrontmatter } from './laborbuch.ts'
import type { Fundstelle } from '../shared/typen'
import { sprache, t } from '../shared/sprache.ts'

type Roh = Record<string, unknown>
type Quelle = { wo: string; anzeige: string; such: string; rang: number }

const TIEF = '₀₁₂₃₄₅₆₇₈₉'
const HOCH = '⁰¹²³⁴⁵⁶⁷⁸⁹'

// gleich lang wie die Anzeige, damit Stellen übereinstimmen
function suchform(t: string): string {
  return [...t]
    .map((c) => {
      const i = TIEF.indexOf(c)
      if (i >= 0) return String(i)
      const h = HOCH.indexOf(c)
      if (h >= 0) return String(h)
      const k = c.toLowerCase()
      return k.length === c.length ? k : c
    })
    .join('')
}

// Markdown und HTML weg, was beim Lesen nicht zu sehen ist
function ohneMarkdown(t: string): string {
  return t
    .replace(/!\[\[[^\]]*\]\]/g, ' ')
    .replace(/\[\[([^\]|]*)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<sub>(\d+)<\/sub>/g, (_m, d: string) => [...d].map((c) => TIEF[Number(c)]).join(''))
    .replace(/<\/?[a-z]+[^>]*>/gi, '')
    .replace(/&emsp;|&ensp;|&nbsp;/g, ' ')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/(^|\s)[*_](\S)/g, '$1$2')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[ \t]+/g, ' ')
}

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Roh[]) : [])

function quelle(wo: string, anzeige: string, rang: number): Quelle {
  return { wo, anzeige, such: suchform(anzeige), rang }
}

export function quellenVon(roh: string): Quelle[] {
  const { felder, text: notiz } = teileFrontmatter(roh)
  const q: Quelle[] = []
  q.push(quelle(t('Kopf'), [felder.nr, felder.titel, felder.projekt, felder.datum, felder.bedingungen].map(text).filter(Boolean).join(' · '), 0))
  for (const a of liste(felder.ansaetze)) {
    const ansatz = text(a.name) || t('Ansatz {id}', { id: text(a.id) })
    if (text(a.titel) || text(a.name)) q.push(quelle(ansatz, [text(a.name), text(a.titel)].filter(Boolean).join(' '), 1))
    for (const s of liste(a.stoffe)) {
      const zusatz = [text(s.cas), text(s.quelle) ? t('aus {quelle}', { quelle: text(s.quelle) }) : ''].filter(Boolean).join(', ')
      q.push(quelle(t('Stoff in {ansatz}', { ansatz }), text(s.name) + (zusatz ? ` (${zusatz})` : ''), 1))
    }
    for (const p of liste(a.produkte)) {
      q.push(quelle(t('Produkt'), [text(p.id), text(p.name), text(p.reinheit), text(p.hinweis)].filter(Boolean).join(' · '), 1))
    }
  }
  // alte Einträge (Format 1)
  for (const s of [...liste(felder.edukte), ...liste(felder.produkte)]) q.push(quelle(t('Stoff'), [text(s.id), text(s.name)].filter(Boolean).join(' '), 1))
  // Notiz ohne Titelzeile und ohne Dateiliste, je Abschnitt
  let abschnitt = t('Beschreibung')
  let zeilen: string[] = []
  const fertig = () => {
    const t = ohneMarkdown(zeilen.join('\n')).trim()
    if (t && abschnitt.toLowerCase() !== 'dateien') q.push(quelle(abschnitt, t, abschnitt === 'Claude' ? 3 : 2))
    zeilen = []
  }
  for (const z of notiz.split(/\r?\n/)) {
    const m = /^##\s+(.+?)\s*$/.exec(z)
    if (m) {
      fertig()
      abschnitt = m[1]
    } else if (!/^#\s/.test(z)) zeilen.push(z)
  }
  fertig()
  return q
}

// Ausschnitt um die Fundstelle, an Wortgrenzen
function ausschnitt(q: Quelle, stelle: number, laenge: number): { text: string; von: number; bis: number } {
  const a = Math.max(0, stelle - 40)
  const e = Math.min(q.anzeige.length, stelle + laenge + 60)
  let von = a
  let bis = e
  if (a > 0) von = q.anzeige.indexOf(' ', a) + 1 || a
  if (e < q.anzeige.length) bis = q.anzeige.lastIndexOf(' ', e) > stelle + laenge ? q.anzeige.lastIndexOf(' ', e) : e
  const vorn = von > 0 ? '…' : ''
  const hinten = bis < q.anzeige.length ? '…' : ''
  const t = q.anzeige.slice(von, bis).replace(/\s+/g, ' ')
  // Stelle im verkürzten Text (Leerraum zusammengezogen)
  const davor = q.anzeige.slice(von, stelle).replace(/\s+/g, ' ')
  return { text: vorn + t + hinten, von: vorn.length + davor.length, bis: vorn.length + davor.length + laenge }
}

export function woerter(frage: string): string[] {
  return suchform(frage.trim())
    .split(/\s+/)
    .filter((w) => w.length > 0)
}

export function durchsuche(eintraege: { ordner: string; quellen: Quelle[] }[], frage: string, hoechstens = 60): Fundstelle[] {
  const w = woerter(frage)
  if (!w.length) return []
  const funde: (Fundstelle & { rang: number })[] = []
  for (const e of eintraege) {
    const alles = e.quellen.map((q) => q.such).join('\n')
    if (!w.every((x) => alles.includes(x))) continue
    // gezeigt wird die erste Stelle des längsten Worts in der wichtigsten Quelle
    const haupt = [...w].sort((x, y) => y.length - x.length)[0]
    const q = [...e.quellen].sort((x, y) => x.rang - y.rang).find((x) => x.such.includes(haupt))
    if (!q) continue
    const a = ausschnitt(q, q.such.indexOf(haupt), haupt.length)
    funde.push({ ordner: e.ordner, wo: q.wo, ausschnitt: a.text, markiert: [a.von, a.bis], rang: q.rang })
  }
  return funde
    .sort((x, y) => x.rang - y.rang)
    .slice(0, hoechstens)
    .map(({ rang: _r, ...f }) => f)
}

// Quellen je Eintrag bleiben im Speicher, bis sich die Datei oder die Sprache ändert (die Namen der Stellen sind übersetzt)
const zwischen = new Map<string, { mtime: number; groesse: number; sprache: string; quellen: Quelle[] }>()

export function sucheImLaborbuch(vault: string, frage: string): Fundstelle[] {
  const eintraege: { ordner: string; quellen: Quelle[] }[] = []
  for (const e of ladeListe(vault)) {
    const datei = eintragsDatei(vault, e.ordner)
    if (!datei) continue
    const st = statSync(datei)
    let z = zwischen.get(datei)
    if (!z || z.mtime !== st.mtimeMs || z.groesse !== st.size || z.sprache !== sprache()) {
      z = { mtime: st.mtimeMs, groesse: st.size, sprache: sprache(), quellen: quellenVon(readFileSync(datei, 'utf8')) }
      zwischen.set(datei, z)
    }
    eintraege.push({ ordner: e.ordner, quellen: z.quellen })
  }
  return durchsuche(eintraege, frage)
}
