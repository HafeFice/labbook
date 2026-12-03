// Erwartete Massen eines Produkts für die LC-MS (P4, Plan vom 07.11.2026), berechnet aus der Summenformel:
// monoisotopische Masse, [M+H]+, [M+Na]+, [M-H]- und das Isotopenmuster aus Chlor und Brom (ohne 13C und andere
// Elemente, deshalb nur als grobe Hilfe). Isotopenmassen und Häufigkeiten: NIST, „Atomic Weights and Isotopic
// Compositions“ (IUPAC-Werte); Masse eines Protons und eines Elektrons: CODATA.
import { elemente } from './summenformel.ts'

// Masse des häufigsten Isotops je Element (bei C das 12C mit genau 12)
const MONO: Record<string, number> = {
  H: 1.00782503207,
  D: 2.0141017778,
  B: 11.0093054,
  C: 12,
  N: 14.0030740048,
  O: 15.99491461956,
  F: 18.99840322,
  Na: 22.9897692809,
  Si: 27.9769265325,
  P: 30.97376163,
  S: 31.972071,
  Cl: 34.96885268,
  K: 38.96370668,
  Br: 78.9183371,
  I: 126.904473
}
const PROTON = 1.007276467
const ELEKTRON = 0.00054857991
// 37Cl und 81Br: Anteil und Abstand zum leichten Isotop
const CHLOR = { schwer: 0.2424, abstand: 36.96590259 - 34.96885268 }
const BROM = { schwer: 0.4931, abstand: 80.9162906 - 78.9183371 }

export type Massen = {
  formel: string
  mono: number // monoisotopische Masse des neutralen Moleküls
  mh: number // [M+H]+
  mna: number // [M+Na]+
  mMinusH: number // [M-H]-
  // nur mit Cl oder Br: Abstand zur monoisotopischen Masse und Höhe in % des höchsten Peaks (ab 1 %)
  muster: { plus: number; anteil: number }[]
}

function binomial(n: number, schwer: number): number[] {
  const aus: number[] = []
  let k = 1
  for (let i = 0; i <= n; i++) {
    aus.push(k * schwer ** i * (1 - schwer) ** (n - i))
    k = (k * (n - i)) / (i + 1)
  }
  return aus
}

// Massen aus einer Summenformel (z. B. C7H6O2); null, wenn ein Element fehlt, das hier nicht hinterlegt ist
export function erwarteteMassen(formel: string): Massen | null {
  const e = elemente(formel)
  if (!e) return null
  let mono = 0
  for (const [el, n] of e) {
    if (MONO[el] === undefined) return null
    mono += MONO[el] * n
  }
  const muster: Massen['muster'] = []
  const nCl = e.get('Cl') ?? 0
  const nBr = e.get('Br') ?? 0
  if (nCl + nBr > 0) {
    const cl = binomial(nCl, CHLOR.schwer)
    const br = binomial(nBr, BROM.schwer)
    const summe = new Map<number, { p: number; pm: number }>()
    cl.forEach((pa, a) =>
      br.forEach((pb, b) => {
        const s = summe.get(a + b) ?? { p: 0, pm: 0 }
        s.p += pa * pb
        s.pm += pa * pb * (a * CHLOR.abstand + b * BROM.abstand)
        summe.set(a + b, s)
      })
    )
    const hoechster = Math.max(...[...summe.values()].map((s) => s.p))
    for (const [, s] of [...summe.entries()].sort((x, y) => x[0] - y[0])) {
      const anteil = (100 * s.p) / hoechster
      if (anteil >= 1) muster.push({ plus: s.pm / s.p, anteil })
    }
  }
  return { formel, mono, mh: mono + PROTON, mna: mono + MONO.Na - ELEKTRON, mMinusH: mono - PROTON, muster }
}

// Bei Salzen und Gemischen (SMILES mit Punkt) zählt der größte Teil, also das Molekül ohne Gegenion
export function groessterTeil(smiles: string, schwereAtome: (s: string) => number): string {
  return smiles
    .split('.')
    .filter(Boolean)
    .sort((a, b) => schwereAtome(b) - schwereAtome(a))[0] ?? ''
}
