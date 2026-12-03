// Weg zu einer Verbindung im Stammbaum (P3, Plan vom 07.11.2026: „Klick auf eine Verbindung leuchtet den Weg
// dorthin aus, mit Gesamtausbeute über die Stufen“). Alles hier ist berechnet; gespeichert wird nichts.
import type { Kante } from './stammbaum.ts'
import { elemente } from './summenformel.ts'

export const kantenSchluessel = (k: Pick<Kante, 'von' | 'nach'>) => k.von + '→' + k.nach

// alle Vorstufen: Verbindungen und Pfeile, über die man zum Ziel kommt; tiefe: Zahl der Stufen bis zum Ziel (für das
// Aufleuchten von vorn nach hinten)
export function vorstufen(kanten: Kante[], ziel: string): { knoten: Set<string>; kanten: Map<string, number> } {
  const knoten = new Set([ziel])
  const aus = new Map<string, number>()
  let ebene = [ziel]
  for (let tiefe = 1; ebene.length; tiefe++) {
    const naechste: string[] = []
    for (const n of ebene)
      for (const k of kanten) {
        if (k.nach !== n || aus.has(kantenSchluessel(k))) continue
        aus.set(kantenSchluessel(k), tiefe)
        if (!knoten.has(k.von)) {
          knoten.add(k.von)
          naechste.push(k.von)
        }
      }
    ebene = naechste
  }
  return { knoten, kanten: aus }
}

// längste Folge von Stufen bis zum Ziel (in der Synthese die „längste lineare Sequenz“, über die man die
// Gesamtausbeute angibt); bei gleicher Länge der Pfeil, der zuerst in der Liste steht. Kreise (z. B. Schützen und
// wieder Entschützen derselben Verbindung) werden nicht zweimal durchlaufen.
export function laengsterWeg(kanten: Kante[], ziel: string): Kante[] {
  const unterwegs = new Set<string>()
  const weg = (n: string): Kante[] => {
    unterwegs.add(n)
    let best: Kante[] = []
    for (const k of kanten) {
      if (k.nach !== n || unterwegs.has(k.von)) continue
      const w = [...weg(k.von), k]
      if (w.length > best.length) best = w
    }
    unterwegs.delete(n)
    return best
  }
  return weg(ziel)
}

// Gesamtausbeute aus den Ausbeuten je Stufe (Prozent). Hat eine Stufe mehrere Werte (Ansatz wiederholt), ergibt das
// eine Spanne vom schlechtesten bis zum besten Durchgang. null, wenn einer Stufe jede Ausbeute fehlt: dann gibt es
// keine Gesamtausbeute, statt einer geschätzten.
export function gesamtausbeute(stufen: number[][]): { min: number; max: number } | null {
  if (!stufen.length || stufen.some((s) => !s.length)) return null
  let min = 1
  let max = 1
  for (const s of stufen) {
    min *= Math.min(...s) / 100
    max *= Math.max(...s) / 100
  }
  return { min: min * 100, max: max * 100 }
}

// Zeitleiste (P3: „Zeitleiste/Schieberegler, mit dem der Baum Woche für Woche wächst“): Montag der Woche eines Datums
// (JJJJ-MM-TT), und der Sonntag dazu als letzter Tag, der noch zählt
export function wocheVon(datum: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(datum)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
export function wochenEnde(montag: string): string {
  const d = new Date(montag + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 6)
  return d.toISOString().slice(0, 10)
}

// „Ähnliche Reaktionen“ (P3: „ein Hinweis ‚ähnliche Reaktionen‘ aus der Strukturänderung am Pfeil“), angenähert über die
// Änderung der Summenformel vom Edukt zum Produkt, z. B. +C2H2O (Acetylierung) oder −C5H8O2 (Boc ab). Das ist kein
// Strukturvergleich: gleiche Änderung kann verschiedene Chemie sein; der Hinweis sagt das auch so.
export function formelAenderung(von: string, nach: string): string | null {
  const a = elemente(von.replace(/\s+/g, ''))
  const b = elemente(nach.replace(/\s+/g, ''))
  if (!a || !b) return null
  const alle = [...new Set([...a.keys(), ...b.keys()])]
  // Hill-Reihenfolge: C, H, dann alphabetisch
  alle.sort((x, y) => (x === 'C' ? -1 : y === 'C' ? 1 : x === 'H' ? -1 : y === 'H' ? 1 : x.localeCompare(y)))
  const dazu: string[] = []
  const weg: string[] = []
  for (const e of alle) {
    const d = (b.get(e) ?? 0) - (a.get(e) ?? 0)
    if (d > 0) dazu.push(e + (d > 1 ? d : ''))
    if (d < 0) weg.push(e + (d < -1 ? -d : ''))
  }
  if (!dazu.length && !weg.length) return null
  return [dazu.length ? '+' + dazu.join('') : '', weg.length ? '−' + weg.join('') : ''].filter(Boolean).join(' ')
}

// Pfeile mit derselben Formeländerung wie die Pfeile in die Verbindung ziel: je Pfeil die Änderung und die Einträge
// der anderen Pfeile (ohne die des Pfeils selbst)
export function aehnlicheReaktionen(kanten: Kante[], formelVon: (id: string) => string | undefined, ziel: string): { kante: Kante; aenderung: string; nr: string[] }[] {
  const aenderung = (k: Kante) => {
    const a = formelVon(k.von)
    const b = formelVon(k.nach)
    return a && b ? formelAenderung(a, b) : null
  }
  const aus: { kante: Kante; aenderung: string; nr: string[] }[] = []
  for (const k of kanten.filter((x) => x.nach === ziel && x.art === 'struktur')) {
    const d = aenderung(k)
    if (!d) continue
    const nr = [...new Set(kanten.filter((x) => x !== k && x.art === 'struktur' && aenderung(x) === d).flatMap((x) => x.nr))].filter((n) => !k.nr.includes(n))
    aus.push({ kante: k, aenderung: d, nr })
  }
  return aus
}
