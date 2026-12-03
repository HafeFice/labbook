// Eigene Adresse der Oberfläche statt file:// (Prüfung vor der Veröffentlichung vom 16.11.2026, W3: „eigenes Protokoll
// statt file://“). Die Seiten der App kommen von lbapp://app/…, ausgeliefert nur aus dem Ordner der gebauten Oberfläche
// (out/renderer). Unter file:// hätte die Seite jede Datei des Rechners als Bild, Rahmen oder Skript einbinden können,
// sobald ein Fehler im Textfilter fremdes HTML durchließe; unter der eigenen Adresse gilt 'self' nur für die App.
// Ohne Electron, damit es sich prüfen lässt; angewandt in index.ts und nmrFenster.ts.
import { isAbsolute, relative, resolve } from 'node:path'

export const OBERFLAECHE_SCHEMA = 'lbapp'
export const OBERFLAECHE_HERKUNFT = 'lbapp://app'
// leere Seite für den Umzug des Browserspeichers (speicherUmzug.ts); kommt nicht aus dem Ordner
export const UMZUG_SEITE = '/umzug.html'

export type Seite = 'index.html' | 'nmr.html'

export function oberflaechenAdresse(seite: Seite, abfrage: Record<string, string> = {}): string {
  const u = new URL(`${OBERFLAECHE_HERKUNFT}/${seite}`)
  for (const [k, v] of Object.entries(abfrage)) u.searchParams.set(k, v)
  return u.toString()
}

// Datei zu einer Anfrage an lbapp://app/…: nur innerhalb des Ordners, sonst null (auch für .. und kodierte Trenner)
export function oberflaechenDatei(adresse: string, ordner: string): string | null {
  let u: URL
  try {
    u = new URL(adresse)
  } catch {
    return null
  }
  if (u.protocol !== `${OBERFLAECHE_SCHEMA}:` || u.host !== 'app') return null
  let rel: string
  try {
    rel = decodeURIComponent(u.pathname)
  } catch {
    return null
  }
  rel = rel.replace(/^[\\/]+/, '')
  if (!rel || rel.includes('\0')) return null
  const basis = resolve(ordner)
  const datei = resolve(basis, rel)
  const r = relative(basis, datei)
  if (!r || r.startsWith('..') || isAbsolute(r)) return null
  return datei
}

// Herkunft der eigenen Seiten: lbapp://app, im Entwicklungsstand der Server von electron-vite
export function eigeneHerkunft(herkunft: string | undefined | null, devUrl?: string): boolean {
  if (!herkunft) return false
  let u: URL
  try {
    u = new URL(herkunft)
  } catch {
    return false
  }
  if (u.protocol === `${OBERFLAECHE_SCHEMA}:` && u.host === 'app') return true
  if (!devUrl) return false
  try {
    return u.origin === new URL(devUrl).origin
  } catch {
    return false
  }
}
