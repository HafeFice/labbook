// Stoppuhr im Eintrag mit Zeitstempeln (Rückmeldung vom 08.11.2026, Daten und Regeln in shared/stoppuhr.ts). Runde Knöpfe
// rechts neben der Uhr wie bei einer Handy-Stoppuhr: Start; solange sie läuft, setzt der schwarze Knopf mit der
// Fahne sofort die Uhrzeit und öffnet das Textfeld (so stimmt die Zeit, auch wenn das Tippen dauert), daneben
// Anhalten; angehalten Weiter und Zurücksetzen. Die festen Vorschläge („Analyse entnommen“, „Zugabe“, „Beobachtung“)
// gibt es nicht mehr (Rückmeldung vom 08.11.2026: „nicht notwendig“). Gespeichert wird jeder Klick sofort im Kopf des
// Eintrags; die Zeit seit dem Start ist berechnet (grau, kursiv). Zurücksetzen löscht Zeit und Zeitstempel nur nach
// Rückfrage.
// Mehrere Uhren seit 13.11.2026 (Rückmeldung: „eine zweite Stoppuhr hinzufügen …, wenn man z.B. mehrere Schritte
// hintereinander timen will, oder wenn man zwei Stoffe der selben Reihe zeitversetzt angesetzt hat“): die erste bleibt
// unter stoppuhr (ältere Einträge und Claudes Werkzeug unverändert), weitere stehen unter stoppuhren als Liste
// { name, start, ende, marken }. Jede Uhr kann einen Namen haben; weitere lassen sich wieder entfernen.
// Uhrzeiten nachträglich ändern seit 13.11.2026 (Rückmeldung: „Hier hab ich vergessen, den Timer zu beenden, die Zeit ist also
// falsch“): Start und Ende oben, Datum und Uhrzeit jedes Zeitstempels in der Tabelle anklicken. Die aufgezeichnete
// Uhrzeit bleibt im Eintrag (vorher), die geänderte trägt ein Sternchen; Regeln in shared/stoppuhr.ts (zeitAendern).
import { useRef, useEffect, useState } from 'react'
import type { Aendern } from './bearbeiten'
import type { Aenderung, Pfad } from '../../shared/typen'
import { Bearbeitbar, EntfernenKnopf, einsetzen, Stift } from './Bearbeitbar'
import { dauer, leseStoppuhr, neueZeit, zeigeDatum, zeigeDauer, zeigeUhrzeit, zeitAendern, zeitstempel, zeitTeile } from '../../shared/stoppuhr'
import { t } from '../../shared/sprache'
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'

type Roh = Record<string, unknown>
const objekt = (v: unknown): Roh | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Roh) : null)
type Teile = { datum?: string; uhrzeit?: string }

// Datum oder Uhrzeit zum Anklicken und Ändern; Enter oder Verlassen speichert, Esc bricht ab. speichern gibt einen Fehler
// zurück (das Feld bleibt dann offen) oder null.
function ZeitWert(props: { zeit: string; anzeige: string; teil: 'datum' | 'uhrzeit' | 'beide'; vorher?: string | null; label: string; speichern: ((teile: Teile) => string | null) | null }) {
  const { zeit, anzeige, teil, vorher, label, speichern } = props
  const [offen, setOffen] = useState(false)
  const [entwurf, setEntwurf] = useState(() => zeitTeile(zeit))
  const [fehler, setFehler] = useState<string | null>(null)
  const huelle = useRef<HTMLSpanElement>(null)
  const erledigt = useRef(false)
  const stern = vorher ? (
    <span className="stoppuhr-korr" title={t('Von Hand geändert, aufgezeichnet war {zeit}', { zeit: `${zeigeDatum(vorher)} ${zeigeUhrzeit(vorher)}` })}>
      *
    </span>
  ) : null
  if (!speichern)
    return (
      <>
        {anzeige}
        {stern}
      </>
    )
  const oeffnen = () => {
    erledigt.current = false
    setEntwurf(zeitTeile(zeit))
    setFehler(null)
    setOffen(true)
  }
  const fertig = (uebernehmen: boolean) => {
    if (erledigt.current) return
    const alt = zeitTeile(zeit)
    const teile: Teile = {
      ...(teil !== 'uhrzeit' && entwurf.datum !== alt.datum ? { datum: entwurf.datum } : {}),
      ...(teil !== 'datum' && entwurf.uhrzeit !== alt.uhrzeit ? { uhrzeit: entwurf.uhrzeit } : {})
    }
    const f = uebernehmen && (teile.datum !== undefined || teile.uhrzeit !== undefined) ? speichern(teile) : null
    if (f) return setFehler(f)
    erledigt.current = true
    setOffen(false)
  }
  if (offen)
    return (
      <span
        ref={huelle}
        className="stoppuhr-zeitfeld"
        onBlur={(e) => !huelle.current?.contains(e.relatedTarget as Node | null) && fertig(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            fertig(true)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            fertig(false)
          }
        }}
      >
        {teil !== 'uhrzeit' && (
          <input type="date" data-bearbeitet="" className="zelle stoppuhr-eingabe" aria-label={t('Datum')} value={entwurf.datum} autoFocus={teil === 'datum'} onChange={(e) => setEntwurf((x) => ({ ...x, datum: e.target.value }))} />
        )}
        {teil !== 'datum' && (
          <input type="time" step={1} data-bearbeitet="" className="zelle stoppuhr-eingabe" aria-label={t('Uhrzeit')} value={entwurf.uhrzeit} autoFocus onChange={(e) => setEntwurf((x) => ({ ...x, uhrzeit: e.target.value }))} />
        )}
        {fehler && <span className="fehler-text stoppuhr-zeitfehler">{fehler}</span>}
      </span>
    )
  return (
    <span className="bearbeitbar stoppuhr-zeitwert">
      <span className="bearbeitbar-wert" onClick={oeffnen}>
        {anzeige}
      </span>
      {stern}
      <button type="button" className="stift" onClick={oeffnen} aria-label={t('{label} ändern', { label })} title={t('{label} ändern', { label })}>
        <Stift />
      </button>
    </span>
  )
}

export function StoppuhrBaustein({ felder, aendern }: { felder: Roh; aendern: Aendern | null }) {
  const weitere = Array.isArray(felder.stoppuhren) ? felder.stoppuhren : []
  const erste = objekt(felder.stoppuhr)
  const mehrere = weitere.length > 0
  const dazu = () => aendern?.([{ art: 'haengeAn', pfad: ['stoppuhren'], wert: { name: t('Stoppuhr {n}', { n: weitere.length + 2 }), marken: [] } }], t('Stoppuhr hinzugefügt'))
  return (
    <div className="baustein stoppuhr">
      <EineUhr roh={erste} pfad={['stoppuhr']} aendern={aendern} mitName={mehrere} vorgabeName={t('Stoppuhr {n}', { n: 1 })} />
      {weitere.map((w, k) => (
        <EineUhr key={k} roh={objekt(w) ?? {}} pfad={['stoppuhren', k]} aendern={aendern} mitName vorgabeName={t('Stoppuhr {n}', { n: k + 2 })} entfernbar />
      ))}
      {aendern && (
        // nur das Sinnbild mit „+“ wie „+ Stoff“, „+ Stufe“ unter der Stofftabelle (Rückmeldung vom 13.11.2026: „eher so in dem
        // Stil von den anderen“)
        <button type="button" className="knopf-symbol stoppuhr-dazu" onClick={dazu} title={t('Noch eine Stoppuhr, z. B. für einen zweiten Ansatz, der später gestartet wurde')} aria-label={t('+ Stoppuhr')}>
          <Linien groesse={13}>{BAUSTEIN_SYMBOL.stoppuhr}</Linien>
        </button>
      )}
    </div>
  )
}

function EineUhr(props: { roh: Roh | null; pfad: Pfad; aendern: Aendern | null; mitName: boolean; vorgabeName: string; entfernbar?: boolean }) {
  const { roh: rohUhr, pfad, aendern, mitName, vorgabeName, entfernbar } = props
  const u = leseStoppuhr(rohUhr)
  const laeuft = !!u.start && !u.angehalten
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(() => {
    if (!laeuft) return
    setJetzt(Date.now())
    const uhr = setInterval(() => setJetzt(Date.now()), 500)
    return () => clearInterval(uhr)
  }, [laeuft])
  // Stelle des Zeitstempels, der eben ohne Text gesetzt wurde: dessen Textfeld steht offen
  const [neu, setNeu] = useState<number | null>(null)
  const [frage, setFrage] = useState<'zuruecksetzen' | 'entfernen' | null>(null)
  const zeit = u.start ? dauer(u.start, u.ende ?? (u.angehalten ? null : jetzt)) : null
  const marken = [...u.marken].sort((a, b) => Date.parse(a.zeit) - Date.parse(b.zeit))
  const letzte = marken.length ? marken[marken.length - 1] : null
  const vorhanden = !!rohUhr
  const name = typeof rohUhr?.name === 'string' ? rohUhr.name : ''
  const p = (...rest: (string | number)[]): Pfad => [...pfad, ...rest]

  // was als ende im Kopf steht, lesbar oder nicht (u.ende ist ohne gültigen Start immer leer)
  const roh = rohUhr ?? {}
  const endeRoh = roh.ende !== undefined && roh.ende !== null && roh.ende !== '' ? String(roh.ende) : null
  // ein von Hand geändertes Ende behält seine aufgezeichnete Uhrzeit auch als Zeitstempel (13.11.2026)
  const endeVorher = u.endeVorher ? { vorher: u.endeVorher } : {}
  const ohneVorher = (...felder: string[]): Aenderung[] => felder.filter((f) => f in roh).map((f) => ({ art: 'entferne', pfad: p(f) }))
  // Uhrzeit von Start, Ende oder einem Zeitstempel ändern; gibt einen Fehler zurück oder null
  const zeitSetzen = (ziel: 'start' | 'ende' | number, alt: string) =>
    aendern &&
    ((teile: Teile): string | null => {
      const neu = neueZeit(alt, teile)
      if (!neu) return t('Uhrzeit nicht lesbar')
      const r = zeitAendern(rohUhr, ziel, neu)
      if ('fehler' in r) return t(r.fehler)
      if (r.schritte.length) aendern(r.schritte.map((s): Aenderung => (s.art === 'setze' ? { ...s, pfad: p(...s.pfad) } : { ...s, pfad: p(...s.pfad) })), t('Uhrzeit geändert'))
      return null
    })
  // Start: steht schon etwas da (z. B. Zeitstempel bei unlesbarem Start), nur den Start setzen; ein alter, unlesbarer
  // Start und ein ende bleiben als Zeitstempel erhalten (Prüfung vom 08.11.2026), nichts verschwindet
  const starten = () =>
    aendern?.(
      vorhanden
        ? [
            ...(u.startUnlesbar ? [{ art: 'haengeAn' as const, pfad: p('marken'), wert: { zeit: u.startUnlesbar, text: t('Start (vorher)') } }] : []),
            ...(endeRoh ? [{ art: 'haengeAn' as const, pfad: p('marken'), wert: { zeit: endeRoh, text: t('angehalten'), ...endeVorher } }, { art: 'entferne' as const, pfad: p('ende') }] : []),
            ...ohneVorher('startVorher', 'endeVorher'),
            ...(Array.isArray(roh.marken) ? [] : [{ art: 'setze' as const, pfad: p('marken'), wert: [] }]),
            { art: 'setze', pfad: p('start'), wert: zeitstempel() }
          ]
        : [{ art: 'setze', pfad, wert: { start: zeitstempel(), marken: [] } }],
      t('Stoppuhr gestartet')
    )
  const anhalten = () => aendern?.([{ art: 'setze', pfad: p('ende'), wert: zeitstempel() }, ...ohneVorher('endeVorher')], t('Stoppuhr angehalten'))
  // Fortsetzen: die Uhrzeit des Anhaltens bleibt als Zeitstempel im Protokoll, dazu einer fürs Fortsetzen (Prüfung vom
  // 08.11.2026: vorher war sie danach weg); die Zeit zählt weiter ab dem ersten Start
  const weiter = () =>
    aendern?.(
      [
        ...(endeRoh ? [{ art: 'haengeAn' as const, pfad: p('marken'), wert: { zeit: endeRoh, text: t('angehalten'), ...endeVorher } }] : []),
        { art: 'haengeAn', pfad: p('marken'), wert: { zeit: zeitstempel(), text: t('fortgesetzt') } },
        { art: 'entferne', pfad: p('ende') },
        ...ohneVorher('endeVorher')
      ],
      t('Stoppuhr läuft weiter')
    )
  // Zeitstempel ohne Text; dessen Textfeld öffnet sich gleich
  const marke = () => {
    aendern?.([{ art: 'haengeAn', pfad: p('marken'), wert: { zeit: zeitstempel(), text: '' } }], t('Zeitstempel'))
    setNeu(u.anzahl)
  }
  // Stopp nach dem Anhalten: die Uhrzeit des Anhaltens ist das Ende der Reaktion, als Zeitstempel im Protokoll
  const beenden = () =>
    aendern?.(
      [
        { art: 'setze', pfad: p('beendet'), wert: true },
        { art: 'haengeAn', pfad: p('marken'), wert: { zeit: endeRoh ?? zeitstempel(), text: t('Reaktionsende'), ...(endeRoh ? endeVorher : {}) } }
      ],
      t('Reaktionsende markiert')
    )
  // Zurücksetzen: die erste Uhr verschwindet ganz (wie bisher), eine weitere behält ihren Namen
  const zuruecksetzen = () =>
    aendern?.(entfernbar ? [{ art: 'setze', pfad, wert: { ...(name ? { name } : {}), marken: [] } }] : [{ art: 'entferne', pfad }], t('Stoppuhr zurückgesetzt'))
  const umbenennen = (w: string) => {
    const n = w.trim()
    if (!vorhanden) return aendern?.([{ art: 'setze', pfad, wert: { name: n, marken: [] } }], t('Name der Stoppuhr'))
    aendern?.([n ? { art: 'setze', pfad: p('name'), wert: n } : { art: 'entferne', pfad: p('name') }], t('Name der Stoppuhr'))
  }

  return (
    <div className="stoppuhr-uhr-block">
      {mitName && (
        <div className="stoppuhr-name">
          <Bearbeitbar wert={name} label={t('Name der Stoppuhr')} platzhalter={vorgabeName} speichern={aendern && umbenennen} />
          {entfernbar && aendern && (
            <button type="button" className="knopf-klein" onClick={() => (u.start || u.anzahl ? setFrage('entfernen') : aendern([{ art: 'entferne', pfad }], t('Stoppuhr entfernt')))} title={t('Diese Stoppuhr entfernen')}>
              {t('Entfernen')}
            </button>
          )}
        </div>
      )}
      <div className="stoppuhr-kopf">
        <span className="stoppuhr-anzeige">
          <span className={'stoppuhr-zeit' + (laeuft ? ' laeuft' : '')} title={t('Zeit seit dem Start (berechnet)')}>
            {zeigeDauer(zeit ?? 0)}
          </span>
          {u.start && (
            <span className="klein">
              {laeuft ? (
                <>
                  {einsetzen(t('läuft seit {uhr}'), {
                    uhr: <ZeitWert zeit={u.start} anzeige={zeigeUhrzeit(u.start, zeitstempel())} teil="beide" vorher={u.startVorher} label={t('Start')} speichern={zeitSetzen('start', u.start)} />
                  })}
                  {/* seit dem letzten Zeitstempel (Rückmeldung vom 13.11.2026: „wieviel Zeit jeweils verstrichen ist“), berechnet */}
                  {letzte ? ' · ' + t('letzter Zeitstempel vor {dauer}', { dauer: zeigeDauer(Math.max(0, jetzt - Date.parse(letzte.zeit))) }) : ''}
                </>
              ) : u.ende ? (
                // angehalten: Start und Ende, beide zum Ändern (13.11.2026)
                <>
                  {einsetzen(t('gestartet um {uhr}'), {
                    uhr: <ZeitWert zeit={u.start} anzeige={zeigeUhrzeit(u.start, u.ende)} teil="beide" vorher={u.startVorher} label={t('Start')} speichern={zeitSetzen('start', u.start)} />
                  })}
                  {' · '}
                  {einsetzen(u.beendet ? t('Reaktion beendet um {uhr}') : t('angehalten um {uhr}'), {
                    uhr: <ZeitWert zeit={u.ende} anzeige={zeigeUhrzeit(u.ende, u.start)} teil="beide" vorher={u.endeVorher} label={u.beendet ? t('Reaktionsende') : t('Ende')} speichern={zeitSetzen('ende', u.ende)} />
                  })}
                </>
              ) : (
                t('angehalten, Uhrzeit nicht lesbar: {roh}', { roh: u.endeUnlesbar ?? '' })
              )}
            </span>
          )}
        </span>
        {aendern && (
          <span className="stoppuhr-knoepfe">
            {!u.start && (
              <button type="button" className="stoppuhr-rund voll" onClick={starten}>
                {t('Start')}
              </button>
            )}
            {laeuft && (
              <>
                <button type="button" className="stoppuhr-rund voll" onClick={marke} aria-label={t('Zeitstempel')} title={t('Zeitstempel setzen')}>
                  {/* Fahne: diesen Moment markieren */}
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 21V4" />
                    <path d="M5 4h11l-2 4 2 4H5" fill="currentColor" />
                  </svg>
                </button>
                <button type="button" className="stoppuhr-rund hohl" onClick={anhalten}>
                  {t('Anhalten')}
                </button>
              </>
            )}
            {u.start && u.angehalten && !u.beendet && (
              <>
                {/* „Start“ und „Löschen“ wie bei der Handy-Stoppuhr; „Fortsetzen“ und „Zurücksetzen“ passen nicht in
                    den Kreis */}
                <button type="button" className="stoppuhr-rund voll" onClick={weiter} title={t('Weiterlaufen lassen ab dem ersten Start')}>
                  {t('Start')}
                </button>
                <button type="button" className="stoppuhr-rund stopp" onClick={beenden} title={t('Die Uhrzeit des Anhaltens als Ende der Reaktion markieren')}>
                  {t('Stopp')}
                </button>
                <button type="button" className="stoppuhr-rund hohl" onClick={() => setFrage('zuruecksetzen')} title={t('Zurücksetzen')}>
                  {t('Löschen')}
                </button>
              </>
            )}
            {u.start && u.beendet && (
              <button type="button" className="stoppuhr-rund hohl" onClick={() => setFrage('zuruecksetzen')} title={t('Zurücksetzen')}>
                {t('Löschen')}
              </button>
            )}
          </span>
        )}
        {u.startUnlesbar && <span className="fehler-text">{t('Start nicht lesbar: {roh}', { roh: u.startUnlesbar })}</span>}
      </div>
      {frage && (
        <div className="baustein-frage" role="alertdialog" aria-label={frage === 'entfernen' ? t('Diese Stoppuhr entfernen') : t('Stoppuhr zurücksetzen')} onKeyDown={(e) => e.key === 'Escape' && setFrage(null)}>
          <p>
            {frage === 'entfernen'
              ? t('„{name}“ mit Zeit und allen {n} Zeitstempeln entfernen?', { name: name || vorgabeName, n: u.anzahl })
              : u.anzahl
                ? t('Zeit und alle {n} Zeitstempel löschen?', { n: u.anzahl })
                : t('Zeit löschen?')}
          </p>
          <div className="baustein-frage-knoepfe">
            <button
              type="button"
              className="knopf gefahr"
              autoFocus
              onClick={() => {
                if (frage === 'entfernen') aendern?.([{ art: 'entferne', pfad }], t('Stoppuhr entfernt'))
                else zuruecksetzen()
                setFrage(null)
              }}
            >
              {frage === 'entfernen' ? t('Entfernen') : t('Löschen')}
            </button>
            <button type="button" className="knopf zweit" onClick={() => setFrage(null)}>
              {t('Abbrechen')}
            </button>
          </div>
        </div>
      )}
      {(marken.length > 0 || u.unlesbar.length > 0) && (
        <table className="tabelle baustein-tabelle stoppuhr-tabelle">
          <thead>
            <tr>
              {/* Datum als eigene Spalte für jeden Zeitpunkt (Rückmeldung vom 09.11.2026) */}
              <th>{t('Datum')}</th>
              <th>{t('Uhrzeit')}</th>
              <th className="r" title={t('Zeit seit dem Start (berechnet)')}>
                {t('seit Start')}
              </th>
              {/* Zeit seit dem vorigen Zeitstempel, beim ersten seit dem Start (Rückmeldung vom 13.11.2026) */}
              <th className="r" title={t('Zeit seit dem vorigen Zeitstempel (berechnet)')}>
                {t('Abstand')}
              </th>
              <th>{t('Was')}</th>
              {aendern && <th />}
            </tr>
          </thead>
          <tbody>
            {marken.map((m, k) => {
              const seit = dauer(u.start, m.zeit)
              const abstand = dauer(k ? marken[k - 1].zeit : u.start, m.zeit)
              return (
                <tr key={m.i}>
                  <td className="stoppuhr-uhr">
                    <ZeitWert zeit={m.zeit} anzeige={zeigeDatum(m.zeit)} teil="datum" label={t('Datum')} speichern={zeitSetzen(m.i!, m.zeit)} />
                  </td>
                  <td className="stoppuhr-uhr">
                    <ZeitWert zeit={m.zeit} anzeige={zeigeUhrzeit(m.zeit)} teil="uhrzeit" vorher={m.vorher} label={t('Uhrzeit')} speichern={zeitSetzen(m.i!, m.zeit)} />
                  </td>
                  <td className="r ber" title={t('Zeit seit dem Start (berechnet)')}>
                    {seit === null ? '–' : zeigeDauer(seit)}
                  </td>
                  <td className="r ber" title={k ? t('Zeit seit dem vorigen Zeitstempel (berechnet)') : t('Zeit seit dem Start (berechnet)')}>
                    {abstand === null ? '–' : (k ? '+' : '') + zeigeDauer(abstand)}
                  </td>
                  <td>
                    <Bearbeitbar
                      key={`${m.i}-${neu === m.i ? 'neu' : ''}`}
                      wert={m.text}
                      label={t('Was')}
                      platzhalter={t('z. B. Analyse entnommen')}
                      startOffen={neu === m.i}
                      speichern={
                        aendern &&
                        ((w: string) => {
                          setNeu(null)
                          aendern([{ art: 'setze', pfad: p('marken', m.i!, 'text'), wert: w.trim() }], t('Zeitstempel'))
                        })
                      }
                    />
                  </td>
                  {aendern && (
                    <td className="aktionen">
                      <EntfernenKnopf label={m.text || t('Zeitstempel')} entfernen={() => aendern([{ art: 'entferne', pfad: p('marken', m.i!) }], t('Zeitstempel entfernt'))} />
                    </td>
                  )}
                </tr>
              )
            })}
            {u.unlesbar.map((m) => (
              <tr key={'u' + m.i} className="stoppuhr-unlesbar">
                <td colSpan={4} className="fehler-text" title={t('Uhrzeit nicht lesbar, bleibt unverändert')}>
                  {t('nicht lesbar: {roh}', { roh: m.roh || '–' })}
                </td>
                <td>{m.text}</td>
                {aendern && (
                  <td className="aktionen">
                    <EntfernenKnopf label={m.text || t('Zeitstempel')} entfernen={() => aendern([{ art: 'entferne', pfad: p('marken', m.i) }], t('Zeitstempel entfernt'))} />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
