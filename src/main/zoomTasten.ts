// Stufen und Tasten für die Größe der Oberfläche (fenstergroesse.ts), ohne Electron, damit es sich testen lässt
export const ZOOM_VORGABE = 1.1
export const ZOOM_STUFEN = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5]

// Strg+Plus, Strg+Minus, Strg+0 (auch am Ziffernblock und mit Umschalt für „+“ auf englischer Tastatur).
// imText: der Fokus steht in einem Textfeld (Beschreibung, Chat, Eingabefeld). Dort gehören Strg+Plus und Strg+Minus
// dem Feld (in der Beschreibung Strg++ tiefgestellt, Strg+Umschalt++ hochgestellt) und vergrößern nicht die ganze
// Oberfläche (Rückmeldung vom 03.12.2026); Strg+0 setzt die Größe weiter zurück.
export function zoomTaste(input: { type: string; control: boolean; meta: boolean; alt: boolean; key: string; code: string }, imText = false): -1 | 0 | 1 | null {
  if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return null
  if (imText && input.key !== '0' && input.code !== 'Numpad0') return null
  if (input.key === '+' || input.key === '=' || input.code === 'NumpadAdd') return 1
  if (input.key === '-' || input.code === 'NumpadSubtract') return -1
  if (input.key === '0' || input.code === 'Numpad0') return 0
  return null
}
