// Ein Kasten im Eintrag (Reaktion, Beschreibung, Daten …), oben rechts ein- und ausklappbar. Eingeklappt bleibt nur
// die Überschrift stehen. Was eingeklappt ist, merkt sich die App pro Rechner, für alle Einträge gleich.
import { useState, type ReactNode } from 'react'
import { t } from '../../shared/sprache'
import { GriffKnopf, type Griff } from './Verschieben'

const SPEICHER = 'laborbuch.eingeklappt'

function eingeklappt(): Set<string> {
  try {
    const l = JSON.parse(localStorage.getItem(SPEICHER) ?? '[]') as unknown
    return new Set(Array.isArray(l) ? l.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

// Reihenfolge der Kästen ändern (Rückmeldung vom 09.11.2026: „die Reihenfolge der Module (vielleicht auch durch Drag)
// verändern können, z.B. wenn man den Timer direkt nach der Stöchiometrie haben möchte“): am Griff links ziehen, die
// anderen Kästen gleiten zur Seite (Verschieben.tsx), oder mit dem Griff im Fokus die Pfeiltasten
export type Ziehen = Griff

// Eingeklappt merken (pro Rechner, für alle Einträge gleich); auch für die Karten der Reaktion (Schlüssel teil:…)
export function istEingeklappt(id: string): boolean {
  return eingeklappt().has(id)
}
export function merkeEingeklappt(id: string, zu: boolean): void {
  const s = eingeklappt()
  if (zu) s.add(id)
  else s.delete(id)
  try {
    localStorage.setItem(SPEICHER, JSON.stringify([...s]))
  } catch {
    /* dann nur bis zum Neustart */
  }
}

// Symbole oben rechts in Kasten und Karten: Einklappen (immer zu sehen) und ✕ (erst beim Darüberfahren)
export function KlappSymbol() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 15l6-6 6 6" />
    </svg>
  )
}
export function WegSymbol() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

// weg: unauffälliges ✕ neben dem Einklappen, nimmt den Baustein heraus (nach Rückfrage, siehe EintragAnsicht);
// oben: Inhalt über dem Kasteninhalt, z. B. diese Rückfrage; ohneKlappe: die Reaktion als Gruppe von Karten, die
// jede selbst einklappen (Rückmeldung vom 09.11.2026)
// schalter: „je Ansatz / für alle Ansätze“ neben dem Einklappen (GeltungSchalter.tsx, seit 18.11.2026)
export function Kasten({ id, titel, className, children, weg, oben, ziehen, ohneKlappe, schalter }: { id: string; titel: string; className?: string; children: ReactNode; weg?: () => void; oben?: ReactNode; ziehen?: Ziehen; ohneKlappe?: boolean; schalter?: ReactNode }) {
  const [zuGemerkt, setZu] = useState(() => eingeklappt().has(id))
  const zu = zuGemerkt && !ohneKlappe
  const umschalten = () => {
    merkeEingeklappt(id, !zu)
    setZu(!zu)
  }
  return (
    <section
      ref={ziehen?.ref}
      className={'panel' + (className ? ' ' + className : '') + (zu ? ' zu' : '')}
      aria-labelledby={`h-${id}`}
    >
      {!ohneKlappe && (
        <button type="button" className="panel-klappe" onClick={umschalten} aria-expanded={!zu} aria-label={zu ? t('{titel} aufklappen', { titel }) : t('{titel} einklappen', { titel })} title={zu ? t('Aufklappen') : t('Einklappen')}>
          <KlappSymbol />
        </button>
      )}
      {weg && (
        <button type="button" className="panel-weg" onClick={weg} aria-label={t('{titel} aus dem Eintrag nehmen', { titel })} title={t('Aus dem Eintrag nehmen')}>
          <WegSymbol />
        </button>
      )}
      {schalter && <div className="panel-geltung">{schalter}</div>}
      {/* drei Punkte links wie an den Teilen darin (Rückmeldung vom 09.11.2026) */}
      {ziehen && <GriffKnopf griff={ziehen} titel={titel} className="panel-griff" />}
      {oben}
      <div className="panel-inhalt">{children}</div>
    </section>
  )
}
