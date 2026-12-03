// Schalter „je Ansatz“ (ein Erlenmeyerkolben) oder „für alle Ansätze“ (drei) im Kopf eines Moduls, nur mit Symbolen und
// Tooltip, farblich neutral (Wunsch vom 18.11.2026). Gibt es beim Umschalten einen Konflikt (geltung.ts, umschaltFrage),
// fragt ein kleines Fenster am Schalter, was mit den Inhalten geschehen soll.
import { useEffect, useRef, useState } from 'react'
import type { Geltung, Wahl } from '../../shared/geltung'
import { t } from '../../shared/sprache'

const KOLBEN = 'M9 2.6h6M10 2.6v6.1L4.7 18.7A1.7 1.7 0 0 0 6.2 21.3h11.6a1.7 1.7 0 0 0 1.5-2.6L14 8.7V2.6M7.3 15.2h9.4'
const KOERPER = 'M10 2.6v6.1L4.7 18.7A1.7 1.7 0 0 0 6.2 21.3h11.6a1.7 1.7 0 0 0 1.5-2.6L14 8.7V2.6Z'

export function EinKolben({ groesse = 18 }: { groesse?: number }) {
  return (
    <svg width={groesse} height={groesse} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={KOLBEN} />
    </svg>
  )
}
// drei Kolben gestaffelt: zwei hinten, einer vorn (verdeckt die hinteren in der Farbe des Grunds, --kolben-grund)
export function DreiKolben({ groesse = 18 }: { groesse?: number }) {
  return (
    <svg width={Math.round(groesse * 1.42)} height={groesse} viewBox="0 0 34 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {[0, 14].map((x) => (
        <g key={x} transform={`translate(${x} 1) scale(0.82)`} strokeWidth="2.3">
          <path d={KOLBEN} />
        </g>
      ))}
      <g transform="translate(6.4 2.6) scale(0.9)" strokeWidth="2.1">
        <path d={KOERPER} className="kolben-deck" strokeWidth="5" />
        <path d={KOERPER} className="kolben-deck" />
        <path d={KOLBEN} />
      </g>
    </svg>
  )
}

export type GeltungFrage = { ziel: Geltung; andere: string[]; leere: string[]; zusammen: boolean }

// name: Name des Moduls; je: gilt es je Ansatz; frage: wäre das Umschalten ein Konflikt (dann mit Rückfrage);
// umschalten: null, wenn nur gelesen wird
export function GeltungSchalter({ name, je, frage, umschalten }: { name: string; je: boolean; frage: GeltungFrage | null; umschalten: ((wahl: Wahl) => void) | null }) {
  const [offen, setOffen] = useState(false)
  const huelle = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!offen) return
    const zu = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return
      if (e.type === 'mousedown' && huelle.current?.contains(e.target as Node)) return
      setOffen(false)
    }
    document.addEventListener('mousedown', zu)
    document.addEventListener('keydown', zu)
    return () => {
      document.removeEventListener('mousedown', zu)
      document.removeEventListener('keydown', zu)
    }
  }, [offen])
  const nach = (ziel: Geltung) => {
    if (!umschalten || (ziel === 'je') === je) return
    if (frage) setOffen(true)
    else umschalten(ziel === 'alle' ? 'nurA' : 'lassen')
  }
  const waehle = (w: Wahl) => {
    setOffen(false)
    umschalten?.(w)
  }
  const jeTipp = t('Je Ansatz') + '\n' + (je ? t('Jeder Ansatz hat hier eigene Inhalte.') : t('Umschalten: jeder Ansatz bekommt eigene Inhalte.'))
  const alleTipp = t('Für alle Ansätze') + '\n' + (je ? t('Umschalten: ein gemeinsamer Inhalt für alle Ansätze.') : t('Gilt für alle Ansätze gemeinsam.'))
  const liste = (x: string[]) => x.join(', ')
  return (
    <div className="geltung" ref={huelle}>
      <div className="geltung-schalter" role="radiogroup" aria-label={t('{name}: je Ansatz oder für alle Ansätze', { name })}>
        <button type="button" role="radio" aria-checked={je} className={je ? 'an' : ''} disabled={!umschalten && !je} onClick={() => nach('je')} title={jeTipp} aria-label={t('Je Ansatz')}>
          {/* Kolben im Umschalter kleiner als in der Rückfrage (Wunsch vom 19.11.2026: „Die Symbole bitte etwas kleiner“) */}
          <EinKolben groesse={14} />
        </button>
        <button type="button" role="radio" aria-checked={!je} className={!je ? 'an' : ''} disabled={!umschalten && je} onClick={() => nach('alle')} title={alleTipp} aria-label={t('Für alle Ansätze')}>
          <DreiKolben groesse={14} />
        </button>
      </div>
      {offen && frage && (
        <div className="geltung-frage" role="dialog" aria-label={frage.ziel === 'alle' ? t('{name} für alle Ansätze', { name }) : t('{name} je Ansatz', { name })}>
          <div className="geltung-frage-kopf">
            <span className="geltung-frage-kreis">{frage.ziel === 'alle' ? <DreiKolben /> : <EinKolben />}</span>
            <span className="geltung-frage-titel">{frage.ziel === 'alle' ? t('{name} für alle Ansätze', { name }) : t('{name} je Ansatz', { name })}</span>
          </div>
          <p className="geltung-frage-text">
            {frage.ziel === 'alle'
              ? frage.andere.length === 1
                ? t('{liste} hat eigene Inhalte. Was soll für alle gelten?', { liste: liste(frage.andere) })
                : t('{liste} haben eigene Inhalte. Was soll für alle gelten?', { liste: liste(frage.andere) })
              : t('{name} hat schon Inhalte. Was bekommen die übrigen Ansätze?', { name })}
          </p>
          {frage.ziel === 'alle' ? (
            <>
              {frage.zusammen && (
                <button type="button" className="geltung-wahl vor" autoFocus onClick={() => waehle('zusammen')}>
                  <span className="geltung-wahl-sym">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                      <path d="M4 6h16M4 12h16M4 18h10" />
                    </svg>
                  </span>
                  <span>
                    <b>{t('Alle Inhalte zusammenführen')}</b>
                    <small>{t('Untereinander, mit dem Namen des Ansatzes als Überschrift; doppelte Einträge nur einmal')}</small>
                  </span>
                </button>
              )}
              <button type="button" className={'geltung-wahl' + (frage.zusammen ? '' : ' vor')} autoFocus={!frage.zusammen} onClick={() => waehle('nurA')}>
                <span className="geltung-wahl-sym">
                  <EinKolben />
                </span>
                <span>
                  <b>{t('Nur den Inhalt des ersten Ansatzes')}</b>
                  <small>{frage.andere.length > 1 ? t('Was {liste} haben, bleibt gespeichert und ist beim Zurückschalten wieder da', { liste: liste(frage.andere) }) : t('Was {liste} hat, bleibt gespeichert und ist beim Zurückschalten wieder da', { liste: liste(frage.andere) })}</small>
                </span>
              </button>
            </>
          ) : (
            <>
              <button type="button" className="geltung-wahl vor" autoFocus onClick={() => waehle('lassen')}>
                <span className="geltung-wahl-sym">
                  <EinKolben />
                </span>
                <span>
                  <b>{t('Beim ersten Ansatz lassen')}</b>
                  <small>{(frage.leere.length > 1 ? t('{liste} beginnen leer', { liste: liste(frage.leere) }) : t('{liste} beginnt leer', { liste: liste(frage.leere) })) + (frage.andere.length ? ' · ' + t('Ansätze mit früheren Inhalten bekommen sie zurück') : '')}</small>
                </span>
              </button>
              <button type="button" className="geltung-wahl" onClick={() => waehle('kopieren')}>
                <span className="geltung-wahl-sym">
                  <DreiKolben />
                </span>
                <span>
                  <b>{t('In jeden Ansatz kopieren')}</b>
                  <small>{frage.leere.length > 1 ? t('{liste} bekommen eine Kopie; eigene Inhalte bleiben', { liste: liste(frage.leere) }) : t('{liste} bekommt eine Kopie; eigene Inhalte bleiben', { liste: liste(frage.leere) })}</small>
                </span>
              </button>
            </>
          )}
          <div className="geltung-frage-fuss">
            <button type="button" className="knopf zweit" onClick={() => setOffen(false)}>
              {t('Abbrechen')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
