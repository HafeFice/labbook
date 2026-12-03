// Bausteine zum Bearbeiten einzelner Felder: Wert anzeigen, Stift beim Darüberfahren, Enter oder Verlassen
// speichert, Esc bricht ab. Dazu Hinweise, die erst beim Darüberfahren erscheinen.
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../shared/sprache'
import { zahlAnzeige, zahlSpeichern } from './format'

// Hinweistext am Seitenende befestigt, damit Tabellen mit Scrollbalken ihn nicht abschneiden. Um ein Feld zum
// Bearbeiten herum (P4: Stoffe und Produkte in der Tabelle) mit verzoegerung (ms) und ohneFokus: der Hinweis kommt
// erst nach kurzem Verweilen, nicht während man tippt, und das Feld bekommt keinen zweiten Tabstopp.
// hell: weiße Karte statt dunklem Hinweis (Vorschau der Bausteine)
export function Tipp({ inhalt, children, className, verzoegerung = 0, ohneFokus, hell }: { inhalt: ReactNode; children: ReactNode; className?: string; verzoegerung?: number; ohneFokus?: boolean; hell?: boolean }) {
  const anker = useRef<HTMLSpanElement>(null)
  const uhr = useRef<number | undefined>(undefined)
  const [ort, setOrt] = useState<{ x: number; y: number } | null>(null)
  const zeigenJetzt = () => {
    if (anker.current?.querySelector('input, textarea, select') || document.querySelector('.vorschlaege')) return
    const r = anker.current?.getBoundingClientRect()
    // rechts vom Fenstermittelpunkt endet der Hinweis am Symbol, sonst beginnt er dort
    const x = r ? (r.left > window.innerWidth / 2 ? r.right - 320 : r.left) : 0
    if (r) setOrt({ x: Math.min(Math.max(8, x), window.innerWidth - 328), y: r.bottom + 6 })
  }
  const zeigen = () => {
    window.clearTimeout(uhr.current)
    if (verzoegerung) uhr.current = window.setTimeout(zeigenJetzt, verzoegerung)
    else zeigenJetzt()
  }
  const weg = () => {
    window.clearTimeout(uhr.current)
    setOrt(null)
  }
  useEffect(() => () => window.clearTimeout(uhr.current), [])
  return (
    <span
      ref={anker}
      className={'tipp' + (className ? ' ' + className : '')}
      tabIndex={ohneFokus ? undefined : 0}
      onMouseEnter={zeigen}
      onMouseLeave={weg}
      onPointerDown={ohneFokus ? weg : undefined}
      onFocus={ohneFokus ? undefined : zeigen}
      onBlur={ohneFokus ? undefined : weg}
    >
      {children}
      {ort &&
        createPortal(
          <span className={'tipp-text' + (hell ? ' tipp-hell' : '')} role="tooltip" style={{ left: ort.x, top: ort.y }}>
            {inhalt}
          </span>,
          document.body
        )}
    </span>
  )
}

// Übersetzter Text mit Elementen an Stelle der Platzhalter: einsetzen(t('{nr} löschen?'), { nr: <strong>{nr}</strong> })
export function einsetzen(text: string, teile: Record<string, ReactNode>): ReactNode[] {
  return text.split(/\{(\w+)\}/).map((s, i) => (i % 2 ? <Fragment key={i}>{s in teile ? teile[s] : `{${s}}`}</Fragment> : s))
}

export function Stift() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </svg>
  )
}

export type Option = { wert: string; text: string }

// Vorschlag unter dem Eingabefeld (z. B. Stoffe beim Eintippen eines Namens)
export type Vorschlag = { schluessel: string; text: string; zusatz?: string; marke?: string }

type Props = {
  wert: string // Inhalt des Eingabefelds
  label: string // Name des Felds für Screenreader und den Stift
  speichern: ((neu: string) => void) | null // null: nur anzeigen
  anzeige?: ReactNode // was ohne Bearbeiten zu sehen ist; sonst wert
  art?: 'text' | 'zahl' | 'datum' | 'auswahl'
  optionen?: Option[]
  platzhalter?: string // z. B. was die Rechnung ergibt
  startOffen?: boolean
  className?: string
  vorschlaege?: (eingabe: string) => Vorschlag[] // nur bei art text
  waehle?: (schluessel: string) => void // ein Vorschlag wurde gewählt (statt den Text zu speichern)
}

// Tab wie in einer Tabellenkalkulation (Rückmeldung vom 28.10.2026): speichert und öffnet das nächste Feld
// derselben Tabelle, Umschalt+Tab das vorige. Gezählt wird die Stelle, weil die Zeilen nach dem Speichern neu
// gezeichnet werden; ohne weiteres Feld bleibt es beim gewohnten Tab (Verlassen speichert).
function nachbarFeld(feld: HTMLElement, richtung: 1 | -1): (() => void) | null {
  const bereich = feld.closest('table') ?? document.body
  const felder = [...bereich.querySelectorAll('.bearbeitbar-wert')]
  const davor = felder.filter((w) => w.compareDocumentPosition(feld) & Node.DOCUMENT_POSITION_FOLLOWING).length
  // nach dem Schließen ist das offene Feld selbst wieder eins davon, an der Stelle davor
  const stelle = davor + richtung
  if (stelle < 0 || stelle > felder.length) return null
  return () => setTimeout(() => (bereich.querySelectorAll('.bearbeitbar-wert')[stelle] as HTMLElement | undefined)?.click(), 0)
}

// Pfeil nach unten oder oben wie in Excel (Wunsch vom 18.11.2026: „In der Tabelle wäre es schön, wenn man mit Pfeiltaste nach
// unten in die Zeile nach unten gehen könnte … beim Eintragen von mehreren Werten ganz entspannt“): speichert und öffnet
// das Feld derselben Spalte in der nächsten Zeile mit einem Feld dort; Zeilen ohne eins (Stufenköpfe, berechnete Werte)
// werden übersprungen. Die Spalte zählt nach ihrer Lage (Zellen, die mehrere Spalten überspannen, zählen mehrfach); Zeile
// und Spalte werden gemerkt, weil die Tabelle nach dem Speichern neu gezeichnet wird. Ohne Feld darunter bleibt es beim
// gewohnten Verhalten der Taste.
function spalteVon(zelle: HTMLTableCellElement): number {
  let s = 0
  for (let c = zelle.previousElementSibling; c; c = c.previousElementSibling) s += (c as HTMLTableCellElement).colSpan || 1
  return s
}
function zelleIn(zeile: HTMLTableRowElement, spalte: number): HTMLTableCellElement | null {
  let s = 0
  for (const c of zeile.cells) {
    if (s === spalte) return c
    s += c.colSpan || 1
    if (s > spalte) return null
  }
  return null
}
function zeilenNachbar(feld: HTMLElement, richtung: 1 | -1): (() => void) | null {
  const zelle = feld.closest('td, th') as HTMLTableCellElement | null
  const zeile = zelle?.parentElement as HTMLTableRowElement | null
  const tabelle = zeile?.closest('table')
  if (!zelle || !zeile || !tabelle) return null
  const spalte = spalteVon(zelle)
  const zeilen = [...tabelle.rows]
  for (let i = zeilen.indexOf(zeile) + richtung; i >= 0 && i < zeilen.length; i += richtung) {
    if (!zelleIn(zeilen[i], spalte)?.querySelector('.bearbeitbar-wert')) continue
    return () => setTimeout(() => (zelleIn(tabelle.rows[i], spalte)?.querySelector('.bearbeitbar-wert') as HTMLElement | null)?.click(), 0)
  }
  return null
}

export function Bearbeitbar({ wert, label, speichern, anzeige, art = 'text', optionen, platzhalter, startOffen, className, vorschlaege, waehle }: Props) {
  const [offen, setOffen] = useState(!!startOffen && !!speichern)
  const [entwurf, setEntwurf] = useState(art === 'zahl' ? zahlAnzeige(wert) : wert)
  const [markiert, setMarkiert] = useState(-1)
  const [geaendert, setGeaendert] = useState(false) // Vorschläge erst, wenn getippt wurde
  const feld = useRef<HTMLInputElement | HTMLSelectElement | null>(null)
  const erledigt = useRef(false)
  // gespeichert wird nur, was getippt wurde: wer mit Tab durch die Felder geht, überschreibt nichts, was die Tabelle
  // inzwischen neu gerechnet hat
  const getippt = useRef(false)

  useLayoutEffect(() => {
    if (!offen) return
    feld.current?.focus()
    if (feld.current instanceof HTMLInputElement && art !== 'datum') feld.current.select()
  }, [offen, art])

  // Wert kann sich von außen ändern (gespeichert, zusammengeführt), solange nicht getippt wird
  useEffect(() => {
    if (!offen || !getippt.current) setEntwurf(art === 'zahl' ? zahlAnzeige(wert) : wert)
  }, [wert, offen, art])

  // Zahlen mit dem Dezimaltrenner der Oberfläche, auch im offenen Feld; getippt werden darf Punkt oder Komma
  const gezeigt = art === 'zahl' ? zahlAnzeige(wert) : wert
  const inhalt = anzeige ?? (gezeigt || <span className="leer-wert">{platzhalter ?? '–'}</span>)
  if (!speichern) return <span className={className}>{inhalt}</span>

  const oeffnen = () => {
    erledigt.current = false
    getippt.current = false
    setEntwurf(gezeigt)
    setGeaendert(false)
    setMarkiert(-1)
    setOffen(true)
  }
  const schliessen = (uebernehmen: boolean, neu = entwurf) => {
    if (erledigt.current) return
    erledigt.current = true
    setOffen(false)
    const w = art === 'zahl' ? zahlSpeichern(neu.trim()) : art === 'text' ? neu.trim() : neu
    if (uebernehmen && w !== wert && (getippt.current || neu !== entwurf)) speichern(w)
  }

  const liste = offen && geaendert && vorschlaege && art === 'text' ? vorschlaege(entwurf) : []
  const nimm = (v: Vorschlag) => {
    if (erledigt.current) return
    erledigt.current = true
    setOffen(false)
    waehle?.(v.schluessel)
  }

  if (offen) {
    const gemeinsam = {
      'aria-label': label,
      // offenes Feld; beim Schließen des Fensters wird es erst verlassen und gespeichert (speicherstand.ts)
      'data-bearbeitet': '',
      className: 'zelle' + (art === 'zahl' ? ' zahl' : '') + (className ? ' ' + className : ''),
      onKeyDown: (e: KeyboardEvent) => {
        if (liste.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          e.preventDefault()
          setMarkiert((m) => (e.key === 'ArrowDown' ? Math.min(liste.length - 1, m + 1) : Math.max(-1, m - 1)))
          return
        }
        if (e.key === 'Enter' && liste.length && markiert >= 0) {
          e.preventDefault()
          nimm(liste[markiert])
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          schliessen(true)
        } else if (e.key === 'Escape') {
          e.preventDefault()
          schliessen(false)
        } else if (e.key === 'Tab') {
          const weiter = nachbarFeld(e.currentTarget as HTMLElement, e.shiftKey ? -1 : 1)
          if (!weiter) return
          e.preventDefault()
          schliessen(art !== 'auswahl')
          weiter()
        } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && art !== 'auswahl' && art !== 'datum' && !e.altKey) {
          // Auswahllisten und Datumsfelder brauchen die Pfeile selbst
          const weiter = zeilenNachbar(e.currentTarget as HTMLElement, e.key === 'ArrowDown' ? 1 : -1)
          if (!weiter) return
          e.preventDefault()
          schliessen(true)
          weiter()
        }
      }
    }
    if (art === 'auswahl') {
      return (
        <select
          {...gemeinsam}
          ref={(r) => {
            feld.current = r
          }}
          value={entwurf}
          onChange={(e) => schliessen(true, e.target.value)}
          onBlur={() => schliessen(false)}
        >
          {!optionen?.some((o) => o.wert === entwurf) && <option value={entwurf}>{entwurf || '–'}</option>}
          {optionen?.map((o) => (
            <option key={o.wert} value={o.wert}>
              {o.text}
            </option>
          ))}
        </select>
      )
    }
    const eingabe = (
      <input
        {...gemeinsam}
        ref={(r) => {
          feld.current = r
        }}
        type={art === 'datum' ? 'date' : 'text'}
        inputMode={art === 'zahl' ? 'decimal' : undefined}
        value={entwurf}
        placeholder={platzhalter}
        role={vorschlaege ? 'combobox' : undefined}
        aria-expanded={vorschlaege ? liste.length > 0 : undefined}
        aria-autocomplete={vorschlaege ? 'list' : undefined}
        onChange={(e) => {
          getippt.current = true
          setEntwurf(e.target.value)
          setGeaendert(true)
          setMarkiert(-1)
        }}
        onBlur={() => schliessen(true)}
      />
    )
    if (!vorschlaege) return eingabe
    return (
      <span className="vorschlag-huelle">
        {eingabe}
        {liste.length > 0 && (
          <ul
            className="vorschlaege"
            role="listbox"
            aria-label={t('Vorschläge für {label}', { label })}
            // über der Seite, damit kein Scrollbereich (z. B. der Tabelle) die Liste abschneidet
            style={((r) => (r ? { left: r.left, top: r.bottom + 4 } : undefined))(feld.current?.getBoundingClientRect())}
          >
            {liste.map((v, i) => (
              <li
                key={v.schluessel}
                role="option"
                aria-selected={i === markiert}
                className={i === markiert ? 'an' : ''}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setMarkiert(i)}
                onClick={() => nimm(v)}
              >
                <span className="vorschlag-text">{v.text}</span>
                {v.zusatz && <span className="vorschlag-zusatz">{v.zusatz}</span>}
                {v.marke && <span className="vorschlag-marke">{v.marke}</span>}
              </li>
            ))}
          </ul>
        )}
      </span>
    )
  }

  return (
    <span className={'bearbeitbar' + (className ? ' ' + className : '')}>
      <span className="bearbeitbar-wert" onClick={oeffnen}>
        {inhalt}
      </span>
      <button type="button" className="stift" onClick={oeffnen} aria-label={t('{label} bearbeiten', { label })} title={t('{label} bearbeiten', { label })}>
        <Stift />
      </button>
    </span>
  )
}

// Zwei kleine Symbole für eine Ecke: ⚠ bei Widersprüchen, ⓘ für allgemeine Infos und fehlende Angaben
// gleiche Meldungen einmal, mit Anzahl: "Zeile ohne Name (3×)"
function zusammen(liste: string[]): string[] {
  const zahl = new Map<string, number>()
  for (const x of liste) zahl.set(x, (zahl.get(x) ?? 0) + 1)
  return [...zahl].map(([x, n]) => (n > 1 ? `${x.replace(/\.$/, '')} (${n}×)` : x))
}

// titel: Überschrift in den Tooltips und Text am Knopf („1 Hinweis“), nur wenn es etwas gibt (Kopf des Eintrags, Rückmeldung
// am 09.11.2026: „Der Informationsbutton nur anzeigen, wenn es etwas gibt wofür man die Information braucht, und dann den
// Text eindeutiger gestalten“)
export function Hinweise({ warnungen: alleWarnungen, hinweise: alleHinweise, info, titel }: { warnungen: string[]; hinweise: string[]; info: ReactNode; titel?: string }) {
  const warnungen = zusammen(alleWarnungen)
  const hinweise = zusammen(alleHinweise)
  if (titel && !warnungen.length && !hinweise.length) return null
  const kopf = (text: string) => (titel ? <p className="hinweise-titel">{text}</p> : null)
  return (
    <span className={'hinweise' + (titel ? ' beschriftet' : '')}>
      {warnungen.length > 0 && (
        <Tipp
          className="symbol warnung"
          inhalt={
            <>
              {kopf(t('{titel}: Werte passen nicht zusammen', { titel: titel ?? '' }))}
              <ul>
                {warnungen.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              {titel && info}
            </>
          }
        >
          <span className="symbol-inhalt" aria-label={t('{n} Widersprüche', { n: warnungen.length })}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" />
            </svg>
            {titel ? (warnungen.length === 1 ? t('1 Widerspruch') : t('{n} Widersprüche', { n: warnungen.length })) : warnungen.length}
          </span>
        </Tipp>
      )}
      {(!titel || hinweise.length > 0) && <Tipp
        className={'symbol info' + (hinweise.length ? ' mit-zahl' : '')}
        inhalt={
          <>
            {hinweise.length > 0 && kopf(t('{titel}: Was noch fehlt', { titel: titel ?? '' }))}
            {hinweise.length > 0 && (
              <ul>
                {hinweise.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            )}
            {info}
          </>
        }
      >
        {/* als gezeichnetes Symbol statt des Zeichens ⓘ, das unscharf wirkte (Rückmeldung vom 08.11.2026: „etwas dezenter, mehr
            aligned mit dem Rest und höher aufgelöst“) */}
        <span className="symbol-inhalt" aria-label={hinweise.length ? t('{n} Hinweise und Erklärung', { n: hinweise.length }) : t('Erklärung')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9.2" />
            <path d="M12 11v5.5M12 7.6h.01" strokeWidth="2.2" />
          </svg>
          {hinweise.length > 0 && (titel ? (hinweise.length === 1 ? t('1 Hinweis') : t('{n} Hinweise', { n: hinweise.length })) : hinweise.length)}
        </span>
      </Tipp>}
    </span>
  )
}

// Zweimal klicken zum Entfernen: erst fragt der Knopf nach, nach 4 s vergisst er die Frage wieder
// symbol: statt ✕ ein eigenes Zeichen (Karten der Reaktion: dasselbe ✕ wie an den Kästen)
export function EntfernenKnopf({ label, entfernen, symbol }: { label: string; entfernen: () => void; symbol?: ReactNode }) {
  const [fragt, setFragt] = useState(false)
  useEffect(() => {
    if (!fragt) return
    const uhr = setTimeout(() => setFragt(false), 4000)
    return () => clearTimeout(uhr)
  }, [fragt])
  return (
    <button
      type="button"
      className={'weg' + (fragt ? ' fragt' : '')}
      aria-label={fragt ? t('{label}: wirklich entfernen', { label }) : t('{label} entfernen', { label })}
      title={fragt ? t('Noch einmal klicken zum Entfernen') : t('{label} entfernen', { label })}
      onClick={() => (fragt ? (setFragt(false), entfernen()) : setFragt(true))}
    >
      {fragt ? t('Entfernen?') : (symbol ?? '✕')}
    </button>
  )
}
