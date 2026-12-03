// Suche im Stammbaum (P3, Plan vom 07.11.2026: „ein Suchfeld im Stammbaum: Nummer, Struktur, Bedingungen (z. B.
// ‚HATU‘, ‚Ausbeute > 70 %‘)“). Eine Nummer springt wie bisher zum Eintrag; sonst finden Wörter Einträge, in deren
// Titel, Stoffen oder Bedingungen sie vorkommen (alle Wörter müssen passen), und eine Ausbeute-Bedingung prüft die
// Ausbeuten der Produkte (wie in der Tabelle gerechnet). Die Struktursuche steht in teilstruktur.ts.
import { normal } from './stoffsuche.ts'

type Vergleich = '<' | '>' | '<=' | '>=' | '='
export type StammSuche = { nummer?: string; ausbeute?: { op: Vergleich; wert: number }; woerter: string[] }
export type SuchEintrag = { nr: string; titel: string; stoffe?: string[]; bedingungen?: string; ausbeuten?: number[] }

const OP: Record<string, Vergleich> = { '<': '<', '>': '>', '<=': '<=', '>=': '>=', '≤': '<=', '≥': '>=', '=': '=' }

export function leseStammSuche(eingabe: string): StammSuche | null {
  let rest = eingabe.trim()
  if (!rest) return null
  const nr = /^([A-Za-z]{1,4}\d{2,4})(?:-[A-Za-z0-9]+)?$/.exec(rest.replace(/\s+/g, ''))
  if (nr && /\d/.test(rest)) return { nummer: rest.replace(/\s+/g, '').toUpperCase(), woerter: [] }
  let ausbeute: StammSuche['ausbeute']
  const m = /(?:ausbeute|yield)?\s*(<=|>=|≤|≥|<|>|=)\s*(\d+(?:[.,]\d+)?)\s*%?/i.exec(rest)
  if (m) {
    ausbeute = { op: OP[m[1]], wert: Number(m[2].replace(',', '.')) }
    rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length)
  }
  const woerter = rest
    .split(/[\s,;]+/)
    .map((w) => w.trim())
    .filter((w) => w && !/^(ausbeute|yield|und|and|mit|with|%)$/i.test(w))
  if (!ausbeute && !woerter.length) return null
  return { ...(ausbeute ? { ausbeute } : {}), woerter }
}

function vergleiche(x: number, op: Vergleich, wert: number): boolean {
  return op === '<' ? x < wert : op === '>' ? x > wert : op === '<=' ? x <= wert : op === '>=' ? x >= wert : Math.abs(x - wert) < 0.5
}

export function passtSuche(s: StammSuche, e: SuchEintrag): boolean {
  if (s.nummer) return e.nr.toUpperCase() === s.nummer.split('-')[0]
  if (s.ausbeute && !(e.ausbeuten ?? []).some((x) => vergleiche(x, s.ausbeute!.op, s.ausbeute!.wert))) return false
  const heuhaufen = normal([e.titel, e.bedingungen ?? '', ...(e.stoffe ?? [])].join(' '))
  return s.woerter.every((w) => heuhaufen.includes(normal(w)))
}
