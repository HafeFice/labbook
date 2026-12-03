// Auswahlmenü "womit" (oben rechts im Schema-Kasten, im Peptid-Kasten, über den Daten) und der Dialog "Apps
// verbinden" (Wunsch vom 25.10.2026): eingebautes Werkzeug als Standard, verbundene Programme zur Wahl, unten
// "Apps verbinden …". Wer dort ein Programm verbindet, hat es an diesem Ort ab sofort als Standard.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppArt, AppOrt, AppVorschlag } from '../../shared/typen'
import { api } from './api'
import { appsFuer, artFuer, ART_TEXT, beiVerbinden, EINGEBAUT, gewaehlt, nachVerbinden, oeffneVerbinden, useApps, waehle, type App, type VerbindenAnfrage } from './appWahl'
import { t } from '../../shared/sprache'

// kleine Bilder für die eingebauten Werkzeuge
function WerkzeugSymbol({ ort }: { ort: AppOrt }) {
  const pfad: Record<AppOrt, ReactNode> = {
    struktur: <path d="M12 3.5 19.4 7.75v8.5L12 20.5l-7.4-4.25v-8.5zM12 7.4l4 2.3M8.1 14.3 12 16.6l3.9-2.3" />,
    peptid: (
      <>
        <circle cx="5" cy="12" r="2.4" />
        <circle cx="12" cy="12" r="2.4" />
        <circle cx="19" cy="12" r="2.4" />
        <path d="M7.4 12h2.2M14.4 12h2.2" />
      </>
    ),
    nmr: <path d="M3 19h18M5 19c2 0 2.5-1 3.3-6.5C9 17 9.5 19 11 19s1.6-1.2 2.2-9C14 17.5 14.6 19 16 19s2-1 2.6-4.5c.5 3.5 1 4.5 2.4 4.5" />,
    lcms: <path d="M3 19h18M3 18c3 0 3.6-.4 5-6 1.3 5.6 2 6 4 6s2.5-.3 3.7-9.5C17 17.6 17.6 18 21 18" />
  }
  return (
    <svg className="programm-symbol" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {pfad[ort]}
    </svg>
  )
}

function AppSymbol({ app }: { app: { symbol?: string } }) {
  return app.symbol ? <img className="programm-symbol" src={app.symbol} alt="" /> : <span className="programm-symbol programm-symbol-leer" aria-hidden="true" />
}

const Haken = () => (
  <svg className="programm-haken" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
)

const Pfeil = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
)

// Menü für einen oder mehrere Orte (mehrere: mit Überschriften, z. B. NMR und LC-MS über den Daten).
// beschriftung: Text auf dem Knopf bei mehreren Orten; bei einem Ort steht dort das gewählte Programm.
export function ProgrammWahl({ orte, beschriftung, className, titel }: { orte: AppOrt[]; beschriftung?: string; className?: string; titel: string }) {
  const s = useApps()
  const [offen, setOffen] = useState(false)
  const [meldung, setMeldung] = useState('')
  const huelle = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!offen) return
    const klick = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false)
    }
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [offen])

  const einer = orte.length === 1 ? orte[0] : null
  const jetzt = einer ? gewaehlt(s, einer) : null
  const nimm = async (ort: AppOrt, app: App | null) => {
    setOffen(false)
    setMeldung((await waehle(ort, app?.id ?? null)) ?? '')
  }
  const arten = [...new Set(orte.map(artFuer))]

  return (
    <span className={'programm-wahl' + (className ? ' ' + className : '') + (offen ? ' offen' : '')} ref={huelle} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="programm-knopf" aria-haspopup="menu" aria-expanded={offen} title={meldung || titel} onClick={() => setOffen((o) => !o)}>
        {einer ? jetzt ? <AppSymbol app={jetzt} /> : <WerkzeugSymbol ort={einer} /> : null}
        <span>{einer ? (jetzt ? jetzt.name : t(EINGEBAUT[einer])) : beschriftung}</span>
        <Pfeil />
      </button>
      {offen && (
        <span className="programm-menue" role="menu" aria-label={titel}>
          {orte.map((ort) => {
            const wahl = gewaehlt(s, ort)
            return (
              <span key={ort} className="programm-gruppe" role="group" aria-label={t(ART_TEXT[artFuer(ort)])}>
                {!einer && <span className="programm-ueberschrift">{ort === 'nmr' ? 'NMR' : ort === 'lcms' ? 'LC-MS' : t(ART_TEXT[artFuer(ort)])}</span>}
                <button type="button" role="menuitemradio" aria-checked={!wahl} onClick={() => void nimm(ort, null)}>
                  <WerkzeugSymbol ort={ort} />
                  <span className="programm-name">{t(EINGEBAUT[ort])}</span>
                  {!wahl && <Haken />}
                </button>
                {appsFuer(s, ort).map((a) => (
                  <button key={a.id} type="button" role="menuitemradio" aria-checked={wahl?.id === a.id} disabled={!a.da} title={a.da ? a.exe : t('Nicht mehr gefunden: {pfad}', { pfad: a.exe })} onClick={() => void nimm(ort, a)}>
                    <AppSymbol app={a} />
                    <span className="programm-name">
                      {a.name}
                      {!a.da && <small> {t('nicht gefunden')}</small>}
                    </span>
                    {wahl?.id === a.id && <Haken />}
                  </button>
                ))}
              </span>
            )
          })}
          <span className="programm-trenner" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="programm-verbinden"
            onClick={() => {
              setOffen(false)
              oeffneVerbinden(einer ? { art: artFuer(einer), ort: einer } : { arten })
            }}
          >
            <svg className="programm-symbol" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className="programm-name">{t('Apps verbinden …')}</span>
          </button>
        </span>
      )}
    </span>
  )
}

// Dialog, einmal im Fenster; öffnet sich über oeffneVerbinden()
export function AppsVerbinden() {
  const [anfrage, setAnfrage] = useState<VerbindenAnfrage | null>(null)
  useEffect(() => beiVerbinden(setAnfrage), [])
  return anfrage ? <VerbindenDialog anfrage={anfrage} schliessen={() => setAnfrage(null)} /> : null
}

const ALLE: AppArt[] = ['struktur', 'nmr', 'lcms']
const EINGEBAUT_ART: Record<AppArt, AppOrt> = { struktur: 'struktur', nmr: 'nmr', lcms: 'lcms' }

function VerbindenDialog({ anfrage, schliessen }: { anfrage: VerbindenAnfrage; schliessen: () => void }) {
  const s = useApps()
  const arten = anfrage.arten ?? (anfrage.art ? [anfrage.art] : ALLE)
  const [vorschlaege, setVorschlaege] = useState<Partial<Record<AppArt, AppVorschlag[]>>>({})
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [runde, setRunde] = useState(0)

  useEffect(() => {
    let ab = false
    for (const art of arten)
      void api.apps.vorschlaege(art).then((v) => {
        if (!ab) setVorschlaege((x) => ({ ...x, [art]: v }))
      })
    return () => {
      ab = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runde])

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') schliessen()
    }
    document.addEventListener('keydown', taste)
    return () => document.removeEventListener('keydown', taste)
  }, [schliessen])

  const verbinde = async (art: AppArt, exe: string) => {
    setLaeuft(true)
    setMeldung('')
    // neu verbunden ist gleich Standard (Wunsch: ab dann nur noch dieses Programm), aus dem Peptid-Menü für Peptide
    const ort = anfrage.ort && artFuer(anfrage.ort) === art ? anfrage.ort : undefined
    const r = await api.apps.verbinden(art, exe, ort)
    setLaeuft(false)
    if ('fehler' in r) return setMeldung(r.fehler)
    nachVerbinden(r)
    // der Dialog bleibt offen (Rückmeldung: er soll nicht zugehen); das Programm steht jetzt oben unter den verbundenen
    setRunde((x) => x + 1)
  }
  const anderes = async (art: AppArt) => {
    const r = await api.apps.waehlen(art)
    if ('abgebrochen' in r) return
    if ('fehler' in r) return setMeldung(r.fehler)
    await verbinde(art, r.exe)
  }
  const trenne = async (id: string) => {
    nachVerbinden(await api.apps.trennen(id))
    setRunde((x) => x + 1)
  }

  return (
    <div className="apps-huelle" onMouseDown={(e) => e.target === e.currentTarget && schliessen()}>
      <div className="apps-dialog" role="dialog" aria-modal="true" aria-labelledby="apps-titel">
        <div className="apps-kopf">
          <div>
            <h2 id="apps-titel">{t('Apps verbinden')}</h2>
            <p className="klein">{t('Für jede Aufgabe bringt die App ein eigenes Werkzeug mit. Dazu lassen sich Programme dieses Rechners verbinden; sie öffnen sich dann mit einem Klick.')}</p>
          </div>
          <button type="button" className="einrichtung-zu" aria-label={t('Schließen')} title={t('Schließen')} onClick={schliessen}>
            ✕
          </button>
        </div>
        {arten.map((art) => {
          const verbunden = s.apps.filter((a) => a.art === art)
          const v = vorschlaege[art]
          return (
            <section key={art} className="apps-teil" aria-label={t(ART_TEXT[art])}>
              <h3>{t(ART_TEXT[art])}</h3>
              <ul className="apps-liste">
                <li className="apps-zeile">
                  <WerkzeugSymbol ort={EINGEBAUT_ART[art]} />
                  <span className="apps-text">
                    <strong>{t(EINGEBAUT[EINGEBAUT_ART[art]])}</strong>
                    <small>{art === 'struktur' ? t('Kommt mit der App (für Peptide dazu der Sequenz-Zeichner)') : t('Kommt mit der App')}</small>
                  </span>
                  <span className="apps-marke">{t('Eingebaut')}</span>
                </li>
                {verbunden.map((a) => (
                  <li key={a.id} className="apps-zeile">
                    <AppSymbol app={a} />
                    <span className="apps-text">
                      <strong>{a.name}</strong>
                      <small className="pfad">{a.da ? a.exe : t('Nicht mehr gefunden: {pfad}', { pfad: a.exe })}</small>
                    </span>
                    <button type="button" className="knopf zweit" onClick={() => void trenne(a.id)}>
                      {t('Trennen')}
                    </button>
                  </li>
                ))}
                {(v ?? []).map((x) => (
                  <li key={x.exe} className="apps-zeile apps-vorschlag">
                    <AppSymbol app={x} />
                    <span className="apps-text">
                      <strong>{x.name}</strong>
                      <small>{x.quelle}</small>
                    </span>
                    <button type="button" className="knopf" disabled={laeuft} onClick={() => void verbinde(art, x.exe)}>
                      {t('Verbinden')}
                    </button>
                  </li>
                ))}
                {!v && <li className="apps-zeile klein">{t('Suche auf diesem Rechner …')}</li>}
              </ul>
              <button type="button" className="knopf-klein" disabled={laeuft} onClick={() => void anderes(art)}>
                {t('Anderes Programm wählen …')}
              </button>
            </section>
          )
        })}
        {meldung && (
          <p className="apps-meldung" role="status">
            {meldung}
          </p>
        )}
      </div>
    </div>
  )
}
