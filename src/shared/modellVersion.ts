// Versionen der Modellkennungen von Claude Code vergleichen (claude-opus-5-5 ist neuer als claude-opus-5).
// Rückmeldung einer zweiten Nutzerin vom 09.11.2026 (0.63.0): „ich würde von opus 5.5 auf opus 5 runtergestuft bei einer
// Diskussion und jetzt steht opus 5.5 nicht mehr zur Auswahl“. Die Auswahl „Opus“ zeigte die zuletzt gemeldete
// Kennung; nach dem Herunterstufen war das Opus 5. Seitdem gilt für die Anzeige die neueste bekannte Version je Wahl.

// Familie und Versionsnummern einer Kennung, z. B. claude-opus-5-5 → { familie: 'opus', version: [5, 5] };
// ein Datum am Ende (claude-haiku-4-5-20251001) zählt nicht mit
export function modellVersion(kennung: string | undefined): { familie: string; version: number[] } | null {
  const m = kennung ? /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(kennung) : null
  return m ? { familie: m[1], version: [Number(m[2]), Number(m[3] ?? 0)] } : null
}

// true, wenn a eine ältere Version derselben Familie ist als b
export function istAelter(a: string | undefined, b: string | undefined): boolean {
  const x = modellVersion(a)
  const y = modellVersion(b)
  if (!x || !y || x.familie !== y.familie) return false
  for (let i = 0; i < 2; i++) if (x.version[i] !== y.version[i]) return x.version[i] < y.version[i]
  return false
}

// die neuere von zwei Kennungen (bei Gleichstand oder Unvergleichbarem die neue)
export function neuereKennung(bisher: string | undefined, neu: string): string {
  return bisher && istAelter(neu, bisher) ? bisher : neu
}
