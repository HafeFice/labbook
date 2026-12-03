// Laborbuchnummer im Kopf: ein Klick öffnet ein kleines Feld zum Ändern. Der Hauptprozess benennt Ordner und Notiz
// um und setzt die Nummer in Kopf, Produkt-IDs und Überschrift (main/umbenennen.ts).
// Seit 10.11.2026 steht bei mehreren Ansätzen die Nummer des gewählten Ansatzes im Kopf (ST201-A) und lässt sich hier
// ändern (Rückmeldung vom 09.11.2026: „Sodass man auch ST201_1, ST201_2, ... z.B. schreiben kann.“); die Regeln stehen in
// shared/kopie.ts (ansatzNummerAendern). Ein leeres Feld stellt die Vorgabe Nummer-Buchstabe wieder her.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Eintrag } from '../../shared/typen'
import { ansatzNummer, ansatzNummerAendern } from '../../shared/kopie'
import type { Aendern } from './bearbeiten'
import { api } from './api'
import { t } from '../../shared/sprache'

type Props = {
  eintrag: Eintrag
  umbenannt: ((ordner: string) => void) | null // null: nur anzeigen
  bereit: boolean // keine Speicherung mehr unterwegs (sonst passt der Stempel nicht)
  felder?: Record<string, unknown> // Kopf mit den noch nicht gespeicherten Änderungen
  ansatz?: number // gewählter Ansatz
  aendern?: Aendern | null
}

export function NummerAendern({ eintrag, umbenannt, bereit, felder, ansatz = 0, aendern }: Props) {
  const mehrere = !!felder && Array.isArray(felder.ansaetze) && felder.ansaetze.length > 1
  const anzeige = mehrere ? ansatzNummer(felder, ansatz, eintrag.nr) : eintrag.nr
  // im Banner mit Leerzeichen statt Bindestrich: „ST308 C“ (Wunsch vom 19.11.2026). Nur die Anzeige; die Nummer des
  // Ansatzes und die Produkt-IDs (quelle: ST308-C) bleiben, wie sie sind, und das Feld zum Ändern zeigt sie so.
  const sichtbar = anzeige.startsWith(eintrag.nr + '-') && anzeige.length > eintrag.nr.length + 1 ? `${eintrag.nr} ${anzeige.slice(eintrag.nr.length + 1)}` : anzeige
  const [offen, setOffen] = useState(false)
  const [entwurf, setEntwurf] = useState(eintrag.nr)
  const [entwurfAnsatz, setEntwurfAnsatz] = useState(anzeige)
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const huelle = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!offen) return
    setEntwurf(eintrag.nr)
    setEntwurfAnsatz(anzeige)
    setFehler('')
  }, [offen, eintrag.nr, anzeige])

  useEffect(() => {
    if (!offen) return
    const klick = (e: MouseEvent) => {
      if (!laeuft && !huelle.current?.contains(e.target as Node)) setOffen(false)
    }
    document.addEventListener('mousedown', klick)
    return () => document.removeEventListener('mousedown', klick)
  }, [offen, laeuft])

  if (!umbenannt) return <span className="kopf-nr">{sichtbar}</span>

  const neu = entwurf.trim()
  const nrAnders = !!neu && neu !== eintrag.nr
  const ansatzAnders = mehrere && !!aendern && entwurfAnsatz.trim() !== anzeige
  const ausfuehren = async () => {
    if (laeuft || (!nrAnders && !ansatzAnders)) return
    if (nrAnders && ansatzAnders) return setFehler(t('Bitte erst die eine Nummer ändern, dann die andere.'))
    if (ansatzAnders && felder && aendern) {
      const r = ansatzNummerAendern(felder, ansatz, entwurfAnsatz)
      if ('fehler' in r) return setFehler(r.fehler)
      if (r.aenderungen.length) aendern(r.aenderungen, t('Nummer des Ansatzes'))
      return setOffen(false)
    }
    setLaeuft(true)
    setFehler('')
    try {
      const r = await api.umbenennen(eintrag.ordner, eintrag.stempel, neu)
      if ('fehler' in r) return setFehler(r.fehler)
      setOffen(false)
      umbenannt(r.ordner)
    } catch (x) {
      setFehler(String(x))
    } finally {
      setLaeuft(false)
    }
  }
  const tasten = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void ausfuehren()
    } else if (e.key === 'Escape' && !laeuft) {
      e.preventDefault()
      setOffen(false)
    }
  }

  return (
    <span className="nummer-huelle" ref={huelle}>
      <button type="button" className="kopf-nr kopf-nr-knopf" onClick={() => setOffen((o) => !o)} title={t('Nummer ändern')} aria-expanded={offen}>
        {sichtbar}
      </button>
      {offen && (
        <div className="nummer-dialog" role="dialog" aria-label={t('Laborbuchnummer ändern')}>
          {mehrere && aendern && (
            <label className="nummer-feld">
              <span>{t('Nummer des Ansatzes')}</span>
              <input autoFocus value={entwurfAnsatz} maxLength={40} spellCheck={false} onChange={(e) => setEntwurfAnsatz(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={tasten} />
            </label>
          )}
          <label className="nummer-feld">
            <span>{mehrere ? t('Nummer des Eintrags') : t('Neue Nummer')}</span>
            <input autoFocus={!mehrere || !aendern} value={entwurf} maxLength={40} spellCheck={false} onChange={(e) => setEntwurf(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={tasten} />
          </label>
          {fehler && <p className="nummer-fehler">{fehler}</p>}
          {!bereit && <p className="nummer-hinweis">{t('Speichert noch, gleich geht es.')}</p>}
          <div className="nummer-knoepfe">
            <button type="button" onClick={() => setOffen(false)} disabled={laeuft}>
              {t('Abbrechen')}
            </button>
            <button type="button" className="haupt" onClick={() => void ausfuehren()} disabled={laeuft || !bereit || (!nrAnders && !ansatzAnders)}>
              {laeuft ? t('Ändert …') : t('Ändern')}
            </button>
          </div>
        </div>
      )}
    </span>
  )
}
