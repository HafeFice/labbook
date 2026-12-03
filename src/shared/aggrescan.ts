// AGGRESCAN (Conchillo-Solé et al., BMC Bioinformatics 2007, 8:65, DOI 10.1186/1471-2105-8-65): Neigung zur
// Aggregation je Rest. Skala a3v aus Additional file 1 des Papers (am 25.10.2026 mit OK heruntergeladen und
// abgeschrieben); Rechnung wie im Methodenteil: Mittel über ein gleitendes Fenster (a4v) für den mittleren Rest,
// Fenster 5 bis 75 Reste, 7 bis 175, 9 bis 300, sonst 11; dazu je ein gedachter Rest an den Enden für die Ladung
// der Termini (N: Mittel aus K und R, C: Mittel aus D und E); Reste am Rand, die nie in der Fenstermitte stehen,
// bekommen den Wert des ersten bzw. letzten Fensters. "Hot Spot": mindestens 5 Reste hintereinander über dem
// Schwellenwert HST, keiner davon Prolin.
// Grenzen: die Skala kennt nur die 20 proteinogenen Aminosäuren; die Termini gelten wie im Original als geladen
// (auch bei Ac- oder -NH2); vorhergesagt wird Aggregation des Peptids, nicht die am Harz während der Synthese.
// Laut Paper ist die Aufnahme in kommerzielle Produkte eingeschränkt.
import { reste, type PeptidRoh } from './peptid.ts'

export const A3V: Record<string, number> = {
  I: 1.822, F: 1.754, V: 1.594, L: 1.38, Y: 1.159, W: 1.037, M: 0.91, C: 0.604, A: -0.036, T: -0.159,
  S: -0.294, P: -0.334, G: -0.535, K: -0.931, H: -1.033, Q: -1.231, R: -1.24, N: -1.302, E: -1.412, D: -1.836
}

// Schwellenwert für Hot Spots: nach SwissProt gewichtetes Mittel der Skala; die Zahl steht in Additional file 2
// (Hilfedatei des Servers): "Its current value is -0.02".
// Abweichung zwischen den Quellen: Die Hilfedatei gibt den beiden äußersten Resten selbst einen Wert für die Ladung,
// der Methodenteil des Papers rechnet mit gedachten Resten außerhalb der Kette (so hier umgesetzt). Das betrifft nur
// die Werte ganz am Rand.
export const HST: number | null = -0.02

export function fensterbreite(n: number): number {
  return n <= 75 ? 5 : n <= 175 ? 7 : n <= 300 ? 9 : 11
}

export type Aggrescan = { profil: number[]; fenster: number; a4vSA: number; na4vSS: number }

// codes: Einbuchstabencodes der Reste, N → C. null, wenn ein Rest nicht zu den 20 gehört oder das Peptid kürzer ist
// als ein Fenster mit beiden gedachten Resten
export function aggrescan(codes: string[]): Aggrescan | null {
  const n = codes.length
  if (!n || codes.some((c) => !(c in A3V))) return null
  const w = fensterbreite(n)
  const halb = (w - 1) / 2
  const kette = [(A3V.K + A3V.R) / 2, ...codes.map((c) => A3V[c]), (A3V.D + A3V.E) / 2] // Index 0 … n+1
  if (kette.length < w) return null
  const mitte = new Map<number, number>()
  for (let c = halb; c + halb < kette.length; c++) {
    let s = 0
    for (let k = c - halb; k <= c + halb; k++) s += kette[k]
    mitte.set(c, s / w)
  }
  const erste = halb
  const letzte = kette.length - 1 - halb
  const profil = codes.map((_, i) => {
    const pos = i + 1
    return mitte.get(Math.min(letzte, Math.max(erste, pos)))!
  })
  const summe = profil.reduce((s, x) => s + x, 0)
  return { profil, fenster: w, a4vSA: summe / n, na4vSS: (summe / n) * 100 }
}

// Hot Spots: Bereiche (1-basiert, einschließlich) mit mindestens 5 Resten über hst, ohne Prolin
export function hotSpots(codes: string[], profil: number[], hst: number): { von: number; bis: number }[] {
  const aus: { von: number; bis: number }[] = []
  let start = -1
  for (let i = 0; i <= codes.length; i++) {
    const drin = i < codes.length && profil[i] > hst && codes[i] !== 'P'
    if (drin && start < 0) start = i
    if (!drin && start >= 0) {
      if (i - start >= 5) aus.push({ von: start + 1, bis: i })
      start = -1
    }
  }
  return aus
}

// für einen Peptid-Ansatz: nur wenn alle Reste proteinogen und frei sind (wie GRAVY)
export function aggrescanPeptid(p: PeptidRoh): (Aggrescan & { codes: string[] }) | null {
  const r = reste(p)
  if (!r.length || r.some((x) => !x.frei || !x.code)) return null
  const codes = r.map((x) => x.code!)
  const a = aggrescan(codes)
  return a ? { ...a, codes } : null
}
