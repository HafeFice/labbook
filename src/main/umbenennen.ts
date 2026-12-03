// Laborbuchnummer ändern: Ordner, Notiz, Nummer im Kopf, Produkt-IDs (ST240-A → ST205-A) mit ihren Verweisen unter
// Daten und die Überschrift im Text. Dateinamen unter Dateien\ bleiben, wie sie sind (Verweise darauf gehen weiter).
// Die alte Nummer kommt nach nr_frueher, damit Rohdaten, die nach ihr benannt sind, weiter gefunden werden.
import { existsSync, promises as fsp } from 'node:fs'
import { basename, join } from 'node:path'
import type { Aenderung, Stempel } from '../shared/typen'
import { aendereKopf, kopfWerte, setzeNotiz, zerlegeNotiz } from './kopfAendern.ts'
import { schreibeSicher } from './sicherSchreiben.ts'
import { t } from '../shared/sprache.ts'

type Roh = Record<string, unknown>
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const regexText = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// ST240 → ST205, ST240-A → ST205-A, ST240_1 → ST205_1 (eigene Ansatznummer, seit 10.11.2026); andere IDs (auch ST2401) bleiben
export function umbenannteId(id: string, alt: string, neu: string): string {
  const g = id.toUpperCase()
  const a = alt.toUpperCase()
  if (g === a) return neu
  return g.startsWith(a) && '-_.'.includes(g.charAt(a.length)) ? neu + id.slice(alt.length) : id
}

// Ganzer Text der Notiz mit neuer Nummer
export function umbenannterText(text: string, alt: string, neu: string): string {
  const notiz = zerlegeNotiz(text)
  const w = kopfWerte(notiz.kopf)
  const aenderungen: Aenderung[] = [{ art: 'setze', pfad: ['nr'], wert: neu }]
  const frueher = (Array.isArray(w.nr_frueher) ? w.nr_frueher.map(String) : []).filter((x) => x.toLowerCase() !== neu.toLowerCase())
  if (!frueher.some((x) => x.toLowerCase() === alt.toLowerCase())) frueher.push(alt)
  aenderungen.push({ art: 'setze', pfad: ['nr_frueher'], wert: frueher })
  liste(w.ansaetze).forEach((a, i) => {
    if (typeof a.nummer === 'string') {
      const nn = umbenannteId(a.nummer, alt, neu)
      if (nn !== a.nummer) aenderungen.push({ art: 'setze', pfad: ['ansaetze', i, 'nummer'], wert: nn })
    }
    liste(a.produkte).forEach((p, j) => {
      const id = String(p.id ?? '')
      const n = umbenannteId(id, alt, neu)
      if (n !== id) aenderungen.push({ art: 'setze', pfad: ['ansaetze', i, 'produkte', j, 'id'], wert: n })
    })
  })
  liste(w.daten).forEach((d, i) => {
    if (typeof d.zu === 'string') {
      const n = umbenannteId(d.zu, alt, neu)
      if (n !== d.zu) aenderungen.push({ art: 'setze', pfad: ['daten', i, 'zu'], wert: n })
    } else if (Array.isArray(d.zu)) {
      const n = d.zu.map((x) => (typeof x === 'string' ? umbenannteId(x, alt, neu) : x))
      if (n.some((x, k) => x !== (d.zu as unknown[])[k])) aenderungen.push({ art: 'setze', pfad: ['daten', i, 'zu'], wert: n })
    }
  })
  const kopf = aendereKopf(notiz.kopf, aenderungen, true)
  // Überschrift „# ST240 · …“ im Text (die erste, die mit der Nummer beginnt)
  const rest = notiz.rest.replace(new RegExp(`^(#[ \\t]+)${regexText(alt)}(?=[ \\t]|\\r?$)`, 'mi'), (_m, anfang: string) => anfang + neu)
  return setzeNotiz({ ...notiz, rest }, kopf)
}

// Windows gibt Ordner kurz nicht frei, wenn die Nextcloud oder der Virenscanner gerade hineinschaut: etwas warten
async function geduldig(von: string, nach: string): Promise<void> {
  for (let versuch = 1; ; versuch++) {
    try {
      await fsp.rename(von, nach)
      return
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && versuch < 6) {
        await new Promise((r) => setTimeout(r, 200 * versuch))
        continue
      }
      throw e
    }
  }
}

// Umbenennen ohne Überschreiben (rename ersetzt unter Windows vorhandene Dateien); nur Groß- und Kleinschreibung
// anders: über einen Zwischennamen, weil Windows beide Namen für dieselbe Datei hält
async function benenne(von: string, nach: string, nurSchreibweise: boolean): Promise<void> {
  if (!nurSchreibweise) {
    if (existsSync(nach)) throw new Error(t('{name} gibt es schon.', { name: basename(nach) }))
    return geduldig(von, nach)
  }
  const zwischen = `${von}.umbenennen`
  if (existsSync(zwischen)) throw new Error(t('{name} liegt im Weg.', { name: basename(zwischen) }))
  await geduldig(von, zwischen)
  try {
    await geduldig(zwischen, nach)
  } catch (e) {
    await geduldig(zwischen, von).catch(() => undefined)
    throw e
  }
}

export class UmbenennenFehler extends Error {}

// Ordner, Notiz und Text in dieser Reihenfolge; geht ein Schritt schief, werden die vorigen zurückgenommen.
// stempel: Stand der Notiz, auf den sich neuText bezieht (sonst wird nichts geschrieben)
export async function benenneEintragUm(laborbuch: string, alt: string, neu: string, neuText: string, stempel: Stempel): Promise<void> {
  const nurSchreibweise = alt.toLowerCase() === neu.toLowerCase()
  const altOrdner = join(laborbuch, alt)
  const neuOrdner = join(laborbuch, neu)
  const zurueck: (() => Promise<void>)[] = []
  try {
    await benenne(altOrdner, neuOrdner, nurSchreibweise)
    zurueck.push(() => benenne(neuOrdner, altOrdner, nurSchreibweise))
    const altNotiz = join(neuOrdner, `${alt}.md`)
    const neuNotiz = join(neuOrdner, `${neu}.md`)
    await benenne(altNotiz, neuNotiz, nurSchreibweise)
    zurueck.push(() => benenne(neuNotiz, altNotiz, nurSchreibweise))
    await schreibeSicher(neuNotiz, neuText, stempel)
  } catch (e) {
    let zurueckGenommen = true
    for (const schritt of zurueck.reverse()) {
      try {
        await schritt()
      } catch {
        zurueckGenommen = false
      }
    }
    const code = (e as NodeJS.ErrnoException).code
    const grund =
      code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
        ? t('Windows hat den Ordner nicht freigegeben, vermutlich ist eine Datei darin noch geöffnet (z. B. in ChemDraw, im Explorer oder in Obsidian). Bitte schließen und noch einmal versuchen.')
        : e instanceof Error
          ? e.message
          : String(e)
    throw new UmbenennenFehler(
      zurueckGenommen
        ? t('Nicht umbenannt. {grund}', { grund })
        : t('Umbenennen abgebrochen und nicht ganz zurückgenommen, bitte den Ordner Laborbuch\\{alt} bzw. {neu} ansehen. {grund}', { alt, neu, grund })
    )
  }
}
