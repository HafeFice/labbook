// Speichern mit Schutz gegen Änderungen von anderer Seite (Schreibregel 1 im Datenformat). Die Oberfläche
// schickt den Stempel der geladenen Fassung und die Liste der Änderungen. Wurde die Datei inzwischen geändert
// (anderer Rechner über die Nextcloud, Obsidian), werden die Änderungen auf die neue Fassung angewendet,
// solange dort niemand dieselben Felder oder Zeilen geändert hat. Sonst wird nichts geschrieben und die
// Konflikte gehen zurück an die Oberfläche.
import { findeKonflikte } from '../shared/aenderungen.ts'
import { beschreibungAus, ersetzeBeschreibung, gleicheBeschreibung } from '../shared/beschreibung.ts'
import { istFormat2 } from '../shared/pruefeEintrag.ts'
import { fuegeKarteEin, markiereKarte } from '../shared/karten.ts'
import { fuehreZusammen } from '../shared/zusammenfuehren.ts'
import type { Aenderung, Konflikt, Stempel } from '../shared/typen'
import { aendereKopf, kopfWerte, KopfFehler, setzeNotiz, zerlegeNotiz } from './kopfAendern.ts'
import { DateiGeaendertFehler, gleicherInhalt, leseMitStempel, schreibeSicher } from './sicherSchreiben.ts'
import { t } from '../shared/sprache.ts'

export type Geladen = { text: string; stempel: Stempel }

export type SpeicherErgebnis = { ok: true; geladen: Geladen; zusammengefuehrt: boolean } | { ok: false; konflikte: Konflikt[]; jetzt: Geladen }

async function leseJetzt(pfad: string): Promise<Geladen> {
  try {
    return await leseMitStempel(pfad)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new DateiGeaendertFehler(pfad, null)
    throw e
  }
}

// geladen ist die Fassung, auf die sich die Änderungen beziehen (Text und Stempel beim Laden)
export async function speichereAenderungen(pfad: string, geladen: Geladen, aenderungen: Aenderung[]): Promise<SpeicherErgebnis> {
  if (aenderungen.length === 0) return { ok: true, geladen, zusammengefuehrt: false }
  const vorher = kopfWerte(zerlegeNotiz(geladen.text).kopf)
  if (!istFormat2(vorher)) throw new KopfFehler(t('Dieser Eintrag ist noch im alten Format. Er lässt sich erst nach der Umstellung auf Format 2 bearbeiten.'))
  for (let versuch = 1; ; versuch++) {
    const jetzt = await leseJetzt(pfad)
    const notiz = zerlegeNotiz(jetzt.text)
    let zusammengefuehrt = false
    if (!gleicherInhalt(jetzt.stempel, geladen.stempel)) {
      const werteJetzt = kopfWerte(notiz.kopf)
      if (!istFormat2(werteJetzt)) throw new KopfFehler(t('Der Eintrag ist inzwischen nicht mehr im Format 2. Nichts geschrieben.'))
      const konflikte = findeKonflikte(vorher, werteJetzt, aenderungen)
      if (konflikte.length) return { ok: false, konflikte, jetzt }
      zusammengefuehrt = true
    }
    const neu = setzeNotiz(notiz, aendereKopf(notiz.kopf, aenderungen))
    if (neu === jetzt.text) return { ok: true, geladen: jetzt, zusammengefuehrt }
    try {
      return { ok: true, geladen: { text: neu, stempel: await schreibeSicher(pfad, neu, jetzt.stempel) }, zusammengefuehrt }
    } catch (e) {
      // zwischen Lesen und Schreiben kam noch eine Fassung an: noch einmal von vorn
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
}

// Karte von Claude ans Ende von ## Claude; geht auch bei Einträgen im alten Format, weil nur der Text wächst.
// Kam zwischen Lesen und Schreiben eine neue Fassung an, wird die Karte dort angehängt.
export async function haengeKarteAn(pfad: string, karte: string): Promise<Geladen> {
  for (let versuch = 1; ; versuch++) {
    const jetzt = await leseJetzt(pfad)
    const neu = fuegeKarteEin(jetzt.text, karte)
    try {
      return { text: neu, stempel: await schreibeSicher(pfad, neu, jetzt.stempel) }
    } catch (e) {
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
}

// Karte als überholt kennzeichnen (shared/karten.ts markiereKarte); wie beim Anhängen mit neuem Versuch, wenn
// inzwischen eine neue Fassung ankam
export async function vermerkeKarte(pfad: string, titel: string, vermerk: string): Promise<'ok' | 'fehlt' | 'schon'> {
  for (let versuch = 1; ; versuch++) {
    const jetzt = await leseJetzt(pfad)
    const neu = markiereKarte(jetzt.text, titel, vermerk)
    if (neu === 'fehlt' || neu === 'schon') return neu
    try {
      await schreibeSicher(pfad, neu, jetzt.stempel)
      return 'ok'
    } catch (e) {
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
}

export type TextErgebnis = { ok: true; geladen: Geladen; zusammengefuehrt: boolean } | { ok: false; jetzt: Geladen; jetztText: string }

// Beschreibung (Text ohne Titel und feste Abschnitte) ersetzen. alt ist der Text, wie er beim Bearbeiten im Feld
// stand. Steht in der Datei inzwischen etwas anderes, werden beide Fassungen je Zeile zusammengeführt; geht das
// nicht (dieselbe Stelle geändert), wird nichts geschrieben und der jetzige Text kommt zurück.
// Änderungen anderswo an Feldern oder festen Abschnitten bleiben erhalten.
export async function speichereBeschreibung(pfad: string, stempel: Stempel, alt: string, neu: string): Promise<TextErgebnis> {
  for (let versuch = 1; ; versuch++) {
    const jetzt = await leseJetzt(pfad)
    const notiz = zerlegeNotiz(jetzt.text)
    if (!istFormat2(kopfWerte(notiz.kopf))) throw new KopfFehler(t('Dieser Eintrag ist noch im alten Format. Er lässt sich erst nach der Umstellung auf Format 2 bearbeiten.'))
    const zusammengefuehrt = !gleicherInhalt(jetzt.stempel, stempel)
    const schluss = /^---[ \t]*(?:\r?\n|$)/.exec(notiz.rest)?.[0] ?? ''
    const text = notiz.rest.slice(schluss.length)
    const istJetzt = beschreibungAus(text)
    let ziel = neu
    if (!gleicheBeschreibung(istJetzt, alt)) {
      if (gleicheBeschreibung(istJetzt, neu)) return { ok: true, geladen: jetzt, zusammengefuehrt }
      const beide = fuehreZusammen(alt.trim(), neu.trim(), istJetzt.trim())
      if (beide === null) return { ok: false, jetzt, jetztText: istJetzt }
      ziel = beide
    }
    const neuText = setzeNotiz({ ...notiz, rest: schluss + ersetzeBeschreibung(text, ziel) }, notiz.kopf)
    if (neuText === jetzt.text) return { ok: true, geladen: jetzt, zusammengefuehrt }
    try {
      return { ok: true, geladen: { text: neuText, stempel: await schreibeSicher(pfad, neuText, jetzt.stempel) }, zusammengefuehrt }
    } catch (e) {
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
}
