// Zeichenfläche, die statt Pixeln ein SVG schreibt (Export von Laborbuch NMR als Vektorgrafik, Merkliste vom
// 26.10.2026). Sie kann genau die Befehle der Canvas-Zeichenfläche, die zeichne() in nmr/zeichnen.ts benutzt; so
// sieht das SVG aus wie das Bild auf dem Bildschirm und es gibt nur eine Zeichenfunktion. Schriftbreiten und die Lage
// der Grundlinie misst der Aufrufer (im Fenster mit einer echten Zeichenfläche), damit Texte gleich ausgerichtet sind.

export type Messen = {
  breite: (font: string, text: string) => number
  // Abstand von der gewählten Grundlinie (top, middle, …) zur normalen Schriftlinie (alphabetic), nach unten positiv
  grundlinie: (font: string, art: string) => number
}

type Matrix = [number, number, number, number, number, number] // a b c d e f wie in setTransform
type Zustand = {
  m: Matrix
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  lineJoin: string
  lineCap: string
  font: string
  textAlign: string
  textBaseline: string
  strich: number[]
  gruppen: number // offene <g> mit Ausschnitt, die restore() wieder schließt
}

const z2 = (v: number) => {
  const r = Math.round(v * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}
const schutz = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// rgba(…) als Farbe und Deckkraft getrennt (manche Programme, z. B. ältere Office-Fassungen, lesen rgba nicht)
export function svgFarbe(f: string): { farbe: string; deckkraft: number } {
  const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/i.exec(f.trim())
  if (m) return { farbe: `rgb(${m[1]},${m[2]},${m[3]})`, deckkraft: Number(m[4]) }
  return { farbe: f, deckkraft: 1 }
}

// "600 22px "Segoe UI", sans-serif" → Gewicht, Größe, Familie
export function svgSchrift(font: string): { gewicht: string; groesse: number; familie: string; kursiv?: true } {
  const m = /^\s*(?:(italic|oblique)\s+)?(?:(normal|bold|\d{3})\s+)?([\d.]+)px\s+(.+)$/.exec(font)
  if (!m) return { gewicht: 'normal', groesse: 10, familie: 'sans-serif' }
  return { gewicht: m[2] ?? 'normal', groesse: Number(m[3]), familie: m[4].replace(/"/g, "'"), ...(m[1] ? { kursiv: true as const } : {}) }
}

export class SvgKontext {
  private teile: string[] = []
  private defs: string[] = []
  private pfad: string[] = []
  private stapel: Zustand[] = []
  private nr = 0
  private z: Zustand = {
    m: [1, 0, 0, 1, 0, 0],
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    strich: [],
    gruppen: 0
  }
  private messen: Messen
  constructor(messen: Messen) {
    this.messen = messen
  }

  get fillStyle() { return this.z.fillStyle }
  set fillStyle(v: string) { this.z.fillStyle = v }
  get strokeStyle() { return this.z.strokeStyle }
  set strokeStyle(v: string) { this.z.strokeStyle = v }
  get lineWidth() { return this.z.lineWidth }
  set lineWidth(v: number) { this.z.lineWidth = v }
  get lineJoin() { return this.z.lineJoin }
  set lineJoin(v: string) { this.z.lineJoin = v }
  get lineCap() { return this.z.lineCap }
  set lineCap(v: string) { this.z.lineCap = v }
  get font() { return this.z.font }
  set font(v: string) { this.z.font = v }
  get textAlign() { return this.z.textAlign }
  set textAlign(v: string) { this.z.textAlign = v }
  get textBaseline() { return this.z.textBaseline }
  set textBaseline(v: string) { this.z.textBaseline = v }

  private p(x: number, y: number): string {
    const [a, b, c, d, e, f] = this.z.m
    return `${z2(a * x + c * y + e)} ${z2(b * x + d * y + f)}`
  }
  private massstab() {
    const [a, b, c, d] = this.z.m
    return Math.sqrt(Math.abs(a * d - b * c)) || 1
  }

  save() {
    this.stapel.push({ ...this.z, m: [...this.z.m] as Matrix, strich: [...this.z.strich] })
    this.z.gruppen = 0
  }
  restore() {
    for (let i = 0; i < this.z.gruppen; i++) this.teile.push('</g>')
    const alt = this.stapel.pop()
    if (alt) this.z = alt
  }
  translate(x: number, y: number) {
    const [a, b, c, d, e, f] = this.z.m
    this.z.m = [a, b, c, d, a * x + c * y + e, b * x + d * y + f]
  }
  rotate(w: number) {
    const [a, b, c, d, e, f] = this.z.m
    const co = Math.cos(w)
    const si = Math.sin(w)
    this.z.m = [a * co + c * si, b * co + d * si, -a * si + c * co, -b * si + d * co, e, f]
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.z.m = [a, b, c, d, e, f]
  }
  setLineDash(s: number[]) {
    this.z.strich = [...s]
  }
  clearRect() {
    // das SVG fängt leer an; der Hintergrund kommt mit fillRect
  }

  beginPath() {
    this.pfad = []
  }
  moveTo(x: number, y: number) {
    this.pfad.push(`M${this.p(x, y)}`)
  }
  lineTo(x: number, y: number) {
    this.pfad.push(`L${this.p(x, y)}`)
  }
  closePath() {
    this.pfad.push('Z')
  }
  rect(x: number, y: number, w: number, h: number) {
    this.pfad.push(`M${this.p(x, y)}L${this.p(x + w, y)}L${this.p(x + w, y + h)}L${this.p(x, y + h)}Z`)
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    const q = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))
    const rr = z2(q * this.massstab())
    const bogen = (x1: number, y1: number) => `A${rr} ${rr} 0 0 1 ${this.p(x1, y1)}`
    this.pfad.push(
      `M${this.p(x + q, y)}L${this.p(x + w - q, y)}${bogen(x + w, y + q)}L${this.p(x + w, y + h - q)}${bogen(x + w - q, y + h)}` +
        `L${this.p(x + q, y + h)}${bogen(x, y + h - q)}L${this.p(x, y + q)}${bogen(x + q, y)}Z`
    )
  }
  // nur ganze Kreise und Bögen im Uhrzeigersinn (mehr braucht zeichne nicht)
  arc(x: number, y: number, r: number, a0: number, a1: number) {
    const rr = z2(r * this.massstab())
    const ganz = a1 - a0 >= 2 * Math.PI - 1e-9
    const pt = (w: number) => this.p(x + r * Math.cos(w), y + r * Math.sin(w))
    if (ganz) {
      this.pfad.push(`M${pt(a0)}A${rr} ${rr} 0 1 1 ${pt(a0 + Math.PI)}A${rr} ${rr} 0 1 1 ${pt(a0)}Z`)
      return
    }
    const gross = a1 - a0 > Math.PI ? 1 : 0
    this.pfad.push(`${this.pfad.length ? 'L' : 'M'}${pt(a0)}A${rr} ${rr} 0 ${gross} 1 ${pt(a1)}`)
  }

  private strichArt(): string {
    const { farbe, deckkraft } = svgFarbe(this.z.strokeStyle)
    const breite = this.z.lineWidth * this.massstab()
    let s = ` fill="none" stroke="${schutz(farbe)}" stroke-width="${z2(breite)}"`
    if (deckkraft < 1) s += ` stroke-opacity="${z2(deckkraft)}"`
    if (this.z.lineJoin !== 'miter') s += ` stroke-linejoin="${this.z.lineJoin}"`
    if (this.z.lineCap !== 'butt') s += ` stroke-linecap="${this.z.lineCap}"`
    if (this.z.strich.length) s += ` stroke-dasharray="${this.z.strich.map(z2).join(' ')}"`
    return s
  }
  private fuellArt(): string {
    const { farbe, deckkraft } = svgFarbe(this.z.fillStyle)
    return ` fill="${schutz(farbe)}"${deckkraft < 1 ? ` fill-opacity="${z2(deckkraft)}"` : ''}`
  }
  stroke() {
    if (this.pfad.length) this.teile.push(`<path d="${this.pfad.join('')}"${this.strichArt()}/>`)
  }
  fill() {
    if (this.pfad.length) this.teile.push(`<path d="${this.pfad.join('')}"${this.fuellArt()}/>`)
  }
  clip() {
    const id = `ausschnitt${++this.nr}`
    this.defs.push(`<clipPath id="${id}"><path d="${this.pfad.join('')}"/></clipPath>`)
    this.teile.push(`<g clip-path="url(#${id})">`)
    this.z.gruppen++
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.teile.push(`<path d="M${this.p(x, y)}L${this.p(x + w, y)}L${this.p(x + w, y + h)}L${this.p(x, y + h)}Z"${this.fuellArt()}/>`)
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.teile.push(`<path d="M${this.p(x, y)}L${this.p(x + w, y)}L${this.p(x + w, y + h)}L${this.p(x, y + h)}Z"${this.strichArt()}/>`)
  }

  measureText(text: string): { width: number } {
    return { width: this.messen.breite(this.z.font, text) }
  }
  fillText(text: string, x: number, y: number) {
    this.text(text, x, y, this.fuellArt())
  }
  // Umriss eines Texts (heller Rand hinter einer Beschriftung, damit sie auf der Linie lesbar bleibt)
  strokeText(text: string, x: number, y: number) {
    this.text(text, x, y, this.strichArt())
  }
  private text(text: string, x: number, y: number, art: string) {
    const s = svgSchrift(this.z.font)
    const anker = this.z.textAlign === 'center' ? 'middle' : this.z.textAlign === 'right' || this.z.textAlign === 'end' ? 'end' : 'start'
    const dy = this.messen.grundlinie(this.z.font, this.z.textBaseline)
    const [a, b, c, d, e, f] = this.z.m
    const gedreht = Math.abs(b) > 1e-9 || Math.abs(c) > 1e-9 || Math.abs(a - 1) > 1e-9 || Math.abs(d - 1) > 1e-9
    const lage = gedreht ? ` x="${z2(x)}" y="${z2(y + dy)}" transform="matrix(${[a, b, c, d, e, f].map(z2).join(' ')})"` : ` x="${z2(x + e)}" y="${z2(y + dy + f)}"`
    const gewicht = (s.gewicht !== 'normal' ? ` font-weight="${s.gewicht}"` : '') + (s.kursiv ? ' font-style="italic"' : '')
    this.teile.push(`<text${lage} font-family="${schutz(s.familie)}" font-size="${z2(s.groesse)}"${gewicht} text-anchor="${anker}"${art}>${schutz(text)}</text>`)
  }

  ergebnis(breite: number, hoehe: number): string {
    while (this.stapel.length) this.restore()
    for (; this.z.gruppen > 0; this.z.gruppen--) this.teile.push('</g>')
    const defs = this.defs.length ? `<defs>${this.defs.join('')}</defs>\n` : ''
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}" viewBox="0 0 ${breite} ${hoehe}">\n${defs}${this.teile.join('\n')}\n</svg>\n`
  }
}
