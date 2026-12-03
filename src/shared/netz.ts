// Gedächtnis von Claude als Netz: Notizen sind Knoten, Verweise Kanten. Wichtig für Claude ist, was es von INDEX.md
// aus über Verweise erreicht; was nicht erreichbar ist, findet Claude nur durch Suchen. Angeordnet wird mit einer
// einfachen Kräfte-Rechnung (Knoten stoßen sich ab, Kanten ziehen an, Notizen eines Ordners halten zusammen).
// Rein rechnerisch und immer gleich (kein Zufall), damit das Bild bei jedem Öffnen gleich aussieht.

export type NetzEingabe = { id: string; gruppe: string; gewicht: number }
export type NetzKnoten = NetzEingabe & { x: number; y: number; tiefe: number | null }

export function erreichbar(knoten: string[], kanten: { von: string; nach: string }[], start: string | null): Map<string, number> {
  const tiefe = new Map<string, number>()
  if (!start || !knoten.includes(start)) return tiefe
  const nach = new Map<string, string[]>()
  for (const k of kanten) nach.set(k.von, [...(nach.get(k.von) ?? []), k.nach])
  tiefe.set(start, 0)
  const schlange = [start]
  while (schlange.length) {
    const id = schlange.shift()!
    for (const n of nach.get(id) ?? []) {
      if (tiefe.has(n)) continue
      tiefe.set(n, tiefe.get(id)! + 1)
      schlange.push(n)
    }
  }
  return tiefe
}

// abstand: so weit mindestens auseinander (am Ende nachgeschoben), damit sich Punkte nicht überdecken
export function ordneNetz(eingabe: NetzEingabe[], kanten: { von: string; nach: string }[], start: string | null, breite = 1000, hoehe = 700, abstand = 0): NetzKnoten[] {
  const tiefe = erreichbar(
    eingabe.map((k) => k.id),
    kanten,
    start
  )
  const n = eingabe.length
  const gruppen = [...new Set(eingabe.map((k) => k.gruppe))].sort()
  // Anfang: Gruppen auf einem Kreis, Notizen einer Gruppe darum herum (immer gleich)
  const k = eingabe.map((e, i) => {
    const g = gruppen.indexOf(e.gruppe)
    const w = (2 * Math.PI * g) / Math.max(1, gruppen.length)
    const r = Math.min(breite, hoehe) * 0.3
    const innen = (2 * Math.PI * i) / Math.max(1, n)
    return { ...e, x: breite / 2 + r * Math.cos(w) + 40 * Math.cos(innen * 7), y: hoehe / 2 + r * Math.sin(w) + 40 * Math.sin(innen * 7), tiefe: tiefe.get(e.id) ?? null }
  })
  const index = new Map(k.map((x, i) => [x.id, i]))
  const paare = kanten.map((x) => [index.get(x.von), index.get(x.nach)]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined)
  const ideal = Math.sqrt((breite * hoehe) / Math.max(1, n)) * 0.75
  let temperatur = breite / 8
  for (let runde = 0; runde < 350; runde++) {
    const dx = new Array<number>(n).fill(0)
    const dy = new Array<number>(n).fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let ax = k[i].x - k[j].x
        let ay = k[i].y - k[j].y
        let d = Math.hypot(ax, ay)
        if (d < 0.01) ((ax = 0.01 * (i - j)), (ay = 0.01), (d = 0.02))
        const f = (ideal * ideal) / d
        dx[i] += (ax / d) * f
        dy[i] += (ay / d) * f
        dx[j] -= (ax / d) * f
        dy[j] -= (ay / d) * f
      }
    }
    for (const [a, b] of paare) {
      const ax = k[a].x - k[b].x
      const ay = k[a].y - k[b].y
      const d = Math.max(0.01, Math.hypot(ax, ay))
      const f = (d * d) / ideal
      dx[a] -= (ax / d) * f
      dy[a] -= (ay / d) * f
      dx[b] += (ax / d) * f
      dy[b] += (ay / d) * f
    }
    // Zusammenhalt der Ordner und Zug zur Mitte
    const mitten = new Map<string, { x: number; y: number; n: number }>()
    for (const x of k) {
      const m = mitten.get(x.gruppe) ?? { x: 0, y: 0, n: 0 }
      mitten.set(x.gruppe, { x: m.x + x.x, y: m.y + x.y, n: m.n + 1 })
    }
    k.forEach((x, i) => {
      const m = mitten.get(x.gruppe)!
      dx[i] += (m.x / m.n - x.x) * 0.025 + (breite / 2 - x.x) * 0.01
      dy[i] += (m.y / m.n - x.y) * 0.025 + (hoehe / 2 - x.y) * 0.01
    })
    k.forEach((x, i) => {
      const d = Math.max(0.01, Math.hypot(dx[i], dy[i]))
      const s = Math.min(d, temperatur)
      x.x = Math.min(breite - 30, Math.max(30, x.x + (dx[i] / d) * s))
      x.y = Math.min(hoehe - 30, Math.max(30, x.y + (dy[i] / d) * s))
    })
    temperatur *= 0.985
  }
  // Überdeckungen auflösen: zu nahe Paare auseinanderschieben, mehrmals (immer gleich, kein Zufall), ohne Rahmen;
  // danach alles gleichmäßig in den Rahmen einpassen (die Abstände bleiben im Verhältnis)
  if (abstand > 0) {
    for (let runde = 0; runde < 200; runde++) {
      let bewegt = false
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          let ax = k[j].x - k[i].x
          let ay = k[j].y - k[i].y
          let d = Math.hypot(ax, ay)
          if (d >= abstand) continue
          if (d < 0.01) ((ax = 1), (ay = (i % 7) / 7), (d = Math.hypot(ax, ay)))
          const schub = (abstand - d) / 2 + 0.01
          k[i].x -= (ax / d) * schub
          k[i].y -= (ay / d) * schub
          k[j].x += (ax / d) * schub
          k[j].y += (ay / d) * schub
          bewegt = true
        }
      if (!bewegt) break
    }
    const xs = k.map((x) => x.x)
    const ys = k.map((x) => x.y)
    const x0 = Math.min(...xs)
    const y0 = Math.min(...ys)
    const w = Math.max(1, Math.max(...xs) - x0)
    const h = Math.max(1, Math.max(...ys) - y0)
    const f = Math.min((breite - 60) / w, (hoehe - 60) / h)
    const rx = (breite - w * f) / 2
    const ry = (hoehe - h * f) / 2
    for (const x of k) {
      x.x = rx + (x.x - x0) * f
      x.y = ry + (x.y - y0) * f
    }
  }
  return k
}
