// Gedächtnis als drehbare Kugel (Wunsch vom 28.10.2026): auf einer Zeichenfläche (canvas) selbst gezeichnet,
// ohne weitere Bibliothek. Ziehen dreht, das Mausrad zoomt, ohne Maus dreht sie sich langsam weiter. Hinten Liegendes
// ist kleiner und blasser. Hauptknoten (die meistverknüpften Notizen und der Einstieg) sind größer, haben einen Hof
// und tragen immer ihren Namen; die übrigen zeigen ihn beim Darüberfahren.
import { useEffect, useRef, type ReactNode } from 'react'
import type { Knoten3D } from '../../shared/netz3d'
import { t } from '../../shared/sprache'

type Props = {
  knoten: Knoten3D[]
  kanten: { von: string; nach: string }[]
  farbe: (gruppe: string) => string
  beschriftung: (id: string) => string
  gewaehlt: string | null
  waehle: (id: string) => void
  markiert: string | null
  markiere: (id: string | null) => void
  kopf: ReactNode
  fuss?: ReactNode
}

const ABSTAND = 3.4 // Abstand der Kamera vom Mittelpunkt (Radius der Kugel 1)
const GRUND = '248, 248, 247' // Farbe des Grunds für die Umrandung der Namen

export function Netz3D(props: Props) {
  const flaeche = useRef<HTMLCanvasElement>(null)
  const aktuell = useRef(props)
  aktuell.current = props
  // ox, oy: Verschiebung in Bildschirm-Pixeln (rechte Maustaste, Zoomen zur Maus hin)
  const sicht = useRef({ gier: 0.6, neigung: -0.28, zoom: 1.2, ruhe: 0, ox: 0, oy: 0 })
  // Zoom mit den Knöpfen: zur Mitte hin, ganz herausgezoomt wieder mittig (wie beim Mausrad)
  const zoomMitte = (f: number) => {
    const s = sicht.current
    s.ruhe = performance.now()
    const alt = s.zoom
    s.zoom = Math.max(0.4, Math.min(12, s.zoom * f))
    const q = s.zoom / alt
    s.ox *= q
    s.oy *= q
    if (s.zoom <= 1) {
      s.ox *= 0.5
      s.oy *= 0.5
    }
  }
  // schieben: rechte Maustaste (oder Umschalt) verschiebt statt zu drehen
  const ziehen = useRef<{ x: number; y: number; gier: number; neigung: number; ox: number; oy: number; schieben: boolean; bewegt: boolean; id: number } | null>(null)
  // Lage der Punkte am Bildschirm aus dem letzten Bild, für Maus und Klick
  const orte = useRef<{ id: string; x: number; y: number; r: number; tiefe: number }[]>([])

  useEffect(() => {
    let lauf = 0
    const zeichne = () => {
      lauf = requestAnimationFrame(zeichne)
      const c = flaeche.current
      if (!c) return
      const p = aktuell.current
      const s = sicht.current
      const dpr = window.devicePixelRatio || 1
      const w = c.clientWidth
      const h = c.clientHeight
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr)
        c.height = Math.round(h * dpr)
      }
      const g = c.getContext('2d')
      if (!g || !w || !h) return
      // ohne Maus und ohne Ziehen dreht sie sich langsam weiter
      if (!ziehen.current && !p.markiert && performance.now() - s.ruhe > 2500) s.gier += 0.0016
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      const cg = Math.cos(s.gier)
      const sg = Math.sin(s.gier)
      const cn = Math.cos(s.neigung)
      const sn = Math.sin(s.neigung)
      const massstab = Math.min(w, h - 50) * 0.36 * s.zoom
      const mx = w / 2 + s.ox
      const my = 50 + (h - 50) / 2 + s.oy
      const lage = new Map<string, { x: number; y: number; tiefe: number; f: number }>()
      for (const k of p.knoten) {
        const x1 = k.x * cg + k.z * sg
        const z1 = -k.x * sg + k.z * cg
        const y1 = k.y * cn - z1 * sn
        const z2 = k.y * sn + z1 * cn
        const f = ABSTAND / (ABSTAND + z2)
        lage.set(k.id, { x: mx + x1 * massstab * f, y: my - y1 * massstab * f, tiefe: Math.max(0, Math.min(1, (1 - z2) / 2)), f })
      }
      const hervor = (id: string) => id === p.markiert || id === p.gewaehlt
      // Verweise: dünn und blass, die der markierten oder gewählten Notiz kräftig
      g.lineCap = 'round'
      for (const k of p.kanten) {
        const a = lage.get(k.von)
        const b = lage.get(k.nach)
        if (!a || !b) continue
        const an = hervor(k.von) || hervor(k.nach)
        g.strokeStyle = an ? 'rgba(100, 55, 121, 0.85)' : `rgba(110, 119, 129, ${(0.08 + 0.2 * ((a.tiefe + b.tiefe) / 2)).toFixed(3)})`
        g.lineWidth = an ? 1.6 : 0.9
        g.beginPath()
        g.moveTo(a.x, a.y)
        g.lineTo(b.x, b.y)
        g.stroke()
      }
      // Punkte von hinten nach vorn
      const reihe = [...p.knoten].sort((a, b) => lage.get(a.id)!.tiefe - lage.get(b.id)!.tiefe)
      const neu: typeof orte.current = []
      for (const k of reihe) {
        const l = lage.get(k.id)!
        // Größe nach der Zahl der Verweise, gedeckelt, und unabhängig vom Zoom: beim Hineinzoomen rücken die Punkte
        // auseinander statt mitzuwachsen (Rückmeldung vom 28.10.2026)
        const r = (2.6 + Math.min(7.5, Math.sqrt(k.grad) * 0.9)) * (k.nabe ? 1.25 : 1) * l.f
        const farbe = p.farbe(k.gruppe)
        g.globalAlpha = 0.3 + 0.7 * l.tiefe
        if (k.nabe) {
          // Hof um die Hauptknoten
          const hof = g.createRadialGradient(l.x, l.y, r * 0.6, l.x, l.y, r * 2.4)
          hof.addColorStop(0, farbe + '44')
          hof.addColorStop(1, farbe + '00')
          g.fillStyle = hof
          g.beginPath()
          g.arc(l.x, l.y, r * 2.4, 0, Math.PI * 2)
          g.fill()
        }
        g.fillStyle = farbe
        g.beginPath()
        g.arc(l.x, l.y, r, 0, Math.PI * 2)
        g.fill()
        if (k.nabe || hervor(k.id)) {
          g.lineWidth = hervor(k.id) ? 2.2 : 1.4
          g.strokeStyle = hervor(k.id) ? '#1f2329' : '#ffffff'
          g.stroke()
        }
        neu.push({ id: k.id, x: l.x, y: l.y, r, tiefe: l.tiefe })
      }
      g.globalAlpha = 1
      orte.current = neu
      // Namen: Hauptknoten immer, die übrigen beim Darüberfahren oder wenn gewählt
      g.textAlign = 'center'
      g.lineJoin = 'round'
      // Namen ohne Überlappung: markierte und gewählte zuerst, dann die vorderen; was sich mit einem schon gesetzten
      // Namen überschneidet, bleibt weg (beim Drehen kommt er wieder)
      const gesetzt: { x0: number; y0: number; x1: number; y1: number }[] = []
      const nachId = new Map(p.knoten.map((k) => [k.id, k]))
      // hineingezoomt bekommen auch die übrigen Punkte ihren Namen, soweit Platz ist (Hauptknoten zuerst)
      const alleNamen = s.zoom >= 2
      const namen = neu
        .filter((o) => alleNamen || nachId.get(o.id)!.nabe || hervor(o.id))
        .sort((a, b) => Number(hervor(b.id)) - Number(hervor(a.id)) || Number(nachId.get(b.id)!.nabe) - Number(nachId.get(a.id)!.nabe) || b.tiefe - a.tiefe)
      for (const o of namen) {
        const k = nachId.get(o.id)!
        g.font = `${k.nabe ? 600 : 500} ${hervor(o.id) ? 12.5 : k.nabe ? 11.5 : 10.5}px "Segoe UI Variable Text", "Segoe UI", sans-serif`
        // lange Namen gekürzt, beim Darüberfahren oder gewählt ganz
        const voll = p.beschriftung(o.id)
        const text = hervor(o.id) || voll.length <= 24 ? voll : voll.slice(0, 22) + '…'
        const y = o.y + o.r + 13
        const b = g.measureText(text).width
        const kasten = { x0: o.x - b / 2 - 3, y0: y - 11, x1: o.x + b / 2 + 3, y1: y + 4 }
        if (!hervor(o.id) && gesetzt.some((q) => kasten.x1 > q.x0 && kasten.x0 < q.x1 && kasten.y1 > q.y0 && kasten.y0 < q.y1)) continue
        gesetzt.push(kasten)
        g.lineWidth = 3.5
        g.strokeStyle = `rgba(${GRUND}, 0.92)`
        g.strokeText(text, o.x, y)
        g.fillStyle = `rgba(31, 35, 41, ${(hervor(o.id) ? 1 : 0.45 + 0.55 * o.tiefe).toFixed(3)})`
        g.fillText(text, o.x, y)
      }
    }
    lauf = requestAnimationFrame(zeichne)
    return () => cancelAnimationFrame(lauf)
  }, [])

  // vorderster Punkt unter der Maus
  const unterMaus = (cx: number, cy: number): string | null => {
    const c = flaeche.current
    if (!c) return null
    const r = c.getBoundingClientRect()
    const x = cx - r.left
    const y = cy - r.top
    let best: { id: string; tiefe: number } | null = null
    for (const o of orte.current) if (Math.hypot(o.x - x, o.y - y) <= o.r + 4 && (!best || o.tiefe > best.tiefe)) best = { id: o.id, tiefe: o.tiefe }
    return best?.id ?? null
  }

  return (
    <div className="netz3d">
      <canvas
        ref={flaeche}
        className={props.markiert ? 'zeigt' : undefined}
        title={t('Ziehen: drehen · Rechtsklick: verschieben · Mausrad: zoomen')}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          const s = sicht.current
          ziehen.current = { x: e.clientX, y: e.clientY, gier: s.gier, neigung: s.neigung, ox: s.ox, oy: s.oy, schieben: e.button === 2 || e.shiftKey, bewegt: false, id: e.pointerId }
        }}
        onPointerMove={(e) => {
          const z = ziehen.current
          sicht.current.ruhe = performance.now()
          if (z) {
            const dx = e.clientX - z.x
            const dy = e.clientY - z.y
            if (!z.bewegt && Math.hypot(dx, dy) < 4) return
            if (!z.bewegt) {
              z.bewegt = true
              e.currentTarget.setPointerCapture(z.id)
            }
            if (z.schieben) {
              sicht.current.ox = z.ox + dx
              sicht.current.oy = z.oy + dy
              return
            }
            sicht.current.gier = z.gier + dx * 0.008
            sicht.current.neigung = Math.max(-1.4, Math.min(1.4, z.neigung + dy * 0.008))
            return
          }
          const id = unterMaus(e.clientX, e.clientY)
          if (id !== props.markiert) props.markiere(id)
        }}
        onPointerUp={(e) => {
          const z = ziehen.current
          ziehen.current = null
          if (z && !z.bewegt && !z.schieben) {
            const id = unterMaus(e.clientX, e.clientY)
            if (id) props.waehle(id)
          }
        }}
        onPointerLeave={() => props.markiere(null)}
        onWheel={(e) => {
          // zur Maus hin: der Punkt unter der Maus bleibt, wo er ist
          const s = sicht.current
          s.ruhe = performance.now()
          const alt = s.zoom
          s.zoom = Math.max(0.4, Math.min(12, s.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)))
          const q = s.zoom / alt
          const r = e.currentTarget.getBoundingClientRect()
          const cx = e.clientX - r.left - r.width / 2
          const cy = e.clientY - r.top - (50 + (r.height - 50) / 2)
          s.ox = cx - (cx - s.ox) * q
          s.oy = cy - (cy - s.oy) * q
          // ganz herausgezoomt wieder mittig
          if (s.zoom <= 1) {
            s.ox *= 0.5
            s.oy *= 0.5
          }
        }}
      />
      <div className="leinwand-oben">
        <div className="leinwand-knoepfe">
          {props.kopf}
          {/* Zoom auch mit Knöpfen (Rückmeldung vom 08.11.2026: „Für das Gedächtnis bitte auch Zoom Knöpfe einfügen“), zur Mitte hin */}
          <button type="button" onClick={() => zoomMitte(1.25)} title={t('Vergrößern')} aria-label={t('Vergrößern')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4M8 11h6M11 8v6" />
            </svg>
          </button>
          <button type="button" onClick={() => zoomMitte(0.8)} title={t('Verkleinern')} aria-label={t('Verkleinern')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4M8 11h6" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              const s = sicht.current
              Object.assign(s, { zoom: 1.2, ox: 0, oy: 0, ruhe: performance.now() })
            }}
            title={t('Alles auf einmal zeigen')}
            aria-label={t('Alles zeigen')}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
            </svg>
          </button>
        </div>
      </div>
      {props.fuss && <div className="leinwand-fuss">{props.fuss}</div>}
    </div>
  )
}
