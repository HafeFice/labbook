// Bestandsliste einrichten (seit 0.98.0; Prüfung vom 16.11.2026: „nur noch eine Excel-Liste wählen und Spalten
// zuordnen“): Excel- oder CSV-Liste wählen, die App schlägt Kopfzeile und Spalten vor, man sieht die ersten Zeilen und
// eine Probe der gelesenen Stoffe und speichert. Die Liste selbst wird nur gelesen (main/bestandsliste.ts).
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BestandsAnsicht, BestandsFeld, BestandsProbe, BestandsZuordnung, EinrichtungStand } from '../../shared/typen'
import { api } from './api'
import { t } from '../../shared/sprache'

const FELDER: { feld: BestandsFeld; text: string }[] = [
  { feld: 'name', text: 'Name' },
  { feld: 'cas', text: 'CAS' },
  { feld: 'formel', text: 'Summenformel' },
  { feld: 'menge', text: 'Menge' },
  { feld: 'einheit', text: 'Einheit' },
  { feld: 'ort', text: 'Lagerort' },
  { feld: 'reinheit', text: 'Reinheit' },
  { feld: 'hersteller', text: 'Hersteller' },
  { feld: 'ghs', text: 'Gefahrensymbole' }
]

function buchstabe(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

function spaltenIndex(b: string): number {
  let n = 0
  for (const c of b) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

export function BestandslisteDialog({ datei: start, schliessen, gespeichert }: { datei: string | null; schliessen: () => void; gespeichert: (s: EinrichtungStand) => void }) {
  const [datei, setDatei] = useState<string | null>(start)
  const [ansicht, setAnsicht] = useState<BestandsAnsicht | null>(null)
  const [blaetter, setBlaetter] = useState<string[]>([])
  const [zeigeBlatt, setZeigeBlatt] = useState(0)
  const [kopfzeile, setKopfzeile] = useState(0)
  const [spalten, setSpalten] = useState<Partial<Record<BestandsFeld, string>>>({})
  const [quelle, setQuelle] = useState('')
  const [probe, setProbe] = useState<BestandsProbe | null>(null)
  const [meldung, setMeldung] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const nummer = useRef(0)

  const waehle = async (): Promise<boolean> => {
    const r = await api.einrichtung.bestandWaehlen()
    if ('abgebrochen' in r) return false
    if ('fehler' in r) {
      setMeldung(r.fehler)
      return false
    }
    setDatei(r.datei)
    return true
  }

  // ohne Datei gleich den Dialog zum Wählen; abgebrochen: zu
  useEffect(() => {
    if (start) return
    void waehle().then((ok) => !ok && !datei && schliessen())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!datei) return
    let ab = false
    setAnsicht(null)
    setProbe(null)
    setMeldung('')
    void api.einrichtung.bestandAnsehen(datei).then((a) => {
      if (ab) return
      if ('fehler' in a) return setMeldung(a.fehler)
      setAnsicht(a)
      const v = a.vorschlag
      const alle = a.blaetter.map((b) => b.blatt)
      const gewaehlt = v.blaetter?.length ? alle.filter((b) => v.blaetter!.some((x) => x.toLowerCase() === b.toLowerCase())) : alle
      setBlaetter(gewaehlt.length ? gewaehlt : alle)
      setZeigeBlatt(Math.max(0, alle.indexOf((gewaehlt.length ? gewaehlt : alle)[0])))
      setKopfzeile(v.kopfzeile ?? 0)
      setSpalten(v.spalten)
      setQuelle(a.quelle)
    })
    return () => {
      ab = true
    }
  }, [datei])

  useEffect(() => {
    // Esc schließt nur diesen Dialog, nicht die Einrichtung dahinter (die hört am Fenster)
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      schliessen()
    }
    document.addEventListener('keydown', taste)
    return () => document.removeEventListener('keydown', taste)
  }, [schliessen])

  const zuordnung = useMemo((): BestandsZuordnung | null => {
    if (!ansicht || !datei) return null
    const alle = ansicht.blaetter.map((b) => b.blatt)
    return {
      datei,
      ...(alle.length > 1 && blaetter.length < alle.length ? { blaetter } : {}),
      ...(kopfzeile ? { kopfzeile } : {}),
      spalten,
      ...(quelle.trim() ? { quelle: quelle.trim() } : {})
    }
  }, [ansicht, datei, blaetter, kopfzeile, spalten, quelle])

  // Probe der gelesenen Stoffe, kurz nach jeder Änderung
  useEffect(() => {
    if (!zuordnung) return
    if (!zuordnung.spalten.name) {
      setProbe(null)
      return
    }
    const n = ++nummer.current
    const zeit = setTimeout(() => {
      void api.einrichtung.bestandProbe(zuordnung).then((p) => {
        if (n !== nummer.current) return
        if ('fehler' in p) {
          setProbe(null)
          setMeldung(p.fehler)
        } else {
          setProbe(p)
          setMeldung('')
        }
      })
    }, 250)
    return () => clearTimeout(zeit)
  }, [zuordnung])

  const speichern = async () => {
    if (!zuordnung) return
    setLaeuft(true)
    const r = await api.einrichtung.bestandSpeichern(zuordnung)
    setLaeuft(false)
    if ('fehler' in r) return setMeldung(r.fehler)
    gespeichert(r)
    schliessen()
  }

  const blatt = ansicht?.blaetter[zeigeBlatt]
  const breite = blatt ? Math.max(1, ...blatt.zeilen.map((z) => z.length)) : 0
  const kopf = blatt && kopfzeile ? (blatt.zeilen[kopfzeile - 1] ?? []) : []
  const feldVon = (i: number) => FELDER.find((f) => spalten[f.feld] === buchstabe(i))
  // Beschriftung einer Spalte in der Auswahl: Buchstabe und Kopf, ohne Kopfzeile der erste Wert
  const spaltenText = (i: number) => {
    const k = kopf[i] || blatt?.zeilen.find((z) => z[i])?.[i] || ''
    return k ? `${buchstabe(i)} · ${k.length > 28 ? k.slice(0, 27) + '…' : k}` : buchstabe(i)
  }
  const setzeFeld = (feld: BestandsFeld, wert: string) =>
    setSpalten((s) => {
      const neu = { ...s }
      // eine Spalte nur für ein Feld
      for (const f of FELDER) if (wert && neu[f.feld] === wert) delete neu[f.feld]
      if (wert) neu[feld] = wert
      else delete neu[feld]
      return neu
    })

  return (
    <div className="apps-huelle" onMouseDown={(e) => e.target === e.currentTarget && schliessen()}>
      <div className="apps-dialog bestand-dialog" role="dialog" aria-modal="true" aria-labelledby="bestand-titel">
        <div className="apps-kopf">
          <div>
            <h2 id="bestand-titel">{t('Bestandsliste einrichten')}</h2>
            <p className="klein">{t('Die App liest die Liste nur und schlägt beim Eintippen eines Stoffs Lagerort und Menge vor. Sag ihr, welche Spalte was enthält.')}</p>
          </div>
          <button type="button" className="einrichtung-zu" aria-label={t('Schließen')} title={t('Schließen')} onClick={schliessen}>
            ✕
          </button>
        </div>

        <div className="bestand-datei">
          {/* Dateiname vorn, der Ordner darunter (abgeschnitten wird vorn, damit der Name sichtbar bleibt) */}
          <span className="bestand-dateiname">
            <strong>{datei ? datei.split(/[\\/]/).pop() : t('Keine Datei gewählt')}</strong>
            {datei && <span className="pfad" title={datei}>{datei.slice(0, Math.max(0, datei.length - (datei.split(/[\\/]/).pop()?.length ?? 0) - 1))}</span>}
          </span>
          <button type="button" onClick={() => void waehle()}>
            {t('Andere Datei …')}
          </button>
        </div>

        {!ansicht && datei && !meldung && <p className="klein">{t('Liste wird gelesen …')}</p>}

        {ansicht && (
          <>
            {ansicht.blaetter.length > 1 && (
              <div className="bestand-teil">
                <h3>{t('Blätter')}</h3>
                <div className="bestand-blaetter">
                  {ansicht.blaetter.map((b, i) => (
                    <label key={b.blatt} className={i === zeigeBlatt ? 'gezeigt' : ''}>
                      <input
                        type="checkbox"
                        checked={blaetter.includes(b.blatt)}
                        onChange={(e) => setBlaetter((x) => (e.target.checked ? ansicht.blaetter.map((y) => y.blatt).filter((y) => y === b.blatt || x.includes(y)) : x.filter((y) => y !== b.blatt)))}
                      />
                      <span onClick={(e) => (e.preventDefault(), setZeigeBlatt(i))} title={t('In der Vorschau zeigen')}>
                        {b.blatt} <small>({b.anzahl})</small>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="bestand-teil">
              <h3>
                {t('Vorschau')}
                {blatt && ansicht.blaetter.length > 1 ? ` · ${blatt.blatt}` : ''}
                {blatt && blatt.anzahl > blatt.zeilen.length ? ` · ${t('erste {n} von {alle} Zeilen', { n: blatt.zeilen.length, alle: blatt.anzahl })}` : ''}
              </h3>
              <div className="bestand-tabelle">
                <table>
                  <thead>
                    <tr>
                      <th />
                      {Array.from({ length: breite }, (_, i) => {
                        const f = feldVon(i)
                        return (
                          <th key={i} className={f ? 'belegt' : ''}>
                            {buchstabe(i)}
                            {f && <span className="bestand-marke">{t(f.text)}</span>}
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {blatt?.zeilen.map((z, zi) => (
                      <tr key={zi} className={zi + 1 === kopfzeile ? 'bestand-kopf' : kopfzeile && zi + 1 < kopfzeile ? 'bestand-davor' : ''}>
                        <th>
                          <button type="button" className="bestand-zeilennr" title={zi + 1 === kopfzeile ? t('Kopfzeile; nochmal klicken: keine Kopfzeile') : t('Als Kopfzeile nehmen')} onClick={() => setKopfzeile((k) => (k === zi + 1 ? 0 : zi + 1))}>
                            {zi + 1}
                          </button>
                        </th>
                        {Array.from({ length: breite }, (_, i) => (
                          <td key={i} className={feldVon(i) ? 'belegt' : ''}>
                            {z[i] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label className="bestand-kopfzeile">
                {t('Kopfzeile')}
                <select value={kopfzeile} onChange={(e) => setKopfzeile(Number(e.target.value))}>
                  <option value={0}>{t('keine')}</option>
                  {blatt?.zeilen.map((_, i) => (
                    <option key={i} value={i + 1}>
                      {t('Zeile {n}', { n: i + 1 })}
                    </option>
                  ))}
                </select>
                <small>{t('oder links auf die Zeilennummer klicken')}</small>
              </label>
            </div>

            <div className="bestand-teil">
              <h3>{t('Spalten')}</h3>
              <div className="bestand-felder">
                {FELDER.map((f) => (
                  <label key={f.feld} className={f.feld === 'name' && !spalten.name ? 'fehlt' : ''}>
                    <span>
                      {t(f.text)}
                      {f.feld === 'name' ? ' *' : ''}
                    </span>
                    <select value={spalten[f.feld] ?? ''} onChange={(e) => setzeFeld(f.feld, e.target.value)}>
                      <option value="">–</option>
                      {Array.from({ length: breite }, (_, i) => (
                        <option key={i} value={buchstabe(i)}>
                          {spaltenText(i)}
                        </option>
                      ))}
                      {spalten[f.feld] && spaltenIndex(spalten[f.feld]!) >= breite && <option value={spalten[f.feld]}>{spalten[f.feld]}</option>}
                    </select>
                  </label>
                ))}
                <label>
                  <span>{t('Name der Liste')}</span>
                  <input type="text" value={quelle} maxLength={40} placeholder={t('z. B. Bestand Labor 2')} onChange={(e) => setQuelle(e.target.value)} />
                </label>
              </div>
            </div>

            <div className="bestand-teil">
              <h3>{t('So liest die App die Liste')}</h3>
              {!spalten.name ? (
                <p className="klein">{t('Wähle zuerst die Spalte mit dem Namen der Stoffe.')}</p>
              ) : probe ? (
                <div className="bestand-probe">
                  <strong>{probe.anzahl === 1 ? t('1 Stoff') : t('{n} Stoffe', { n: probe.anzahl })}</strong>
                  <ul>
                    {probe.beispiele.map((s, i) => (
                      <li key={i}>
                        <b>{s.name}</b>
                        {[s.cas, s.formel, s.menge, s.ort].filter(Boolean).map((x, j) => (
                          <span key={j}> · {x}</span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="klein">{t('Wird gelesen …')}</p>
              )}
            </div>
          </>
        )}

        {meldung && (
          <p className="apps-meldung" role="status">
            {meldung}
          </p>
        )}
        <div className="rueckmeldung-knoepfe">
          <button type="button" onClick={schliessen}>
            {t('Abbrechen')}
          </button>
          <button type="button" className="haupt" disabled={laeuft || !zuordnung || !spalten.name || !probe || probe.anzahl === 0} onClick={() => void speichern()}>
            {ansicht?.gespeichert ? t('Änderung speichern') : t('Liste übernehmen')}
          </button>
        </div>
      </div>
    </div>
  )
}
