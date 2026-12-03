// Was zu einem Ansatz gehört, wenn ein Eintrag mehrere hat (seit 10.11.2026). Rückmeldung vom 09.11.2026: „Neue ‚leere
// Ansätze‘ haben trotzdem Bilder und Beschreibung übernommen“, und auf die Rückfrage: „Alles je Ansatz, aber bei
// Daten macht es keinen Sinn, weil die alle aus einem Ordner kommen.“
//
// Beschreibung: Die des ersten Ansatzes ist der Text der Notiz (wie bisher, auch in Obsidian lesbar); jeder weitere
// Ansatz hat ein eigenes Feld beschreibung am Ansatz. Ansätze lassen sich nicht umsortieren, der erste bleibt also der
// erste, bis er entfernt wird: dann rückt der zweite nach, und seine Beschreibung zieht in den Text der Notiz.
// Bilder: Ein Bild gehört zu dem Ansatz, dessen Buchstabe (id) in bilder[].ansatz steht; ohne Angabe oder mit einem
// Buchstaben, den es nicht mehr gibt, gehört es zum ersten Ansatz. Bei einem einzigen Ansatz sind alle Bilder seine.
// Daten bleiben beim Eintrag.
import type { Aenderung } from './typen'
import { wendeAufWerteAn } from './aenderungen.ts'
import { beschreibungAus, ersetzeBeschreibung } from './beschreibung.ts'
import { idsFuerEinenAnsatz } from './kopie.ts'
import { geltungVon, modulVonFeld } from './geltung.ts'

type Roh = Record<string, unknown>

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

const gross = (x: unknown) => String(x ?? '').trim().toUpperCase()

// Index des Ansatzes, zu dem das Bild gehört (pfad wie in der Bilderliste: Dateien/name.png)
export function ansatzDesBilds(felder: Roh, pfad: string): number {
  const ansaetze = liste(felder.ansaetze)
  if (ansaetze.length < 2) return 0
  const b = liste(felder.bilder).find((x) => x.datei === pfad)
  const id = typeof b?.ansatz === 'string' ? gross(b.ansatz) : ''
  if (!id) return 0
  const i = ansaetze.findIndex((a) => gross(a.id) === id)
  return i < 0 ? 0 : i
}

export function bilderDesAnsatzes<T extends { pfad: string }>(bilder: T[], felder: Roh, i: number): T[] {
  return liste(felder.ansaetze).length < 2 ? bilder : bilder.filter((b) => ansatzDesBilds(felder, b.pfad) === i)
}

// Bild dem Ansatz i zuordnen. Der erste Ansatz braucht keine Angabe; ein Eintrag in bilder, der nur noch den
// Dateinamen trüge, fällt weg. Ohne Änderung: leere Liste.
export function bildZuAnsatz(felder: Roh, pfad: string, i: number): Aenderung[] {
  const ansaetze = liste(felder.ansaetze)
  const id = i > 0 && ansaetze[i] ? String(ansaetze[i].id ?? '').trim() : ''
  const alle = liste(felder.bilder)
  const bisher = alle.find((x) => x.datei === pfad)
  if ((typeof bisher?.ansatz === 'string' ? bisher.ansatz : '') === id) return []
  const neu = bisher
    ? alle.flatMap((x) => {
        if (x !== bisher) return [x]
        const { ansatz: _weg, ...rest } = x
        const mit = id ? { ...rest, ansatz: id } : rest
        return Object.keys(mit).length > 1 ? [mit] : []
      })
    : [...alle, { datei: pfad, ansatz: id }]
  return [neu.length ? { art: 'setze', pfad: ['bilder'], wert: neu } : { art: 'entferne', pfad: ['bilder'] }]
}

// Beschreibung des Ansatzes i; notizText: der Text der Notiz unter dem Kopf
export function ansatzBeschreibung(felder: Roh, i: number, notizText: string): string {
  if (i <= 0) return beschreibungAus(notizText)
  const b = liste(felder.ansaetze)[i]?.beschreibung
  return typeof b === 'string' ? b.replace(/\r\n/g, '\n').trim() : ''
}

// Steht der Dateiname eines Bilds in einem Text (Beschreibung, Karten) oder unter Daten? Solche Bilder bleiben, wenn
// ihr Ansatz geht.
export function bildGenannt(name: string, texte: string[], daten: unknown): boolean {
  return texte.some((x) => x.includes(name)) || (Array.isArray(daten) && JSON.stringify(daten).includes(name))
}

// Änderungen am Kopf, wenn der Ansatz i entfernt wird (mit den Indizes VOR dem Entfernen, das Entfernen zuletzt):
// 1. Bleibt nur ein Ansatz, heißt er wieder wie der Eintrag (idsFuerEinenAnsatz).
// 2. Geht der erste, steht die Beschreibung des zweiten ab jetzt im Text der Notiz (das macht der Aufrufer); sein Feld
//    beschreibung fällt weg.
// 3. Bilder in bilderWeg (sie wandern mit dem Ansatz in den Papierkorb) verlieren ihre Angaben und ihren Platz in der
//    Reihenfolge. Bilder des Ansatzes, die bleiben, verlieren nur die Zuordnung und gehören damit zum ersten Ansatz.
// 4. Der Ansatz selbst.
export function ansatzEntfernenAenderungen(felder: Roh, i: number, bilderWeg: string[]): Aenderung[] {
  const ansaetze = liste(felder.ansaetze)
  const a = ansaetze[i]
  if (!a || ansaetze.length < 2) return []
  const aus: Aenderung[] = []
  if (ansaetze.length === 2) aus.push(...(idsFuerEinenAnsatz(felder, i === 0 ? 1 : 0)?.aenderungen ?? []))
  // die erste Beschreibung je Ansatz: die des zweiten wird der Text der Notiz (das macht der Aufrufer); gilt sie für
  // alle Ansätze (geltung.ts), bleibt der Text der Notiz und das Feld des zweiten stehen
  const beschreibungJe = geltungVon(felder, 'beschreibung') === 'je'
  if (i === 0 && beschreibungJe && ansaetze[1].beschreibung !== undefined) aus.push({ art: 'entferne', pfad: ['ansaetze', 1, 'beschreibung'] })
  // Module je Ansatz (weitere Beschreibungen, Stoppuhr, Literatur, Material, geltung.ts): die des ersten Ansatzes stehen im
  // Kopf; geht er, rücken die des zweiten dorthin nach, seine eigenen fallen weg. Module für alle bleiben, wie sie sind.
  if (i === 0) {
    const zweiter = ansaetze[1]
    const namen = new Set([...Object.keys(felder), ...Object.keys(zweiter)].filter((k) => {
      const m = modulVonFeld(k)
      return !!m && geltungVon(felder, m) === 'je'
    }))
    for (const k of [...namen].sort()) {
      if (zweiter[k] !== undefined) aus.push({ art: 'setze', pfad: [k], wert: zweiter[k] }, { art: 'entferne', pfad: ['ansaetze', 1, k] })
      else if (felder[k] !== undefined) aus.push({ art: 'entferne', pfad: [k] })
    }
  }
  const weg = new Set(bilderWeg)
  const id = gross(a.id)
  const alt = liste(felder.bilder)
  const neu = alt.flatMap((x) => {
    if (typeof x.datei === 'string' && weg.has(x.datei)) return []
    if (typeof x.ansatz !== 'string' || gross(x.ansatz) !== id) return [x]
    const { ansatz: _weg, ...rest } = x
    return Object.keys(rest).length > 1 ? [rest] : []
  })
  if (neu.length !== alt.length || neu.some((x, k) => x !== alt[k])) aus.push(neu.length ? { art: 'setze', pfad: ['bilder'], wert: neu } : { art: 'entferne', pfad: ['bilder'] })
  if (Array.isArray(felder.bildfolge)) {
    const folge = felder.bildfolge.filter((x) => !(typeof x === 'string' && weg.has(x)))
    if (folge.length !== felder.bildfolge.length) aus.push(folge.length ? { art: 'setze', pfad: ['bildfolge'], wert: folge } : { art: 'entferne', pfad: ['bildfolge'] })
  }
  aus.push({ art: 'entferne', pfad: ['ansaetze', i] })
  return aus
}

export type AnsatzAbgang<T> = {
  beschreibung: string // Beschreibung des Ansatzes, sie geht mit
  text: string // Text der Notiz danach: geht der erste Ansatz, steht dort die Beschreibung des zweiten
  bilderWeg: T[] // Bilder des Ansatzes, die mit ihm in den Papierkorb gehen
  bilderBleiben: T[] // Bilder des Ansatzes, die anderswo im Eintrag genannt sind: sie bleiben und gehören zum ersten Ansatz
  verwaist: Roh[] // Zeilen unter daten, die an einem Produkt des Ansatzes hängen; sie bleiben, wie sie sind
  aenderungen: Aenderung[] // Änderungen am Kopf, das Entfernen zuletzt
}

// Was mit dem Ansatz i geht und was bleibt; dieselbe Rechnung für die Rückfrage in der Oberfläche und für das
// Entfernen im Hauptprozess. notizText: Text der Notiz unter dem Kopf; bilder: die Bilderliste des Eintrags.
// Ein Bild bleibt, wenn sein Dateiname nach dem Entfernen noch irgendwo im Eintrag steht (Beschreibung eines anderen
// Ansatzes, Karte, Daten, Schema): sonst fehlte es dort. Die Originalfolie der alten PowerPoint gehört zum Eintrag und
// bleibt immer. Null: den Ansatz gibt es nicht, oder er ist der einzige.
export function ansatzAbgang<T extends { pfad: string; name: string }>(felder: Roh, i: number, notizText: string, bilder: T[]): AnsatzAbgang<T> | null {
  const ansaetze = liste(felder.ansaetze)
  const a = ansaetze[i]
  if (!a || ansaetze.length < 2) return null
  const beschreibung = ansatzBeschreibung(felder, i, notizText)
  const text = i === 0 && geltungVon(felder, 'beschreibung') === 'je' ? ersetzeBeschreibung(notizText, ansatzBeschreibung(felder, 1, notizText)) : notizText
  const danach = wendeAufWerteAn(felder, ansatzEntfernenAenderungen(felder, i, [])) as Roh
  const { bilder: _bilder, bildfolge: _folge, ...ohneBilder } = danach
  const kopf = JSON.stringify(ohneBilder)
  const seine = bilderDesAnsatzes(bilder, felder, i).filter((b) => !/^Originalfolie/i.test(b.name))
  const bleibt = (b: T) => bildGenannt(b.name, [text, kopf], undefined)
  const bilderWeg = seine.filter((b) => !bleibt(b))
  const ids = new Set(liste(a.produkte).map((p) => gross(p.id)).filter(Boolean))
  const verwaist = liste(felder.daten).filter((d) => (Array.isArray(d.zu) ? d.zu : [d.zu]).some((z) => ids.has(gross(z))))
  return { beschreibung, text, bilderWeg, bilderBleiben: seine.filter(bleibt), verwaist, aenderungen: ansatzEntfernenAenderungen(felder, i, bilderWeg.map((b) => b.pfad)) }
}

// Kachel gezogen, während nur die Bilder eines Ansatzes zu sehen sind: Die sichtbaren Bilder tauschen untereinander
// die Plätze, alle anderen behalten ihren. voll: Reihenfolge aller Bilder; neu: die sichtbaren in neuer Reihenfolge.
export function mischeBildfolge(voll: string[], neu: string[]): string[] {
  const sicht = new Set(neu)
  let k = 0
  return voll.map((p) => (sicht.has(p) ? neu[k++] : p))
}
