// Kleine Strukturbilder (Skelettformel) aus einem Molfile V2000 mit 2D-Koordinaten, als SVG. Für die Knoten im
// Stammbaum; die Koordinaten rechnet Indigo, gezeichnet wird hier schlicht im Stil der Schemata: C ohne Beschriftung,
// Heteroatome mit Wasserstoffen und Ladung, Doppelbindungen im Ring nach innen versetzt.

type Atom = { x: number; y: number; el: string; ladung: number }
type Bindung = { a: number; b: number; ordnung: number }

export function liesMolfile(mol: string): { atome: Atom[]; bindungen: Bindung[] } | null {
  const z = mol.split(/\r?\n/)
  const kopf = z[3]
  if (!kopf || !/V2000/.test(kopf)) return null
  const na = Number(kopf.slice(0, 3))
  const nb = Number(kopf.slice(3, 6))
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return null
  const atome: Atom[] = []
  for (let i = 0; i < na; i++) {
    const l = z[4 + i] ?? ''
    const alt = Number(l.slice(36, 39)) || 0 // alte Ladungsangabe: 1 = +3 … 3 = +1, 5 = -1 …
    atome.push({ x: Number(l.slice(0, 10)), y: Number(l.slice(10, 20)), el: l.slice(31, 34).trim(), ladung: alt ? 4 - alt : 0 })
  }
  const bindungen: Bindung[] = []
  for (let i = 0; i < nb; i++) {
    const l = z[4 + na + i] ?? ''
    bindungen.push({ a: Number(l.slice(0, 3)) - 1, b: Number(l.slice(3, 6)) - 1, ordnung: Number(l.slice(6, 9)) || 1 })
  }
  for (const l of z.slice(4 + na + nb)) {
    if (!l.startsWith('M  CHG')) continue
    const w = l.slice(6).trim().split(/\s+/).map(Number)
    for (let i = 1; i + 1 < w.length; i += 2) if (atome[w[i] - 1]) atome[w[i] - 1].ladung = w[i + 1]
  }
  return { atome, bindungen }
}

const VALENZ: Record<string, number> = { N: 3, O: 2, S: 2, P: 3, F: 1, Cl: 1, Br: 1, I: 1, B: 3, Se: 2 }

// Liegt die Bindung in einem Ring? (ohne sie sind beide Enden noch verbunden)
function imRing(i: number, bindungen: Bindung[], n: number): boolean {
  const { a, b } = bindungen[i]
  const nb: number[][] = Array.from({ length: n }, () => [])
  bindungen.forEach((x, j) => {
    if (j === i) return
    nb[x.a].push(x.b)
    nb[x.b].push(x.a)
  })
  const gesehen = new Set([a])
  const stapel = [a]
  while (stapel.length) {
    const v = stapel.pop()!
    if (v === b) return true
    for (const w of nb[v]) if (!gesehen.has(w)) (gesehen.add(w), stapel.push(w))
  }
  return false
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export function molfileAlsSvg(mol: string, breite = 152, hoehe = 88): string | null {
  const m = liesMolfile(mol)
  if (!m || !m.atome.length) return null
  const { atome, bindungen } = m
  const xs = atome.map((a) => a.x)
  const ys = atome.map((a) => a.y)
  const rand = 9
  const spanne = Math.max(1e-6, Math.max(...xs) - Math.min(...xs))
  const hoeheM = Math.max(1e-6, Math.max(...ys) - Math.min(...ys))
  const f = Math.min((breite - 2 * rand) / spanne, (hoehe - 2 * rand) / hoeheM, 20)
  const ox = (breite - spanne * f) / 2 - Math.min(...xs) * f
  const oy = (hoehe - hoeheM * f) / 2 + Math.max(...ys) * f
  const p = atome.map((a) => ({ x: ox + a.x * f, y: oy - a.y * f }))
  const nachbarn: number[][] = atome.map(() => [])
  for (const b of bindungen) {
    nachbarn[b.a]?.push(b.b)
    nachbarn[b.b]?.push(b.a)
  }
  const beschriftet = atome.map((a, i) => a.el !== 'C' || a.ladung !== 0 || nachbarn[i].length === 0)
  // Schrift im Verhältnis zur Bindungslänge (wie in ChemDraw); bei großen Molekülen kleiner statt ineinander
  const schrift = Math.max(3, Math.min(11, f * 0.55))
  const kurz = schrift * 0.62 // so weit endet eine Bindung vor einer Beschriftung
  const linie = Math.max(0.45, Math.min(1.4, f * 0.07))
  const teile: string[] = []
  const strich = (x1: number, y1: number, x2: number, y2: number) =>
    teile.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`)

  bindungen.forEach((b, i) => {
    const A = p[b.a]
    const B = p[b.b]
    if (!A || !B) return
    const dx = B.x - A.x
    const dy = B.y - A.y
    const l = Math.hypot(dx, dy) || 1
    const ux = dx / l
    const uy = dy / l
    const a0 = beschriftet[b.a] ? kurz : 0
    const b0 = beschriftet[b.b] ? kurz : 0
    const x1 = A.x + ux * a0
    const y1 = A.y + uy * a0
    const x2 = B.x - ux * b0
    const y2 = B.y - uy * b0
    const nx = -uy
    const ny = ux
    const abst = Math.max(1, Math.min(3.2, f * 0.16))
    if (b.ordnung === 2 && imRing(i, bindungen, atome.length)) {
      // zweite Linie zur Ringmitte hin (Seite mit den meisten Nachbarn), etwas kürzer
      const seite = [...nachbarn[b.a], ...nachbarn[b.b]]
        .filter((k) => k !== b.a && k !== b.b)
        .reduce((s, k) => s + Math.sign((p[k].x - A.x) * nx + (p[k].y - A.y) * ny), 0)
      const r = seite >= 0 ? 1 : -1
      strich(x1, y1, x2, y2)
      const k = 0.15 * l
      strich(A.x + ux * Math.max(k, a0) + nx * abst * r, A.y + uy * Math.max(k, a0) + ny * abst * r, B.x - ux * Math.max(k, b0) + nx * abst * r, B.y - uy * Math.max(k, b0) + ny * abst * r)
    } else if (b.ordnung === 2) {
      strich(x1 + (nx * abst) / 2, y1 + (ny * abst) / 2, x2 + (nx * abst) / 2, y2 + (ny * abst) / 2)
      strich(x1 - (nx * abst) / 2, y1 - (ny * abst) / 2, x2 - (nx * abst) / 2, y2 - (ny * abst) / 2)
    } else if (b.ordnung === 3) {
      strich(x1, y1, x2, y2)
      strich(x1 + nx * abst, y1 + ny * abst, x2 + nx * abst, y2 + ny * abst)
      strich(x1 - nx * abst, y1 - ny * abst, x2 - nx * abst, y2 - ny * abst)
    } else strich(x1, y1, x2, y2)
  })

  const texte: string[] = []
  atome.forEach((a, i) => {
    if (!beschriftet[i]) return
    const bindungsSumme = bindungen.filter((b) => b.a === i || b.b === i).reduce((s, b) => s + Math.min(3, b.ordnung), 0)
    const v = VALENZ[a.el]
    const h = v === undefined ? 0 : Math.max(0, v + (a.el === 'N' || a.el === 'P' ? a.ladung : -Math.abs(a.ladung)) - bindungsSumme)
    // H nach links, wenn die Bindungen nach rechts gehen
    const rechts = nachbarn[i].some((k) => p[k].x > p[i].x + 1)
    const hText = h ? (h > 1 ? `H<tspan dy="2" font-size="${(schrift * 0.75).toFixed(1)}">${h}</tspan>` : 'H') : ''
    const ladung = a.ladung ? `<tspan dy="-4" font-size="${(schrift * 0.75).toFixed(1)}">${Math.abs(a.ladung) > 1 ? Math.abs(a.ladung) : ''}${a.ladung > 0 ? '+' : '−'}</tspan>` : ''
    const inhalt = h && rechts ? `${hText}<tspan dy="${h > 1 ? -2 : 0}">${esc(a.el)}</tspan>${ladung}` : `${esc(a.el)}${hText}${ladung}`
    const anker = h && rechts ? 'end' : h ? 'start' : 'middle'
    const x = anker === 'end' ? p[i].x + schrift * 0.4 * a.el.length : anker === 'start' ? p[i].x - schrift * 0.35 * a.el.length : p[i].x
    texte.push(`<text x="${x.toFixed(1)}" y="${(p[i].y + schrift * 0.36).toFixed(1)}" text-anchor="${anker}">${inhalt}</text>`)
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${breite} ${hoehe}" width="${breite}" height="${hoehe}">` +
    `<g stroke="#1f2630" stroke-width="${linie.toFixed(2)}" stroke-linecap="round">${teile.join('')}</g>` +
    `<g font-family="Arial, Helvetica, sans-serif" font-size="${schrift.toFixed(1)}" fill="#1f2630">${texte.join('')}</g></svg>`
  )
}
