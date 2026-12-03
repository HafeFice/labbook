// mit Endung, weil handy/web/daten.ts diese Datei auch in Node lädt (test/handyDaten.test.ts)
import { sprache } from '../../shared/sprache.ts'

export function heute(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// nur zur Anzeige: in der englischen Oberfläche bleibt das Datum ISO (JJJJ-MM-TT)
export function datumDe(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  if (m && sprache() === 'en') return `${m[1]}-${m[2]}-${m[3]}`
  return m ? `${m[3]}.${m[2]}.${m[1]}` : d
}

// Zahlen aus den Feldern: Punkt oder Komma als Dezimaltrenner
export function zahl(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// Dezimaltrenner der Oberfläche: Komma auf Deutsch, Punkt auf Englisch (die Felder verstehen beides)
export function dezimal(text: string): string {
  return sprache() === 'en' ? text : text.replace('.', ',')
}

// Eingetragene Zahlen: Dezimaltrenner der Oberfläche (shared/zahlformat.ts, auch im Export benutzt)
export { zahlAnzeige, zahlSpeichern, zahlenImText } from '../../shared/zahlformat.ts'

// Zahl mit festen Stellen für die Anzeige (der Name stammt aus der Zeit, als es nur Deutsch gab)
export function deutsch(n: number, stellen: number): string {
  return dezimal(n.toFixed(stellen))
}

// Berechnete Werte mit so vielen Stellen, wie im Labor üblich
export function rund(n: number): string {
  const a = Math.abs(n)
  return deutsch(n, a === 0 ? 0 : a < 1 ? 3 : a < 10 ? 2 : a < 1000 ? 1 : 0)
}

// eine Nachkommastelle mehr als rund(), für das offene Eingabefeld (Rückmeldung vom 13.11.2026: „wenn man drauf klickt noch
// 1 bis 2 Nachkommazeichen mehr sieht … eins reicht wahrscheinlich schon aus“)
export function rundGenauer(n: number): string {
  const a = Math.abs(n)
  return deutsch(n, a === 0 ? 0 : a < 1 ? 4 : a < 10 ? 3 : a < 1000 ? 2 : 1)
}
