// Fotos aus der Beschreibung groß ansehen: Klick auf ein Foto öffnet es über dem Fenster, Klick oder Esc schließt.
// Mausrad zoomt näher heran, Ziehen verschiebt (zoom.ts).
import { useEffect, useRef, useState } from 'react'
import { t } from '../../shared/sprache'
import { useZoom } from './zoom'

export function Lupe() {
  const [bild, setBild] = useState<{ src: string; alt: string } | null>(null)
  const flaeche = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const zoom = useZoom(flaeche, img, !!bild)

  useEffect(() => {
    const klick = (e: MouseEvent) => {
      const img = (e.target as HTMLElement | null)?.closest?.('img.foto') as HTMLImageElement | null
      if (!img || img.closest('.beschreibung-bearbeiten')) return
      e.preventDefault()
      e.stopPropagation()
      setBild({ src: img.src, alt: img.alt })
    }
    // aus dem Editor der Beschreibung (Doppelklick oder „Vergrößern“ am Foto)
    const ausEditor = (e: Event) => {
      const d = (e as CustomEvent<{ src: string; alt: string }>).detail
      if (d?.src) setBild({ src: d.src, alt: d.alt })
    }
    document.addEventListener('click', klick, true)
    window.addEventListener('lupe', ausEditor)
    return () => {
      document.removeEventListener('click', klick, true)
      window.removeEventListener('lupe', ausEditor)
    }
  }, [])

  const { zurueck } = zoom
  useEffect(() => {
    zurueck()
    if (!bild) return
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && setBild(null)
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [bild, zurueck])

  if (!bild) return null
  return (
    <div
      ref={flaeche}
      className={'lupe' + (zoom.z.k > 1 ? ' gezoomt' : '')}
      role="dialog"
      aria-label={t('Foto {name}', { name: bild.alt })}
      {...zoom.ereignisse}
      onClick={() => !zoom.gezogen() && setBild(null)}
    >
      <img ref={img} src={bild.src} alt={bild.alt} style={zoom.stil} draggable={false} />
      <span className="lupe-name">{bild.alt}</span>
    </div>
  )
}
