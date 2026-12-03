// „Spektrum hinzufügen“ (Wunsch vom 17.11.2026: wie im LC-MS-Programm weitere Spektren dazunehmen, und zwar jedes
// beliebige, auch aus einem anderen Laborbucheintrag): die Messungen dieses Eintrags, die in anderen Reitern offenen
// und eine Suche über alle NMR-Messungen in den Rohdaten (Name enthält den Text; die Nummer eines Eintrags findet
// seine Messungen). Das Fenster bleibt offen, bis man fertig ist, damit sich mehrere nacheinander dazunehmen lassen.
import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/sprache'
import { datumDe } from '../format'
import { nmr } from './api'
import { SYM } from './symbole'

// experiment: bei einer Messung aus einem anderen Reiter das dort gezeigte Experiment
type Fund = { pfad: string; name: string; geaendert?: string; experiment?: string }
const ohneZip = (name: string) => name.replace(/(\.zip)+$/i, '')

export function SpektrumWahl({ weitere, dabei, hinzu, zu }: { weitere: Fund[]; dabei: string[]; hinzu: (pfad: string, experiment?: string) => Promise<string | null>; zu: () => void }) {
  const [text, setText] = useState('')
  const [funde, setFunde] = useState<Fund[] | null>(null)
  const [offene, setOffene] = useState<Fund[]>([])
  const [laeuft, setLaeuft] = useState<string | null>(null)
  const [fehler, setFehler] = useState<{ pfad: string; text: string } | null>(null)
  const nr = useRef(0)

  useEffect(() => {
    void nmr.offene().then((x) => setOffene(x.map(({ pfad, name, experiment }) => ({ pfad, name, experiment }))))
  }, [])
  // Suche kurz nach dem letzten Tastendruck
  useEffect(() => {
    const frage = text.trim()
    if (frage.length < 2) {
      setFunde(null)
      return
    }
    const meine = ++nr.current
    const uhr = setTimeout(() => {
      void nmr.suche(frage).then((x) => meine === nr.current && setFunde(x))
    }, 220)
    return () => clearTimeout(uhr)
  }, [text])
  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.stopPropagation()
      zu()
    }
    document.addEventListener('keydown', taste, true)
    return () => document.removeEventListener('keydown', taste, true)
  }, [zu])

  const nimm = async (x: Fund) => {
    setLaeuft(x.pfad)
    setFehler(null)
    const f = await hinzu(x.pfad, x.experiment)
    setLaeuft(null)
    if (f) setFehler({ pfad: x.pfad, text: f })
  }
  const zeile = (x: Fund) => {
    const da = dabei.includes(x.pfad)
    return (
      <li key={x.pfad} className={da ? 'dabei' : ''}>
        <button type="button" onClick={() => !da && void nimm(x)} disabled={da || laeuft !== null} title={da ? t('Schon dabei') : t('Zum Spektrum dazunehmen')}>
          <span className="nmr-wahl-zeichen">{da ? SYM.haken : SYM.hinzu}</span>
          <span className="nmr-wahl-name">
            {ohneZip(x.name)}
            {fehler?.pfad === x.pfad && <small className="fehler">{fehler.text}</small>}
          </span>
          {x.geaendert && <small>{datumDe(x.geaendert.slice(0, 10))}</small>}
          <span className="nmr-wahl-stand">{laeuft === x.pfad ? t('lädt …') : da ? t('dabei') : t('Hinzufügen')}</span>
        </button>
      </li>
    )
  }
  // was schon unter „dieser Eintrag“ oder „offen“ steht, nicht noch einmal unter den Funden
  const oben = new Set([...weitere, ...offene].map((x) => x.pfad))
  const gefunden = (funde ?? []).filter((x) => !oben.has(x.pfad))
  const offeneAndere = offene.filter((x) => !weitere.some((w) => w.pfad === x.pfad))

  return (
    <div className="nmr-dialog-huelle" onPointerDown={(ev) => ev.target === ev.currentTarget && zu()}>
      <div className="nmr-dialog" role="dialog" aria-label={t('Spektrum hinzufügen')}>
        <div className="nmr-dialog-kopf">
          {SYM.hinzu}
          <b>{t('Spektrum hinzufügen')}</b>
          <button type="button" className="nmr-klein" onClick={zu} title={t('Schließen · Esc')} aria-label={t('Schließen')}>
            {SYM.mal}
          </button>
        </div>
        <label className="nmr-suchfeld">
          {SYM.suche}
          <input autoFocus value={text} onChange={(ev) => setText(ev.target.value)} placeholder={t('Alle NMR-Messungen durchsuchen: Nummer eines Eintrags oder Teil des Namens')} aria-label={t('Suche in allen NMR-Messungen')} spellCheck={false} />
        </label>
        <div className="nmr-dialog-liste">
          {funde !== null && (
            <>
              <h4>{t('Gefunden')}</h4>
              {gefunden.length ? <ul>{gefunden.map(zeile)}</ul> : <p className="nmr-leer">{funde.length ? t('Alle Treffer stehen schon unten.') : t('Keine NMR-Messung, deren Name „{text}“ enthält.', { text: text.trim() })}</p>}
            </>
          )}
          <h4>{t('Aus diesem Eintrag')}</h4>
          {weitere.length ? <ul>{weitere.map(zeile)}</ul> : <p className="nmr-leer">{t('Zu diesem Eintrag gibt es keine weitere NMR-Messung.')}</p>}
          {offeneAndere.length > 0 && (
            <>
              <h4>{t('In anderen Reitern geöffnet')}</h4>
              <ul>{offeneAndere.map(zeile)}</ul>
            </>
          )}
        </div>
        <div className="nmr-dialog-fuss">
          <small>{t('Überlagern lassen sich Spektren desselben Kerns. Unter Datei blendet ein Klick auf den Namen ein Spektrum aus und wieder ein.')}</small>
          <button type="button" className="nmr-haupt" onClick={zu}>
            {t('Fertig')}
          </button>
        </div>
      </div>
    </div>
  )
}
