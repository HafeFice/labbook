// Welcher Ansatz eines Eintrags gerade gezeigt wird, für Karten, Kopf und Seitenleiste gemeinsam (Rückmeldung vom 09.11.2026:
// Ansätze „Im Kopf …, dort soll man auch einen zusätzlichen Ansatz anlegen können. Sobald man das tut, gibt es in der
// Liste Unterpunkte unter dem Laborbucheintrag (ST201 -- ST201 A -- ST201 B)“, Nummer von Claude ersetzt). Gilt, solange die App läuft.
import { useSyncExternalStore } from 'react'

const wahl = new Map<string, number>()
const hoerer = new Set<() => void>()
let stand = 0

export function setzeAnsatz(ordner: string, i: number): void {
  wahl.set(ordner, i)
  stand++
  for (const f of hoerer) f()
}

export function ansatzVon(ordner: string): number {
  return wahl.get(ordner) ?? 0
}

function abo(f: () => void): () => void {
  hoerer.add(f)
  return () => {
    hoerer.delete(f)
  }
}

export function useAnsatzWahl(ordner: string): [number, (i: number) => void] {
  const i = useSyncExternalStore(abo, () => wahl.get(ordner) ?? 0)
  return [i, (n: number) => setzeAnsatz(ordner, n)]
}

// für Ansichten, die die Wahl mehrerer Einträge zeigen (Seitenleiste)
export function useAnsatzStand(): number {
  return useSyncExternalStore(abo, () => stand)
}
