import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SvgKontext, svgFarbe, svgSchrift } from '../src/shared/svgKontext.ts'

// Messen wie im Fenster, nur einfacher: jedes Zeichen halb so breit wie die Schrift hoch, "top" liegt 8 px über der Linie
const messen = {
  breite: (font: string, text: string) => (svgSchrift(font).groesse / 2) * text.length,
  grundlinie: (_font: string, art: string) => (art === 'top' ? 8 : art === 'middle' ? 4 : 0)
}

test('SVG: Linien, Flächen und Farben mit Deckkraft', () => {
  const g = new SvgKontext(messen)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, 100, 50)
  g.strokeStyle = 'rgba(31, 95, 191, 0.45)'
  g.lineWidth = 2
  g.setLineDash([3, 3])
  g.beginPath()
  g.moveTo(10, 10)
  g.lineTo(90.123, 40)
  g.stroke()
  const svg = g.ergebnis(100, 50)
  assert.match(svg, /<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="100" height="50" viewBox="0 0 100 50">/)
  assert.match(svg, /<path d="M0 0L100 0L100 50L0 50Z" fill="#ffffff"\/>/)
  assert.match(svg, /<path d="M10 10L90.12 40" fill="none" stroke="rgb\(31,95,191\)" stroke-width="2" stroke-opacity="0.45" stroke-dasharray="3 3"\/>/)
  assert.deepEqual(svgFarbe('rgba(1,2,3,0.5)'), { farbe: 'rgb(1,2,3)', deckkraft: 0.5 })
  assert.deepEqual(svgFarbe('#123456'), { farbe: '#123456', deckkraft: 1 })
})

test('SVG: Text mit Ausrichtung, gedreht, und Ausschnitt mit save/restore', () => {
  const g = new SvgKontext(messen)
  g.save()
  g.beginPath()
  g.rect(0, 0, 50, 50)
  g.clip()
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(60, 60)
  g.stroke()
  g.restore()
  g.font = '600 20px "Segoe UI", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.fillStyle = '#1f5fbf'
  g.fillText('7,26 & <x>', 30, 10)
  assert.equal(g.measureText('abcd').width, 40)
  g.save()
  g.translate(40, 80)
  g.rotate(-Math.PI / 2)
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillText('1,23', 0, 0)
  g.restore()
  const svg = g.ergebnis(100, 100)
  assert.match(svg, /<clipPath id="ausschnitt1"><path d="M0 0L50 0L50 50L0 50Z"\/><\/clipPath>/)
  assert.match(svg, /<g clip-path="url\(#ausschnitt1\)">\n<path d="M0 0L60 60"[^>]*\/>\n<\/g>/)
  // top: 8 px tiefer; Sonderzeichen geschützt; Familie mit einfachen Anführungszeichen
  assert.match(svg, /<text x="30" y="18" font-family="'Segoe UI', sans-serif" font-size="20" font-weight="600" text-anchor="middle" fill="#1f5fbf">7,26 &amp; &lt;x&gt;<\/text>/)
  // gedreht: Lage im gedrehten System, Drehung als Matrix
  assert.match(svg, /<text x="0" y="4" transform="matrix\(0 -1 1 0 40 80\)"[^>]*text-anchor="start"[^>]*>1,23<\/text>/)
  // jede geöffnete Gruppe ist wieder zu
  assert.equal((svg.match(/<g /g) ?? []).length, (svg.match(/<\/g>/g) ?? []).length)
})

test('SVG: Kreis und abgerundetes Rechteck als Bögen', () => {
  const g = new SvgKontext(messen)
  g.beginPath()
  g.arc(10, 10, 4, 0, 2 * Math.PI)
  g.fill()
  g.beginPath()
  g.roundRect(0, 0, 20, 10, 3)
  g.fill()
  const svg = g.ergebnis(20, 20)
  assert.match(svg, /<path d="M14 10A4 4 0 1 1 6 10A4 4 0 1 1 14 10Z"/)
  assert.match(svg, /<path d="M3 0L17 0A3 3 0 0 1 20 3L20 7A3 3 0 0 1 17 10L3 10A3 3 0 0 1 0 7L0 3A3 3 0 0 1 3 0Z"/)
})

test('SVG: Umriss eines Texts und kursive Schrift (Beschriftung des Lösungsmittels im NMR-Spektrum)', () => {
  assert.deepEqual(svgSchrift('italic 20px "Segoe UI", sans-serif'), { gewicht: 'normal', groesse: 20, familie: "'Segoe UI', sans-serif", kursiv: true })
  assert.deepEqual(svgSchrift('600 12px Arial'), { gewicht: '600', groesse: 12, familie: 'Arial' })
  const g = new SvgKontext(messen)
  g.font = 'italic 20px "Segoe UI", sans-serif'
  g.lineWidth = 3
  g.strokeStyle = '#ffffff'
  g.fillStyle = '#6a7480'
  g.strokeText('CDCl₃', 10, 20)
  g.fillText('CDCl₃', 10, 20)
  const svg = g.ergebnis(100, 40)
  const texte = svg.match(/<text[^>]*>CDCl₃<\/text>/g) ?? []
  assert.equal(texte.length, 2)
  assert.match(texte[0], /font-style="italic"[^>]*fill="none" stroke="#ffffff" stroke-width="3"/)
  assert.match(texte[1], /font-size="20"[^>]*font-style="italic"[^>]*fill="#6a7480"/)
})
