// Wem das Laborbuch gehört: Name aus der Einrichtung (data.json, Feld person). Die Texte für Claude (Anleitungen,
// Werkzeuge) nennen die Person mit dem Platzhalter [Name] ([Name]s im Genitiv); die App setzt den Namen ein, damit
// Claude die Person so nennt, wie sie es in der Einrichtung angegeben hat. Ohne Namen bleibt der Platzhalter stehen.
export const NAME_PLATZHALTER = '[Name]'
export function fuerPerson(text: string, name: string | null | undefined): string {
  const n = name?.trim()
  if (!n) return text
  // Genitiv wie im Deutschen: Annas, aber Klaus’ und Max’
  const genitiv = /[sßxz]$/i.test(n) ? `${n}’` : `${n}s`
  return text.split(`${NAME_PLATZHALTER}s`).join(genitiv).split(NAME_PLATZHALTER).join(n)
}

// Ohne Namen (Einrichtung übersprungen) bleibt in den Texten der Platzhalter stehen. Damit Claude ihn versteht und die
// Person nicht so anspricht, steht dieser Satz vor den Anweisungen (Prüfung vor der Veröffentlichung, Abschnitt 3 „Name“).
export const OHNE_NAMEN =
  'Hinweis: „[Name]“ steht in diesen Texten für die Person, die die App benutzt. Ihren Namen kennt die App nicht (in der Einrichtung nicht angegeben): sprich sie nicht mit „[Name]“ an und nenne sie in Einträgen und Notizen nicht so.'
export function mitNamensHinweis(text: string, name: string | null | undefined): string {
  return name?.trim() ? text : `${OHNE_NAMEN}\n\n${text}`
}

// Marke um die persönlichen Anweisungen in den Texten für Claude: mit Namen <anweisungen-von-anna>, ohne
// <anweisungen-der-person>. Nur Buchstaben, Ziffern und Bindestriche.
export function anweisungsMarke(name: string | null | undefined): string {
  const n = (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return n ? `anweisungen-von-${n}` : 'anweisungen-der-person'
}

// Wo das Laborbuch liegt: die Texte für Claude nennen den Ordner Nextcloud\Claude. Liegt es woanders (z. B.
// OneDrive\Claude, Wunsch vom 03.11.2026: die App auch ohne Nextcloud), setzt die App diesen Ort ein, ab dem
// Benutzerordner, sonst den ganzen Pfad; aus „Nextcloud-Hauptordner“ wird „Hauptordner“.
export function fuerOrt(text: string, vault: string | null | undefined, home: string): string {
  const v = vault?.replace(/[\\/]+$/, '')
  if (!v || /(^|[\\/])Nextcloud[\\/]Claude$/i.test(v)) return text
  const h = home.replace(/[\\/]+$/, '')
  const imHome = !!h && v.toLowerCase().startsWith(h.toLowerCase()) && /[\\/]/.test(v.charAt(h.length))
  const ort = (imHome ? v.slice(h.length + 1) : v).replace(/\//g, '\\')
  return text.split('Nextcloud\\Claude').join(ort).replace(/Nextcloud-Hauptordner/g, 'Hauptordner')
}

// Kennzeichen im Datenformat für „von der Person, die das Laborbuch führt“ (verknuepft bei Daten und Literatur, von in
// den Gesprächsdateien). Bis 0.91.2 hieß es 'basti' (aus der Entstehung der App); das steht in älteren Einträgen und
// Gesprächen und wird weiter gelesen, geschrieben wird seit 0.92.0 'person'.
export const PERSON = 'person'
export function istPerson(v: unknown): boolean {
  return v === 'person' || v === 'basti'
}

// Name prüfen: ein bis 40 Zeichen, keine Steuerzeichen, keine Zeichen, die in Markdown oder YAML stören
export function gueltigerName(name: unknown): string | null {
  if (typeof name !== 'string') return null
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n || n.length > 40 || /[\p{Cc}<>[\]{}`|#*_\\"]/u.test(n)) return null
  return n
}
