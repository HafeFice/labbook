// Vorschau der Umstellung eines alten Eintrags auf Format 2. Geschrieben wird erst nach „Umstellen“, und nur, wenn
// die Datei noch genau die aus der Vorschau ist. Nichts wird gelöscht, ohne dass der Nutzer das hier gesehen hat.
import { useState } from 'react'
import type { Eintrag, UmstellungsVorschau } from '../../shared/typen'
import { api } from './api'
import { einsetzen } from './Bearbeitbar'
import { t } from '../../shared/sprache'

type Roh = Record<string, unknown>

const ROLLEN: Record<string, string> = { edukt: 'Edukt', reagenz: 'Reagenz', katalysator: 'Katalysator', base: 'Base', additiv: 'Additiv', loesungsmittel: 'Lösungsmittel' }

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

// übrige Felder so, wie sie geschrieben werden (Feldname: Wert)
function felder(z: Roh, ohne: string[]): string {
  return Object.entries(z)
    .filter(([k]) => !ohne.includes(k))
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ')
}

type Props = { ordner: string; vorschau: UmstellungsVorschau; umgestellt: (e: Eintrag) => void; schliessen: () => void }

export function UmstellenVorschau({ ordner, vorschau: v, umgestellt, schliessen }: Props) {
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')

  const umstellen = async () => {
    setLaeuft(true)
    setFehler('')
    const r = await api.umstellen(ordner, v.stempel)
    setLaeuft(false)
    if (r.ok) umgestellt(r.eintrag)
    else setFehler('fehler' in r ? r.fehler : t('Nicht umgestellt.'))
  }

  return (
    <div className="umstellen" role="region" aria-label={t('Vorschau der Umstellung auf Format 2')}>
      <h3>{t('Vorschau: Umstellung auf Format 2')}</h3>
      <p className="klein">
        {einsetzen(
          t(
            'In den Kopf kommt {format}, die Felder {edukte} und {produkte} wandern mit ihren Werten wörtlich in {ansaetze}. Zeilen, die nur in der Tabelle unter „Ansatz“ stehen, kommen dazu, mit dem, was dort fett (eingesetzt) steht; was die Folie daraus gerechnet hat, nicht. Alle anderen Kopffelder und der ganze Text bleiben unverändert.'
          ),
          { format: <code>format: 2</code>, edukte: <code>edukte</code>, produkte: <code>produkte</code>, ansaetze: <code>ansaetze</code> }
        )}
      </p>
      <p className="umstellen-achtung">
        {t('Das Obsidian-Modul liest Format 2 für Reaktionsübersicht und Bestand noch nicht. Nach dem Umstellen fehlt dieser Eintrag dort, bis das Modul erweitert ist. Die Nextcloud hebt die bisherige Fassung als Version auf.')}
      </p>
      {v.ansaetze.map((a) => (
        <div key={String(a.id)} className="tabelle-rahmen">
          <table className="tabelle">
            <thead>
              <tr>
                <th>{t('Ansatz {id}', { id: String(a.id) })}</th>
                <th>{t('Rolle')}</th>
                <th>{t('Felder, wie sie geschrieben werden')}</th>
              </tr>
            </thead>
            <tbody>
              {liste(a.stoffe).map((s, i) => (
                <tr key={i}>
                  <td>
                    {s.bezug === true && <span title={t('Bezugssubstanz für die Äquivalente')}>● </span>}
                    {String(s.name ?? '')}
                  </td>
                  <td>{ROLLEN[String(s.rolle)] ? t(ROLLEN[String(s.rolle)]) : String(s.rolle ?? '')}</td>
                  <td className="pfad">{felder(s, ['name', 'rolle', 'bezug'])}</td>
                </tr>
              ))}
              {liste(a.produkte).map((p, i) => (
                <tr key={`p${i}`}>
                  <td>
                    <span className="klein">{String(p.id ?? '')} </span>
                    {String(p.name ?? '')}
                  </td>
                  <td>{t('Produkt')}</td>
                  <td className="pfad">{felder(p, ['id', 'name'])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {v.hinweise.length > 0 && (
        <>
          <p className="klein umstellen-titel">{t('Abgeleitet, bitte prüfen')}</p>
          <ul className="klein">
            {v.hinweise.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </>
      )}
      {v.nichtErkannt.length > 0 && (
        <>
          <p className="klein umstellen-titel">{t('Tabellenzeilen, die nur im Text bleiben')}</p>
          <ul className="klein pfad">
            {v.nichtErkannt.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </>
      )}
      {v.befunde.length > 0 && (
        <>
          <p className="klein umstellen-titel">{t('Formatprüfung danach')}</p>
          <ul className="klein">
            {v.befunde.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </>
      )}
      {v.kopfNeu && (
        <details className="umstellen-kopf">
          <summary className="klein">{t('Kopfbereich vorher und nachher')}</summary>
          <div className="text-vergleich">
            <div>
              <p className="klein">{t('vorher')}</p>
              <pre>{v.kopfAlt}</pre>
            </div>
            <div>
              <p className="klein">{t('nachher')}</p>
              <pre>{v.kopfNeu}</pre>
            </div>
          </div>
        </details>
      )}
      {fehler && <p className="rohdaten-meldung">{fehler}</p>}
      <div className="knoepfe">
        <button type="button" className="knopf" onClick={umstellen} disabled={laeuft}>
          {laeuft ? t('Stellt um …') : t('Umstellen')}
        </button>
        <button type="button" className="knopf zweit" onClick={schliessen}>
          {t('Abbrechen')}
        </button>
      </div>
    </div>
  )
}
