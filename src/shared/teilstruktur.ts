// Teilstruktursuche für den Stammbaum (P3: „Struktur (Grundgerüst zeichnen, nur lokal)“): enthält eine Verbindung das
// gezeichnete Grundgerüst? Beide kommen als Molfile (V2000) von Indigo, aromatisiert, damit ein Benzolring gleich
// aussieht, egal wie er gezeichnet wurde. Wasserstoff zählt nicht; A, Q, R# und * im Muster passen auf jedes Atom
// (Q auf alles außer C). Verglichen werden Element und Bindungsordnung (aromatisch = 4), Ladungen nicht.

export type Mol = { atome: string[]; bindungen: { a: number; b: number; o: number }[] }

export function leseMolfile(mol: string): Mol | null {
  const z = mol.split(/\r?\n/)
  const kopf = z[3] ?? ''
  if (!/V2000/.test(kopf)) return null
  const na = Number(kopf.slice(0, 3))
  const nb = Number(kopf.slice(3, 6))
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return null
  const roh: string[] = []
  for (let i = 0; i < na; i++) roh.push((z[4 + i] ?? '').slice(31, 34).trim())
  const bindungenRoh: { a: number; b: number; o: number }[] = []
  for (let i = 0; i < nb; i++) {
    const l = z[4 + na + i] ?? ''
    bindungenRoh.push({ a: Number(l.slice(0, 3)) - 1, b: Number(l.slice(3, 6)) - 1, o: Number(l.slice(6, 9)) })
  }
  // ohne Wasserstoff, Nummern neu
  const neu = new Map<number, number>()
  const atome: string[] = []
  roh.forEach((e, i) => {
    if (e === 'H' || e === 'D') return
    neu.set(i, atome.length)
    atome.push(e)
  })
  const bindungen = bindungenRoh.filter((b) => neu.has(b.a) && neu.has(b.b)).map((b) => ({ a: neu.get(b.a)!, b: neu.get(b.b)!, o: b.o }))
  return { atome, bindungen }
}

const JOKER = new Set(['A', '*', 'R#', 'R', 'X'])
function atomPasst(muster: string, ziel: string): boolean {
  if (JOKER.has(muster)) return muster === 'X' ? ['F', 'Cl', 'Br', 'I'].includes(ziel) : true
  if (muster === 'Q') return ziel !== 'C'
  return muster === ziel
}

function nachbarn(m: Mol): Map<number, number>[] {
  const n = m.atome.map(() => new Map<number, number>())
  for (const b of m.bindungen) {
    n[b.a].set(b.b, b.o)
    n[b.b].set(b.a, b.o)
  }
  return n
}

// Untergraph-Suche mit Zurückgehen; bricht nach vielen Schritten ab (dann: kein Treffer), damit nichts hängt
export function enthaelt(ziel: Mol, muster: Mol, schritteMax = 200000): boolean {
  if (!muster.atome.length) return false
  if (muster.atome.length > ziel.atome.length) return false
  const nz = nachbarn(ziel)
  const nm = nachbarn(muster)
  // Reihenfolge: jedes Musteratom möglichst neben einem schon zugeordneten, zuerst die mit den meisten Bindungen
  const reihe: number[] = []
  const drin = new Set<number>()
  while (reihe.length < muster.atome.length) {
    const start = muster.atome.map((_e, i) => i).filter((i) => !drin.has(i)).sort((x, y) => nm[y].size - nm[x].size)[0]
    const schlange = [start]
    drin.add(start)
    while (schlange.length) {
      const i = schlange.shift()!
      reihe.push(i)
      for (const j of [...nm[i].keys()].sort((x, y) => nm[y].size - nm[x].size))
        if (!drin.has(j)) {
          drin.add(j)
          schlange.push(j)
        }
    }
  }
  const zu = new Array<number>(muster.atome.length).fill(-1)
  const belegt = new Set<number>()
  let schritte = 0
  const weiter = (k: number): boolean => {
    if (k === reihe.length) return true
    if (++schritte > schritteMax) return false
    const p = reihe[k]
    for (let t = 0; t < ziel.atome.length; t++) {
      if (belegt.has(t) || !atomPasst(muster.atome[p], ziel.atome[t]) || nz[t].size < nm[p].size) continue
      let ok = true
      for (const [q, o] of nm[p]) {
        if (zu[q] < 0) continue
        if (nz[t].get(zu[q]) !== o) {
          ok = false
          break
        }
      }
      if (!ok) continue
      zu[p] = t
      belegt.add(t)
      if (weiter(k + 1)) return true
      zu[p] = -1
      belegt.delete(t)
    }
    return false
  }
  return weiter(0)
}
