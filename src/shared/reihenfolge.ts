// Reihenfolge der Liste in Laborbuch/reihenfolge.json, gemeinsam für beide Rechner: die Ordnernamen von oben nach
// unten. Einträge, die dort fehlen (neu angelegt, auch auf dem anderen Rechner), stehen oben, neueste Nummer
// zuerst. Namen von Einträgen, die es nicht mehr gibt, werden übergangen. Dazu die angepinnten Einträge (angepinnt,
// oben in der Seitenleiste, Wunsch vom 25.10.2026).

export function leseReihenfolge(text: string): string[] {
  try {
    const d = JSON.parse(text) as { reihenfolge?: unknown }
    return Array.isArray(d.reihenfolge) ? d.reihenfolge.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function leseAngepinnt(text: string): string[] {
  try {
    const d = JSON.parse(text) as { angepinnt?: unknown }
    return Array.isArray(d.angepinnt) ? d.angepinnt.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function reihenfolgeText(ordnung: string[], angepinnt: string[] = []): string {
  return JSON.stringify(angepinnt.length ? { reihenfolge: ordnung, angepinnt } : { reihenfolge: ordnung }, null, 2) + '\n'
}

export function ordne<T extends { ordner: string; nr: string }>(liste: T[], reihenfolge: string[]): T[] {
  const pos = new Map(reihenfolge.map((o, i) => [o, i]))
  const neu = liste.filter((e) => !pos.has(e.ordner)).sort((a, b) => b.nr.localeCompare(a.nr, 'de', { numeric: true }))
  const alt = liste.filter((e) => pos.has(e.ordner)).sort((a, b) => pos.get(a.ordner)! - pos.get(b.ordner)!)
  return [...neu, ...alt]
}

// ordner vor vor einsortieren; vor = null heißt ans Ende
export function verschiebe(ordnung: string[], ordner: string, vor: string | null): string[] {
  if (ordner === vor || !ordnung.includes(ordner)) return ordnung
  const ohne = ordnung.filter((o) => o !== ordner)
  const i = vor === null ? ohne.length : ohne.indexOf(vor)
  if (i < 0) return ordnung
  ohne.splice(i, 0, ordner)
  return ohne
}
