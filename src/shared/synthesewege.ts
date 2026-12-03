// Synthesewege in der Seitenleiste (P2, Plan vom 07.11.2026, Variante A „Mini-Stammbaum“): Ansätze, die über
// den Stammbaum zusammenhängen (einer stellt her, was ein anderer einsetzt), bilden im Projektordner eine aufklappbare
// Gruppe. Darin steht der längste Weg auf der Linie, Nebenwege sind eingerückt und hängen mit einem Bogen daran.
// Gruppen gibt es nur innerhalb eines Projekts und ab zwei Einträgen.

export type WegEintrag = { nr: string; projekt: string; datum: string }
export type Weg = {
  schluessel: string // erster Eintrag des Wegs (frühestes Datum): daran hängt ein selbst gewählter Name
  projekt: string
  nrn: string[]
  haupt: string[] // längster Weg, vom ersten zum letzten Eintrag
  ende: string // letzter Eintrag des längsten Wegs (für den Namen „Weg zu …“)
}

// Beziehungen zwischen Einträgen aus den Verbindungen des Stammbaums: wer eine Verbindung herstellt, kommt vor dem,
// der sie einsetzt
export function beziehungenAus(knoten: { erzeugtIn: string[]; verwendetIn: string[] }[]): [string, string][] {
  const aus = new Set<string>()
  for (const k of knoten) for (const a of k.erzeugtIn) for (const b of k.verwendetIn) if (a !== b) aus.add(a + '\u0000' + b)
  return [...aus].map((x) => x.split('\u0000') as [string, string])
}

const frueher = (a: WegEintrag, b: WegEintrag) => a.datum.localeCompare(b.datum) || a.nr.localeCompare(b.nr, 'de', { numeric: true })

export function bildeWege(eintraege: WegEintrag[], beziehungen: [string, string][]): Weg[] {
  const nachNr = new Map(eintraege.map((e) => [e.nr, e]))
  const kanten = beziehungen.filter(([a, b]) => nachNr.has(a) && nachNr.has(b) && nachNr.get(a)!.projekt === nachNr.get(b)!.projekt)
  // zusammenhängende Teile (ohne Richtung)
  const eltern = new Map<string, string>()
  const wurzel = (x: string): string => {
    let w = x
    while (eltern.has(w) && eltern.get(w) !== w) w = eltern.get(w)!
    eltern.set(x, w)
    return w
  }
  for (const [a, b] of kanten) {
    const wa = wurzel(a)
    const wb = wurzel(b)
    if (wa !== wb) eltern.set(wa, wb)
  }
  const teile = new Map<string, string[]>()
  for (const nr of new Set(kanten.flat())) teile.set(wurzel(nr), [...(teile.get(wurzel(nr)) ?? []), nr])
  const wege: Weg[] = []
  for (const nrn of teile.values()) {
    if (nrn.length < 2) continue
    const drin = new Set(nrn)
    const nach = new Map<string, string[]>()
    for (const [a, b] of kanten) if (drin.has(a)) nach.set(a, [...(nach.get(a) ?? []), b])
    // längster Weg ab jedem Eintrag (Kreise werden nicht zweimal durchlaufen)
    const unterwegs = new Set<string>()
    const ab = (n: string): string[] => {
      unterwegs.add(n)
      let best: string[] = []
      for (const m of nach.get(n) ?? []) {
        if (unterwegs.has(m)) continue
        const w = ab(m)
        const besser = w.length > best.length || (w.length === best.length && w.length > 0 && frueher(nachNr.get(best[best.length - 1])!, nachNr.get(w[w.length - 1])!) < 0)
        if (besser) best = w
      }
      unterwegs.delete(n)
      return [n, ...best]
    }
    let haupt: string[] = []
    for (const n of nrn) {
      const w = ab(n)
      if (w.length > haupt.length || (w.length === haupt.length && frueher(nachNr.get(haupt[haupt.length - 1])!, nachNr.get(w[w.length - 1])!) < 0)) haupt = w
    }
    const sortiert = nrn.map((nr) => nachNr.get(nr)!).sort(frueher)
    wege.push({ schluessel: sortiert[0].nr, projekt: sortiert[0].projekt, nrn: sortiert.map((e) => e.nr), haupt, ende: haupt[haupt.length - 1] })
  }
  return wege.sort((a, b) => a.schluessel.localeCompare(b.schluessel, 'de', { numeric: true }))
}
