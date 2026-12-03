// Beschriftung der NMR-Vorschau: nur deutliche Peaks, die Zahlen in einer Reihe oben, bei dichten Multipletts
// auseinandergezogen (wie in MestReNova), und beim Öffnen der Bereich, in dem Signale liegen.

// Lage der Beschriftungen (x in Pixeln, aufsteigend): jede möglichst über ihrem Peak, aber mindestens abstand
// auseinander und innerhalb von links bis rechts. Gruppen, die sich drängen, rücken um ihre Mitte auseinander.
export function verteile(xs: number[], abstand: number, links: number, rechts: number): number[] {
  const n = xs.length
  if (!n) return []
  // mehr, als hineinpasst, geht nicht; dann eben enger
  const a = Math.min(abstand, n > 1 ? (rechts - links) / (n - 1) : abstand)
  // Gruppen bilden: zusammenhängende Peaks, die sich mit ihrem Platzbedarf überlappen, teilen sich eine Mitte
  type Gruppe = { start: number; anzahl: number; mitte: number }
  const gruppen: Gruppe[] = []
  for (let i = 0; i < n; i++) {
    gruppen.push({ start: i, anzahl: 1, mitte: xs[i] })
    // so lange zusammenlegen, wie die letzte Gruppe die vorletzte überdeckt
    while (gruppen.length > 1) {
      const g = gruppen[gruppen.length - 1]
      const v = gruppen[gruppen.length - 2]
      const vEnde = v.mitte + ((v.anzahl - 1) * a) / 2
      const gAnfang = g.mitte - ((g.anzahl - 1) * a) / 2
      if (gAnfang - vEnde >= a) break
      const anzahl = v.anzahl + g.anzahl
      let summe = 0
      for (let k = v.start; k < v.start + anzahl; k++) summe += xs[k]
      gruppen.splice(gruppen.length - 2, 2, { start: v.start, anzahl, mitte: summe / anzahl })
    }
  }
  const aus: number[] = []
  for (const g of gruppen) {
    const breite = (g.anzahl - 1) * a
    const anfang = Math.min(Math.max(g.mitte - breite / 2, links), rechts - breite)
    for (let k = 0; k < g.anzahl; k++) aus.push(anfang + k * a)
  }
  // am Rand zusammengeschobene Gruppen dürfen sich nicht wieder überdecken. Das Auseinanderschieben nach rechts kann
  // die letzten über den rechten Rand tragen (eine dichte Gruppe, die an eine einzelne Beschriftung links von ihr
  // stößt); dann rückt alles von rechts her wieder herein. Platz ist immer: a ist höchstens die Breite durch n − 1.
  for (let i = 1; i < n; i++) if (aus[i] < aus[i - 1] + a) aus[i] = aus[i - 1] + a
  if (aus[n - 1] > rechts) aus[n - 1] = rechts
  for (let i = n - 2; i >= 0; i--) if (aus[i] > aus[i + 1] - a) aus[i] = aus[i + 1] - a
  return aus
}

// Bereich mit Signal (ppm links > rechts): wo das Spektrum mehr als anteil der größten Höhe erreicht, mit etwas Rand.
// Null, wenn sich nichts abhebt; dann zeigt die Vorschau alles.
export function signalBereich(werte: ArrayLike<number>, ppmLinks: number, ppmRechts: number, anteil = 0.02): [number, number] | null {
  const n = werte.length
  if (n < 2) return null
  let max = -Infinity
  let min = Infinity
  for (let i = 0; i < n; i++) {
    if (werte[i] > max) max = werte[i]
    if (werte[i] < min) min = werte[i]
  }
  const grund = Math.min(0, min)
  const schwelle = grund + (max - grund) * anteil
  let erster = -1
  let letzter = -1
  for (let i = 0; i < n; i++) {
    if (werte[i] <= schwelle) continue
    if (erster < 0) erster = i
    letzter = i
  }
  if (erster < 0) return null
  const ppm = (i: number) => ppmLinks - ((ppmLinks - ppmRechts) * i) / (n - 1)
  let links = ppm(erster)
  let rechts = ppm(letzter)
  const rand = Math.max(0.3, (links - rechts) * 0.06)
  links = Math.min(ppmLinks, links + rand)
  rechts = Math.max(ppmRechts, rechts - rand)
  return links - rechts < (ppmLinks - ppmRechts) * 0.9 ? [links, rechts] : null
}
