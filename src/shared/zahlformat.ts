// Dezimaltrenner der Oberfläche für Zahlen, die als Text dastehen (eingetragene Werte, Export, Vorschläge): Komma auf
// Deutsch, Punkt auf Englisch. Nur Dezimalzahlen werden angefasst, Datumsangaben (12.11.2026), Versionen (0.91.2) und
// alles andere bleiben, wie sie sind; gerundet wird nichts. Die Dateien selbst schreiben Zahlen mit Punkt.
import { sprache } from './sprache.ts'

// einfache Dezimalzahl als ganzes Feld (eingetragener Wert)
const DEZIMALZAHL = /^\s*[-+−]?\d+[.,]\d+\s*$/
export function zahlAnzeige(text: string | undefined): string {
  if (text === undefined) return ''
  return DEZIMALZAHL.test(text) ? text.replace(/[.,]/, sprache() === 'en' ? '.' : ',') : text
}

// Getippte Zahl zum Speichern: Komma oder Punkt, gespeichert wird mit Punkt
export function zahlSpeichern(text: string): string {
  return DEZIMALZAHL.test(text) ? text.trim().replace(',', '.').replace('−', '-') : text
}

// Dezimalzahlen in einem längeren Text (z. B. „4.09 mmol“, „122.12 g/mol“); keine Ziffernfolgen mit mehreren Punkten
export function zahlenImText(text: string): string {
  if (sprache() === 'en') return text.replace(/(?<![\d.,])(\d+),(\d+)(?![\d.,])/g, '$1.$2')
  return text.replace(/(?<![\d.,])(\d+)\.(\d+)(?![\d.,])/g, '$1,$2')
}
