// Gedächtnis als Kugel (Wunsch vom 28.10.2026, nach der 3D-Ansicht in einem Video von Nate Herk): Lage der
// Notizen im Raum durch ein einfaches Kräftespiel. Jeder Ordner bekommt eine Richtung auf der Kugel, Verweise ziehen
// zusammen, alle Punkte stoßen sich ab. Ohne Zufall (feste Startwerte), damit die Kugel jedes Mal gleich aussieht.
// Hauptknoten sind die Notizen mit den meisten Verweisen, dazu der Einstieg.

export type Knoten3D = { id: string; gruppe: string; gewicht: number; x: number; y: number; z: number; grad: number; nabe: boolean }

// gleichmäßig verteilte Richtungen auf der Kugel (Fibonacci-Gitter)
function richtungen(n: number): [number, number, number][] {
  const aus: [number, number, number][] = []
  const gold = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : 1 - (2 * i) / (n - 1)
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    aus.push([Math.cos(gold * i) * r, y, Math.sin(gold * i) * r])
  }
  return aus
}

// fester Zufall: gleiche Eingabe, gleiche Kugel
function zufall(saat: number): () => number {
  let s = saat >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export function lege3D(
  eingabe: { id: string; gruppe: string; gewicht: number }[],
  kanten: { von: string; nach: string }[],
  start: string | null,
  runden = 260
): Knoten3D[] {
  const n = eingabe.length
  if (!n) return []
  const index = new Map(eingabe.map((k, i) => [k.id, i]))
  const paare = kanten.map((k) => [index.get(k.von), index.get(k.nach)] as const).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined && p[0] !== p[1])
  const grad = new Array<number>(n).fill(0)
  for (const [a, b] of paare) {
    grad[a]++
    grad[b]++
  }
  const gewicht = grad.map((g) => Math.sqrt(1 + g / 4))
  const gruppen = [...new Set(eingabe.map((k) => k.gruppe))].sort()
  const dir = richtungen(gruppen.length)
  const gDir = eingabe.map((k) => dir[gruppen.indexOf(k.gruppe)])
  const z = zufall(n * 7919 + paare.length)
  const p = eingabe.map((_k, i) => {
    const d = gDir[i]
    return [d[0] * 0.6 + (z() - 0.5) * 0.5, d[1] * 0.6 + (z() - 0.5) * 0.5, d[2] * 0.6 + (z() - 0.5) * 0.5]
  })
  const L = 1.6 / Math.cbrt(n) // gewünschte Länge eines Verweises
  for (let r = 0; r < runden; r++) {
    const schritt = 0.08 * (1 - r / runden) + 0.004
    const f = p.map(() => [0, 0, 0])
    // Abstoßen; stark verknüpfte Notizen stoßen sich stärker ab, sonst liegen die Hauptknoten in der Mitte aufeinander
    // (wie bei ForceAtlas2, Gewicht nach der Zahl der Verweise)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = p[i][0] - p[j][0]
        const dy = p[i][1] - p[j][1]
        const dz = p[i][2] - p[j][2]
        const d2 = dx * dx + dy * dy + dz * dz + 1e-4
        const k = (0.03 * L * L * gewicht[i] * gewicht[j]) / d2
        f[i][0] += dx * k
        f[i][1] += dy * k
        f[i][2] += dz * k
        f[j][0] -= dx * k
        f[j][1] -= dy * k
        f[j][2] -= dz * k
      }
    // Verweise ziehen auf ihre Länge
    for (const [a, b] of paare) {
      const dx = p[b][0] - p[a][0]
      const dy = p[b][1] - p[a][1]
      const dz = p[b][2] - p[a][2]
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6
      const k = (0.06 * (d - L)) / d
      f[a][0] += dx * k
      f[a][1] += dy * k
      f[a][2] += dz * k
      f[b][0] -= dx * k
      f[b][1] -= dy * k
      f[b][2] -= dz * k
    }
    // Ordner zu ihrer Richtung, alles zur Mitte; Notizen ohne Verweis stärker, sonst treiben sie weit hinaus und die
    // Kugel wirkt klein
    for (let i = 0; i < n; i++) {
      const d = gDir[i]
      const mitte = grad[i] ? 0.004 : 0.03
      for (let a = 0; a < 3; a++) {
        f[i][a] += (d[a] * 0.55 - p[i][a]) * 0.012
        f[i][a] -= p[i][a] * mitte
        p[i][a] += Math.max(-0.2, Math.min(0.2, f[i][a])) * (schritt / 0.08)
      }
    }
  }
  // auf den Radius 1 bringen (alle Punkte innerhalb, damit beim Drehen nichts aus dem Bild läuft), Mitte in den Ursprung
  const mitte = [0, 1, 2].map((a) => p.reduce((s, q) => s + q[a], 0) / n)
  for (const q of p) for (let a = 0; a < 3; a++) q[a] -= mitte[a]
  const rMax = Math.max(...p.map((q) => Math.hypot(q[0], q[1], q[2]))) || 1
  // Hauptknoten: die meistverknüpften (etwa jede fünfzehnte Notiz, mindestens drei Verweise) und der Einstieg
  const rang = [...grad.keys()].sort((a, b) => grad[b] - grad[a])
  const naben = new Set(rang.slice(0, Math.max(4, Math.round(n / 15))).filter((i) => grad[i] >= 3))
  return eingabe.map((k, i) => ({
    id: k.id,
    gruppe: k.gruppe,
    gewicht: k.gewicht,
    x: p[i][0] / rMax,
    y: p[i][1] / rMax,
    z: p[i][2] / rMax,
    grad: grad[i],
    nabe: naben.has(i) || k.id === start
  }))
}
