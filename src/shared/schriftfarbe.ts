// Schriftfarbe in der Beschreibung. Im Text steht sie als <span style="color:#c62828">…</span>; so zeigt auch
// Obsidian sie an. Die Leiste bietet die Farben unten; gelesen wird jede Farbe in dieser Schreibweise (#rgb oder
// #rrggbb), damit nichts anderes als eine Farbe in den Stil kommt.
export const SCHRIFTFARBEN: { name: string; farbe: string }[] = [
  { name: 'Rot', farbe: '#c62828' },
  { name: 'Orange', farbe: '#e65100' },
  { name: 'Grün', farbe: '#2e7d32' },
  { name: 'Blau', farbe: '#1565c0' },
  { name: 'Lila', farbe: '#6a1b9a' },
  { name: 'Grau', farbe: '#6e7781' }
]

export const FARBWERT = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

// <span style="color:#c62828"> genau so, wie der Editor es schreibt
export const FARBE_AUF = /^<span style="color:(#(?:[0-9a-f]{3}|[0-9a-f]{6}))">/i

export const farbeAuf = (farbe: string) => `<span style="color:${farbe}">`

// #rgb oder #rrggbb als RRGGBB (PowerPoint)
export function farbeSechs(farbe: string): string {
  const h = farbe.replace(/^#/, '')
  return (h.length === 3 ? h.replace(/./g, '$&$&') : h).toUpperCase()
}
