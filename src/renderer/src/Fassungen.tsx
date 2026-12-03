// Ältere Fassung eines Eintrags aus der täglichen Sicherung zurückholen (Entscheidung vom 08.11.2026:
// „Wiederherstellen je Eintrag mit Rückfrage“). Rechtsklick auf den Eintrag in der Seitenleiste, dann eine Fassung
// wählen; erst nach der Rückfrage wird zurückgeholt. Die jetzige Fassung kommt in den Papierkorb.
import { useEffect, useState } from 'react'
import type { EintragKurz, Fassung } from '../../shared/typen'
import { api } from './api'
import { sprache, t } from '../../shared/sprache'

// Name eines Stands: 2026-11-08, ein weiterer am selben Tag 2026-11-08_02 (dann „08.11.2026 (2.)“)
const datum = (x: string) => {
  const tag = sprache() === 'en' ? x.slice(0, 10) : `${x.slice(8, 10)}.${x.slice(5, 7)}.${x.slice(0, 4)}`
  return x.length > 10 ? `${tag} (${Number(x.slice(11))}.)` : tag
}

// eintrag: wird für jeden Eintrag neu angelegt (key in der Seitenleiste), damit keine Wahl von einem anderen bleibt
export function FassungFrage({ eintrag, schliessen }: { eintrag: EintragKurz; schliessen: () => void }) {
  const [liste, setListe] = useState<Fassung[] | null>(null)
  const [wahl, setWahl] = useState<string | null>(null) // Tag der gewählten Fassung (neuester Tag dieser Fassung)
  const [frage, setFrage] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState('')
  const [fertig, setFertig] = useState(false)

  useEffect(() => {
    let ab = false
    api.sicherung
      .fassungen(eintrag.ordner)
      .then((l) => !ab && setListe(l))
      .catch((x) => !ab && setMeldung(String(x)))
    return () => {
      ab = true
    }
  }, [eintrag.ordner])

  const gewaehlt = liste?.find((f) => f.tage[0] === wahl) ?? null
  const zeitraum = (f: Fassung) => (f.tage.length > 1 ? t('{von} bis {bis}', { von: datum(f.tage[f.tage.length - 1]), bis: datum(f.tage[0]) }) : datum(f.tage[0]))

  const zurueckholen = async () => {
    if (!gewaehlt) return
    setLaeuft(true)
    try {
      const r = await api.sicherung.wiederherstellen(eintrag.ordner, gewaehlt.tage[0], gewaehlt.sha)
      if ('fehler' in r) setMeldung(r.fehler)
      else {
        setFertig(true)
        const teile = [t('Zurückgeholt. Die vorige Fassung liegt in {pfad}.', { pfad: r.papierkorb })]
        if (r.zurueck.length === 1) teile.push(t('Eine fehlende Datei kam zurück.'))
        else if (r.zurueck.length) teile.push(t('{n} fehlende Dateien kamen zurück.', { n: r.zurueck.length }))
        if (r.nichtZurueck.length) teile.push(t('Nicht zurückgekommen: {dateien}', { dateien: r.nichtZurueck.join(', ') }))
        setMeldung(teile.join(' '))
      }
    } catch (x) {
      setMeldung(String(x))
    } finally {
      setLaeuft(false)
      setFrage(false)
    }
  }

  return (
    <div className="projekt-frage fassung-frage" role="dialog" aria-label={t('Ältere Fassung von {nr}', { nr: eintrag.nr })} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), schliessen())}>
      <p>
        <strong>{eintrag.nr}</strong>: {t('Fassungen aus der täglichen Sicherung')}
      </p>
      {liste === null && !meldung && <p className="klein">{t('Wird gelesen …')}</p>}
      {liste && !liste.length && <p className="klein">{t('In der Sicherung gibt es noch keine Fassung dieses Eintrags.')}</p>}
      {liste && liste.length > 0 && !fertig && (
        <div className="fassung-liste" role="radiogroup">
          {liste.map((f) => (
            <label key={f.tage[0]} className={f.gleichWieJetzt ? 'gleich' : ''} title={f.gleichWieJetzt ? t('So steht der Eintrag jetzt') : f.titel || undefined}>
              <input type="radio" name="fassung" disabled={f.gleichWieJetzt || laeuft} checked={wahl === f.tage[0]} onChange={() => (setWahl(f.tage[0]), setFrage(false))} />
              <span>
                {zeitraum(f)}
                {f.andererTitel && <span className="fassung-anders"> · {t('anderer Titel: {titel}', { titel: f.titel })}</span>}
              </span>
              <span className="klein">{f.gleichWieJetzt ? t('wie jetzt') : f.dateien === 1 ? t('{n} Zeichen, eine Datei', { n: f.zeichen }) : t('{n} Zeichen, {d} Dateien', { n: f.zeichen, d: f.dateien })}</span>
            </label>
          ))}
        </div>
      )}
      {frage && gewaehlt && (
        <p>{t('{nr} auf die Fassung vom {datum} zurücksetzen? Die jetzige Fassung kommt in den Papierkorb, fehlende Dateien von damals kommen zurück, vorhandene bleiben.', { nr: eintrag.nr, datum: datum(gewaehlt.tage[0]) })}</p>
      )}
      {meldung && <p className={fertig ? 'klein' : 'hinweis-text'}>{meldung}</p>}
      {!fertig && (
        <button type="button" className={frage ? 'gefahr' : ''} disabled={!gewaehlt || laeuft} onClick={() => (frage ? void zurueckholen() : setFrage(true))}>
          {frage ? t('Zurücksetzen') : t('Diese Fassung …')}
        </button>
      )}
      <button type="button" onClick={schliessen} autoFocus>
        {fertig ? 'OK' : t('Abbrechen')}
      </button>
    </div>
  )
}
