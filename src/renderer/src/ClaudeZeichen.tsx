// Herkunft „von Claude“ an einem Wert. Bis 0.50 ein kleines Pixelwesen neben dem Wert; Rückmeldung vom 07.11.2026 (P8):
// „Man könnte das von Claude eingefügt Symbol weglassen, das hat mir bisher noch nicht viel geholfen und macht es etwas
// unruhiger“, auf die Rückfrage: „Ja nur im Tooltip“. Jetzt ist nichts mehr zu sehen; fährt man über den Wert (das
// umgebende Element), erscheint nach kurzem Verweilen der Hinweis über ihm. Die Herkunft im Datenformat (von: claude,
// herkunft) bleibt unverändert, für Bildschirmleser steht der Text unsichtbar im Element.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../shared/sprache'
import { datumDe } from './format'

const VERZOEGERUNG = 600

export function ClaudeZeichen({ titel }: { titel: string; klein?: boolean }) {
  const anker = useRef<HTMLSpanElement>(null)
  const [ort, setOrt] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const el = anker.current?.parentElement
    if (!el) return
    let uhr: number | undefined
    const zeigen = () => {
      window.clearTimeout(uhr)
      uhr = window.setTimeout(() => {
        if (el.querySelector('input, textarea, select')) return // wird gerade bearbeitet
        const r = el.getBoundingClientRect()
        setOrt({ x: Math.min(Math.max(8, r.left), window.innerWidth - 328), y: r.top - 6 })
      }, VERZOEGERUNG)
    }
    const weg = () => {
      window.clearTimeout(uhr)
      setOrt(null)
    }
    el.addEventListener('mouseenter', zeigen)
    el.addEventListener('mouseleave', weg)
    el.addEventListener('pointerdown', weg)
    return () => {
      window.clearTimeout(uhr)
      el.removeEventListener('mouseenter', zeigen)
      el.removeEventListener('mouseleave', weg)
      el.removeEventListener('pointerdown', weg)
    }
  }, [])
  return (
    <span ref={anker} className="claude-herkunft">
      {titel}
      {ort &&
        createPortal(
          // über dem Wert, damit er die Hinweise darunter (Lager, Massen) nicht verdeckt
          <span className="tipp-text claude-herkunft-tipp" role="tooltip" style={{ left: ort.x, top: ort.y }}>
            {titel}
          </span>,
          document.body
        )}
    </span>
  )
}

// Kurzer Hinweis beim Darüberfahren (Wunsch: "Von Claude eingefügt."); Datum aus dem Datenformat, wenn da.
// was ist der deutsche Text (auch übersetzt erkannt)
export function claudeText(was: string, datum?: unknown): string {
  const m = typeof datum === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(datum) : null
  const tag = m ? datumDe(m[0]) : null
  if (/geändert|changed/i.test(was)) return tag ? t('Von Claude geändert am {tag}.', { tag }) : t('Von Claude geändert.')
  if (/verknüpft|linked/i.test(was)) return tag ? t('Von Claude verknüpft am {tag}.', { tag }) : t('Von Claude verknüpft.')
  return tag ? t('Von Claude eingefügt am {tag}.', { tag }) : t('Von Claude eingefügt.')
}
