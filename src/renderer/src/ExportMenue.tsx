import { useEffect, useRef, useState } from 'react'
import type { EintragKurz } from '../../shared/typen'
import { api } from './api'
import type { ExportStand } from './pptSchreiben'
import { t } from '../../shared/sprache'

type Props = {
  alle: EintragKurz[]
  sichtbar: EintragKurz[] // nach Projekt und Suche gefiltert
  filter: string
  aktiv: string | null
  farbeVon: (projekt: string) => string
}

type Format = 'pptx' | 'pdf'

type Zustand =
  | { art: 'zu' }
  | { art: 'menue' }
  | { art: 'laeuft'; stand: ExportStand | null; druckt: boolean }
  | { art: 'fertig'; pfad: string; seiten: number; fehlend: string[] }
  | { art: 'fehler'; meldung: string }

const FORMAT_SPEICHER = 'laborbuch.exportFormat'
const heute = () => new Date().toISOString().slice(0, 10)

function gemerktesFormat(): Format {
  try {
    return localStorage.getItem(FORMAT_SPEICHER) === 'pdf' ? 'pdf' : 'pptx'
  } catch {
    return 'pptx'
  }
}

// Export unten in der Seitenleiste: PowerPoint (zum Weiterbearbeiten) oder PDF (zum Weitergeben, Drucken);
// Einträge aufsteigend nach Nummer wie im alten Laborbuch, je Eintrag eine Folie bzw. Seite oder mehr
export function ExportMenue({ alle, sichtbar, filter, aktiv, farbeVon }: Props) {
  const [z, setZ] = useState<Zustand>({ art: 'zu' })
  const [format, setFormat] = useState<Format>(gemerktesFormat)
  const rahmen = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (z.art !== 'menue') return
    const weg = (e: MouseEvent) => !rahmen.current?.contains(e.target as Node) && setZ({ art: 'zu' })
    document.addEventListener('mousedown', weg)
    return () => document.removeEventListener('mousedown', weg)
  }, [z.art])

  const waehleFormat = (f: Format) => {
    setFormat(f)
    try {
      localStorage.setItem(FORMAT_SPEICHER, f)
    } catch {
      /* dann nur bis zum Neustart */
    }
  }

  const exportiere = async (eintraege: EintragKurz[], name: string) => {
    setZ({ art: 'laeuft', stand: null, druckt: false })
    try {
      const ordner = [...eintraege].sort((a, b) => a.nr.localeCompare(b.nr, 'de', { numeric: true })).map((e) => e.ordner)
      const stand = (s: ExportStand) => setZ({ art: 'laeuft', stand: s, druckt: false })
      let s: Awaited<ReturnType<typeof api.pdfSpeichern>>
      let seiten: number
      let fehlend: string[]
      if (format === 'pdf') {
        const { alsPdfSeiten } = await import('./pdfSchreiben')
        const r = await alsPdfSeiten(ordner, farbeVon, stand)
        setZ({ art: 'laeuft', stand: null, druckt: true })
        s = await api.pdfSpeichern(r.html, name)
        seiten = r.seiten
        fehlend = r.fehlend
      } else {
        const { alsPowerPoint } = await import('./pptSchreiben')
        const r = await alsPowerPoint(ordner, farbeVon, stand)
        s = await api.pptSpeichern(new Uint8Array(r.daten), name)
        seiten = r.folien
        fehlend = r.fehlend
      }
      if ('abgebrochen' in s) setZ({ art: 'zu' })
      else if ('fehler' in s) setZ({ art: 'fehler', meldung: s.fehler })
      else setZ({ art: 'fertig', pfad: s.pfad, seiten, fehlend })
    } catch (e) {
      setZ({ art: 'fehler', meldung: e instanceof Error ? e.message : String(e) })
    }
  }

  const aktivEintrag = alle.find((e) => e.ordner === aktiv)
  const gefiltert = sichtbar.length !== alle.length
  // Schlüssel für t() (im Wörterbuch eingetragen), Einzahl und Mehrzahl
  const einheit = format === 'pdf' ? ['Gespeichert, {n} Seite:', 'Gespeichert, {n} Seiten:'] : ['Gespeichert, {n} Folie:', 'Gespeichert, {n} Folien:']

  return (
    <div className="ppt-export" ref={rahmen}>
      <button
        type="button"
        className="ppt-knopf"
        aria-expanded={z.art !== 'zu'}
        disabled={z.art === 'laeuft'}
        onClick={() => setZ(z.art === 'menue' ? { art: 'zu' } : { art: 'menue' })}
        title={t('Als PowerPoint oder PDF exportieren')}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12M7 10l5 5 5-5" />
          <path d="M5 19h14" />
        </svg>
        <span className="export-text">Export</span>
      </button>
      {z.art === 'menue' && (
        <div className="ppt-menue" role="menu" onKeyDown={(e) => e.key === 'Escape' && setZ({ art: 'zu' })}>
          <div className="export-format" role="radiogroup" aria-label="Format">
            {(
              [
                ['pptx', 'PowerPoint'],
                ['pdf', 'PDF']
              ] as const
            ).map(([f, text]) => (
              <button key={f} type="button" role="radio" aria-checked={format === f} className={format === f ? 'an' : ''} onClick={() => waehleFormat(f)}>
                {text}
              </button>
            ))}
          </div>
          {aktivEintrag && (
            <button type="button" role="menuitem" onClick={() => exportiere([aktivEintrag], aktivEintrag.nr)}>
              {t('Geöffneter Eintrag')} <span>{aktivEintrag.nr}</span>
            </button>
          )}
          {gefiltert && sichtbar.length > 0 && (
            <button type="button" role="menuitem" onClick={() => exportiere(sichtbar, `Laborbuch_${filter === 'Alle' ? 'Auswahl' : filter}_${heute()}`)}>
              {t('Angezeigte Einträge')} <span>{sichtbar.length}</span>
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => exportiere(alle, `Laborbuch_${heute()}`)} autoFocus>
            {t('Alle Einträge')} <span>{alle.length}</span>
          </button>
          <p className="ppt-hinweis">
            {format === 'pdf'
              ? t('Eine Seite oder mehr je Eintrag, aufsteigend nach Nummer, wie die Folien des alten Laborbuchs.')
              : t('Eine Folie oder mehr je Eintrag, aufsteigend nach Nummer. „Von Claude“ steht in den Notizen.')}
          </p>
        </div>
      )}
      {z.art === 'laeuft' && (
        <div className="ppt-menue" role="status">
          <p>
            {z.druckt
              ? t('PDF wird gedruckt …')
              : z.stand && z.stand.nr
                ? t('{art} wird erstellt: {nr} ({n} von {m})', { art: format === 'pdf' ? 'PDF' : 'PowerPoint', nr: z.stand.nr, n: z.stand.fertig + 1, m: z.stand.gesamt })
                : t('{art} wird erstellt …', { art: format === 'pdf' ? 'PDF' : 'PowerPoint' })}
          </p>
          {z.stand && !z.druckt && <progress max={z.stand.gesamt} value={z.stand.fertig} />}
        </div>
      )}
      {z.art === 'fertig' && (
        <div className="ppt-menue" role="status">
          <p>
            {t(z.seiten === 1 ? einheit[0] : einheit[1], { n: z.seiten })} <span className="pfad">{z.pfad}</span>
          </p>
          {z.fehlend.length > 0 && <p className="fehler-text">{t('Nicht lesbar: {liste}', { liste: z.fehlend.join(', ') })}</p>}
          <div className="ppt-knoepfe">
            <button
              type="button"
              onClick={async () => {
                const f = await api.exportOeffnen(z.pfad)
                if (f) setZ({ art: 'fehler', meldung: f.fehler })
                else setZ({ art: 'zu' })
              }}
              autoFocus
            >
              {t('Öffnen')}
            </button>
            <button type="button" onClick={() => setZ({ art: 'zu' })}>
              {t('Schließen')}
            </button>
          </div>
        </div>
      )}
      {z.art === 'fehler' && (
        <div className="ppt-menue" role="alert">
          <p className="fehler-text">{t('Nicht gespeichert: {meldung}', { meldung: z.meldung })}</p>
          <div className="ppt-knoepfe">
            <button type="button" onClick={() => setZ({ art: 'zu' })} autoFocus>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
