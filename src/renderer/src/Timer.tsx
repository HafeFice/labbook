// Timer unten in der Seitenleiste (Wunsch vom 30.10.2026, „weiß nur nicht genau wo“: dort ist er in jeder
// Ansicht zu sehen). Das Uhrsymbol steht in der Fußzeile, laufende Timer je in einer Zeile darüber. Mehrere zugleich,
// jeder trägt die Nummer des Eintrags, der beim Start offen war (ein eigenes Namensfeld war dem Nutzer unklar), dazu
// Stoppuhren, die aufwärts zählen. Die Zeiten stehen im
// Speicher dieses Rechners, sie laufen also auch über einen Neustart der App weiter. Am Ende eines Timers piept es
// (bis zu zwei Minuten alle vier Sekunden), das Taskleistensymbol blinkt und die Zeile wird rot, bis man sie anklickt.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api } from './api'
import { sprache, t } from '../../shared/sprache'
import { leseDauer, zeigeRest } from '../../shared/timer'

// Timer: ende ist der Zeitpunkt, an dem er abläuft, null, solange er angehalten ist (dann rest). Stoppuhr (auf):
// seit ist der gedachte Start, solange sie läuft (Zeit = jetzt − seit), angehalten null und die Zeit in bisher
type Uhr = { id: string; name: string; dauer: number; ende: number | null; rest: number; gesehen?: boolean; auf?: { seit: number | null; bisher: number } }

const SPEICHER = 'laborbuch.timer.v1'
const WAHL = 'laborbuch.timerWahl'
const VORGABEN = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 720, 960, 1440] // Minuten
const KLINGELN_MS = 120_000
const ZEILEN = 3 // so viele stehen über der Fußzeile, der Rest als „+n“

function lade(): Uhr[] {
  try {
    const x = JSON.parse(localStorage.getItem(SPEICHER) || '[]')
    return Array.isArray(x) ? x.filter((u) => u && typeof u.id === 'string' && typeof u.dauer === 'number') : []
  } catch {
    return []
  }
}
function gemerkt(): string {
  try {
    return localStorage.getItem(WAHL) || '10'
  } catch {
    return '10'
  }
}

// gemeinsamer Stand für Symbol und Zeilen
let uhrenStand: Uhr[] = lade()
let offenStand = false
const hoerer = new Set<() => void>()
const abo = (f: () => void) => {
  hoerer.add(f)
  return () => void hoerer.delete(f)
}
function aendere(f: (u: Uhr[]) => Uhr[]) {
  uhrenStand = f(uhrenStand)
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(uhrenStand))
  } catch {
    /* dann nur bis zum Neustart */
  }
  hoerer.forEach((h) => h())
}
const istAus = (u: Uhr, jetzt: number) => !u.auf && u.ende !== null && u.ende <= jetzt
function oeffne(o: boolean) {
  offenStand = o
  // klingelnde gelten als gesehen
  if (o && uhrenStand.some((u) => istAus(u, Date.now()) && !u.gesehen)) aendere((l) => l.map((x) => (istAus(x, Date.now()) ? { ...x, gesehen: true } : x)))
  hoerer.forEach((h) => h())
}
const laeuft = (u: Uhr) => (u.auf ? u.auf.seit !== null : u.ende !== null)

// Stand mit einer Uhrzeit, die sich im Takt erneuert, solange etwas läuft oder klingelt
function useStand() {
  const uhren = useSyncExternalStore(abo, () => uhrenStand)
  const offen = useSyncExternalStore(abo, () => offenStand)
  const [jetzt, setJetzt] = useState(() => Date.now())
  const takt = uhren.some((u) => laeuft(u) && !u.gesehen)
  useEffect(() => {
    if (!takt) return
    setJetzt(Date.now())
    const id = setInterval(() => setJetzt(Date.now()), 250)
    return () => clearInterval(id)
  }, [takt])
  const abgelaufen = (u: Uhr) => istAus(u, jetzt)
  // was die Zeile zeigt: Rest des Timers bzw. Zeit der Stoppuhr
  const zeit = (u: Uhr) => (u.auf ? (u.auf.seit === null ? u.auf.bisher : jetzt - u.auf.seit) : u.ende === null ? u.rest : Math.max(0, u.ende - jetzt))
  return { uhren, offen, abgelaufen, zeit, klingelt: uhren.filter((u) => abgelaufen(u) && !u.gesehen) }
}

// drei kurze Töne, ohne Datei
let ton: AudioContext | null = null
function tonBereit() {
  try {
    ton ??= new AudioContext()
    void ton.resume()
    return ton
  } catch {
    return null
  }
}
function piepen() {
  const k = tonBereit()
  if (!k) return
  const t0 = k.currentTime
  for (let i = 0; i < 3; i++) {
    const o = k.createOscillator()
    const g = k.createGain()
    o.frequency.value = 880
    const a = t0 + i * 0.3
    g.gain.setValueAtTime(0.0001, a)
    g.gain.exponentialRampToValueAtTime(0.3, a + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, a + 0.2)
    o.connect(g).connect(k.destination)
    o.start(a)
    o.stop(a + 0.22)
  }
}

const dauerText = (min: number) => (min >= 60 ? t('{n} h', { n: String(min / 60).replace('.', sprache() === 'en' ? '.' : ',') }) : t('{n} min', { n: min }))

function Symbol({ auf }: { auf?: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="13" r="8" />
      {auf ? <path d="M12 9v4M9.5 2.5h5M18.5 6.5l1.5-1.5" /> : <path d="M12 9v4l2.5 2.5M9.5 2.5h5" />}
    </svg>
  )
}

// laufende Timer und Stoppuhren je in einer Zeile über der Fußzeile; ein Klick öffnet das Menü
export function TimerZeilen() {
  const { uhren, zeit, abgelaufen } = useStand()
  if (!uhren.length) return null
  // abgelaufene zuerst, dann Timer nach Rest, Stoppuhren zuletzt
  const rang = (u: Uhr) => (abgelaufen(u) ? 0 : u.auf ? 2 : 1)
  const reihe = [...uhren].sort((a, b) => rang(a) - rang(b) || (a.auf ? 0 : zeit(a) - zeit(b)))
  return (
    <div className="timer-zeilen">
      {reihe.slice(0, ZEILEN).map((u, i) => (
        <button key={u.id} type="button" className={'timer-zeile' + (abgelaufen(u) ? (u.gesehen ? ' aus' : ' klingelt') : laeuft(u) ? '' : ' pause')} title={u.auf ? t('Stoppuhr') : t('Timer')} onClick={() => oeffne(true)}>
          <Symbol auf={!!u.auf} />
          <span className="timer-name">{u.name}</span>
          <span className="timer-rest">
            {abgelaufen(u) ? t('fertig') : zeigeRest(zeit(u))}
            {i === ZEILEN - 1 && reihe.length > ZEILEN ? ` +${reihe.length - ZEILEN}` : ''}
          </span>
        </button>
      ))}
    </div>
  )
}

// Uhrsymbol in der Fußzeile mit dem Menü zum Stellen; hier sitzen auch Ton und Taskleiste (einmal in der App)
export function TimerKnopf({ vorschlag }: { vorschlag: string | null }) {
  const { uhren, offen, abgelaufen, zeit, klingelt } = useStand()
  const [wahl, setWahl] = useState(gemerkt) // Minuten, 'auf' (Stoppuhr) oder 'eigen'
  const [eingabe, setEingabe] = useState('')
  const rahmen = useRef<HTMLDivElement>(null)

  // ein Timer, der schon länger abgelaufen ist (App war zu), piept nicht mehr
  const klingelSchluessel = klingelt.map((u) => u.id).join()
  useEffect(() => {
    if (!klingelSchluessel) return
    const spaetestes = Math.max(...uhrenStand.filter((u) => klingelSchluessel.split(',').includes(u.id)).map((u) => u.ende ?? 0))
    if (Date.now() - spaetestes > KLINGELN_MS) return
    api.aufmerksam?.()
    piepen()
    const id = setInterval(() => (Date.now() - spaetestes < KLINGELN_MS ? piepen() : clearInterval(id)), 4000)
    return () => clearInterval(id)
  }, [klingelSchluessel])

  useEffect(() => {
    if (!offen) return
    const weg = (e: MouseEvent) => !rahmen.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.timer-zeilen') && oeffne(false)
    document.addEventListener('mousedown', weg)
    return () => document.removeEventListener('mousedown', weg)
  }, [offen])

  const waehle = (w: string) => {
    setWahl(w)
    if (w !== 'eigen')
      try {
        localStorage.setItem(WAHL, w)
      } catch {
        /* nur bis zum Neustart */
      }
  }
  const ms = wahl === 'eigen' ? leseDauer(eingabe) : wahl === 'auf' ? 0 : Number(wahl) * 60_000
  const starte = () => {
    if (ms === null) return
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const n = vorschlag || (wahl === 'auf' ? t('Stoppuhr') : t('Timer'))
    const neu: Uhr = wahl === 'auf' ? { id, name: n, dauer: 0, ende: null, rest: 0, auf: { seit: Date.now(), bisher: 0 } } : { id, name: n, dauer: ms, ende: Date.now() + ms, rest: ms }
    aendere((u) => [...u, neu])
    setEingabe('')
    tonBereit() // mit dem Klick erlauben, sonst bleibt der Ton beim Ablauf womöglich stumm
  }
  const setzeUhr = (id: string, f: (u: Uhr) => Uhr) => aendere((l) => l.map((x) => (x.id === id ? f(x) : x)))

  return (
    <div className="ppt-export" ref={rahmen}>
      <button type="button" className="ppt-knopf" aria-expanded={offen} aria-label={t('Timer')} title={t('Timer und Stoppuhr')} onClick={() => oeffne(!offen)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5M9.5 2.5h5" />
        </svg>
      </button>
      {offen && (
        <div className="ppt-menue timer-menue" onKeyDown={(e) => e.key === 'Escape' && oeffne(false)}>
          {uhren.length > 0 && (
            <ul className="timer-liste">
              {uhren.map((u) => {
                const aus = abgelaufen(u)
                return (
                  <li key={u.id} className={aus ? 'aus' : laeuft(u) ? undefined : 'pause'}>
                    <Symbol auf={!!u.auf} />
                    <span className="timer-name" title={u.name}>
                      {u.name}
                    </span>
                    <span className="timer-rest">{aus ? t('fertig') : zeigeRest(zeit(u))}</span>
                    {aus ? (
                      <button type="button" title={t('Neu starten ({dauer})', { dauer: zeigeRest(u.dauer) })} aria-label={t('Neu starten')} onClick={() => setzeUhr(u.id, (x) => ({ ...x, ende: Date.now() + x.dauer, rest: x.dauer, gesehen: false }))}>
                        ↻
                      </button>
                    ) : laeuft(u) ? (
                      <button
                        type="button"
                        title={t('Anhalten')}
                        aria-label={t('Anhalten')}
                        onClick={() => setzeUhr(u.id, (x) => (x.auf ? { ...x, auf: { seit: null, bisher: Date.now() - (x.auf.seit ?? Date.now()) } } : { ...x, rest: Math.max(0, (x.ende ?? 0) - Date.now()), ende: null }))}
                      >
                        ❚❚
                      </button>
                    ) : (
                      <button type="button" title={t('Fortsetzen')} aria-label={t('Fortsetzen')} onClick={() => setzeUhr(u.id, (x) => (x.auf ? { ...x, auf: { seit: Date.now() - x.auf.bisher, bisher: x.auf.bisher } } : { ...x, ende: Date.now() + x.rest }))}>
                        ▶
                      </button>
                    )}
                    {u.auf && (
                      <button type="button" title={t('Auf null')} aria-label={t('Auf null')} onClick={() => setzeUhr(u.id, (x) => ({ ...x, auf: { seit: x.auf?.seit !== null ? Date.now() : null, bisher: 0 } }))}>
                        ↺
                      </button>
                    )}
                    <button type="button" title={t('Entfernen')} aria-label={t('Entfernen')} onClick={() => aendere((l) => l.filter((x) => x.id !== u.id))}>
                      ✕
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <form
            className="timer-neu"
            onSubmit={(e) => {
              e.preventDefault()
              starte()
            }}
          >
            <select value={wahl} onChange={(e) => waehle(e.target.value)} aria-label={t('Dauer')}>
              {VORGABEN.map((m) => (
                <option key={m} value={String(m)}>
                  {dauerText(m)}
                </option>
              ))}
              <option value="eigen">{t('Andere Dauer …')}</option>
              <option value="auf">{t('Stoppuhr (aufwärts)')}</option>
            </select>
            {wahl === 'eigen' && (
              <input
                value={eingabe}
                onChange={(e) => setEingabe(e.target.value)}
                placeholder={t('z. B. 25 oder 1:30')}
                aria-label={t('Dauer')}
                title={t('Zahl allein: Minuten; auch 1:30 oder 2 h 30')}
                className={'timer-eigen' + (eingabe && ms === null ? ' falsch' : '')}
                autoFocus
              />
            )}
            <button type="submit" disabled={ms === null}>
              {t('Start')}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
