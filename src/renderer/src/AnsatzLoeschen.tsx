// Rückfrage vor dem Entfernen eines Ansatzes (seit 10.11.2026). Rückmeldung vom 09.11.2026: „Man kann die Ansätze nicht
// löschen (am besten über rechtsklick auf dem Eintrag in der linken Seitenleiste --> Löschen --> Bestätigung zum
// löschen)“. Dieselbe Rückfrage kommt aus der Seitenleiste und aus dem Menü am Ansatz im Kopf des Eintrags.
// Sie zeigt, was mit dem Ansatz geht (Zeilen, Beschreibung, Bilder) und was bleibt; die Rechnung ist dieselbe wie
// beim Entfernen im Hauptprozess (ansatzAbgang). Entfernt wird erst nach „Löschen“, in einem Schritt mit Prüfung
// des Stempels; der Ansatz liegt danach im Papierkorb des Laborbuchs.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AnsatzWegAntwort, Eintrag } from '../../shared/typen'
import { ansatzAbgang } from '../../shared/ansatzInhalt'
import { ansatzNummer } from '../../shared/kopie'
import { api } from './api'
import { t } from '../../shared/sprache'

type Roh = Record<string, unknown>
type Bild = { pfad: string; name: string }
type Stand = { eintrag: Eintrag; bilder: Bild[] }
export type AnsatzEntfernt = Extract<AnsatzWegAntwort, { ok: true }>

const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const gross = (x: unknown) => String(x ?? '').trim().toUpperCase()

// ordner: Ordner des Eintrags; ansatz: Buchstabe (id); entfernt: Antwort des Hauptprozesses und die Stelle, an der
// der Ansatz stand (für die Wahl des Ansatzes danach)
export function AnsatzLoeschen({ ordner, ansatz, schliessen, entfernt }: { ordner: string; ansatz: string; schliessen: () => void; entfernt: (r: AnsatzEntfernt, index: number) => void }) {
  const [stand, setStand] = useState<Stand | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const abbrechen = useRef<HTMLButtonElement>(null)

  const lade = useCallback(async (): Promise<Stand | null> => {
    const [e, b] = await Promise.all([api.eintrag(ordner), api.bilder(ordner)])
    if (!e) return null
    return { eintrag: e, bilder: Array.isArray(b) ? b : [] }
  }, [ordner])

  useEffect(() => {
    let ab = false
    lade()
      .then((s) => {
        if (ab) return
        if (s) setStand(s)
        else setFehler(t('Den Eintrag gibt es nicht mehr.'))
      })
      .catch((x) => !ab && setFehler(String(x)))
    return () => {
      ab = true
    }
  }, [lade])

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !laeuft) schliessen()
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [laeuft, schliessen])

  useEffect(() => {
    if (stand) abbrechen.current?.focus()
  }, [stand])

  const felder = stand?.eintrag.felder ?? {}
  const ansaetze = liste(felder.ansaetze)
  const index = ansaetze.findIndex((a) => gross(a.id) === gross(ansatz))
  const a = index < 0 ? null : ansaetze[index]
  const ab = stand && a ? ansatzAbgang(felder, index, stand.eintrag.text, stand.bilder) : null
  const name = stand && a ? ansatzNummer(felder, index) : ''
  const stoffe = a ? liste(a.stoffe).length : 0
  const produkte = a ? liste(a.produkte).length : 0
  const nichts = stand && !ab ? (ansaetze.length < 2 && a ? t('Das ist der einzige Ansatz; ein Eintrag braucht mindestens einen.') : t('Den Ansatz gibt es nicht mehr.')) : null

  const loeschen = async () => {
    if (!stand || !ab || laeuft) return
    setLaeuft(true)
    setFehler(null)
    try {
      const r = await api.ansatzEntfernen(ordner, stand.eintrag.stempel, ansatz)
      if (r.ok) {
        entfernt(r, index)
        return
      }
      // Meist wurde der Eintrag inzwischen gespeichert: neu lesen, damit die Liste stimmt und „Löschen“ noch einmal geht
      setFehler(r.fehler)
      const neu = await lade().catch(() => null)
      if (neu) setStand(neu)
    } catch (x) {
      setFehler(String(x))
    }
    setLaeuft(false)
  }

  const titel = name ? t('{name} löschen?', { name }) : t('Ansatz löschen?')
  return (
    <div className="etikett-huelle" onMouseDown={(e) => e.target === e.currentTarget && !laeuft && schliessen()}>
      <div className="etikett-dialog ansatz-weg" role="alertdialog" aria-modal="true" aria-label={titel}>
        <div className="etikett-kopf">
          <strong>{titel}</strong>
          <button type="button" className="mengen-zu" onClick={schliessen} disabled={laeuft} aria-label={t('Schließen')} title={t('Schließen')}>
            ✕
          </button>
        </div>
        {!stand && !fehler && <p className="klein">{t('Wird gelesen …')}</p>}
        {ab && a && (
          <>
            {typeof a.titel === 'string' && a.titel.trim() && <p className="ansatz-weg-titel">{a.titel.trim()}</p>}
            <div className="ansatz-weg-teil">
              <span className="ansatz-weg-kopf">{t('Geht in den Papierkorb')}</span>
              <ul>
                <li>
                  {[stoffe === 1 ? t('1 Stoff') : t('{n} Stoffe', { n: stoffe }), produkte === 1 ? t('1 Produkt') : t('{n} Produkte', { n: produkte })].join(', ')}
                </li>
                {ab.beschreibung && <li>{t('die Beschreibung dieses Ansatzes')}</li>}
                {ab.bilderWeg.length > 0 && (
                  <li>
                    {ab.bilderWeg.length === 1 ? t('1 Bild') : t('{n} Bilder', { n: ab.bilderWeg.length })}
                    <span className="ansatz-weg-namen">{ab.bilderWeg.map((b) => b.name).join(', ')}</span>
                  </li>
                )}
              </ul>
            </div>
            {(ab.bilderBleiben.length > 0 || ab.verwaist.length > 0) && (
              <div className="ansatz-weg-teil">
                <span className="ansatz-weg-kopf">{t('Bleibt im Eintrag')}</span>
                <ul>
                  {ab.bilderBleiben.length > 0 && (
                    <li>
                      {ab.bilderBleiben.length === 1 ? t('1 Bild, das anderswo im Eintrag genannt ist') : t('{n} Bilder, die anderswo im Eintrag genannt sind', { n: ab.bilderBleiben.length })}
                      <span className="ansatz-weg-namen">{ab.bilderBleiben.map((b) => b.name).join(', ')}</span>
                    </li>
                  )}
                  {ab.verwaist.length > 0 && (
                    <li>{ab.verwaist.length === 1 ? t('1 verknüpfte Messung, die an einem Produkt dieses Ansatzes hängt') : t('{n} verknüpfte Messungen, die an einem Produkt dieses Ansatzes hängen', { n: ab.verwaist.length })}</li>
                  )}
                </ul>
              </div>
            )}
            <p className="ansatz-weg-hinweis">
              {ansaetze.length === 2 ? t('Der andere Ansatz heißt danach wieder {nr}.', { nr: String(felder.nr ?? stand?.eintrag.nr ?? '') }) + ' ' : ''}
              {t('Strg+Z holt den Ansatz nicht zurück; er liegt dann im Papierkorb des Laborbuchs.')}
            </p>
          </>
        )}
        {nichts && <p className="ansatz-weg-fehler">{nichts}</p>}
        {fehler && <p className="ansatz-weg-fehler">{fehler}</p>}
        <div className="etikett-knoepfe ansatz-weg-knoepfe">
          <button type="button" className="knopf zweit" ref={abbrechen} onClick={schliessen} disabled={laeuft}>
            {t('Abbrechen')}
          </button>
          <button type="button" className="knopf gefahr" onClick={() => void loeschen()} disabled={!ab || laeuft}>
            {laeuft ? t('Löscht …') : t('Löschen')}
          </button>
        </div>
      </div>
    </div>
  )
}
