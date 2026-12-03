// Foto zuschneiden: Ausschnitt mit der Maus aufziehen, „Zuschneiden“ legt den Ausschnitt als neue Datei in Dateien\
// ab (Name mit _zugeschnitten). Das Original bleibt unverändert liegen.
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { api } from './api'
import { t } from '../../shared/sprache'

type Rechteck = { x: number; y: number; b: number; h: number } // Anteile 0 bis 1 des Bildes

type Props = {
  pfad: string // Bild ab dem Vault
  ablegen: (datei: File) => Promise<string | null>
  fertig: (neuerPfad: string | null) => void
}

export function Zuschneiden({ pfad, ablegen, fertig }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const [typ, setTyp] = useState('image/png')
  const [fehler, setFehler] = useState('')
  const [r, setR] = useState<Rechteck | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const bild = useRef<HTMLImageElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)

  // Bilddaten über die Brücke holen und als blob: zeigen, damit das Canvas sie lesen darf
  useEffect(() => {
    let weg: string | null = null
    api.bildLesen(pfad).then((b) => {
      if ('fehler' in b) return setFehler(b.fehler)
      setTyp(b.typ)
      weg = URL.createObjectURL(new Blob([new Uint8Array(b.daten)], { type: b.typ }))
      setUrl(weg)
    })
    return () => {
      if (weg) URL.revokeObjectURL(weg)
    }
  }, [pfad])

  useEffect(() => {
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && fertig(null)
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [fertig])

  const anteil = (e: PointerEvent) => {
    const k = bild.current!.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - k.left) / k.width)), y: Math.min(1, Math.max(0, (e.clientY - k.top) / k.height)) }
  }
  const runter = (e: PointerEvent<HTMLDivElement>) => {
    if (!bild.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = anteil(e)
    setR(null)
  }
  const ziehen = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return
    const p = anteil(e)
    const s = start.current
    setR({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), b: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) })
  }
  const hoch = () => {
    start.current = null
  }

  const schneiden = async () => {
    const img = bild.current
    if (!img || !r || r.b < 0.01 || r.h < 0.01) return
    setLaeuft(true)
    const sx = Math.round(r.x * img.naturalWidth)
    const sy = Math.round(r.y * img.naturalHeight)
    const sb = Math.max(1, Math.round(r.b * img.naturalWidth))
    const sh = Math.max(1, Math.round(r.h * img.naturalHeight))
    const c = document.createElement('canvas')
    c.width = sb
    c.height = sh
    c.getContext('2d')!.drawImage(img, sx, sy, sb, sh, 0, 0, sb, sh)
    const ausgabe = typ === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, ausgabe, 0.92))
    if (!blob) {
      setLaeuft(false)
      return setFehler(t('Der Ausschnitt ließ sich nicht erzeugen.'))
    }
    const name = (pfad.split('/').pop() ?? 'foto').replace(/\.[^.]+$/, '')
    const neu = await ablegen(new File([blob], `${name}_zugeschnitten.${ausgabe === 'image/jpeg' ? 'jpg' : 'png'}`, { type: ausgabe }))
    setLaeuft(false)
    if (neu) fertig(neu)
    else setFehler(t('Der Ausschnitt ließ sich nicht ablegen.'))
  }

  return (
    <div className="zuschneiden" role="dialog" aria-label={t('Foto zuschneiden')}>
      <div className="zuschneiden-kasten">
        <p className="zuschneiden-titel">{t('Ausschnitt mit der Maus aufziehen. Das Original bleibt erhalten.')}</p>
        {fehler && <p className="rohdaten-meldung">{fehler}</p>}
        {url && (
          <div className="zuschneiden-flaeche" onPointerDown={runter} onPointerMove={ziehen} onPointerUp={hoch}>
            <img ref={bild} src={url} alt="" draggable={false} />
            {r && (
              <div
                className="zuschneiden-rahmen"
                style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.b * 100}%`, height: `${r.h * 100}%` }}
              />
            )}
          </div>
        )}
        <div className="zuschneiden-knoepfe">
          <button type="button" className="knopf" disabled={!r || r.b < 0.01 || r.h < 0.01 || laeuft} onClick={schneiden}>
            {laeuft ? t('Wird abgelegt …') : t('Zuschneiden')}
          </button>
          <button type="button" className="knopf zweit" onClick={() => fertig(null)}>
            {t('Abbrechen')}
          </button>
        </div>
      </div>
    </div>
  )
}
