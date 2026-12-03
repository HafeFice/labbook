// Näher heranzoomen in einem vergrößerten Bild (Wunsch vom 28.10.2026: auf einem kleinen Bildschirm war auch
// vergrößert manches nicht zu erkennen). Mausrad (auch Zwei-Finger-Zoom am Touchpad) vergrößert zur Maus hin, bis
// zehnfach; Ziehen verschiebt, solange vergrößert ist. Ein Klick ohne Ziehen bleibt ein Klick (z. B. zum Schließen).
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'

export const ZOOM_MAX = 10

export type Zoom = { k: number; x: number; y: number } // Faktor und Verschiebung in Bildschirmpixeln

// neuer Zoom, bei dem der Punkt unter der Maus (sx, sy) an seiner Stelle bleibt; links/oben: Lage des Bilds jetzt
export function zoomZu(z: Zoom, faktor: number, sx: number, sy: number, links: number, oben: number): Zoom {
  const k = Math.min(ZOOM_MAX, Math.max(1, z.k * faktor))
  if (k === 1) return { k: 1, x: 0, y: 0 }
  const f = 1 - k / z.k
  return { k, x: z.x + (sx - links) * f, y: z.y + (sy - oben) * f }
}

// Zoom für ein <img> in einer Ansicht über dem Fenster: bild ist das Bild, flaeche das Element, das Rad und Ziehen
// bekommt. gezogen() sagt nach dem Loslassen, ob gezogen wurde (dann ist der folgende Klick kein Schließen).
export function useZoom(flaeche: RefObject<HTMLElement | null>, bild: RefObject<HTMLElement | null>, aktiv = true) {
  const [z, setZ] = useState<Zoom>({ k: 1, x: 0, y: 0 })
  const stand = useRef(z)
  stand.current = z
  const zug = useRef<{ x: number; y: number; z: Zoom; weit: boolean } | null>(null)
  const gezogenRef = useRef(false)

  useEffect(() => {
    const el = flaeche.current
    if (!el || !aktiv) return
    // nicht passiv, sonst ließe sich das Blättern der Seite dahinter nicht verhindern
    const rad = (e: WheelEvent) => {
      const b = bild.current?.getBoundingClientRect()
      if (!b) return
      e.preventDefault()
      setZ(zoomZu(stand.current, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY, b.left, b.top))
    }
    el.addEventListener('wheel', rad, { passive: false })
    return () => el.removeEventListener('wheel', rad)
  }, [flaeche, bild, aktiv])

  const runter = useCallback((e: React.PointerEvent) => {
    gezogenRef.current = false
    if (stand.current.k <= 1 || e.button !== 0) return
    zug.current = { x: e.clientX, y: e.clientY, z: stand.current, weit: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }, [])
  const bewegen = useCallback((e: React.PointerEvent) => {
    const g = zug.current
    if (!g) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.weit && Math.hypot(dx, dy) < 4) return
    g.weit = true
    setZ({ ...g.z, x: g.z.x + dx, y: g.z.y + dy })
  }, [])
  const hoch = useCallback(() => {
    gezogenRef.current = !!zug.current?.weit
    zug.current = null
  }, [])
  const zurueck = useCallback(() => setZ({ k: 1, x: 0, y: 0 }), [])
  const stil: CSSProperties = z.k > 1 ? { transform: `translate(${z.x}px, ${z.y}px) scale(${z.k})`, transformOrigin: '0 0', cursor: zug.current?.weit ? 'grabbing' : 'grab' } : {}
  return { z, stil, ereignisse: { onPointerDown: runter, onPointerMove: bewegen, onPointerUp: hoch }, gezogen: () => gezogenRef.current, zurueck }
}
