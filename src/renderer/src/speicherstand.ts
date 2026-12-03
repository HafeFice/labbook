// Läuft gerade ein Speichern? Damit beim Schließen des Fensters nichts verloren geht: ist noch ein Feld offen oder
// wird noch gespeichert, schließt die App erst danach (siehe schliessenErstNachSpeichern in App.tsx).
let laufend = 0
const warten = new Set<() => void>()

export function speichernBeginnt(): void {
  laufend++
}

export function speichernEndet(): void {
  laufend = Math.max(0, laufend - 1)
  if (laufend) return
  for (const f of warten) f()
  warten.clear()
}

export function speichertGerade(): boolean {
  return laufend > 0
}

export function wennGespeichert(): Promise<void> {
  return laufend ? new Promise((fertig) => warten.add(fertig)) : Promise.resolve()
}

// Feld, das gerade bearbeitet wird und beim Verlassen speichert (Werte, Beschreibung, Name eines Reiters)
export function offenesFeld(): HTMLElement | null {
  const a = document.activeElement as HTMLElement | null
  return a && a.closest('[data-bearbeitet], .beschreibung-feld, .reiter-name') ? a : null
}
