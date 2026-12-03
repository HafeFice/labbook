// Zwei Fassungen eines Textes zusammenführen, die beide von derselben Grundlage ausgehen (Dreiwege-Abgleich je Zeile,
// wie bei git): meins = hier bearbeitet, jetzt = inzwischen in der Datei (anderer Rechner, Claude, Obsidian). Liegen
// die Änderungen an verschiedenen Stellen, kommen beide hinein. Berühren sie dieselben oder direkt benachbarte
// Zeilen und sind nicht gleich, wird nicht geraten: Ergebnis null, dann entscheidet der Nutzer.

// Paare gleicher Zeilen (Index in a, Index in b) einer längsten gemeinsamen Teilfolge, aufsteigend
function gleichePaare(a: string[], b: string[]): [number, number][] {
  const n = a.length
  const m = b.length
  const l = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) l[i][j] = a[i] === b[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1])
  const paare: [number, number][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) paare.push([i++, j++])
    else if (l[i + 1][j] >= l[i][j + 1]) i++
    else j++
  }
  return paare
}

const gleich = (x: string[], y: string[]) => x.length === y.length && x.every((z, k) => z === y[k])

export function fuehreZusammen(basis: string, meins: string, jetzt: string): string | null {
  const zeilen = (t: string) => t.replace(/\r\n/g, '\n').split('\n')
  const o = zeilen(basis)
  const a = zeilen(meins)
  const b = zeilen(jetzt)
  const nachA = new Map(gleichePaare(o, a))
  const nachB = new Map(gleichePaare(o, b))
  const aus: string[] = []
  let io = 0
  let ia = 0
  let ib = 0
  for (;;) {
    // nächste Zeile der Grundlage, die in beiden Fassungen unverändert steht
    let i = io
    while (i < o.length && !(nachA.has(i) && nachB.has(i))) i++
    const ea = i < o.length ? nachA.get(i)! : a.length
    const eb = i < o.length ? nachB.get(i)! : b.length
    const stueckO = o.slice(io, i)
    const stueckA = a.slice(ia, ea)
    const stueckB = b.slice(ib, eb)
    if (gleich(stueckA, stueckO)) aus.push(...stueckB)
    else if (gleich(stueckB, stueckO) || gleich(stueckA, stueckB)) aus.push(...stueckA)
    else return null
    if (i >= o.length) break
    aus.push(o[i])
    io = i + 1
    ia = ea + 1
    ib = eb + 1
  }
  return aus.join('\n')
}
