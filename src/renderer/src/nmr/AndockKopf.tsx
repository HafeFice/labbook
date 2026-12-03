// Steht Laborbuch NMR unten im Hauptfenster (main/andock.ts), kommen Reiter und Fensterknöpfe in die eigene Kopfzeile,
// gleich hinter „Laborbuch NMR“ (Wunsch vom 03.11.2026: eine Zeile statt zwei, ohne grauen Streifen). Im eigenen
// Fenster gibt es beides nicht.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Punkt } from './Band'
import { SYM } from './symbole'
import { nmr, type AndockStand } from './api'
import { t } from '../../../shared/sprache'

// Stand, solange die Ansicht angedockt ist, sonst null
export function useAndock(): AndockStand | null {
  const [s, setS] = useState<AndockStand | null>(null)
  useEffect(() => {
    if (!nmr.andock) return
    void nmr.andock.stand().then(setS)
    return nmr.andock.bei(setS)
  }, [])
  return s?.angedockt ? s : null
}

// Reiter der Messungen wie im Browser (Wunsch vom 17.11.2026): die mittlere Maustaste schließt, die rechte öffnet ein
// Menü (Schließen, Andere schließen, Als eigenes Fenster, davor was die Ansicht selbst anbietet, z. B. die Messung
// eines anderen Reiters hier überlagern).
export type ReiterBefehl = { name: string; tun: () => void; aus?: boolean; symbol?: ReactNode }
type Teil = AndockStand['teile'][number]

export function AndockReiter({ s, befehle }: { s: AndockStand; befehle?: (teil: Teil) => ReiterBefehl[] }) {
  const [menue, setMenue] = useState<{ x: number; y: number; teil: Teil } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menue) return
    const zu = () => setMenue(null)
    const daneben = (ev: PointerEvent) => {
      if (!ref.current?.contains(ev.target as Node | null)) zu()
    }
    const taste = (ev: KeyboardEvent) => ev.key === 'Escape' && zu()
    document.addEventListener('pointerdown', daneben, true)
    document.addEventListener('keydown', taste, true)
    window.addEventListener('blur', zu)
    return () => {
      document.removeEventListener('pointerdown', daneben, true)
      document.removeEventListener('keydown', taste, true)
      window.removeEventListener('blur', zu)
    }
  }, [menue])
  const eigene = menue ? (befehle?.(menue.teil) ?? []) : []
  const tun = (f: () => void) => () => {
    setMenue(null)
    f()
  }
  return (
    <div className="nmr-andock-reiter" role="tablist">
      {s.teile.map((x) => (
        <div
          key={x.id}
          className={'nmr-andock-reiter-teil' + (x.id === s.ich ? ' an' : '')}
          // mittlere Maustaste: schließen (und nicht der Rollkreis des Browsers)
          onMouseDown={(ev) => ev.button === 1 && ev.preventDefault()}
          onAuxClick={(ev) => {
            if (ev.button !== 1) return
            ev.preventDefault()
            nmr.andock?.schliessen(x.id)
          }}
          onContextMenu={(ev) => {
            ev.preventDefault()
            ev.stopPropagation()
            setMenue({ x: ev.clientX, y: ev.clientY, teil: x })
          }}
        >
          <button type="button" role="tab" aria-selected={x.id === s.ich} title={x.titel} onClick={() => x.id !== s.ich && nmr.andock?.waehlen(x.id)}>
            <span className={'nmr-andock-art art-' + x.art}>{x.art === 'lcms' ? 'LC-MS' : 'NMR'}</span>
            <span className="nmr-andock-name">{x.kurz}</span>
          </button>
          {s.teile.length > 1 && (
            <button type="button" className="nmr-andock-zu" title={t('Schließen')} aria-label={t('{titel} schließen', { titel: x.titel })} onClick={() => nmr.andock?.schliessen(x.id)}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
      ))}
      {menue && (
        <div ref={ref} className="nmr-menue" role="menu" style={{ left: Math.min(menue.x, window.innerWidth - 270), top: menue.y + 4 }}>
          <div className="nmr-menue-kopf">{menue.teil.kurz}</div>
          {eigene.map((b) => (
            <Punkt key={b.name} symbol={b.symbol} name={b.name} aus={b.aus} tun={tun(b.tun)} />
          ))}
          {eigene.length > 0 && <hr />}
          <Punkt symbol={SYM.mal} name={t('Schließen')} tun={tun(() => nmr.andock?.schliessen(menue.teil.id))} />
          <Punkt
            symbol={SYM.andere}
            name={t('Andere schließen')}
            aus={s.teile.length < 2}
            tun={tun(() => {
              for (const x of s.teile) if (x.id !== menue.teil.id) nmr.andock?.schliessen(x.id)
            })}
          />
          <Punkt symbol={SYM.fenster} name={t('Als eigenes Fenster')} tun={tun(() => nmr.andock?.loesen(menue.teil.id))} />
        </div>
      )}
    </div>
  )
}

export function AndockKnoepfe({ s }: { s: AndockStand }) {
  if (s.ich === undefined) return null
  const ich = s.ich
  return (
    <span className="nmr-andock-knoepfe">
      <button type="button" title={t('Als eigenes Fenster')} aria-label={t('Als eigenes Fenster')} onClick={() => nmr.andock?.loesen(ich)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      </button>
      <button type="button" title={t('Zu einem Reiter verkleinern')} aria-label={t('Zu einem Reiter verkleinern')} onClick={() => nmr.andock?.klein(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 12h12" />
        </svg>
      </button>
      <button type="button" title={s.gross ? t('Wieder verkleinern') : t('Auf die ganze App vergrößern')} aria-label={s.gross ? t('Wieder verkleinern') : t('Auf die ganze App vergrößern')} onClick={() => nmr.andock?.gross(!s.gross)}>
        {s.gross ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="8" width="12" height="12" rx="1" />
            <path d="M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="4" width="16" height="16" rx="1" />
          </svg>
        )}
      </button>
      <button type="button" title={t('Schließen')} aria-label={t('{titel} schließen', { titel: s.teile.find((x) => x.id === ich)?.titel ?? '' })} onClick={() => nmr.andock?.schliessen(ich)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </span>
  )
}
