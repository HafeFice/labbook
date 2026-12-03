// Gemeinsames für das Bearbeiten: wie die Bereiche Änderungen melden, wie man sie rückgängig macht und wie
// Pfade für Menschen heißen
import { holeWert, wendeAufWerteAn } from '../../shared/aenderungen'
import type { Aenderung, Pfad } from '../../shared/typen'
import { t } from '../../shared/sprache'

// Speichert sofort; was beschreibt die Änderung für „Rückgängig“ (z. B. "Benzylamin › Äq.")
export type Aendern = (aenderungen: Aenderung[], was: string) => void

// Feld setzen; leer heißt Feld entfernen
export function setzeOderEntferne(pfad: Pfad, wert: unknown): Aenderung {
  return wert === undefined || wert === '' ? { art: 'entferne', pfad } : { art: 'setze', pfad, wert }
}

// Wer einen Wert von Hand ändert, macht ihn zu seinem: die Herkunft (Claude, Etikett, RDKit, Molekülzeichner …) des
// Felds fällt weg. pfad zeigt auf das Feld, felder ist der ganze Kopf.
export function ohneHerkunft(felder: unknown, pfad: Pfad): Aenderung[] {
  const feld = pfad[pfad.length - 1]
  const zeile = pfad.slice(0, -1)
  const h = holeWert(felder, [...zeile, 'herkunft'])
  if (!h || typeof h !== 'object' || typeof feld !== 'string' || !(feld in h)) return []
  return Object.keys(h).length === 1 ? [{ art: 'entferne', pfad: [...zeile, 'herkunft'] }] : [{ art: 'entferne', pfad: [...zeile, 'herkunft', feld] }]
}

function umkehrungEinzeln(felder: Record<string, unknown>, a: Aenderung): Aenderung[] | null {
  if (a.art === 'haengeAn') {
    const l = holeWert(felder, a.pfad)
    return [Array.isArray(l) ? { art: 'entferne', pfad: [...a.pfad, l.length] } : { art: 'entferne', pfad: a.pfad }]
  }
  // eine entfernte Zeile ließe sich nur am Ende wieder anhängen, nicht an ihrer alten Stelle
  if (a.art === 'entferne' && typeof a.pfad[a.pfad.length - 1] === 'number') return null
  const alt = holeWert(felder, a.pfad)
  return [alt === undefined ? { art: 'entferne', pfad: a.pfad } : { art: 'setze', pfad: a.pfad, wert: structuredClone(alt) }]
}

// Änderungen, die den Stand vor aenderungen wiederherstellen; null, wenn das nicht geht
export function umkehrung(felder: Record<string, unknown>, aenderungen: Aenderung[]): Aenderung[] | null {
  let f = felder
  const schritte: Aenderung[][] = []
  for (const a of aenderungen) {
    const u = umkehrungEinzeln(f, a)
    if (!u) return null
    schritte.push(u)
    f = wendeAufWerteAn(f, [a])
  }
  return schritte.reverse().flat()
}

const FELDNAMEN: Record<string, string> = {
  titel: 'Titel',
  datum: 'Datum',
  projekt: 'Projekt',
  bedingungen: 'Bedingungen',
  name: 'Name',
  rolle: 'Rolle',
  bezug: 'Bezug',
  aequiv: 'Äq.',
  mw: 'M [g/mol]',
  dichte: 'Dichte [g/mL]',
  konz_M: 'c [M]',
  menge_mg: 'm [mg]',
  menge_g: 'm [g]',
  volumen_uL: 'V [µL]',
  volumen_mL: 'V [mL]',
  stoffmenge_umol: 'n [µmol]',
  stoffmenge_mmol: 'n [mmol]',
  stoffmenge_mol: 'n [mol]',
  status: 'Status',
  ausbeute_mg: 'Ausbeute [mg]',
  ausbeute_g: 'Ausbeute [g]',
  ausbeute_prozent: 'Ausbeute [%]',
  reinheit: 'Reinheit',
  stoffe: 'Stoffe',
  produkte: 'Produkte',
  daten: 'Daten'
}

// z. B. ['ansaetze', 0, 'stoffe', 1, 'aequiv'] → "Ansatz A › Benzylamin › Äq."
export function pfadText(felder: unknown, pfad: Pfad): string {
  const teile: string[] = []
  pfad.forEach((p, i) => {
    if (typeof p === 'number') {
      const zeile = holeWert(felder, pfad.slice(0, i + 1)) as Record<string, unknown> | undefined
      if (pfad[i - 1] === 'ansaetze') teile.push(t('Ansatz {id}', { id: String(zeile?.id ?? i + 1) }))
      else teile.push(String(zeile?.name || zeile?.id || t('Zeile {n}', { n: p + 1 })))
    } else if (p !== 'ansaetze' && typeof pfad[i + 1] !== 'number') {
      teile.push(FELDNAMEN[p] ? t(FELDNAMEN[p]) : p)
    }
  })
  return teile.join(' › ')
}

// Steht der Cursor gerade in einem Eingabefeld? Ketchers verstecktes Feld für die Zwischenablage zählt nicht.
export function schreibtGerade(): boolean {
  const el = document.activeElement as HTMLElement | null
  if (!el || el.hasAttribute('data-cliparea')) return false
  if (el.tagName === 'INPUT') return !['button', 'submit', 'reset', 'checkbox', 'radio'].includes((el as HTMLInputElement).type)
  return el.tagName === 'TEXTAREA' || el.isContentEditable
}

export function wertText(v: unknown): string {
  if (v === undefined) return t('(nicht vorhanden)')
  if (v === null || v === '') return t('(leer)')
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    return Array.isArray(v) ? t('{n} Zeilen', { n: v.length }) : String(o.name ?? o.id ?? t('Zeile'))
  }
  return String(v)
}
