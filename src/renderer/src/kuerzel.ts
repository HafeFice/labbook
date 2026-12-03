// Tastenkürzel für Zeichenformate wie in PowerPoint und Word, für die Beschreibung und die Beschriftung von Bildern.
// Rückmeldung vom 30.10.2026: in PowerPoint stellt Strg++ tief. Deutsche Tastatur: Strg++ (auch auf dem
// Ziffernblock) und Strg+# tief, Strg+Umschalt++ (die Taste meldet dann „*“) hoch; englische: Strg+= tief,
// Strg+Umschalt+= („+“) hoch. Fett, kursiv, unterstrichen mit Strg+B, I, U oder wie im deutschen Word mit
// Strg+Umschalt+F, K, U; Strg+Leertaste nimmt die Zeichenformate weg. Strg+Alt ist AltGr (z. B. ~), das bleibt Text.
export type Format = 'fett' | 'kursiv' | 'unterstrichen' | 'hoch' | 'tief' | 'ohne'

type Taste = { key: string; code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

const WORD: Record<string, Format> = { KeyF: 'fett', KeyK: 'kursiv', KeyU: 'unterstrichen' }
const KURZ: Record<string, Format> = { b: 'fett', i: 'kursiv', u: 'unterstrichen' }

export function formatKuerzel(e: Taste): Format | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null
  if (e.shiftKey) return e.key === '*' || e.key === '+' ? 'hoch' : (WORD[e.code] ?? null)
  if (e.key === '+' || e.key === '=' || e.key === '#') return 'tief'
  if (e.key === ' ') return 'ohne'
  return KURZ[e.key.toLowerCase()] ?? null
}
