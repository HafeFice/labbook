// Kopfleiste über die ganze Breite wie in der Claude-App (Rückmeldung vom 09.11.2026: „eine Kopfleiste […] bei der nur Laborbuch
// und Übersicht steht, als auch die Einklappsymbole für die Seitenleiste für links (Übersichtsleiste) und rechts
// (Claudeleiste)“; Entwurf aus dem Nebengespräch, „ja genauso wie du es oben gezeigt hast“). Sie ersetzt die Titelleiste
// von Windows (titleBarStyle hidden in main/index.ts): links Seitenleiste ein/aus und der Umschalter, rechts Claude
// ein/aus, daneben die Fensterknöpfe von Windows. Die freie Fläche zieht das Fenster.
import { useEffect, useRef, useState } from 'react'
import { BuchSymbol, NetzSymbol, NotizbuchSymbol } from './symbole'
import { t } from '../../shared/sprache'
import { api } from './api'

export type Modus = 'laborbuch' | 'notizbuch' | 'uebersicht'

function LeisteSymbol({ rechts }: { rechts?: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d={rechts ? 'M15 4.5v15' : 'M9 4.5v15'} />
    </svg>
  )
}

// Größe der Oberfläche (Wunsch vom 19.11.2026: Strg+Plus/Minus „find ich gut, man sollte es aber ganz oben in der Leiste
// manuell ändern können (auch hier ein Symbol nutzen)“). Stufen wie main/zoomTasten.ts; gespeichert je Rechner.
const STUFEN = [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5]
const VORGABE = 1.1
function GroesseKnopf() {
  const [zoom, setZoom] = useState(VORGABE)
  const [offen, setOffen] = useState(false)
  const huelle = useRef<HTMLDivElement>(null)
  useEffect(() => {
    void api.zoom().then(setZoom)
    return api.beiZoom(setZoom)
  }, [])
  useEffect(() => {
    if (!offen) return
    const zu = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return
      if (e.type === 'mousedown' && huelle.current?.contains(e.target as Node)) return
      setOffen(false)
    }
    document.addEventListener('mousedown', zu)
    document.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    return () => {
      document.removeEventListener('mousedown', zu)
      document.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
    }
  }, [offen])
  const setze = (f: number) => void api.zoom(f).then(setZoom)
  const kleiner = [...STUFEN].reverse().find((s) => s < zoom - 0.001)
  const groesser = STUFEN.find((s) => s > zoom + 0.001)
  const prozent = `${Math.round(zoom * 100)} %`
  return (
    <div className="groesse" ref={huelle}>
      <button type="button" className={'kopfleiste-knopf' + (offen ? ' an' : '')} onClick={() => setOffen((o) => !o)} aria-expanded={offen} title={t('Größe der Oberfläche: {p} (Strg+Plus, Strg+Minus, Strg+0)', { p: prozent })} aria-label={t('Größe der Oberfläche')}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M20 20l-4.8-4.8M8 10.5h5M10.5 8v5" />
        </svg>
      </button>
      {offen && (
        <div className="groesse-feld" role="dialog" aria-label={t('Größe der Oberfläche')}>
          <button type="button" onClick={() => kleiner && setze(kleiner)} disabled={!kleiner} aria-label={t('Kleiner')} title={t('Kleiner (Strg+Minus)')}>
            −
          </button>
          <button type="button" className="groesse-wert" onClick={() => setze(VORGABE)} title={t('Zurück auf {p} (Strg+0)', { p: `${Math.round(VORGABE * 100)} %` })}>
            {prozent}
          </button>
          <button type="button" onClick={() => groesser && setze(groesser)} disabled={!groesser} aria-label={t('Größer')} title={t('Größer (Strg+Plus)')}>
            +
          </button>
        </div>
      )}
    </div>
  )
}

export function Kopfleiste(props: { modus: Modus; setzeModus: (m: Modus) => void; linksOffen: boolean; rechtsOffen: boolean; links: () => void; rechts: () => void }) {
  const { modus, setzeModus, linksOffen, rechtsOffen, links, rechts } = props
  return (
    <header className="kopfleiste">
      <button type="button" className={'kopfleiste-knopf' + (linksOffen ? ' an' : '')} onClick={links} aria-pressed={linksOffen} title={linksOffen ? t('Seitenleiste schließen') : t('Seitenleiste öffnen')} aria-label={t('Seitenleiste')}>
        <LeisteSymbol />
      </button>
      <div className="kopfleiste-modus" role="tablist" aria-label={t('Ansicht')}>
        <button type="button" role="tab" aria-selected={modus === 'laborbuch'} onClick={() => setzeModus('laborbuch')} title={t('Laborbuch')}>
          <BuchSymbol />
          <span>{t('Laborbuch')}</span>
        </button>
        <button type="button" role="tab" aria-selected={modus === 'notizbuch'} onClick={() => setzeModus('notizbuch')} title={t('Notizbuch: freie Fläche für Skizzen, Strukturen, Bilder und Notizen')}>
          <NotizbuchSymbol />
          <span>{t('Notizbuch')}</span>
        </button>
        <button type="button" role="tab" aria-selected={modus === 'uebersicht'} onClick={() => setzeModus('uebersicht')} title={t('Übersicht: Stammbaum der Synthesen und Claudes Gedächtnis')}>
          <NetzSymbol />
          <span>{t('Übersicht')}</span>
        </button>
      </div>
      <div className="kopfleiste-frei" />
      <GroesseKnopf />
      <button type="button" className={'kopfleiste-knopf' + (rechtsOffen ? ' an' : '')} onClick={rechts} aria-pressed={rechtsOffen} title={rechtsOffen ? t('Claude schließen') : t('Claude öffnen')} aria-label={t('Claude-Leiste')}>
        <LeisteSymbol rechts />
      </button>
    </header>
  )
}
