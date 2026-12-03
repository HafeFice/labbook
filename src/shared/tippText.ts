// Tooltip-Text und Tastenkürzel trennen (Rückmeldung 08.11.2026: das Kürzel grau und rechtsbündig, „Fett · Strg+B“). Ein
// Kürzel steht am Ende nach „ · “ und beginnt mit einer Taste: Strg+B, Umschalt+…, Alt+↑/↓, Entf, Enter, F2, ↑/↓.
// „Ziehen: drehen · Mausrad: zoomen“ hat kein Kürzel und bleibt ganz Text. Seit 17.11.2026 gilt auch eine einzelne
// Taste als Kürzel (Laborbuch NMR: „Zoomen · Z“, „Hineinzoomen · +“, „Voriges Integral · ←“).
const KUERZEL = /^([\s\S]*?)\s·\s((?:Strg|Ctrl|Umschalt|Shift|Alt|Entf|Del|Enter|Esc|F\d{1,2}|↑)[^·]*|[A-Z0-9+−←→-])$/

export function teileKuerzel(text: string): { text: string; kuerzel: string } {
  const m = KUERZEL.exec(text.trim())
  return m ? { text: m[1], kuerzel: m[2] } : { text: text.trim(), kuerzel: '' }
}
