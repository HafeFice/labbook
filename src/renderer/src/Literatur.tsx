// Literatur eines Eintrags (Feld literatur): Paper mit DOI, Link oder PDF in der Nextcloud. Ein Klick öffnet das Paper
// (Link im Browser, PDF lokal); Claude verknüpft Paper selbst, aus denen etwas im Eintrag stammt (literatur_verknuepfen).
import { useState, type FormEvent } from 'react'
import { anzeigeTitel, baueLiteratur, gleicheQuelle, liesQuelle, type LiteraturZeile } from '../../shared/literatur'
import type { Aendern } from './bearbeiten'
import { ClaudeZeichen, claudeText } from './ClaudeZeichen'
import { heute } from './format'
import { api } from './api'
import { t } from '../../shared/sprache'
import { PERSON } from '../../shared/person'
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'

type Roh = Record<string, unknown>

function zeilen(v: unknown): LiteraturZeile[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object').map((x) => x as LiteraturZeile) : []
}

const pdfSymbol = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </svg>
)
const linkSymbol = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </svg>
)

// titel, kopfId: für eine weitere Kopie des Moduls („Literatur 2“, seit 18.11.2026)
export function Literatur({ felder, aendern, titel: kopfTitel, kopfId = 'h-literatur' }: { felder: Roh; aendern: Aendern | null; titel?: string; kopfId?: string }) {
  const liste = zeilen(felder.literatur)
  const [offen, setOffen] = useState(false)
  const [quelle, setQuelle] = useState('')
  const [titel, setTitel] = useState('')
  const [datei, setDatei] = useState('')
  const [notiz, setNotiz] = useState('')
  const [meldung, setMeldung] = useState('')

  const oeffne = async (z: LiteraturZeile) => {
    const r = await api.literaturOeffnen({ doi: z.doi, url: z.url, datei: z.datei })
    setMeldung(r ? r.fehler : '')
  }
  const waehle = async () => {
    const r = await api.literaturWaehlen()
    if ('fehler' in r) setMeldung(r.fehler)
    else if ('pfad' in r) {
      setDatei(r.pfad)
      setMeldung('')
    }
  }
  const leeren = () => {
    setOffen(false)
    setQuelle('')
    setTitel('')
    setDatei('')
    setNotiz('')
  }
  const hinzufuegen = (e: FormEvent) => {
    e.preventDefault()
    if (!aendern) return
    const q = quelle.trim() ? liesQuelle(quelle) : null
    if (quelle.trim() && !q) return setMeldung(t('Bitte eine DOI (10.xxxx/…) oder einen Link (https://…) eintragen.'))
    const r = baueLiteratur({ titel, notiz, datei, ...(q ?? {}) })
    // die Meldungen kommen aus shared/literatur.ts (dort deutsch, auch für Claude); hier für die Oberfläche übersetzt
    if ('fehler' in r) return setMeldung(t(r.fehler))
    if (liste.some((z) => gleicheQuelle(z, r.zeile))) return setMeldung(t('Diese Quelle steht schon da.'))
    aendern([{ art: 'haengeAn', pfad: ['literatur'], wert: { ...r.zeile, verknuepft: PERSON, datum: heute() } }], t('Literatur'))
    setMeldung('')
    leeren()
  }

  return (
    <>
      <div className="panel-kopf">
        <h2 id={kopfId}>{kopfTitel ?? t('Literatur')}</h2>
      </div>
      {liste.length > 0 && (
        <ul className="literatur-liste">
          {liste.map((z, i) => (
            <li key={i}>
              <button type="button" className="literatur-titel" onClick={() => void oeffne(z)} title={z.datei ? t('PDF öffnen: {datei}', { datei: z.datei }) : t('Im Browser öffnen: {adresse}', { adresse: z.doi ? `https://doi.org/${z.doi}` : String(z.url) })}>
                {z.datei ? pdfSymbol : linkSymbol}
                <span>{anzeigeTitel(z)}</span>
              </button>
              {z.doi && z.titel && <span className="klein literatur-doi">{z.doi}</span>}
              {z.notiz && <span className="literatur-notiz">{z.notiz}</span>}
              {z.verknuepft === 'claude' && <ClaudeZeichen titel={claudeText('Verknüpft', z.datum)} />}
              {aendern && (
                <button type="button" className="literatur-weg" aria-label={t('Aus der Literatur entfernen')} title={t('Aus der Literatur entfernen')} onClick={() => aendern([{ art: 'entferne', pfad: ['literatur', i] }], t('Literatur entfernt'))}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!liste.length && !offen && <p className="klein">{t('Noch keine Literatur.')}</p>}
      {aendern &&
        (offen ? (
          <form className="literatur-formular" onSubmit={hinzufuegen}>
            <input value={quelle} onChange={(e) => setQuelle(e.target.value)} placeholder={t('DOI oder Link')} aria-label={t('DOI oder Link')} autoFocus />
            <button type="button" className="knopf zweit" onClick={() => void waehle()} title={t('PDF aus dem Rohdaten-Ordner verknüpfen')}>
              {datei ? datei.split('/').pop() : t('PDF wählen …')}
            </button>
            <input value={titel} onChange={(e) => setTitel(e.target.value)} placeholder={t('Titel oder Autor, Zeitschrift, Jahr')} aria-label={t('Titel')} />
            <input value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder={t('Was daraus stammt (optional)')} aria-label={t('Notiz')} />
            <span className="literatur-knoepfe">
              <button type="submit" className="knopf">
                {t('Hinzufügen')}
              </button>
              <button type="button" className="knopf zweit" onClick={leeren}>
                {t('Abbrechen')}
              </button>
            </span>
          </form>
        ) : (
          // nur Symbol mit Tooltip wie unter der Stofftabelle (Rückmeldung vom 07.11.2026: Symbole „für alle anderen Buttons“)
          <button type="button" className="knopf-symbol" onClick={() => setOffen(true)} title={t('Paper verknüpfen')} aria-label={t('Paper verknüpfen')}>
            <Linien groesse={13}>{BAUSTEIN_SYMBOL.literatur}</Linien>
          </button>
        ))}
      {meldung && <p className="fehler-text">{meldung}</p>}
    </>
  )
}
