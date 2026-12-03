// Gilt ein Modul für alle Ansätze gemeinsam oder je Ansatz? (Wunsch vom 18.11.2026: sichtbar machen und umschalten,
// Konflikte beim Umschalten mit Rückfrage.) Gespeichert im Kopf unter geltung: { "<Modul>": "je" | "alle" }; ohne Angabe
// gilt die Vorgabe (Beschreibung und Bilder je Ansatz, die übrigen für alle). Je Ansatz liegen die Inhalte des ersten
// Ansatzes im Kopf (die erste Beschreibung im Text der Notiz), die der weiteren am Ansatz (ansaetze[i].<Feld>). So
// bleibt beim Umschalten der Inhalt von Ansatz A, wo er ist; was die anderen Ansätze hatten, bleibt gespeichert.
import type { Aenderung } from './typen'
import { feldVon } from './bausteine.ts'

type Roh = Record<string, unknown>
export type Geltung = 'je' | 'alle'
export type Wahl = 'nurA' | 'zusammen' | 'lassen' | 'kopieren'

// Module mit Schalter und ihre Felder (Kopien „name:n“ mit Feldern „feld_n“)
const FELDER: Record<string, readonly string[]> = {
  beschreibung: ['beschreibung'],
  bilder: [],
  literatur: ['literatur'],
  stoppuhr: ['stoppuhr', 'stoppuhren'],
  material: ['material']
}
const VORGABE_JE = new Set(['beschreibung', 'bilder'])
// immer je Ansatz, ohne Schalter: die Reaktion und die Teile der Peptidsynthese
const IMMER_JE = new Set(['reaktion', 'schema', 'stoffe', 'stufen', 'stufenkarte', 'peptidplan', 'peptidprodukt'])
// Inhalte, die sich zusammenführen lassen (Texte untereinander, Listen hintereinander)
const ZUSAMMEN = new Set(['beschreibung', 'literatur', 'material'])

const basis = (id: string) => id.split(':')[0]
const nummer = (id: string) => Number(id.split(':')[1] ?? 1) || 1
function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

export function schaltbar(id: string): boolean {
  return basis(id) in FELDER
}
export function immerJe(id: string): boolean {
  return IMMER_JE.has(basis(id))
}
export function geltungVon(felder: Roh, id: string): Geltung {
  if (IMMER_JE.has(basis(id))) return 'je'
  const g = felder.geltung && typeof felder.geltung === 'object' ? (felder.geltung as Roh)[id] : undefined
  if (g === 'je' || g === 'alle') return g
  return VORGABE_JE.has(basis(id)) ? 'je' : 'alle'
}
export function zusammenfuehrbar(id: string): boolean {
  return ZUSAMMEN.has(basis(id))
}

// Felder eines Moduls (ohne die erste Beschreibung des ersten Ansatzes, die im Text der Notiz steht)
export function felderVon(id: string): string[] {
  return (FELDER[basis(id)] ?? []).map((x) => feldVon(x, nummer(id)))
}
// die erste Beschreibung: beim ersten Ansatz der Text der Notiz
const istHauptbeschreibung = (id: string) => id === 'beschreibung'

export function hatInhalt(v: unknown): boolean {
  if (typeof v === 'string') return !!v.trim()
  if (Array.isArray(v)) return v.length > 0
  if (v && typeof v === 'object') return Object.keys(v).length > 0
  return false
}

// Inhalt eines Moduls bei Ansatz i (je Ansatz gespeichert); textA: Beschreibung aus dem Text der Notiz
export function inhaltBei(felder: Roh, id: string, i: number, textA = ''): Roh {
  const quelle = i > 0 ? (liste(felder.ansaetze)[i] ?? {}) : felder
  const aus: Roh = {}
  if (istHauptbeschreibung(id)) {
    const t = i > 0 ? quelle.beschreibung : textA
    if (hatInhalt(t)) aus.beschreibung = t
    return aus
  }
  for (const f of felderVon(id)) if (hatInhalt(quelle[f])) aus[f] = quelle[f]
  return aus
}

// Was beim Umschalten zu fragen ist: nach „für alle“, wenn weitere Ansätze eigene Inhalte haben; nach „je Ansatz“, wenn
// Ansatz A etwas hat und mindestens ein weiterer Ansatz noch nichts. Bilder brauchen nie eine Rückfrage.
export function umschaltFrage(felder: Roh, id: string, textA = ''): { ziel: Geltung; andere: number[]; leere: number[] } | null {
  const ziel: Geltung = geltungVon(felder, id) === 'je' ? 'alle' : 'je'
  if (basis(id) === 'bilder') return null
  const n = liste(felder.ansaetze).length
  const andere: number[] = []
  const leere: number[] = []
  for (let i = 1; i < n; i++) (Object.keys(inhaltBei(felder, id, i, textA)).length ? andere : leere).push(i)
  if (ziel === 'alle') return andere.length ? { ziel, andere, leere } : null
  return Object.keys(inhaltBei(felder, id, 0, textA)).length && leere.length ? { ziel, andere, leere } : null
}

// Änderungen am Kopf beim Umschalten; textNeu: neuer Text der Beschreibung im Text der Notiz (nur beim
// Zusammenführen der ersten Beschreibung). namen: Namen der Ansätze für die Überschriften.
export function umschalten(felder: Roh, id: string, wahl: Wahl, namen: string[], textA = ''): { aenderungen: Aenderung[]; textNeu?: string } {
  const ziel: Geltung = geltungVon(felder, id) === 'je' ? 'alle' : 'je'
  const aenderungen: Aenderung[] = [{ art: 'setze', pfad: ['geltung', id], wert: ziel }]
  const ansaetze = liste(felder.ansaetze)
  let textNeu: string | undefined
  if (ziel === 'alle' && wahl === 'zusammen' && zusammenfuehrbar(id)) {
    const teile = ansaetze.map((_a, i) => inhaltBei(felder, id, i, textA))
    if (basis(id) === 'beschreibung') {
      const feld = istHauptbeschreibung(id) ? 'beschreibung' : felderVon(id)[0]
      const texte = teile.flatMap((x, i) => (typeof x[feld] === 'string' && x[feld].trim() ? [`### ${namen[i] ?? `Ansatz ${i + 1}`}\n\n${(x[feld] as string).trim()}`] : []))
      const zusammen = texte.join('\n\n')
      if (istHauptbeschreibung(id)) textNeu = zusammen
      else aenderungen.push({ art: 'setze', pfad: [feld], wert: zusammen })
      teile.forEach((x, i) => i > 0 && x[feld] !== undefined && aenderungen.push({ art: 'entferne', pfad: ['ansaetze', i, feld] }))
    } else {
      for (const f of felderVon(id)) {
        const gesehen = new Set<string>()
        const alle = teile.flatMap((x) => liste(x[f])).filter((z) => {
          const k = JSON.stringify(z)
          if (gesehen.has(k)) return false
          gesehen.add(k)
          return true
        })
        if (alle.length) aenderungen.push({ art: 'setze', pfad: [f], wert: alle })
        teile.forEach((x, i) => i > 0 && x[f] !== undefined && aenderungen.push({ art: 'entferne', pfad: ['ansaetze', i, f] }))
      }
    }
  }
  if (ziel === 'je' && wahl === 'kopieren') {
    const a = inhaltBei(felder, id, 0, textA)
    for (let i = 1; i < ansaetze.length; i++) {
      if (Object.keys(inhaltBei(felder, id, i, textA)).length) continue // eigene Inhalte bleiben
      for (const [f, w] of Object.entries(a)) aenderungen.push({ art: 'setze', pfad: ['ansaetze', i, f], wert: structuredClone(w) })
    }
  }
  return textNeu !== undefined ? { aenderungen, textNeu } : { aenderungen }
}

// Modul eines Felds (für das Entfernen eines Ansatzes): beschreibung_2 → beschreibung:2, stoppuhren → stoppuhr
export function modulVonFeld(feld: string): string | null {
  const m = /^(beschreibung|literatur|stoppuhren|stoppuhr|material)(?:_([2-9]|[1-9][0-9]))?$/.exec(feld)
  if (!m) return null
  const b = m[1] === 'stoppuhren' ? 'stoppuhr' : m[1]
  if (b === 'beschreibung' && !m[2]) return null // die erste Beschreibung am Ansatz regelt ansatzInhalt.ts
  return m[2] ? `${b}:${m[2]}` : b
}
