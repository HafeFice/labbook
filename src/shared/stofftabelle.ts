// Export der Stoffdatenbank als CSV (Rückmeldung vom 07.11.2026: „Export ist gut“). Exportiert wird, was die Tabelle gerade
// zeigt (Suche, Filter, Grundgerüst). Deutsch: Semikolon und Dezimalkomma wie Excel auf einem deutschen Rechner;
// Englisch: Komma und Dezimalpunkt. Zeilenenden CRLF; das BOM für Excel setzt der Hauptprozess beim Schreiben davor.
// Berechnete Spalten heißen „(berechnet)“; Einträge, die in der Bilanz fehlen, stehen in einer eigenen Spalte.
import { sprache, t } from './sprache.ts'

export type CsvStoff = {
  name: string
  formel: string
  mw: number | null // berechnet aus der Summenformel
  smiles: string
  hergestellt: string[]
  eingesetzt: string[]
  uebrigMg: number | null // berechnet: hergestellt minus eingesetzt
  uebrigMmol: number | null
  offen: string[] // Einträge ohne Menge oder ohne passende Zeile (die Bilanz ist dann unvollständig)
  lager: string[] // eigene Lagerorte, je „Ort (Menge)“
  kataster: string[]
}

export function stoffeCsv(zeilen: CsvStoff[]): string {
  const de = sprache() === 'de'
  const trenner = de ? ';' : ','
  // Text: führendes =, +, -, @ würde Excel als Formel lesen, daher mit Hochkomma davor; Trenner, Anführungszeichen und
  // Zeilenumbrüche in Anführungszeichen
  const text = (s: string) => {
    const x = /^[=+\-@\t\r]/.test(s) ? "'" + s : s
    return /["\r\n]/.test(x) || x.includes(trenner) ? `"${x.replace(/"/g, '""')}"` : x
  }
  const zahl = (x: number | null, stellen: number) => (x === null || !Number.isFinite(x) ? '' : de ? x.toFixed(stellen).replace('.', ',') : x.toFixed(stellen))
  const kopf = [
    t('Name'),
    t('Summenformel'),
    t('M (berechnet) [g/mol]'),
    'SMILES',
    t('hergestellt in'),
    t('eingesetzt in'),
    t('übrig (berechnet) [mg]'),
    t('übrig (berechnet) [mmol]'),
    t('in der Bilanz nicht mitgerechnet'),
    t('Lagerorte'),
    t('Kataster')
  ]
  const liste = (x: string[]) => text(x.join(', '))
  const zeile = (z: CsvStoff) =>
    [text(z.name), text(z.formel), zahl(z.mw, 2), text(z.smiles), liste(z.hergestellt), liste(z.eingesetzt), zahl(z.uebrigMg, 1), zahl(z.uebrigMmol, 3), liste(z.offen), text(z.lager.join(' | ')), text(z.kataster.join(' | '))].join(trenner)
  return [kopf.map(text).join(trenner), ...zeilen.map(zeile)].join('\r\n') + '\r\n'
}
