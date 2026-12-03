// Bausteine des Bands von Laborbuch NMR (Umbau vom 17.11.2026): Gruppen mit großen Knöpfen, Knöpfe mit einem
// Aufklappfeld für ihre Einstellungen (statt einer eigenen Spalte „Verarbeitung“ links, wo dieselben Funktionen ein
// zweites Mal standen), kleine Knöpfe für die Schnellleiste, Zahlfeld und Regler.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../../../shared/sprache'
import { dezimal } from '../format'
import { SYM } from './symbole'

export function Gruppe({ titel, children, breit }: { titel: string; children: ReactNode; breit?: boolean }) {
  return (
    <div className={'nmr-gruppe' + (breit ? ' breit' : '')} role="group" aria-label={titel}>
      <div className="nmr-gruppe-knoepfe">{children}</div>
      <div className="nmr-gruppe-titel">{titel}</div>
    </div>
  )
}

// Aufklappfeld unter einem Knopf: liegt über allem (das Band schneidet sonst ab), schließt bei Klick daneben und Esc
export function Aufklapp({ anker, zu, children, breite = 250, oben, rechts }: { anker: HTMLElement | null; zu: () => void; children: ReactNode; breite?: number; oben?: boolean; rechts?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [ort, setOrt] = useState<{ left: number; top?: number; bottom?: number } | null>(null)
  useLayoutEffect(() => {
    if (!anker) return
    const r = anker.getBoundingClientRect()
    // oben und rechts: rechter Rand am rechten Rand des Ankers
    const left = Math.max(8, Math.min(window.innerWidth - breite - 8, oben || rechts ? r.right - breite : r.left))
    // oben: über dem Anker (Fußzeile), sonst darunter
    setOrt(oben ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 })
  }, [anker, breite, oben, rechts])
  useEffect(() => {
    // Ein Zahlfeld übernimmt seinen Wert, wenn es den Fokus verliert. Schließt das Feld, bevor der Fokus wechselt,
    // ginge die Eingabe verloren: deshalb vorher den Fokus abgeben (Durchsicht vom 17.11.2026). Esc verwirft sie.
    const uebernimm = () => {
      const aktiv = document.activeElement as HTMLElement | null
      if (aktiv && ref.current?.contains(aktiv)) aktiv.blur()
    }
    const daneben = (ev: PointerEvent) => {
      const ziel = ev.target as Node | null
      if (ziel && (ref.current?.contains(ziel) || anker?.contains(ziel))) return
      uebernimm()
      zu()
    }
    const weg = () => {
      uebernimm()
      zu()
    }
    const taste = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      ev.stopPropagation()
      zu()
    }
    document.addEventListener('pointerdown', daneben, true)
    document.addEventListener('keydown', taste, true)
    window.addEventListener('blur', weg)
    return () => {
      document.removeEventListener('pointerdown', daneben, true)
      document.removeEventListener('keydown', taste, true)
      window.removeEventListener('blur', weg)
    }
  }, [anker, zu])
  return (
    <div ref={ref} className="nmr-aufklapp" role="dialog" style={{ width: breite, left: ort?.left ?? -9999, top: ort?.top, bottom: ort?.bottom, visibility: ort ? 'visible' : 'hidden' }}>
      {children}
    </div>
  )
}

// Großer Knopf im Band: Symbol, darunter der Name. tipp: was er tut (eine oder mehrere Zeilen; die erste steht fett),
// kuerzel: Taste dazu. menue: Einstellungen; dann sitzt unter dem Namen ein Pfeil, der sie aufklappt.
export function Knopf(p: { titel: string; symbol: ReactNode; tun?: () => void; an?: boolean; aus?: boolean; tipp?: string; kuerzel?: string; menue?: (zu: () => void) => ReactNode; menueBreite?: number; haupt?: boolean }) {
  const [offen, setOffen] = useState(false)
  const huelle = useRef<HTMLDivElement>(null)
  const name = p.titel.replace(/­/g, '')
  const tipp = `${name}${p.tipp ? `\n${p.tipp}` : ''}${p.kuerzel ? ` · ${p.kuerzel}` : ''}`
  return (
    <div ref={huelle} className={'nmr-k-huelle' + (p.an ? ' an' : '') + (p.menue ? ' mit-menue' : '') + (offen ? ' offen' : '') + (p.haupt ? ' haupt' : '')}>
      {/* ohne eigene Aufgabe klappt der Knopf seine Einstellungen auf */}
      <button type="button" className="nmr-k" onClick={p.tun ?? (() => setOffen((x) => !x))} disabled={p.aus} title={tipp} aria-pressed={p.an === undefined ? undefined : p.an} aria-label={name} aria-expanded={p.tun ? undefined : offen}>
        {p.symbol}
        <span>{p.titel}</span>
      </button>
      {p.menue && (
        <button type="button" className="nmr-k-pfeil" onClick={() => setOffen((x) => !x)} disabled={p.aus} title={t('Einstellungen: {name}', { name })} aria-label={t('Einstellungen: {name}', { name })} aria-expanded={offen}>
          {SYM.pfeil}
        </button>
      )}
      {offen && p.menue && (
        <Aufklapp anker={huelle.current} zu={() => setOffen(false)} breite={p.menueBreite}>
          <div className="nmr-aufklapp-titel">{name}</div>
          {p.menue(() => setOffen(false))}
        </Aufklapp>
      )}
    </div>
  )
}

// Zeile in einem Menü der rechten Maustaste: vorn ein Symbol, dann der Text (Wunsch vom 17.11.2026 abends: „die
// Dropdown-Menüs mit Symbolen“, damit man die Zeilen schneller erkennt)
export function Punkt(p: { symbol?: ReactNode; name: string; tun: () => void; aus?: boolean }) {
  return (
    <button type="button" role="menuitem" disabled={p.aus} onClick={p.tun}>
      <span className="nmr-menue-sym">{p.symbol}</span>
      <span>{p.name}</span>
    </button>
  )
}

// kleiner Knopf nur mit Symbol (Schnellleiste oben rechts, Köpfe der Listen links)
export function Klein(p: { titel: string; symbol: ReactNode; tun: () => void; an?: boolean; aus?: boolean; kuerzel?: string; klasse?: string }) {
  return (
    <button type="button" className={'nmr-klein' + (p.an ? ' an' : '') + (p.klasse ? ` ${p.klasse}` : '')} onClick={p.tun} disabled={p.aus} title={p.kuerzel ? `${p.titel} · ${p.kuerzel}` : p.titel} aria-label={p.titel} aria-pressed={p.an === undefined ? undefined : p.an}>
      {p.symbol}
    </button>
  )
}

// Auswahl aus wenigen Möglichkeiten als Reihe von Knöpfen (in einem Aufklappfeld)
export function Wahl<T extends string | number>({ wert, wahl, setze }: { wert: T; wahl: { wert: T; name: string; tipp?: string }[]; setze: (v: T) => void }) {
  return (
    <div className="nmr-wahl" role="radiogroup">
      {wahl.map((x) => (
        <button key={String(x.wert)} type="button" role="radio" aria-checked={wert === x.wert} className={wert === x.wert ? 'an' : ''} onClick={() => setze(x.wert)} title={x.tipp}>
          {x.name}
        </button>
      ))}
    </div>
  )
}

export function Zahlfeld({ titel, wert, schritt, setze, stellen }: { titel: string; wert: number; schritt: number; setze: (v: number) => void; stellen?: number }) {
  const zeige = (v: number) => dezimal(stellen === undefined ? String(v) : v.toFixed(stellen))
  const [text, setText] = useState(zeige(wert))
  useEffect(() => setText(zeige(wert)), [wert])
  const uebernehmen = () => {
    const v = Number(text.replace(',', '.'))
    if (Number.isFinite(v) && v !== wert) setze(v)
    else setText(zeige(wert))
  }
  return (
    <label className="nmr-zeile">
      <span>{titel}</span>
      <input
        value={text}
        inputMode="decimal"
        onChange={(ev) => setText(ev.target.value)}
        onBlur={uebernehmen}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') uebernehmen()
          if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
            ev.preventDefault()
            setze(Math.round((wert + (ev.key === 'ArrowUp' ? schritt : -schritt)) * 10000) / 10000)
          }
        }}
      />
    </label>
  )
}

// Regler mit Zahl daneben; während des Ziehens live, gemerkt (Rückgängig) erst beim Loslassen
export function Regler(props: { titel: string; wert: number; min: number; max: number; schritt: number; einheit: string; setze: (v: number, merken: boolean) => void; ohneZahl?: boolean }) {
  const { titel, wert, min, max, schritt, einheit, setze } = props
  return (
    <label className="nmr-zeile regler">
      <span>
        {titel}{' '}
        {!props.ohneZahl && (
          <b>
            {dezimal(wert.toFixed(schritt < 1 ? (schritt < 0.1 ? 2 : 1) : 0))}
            {einheit}
          </b>
        )}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={schritt}
        value={Math.min(max, Math.max(min, wert))}
        onChange={(ev) => setze(Number(ev.target.value), false)}
        onPointerUp={(ev) => setze(Number((ev.target as HTMLInputElement).value), true)}
        onKeyUp={(ev) => setze(Number((ev.target as HTMLInputElement).value), true)}
      />
    </label>
  )
}
