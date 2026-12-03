// Schlüssel der Gespräche mit Claude: der Ordner des Eintrags (frei benannt wie in der App, z. B. ST201 oder
// Probe7) oder ALLGEMEIN. Ordner mit „_“ vorn sind keine Einträge (_Werkzeuge), deshalb kann das allgemeine
// Gespräch nie mit einem Eintrag zusammenfallen. Der Schlüssel ist zugleich der Dateiname in Eingang\Claude.
export const ALLGEMEIN = '_allgemein'
// Gespräch der Einrichtung mit Claude (P11): eigener Leitfaden, eigene Ablage
export const EINRICHTUNG = '_einrichtung'

// Gespräch zu einer Notizbuchseite (Rückmeldung vom 16.11.2026: „ein eigenes Claude Fenster für die jeweiligen
// Notizbucheinträge … ähnlich wie bei den anderen Laborbucheinträgen“): _nb_ und der Name der Seite, Leerzeichen als
// „_“, alles außer Buchstaben, Ziffern, Punkt und Bindestrich als %HH (UTF-8), damit der Name eindeutig zurückkommt und
// als Dateiname taugt („Projekt X - Sektion D“ → _nb_Projekt_X_-_Sektion_D). Mit „_“ vorn nie ein Eintrag.
const NB = '_nb_'
export function nbSchluessel(name: string): string {
  let s = ''
  for (const z of name) {
    if (z === ' ') s += '_'
    else if (/[\p{L}\p{N}.-]/u.test(z)) s += z
    else s += [...new TextEncoder().encode(z)].map((b) => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('')
  }
  return NB + s
}

// Name der Notizbuchseite eines Gesprächs (Basis ohne Reiter), sonst null
export function nbAusSchluessel(basis: string): string | null {
  if (!basis.startsWith(NB) || basis.length > 260 || !/^[\p{L}\p{N}._%-]+$/u.test(basis.slice(NB.length))) return null
  try {
    const n = decodeURIComponent(basis.slice(NB.length).replace(/_/g, ' '))
    return n && nbSchluessel(n) === basis ? n : null
  } catch {
    return null
  }
}

function gueltigeBasis(s: string): boolean {
  if (s === ALLGEMEIN || s === EINRICHTUNG) return true
  if (s.startsWith(NB)) return nbAusSchluessel(s) !== null
  return s.length <= 40 && /^[\p{L}\p{N}-][\p{L}\p{N}_.-]*$/u.test(s) && !s.endsWith('.')
}

// Weitere Gespräche desselben Eintrags (Reiter im Chat, Wunsch vom 05.11.2026): <Schlüssel>~2, ~3 … mit
// eigener Ablage und eigenem Claude Code. Das erste Gespräch behält den Schlüssel ohne Zusatz (das liest auch das Handy).
// „~“ kommt in Ordnernamen der Einträge nicht vor (siehe oben), der Zusatz ist also eindeutig.
const REITER = /^(.+)~([1-9]\d{0,2})$/

export function gueltigerSchluessel(s: unknown): s is string {
  if (typeof s !== 'string') return false
  const m = REITER.exec(s)
  if (m) return Number(m[2]) >= 2 && gueltigeBasis(m[1])
  return gueltigeBasis(s)
}

// Eintrag (bzw. ALLGEMEIN) eines Gesprächs und die Nummer seines Reiters (1 ohne Zusatz)
export function basisVon(k: string): string {
  const m = REITER.exec(k)
  return m ? m[1] : k
}

export function reiterNr(k: string): number {
  const m = REITER.exec(k)
  return m ? Number(m[2]) : 1
}

export function reiterSchluessel(basis: string, nr: number): string {
  return nr <= 1 ? basis : `${basis}~${nr}`
}
