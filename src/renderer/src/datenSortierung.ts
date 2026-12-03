// Datentabelle eines Eintrags sortieren (Wunsch vom 04.11.2026: „hier würd ich gerne nach Datum sortieren“).
// Klick auf einen Spaltenkopf: aufsteigend, noch einmal: absteigend, beim dritten Mal wieder die Reihenfolge der Liste.
// Leere Felder stehen immer unten. Zahlen in Namen zählen als Zahlen (ST-302_2 vor ST-302_10).

export type DatenSpalte = 'art' | 'datei' | 'zu' | 'notiz' | 'datum'
export type Sortierung = { spalte: DatenSpalte; ab: boolean } | null // ab: absteigend

const SPALTEN: DatenSpalte[] = ['art', 'datei', 'zu', 'notiz', 'datum']

const vergleiche = (a: string, b: string) => a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' })

// wert: was in der Spalte steht; neben: zweiter Schlüssel bei Gleichstand (z. B. die genaue Zeit der Datei)
export function sortiert<T>(zeilen: T[], s: Sortierung, wert: (z: T, spalte: DatenSpalte) => string, neben: (z: T) => string = () => ''): T[] {
  if (!s) return zeilen
  const v = zeilen.map((z, i) => ({ z, i, w: wert(z, s.spalte).trim(), n: neben(z) }))
  v.sort((a, b) => {
    if (!a.w !== !b.w) return a.w ? -1 : 1
    const r = vergleiche(a.w, b.w) || vergleiche(a.n, b.n)
    return (s.ab ? -r : r) || a.i - b.i
  })
  return v.map((x) => x.z)
}

export function naechsteSortierung(s: Sortierung, spalte: DatenSpalte): Sortierung {
  if (!s || s.spalte !== spalte) return { spalte, ab: false }
  return s.ab ? null : { spalte, ab: true }
}

// gemerkt je Rechner (gilt für alle Einträge)
const SPEICHER = 'laborbuch-daten-sortierung'
export function gemerkteSortierung(): Sortierung {
  try {
    const s = JSON.parse(localStorage.getItem(SPEICHER) ?? 'null') as { spalte?: unknown; ab?: unknown } | null
    return s && SPALTEN.includes(s.spalte as DatenSpalte) ? { spalte: s.spalte as DatenSpalte, ab: s.ab === true } : null
  } catch {
    return null
  }
}
export function merkeSortierung(s: Sortierung): void {
  try {
    if (s) localStorage.setItem(SPEICHER, JSON.stringify(s))
    else localStorage.removeItem(SPEICHER)
  } catch {
    /* dann nur bis zum Neuladen */
  }
}
