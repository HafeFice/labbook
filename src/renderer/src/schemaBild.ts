// Leeren Rand um ein Schema-SVG (z. B. aus Ketcher) beim Anzeigen abschneiden, damit die Zeichnung den Kasten
// füllt. Die Datei bleibt, wie sie ist; nur der sichtbare Ausschnitt (viewBox) wird eng um die Zeichnung gelegt.
export function ohneRandSvg(text: string): string {
  try {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const svg = doc.documentElement
    if (svg.nodeName !== 'svg' || doc.querySelector('parsererror')) return text
    // ausmessen geht nur im Dokument: unsichtbar und weit außerhalb einhängen
    const huelle = document.createElement('div')
    huelle.style.cssText = 'position:fixed;left:-200000px;top:0;visibility:hidden;pointer-events:none'
    const kopie = document.importNode(svg, true) as unknown as SVGSVGElement
    huelle.appendChild(kopie)
    document.body.appendChild(huelle)
    try {
      const ctm = kopie.getScreenCTM()
      if (!ctm) return text
      const zurueck = ctm.inverse()
      const vb = kopie.viewBox.baseVal
      const flaeche = vb && vb.width && vb.height ? vb.width * vb.height : 0
      const pt = kopie.createSVGPoint()
      const inNutzer = (x: number, y: number) => {
        pt.x = x
        pt.y = y
        return pt.matrixTransform(zurueck)
      }
      let x0 = Infinity
      let y0 = Infinity
      let x1 = -Infinity
      let y1 = -Infinity
      for (const el of kopie.querySelectorAll('path, text, line, polyline, polygon, circle, ellipse, rect, use, image')) {
        if (el.closest('defs, clipPath, mask, marker, pattern')) continue
        const r = el.getBoundingClientRect()
        if (!r.width && !r.height) continue
        const a = inNutzer(r.left, r.top)
        const b = inNutzer(r.right, r.bottom)
        const l = Math.min(a.x, b.x)
        const o = Math.min(a.y, b.y)
        const re = Math.max(a.x, b.x)
        const u = Math.max(a.y, b.y)
        // eine Hintergrundfläche (fast so groß wie das ganze Bild) zählt nicht als Zeichnung
        if (el.tagName === 'rect' && flaeche && (re - l) * (u - o) > 0.6 * flaeche) continue
        x0 = Math.min(x0, l)
        y0 = Math.min(y0, o)
        x1 = Math.max(x1, re)
        y1 = Math.max(y1, u)
      }
      if (!Number.isFinite(x0) || x1 - x0 < 1 || y1 - y0 < 1) return text
      const rand = 0.025 * Math.max(x1 - x0, y1 - y0)
      const b = x1 - x0 + 2 * rand
      const h = y1 - y0 + 2 * rand
      svg.setAttribute('viewBox', `${(x0 - rand).toFixed(2)} ${(y0 - rand).toFixed(2)} ${b.toFixed(2)} ${h.toFixed(2)}`)
      svg.setAttribute('width', b.toFixed(2))
      svg.setAttribute('height', h.toFixed(2))
      svg.removeAttribute('preserveAspectRatio')
      return new XMLSerializer().serializeToString(svg)
    } finally {
      huelle.remove()
    }
  } catch {
    return text
  }
}
