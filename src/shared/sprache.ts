// Sprache der Oberfläche (Wunsch: die ganze App auch auf Englisch, in der Einrichtung umschaltbar). Der
// deutsche Text ist zugleich der Schlüssel: t('Speichern') gibt im englischen Modus den Eintrag aus dem Wörterbuch
// (uebersetzung/), sonst den deutschen Text; fehlt eine Übersetzung, bleibt es Deutsch. Platzhalter stehen in
// geschweiften Klammern: t('Frag Claude zu {nr} …', { nr }). Gilt je Prozess (Hauptprozess und jedes Fenster setzen
// die Sprache beim Start); umgeschaltet wird mit Neuladen der Fenster.
// Nicht übersetzt werden Daten (Rollen, Feldnamen, Einträge), Anweisungen an Claude und Meldungen nur für Entwickler.
import { EN } from './uebersetzung/index.ts'

export type Sprache = 'de' | 'en'
export const SPRACHEN: { wert: Sprache; name: string }[] = [
  { wert: 'de', name: 'Deutsch' },
  { wert: 'en', name: 'English' }
]

let aktuell: Sprache = 'de'

export function setzeSprache(s: unknown): void {
  aktuell = s === 'en' ? 'en' : 'de'
}

export function sprache(): Sprache {
  return aktuell
}

// Sprache aus einer Angabe wie "de-DE" oder "en-US" (Vorgabe für einen neuen Rechner: die des Systems)
export function spracheAus(locale: string | undefined): Sprache {
  return /^de\b/i.test(locale ?? '') ? 'de' : 'en'
}

// Name der App in der Sprache der Oberfläche (Wunsch vom 17.11.2026: englisch „Labbook“). Nur was man liest;
// Programmdatei, Verknüpfung und der Ordner „Laborbuch“ heißen in beiden Sprachen gleich.
export function appName(): string {
  return sprache() === 'en' ? 'Labbook' : 'Laborbuch'
}

export function t(de: string, werte?: Record<string, string | number>): string {
  const s = aktuell === 'en' ? (EN[de] ?? de) : de
  return werte ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in werte ? String(werte[k]) : m)) : s
}
