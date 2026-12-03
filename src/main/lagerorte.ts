// Eigene Lagerorte für Verbindungen aus dem Stammbaum und der Stoffdatenbank (Rückmeldung vom 07.11.2026: „Zudem soll man hier
// und auch im Stammbaum neue Lagerorte hinzufügen können“). Eine Datei im Laborbuch, damit sie auf beiden Rechnern
// gilt: Laborbuch\_Lagerorte.json, je Verbindung (Schlüssel wie im Stammbaum: InChIKey-Gerüst, sonst nr:…/pep:…) Name,
// Formel und die Liste der Orte. Das Chemikalienkataster (Excel) bleibt davon unberührt.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LagerEintrag, Lagerort } from '../shared/typen'

export const lagerDatei = (vault: string) => join(vault, 'Laborbuch', '_Lagerorte.json')

const kurz = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// ein Eintrag aus der Datei oder von der Oberfläche: nur Bekanntes, Texte gekürzt, leere Orte fallen weg
export function pruefeLagerEintrag(roh: unknown): LagerEintrag | null {
  if (!roh || typeof roh !== 'object') return null
  const r = roh as Record<string, unknown>
  const orte: Lagerort[] = (Array.isArray(r.orte) ? r.orte : [])
    .map((o): Lagerort | null => {
      if (!o || typeof o !== 'object') return null
      const x = o as Record<string, unknown>
      const ort = kurz(x.ort, 120)
      if (!ort) return null
      const menge = kurz(x.menge, 60)
      const notiz = kurz(x.notiz, 300)
      const datum = /^\d{4}-\d{2}-\d{2}$/.test(kurz(x.datum, 10)) ? kurz(x.datum, 10) : ''
      return { ort, ...(menge ? { menge } : {}), ...(notiz ? { notiz } : {}), ...(datum ? { datum } : {}) }
    })
    .filter((o): o is Lagerort => !!o)
    .slice(0, 50)
  const name = kurz(r.name, 200)
  const formel = kurz(r.formel, 80)
  return { ...(name ? { name } : {}), ...(formel ? { formel } : {}), orte }
}

export function gueltigerLagerSchluessel(s: unknown): s is string {
  return typeof s === 'string' && s.length > 0 && s.length <= 200 && !/[\r\n]/.test(s)
}

export function lagerAusText(text: string): Record<string, LagerEintrag> {
  const roh = JSON.parse(text) as { verbindungen?: unknown }
  const v = roh && typeof roh === 'object' && roh.verbindungen && typeof roh.verbindungen === 'object' ? (roh.verbindungen as Record<string, unknown>) : {}
  const aus: Record<string, LagerEintrag> = {}
  for (const [k, e] of Object.entries(v)) {
    const p = gueltigerLagerSchluessel(k) ? pruefeLagerEintrag(e) : null
    if (p && p.orte.length) aus[k] = p
  }
  return aus
}

export function ladeLagerorte(vault: string): Record<string, LagerEintrag> {
  try {
    return lagerAusText(readFileSync(lagerDatei(vault), 'utf8'))
  } catch {
    return {}
  }
}
