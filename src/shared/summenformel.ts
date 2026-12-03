// Molmasse aus einer Summenformel, z. B. C8H19N, CuO4S·5H2O, (CH3CO)2O. Atommassen: Standard-Atomgewichte der
// IUPAC (gekürzte bzw. konventionelle Werte, wie sie Hersteller für Molmassen verwenden).

const ATOMMASSE: Record<string, number> = {
  H: 1.008, D: 2.014, Li: 6.94, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.99, Mg: 24.305,
  Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Sc: 44.956, Ti: 47.867,
  V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Ge: 72.63,
  As: 74.922, Se: 78.971, Br: 79.904, Rb: 85.468, Sr: 87.62, Zr: 91.224, Mo: 95.95, Ru: 101.07, Rh: 102.91,
  Pd: 106.42, Ag: 107.87, In: 114.82, Sn: 118.71, Te: 127.6, I: 126.9, Cs: 132.91, Ba: 137.33, La: 138.91,
  Ce: 140.12, Sm: 150.36, Gd: 157.25, Yb: 173.05, W: 183.84, Ir: 192.22, Pt: 195.08, Au: 196.97, Hg: 200.59,
  Tl: 204.38, Pb: 207.2, Bi: 208.98
}

// Summenformel in Elemente zerlegen; null, wenn etwas nicht lesbar ist
export function elemente(formel: string): Map<string, number> | null {
  const teile = formel.replace(/\s+/g, '').split(/[·•*]|\.(?=\d*[A-Z(])/)
  const summe = new Map<string, number>()
  for (const teil of teile) {
    if (!teil) return null
    const m = /^(\d+)(.*)$/.exec(teil)
    const faktor = m ? Number(m[1]) : 1
    const inhalt = lies(m ? m[2] : teil)
    if (!inhalt) return null
    for (const [e, n] of inhalt) summe.set(e, (summe.get(e) ?? 0) + n * faktor)
  }
  return summe.size ? summe : null
}

function lies(f: string): Map<string, number> | null {
  const stapel: Map<string, number>[] = [new Map()]
  let i = 0
  const zahl = () => {
    const m = /^\d+/.exec(f.slice(i))
    if (!m) return 1
    i += m[0].length
    return Number(m[0])
  }
  while (i < f.length) {
    const c = f[i]
    if (c === '(' || c === '[') {
      stapel.push(new Map())
      i++
    } else if (c === ')' || c === ']') {
      i++
      const n = zahl()
      const innen = stapel.pop()
      if (!innen || !stapel.length) return null
      for (const [e, k] of innen) stapel[stapel.length - 1].set(e, (stapel[stapel.length - 1].get(e) ?? 0) + k * n)
    } else {
      const m = /^[A-Z][a-z]?/.exec(f.slice(i))
      if (!m || ATOMMASSE[m[0]] === undefined) return null
      i += m[0].length
      const n = zahl()
      stapel[stapel.length - 1].set(m[0], (stapel[stapel.length - 1].get(m[0]) ?? 0) + n)
    }
  }
  return stapel.length === 1 ? stapel[0] : null
}

export function molmasse(formel: string): number | null {
  const e = elemente(formel)
  if (!e) return null
  let m = 0
  for (const [el, n] of e) m += ATOMMASSE[el] * n
  return m
}

// Molmasse als Text mit zwei Stellen, wie in der Tabelle üblich
export function molmasseText(formel: string): string | null {
  const m = molmasse(formel)
  return m === null ? null : m.toFixed(2)
}
