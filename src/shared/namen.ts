// Namen von Claude für Verbindungen ohne eigenen Namen (Rückmeldung vom 08.11.2026: „Kannst du schonmal Namen testweise
// eintragen, bevor du sie überprüfst“; zu ChemDraw Prime ohne Struct=Name siehe ENTWICKLUNG.md). Eine Datei im Laborbuch,
// damit sie auf beiden Rechnern gilt: Laborbuch\_Namen.json, je Verbindung (Schlüssel wie im Stammbaum: InChIKey-Gerüst)
// der vorgeschlagene IUPAC-Name. Die Einträge bleiben unberührt; die App zeigt einen solchen Namen nur, wo es keinen
// eigenen gibt, und immer als Vorschlag von Claude gekennzeichnet. geprueft: durch Rückübersetzung mit OPSIN bestätigt
// (der Name ergibt genau die gezeichnete Struktur, InChIKey gleich; erste Prüfung am 08.11.2026); pruefung: Ergebnis
// in Worten, bei nicht geprüften der Grund; einig: zwei unabhängige Vorschläge von Claude waren gleich, zweiter: der
// abweichende zweite Vorschlag.

export type ClaudeName = { name: string; smiles?: string; geprueft?: boolean; pruefung?: string; einig?: boolean; zweiter?: string; datum?: string }

const kurz = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function leseNamen(roh: unknown): Record<string, ClaudeName> {
  const aus: Record<string, ClaudeName> = {}
  const liste = roh && typeof roh === 'object' ? (roh as { namen?: unknown }).namen : null
  if (!liste || typeof liste !== 'object' || Array.isArray(liste)) return aus
  for (const [k, v] of Object.entries(liste as Record<string, unknown>)) {
    if (!/^[A-Z]{14}$/.test(k) || !v || typeof v !== 'object') continue
    const x = v as Record<string, unknown>
    const name = kurz(x.name, 400)
    if (!name) continue
    const zweiter = kurz(x.zweiter, 400)
    const pruefung = kurz(x.pruefung, 600)
    const datum = /^\d{4}-\d{2}-\d{2}$/.test(kurz(x.datum, 10)) ? kurz(x.datum, 10) : ''
    aus[k] = {
      name,
      ...(kurz(x.smiles, 2000) ? { smiles: kurz(x.smiles, 2000) } : {}),
      ...(x.geprueft === true ? { geprueft: true } : {}),
      ...(pruefung ? { pruefung } : {}),
      ...(typeof x.einig === 'boolean' ? { einig: x.einig } : {}),
      ...(zweiter ? { zweiter } : {}),
      ...(datum ? { datum } : {})
    }
  }
  return aus
}
