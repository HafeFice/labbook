// Chat mit Claude wie in der Claude-App bzw. der Seitenleiste im Browser. Jeder Eintrag hat sein eigenes Gespräch
// (Wunsch vom 28.10.2026): beim Wechsel des Eintrags steht dessen Gespräch da, bei einem neuen ein leeres.
// Daneben gibt es ein allgemeines Gespräch (Knopf unten links). Was Claude tut, steht als kurze Zeile im Verlauf;
// Rückfragen zur Erlaubnis kommen als Karte mit Knöpfen. Arbeitet Claude in einem anderen Gespräch weiter, läuft
// das im Hintergrund weiter (Punkt in der Seitenleiste).
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { ChatAnsicht, ChatBild, ChatBlock, ChatErlaubnis, ChatGespraech, ChatNachricht, Eintrag, Kontingent, KontingentFenster } from '../../shared/typen'
import { api } from './api'
import { useLaufendeGespraeche, zeigeGespraech } from './chatLaufend'
import { inText, nimmAuf, vorladen } from './sprache'
import { ALLGEMEIN, EINRICHTUNG, nbSchluessel, reiterSchluessel } from '../../shared/chatSchluessel'
import { NB_FRAGE, type NbFrage } from './nbFrage'
import { antwortenAus } from '../../shared/antwortKnoepfe'
import { EINRICHTUNG_CHAT, EINRICHTUNG_KONTEXT } from './einrichtungChat'
import { punktFarbe } from './farben'
import { chatHtml, dateiAdresse } from './markdown'
import { siehtAusWieDatei } from '../../shared/chatDatei'
import { datumDe } from './format'
import { alsMarkdown, beiLeertaste, beiNeuerZeile, beiRuecktaste, beiTab, duTeile, type ListenAenderung } from './chatListe'
import { sprache, t } from '../../shared/sprache'
import { einstellungZeilen } from '../../shared/einstellungAnzeige'
import { istAelter, modellVersion } from '../../shared/modellVersion'
import { MODELLE_VORN, MODELLE_WEITERE, modellName, STANDARD_MODELL } from '../../shared/modelle'


// Wie lange Claude nachdenkt (Effort in Claude Code), von links nach rechts, mit den üblichen Namen
const DENKEN = [
  { wert: 'low', text: 'Niedrig' },
  { wert: 'medium', text: 'Mittel' },
  { wert: 'high', text: 'Hoch' },
  { wert: 'xhigh', text: 'Extra hoch' },
  { wert: 'max', text: 'Maximal' }
]

// Berechtigungen (--permission-mode), im selben Menü wie das Modell; vorbelegt Auto (Wunsch)
const BERECHTIGUNGEN = [
  { wert: 'auto', text: 'Auto', info: 'Claude arbeitet selbst und fragt nur bei riskanten Schritten' },
  { wert: 'manual', text: 'Manuell', info: 'Claude fragt vor jedem Schritt' },
  { wert: 'acceptEdits', text: 'Änderungen erlauben', info: 'Dateien ohne Rückfrage ändern, sonst fragen' },
  { wert: 'plan', text: 'Nur planen', info: 'Claude liest und plant, ändert nichts' }
]

// Name mit Nummer (shared/modelle.ts); hier weiter erreichbar für die anderen Teile des Chats
export { modellName }

// Textgröße der Nachrichten im Chat, unabhängig vom Zoom der ganzen Oberfläche (Wunsch vom 07.12.2026); als Faktor
// in Zehnteln, gemerkt im Speicher der App
const CHAT_SCHRIFT = 'laborbuch.chatSchrift.v1'
const SCHRIFT_MIN = 0.8
const SCHRIFT_MAX = 1.6
const schriftGrenze = (k: number) => Math.round(Math.min(SCHRIFT_MAX, Math.max(SCHRIFT_MIN, k)) * 10) / 10
function ladeSchrift(): number {
  const k = Number(localStorage.getItem(CHAT_SCHRIFT))
  return Number.isFinite(k) && k > 0 ? schriftGrenze(k) : 1
}

// Modellwahl wie in der Claude-App: Knopf mit dem Namen, darüber eine Liste mit Häkchen; darunter die Textgröße im Chat
function ModellWahl(props: { wert: string; kennungen: Record<string, string>; liste?: { vorn: string[]; weitere: string[] }; antwort?: string; setze: (w: string) => void; berechtigung: string; setzeBerechtigung: (b: string) => void; schrift: number; setzeSchrift: (k: number) => void }) {
  const { wert, kennungen, antwort, setze, berechtigung, setzeBerechtigung, schrift, setzeSchrift } = props
  // Liste aus dem Hauptprozess (lernt neue Versionen, shared/modelle.ts); ohne sie die mitgelieferte
  const VORN = props.liste?.vorn ?? MODELLE_VORN
  const WEITERE = props.liste?.weitere ?? MODELLE_WEITERE
  const vornRef = useRef(VORN)
  vornRef.current = VORN
  // hat Claude Code dieses Gespräch auf eine ältere Version gesetzt (Rückmeldung vom 09.11.2026: „von opus 5.5 auf opus
  // 5 runtergestuft“), steht das klein neben der Wahl; die Wahl selbst bleibt die neueste Version
  const gewaehlt = modellVersion(wert) ? wert : kennungen[wert]
  const herunter = istAelter(antwort, gewaehlt)
  const recht = BERECHTIGUNGEN.find((b) => b.wert === berechtigung) ?? BERECHTIGUNGEN[0]
  const [offen, setOffen] = useState(false)
  // „Weitere Modelle“ wie in der Claude-App: daneben aufklappend, beim Darüberfahren oder Klicken
  const [mehr, setMehr] = useState(false)
  // Untermenü flackerte (Rückmeldung vom 07.12.2026, Video): es ging im Spalt zum Untermenü zu, und ein Klick schloss es
  // wieder, obwohl das Darüberfahren es schon geöffnet hatte. Jetzt schließt es erst kurz nach dem Verlassen (die Brücke
  // im Spalt steht in styles.css), und ein Mausklick öffnet nur; mit der Tastatur schaltet Enter weiter um
  const mehrUhr = useRef<number | undefined>(undefined)
  const mehrAuf = () => {
    window.clearTimeout(mehrUhr.current)
    setMehr(true)
  }
  const mehrZu = () => {
    window.clearTimeout(mehrUhr.current)
    mehrUhr.current = window.setTimeout(() => setMehr(false), 250)
  }
  useEffect(() => () => window.clearTimeout(mehrUhr.current), [])
  const huelle = useRef<HTMLSpanElement>(null)
  const aktuellerWert = useRef(wert)
  aktuellerWert.current = wert
  const setzeRef = useRef(setze)
  setzeRef.current = setze
  useEffect(() => {
    if (!offen) return
    const klick = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false)
    }
    const taste = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false)
      // Ziffer wählt das Modell der Hauptliste, wie in der Claude-App
      const i = Number(e.key) - 1
      if (/^[1-9]$/.test(e.key) && vornRef.current[i] && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        setOffen(false)
        if (vornRef.current[i] !== aktuellerWert.current) setzeRef.current(vornRef.current[i])
      }
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [offen])
  const eintrag = (m: string) => (
    <button
      key={m}
      type="button"
      role="menuitemradio"
      aria-checked={m === wert}
      onClick={() => {
        setOffen(false)
        setMehr(false)
        if (m !== wert) setze(m)
      }}
    >
      <span>{modellName(m, kennungen[m])}</span>
      {m === wert ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      ) : (
        VORN.includes(m) && <span className="modell-taste">{VORN.indexOf(m) + 1}</span>
      )}
    </button>
  )
  return (
    <span className="modell-wahl" ref={huelle}>
      <button type="button" className="modell-knopf" aria-haspopup="menu" aria-expanded={offen} title={t('Modell und Berechtigungen ({recht}: {info})', { recht: t(recht.text), info: t(recht.info) })} onClick={() => setOffen((o) => !o)}>
        {modellName(wert, kennungen[wert])}
        {herunter && (
          <span className="modell-recht" title={t('Claude Code hat in diesem Gespräch auf {alt} heruntergestuft. Gewählt bleibt {neu}; ein neues Gespräch fragt wieder nach {neu}.', { alt: modellName(antwort ?? ''), neu: modellName(wert, kennungen[wert]) })}>
            · {t('antwortet mit {name}', { name: modellName(antwort ?? '') })}
          </span>
        )}
        {recht.wert !== 'auto' && <span className="modell-recht">· {t(recht.text)}</span>}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {offen && (
        <span className="modell-menue" role="menu" aria-label={t('Modell und Berechtigungen')}>
          {VORN.map(eintrag)}
          <span className="modell-trenner" role="separator" />
          <span className="modell-mehr-huelle" onMouseEnter={mehrAuf} onMouseLeave={mehrZu}>
            <button type="button" className={'modell-mehr' + (WEITERE.includes(wert) ? ' gewaehlt' : '')} aria-haspopup="menu" aria-expanded={mehr} onClick={(e) => (e.detail === 0 ? setMehr((x) => !x) : mehrAuf())}>
              <span>{t('Weitere Modelle')}</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
            {mehr && (
              <span className="modell-menue modell-untermenue" role="menu" aria-label={t('Weitere Modelle')}>
                {WEITERE.map(eintrag)}
              </span>
            )}
          </span>
          <span className="modell-trenner" role="separator" />
          <span className="modell-ueberschrift">{t('Berechtigungen')}</span>
          {BERECHTIGUNGEN.map((b) => (
            <button
              key={b.wert}
              type="button"
              role="menuitemradio"
              aria-checked={b.wert === recht.wert}
              title={t(b.info)}
              onClick={() => {
                setOffen(false)
                if (b.wert !== recht.wert) setzeBerechtigung(b.wert)
              }}
            >
              <span className="modell-zeile">
                {t(b.text)}
                <small>{t(b.info)}</small>
              </span>
              {b.wert === recht.wert && (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          ))}
          <span className="modell-trenner" role="separator" />
          <span className="modell-schrift">
            <span>{t('Textgröße im Chat')}</span>
            <span className="modell-schrift-knoepfe">
              <button type="button" disabled={schrift <= SCHRIFT_MIN} onClick={() => setzeSchrift(schriftGrenze(schrift - 0.1))} title={t('Text kleiner')} aria-label={t('Text kleiner')}>
                A−
              </button>
              <button type="button" className="modell-schrift-wert" onClick={() => setzeSchrift(1)} title={t('Zurück auf 100 %')}>
                {Math.round(schrift * 100)} %
              </button>
              <button type="button" disabled={schrift >= SCHRIFT_MAX} onClick={() => setzeSchrift(schriftGrenze(schrift + 0.1))} title={t('Text größer')} aria-label={t('Text größer')}>
                A+
              </button>
            </span>
          </span>
        </span>
      )}
    </span>
  )
}

// Uhrzeit, ab der ein Fenster des Kontingents neu beginnt; auf die Minute gerundet (Claude Code meldet mal
// 17:29:59.6, mal 17:30:00.1 für 17:30). heute: nur die Uhrzeit
function kontingentUhr(iso: string): { uhr: string; tag: string; heute: boolean } {
  const d = new Date(Math.round(Date.parse(iso) / 60_000) * 60_000)
  const ort = sprache() === 'en' ? 'en-GB' : 'de-DE'
  return {
    uhr: d.toLocaleTimeString(ort, { hour: '2-digit', minute: '2-digit' }),
    // allein steht der Wochentag im Deutschen ohne Punkt („Mi“), die Claude-App schreibt „Mi.“
    tag: d.toLocaleDateString(ort, { weekday: 'short' }).replace(/^(\p{L}{2})$/u, ort === 'de-DE' ? '$1.' : '$1'),
    heute: d.toDateString() === new Date().toDateString()
  }
}

// „Wird um 18:30 zurückgesetzt“ bzw. „Zurücksetzung am Mi., 02:00“ wie in der Claude-App
function kontingentZurueck(f: KontingentFenster, jetzt: number): string {
  if (!f.zurueck) return ''
  const z = kontingentUhr(f.zurueck)
  if (Date.parse(f.zurueck) <= jetzt) return t('Zurückgesetzt um {uhr}', { uhr: z.uhr })
  return z.heute ? t('Wird um {uhr} zurückgesetzt', { uhr: z.uhr }) : t('Zurücksetzung am {tag}, {uhr}', { tag: z.tag, uhr: z.uhr })
}

// Farbe wie in der Claude-App: blau, ab der Warnung von Claude Code (sonst ab 75 %) gelb-orange, ab 90 % orange-rot
// (Rückmeldung vom 17.11.2026), ausgeschöpft oder von Claude Code als kritisch gemeldet rot
const kontingentStufe = (p: number, stufe?: KontingentFenster['stufe']) =>
  stufe === 'kritisch' || p >= 100 ? ' voll' : p >= 90 ? ' rot' : stufe === 'warnung' || (stufe !== 'normal' && p >= 75) ? ' warn' : ''

// Kontingent von Claude unten rechts im Chat (Wunsch vom 04.11.2026, im Stil der Claude-App): ein Ring zeigt, wie
// viel verbraucht ist (das knappere der beiden Fenster); beim Darüberfahren steht darüber die Karte mit dem
// 5-Stunden-Limit und der Woche, ein Klick fragt neu. Der Stand kommt von Claude Code (main/kontingent.ts) und gilt
// für die ganze Anmeldung, also auch für die Claude-App und das Terminal.
function KontingentAnzeige({ sichtbar }: { sichtbar: boolean }) {
  const chat = api.chat
  const [k, setK] = useState<Kontingent | null>(null)
  const [jetzt, setJetzt] = useState(() => Date.now())
  // Karte beim Darüberfahren; geht erst kurz nach dem Verlassen zu, damit man schräg hinüberfahren kann
  const [offen, setOffen] = useState(false)
  const zu = useRef<ReturnType<typeof setTimeout> | null>(null)
  const halte = (an: boolean) => {
    if (zu.current) clearTimeout(zu.current)
    zu.current = null
    if (an) setOffen(true)
    else zu.current = setTimeout(() => setOffen(false), 300)
  }
  useEffect(() => () => void (zu.current && clearTimeout(zu.current)), [])
  useEffect(() => {
    if (!chat) return
    return chat.beiEreignis((e) => {
      if (e.art !== 'kontingent') return
      setK(e.kontingent)
      setJetzt(Date.now())
    })
  }, [chat])
  const hole = (immer = false) => {
    setJetzt(Date.now())
    void chat
      ?.kontingent(immer)
      .then((x) => x && setK(x))
      .catch(() => undefined)
  }
  // beim Zeigen und beim Zurückkommen ins Fenster (bei Claude Code fragt die App höchstens alle 2 Minuten nach)
  useEffect(() => {
    if (!chat || !sichtbar) return
    const f = () => hole()
    f()
    window.addEventListener('focus', f)
    return () => window.removeEventListener('focus', f)
  }, [chat, sichtbar])
  // beginnt ein Fenster neu, gleich den neuen Stand holen
  useEffect(() => {
    if (!chat || !sichtbar || !k) return
    const zeiten = [k.fuenfStunden?.zurueck, k.woche?.zurueck, ...(k.modelle ?? []).map((m) => m.zurueck)].map((z) => (z ? Date.parse(z) : NaN)).filter((z) => z > Date.now())
    if (!zeiten.length) return
    const uhr = setTimeout(() => hole(true), Math.min(...zeiten) - Date.now() + 20_000)
    return () => clearTimeout(uhr)
  }, [chat, sichtbar, k])
  if (!chat || !k || (!k.fuenfStunden && !k.woche)) return null
  const zeilen: { name: string; f: KontingentFenster; p: number | null }[] = []
  for (const [name, f] of [
    [t('5-Stunden-Limit'), k.fuenfStunden],
    [t('Wöchentlich · alle Modelle'), k.woche],
    ...(k.modelle ?? []).map((m) => [t('Wöchentlich · {modell}', { modell: m.name }), m] as const)
  ] as const)
    if (f) zeilen.push({ name, f, p: f.zurueck && Date.parse(f.zurueck) <= jetzt ? null : f.prozent })
  // der Ring zeigt das knappere Fenster, in dessen Farbe
  const knapp = zeilen.reduce<(typeof zeilen)[number] | null>((a, z) => (z.p !== null && (!a || z.p > (a.p ?? 0)) ? z : a), null)
  const ring = knapp?.p ?? 0
  const abo = k.abo ? k.abo.charAt(0).toUpperCase() + k.abo.slice(1) : ''
  const umfang = 2 * Math.PI * 7
  const zusammenfassung = zeilen.map((z) => `${z.name}: ${z.p === null ? '–' : `${Math.round(z.p)} %`}`).join(', ')
  return (
    <span
      className={'kontingent-wahl' + (offen ? ' offen' : '')}
      onMouseEnter={() => {
        if (!offen) hole()
        halte(true)
      }}
      onMouseLeave={() => halte(false)}
    >
      <button type="button" className={'kontingent-ring' + kontingentStufe(ring, knapp?.f.stufe)} aria-label={`${t('Deine Nutzungslimits')}: ${zusammenfassung}. ${t('Klicken zum Aktualisieren.')}`} onClick={() => hole(true)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="7" className="kontingent-spur" />
          <circle cx="9" cy="9" r="7" className="kontingent-bogen" strokeDasharray={`${(Math.min(100, ring) / 100) * umfang} ${umfang}`} transform="rotate(-90 9 9)" />
        </svg>
      </button>
      <span className="kontingent-karte" role="tooltip">
        <span className="kontingent-kopf">
          <span>{t('Deine Nutzungslimits')}{abo && ` · ${abo}`}</span>
          <span className="kontingent-stand">{t('Stand {uhr}', { uhr: kontingentUhr(k.stand).uhr })}</span>
        </span>
        {zeilen.map((z) => (
          <span key={z.name} className={'kontingent-zeile' + (z.p === null ? '' : kontingentStufe(z.p, z.f.stufe))}>
            <span className="kontingent-text">
              <span className="kontingent-name">{z.name}</span>
              <span className="kontingent-rechts">
                <span className="kontingent-zurueck">{kontingentZurueck(z.f, jetzt)}</span>
                <span className="kontingent-zahl">{z.p === null ? '–' : `${Math.round(z.p)} %`}</span>
              </span>
            </span>
            <span className="kontingent-balken">
              <span style={{ width: `${z.p === null ? 0 : Math.min(100, Math.max(0, z.p))}%` }} />
            </span>
          </span>
        ))}
      </span>
    </span>
  )
}

type Roh = Record<string, unknown>

function dateiname(p: unknown): string {
  return String(p ?? '').split(/[\\/]/).pop() ?? ''
}

function kurz(t: unknown, n = 60): string {
  const s = String(t ?? '').replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n) + ' …' : s
}

// Was ein Werkzeugaufruf tut, in einer Zeile
export function werkzeugText(name: string, eingabe: unknown): string {
  const e = (eingabe && typeof eingabe === 'object' ? eingabe : {}) as Roh
  const lb = name.replace(/^mcp__laborbuch__/, '')
  const o = e.ordner ? String(e.ordner) : ''
  switch (lb) {
    case 'eintraege_liste':
      return t('Liest die Liste der Einträge')
    case 'eintrag_lesen':
      return t('Liest {datei}', { datei: o })
    case 'zeile_hinzufuegen':
      return t('Trägt {name} in {ordner} ein', { name: kurz(e.name, 30), ordner: o })
    case 'wert_setzen':
      return e.zeile
        ? t('Setzt {feld} bei {zeile} in {ordner}', { feld: String(e.feld), zeile: kurz(e.zeile, 20), ordner: o })
        : t('Setzt {feld} in {ordner}', { feld: String(e.feld), ordner: o })
    case 'zeile_entfernen':
      return t('Entfernt {zeile} aus {ordner}', { zeile: kurz(e.zeile, 30), ordner: o })
    case 'beschreibung_ergaenzen':
      return t('Ergänzt die Beschreibung von {ordner}', { ordner: o })
    case 'datei_ablegen':
      return t('Legt {name} in {ordner} ab', { name: kurz(e.name || dateiname(e.quelle), 40), ordner: o })
    case 'karte_schreiben':
      return t('Schreibt Karte „{titel}“ in {ordner}', { titel: kurz(e.titel, 40), ordner: o })
    case 'rohdaten_suchen':
      return t('Sucht Rohdaten zu {nr}', { nr: String(e.nr) })
    case 'daten_verknuepfen':
      return t('Verknüpft {pfad}', { pfad: kurz(e.pfad, 40) })
    case 'einrichtung_setzen':
      return t('Ändert die Einstellungen der App')
  }
  switch (name) {
    case 'Read':
      return t('Liest {datei}', { datei: dateiname(e.file_path) })
    case 'Write':
      return t('Schreibt {datei}', { datei: dateiname(e.file_path) })
    case 'Edit':
    case 'MultiEdit':
      return t('Ändert {datei}', { datei: dateiname(e.file_path) })
    case 'Bash':
    case 'PowerShell':
      return t('Führt aus: {befehl}', { befehl: kurz(e.command, 50) })
    case 'Glob':
    case 'Grep':
      return t('Sucht {muster}', { muster: kurz(e.pattern, 40) })
    case 'WebSearch':
      return t('Sucht im Netz: {suche}', { suche: kurz(e.query, 40) })
    case 'WebFetch':
      return t('Öffnet {url}', { url: kurz(e.url, 50) })
    case 'Task':
    case 'Agent':
      return t('Startet Hilfsagent: {aufgabe}', { aufgabe: kurz(e.description, 40) })
    case 'TodoWrite':
      return t('Plant die nächsten Schritte')
    case 'ToolSearch':
      return t('Sucht passende Werkzeuge')
    case 'Skill':
      return t('Nutzt die Anleitung {anleitung}', { anleitung: kurz(e.skill, 40) })
  }
  return name.replace(/^mcp__/, '').replace(/__/g, ' · ')
}

function Werkzeug({ b, laeuft }: { b: Extract<ChatBlock, { art: 'werkzeug' }>; laeuft: boolean }) {
  const zustand = b.fehler ? 'fehler' : b.ergebnis !== undefined ? 'fertig' : laeuft ? 'laeuft' : 'offen'
  return (
    <details className={`chat-werkzeug ${zustand}`}>
      <summary>
        <span className="chat-werkzeug-punkt" aria-hidden="true" />
        {werkzeugText(b.name, b.eingabe)}
      </summary>
      <pre>{JSON.stringify(b.eingabe, null, 1)}</pre>
      {b.ergebnis !== undefined && <pre className="chat-werkzeug-ergebnis">{b.ergebnis}</pre>}
    </details>
  )
}

// Bild, das Claude angesehen hat, unter seinem Schritt; ein Klick zeigt es groß. Strg+C kopiert es, ein Rechtsklick
// bietet Kopieren und Speichern unter (Wunsch vom 02.11.2026). Der Rahmen sitzt genau um das Bild: höchstens
// 240 px hoch und so breit wie der Chat (bis dahin war er breiter als das Bild oder ragte rechts hinaus).
function WerkzeugBild({ bild, hoehe = 240 }: { bild: string; hoehe?: number }) {
  const [gross, setGross] = useState(false)
  const [breite, setBreite] = useState<number | null>(null)
  const [fehlt, setFehlt] = useState(false)
  const [meldung, setMeldung] = useState('')
  const src = bild.startsWith('data:') ? bild : dateiAdresse(bild)
  const name = bild.startsWith('data:') ? '' : bild.split('/').pop()
  useEffect(() => {
    if (!meldung) return
    const id = setTimeout(() => setMeldung(''), 1800)
    return () => clearTimeout(id)
  }, [meldung])
  const zeige = (r: { kopiert: true } | { gespeichert: string } | { fehler: string } | null) => {
    if (r) setMeldung('fehler' in r ? r.fehler : 'kopiert' in r ? t('Kopiert') : t('Gespeichert'))
  }
  const tasten = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault()
      e.stopPropagation()
      void api.chatBildKopieren(src).then((f) => zeige(f ?? { kopiert: true }))
    }
  }
  const menue = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    void api.chatBildMenue(src).then(zeige)
  }
  const masse = (e: { currentTarget: HTMLImageElement }) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget
    if (w && h) setBreite(Math.min(w, (hoehe * w) / h))
  }
  // inzwischen verschoben oder entfernt (z. B. eine alte Fassung im Papierkorb): nur der Name statt eines leeren Rahmens
  if (fehlt) return <span className="chat-bild-fehlt">{t('{name} liegt hier nicht mehr', { name: name || t('Bild') })}</span>
  return (
    <>
      <button
        type="button"
        className="chat-werkzeug-bild"
        onClick={() => setGross(true)}
        onKeyDown={tasten}
        onContextMenu={menue}
        title={(name ? t('{name}, groß zeigen', { name }) : t('Groß zeigen')) + '\n' + t('Rechtsklick: kopieren oder speichern · Strg+C')}
      >
        <img src={src} alt={name || t('Bild')} onLoad={masse} onError={() => setFehlt(true)} style={breite ? { width: breite } : undefined} />
        {meldung && <span className="chat-bild-meldung">{meldung}</span>}
      </button>
      {gross && (
        <div
          className="chat-bild-gross"
          role="dialog"
          onClick={() => setGross(false)}
          onKeyDown={(e) => (e.key === 'Escape' ? setGross(false) : tasten(e))}
          onContextMenu={menue}
          tabIndex={-1}
          ref={(el) => el?.focus()}
        >
          <img src={src} alt={name || t('Bild')} />
          {meldung && <span className="chat-bild-meldung">{meldung}</span>}
        </div>
      )}
    </>
  )
}

function Erlaubnis({ e }: { e: ChatErlaubnis }) {
  const ein = (e.eingabe && typeof e.eingabe === 'object' ? e.eingabe : {}) as Roh
  // Einstellungen der App: lesbar, was sich ändert; jedes Mal fragen, deshalb ohne „Immer erlauben“ (seit 18.12.2026)
  const einstellen = e.werkzeug === 'mcp__laborbuch__einrichtung_setzen'
  const detail = einstellen ? einstellungZeilen(e.eingabe).join('\n') || JSON.stringify(e.eingabe, null, 1) : (ein.command ?? ein.file_path ?? ein.url ?? ein.query ?? '')
  return (
    <div className="chat-erlaubnis" role="alert">
      <p>
        <strong>{t('Claude möchte:')}</strong> {werkzeugText(e.werkzeug, e.eingabe)}
      </p>
      {detail ? <pre>{String(detail)}</pre> : e.anzeige && e.anzeige !== e.werkzeug && <p className="klein">{e.anzeige}</p>}
      <div className="chat-erlaubnis-knoepfe">
        <button type="button" className="knopf" onClick={() => api.chat?.erlaube(e.anfrage, true, false)}>
          {t('Erlauben')}
        </button>
        {e.immerMoeglich && !einstellen && (
          <button type="button" className="knopf zweit" onClick={() => api.chat?.erlaube(e.anfrage, true, true)} title={t('Für dieses Gespräch nicht mehr fragen')}>
            {t('Immer erlauben')}
          </button>
        )}
        <button type="button" className="knopf zweit" onClick={() => api.chat?.erlaube(e.anfrage, false, false)}>
          {t('Ablehnen')}
        </button>
      </div>
    </div>
  )
}

// eigene Nachricht: Zeilen mit „- “ (so geht es an Claude) als Punkte mit hängendem Einzug, sonst wörtlich
function DuText({ text }: { text: string }) {
  const teile = duTeile(text)
  if (!teile) return <>{text}</>
  return (
    <>
      {teile.map((x, i) =>
        x.art === 'text' ? (
          <span key={i} className="chat-du-absatz">
            {x.text}
          </span>
        ) : (
          <span key={i} className="chat-du-punkt" data-ebene={x.ebene} style={{ marginLeft: `${x.ebene * 1.1}em` }}>
            {x.text}
          </span>
        )
      )}
    </>
  )
}

function Nachricht({ n, laeuft }: { n: ChatNachricht; laeuft: boolean }) {
  if (n.rolle === 'du') {
    const text = n.bloecke.map((b) => (b.art === 'text' ? b.text : '')).join('\n')
    return (
      <div className={'chat-du' + (n.wartet ? ' wartet' : '')} title={n.wartet ? t('Claude liest das nach dem nächsten Arbeitsschritt') : n.quelle === 'handy' ? t('Vom Handy gefragt') : undefined}>
        {n.quelle === 'handy' && (
          <svg className="chat-handy" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label={t('vom Handy')}>
            <rect x="6" y="2" width="12" height="20" rx="2" />
            <path d="M11 18h2" />
          </svg>
        )}
        <DuText text={text} />
        {/* mitgeschickte Bilder (seit 03.11.2026 aufgehoben); ältere und vom Handy nur als Zahl */}
        {n.bildDateien?.length ? (
          <span className="chat-du-bilder">
            {n.bildDateien.map((b) => (
              <WerkzeugBild key={b} bild={b} hoehe={160} />
            ))}
          </span>
        ) : (
          !!n.bilder && <span className="chat-bilder">{n.bilder === 1 ? t('1 Bild') : t('{n} Bilder', { n: n.bilder })}</span>
        )}
        {n.wartet && <span className="chat-wartet">{t('wartet')}</span>}
      </div>
    )
  }
  return <Verlauf nachrichten={[n]} laeuft={laeuft} />
}

type WerkzeugBlock = Extract<ChatBlock, { art: 'werkzeug' }>
type Stueck = { art: 'du'; n: ChatNachricht } | { art: 'text'; key: string; text: string } | { art: 'schritte'; key: string; bloecke: WerkzeugBlock[] }

// Nachrichten in Stücke: Fragen, Texte von Claude und Arbeitsschritte; Schritte direkt hintereinander (auch über
// mehrere Nachrichten von Claude) stehen zusammen in einer Zeile wie in der Claude-App
function stueckeVon(nachrichten: ChatNachricht[]): Stueck[] {
  const aus: Stueck[] = []
  for (const n of nachrichten) {
    if (n.rolle === 'du') {
      aus.push({ art: 'du', n })
      continue
    }
    n.bloecke.forEach((b, i) => {
      if (b.art === 'text') return void aus.push({ art: 'text', key: `${n.id}:${i}`, text: b.text })
      const vorher = aus[aus.length - 1]
      if (vorher?.art === 'schritte') vorher.bloecke.push(b)
      else aus.push({ art: 'schritte', key: b.id, bloecke: [b] })
    })
  }
  return aus
}

// Neuer Text von Claude rollt gleichmäßig von oben nach unten auf (Wunsch vom 05.11.2026; vorher stand eine
// Antwort, die in einem Stück kam, sofort ganz da). Gilt für den Text, der gerade hereinkommt, und für Antworten, die
// in diesem Fenster neu ankommen; geladene Gespräche stehen gleich ganz da. Tempo: ROLL_TEMPO Pixel je Sekunde, bei
// langen Antworten schneller, damit es nie länger als ROLL_HOECHSTENS Sekunden hinterherläuft.
const ROLL_TEMPO = 220 // Rückmeldung vom 11.11.2026: „etwa doppelt so schnell“ (vorher 110)
const ROLL_HOECHSTENS = 3
type Rollen = { frisch: Map<string, number>; folgen: () => void; stand: { current: number } }
const RollKontext = createContext<Rollen | null>(null)

function Aufrollen({ start = 0, stand, fertig, children }: { start?: number; stand?: (px: number) => void; fertig?: () => void; children: ReactNode }) {
  const aussen = useRef<HTMLDivElement>(null)
  const innen = useRef<HTMLDivElement>(null)
  const rk = useContext(RollKontext)
  useLayoutEffect(() => {
    const a = aussen.current
    const i = innen.current
    if (!a || !i) return
    let h = start
    let ziel = -1
    let tempo = ROLL_TEMPO
    let rahmen = 0
    let zuletzt = 0
    const zeige = () => {
      a.style.height = `${h}px`
      a.classList.add('rollt')
    }
    const schritt = (jetzt: number) => {
      const voll = i.offsetHeight
      if (voll !== ziel) {
        ziel = voll
        tempo = Math.max(ROLL_TEMPO, (ziel - h) / ROLL_HOECHSTENS)
      }
      h = Math.min(ziel, h + (tempo * Math.min(50, jetzt - zuletzt)) / 1000)
      zuletzt = jetzt
      stand?.(h)
      if (h >= ziel) {
        a.style.height = ''
        a.classList.remove('rollt')
        rahmen = 0
        rk?.folgen()
        fertig?.()
        return
      }
      zeige()
      rk?.folgen()
      rahmen = requestAnimationFrame(schritt)
    }
    const los = () => {
      if (rahmen) return
      zuletzt = performance.now()
      rahmen = requestAnimationFrame(schritt)
    }
    // gleich auf den Anfangsstand, damit nichts aufblitzt; wächst der Text weiter (er kommt in Teilen), rollt es weiter
    const pruefe = () => {
      const voll = i.offsetHeight
      if (voll > h + 0.5) {
        zeige()
        los()
      } else if (!rahmen) h = voll
    }
    pruefe()
    if (!rahmen) fertig?.()
    const ro = new ResizeObserver(pruefe)
    ro.observe(i)
    return () => {
      cancelAnimationFrame(rahmen)
      ro.disconnect()
    }
  }, [])
  return (
    <div ref={aussen} className="aufrollen">
      <div ref={innen} className="aufrollen-innen">
        {children}
      </div>
    </div>
  )
}

// der Text, der gerade hereinkommt: sein Stand geht an die fertige Antwort weiter, damit sie dort weiterrollt
function Hereinkommend({ text }: { text: string }) {
  const rk = useContext(RollKontext)
  useEffect(
    () => () => {
      if (rk) rk.stand.current = 0
    },
    [rk]
  )
  return (
    <div className="chat-claude">
      <Aufrollen stand={(px) => rk && (rk.stand.current = px)}>
        <div className="chat-text" dangerouslySetInnerHTML={{ __html: chatHtml(text) }} />
      </Aufrollen>
    </div>
  )
}

// Sperre durch die Schutzfilter von Anthropic (Wunsch vom 05.11.2026, Bild: „API Error: Opus 5.5's safeguards
// flagged this session …“). Claude Code schreibt das als Antwort in den Chat. Darunter zwei Knöpfe: dieselbe Frage
// mit dem anderen Modell noch einmal schicken, oder sie oben an Ort und Stelle umformulieren (Wunsch vom 07.12.2026;
// bis dahin öffnete das einen neuen Reiter). Die neue Frage ersetzt die alte samt Sperre (chat.ts umformulieren).
export function istSchutzSperre(text: string): boolean {
  return /API Error/i.test(text) && /safeguards?\b|legal\/aup|usage polic/i.test(text)
}
type Schutz = {
  modell: string
  liste: string[]
  name: (m: string) => string
  nochmal: (frage: string, modell: string) => void
  bearbeitet: string | null // ID der Frage, die gerade umformuliert wird
  bearbeite: (id: string | null) => void
  umformulieren: (id: string, text: string) => Promise<boolean>
}
const SchutzKontext = createContext<Schutz | null>(null)
// Antwortknöpfe ([[antwort:…]] in Claudes Text, Einrichtung mit Claude): ein Klick schickt den Text
const AntwortKontext = createContext<((text: string) => void) | null>(null)

function AntwortKnoepfe({ antworten }: { antworten: string[] }) {
  const antworte = useContext(AntwortKontext)
  if (!antworte || !antworten.length) return null
  return (
    <div className="chat-antworten">
      {antworten.map((a) => (
        <button key={a} type="button" className="chat-antwort" onClick={() => antworte(a)}>
          {a}
        </button>
      ))}
    </div>
  )
}
// „Nochmal mit …“: ein Klick nimmt das naheliegende andere Modell, der Pfeil daneben öffnet alle (Wunsch vom 07.12.2026:
// z. B. mit Opus 5 statt Sonnet 5.5 weiter); die Liste ist dieselbe wie unten in der Modellwahl
function SchutzKnoepfe({ frage, frageId }: { frage: string; frageId: string }) {
  const s = useContext(SchutzKontext)
  const [offen, setOffen] = useState(false)
  const huelle = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!offen) return
    const klick = (e: MouseEvent) => {
      if (!huelle.current?.contains(e.target as Node)) setOffen(false)
    }
    const taste = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOffen(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [offen])
  if (!s || !frage.trim() || s.bearbeitet === frageId) return null
  // nach Opus das neueste Sonnet, sonst das neueste Opus (die Liste ist je Familie absteigend sortiert)
  const familie = modellVersion(s.modell)?.familie === 'opus' ? 'sonnet' : 'opus'
  const anderes = s.liste.find((m) => modellVersion(m)?.familie === familie) ?? STANDARD_MODELL
  const andere = s.liste.filter((m) => m !== s.modell)
  return (
    <div className="chat-schutz">
      <span className="chat-schutz-wahl" ref={huelle}>
        <button type="button" className="knopf zweit" onClick={() => s.nochmal(frage, anderes)} title={t('Noch einmal fragen; danach bleibt {modell}', { modell: s.name(anderes) })}>
          {t('Nochmal mit {modell}', { modell: s.name(anderes) })}
        </button>
        <button type="button" className="knopf zweit chat-schutz-pfeil" aria-haspopup="menu" aria-expanded={offen} onClick={() => setOffen((o) => !o)} title={t('Anderes Modell wählen')} aria-label={t('Anderes Modell wählen')}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {offen && (
          <span className="modell-menue chat-schutz-menue" role="menu" aria-label={t('Anderes Modell wählen')}>
            {andere.map((m) => (
              <button
                key={m}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOffen(false)
                  s.nochmal(frage, m)
                }}
              >
                <span>{s.name(m)}</span>
              </button>
            ))}
          </span>
        )}
      </span>
      <button type="button" className="knopf zweit" onClick={() => s.bearbeite(frageId)} title={t('Die Frage oben ändern und noch einmal schicken')}>
        {t('Neu formulieren')}
      </button>
    </div>
  )
}

// die Frage über der Sperre an Ort und Stelle ändern: Enter schickt, Umschalt+Enter macht eine neue Zeile, Esc bricht ab
function FrageBearbeiten({ n }: { n: ChatNachricht }) {
  const s = useContext(SchutzKontext)
  const [text, setText] = useState(() => n.bloecke.map((b) => (b.art === 'text' ? b.text : '')).join('\n'))
  const [schickt, setSchickt] = useState(false)
  const feld = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const f = feld.current
    if (!f) return
    f.focus()
    f.setSelectionRange(f.value.length, f.value.length)
  }, [])
  useLayoutEffect(() => {
    const f = feld.current
    if (!f) return
    f.style.height = 'auto'
    f.style.height = `${Math.min(f.scrollHeight, 320)}px`
  }, [text])
  if (!s) return null
  const schicke = async () => {
    if (!text.trim() || schickt) return
    setSchickt(true)
    if (!(await s.umformulieren(n.id, text))) setSchickt(false)
  }
  return (
    <div className="chat-du chat-du-bearbeiten">
      <textarea
        ref={feld}
        value={text}
        rows={1}
        disabled={schickt}
        aria-label={t('Frage ändern')}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') s.bearbeite(null)
          else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void schicke()
          }
        }}
      />
      <div className="chat-du-bearbeiten-knoepfe">
        <button type="button" className="knopf zweit" onClick={() => s.bearbeite(null)} disabled={schickt}>
          {t('Abbrechen')}
        </button>
        <button type="button" className="knopf" onClick={() => void schicke()} disabled={schickt || !text.trim()}>
          {t('Senden')}
        </button>
      </div>
    </div>
  )
}

function Verlauf({ nachrichten, laeuft }: { nachrichten: ChatNachricht[]; laeuft: boolean }) {
  const rk = useContext(RollKontext)
  const schutz = useContext(SchutzKontext)
  const stuecke = stueckeVon(nachrichten)
  // Knöpfe nur unter einer Sperre, die als Letztes kam; die Frage ist die letzte vom Nutzer davor
  const letztes = stuecke[stuecke.length - 1]
  const sperre = !laeuft && letztes?.art === 'text' && istSchutzSperre(letztes.text) ? letztes.key : null
  const frageStueck = sperre ? stuecke.filter((x): x is Extract<Stueck, { art: 'du' }> => x.art === 'du').pop() : undefined
  const frageVorSperre = frageStueck?.n.bloecke.map((b) => (b.art === 'text' ? b.text : '')).join('\n') ?? ''
  return (
    <>
      {stuecke.map((st) =>
        st.art === 'du' ? (
          st === frageStueck && schutz?.bearbeitet === st.n.id ? (
            <FrageBearbeiten key={st.n.id} n={st.n} />
          ) : (
            <Nachricht key={st.n.id} n={st.n} laeuft={laeuft} />
          )
        ) : st.art === 'text' ? (
          (() => {
            // Antwortknöpfe aus dem Text, angeboten nur unter Claudes letzter Antwort
            const a = antwortenAus(st.text)
            return (
              <div key={st.key} className="chat-claude mit-kopieren">
                {rk?.frisch.has(st.key) ? (
                  <Aufrollen start={rk.frisch.get(st.key)} fertig={() => rk.frisch.delete(st.key)}>
                    <div className="chat-text" dangerouslySetInnerHTML={{ __html: chatHtml(gestopptAnzeigen(a.text)) }} />
                  </Aufrollen>
                ) : (
                  <div className="chat-text" dangerouslySetInnerHTML={{ __html: chatHtml(gestopptAnzeigen(a.text)) }} />
                )}
                {st.key === sperre && frageStueck && <SchutzKnoepfe frage={frageVorSperre} frageId={frageStueck.n.id} />}
                {!laeuft && st === letztes && <AntwortKnoepfe antworten={a.antworten} />}
                <Kopieren text={a.text} />
              </div>
            )
          })()
        ) : (
          <div key={st.key} className="chat-claude">
            {st.bloecke.length > 1 ? <Schritte bloecke={st.bloecke} laeuft={laeuft} /> : <Werkzeug b={st.bloecke[0]} laeuft={laeuft} />}
            {st.bloecke.map((b) => b.bild && <WerkzeugBild key={b.id} bild={b.bild} />)}
          </div>
        )
      )}
    </>
  )
}

// mehrere Arbeitsschritte: eine Zeile mit dem letzten, ein Klick zeigt alle
function Schritte({ bloecke, laeuft }: { bloecke: WerkzeugBlock[]; laeuft: boolean }) {
  const [offen, setOffen] = useState(false)
  const letzter = bloecke[bloecke.length - 1]
  const zustand = bloecke.some((b) => b.fehler) ? 'fehler' : bloecke.every((b) => b.ergebnis !== undefined) ? 'fertig' : laeuft ? 'laeuft' : 'offen'
  return (
    <div className={`chat-werkzeug chat-schritte ${zustand}`}>
      <button type="button" className="chat-schritte-kopf" aria-expanded={offen} onClick={() => setOffen((o) => !o)}>
        <span className="chat-werkzeug-punkt" aria-hidden="true" />
        <span className="chat-schritte-text">{werkzeugText(letzter.name, letzter.eingabe)}</span>
        <span className="chat-schritte-zahl">{t('{n} Schritte', { n: bloecke.length })}</span>
        <svg className="chat-schritte-pfeil" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </button>
      {offen && (
        <div className="chat-schritte-liste">
          {bloecke.map((b) => (
            <Werkzeug key={b.id} b={b} laeuft={laeuft} />
          ))}
        </div>
      )}
    </div>
  )
}

// Kopieren unter einer Antwort von Claude (beim Darüberfahren), wie in der Claude-App
function Kopieren({ text }: { text: string }) {
  const [kopiert, setKopiert] = useState(false)
  useEffect(() => {
    if (!kopiert) return
    const id = setTimeout(() => setKopiert(false), 1500)
    return () => clearTimeout(id)
  }, [kopiert])
  return (
    <button
      type="button"
      className="chat-kopieren"
      aria-label={t('Kopieren')}
      title={kopiert ? t('Kopiert') : t('Kopieren')}
      onClick={() => void navigator.clipboard.writeText(gestopptAnzeigen(text)).then(() => setKopiert(true), () => undefined)}
    >
      {kopiert ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12.5 10 17 19 7" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="2" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
        </svg>
      )}
    </button>
  )
}

// Sekunden der laufenden Aufnahme
function MikroZeit({ seit }: { seit: number }) {
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setJetzt(Date.now()), 500)
    return () => clearInterval(id)
  }, [])
  const s = Math.max(0, Math.floor((jetzt - seit) / 1000))
  return <span className="chat-mikro-zeit">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>
}

// Zeichen beim Arbeiten wie in der Claude-App (nach dem Video vom 02.11.2026): orange Punkte; beim Nachdenken
// springen drei in einer Reihe übereinander, während ein Befehl läuft, tauschen vier im Quadrat über Kreuz die Plätze.
// Bewegt wird nur über CSS (styles.css, .chat-punkte)
function Punkte({ befehl = false }: { befehl?: boolean }) {
  return (
    <svg className={'chat-punkte' + (befehl ? ' befehl' : '')} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {befehl ? (
        <>
          <circle cx="4" cy="4" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="4" r="2" />
          <circle cx="4" cy="12" r="2" />
        </>
      ) : (
        <>
          <circle cx="3" cy="9" r="1.9" />
          <circle cx="3" cy="9" r="1.9" />
          <circle cx="3" cy="9" r="1.9" />
        </>
      )}
    </svg>
  )
}

// Zeile, solange Claude arbeitet (wie in der Claude-App): Punkte, Sekunden seit dem Senden, was gerade geschieht
function Arbeitet({ seit, schritt }: { seit: number; schritt: string | null }) {
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="chat-arbeitet" role="status">
      <Punkte befehl={schritt !== null} />
      <span className="chat-arbeitet-zeit">{t('{n} Sek.', { n: Math.max(0, Math.round((jetzt - seit) / 1000)) })}</span>
      <span aria-hidden="true">·</span>
      <span className="chat-arbeitet-was">{schritt ?? t('Denkt nach')}</span>
    </div>
  )
}

// Tag eines Zeitstempels in Ortszeit (die Ablage speichert UTC; kurz nach Mitternacht wäre es sonst der Vortag)
function tagVon(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return datumDe(iso.slice(0, 10))
  const zwei = (n: number) => String(n).padStart(2, '0')
  return datumDe(`${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`)
}

// Der Vermerk nach „Stoppen“ steht deutsch im gespeicherten Gespräch (*Gestoppt.*, wird beim Lesen erkannt); übersetzt
// wird er erst hier beim Anzeigen
function gestopptAnzeigen(text: string): string {
  return text.replace(/\*Gestoppt\.\*$/, `*${t('Gestoppt.')}*`).replace(/\*Antwort abgebrochen\.\*$/, `*${t('Antwort abgebrochen.')}*`)
}

function liesBild(datei: File): Promise<ChatBild | null> {
  return new Promise((fertig) => {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(datei.type)) return fertig(null)
    const r = new FileReader()
    r.onload = () => fertig({ typ: datei.type, base64: String(r.result).replace(/^data:[^,]*,/, '') })
    r.onerror = () => fertig(null)
    r.readAsDataURL(datei)
  })
}

// Entwürfe je Gespräch (Wunsch vom 02.11.2026: wer in einem Gespräch tippt, dann einen anderen Eintrag öffnet
// und dort fragt, findet beim Zurückkommen seinen Text wieder). Der Text bleibt auch über einen Neustart (je Rechner),
// angehängte Bilder nur, solange die App offen ist.
const ENTWURF_SPEICHER = 'laborbuch.chatEntwuerfe.v1'
function ladeEntwuerfe(): Record<string, string> {
  try {
    const x = JSON.parse(localStorage.getItem(ENTWURF_SPEICHER) || '{}')
    return x && typeof x === 'object' ? (x as Record<string, string>) : {}
  } catch {
    return {}
  }
}
let entwuerfe = ladeEntwuerfe()
const entwurfBilder = new Map<string, ChatBild[]>()
// Reiter (Wunsch vom 05.11.2026): „Neues Gespräch“ legt neben dem bisherigen ein weiteres Gespräch zum selben
// Eintrag an, mit eigenem Claude Code (Schlüssel <Eintrag>~2 usw., chatSchluessel.ts). Ab zwei steht darunter eine
// Reiterleiste zum Hin- und Herschalten; ✕ schließt einen Reiter, sein Gespräch steht dann unter den früheren. Welche
// Reiter offen sind, merkt sich dieser Rechner.
type ReiterStand = { reiter: number[]; aktiv: number }
const REITER_SPEICHER = 'laborbuch.chatReiter.v1'
function ladeReiter(): Record<string, ReiterStand> {
  try {
    const x = JSON.parse(localStorage.getItem(REITER_SPEICHER) || '{}')
    return x && typeof x === 'object' && !Array.isArray(x) ? x : {}
  } catch {
    return {}
  }
}
function standVon(alle: Record<string, ReiterStand>, basis: string): ReiterStand {
  const s = alle[basis]
  const reiter = Array.isArray(s?.reiter) ? s.reiter.filter((n) => Number.isInteger(n) && n >= 1 && n <= 999) : []
  if (!reiter.length) return { reiter: [1], aktiv: 1 }
  return { reiter, aktiv: reiter.includes(s.aktiv) ? s.aktiv : reiter[0] }
}
// Name eines Reiters: die erste Frage darin
function ersteFrage(ns: ChatNachricht[]): string {
  const n = ns.find((x) => x.rolle === 'du')
  const text = n?.bloecke.map((b) => (b.art === 'text' ? b.text : '')).join(' ') ?? ''
  return text.replace(/^[-*]\s+/, '').replace(/\s+/g, ' ').trim()
}

function merkeEntwurf(gespraech: string, text: string) {
  if ((entwuerfe[gespraech] ?? '') === text) return
  const neu = { ...entwuerfe }
  if (text.trim()) neu[gespraech] = text
  else delete neu[gespraech]
  entwuerfe = neu
  try {
    localStorage.setItem(ENTWURF_SPEICHER, JSON.stringify(neu))
  } catch {
    /* dann nur, solange die App offen ist */
  }
}

// notizbuch: offene Notizbuchseite (Rückmeldung vom 16.11.2026: ein eigenes Gespräch je Seite wie bei den Einträgen); solange
// sie offen ist, gehört das Gespräch zu ihr statt zum zuletzt geöffneten Eintrag
export function ClaudeChat({ eintrag, notizbuch, sichtbar }: { eintrag: Eintrag | null; notizbuch?: { name: string; projekt?: string } | null; sichtbar: boolean }) {
  const chat = api.chat
  const [nachrichten, setNachrichten] = useState<ChatNachricht[]>([])
  const [erlaubnisse, setErlaubnisse] = useState<ChatErlaubnis[]>([])
  const [laeuft, setLaeuft] = useState(false)
  const [verfuegbar, setVerfuegbar] = useState(true)
  const [ohneLaborbuch, setOhneLaborbuch] = useState(false)
  const [modell, setModell] = useState(STANDARD_MODELL)
  const [kennungen, setKennungen] = useState<Record<string, string>>({})
  const [modellListe, setModellListe] = useState<{ vorn: string[]; weitere: string[] } | undefined>(undefined)
  const [schrift, setSchrift] = useState(ladeSchrift)
  const setzeSchrift = (k: number) => {
    setSchrift(k)
    try {
      localStorage.setItem(CHAT_SCHRIFT, String(k))
    } catch {
      /* ohne Speicher gilt die Größe bis zum Neustart */
    }
  }
  const [antwort, setAntwort] = useState<string | undefined>(undefined) // Modell der letzten Antwort hier
  const [warten, setWarten] = useState<{ id: string; text: string }[]>([]) // worauf Claude hier wartet (auf_rohdaten_warten)
  const [denken, setDenken] = useState('high')
  const [berechtigung, setBerechtigung] = useState('auto')
  const [teiltext, setTeiltext] = useState('')
  const [fehler, setFehler] = useState('')
  const [anmelden, setAnmelden] = useState<'offen' | 'laeuft' | 'fertig' | null>(null)
  // woher die Karte kam: aus der Antwort von Claude Code (eine Nachricht ist gescheitert) oder aus der eigenen Prüfung
  const anmeldeQuelle = useRef<'antwort' | 'pruefung' | null>(null)
  const [eingabe, setEingabe] = useState('')
  const [bilder, setBilder] = useState<ChatBild[]>([])
  const [verlauf, setVerlauf] = useState<ChatGespraech[] | null>(null)
  const [frueher, setFrueher] = useState<ChatGespraech[]>([]) // frühere Gespräche zum offenen Eintrag
  const [ansicht, setAnsicht] = useState<ChatAnsicht | null>(null) // früheres Gespräch, nur zum Lesen
  // Gespräch des offenen Eintrags oder das allgemeine; beim Wechsel des Eintrags wieder das des Eintrags
  const [allgemein, setAllgemein] = useState(false)
  // worauf sich das Gespräch bezieht: die offene Notizbuchseite oder der Eintrag (name: so heißt es im Chat)
  const bezug = notizbuch ? { basis: nbSchluessel(notizbuch.name), name: notizbuch.name } : eintrag ? { basis: eintrag.ordner, name: eintrag.nr } : null
  useEffect(() => setAllgemein(false), [bezug?.basis])
  // Einrichtung mit Claude (P11): solange die Einrichtung mit Claude offen ist, gilt hier ihr eigenes Gespräch; die
  // Einrichtung meldet sich über EINRICHTUNG_CHAT, mit dem ersten Satz, der nur in ein leeres Gespräch geht
  const [einrichtung, setEinrichtung] = useState(false)
  const ersterSatz = useRef<string | null>(null)
  useEffect(() => {
    const an = (e: Event) => {
      const d = (e as CustomEvent<{ an: boolean; text?: string }>).detail
      ersterSatz.current = d?.an && d.text ? d.text : null
      setEinrichtung(!!d?.an)
    }
    window.addEventListener(EINRICHTUNG_CHAT, an)
    return () => window.removeEventListener(EINRICHTUNG_CHAT, an)
  }, [])
  const basis = einrichtung ? EINRICHTUNG : allgemein || !bezug ? ALLGEMEIN : bezug.basis
  // Ordner des Eintrags, in dem Dateinamen aus Antworten zuerst gesucht werden (nur im Gespräch des Eintrags)
  const dateiEintrag = useRef<string | undefined>(undefined)
  dateiEintrag.current = eintrag && basis === eintrag.ordner ? eintrag.ordner : undefined
  const [alleReiter, setAlleReiter] = useState(ladeReiter)
  const reiter = standVon(alleReiter, basis)
  const gespraech = reiterSchluessel(basis, reiter.aktiv)
  const setzeReiter = (b: string, s: ReiterStand) =>
    setAlleReiter((alle) => {
      const neu = { ...alle }
      if (s.reiter.length === 1 && s.reiter[0] === 1) delete neu[b]
      else neu[b] = s
      try {
        localStorage.setItem(REITER_SPEICHER, JSON.stringify(neu))
      } catch {
        /* nur bis zum Neustart */
      }
      return neu
    })
  const [reiterTitel, setReiterTitel] = useState<Record<string, string>>({})
  const reiterTitelRef = useRef(reiterTitel)
  reiterTitelRef.current = reiterTitel
  const [zuFrage, setZuFrage] = useState<number | null>(null) // ✕ an einem Reiter, in dem Claude noch arbeitet
  const [bearbeitet, setBearbeitet] = useState<{ gespraech: string; id: string } | null>(null) // Frage über einer Sperre, die umformuliert wird
  // Namen der übrigen Reiter nach dem Start oder beim Wechsel des Eintrags aus ihrem Gespräch holen
  const reiterListe = reiter.reiter.join(',')
  useEffect(() => {
    if (!chat || reiter.reiter.length < 2) return
    let ab = false
    for (const nr of reiter.reiter) {
      const k = reiterSchluessel(basis, nr)
      void chat.zustand(k).then((z) => !ab && setReiterTitel((x) => ({ ...x, [k]: ersteFrage(z.nachrichten) })))
    }
    return () => {
      ab = true
    }
  }, [chat, basis, reiterListe])
  useEffect(() => {
    if (zuFrage === null) return
    const id = setTimeout(() => setZuFrage(null), 3000)
    return () => clearTimeout(id)
  }, [zuFrage])
  const aktiv = useRef(gespraech)
  aktiv.current = gespraech
  const { laufend: laufendAlle, ungelesen, laufendRoh, ungelesenRoh } = useLaufendeGespraeche() // Punkte am Umschalter unten und an den Reitern
  // seit wann Claude arbeitet (für die Sekunden in der Zeile „Denkt nach“)
  const zugStart = useRef(Date.now())
  useEffect(() => {
    if (laeuft) zugStart.current = Date.now()
  }, [laeuft])
  // Entwurf: beim Wechsel des Gesprächs dessen Text und Bilder holen, beim Tippen merken
  useEffect(() => {
    setEingabe(entwuerfe[gespraech] ?? '')
    setBilder(entwurfBilder.get(gespraech) ?? [])
  }, [gespraech])
  useEffect(() => {
    merkeEntwurf(gespraech, eingabe)
  }, [eingabe])
  useEffect(() => {
    if (bilder.length) entwurfBilder.set(gespraech, bilder)
    else entwurfBilder.delete(gespraech)
  }, [bilder])
  // Farbe je Laborbuchnummer aus dem Projekt des Eintrags, für die Nummern im Verlauf
  const [nrFarben, setNrFarben] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!verlauf && !frueher.length) return
    let ab = false
    void Promise.all([api.liste(), api.projekte()])
      .then(([eintraege, projekte]) => {
        const farbe = new Map(projekte.map((p) => [p.name, punktFarbe(p.farbe)]))
        const aus: Record<string, string> = {}
        for (const e of eintraege) {
          const f = farbe.get(e.projekt)
          if (f) aus[e.nr] = f
        }
        if (!ab) setNrFarben(aus)
      })
      .catch(() => undefined)
    return () => {
      ab = true
    }
  }, [verlauf, frueher.length])
  const feld = useRef<HTMLTextAreaElement>(null)
  const dateiFeld = useRef<HTMLInputElement>(null)
  // Mikrofon (sprache.ts): aufnehmen, dann auf diesem Rechner in Text wandeln; der Text kommt ins Feld, gesendet wird
  // erst mit Enter
  const [mikro, setMikro] = useState<'aus' | 'nimmt' | 'wandelt'>('aus')
  const [mikroLaedt, setMikroLaedt] = useState(false)
  const [mikroSeit, setMikroSeit] = useState(0)
  const aufnahme = useRef<{ stopp: () => Promise<Blob>; abbrechen: () => void } | null>(null)
  const mikroKlick = async () => {
    if (mikro === 'wandelt') return
    if (mikro === 'aus') {
      try {
        aufnahme.current = await nimmAuf()
        setMikroSeit(Date.now())
        setMikro('nimmt')
        setFehler('')
        vorladen(sprache())
      } catch (x) {
        setFehler(t('Kein Zugriff aufs Mikrofon ({fehler}). In Windows unter Einstellungen, Datenschutz, Mikrofon erlauben.', { fehler: x instanceof Error ? x.message : String(x) }))
      }
      return
    }
    const r = aufnahme.current
    aufnahme.current = null
    if (!r) return setMikro('aus')
    setMikro('wandelt')
    const g = gespraech
    try {
      const text = await inText(await r.stopp(), sprache(), () => setMikroLaedt(true))
      if (text) {
        const dazu = (alt: string) => (alt.trim() ? alt.replace(/\s*$/, ' ') : '') + text
        // inzwischen ein anderes Gespräch offen: in dessen Entwurf
        if (aktiv.current === g) setEingabe(dazu)
        else merkeEntwurf(g, dazu(entwuerfe[g] ?? ''))
      }
      feld.current?.focus()
    } catch (x) {
      const f = x instanceof Error ? x.message : String(x)
      setFehler(/not found locally|404/i.test(f) ? t('Das Sprachmodell fehlt im Laborbuch unter _Werkzeuge\\Sprache\\whisper-small.') : t('Spracherkennung: {fehler}', { fehler: f }))
    } finally {
      setMikro('aus')
      setMikroLaedt(false)
    }
  }
  // Gespräch gewechselt oder Fenster zu: eine laufende Aufnahme verwerfen
  useEffect(() => () => aufnahme.current?.abbrechen(), [])
  const unten = useRef(true)
  const liste = useRef<HTMLDivElement>(null)
  // Suche im Gespräch (Wunsch vom 18.11.2026): Treffer farbig markiert, Pfeiltasten springen zum nächsten oder vorigen.
  // Markiert wird mit CSS-Hervorhebungen (Highlight), der Text im Chat selbst bleibt unverändert. null = Suche zu.
  const [suche, setSuche] = useState<string | null>(null)
  const [trefferNr, setTrefferNr] = useState(0)
  const [trefferZahl, setTrefferZahl] = useState(0)
  const treffer = useRef<Range[]>([])
  const suchFeld = useRef<HTMLInputElement>(null)
  const neuerBegriff = useRef(false)
  const zeigeTreffer = (i: number) => {
    const r = treffer.current[i]
    const l = liste.current
    if (!r || !l) return
    const a = r.getBoundingClientRect()
    const b = l.getBoundingClientRect()
    // nur rollen, wenn der Treffer nicht schon gut sichtbar ist; dann ins obere Drittel
    if (a.top < b.top + 30 || a.bottom > b.bottom - 30) l.scrollTop += a.top - b.top - l.clientHeight / 3
  }
  const springe = (schritt: number) => {
    const n = treffer.current.length
    if (!n) return
    const i = (((trefferNr + schritt) % n) + n) % n
    setTrefferNr(i)
    zeigeTreffer(i)
  }
  const sucheOeffnen = () => {
    setVerlauf(null)
    setSuche((s) => s ?? '')
    // Fokus erst nach dem Zeichnen; ein schon offenes Feld wird markiert, damit man gleich neu tippen kann
    requestAnimationFrame(() => {
      suchFeld.current?.focus()
      suchFeld.current?.select()
    })
  }
  useEffect(() => {
    const l = liste.current
    const reg = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null
    const leeren = () => {
      reg?.delete('chat-suche')
      reg?.delete('chat-suche-aktiv')
      treffer.current = []
      setTrefferZahl(0)
    }
    const begriff = (suche ?? '').trim().toLocaleLowerCase()
    if (!l || !begriff) {
      leeren()
      return
    }
    const suchen = () => {
      const gefunden: Range[] = []
      const gang = document.createTreeWalker(l, NodeFilter.SHOW_TEXT, {
        // nur sichtbarer Text: keine Symbole, nichts Zugeklapptes
        acceptNode: (n) => {
          const el = n.parentElement
          return !el || el.closest('svg, [aria-hidden="true"]') || !el.getClientRects().length ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
        }
      })
      for (let n = gang.nextNode(); n; n = gang.nextNode()) {
        const text = (n.nodeValue ?? '').toLocaleLowerCase()
        for (let i = text.indexOf(begriff); i >= 0; i = text.indexOf(begriff, i + begriff.length)) {
          const r = document.createRange()
          r.setStart(n, i)
          r.setEnd(n, i + begriff.length)
          gefunden.push(r)
        }
      }
      treffer.current = gefunden
      setTrefferZahl(gefunden.length)
      if (reg) {
        if (gefunden.length) reg.set('chat-suche', new Highlight(...gefunden))
        else reg.delete('chat-suche')
      }
      if (neuerBegriff.current) {
        // neuer Begriff: der erste Treffer ab der Stelle, die man gerade sieht, sonst der letzte
        neuerBegriff.current = false
        const oben = l.getBoundingClientRect().top
        const ab = gefunden.findIndex((r) => r.getBoundingClientRect().bottom >= oben)
        const i = ab >= 0 ? ab : Math.max(0, gefunden.length - 1)
        setTrefferNr(i)
        zeigeTreffer(i)
      } else {
        setTrefferNr((x) => Math.min(x, Math.max(0, gefunden.length - 1)))
      }
    }
    suchen()
    // neue Antworten, anderes Gespräch, aufgeklappte Schritte: neu suchen, ohne zu springen
    let zeit = 0
    const beob = new MutationObserver(() => {
      clearTimeout(zeit)
      zeit = window.setTimeout(suchen, 200)
    })
    beob.observe(l, { childList: true, subtree: true, characterData: true })
    return () => {
      beob.disconnect()
      clearTimeout(zeit)
      leeren()
    }
  }, [suche])
  // Dateinamen in Antworten (als Code gesetzt): gibt es die Datei, wird der Name anklickbar (Wunsch vom 18.11.2026).
  // Klick öffnet, Rechtsklick zeigt ein Menü mit Öffnen und Im Explorer zeigen. Gesucht wird zuerst im offenen Eintrag
  // (dateiEintrag, oben bei basis gesetzt).
  const [dateiMenue, setDateiMenue] = useState<{ x: number; y: number; text: string; ordner: boolean } | null>(null)
  useEffect(() => {
    const l = liste.current
    if (!l || !chat) return
    let zeit = 0
    let weg = false
    const pruefen = async () => {
      const neu = [...l.querySelectorAll<HTMLElement>('.chat-claude code:not([data-datei])')].filter((el) => !el.closest('pre'))
      for (const el of neu) el.dataset.datei = siehtAusWieDatei(el.textContent ?? '') ? 'pruefen' : 'nein'
      const kandidaten = neu.filter((el) => el.dataset.datei === 'pruefen')
      if (!kandidaten.length) return
      const da = await chat.dateienFinden([...new Set(kandidaten.map((el) => (el.textContent ?? '').trim()))], dateiEintrag.current)
      if (weg) return
      for (const el of kandidaten) {
        const d = da[(el.textContent ?? '').trim()]
        el.dataset.datei = d ? (d.ordner ? 'ordner' : 'datei') : 'nein'
        if (!d) continue
        el.classList.add('chat-datei')
        el.tabIndex = 0
        el.setAttribute('role', 'link')
        el.title = d.ordner ? t('Ordner öffnen · Rechtsklick: im Explorer zeigen') : t('Datei öffnen · Rechtsklick: im Explorer zeigen')
      }
    }
    void pruefen()
    const beob = new MutationObserver(() => {
      clearTimeout(zeit)
      zeit = window.setTimeout(() => void pruefen(), 250)
    })
    beob.observe(l, { childList: true, subtree: true, characterData: true })
    return () => {
      weg = true
      beob.disconnect()
      clearTimeout(zeit)
    }
  }, [chat])
  const dateiOeffnen = async (text: string, wie: 'oeffnen' | 'explorer') => {
    setDateiMenue(null)
    const r = await chat?.dateiOeffnen(text, dateiEintrag.current, wie)
    if (r && 'fehler' in r) setFehler(r.fehler)
  }
  useEffect(() => {
    if (!dateiMenue) return
    const zu = (e: Event) => {
      if (e.type === 'keydown' && (e as globalThis.KeyboardEvent).key !== 'Escape') return
      if (e.type === 'mousedown' && (e.target as HTMLElement | null)?.closest?.('.chat-datei-menue')) return
      setDateiMenue(null)
    }
    document.addEventListener('mousedown', zu)
    document.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    liste.current?.addEventListener('scroll', zu)
    const l = liste.current
    return () => {
      document.removeEventListener('mousedown', zu)
      document.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
      l?.removeEventListener('scroll', zu)
    }
  }, [dateiMenue])
  useEffect(() => {
    const reg = typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : null
    if (!reg) return
    const r = treffer.current[trefferNr]
    if (!r || !suche?.trim()) {
      reg.delete('chat-suche-aktiv')
      return
    }
    const h = new Highlight(r)
    h.priority = 1
    reg.set('chat-suche-aktiv', h)
  }, [trefferNr, trefferZahl, suche])
  // neue Antworten rollen auf (Aufrollen); folgen hält die Liste unten, solange man nicht hochgescrollt hat
  const roll = useRef<Rollen>({
    frisch: new Map(),
    stand: { current: 0 },
    folgen: () => {
      const l = liste.current
      if (l && unten.current) l.scrollTop = l.scrollHeight
    }
  }).current

  // beim Wechsel des Gesprächs dessen Stand holen (läuft Claude dort noch, auch die Antwort bis hierher)
  useEffect(() => {
    if (!chat) return
    let ab = false
    setAnsicht(null)
    setVerlauf(null)
    setFehler('')
    chat.zustand(gespraech).then((z) => {
      if (ab) return
      setNachrichten(z.nachrichten)
      setErlaubnisse(z.erlaubnisse)
      setLaeuft(z.laeuft)
      setTeiltext(z.laeuft ? (z.teil ?? '') : '')
      setVerfuegbar(z.verfuegbar)
      setOhneLaborbuch(z.ohneLaborbuch === true)
      setModell(z.modell)
      setKennungen(z.kennungen ?? {})
      if (z.modelle) setModellListe(z.modelle)
      setAntwort(z.antwort)
      setWarten(z.warten ?? [])
      setDenken(z.denken)
      setBerechtigung(z.berechtigung ?? 'auto')
      unten.current = true
      // Einrichtung mit Claude: jeder Start beginnt ein neues Gespräch (die Ablage teilt die Nextcloud, die Einstellungen
      // gelten aber je Rechner; Prüfung vom 08.11.2026), das frühere bleibt lesbar; arbeitet Claude dort noch, geht es weiter
      const satz = basis === EINRICHTUNG ? ersterSatz.current : null
      ersterSatz.current = null
      if (satz && !z.laeuft && z.verfuegbar)
        void (async () => {
          if (z.nachrichten.length) {
            await chat.neu(gespraech)
            // die Anzeige zeigt danach das neue, leere Gespräch (chat.neu meldet nur den Zustand, nicht die Nachrichten)
            const leer = await chat.zustand(gespraech)
            if (aktiv.current === gespraech) setNachrichten(leer.nachrichten)
          }
          const f = await chat.sende(gespraech, satz, EINRICHTUNG_KONTEXT, [], undefined)
          if (f) setFehler(f.fehler)
        })()
    })
    return () => {
      ab = true
    }
  }, [chat, gespraech])

  useEffect(() => {
    if (!chat) return
    return chat.beiEreignis((e) => {
      if (e.art === 'zustand') {
        // Modell, Denken und Berechtigung gelten für alle Gespräche
        setVerfuegbar(e.zustand.verfuegbar)
        setModell(e.zustand.modell)
        setKennungen(e.zustand.kennungen ?? {})
        setDenken(e.zustand.denken)
        setBerechtigung(e.zustand.berechtigung ?? 'auto')
      }
      // Name eines Reiters: seine erste Frage, auch wenn er gerade nicht zu sehen ist
      if (e.art === 'nachricht' && e.nachricht.rolle === 'du' && !reiterTitelRef.current[e.gespraech]) {
        const k = e.gespraech
        void chat.zustand(k).then((z) => setReiterTitel((x) => (x[k] ? x : { ...x, [k]: ersteFrage(z.nachrichten) })))
      }
      // alles andere nur aus dem Gespräch, das gerade zu sehen ist
      if (e.gespraech !== aktiv.current) return
      if (e.art === 'zustand') {
        setLaeuft(e.zustand.laeuft)
        setAntwort(e.zustand.antwort)
        setWarten(e.zustand.warten ?? [])
        if (!e.zustand.laeuft && !e.zustand.sitzung) setTeiltext('')
      } else if (e.art === 'geladen') {
        roll.frisch.clear()
        setNachrichten(e.nachrichten)
      }
      else if (e.art === 'teiltext') setTeiltext((t) => t + e.text)
      else if (e.art === 'nachricht') {
        if (e.nachricht.rolle === 'claude') {
          setTeiltext('')
          // der erste Text rollt dort weiter, wo der hereinkommende Text stand
          let start = roll.stand.current
          e.nachricht.bloecke.forEach((b, i) => {
            if (b.art !== 'text') return
            roll.frisch.set(`${e.nachricht.id}:${i}`, start)
            start = 0
          })
        }
        setNachrichten((ns) => [...ns, e.nachricht])
      } else if (e.art === 'ergebnis') {
        setNachrichten((ns) =>
          ns.map((n) =>
            n.bloecke.some((b) => b.art === 'werkzeug' && b.id === e.werkzeugId)
              ? { ...n, bloecke: n.bloecke.map((b) => (b.art === 'werkzeug' && b.id === e.werkzeugId ? { ...b, ergebnis: e.text, fehler: e.fehler, ...(e.bild ? { bild: e.bild } : {}) } : b)) }
              : n
          )
        )
      } else if (e.art === 'erlaubnis') setErlaubnisse((es) => [...es, e.erlaubnis])
      else if (e.art === 'erlaubnisErledigt') setErlaubnisse((es) => es.filter((x) => x.anfrage !== e.anfrage))
      else if (e.art === 'fertig') {
        setTeiltext('')
        setLaeuft(false)
        if (e.fehler) setFehler(e.fehler)
        if (e.anmelden) {
          anmeldeQuelle.current = 'antwort'
          setAnmelden('offen')
        }
      }
    })
  }, [chat])

  // Anmeldung selbst prüfen, nicht erst, wenn eine Nachricht scheitert (Wunsch vom 23.11.2026: „sodass man im Claude
  // Fenster sieht wenn man sich wieder einloggen muss“): beim Öffnen, alle zehn Minuten und wenn das Fenster wieder
  // nach vorn kommt (dann höchstens alle 30 s), mit „claude auth status“ wie in der Einrichtung. Die Karte
  // verschwindet von selbst wieder, wenn sie aus dieser Prüfung kam und Claude Code wieder angemeldet ist.
  const letztePruefung = useRef(0)
  const pruefeAnmeldung = useCallback(
    async (immer: boolean) => {
      if (!verfuegbar) return
      if (!immer && Date.now() - letztePruefung.current < 30_000) return
      letztePruefung.current = Date.now()
      const ok = await api.einrichtung.claudeAngemeldet()
      setAnmelden((a) => {
        if (ok === false && (a === null || a === 'fertig')) {
          anmeldeQuelle.current = 'pruefung'
          return 'offen'
        }
        if (ok === true && a === 'offen' && anmeldeQuelle.current === 'pruefung') return null
        return a
      })
    },
    [verfuegbar]
  )
  useEffect(() => {
    void pruefeAnmeldung(true)
    const uhr = setInterval(() => void pruefeAnmeldung(true), 10 * 60_000)
    const fokus = () => void pruefeAnmeldung(false)
    window.addEventListener('focus', fokus)
    return () => {
      clearInterval(uhr)
      window.removeEventListener('focus', fokus)
    }
  }, [pruefeAnmeldung])

  // Karte „Anmelden“: Claude Code ist nicht angemeldet. Die Anmeldung läuft wie im Willkommensfenster unsichtbar und
  // öffnet den Browser; die Karte prüft alle 2,5 s, ob sie durch ist.
  useEffect(() => {
    if (anmelden !== 'laeuft') return
    const uhr = setInterval(() => {
      void api.einrichtung.claudeAngemeldet().then((ok) => {
        if (ok) setAnmelden('fertig')
      })
    }, 2500)
    return () => clearInterval(uhr)
  }, [anmelden])

  // im leeren Gespräch: frühere Gespräche dieses Eintrags zum Wiederaufnehmen anbieten
  const leer = !nachrichten.length
  useEffect(() => {
    if (!chat || basis === ALLGEMEIN || basis === EINRICHTUNG || !leer) return setFrueher([])
    let ab = false
    chat.verlauf(gespraech).then((l) => !ab && setFrueher(l.slice(0, 4)))
    return () => {
      ab = true
    }
  }, [chat, gespraech, leer])

  // unten bleiben, solange man nicht selbst hochgescrollt hat
  useLayoutEffect(() => {
    const l = liste.current
    if (l && unten.current) l.scrollTop = l.scrollHeight
  }, [nachrichten, teiltext, erlaubnisse, laeuft])

  useEffect(() => {
    if (sichtbar) feld.current?.focus()
  }, [sichtbar])

  // für den Punkt in der Seitenleiste: dieses Gespräch ist zu sehen, also gelesen
  useEffect(() => {
    zeigeGespraech(sichtbar && !ansicht ? gespraech : null)
    return () => zeigeGespraech(null)
  }, [sichtbar, ansicht, gespraech])

  // Eingabefeld wächst mit
  useLayoutEffect(() => {
    const f = feld.current
    if (!f) return
    f.style.height = 'auto'
    f.style.height = `${Math.min(200, f.scrollHeight)}px`
  }, [eingabe])

  const kontext = basis === EINRICHTUNG
    ? EINRICHTUNG_KONTEXT
    : notizbuch
    ? `Geöffnet in der Laborbuch-App: Notizbuchseite „${notizbuch.name}“${notizbuch.projekt ? `, Projekt ${notizbuch.projekt}` : ''} (Laborbuch/_Notizbuch/${notizbuch.name}.canvas). Ansehen mit notizbuch_lesen, Neues mit notizbuch_zeichnen, Vorhandenes ändern mit notizbuch_aendern.`
    : eintrag
    ? `Geöffnet in der Laborbuch-App: ${eintrag.nr} „${eintrag.titel}“${eintrag.projekt ? `, Projekt ${eintrag.projekt}` : ''} (Notiz Laborbuch/${eintrag.ordner}/${eintrag.ordner}.md).`
    : 'In der Laborbuch-App ist gerade kein Eintrag geöffnet.'
  // zum Gespräch eines Eintrags dessen Ordner (die App gibt Claude dazu die Startseite seines Projekts mit)
  const eintragsOrdner = !notizbuch && basis !== ALLGEMEIN && basis !== EINRICHTUNG ? eintrag?.ordner : undefined

  // „Claude fragen …“ im Notizbuch (Rechtsklick auf eine Auswahl): Frage, Bild und Kennungen der Auswahl gehen in das
  // Gespräch dieser Seite (bis 16.11.2026 ins allgemeine, mit der Antwort als Blase auf der Seite)
  const nbFrage = useRef<(f: NbFrage) => void>(() => undefined)
  nbFrage.current = (f: NbFrage) => {
    if (!chat || !notizbuch || f.name !== notizbuch.name) return
    const ziel = reiterSchluessel(nbSchluessel(f.name), standVon(alleReiter, nbSchluessel(f.name)).aktiv)
    setAllgemein(false)
    setFehler('')
    unten.current = true
    void chat.sende(ziel, f.text, kontext, f.bilder).then((r) => r && setFehler(r.fehler))
  }
  useEffect(() => {
    const an = (e: Event) => nbFrage.current((e as CustomEvent<NbFrage>).detail)
    window.addEventListener(NB_FRAGE, an)
    return () => window.removeEventListener(NB_FRAGE, an)
  }, [])

  // auch, während Claude arbeitet: dann als Nachtrag, den Claude nach dem nächsten Schritt liest
  // der Schritt, an dem Claude gerade ist (letztes Werkzeug ohne Ergebnis)
  const offenerSchritt = laeuft
    ? nachrichten
        .flatMap((n) => (n.rolle === 'claude' ? n.bloecke : []))
        .filter((b): b is WerkzeugBlock => b.art === 'werkzeug' && b.ergebnis === undefined)
        .pop()
    : undefined

  const senden = async (text = eingabe) => {
    if (!chat || ansicht || (!text.trim() && !bilder.length)) return
    setFehler('')
    unten.current = true
    const g = gespraech
    const r = await chat.sende(g, alsMarkdown(text).trim(), kontext, bilder, eintragsOrdner)
    if (r) setFehler(r.fehler)
    else {
      // gesendet: der Entwurf dieses Gesprächs ist weg; inzwischen ein anderes offen, bleibt dessen Text stehen
      merkeEntwurf(g, '')
      entwurfBilder.delete(g)
      if (aktiv.current === g) {
        setEingabe('')
        setBilder([])
      }
    }
  }

  // Aufzählung im Eingabefeld (chatListe.ts). Über execCommand, damit Strg+Z die Umwandlung zurücknimmt wie in Word
  const aendere = (f: HTMLTextAreaElement, a: ListenAenderung) => {
    const cursor = a.cursor ?? a.von + a.text.length
    f.setSelectionRange(a.von, a.bis)
    const ok = a.text ? document.execCommand('insertText', false, a.text) : a.von === a.bis || document.execCommand('delete')
    if (!ok) {
      setEingabe(f.value.slice(0, a.von) + a.text + f.value.slice(a.bis))
      requestAnimationFrame(() => feld.current?.setSelectionRange(cursor, cursor))
    } else f.setSelectionRange(cursor, cursor)
  }
  const taste = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void senden()
      return
    }
    const f = e.currentTarget
    if (f.selectionStart !== f.selectionEnd || e.ctrlKey || e.altKey || e.metaKey) return
    const pos = f.selectionStart
    const a =
      e.key === ' ' ? beiLeertaste(f.value, pos) : e.key === 'Enter' ? beiNeuerZeile(f.value, pos) : e.key === 'Backspace' ? beiRuecktaste(f.value, pos) : e.key === 'Tab' ? beiTab(f.value, pos, e.shiftKey) : null
    if (!a) return
    e.preventDefault()
    aendere(f, a)
  }

  const bilderDazu = async (dateien: File[]) => {
    const neu = (await Promise.all(dateien.map(liesBild))).filter((b): b is ChatBild => !!b)
    if (neu.length) setBilder((b) => [...b, ...neu].slice(0, 10))
  }
  const einfuegen = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const dateien = [...e.clipboardData.files]
    if (!dateien.length) return
    e.preventDefault()
    void bilderDazu(dateien)
  }
  const ablegen = (e: DragEvent<HTMLDivElement>) => {
    const dateien = [...e.dataTransfer.files]
    if (!dateien.length) return
    e.preventDefault()
    void bilderDazu(dateien)
  }

  useEffect(() => {
    if (!verlauf) return
    const klick = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (!t?.closest?.('.chat-verlauf, .chat-verlauf-knopf')) setVerlauf(null)
    }
    const taste = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setVerlauf(null)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [verlauf])

  // neues Gespräch als weiterer Reiter; das bisherige bleibt offen (ist es noch leer, bleibt es einfach)
  const neuesGespraech = async () => {
    if (ansicht) return setAnsicht(null)
    setVerlauf(null)
    if (!chat || (!nachrichten.length && !laeuft)) return feld.current?.focus()
    const nr = Math.max(...reiter.reiter) + 1
    if (nr > 999) return
    const k = reiterSchluessel(basis, nr)
    await chat.neu(k) // ein früher geschlossener Reiter mit dieser Nummer fängt leer an
    setReiterTitel((x) => {
      const neu = { ...x }
      delete neu[k]
      return neu
    })
    setzeReiter(basis, { reiter: [...reiter.reiter, nr], aktiv: nr })
    feld.current?.focus()
  }

  // nach einer Sperre der Schutzfilter (SchutzKnoepfe): mit dem anderen Modell noch einmal, nur der Text (mitgeschickte
  // Bilder gehen dabei nicht mit), oder die Frage oben umformulieren (FrageBearbeiten)
  const schutz: Schutz = {
    modell,
    liste: [...(modellListe?.vorn ?? MODELLE_VORN), ...(modellListe?.weitere ?? MODELLE_WEITERE)],
    name: (m) => modellName(m, kennungen[m]),
    nochmal: async (frage, m) => {
      if (!chat) return
      await chat.modell(m)
      setModell(m)
      setFehler('')
      unten.current = true
      const r = await chat.sende(gespraech, frage, kontext, [], eintragsOrdner)
      if (r) setFehler(r.fehler)
    },
    bearbeitet: bearbeitet?.gespraech === gespraech ? bearbeitet.id : null,
    bearbeite: (id) => setBearbeitet(id ? { gespraech, id } : null),
    umformulieren: async (id, text) => {
      if (!chat) return false
      setFehler('')
      unten.current = true
      const r = await chat.umformulieren(gespraech, id, text, kontext, eintragsOrdner)
      if (r) {
        setFehler(r.fehler)
        return false
      }
      setBearbeitet(null)
      return true
    }
  }
  // Antwortknopf: nur sein Text, ohne angehängte Bilder; der Entwurf im Eingabefeld bleibt (Prüfung vom 08.11.2026)
  const antworte = (text: string) => {
    if (!chat || ansicht) return
    setFehler('')
    unten.current = true
    void chat.sende(gespraech, text, kontext, [], eintragsOrdner).then((f) => f && setFehler(f.fehler))
  }

  const waehleReiter = (nr: number) => {
    setZuFrage(null)
    setAnsicht(null)
    if (nr === reiter.aktiv) return
    setzeReiter(basis, { ...reiter, aktiv: nr })
  }

  // Reiter schließen: sein Gespräch kommt unter die früheren (wie bisher „Neues Gespräch“); arbeitet Claude dort noch,
  // erst beim zweiten Klick, und dann wird erst gestoppt, damit die Antwort bis dahin mit ins frühere Gespräch kommt
  const schliesseReiter = async (nr: number) => {
    if (!chat) return
    const k = reiterSchluessel(basis, nr)
    if (laufendRoh.has(k)) {
      if (zuFrage !== nr) return setZuFrage(nr)
      chat.stopp(k)
      for (let i = 0; i < 40 && (await chat.zustand(k)).laeuft; i++) await new Promise((r) => setTimeout(r, 250))
    }
    setZuFrage(null)
    await chat.neu(k)
    const rest = reiter.reiter.filter((x) => x !== nr)
    const pos = reiter.reiter.indexOf(nr)
    setzeReiter(basis, { reiter: rest, aktiv: reiter.aktiv !== nr ? reiter.aktiv : (rest[Math.max(0, pos - 1)] ?? 1) })
  }

  // früheres Gespräch (aus der Ablage oder älter aus Claude Code): in einem eigenen Reiter fortsetzen (Wunsch
  // vom 05.11.2026, vorher nur zum Lesen); ist das offene Gespräch noch leer, gleich dort
  const oeffneGespraech = async (id: string) => {
    setVerlauf(null)
    setAnsicht(null)
    if (!chat) return
    const leerHier = !nachrichten.length && !laeuft
    const nr = leerHier ? reiter.aktiv : Math.max(...reiter.reiter) + 1
    if (nr > 999) return
    const k = reiterSchluessel(basis, nr)
    if (!leerHier) await chat.neu(k)
    const z = await chat.oeffne(k, id)
    if (!z) return
    if ('fehler' in z) return setFehler(z.fehler)
    setFehler('')
    if (!('gespraech' in z)) {
      setAnsicht(z)
      return
    }
    if (!leerHier) {
      setReiterTitel((x) => ({ ...x, [k]: ersteFrage(z.nachrichten) }))
      setzeReiter(basis, { reiter: [...reiter.reiter, nr], aktiv: nr }) // der Wechsel holt den Stand
      return
    }
    setNachrichten(z.nachrichten)
    setErlaubnisse(z.erlaubnisse)
    setLaeuft(z.laeuft)
    setTeiltext('')
    setFehler('')
    unten.current = true
  }

  if (!chat) {
    return (
      <div className="chat" hidden={!sichtbar}>
        <div className="chat-liste">
          <p className="klein">{t('Den Chat mit Claude gibt es nur in der App, nicht in der Browser-Vorschau.')}</p>
        </div>
      </div>
    )
  }

  const stufe = DENKEN.find((d) => d.wert === denken) ?? DENKEN[2]
  const stufeNr = DENKEN.indexOf(stufe)
  // Nummer in der Farbe ihres Projekts (Wunsch), wie die Punkte in der Seitenleiste
  const nrStil = (nr: string): CSSProperties | undefined => {
    const farbe = nrFarben[nr]
    return farbe ? { color: farbe, background: `${farbe}1f` } : undefined
  }
  const verlaufZeile = (g: ChatGespraech) => (
    <button
      key={g.id}
      type="button"
      role="option"
      aria-selected={false}
      onClick={() => oeffneGespraech(g.id)}
      title={t('In eigenem Reiter fortsetzen')}
    >
      <span className="chat-verlauf-titel">{g.titel}</span>
      {g.eintraege.slice(0, 2).map((nr) => (
        <span key={nr} className="chat-verlauf-nr" style={nrStil(nr)}>
          {nr}
        </span>
      ))}
      <span className="klein">{tagVon(g.zeit)}</span>
    </button>
  )
  // im Gespräch der Einrichtung gehört nichts zu einem Eintrag
  const bezogen = basis !== ALLGEMEIN && basis !== EINRICHTUNG
  // das andere Gespräch (allgemein bzw. das des Eintrags): Punkt am Umschalter, wenn Claude dort arbeitet oder antwortete
  const anderes = bezug ? (bezogen ? ALLGEMEIN : bezug.basis) : null
  const anderesPunkt = anderes && laufendAlle.has(anderes) ? 'arbeitet' : anderes && ungelesen.has(anderes) ? 'fertig' : null
  const frueherHier = (verlauf ?? []).filter((g) => g.art === 'frueher')
  const aeltere = (verlauf ?? []).filter((g) => g.art !== 'frueher')

  const vorschlaege = bezogen && notizbuch
    ? [t('Fasse diese Seite kurz zusammen.'), t('Ordne die Seite übersichtlich, ohne etwas zu löschen.'), t('Zeichne ein Reaktionsschema aus den Strukturen auf der Seite.')]
    : bezogen && eintrag
    ? [t('Fasse {nr} kurz zusammen.', { nr: eintrag.nr }), t('Prüfe die Stöchiometrie von {nr}.', { nr: eintrag.nr }), t('Welche Messungen gibt es zu {nr}?', { nr: eintrag.nr })]
    : [t('Welche Einträge gibt es diese Woche?'), t('Lege einen neuen Eintrag an.')]

  return (
    <div
      className="chat"
      hidden={!sichtbar}
      style={schrift !== 1 ? ({ '--chat-zoom': schrift } as CSSProperties) : undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={ablegen}
      onKeyDown={(e) => {
        if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          sucheOeffnen()
        }
      }}
    >
      {/* Neues Gespräch und Verlauf als Symbole oben rechts im Kopf, wie in der Claude-App */}
      <div className="chat-leiste">
        {suche !== null && (
          <div className="chat-suche" role="search">
            <input
              ref={suchFeld}
              value={suche}
              placeholder={t('Im Gespräch suchen …')}
              aria-label={t('Im Gespräch suchen')}
              spellCheck={false}
              onChange={(e) => {
                neuerBegriff.current = true
                setSuche(e.target.value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey) || (e.key === 'F3' && !e.shiftKey)) {
                  e.preventDefault()
                  springe(1)
                } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) || (e.key === 'F3' && e.shiftKey)) {
                  e.preventDefault()
                  springe(-1)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  setSuche(null)
                }
              }}
            />
            <span className="chat-suche-zahl" aria-live="polite">
              {suche.trim() ? (trefferZahl ? t('{n} von {m}', { n: trefferNr + 1, m: trefferZahl }) : t('keine Treffer')) : ''}
            </span>
            <button type="button" onClick={() => springe(-1)} disabled={!trefferZahl} title={t('Voriger Treffer · Pfeil hoch')} aria-label={t('Voriger Treffer')}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 15 6-6 6 6" />
              </svg>
            </button>
            <button type="button" onClick={() => springe(1)} disabled={!trefferZahl} title={t('Nächster Treffer · Pfeil runter')} aria-label={t('Nächster Treffer')}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            <button type="button" onClick={() => setSuche(null)} title={t('Suche schließen · Esc')} aria-label={t('Suche schließen')}>
              ✕
            </button>
          </div>
        )}
        {suche === null && (
          <button type="button" onClick={sucheOeffnen} title={t('Im Gespräch suchen · Strg+F')} aria-label={t('Im Gespräch suchen')}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4.2-4.2" />
            </svg>
          </button>
        )}
        <button type="button" onClick={() => void neuesGespraech()} title={ansicht ? t('Zurück zum aktuellen Gespräch') : t('Neues Gespräch')} aria-label={ansicht ? t('Zurück zum aktuellen Gespräch') : t('Neues Gespräch')}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
            <path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" />
          </svg>
        </button>
        <button
          type="button"
          className="chat-verlauf-knopf"
          onClick={async () => setVerlauf(verlauf ? null : await chat.verlauf(gespraech))}
          aria-expanded={!!verlauf}
          title={t('Frühere Gespräche')}
          aria-label={t('Frühere Gespräche')}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5M12 7v5l3 2" />
          </svg>
        </button>
      </div>
      {verlauf && (
        <div className="chat-verlauf" role="listbox" aria-label={t('Frühere Gespräche')}>
          {verlauf.length ? (
            <>
              {!!frueherHier.length && <p className="chat-verlauf-gruppe">{bezogen ? t('Früher zu {nr}', { nr: bezug?.name ?? basis }) : t('Früher hier')}</p>}
              {frueherHier.map(verlaufZeile)}
              {!!aeltere.length && (
                <p className="chat-verlauf-gruppe" title={t('Ältere Gespräche aus Claude Code auf diesem Rechner; Klick setzt fort')}>
                  {t('Ältere auf diesem Rechner')}
                </p>
              )}
              {aeltere.map(verlaufZeile)}
            </>
          ) : (
            <p className="klein">{t('Noch keine früheren Gespräche.')}</p>
          )}
        </div>
      )}

      {reiter.reiter.length > 1 && (
        <div className="chat-reiter" role="tablist" aria-label={t('Gespräche')}>
          {reiter.reiter.map((nr) => {
            const k = reiterSchluessel(basis, nr)
            const an = nr === reiter.aktiv
            const name = (an ? ersteFrage(nachrichten) : reiterTitel[k]) || t('Neues Gespräch')
            const punkt = an ? null : laufendRoh.has(k) ? 'arbeitet' : ungelesenRoh.has(k) ? 'fertig' : null
            const frage = zuFrage === nr
            return (
              <div key={nr} className={'chat-reiter-tab' + (an ? ' an' : '')}>
                <button type="button" role="tab" aria-selected={an} onClick={() => waehleReiter(nr)} title={name}>
                  <span className="chat-reiter-name">{name}</span>
                  {punkt && <span className={'eintrag-claude' + (punkt === 'fertig' ? ' fertig' : '')} aria-label={punkt === 'fertig' ? t('Neue Antwort von Claude') : t('Claude arbeitet')} />}
                </button>
                <button
                  type="button"
                  className={'chat-reiter-zu' + (frage ? ' frage' : '')}
                  onClick={() => void schliesseReiter(nr)}
                  aria-label={t('Gespräch schließen')}
                  title={frage ? t('Claude arbeitet hier noch: Klick stoppt und schließt') : t('Gespräch schließen (bleibt unter den früheren)')}
                >
                  {frage ? t('Stoppen?') : '✕'}
                </button>
              </div>
            )
          })}
        </div>
      )}

      <div
        className="chat-liste"
        ref={liste}
        tabIndex={-1}
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest?.('code.chat-datei')
          if (el) void dateiOeffnen((el.textContent ?? '').trim(), 'oeffnen')
        }}
        onKeyDown={(e) => {
          const el = (e.target as HTMLElement).closest?.('code.chat-datei')
          if (el && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            void dateiOeffnen((el.textContent ?? '').trim(), 'oeffnen')
          }
        }}
        onContextMenu={(e) => {
          const el = (e.target as HTMLElement).closest?.('code.chat-datei') as HTMLElement | null
          if (!el) return
          e.preventDefault()
          setDateiMenue({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 90), text: (el.textContent ?? '').trim(), ordner: el.dataset.datei === 'ordner' })
        }}
        onScroll={(e) => {
          const l = e.currentTarget
          unten.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40
        }}
      >
        <RollKontext.Provider value={roll}>
        <SchutzKontext.Provider value={schutz}>
        <AntwortKontext.Provider value={antworte}>
        {ansicht && (
          <div className="chat-ansicht">
            <span>{t('Früheres Gespräch vom {tag}, nur zum Lesen', { tag: tagVon(ansicht.zeit) })}</span>
            <button type="button" className="knopf zweit" onClick={() => setAnsicht(null)}>
              {t('Zurück')}
            </button>
          </div>
        )}
        {ansicht && <Verlauf nachrichten={ansicht.nachrichten} laeuft={false} />}
        {!ansicht && !nachrichten.length && !laeuft && (
          <div className="chat-leer">
            <p className="chat-gruss">{t('Wie kann ich helfen?')}</p>
            {vorschlaege.map((v) => (
              <button key={v} type="button" className="chat-vorschlag" onClick={() => {
                  setEingabe(v)
                  feld.current?.focus()
                }}
              >
                {v}
              </button>
            ))}
            {bezogen && frueher.length > 0 && (
              <div className="chat-frueher">
                <p className="chat-verlauf-gruppe">{t('Frühere Gespräche zu {nr}', { nr: bezug?.name ?? basis })}</p>
                {frueher.map((g) => (
                  <button key={g.id} type="button" className="chat-vorschlag" onClick={() => oeffneGespraech(g.id)} title={t('In eigenem Reiter fortsetzen')}>
                    <span>{g.titel}</span>
                    <span className="klein"> · {tagVon(g.zeit)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!ansicht && <Verlauf nachrichten={nachrichten} laeuft={laeuft} />}
        {!ansicht && teiltext && <Hereinkommend text={teiltext} />}
        {!ansicht &&
          erlaubnisse.map((e) => (
            <Erlaubnis key={e.anfrage} e={e} />
          ))}
        {!ansicht && laeuft && !teiltext && !erlaubnisse.length && <Arbeitet seit={zugStart.current} schritt={offenerSchritt ? werkzeugText(offenerSchritt.name, offenerSchritt.eingabe) : null} />}
        {anmelden && (
          <div className={'chat-anmelden' + (anmelden === 'fertig' ? ' ok' : '')}>
            <div>
              <strong>{anmelden === 'fertig' ? t('Claude ist angemeldet') : t('Claude ist nicht angemeldet')}</strong>
              <span>
                {anmelden === 'fertig'
                  ? anmeldeQuelle.current === 'antwort'
                    ? t('Schick deine Nachricht noch einmal.')
                    : t('Du kannst wieder mit Claude schreiben.')
                  : anmelden === 'laeuft'
                    ? t('Die Anmeldung ist im Browser aufgegangen. Melde dich dort mit deinem Claude-Konto an und komm dann hierher zurück; die App merkt es von selbst.')
                    : t('Der Chat braucht dein Claude-Konto; die Anmeldung fehlt oder ist abgelaufen. Sie öffnet sich im Browser.')}
              </span>
            </div>
            {anmelden === 'offen' && (
              <button
                type="button"
                className="knopf"
                onClick={async () => {
                  const ok = await api.einrichtung.claudeAnmelden()
                  if (ok) setAnmelden('laeuft')
                  else setFehler(t('Die Anmeldung ließ sich nicht starten.'))
                }}
              >
                {t('Anmelden')}
              </button>
            )}
            {anmelden === 'laeuft' && (
              <button type="button" className="link-knopf" onClick={() => void api.einrichtung.claudeAnmeldeOeffnen()}>
                {t('Seite noch einmal öffnen')}
              </button>
            )}
            {anmelden === 'fertig' && (
              <button type="button" className="link-knopf" onClick={() => setAnmelden(null)}>
                {t('Schließen')}
              </button>
            )}
          </div>
        )}
        {fehler && <p className="rohdaten-meldung">{fehler}</p>}
        {!verfuegbar && (
          <p className="rohdaten-meldung">
            {ohneLaborbuch ? t('Der Chat startet, sobald das Laborbuch eingerichtet ist (Einrichtung, Zahnrad unten links).') : t('Claude Code ist auf diesem Rechner nicht installiert. Bitte installieren (Einrichtung, Zahnrad unten links) und die App neu starten.')}
          </p>
        )}
        </AntwortKontext.Provider>
        </SchutzKontext.Provider>
        </RollKontext.Provider>
      </div>

      {dateiMenue && (
        <div className="kontext-menue chat-datei-menue" role="menu" style={{ left: dateiMenue.x, top: dateiMenue.y }}>
          <button type="button" role="menuitem" autoFocus onClick={() => void dateiOeffnen(dateiMenue.text, 'oeffnen')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 3h7v7M21 3l-9 9M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
            </svg>
            {t('Öffnen')}
          </button>
          <button type="button" role="menuitem" onClick={() => void dateiOeffnen(dateiMenue.text, 'explorer')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
            {t('Im Explorer zeigen')}
          </button>
        </div>
      )}

      <div className="chat-eingabe">
        {!!warten.length && chat && (
          <div className="chat-warten">
            {warten.map((w) => (
              <span key={w.id}>
                {t('Wartet auf Messdaten: {was}', { was: w.text })}
                <button type="button" onClick={() => void chat.wartenBeenden(gespraech, w.id)}>
                  {t('Nicht mehr warten')}
                </button>
              </span>
            ))}
          </div>
        )}
        {!!bilder.length && (
          <div className="chat-anhaenge">
            {bilder.map((b, i) => (
              <span key={i} className="chat-anhang">
                <img src={`data:${b.typ};base64,${b.base64}`} alt={t('Bild {n}', { n: i + 1 })} />
                <button type="button" aria-label={t('Bild {n} entfernen', { n: i + 1 })} onClick={() => setBilder((x) => x.filter((_y, j) => j !== i))}>
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="chat-eingabe-zeile">
        <button type="button" className="chat-plus" onClick={() => dateiFeld.current?.click()} disabled={!!ansicht} aria-label={t('Bilder anhängen')} title={t('Bilder anhängen · Strg+V')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <input
          ref={dateiFeld}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          multiple
          hidden
          onChange={(e) => {
            void bilderDazu([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        <textarea
          ref={feld}
          value={eingabe}
          rows={1}
          placeholder={ansicht ? t('Früheres Gespräch, nur zum Lesen') : laeuft ? t('Nachtrag an Claude …') : basis === EINRICHTUNG ? t('Antwort an Claude …') : bezogen && bezug ? t('Frag Claude zu {nr} …', { nr: bezug.name }) : t('Wie kann ich helfen?')}
          disabled={!!ansicht}
          aria-label={t('Nachricht an Claude')}
          onChange={(e) => setEingabe(e.target.value)}
          onKeyDown={taste}
          onPaste={einfuegen}
        />
          <button
            type="button"
            className={'chat-mikro ' + mikro}
            onClick={() => void mikroKlick()}
            disabled={!!ansicht || mikro === 'wandelt'}
            aria-label={mikro === 'nimmt' ? t('Aufnahme beenden') : t('Diktieren')}
            title={mikro === 'nimmt' ? t('Aufnahme beenden, dann wird umgewandelt') : mikro === 'wandelt' ? (mikroLaedt ? t('Lädt das Sprachmodell …') : t('Wandelt in Text um …')) : t('Diktieren (bleibt auf diesem Rechner)')}
          >
            {mikro === 'nimmt' ? (
              <>
                <span className="chat-mikro-punkt" aria-hidden="true" />
                <MikroZeit seit={mikroSeit} />
              </>
            ) : mikro === 'wandelt' ? (
              <Punkte />
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            )}
          </button>
          {laeuft && (
            <button type="button" className="chat-senden stopp" onClick={() => chat.stopp(gespraech)} aria-label={t('Stoppen')} title={t('Stoppen')}>
              <span />
            </button>
          )}
          {(!laeuft || !!eingabe.trim() || !!bilder.length) && (
            <button
              type="button"
              className="chat-senden"
              onClick={() => void senden()}
              disabled={!!ansicht || (!eingabe.trim() && !bilder.length)}
              aria-label={t('Senden')}
              title={laeuft ? t('Nachtrag senden · Enter') : t('Senden · Enter')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 5v7a3 3 0 0 1-3 3H5" />
                <path d="m9 11-4 4 4 4" />
              </svg>
            </button>
          )}
        </div>
      </div>
      <div className="chat-eingabe-fuss">
          <button
            type="button"
            className={'chat-kontext' + (bezogen ? ' an' : '')}
            onClick={() => setAllgemein((x) => !x)}
            disabled={!bezug || basis === EINRICHTUNG}
            aria-pressed={bezogen}
            title={
              basis === EINRICHTUNG
                ? t('Gespräch der Einrichtung')
                : !bezug
                ? t('Kein Eintrag offen: allgemeines Gespräch')
                : bezogen
                  ? t('Gespräch zu {nr}; Klick wechselt zum allgemeinen', { nr: bezug.name })
                  : t('Allgemeines Gespräch; Klick wechselt zu {nr}', { nr: bezug.name })
            }
          >
            {bezogen ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5M9 13h6M9 17h4" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              </svg>
            )}
            {basis === EINRICHTUNG ? t('Einrichtung') : bezogen && bezug ? bezug.name : t('Allgemein')}
            {anderesPunkt && (
              <span
                className={'eintrag-claude' + (anderesPunkt === 'fertig' ? ' fertig' : '')}
                title={anderesPunkt === 'fertig' ? t('Neue Antwort im anderen Gespräch') : t('Claude arbeitet im anderen Gespräch')}
              />
            )}
          </button>
          <ModellWahl wert={modell} kennungen={kennungen} liste={modellListe} antwort={antwort} setze={(w) => void chat.modell(w)} berechtigung={berechtigung} setzeBerechtigung={(b) => void chat.berechtigung(b)} schrift={schrift} setzeSchrift={setzeSchrift} />
          <label className="chat-denken">
            <span className="sr">{t('Nachdenken')}</span>
            {/* Regler wie in der Claude-App: runde Spur, links gefüllt, Punkte an den Stufen, großer weißer Knopf */}
            <span className="denk-regler" style={{ '--anteil': stufeNr / (DENKEN.length - 1) } as CSSProperties}>
              <span className="denk-fuellung" />
              <span className="denk-blase" aria-hidden="true">
                {t(stufe.text)}
              </span>
              {DENKEN.map((d, k) => (
                <span key={d.wert} className={'denk-punkt' + (k <= stufeNr ? ' an' : '')} style={{ '--k': k / (DENKEN.length - 1) } as CSSProperties} />
              ))}
              <input
                type="range"
                min={0}
                max={DENKEN.length - 1}
                step={1}
                value={stufeNr}
                aria-valuetext={t(stufe.text)}
                onChange={(e) => {
                  const d = DENKEN[Number(e.target.value)]
                  setDenken(d.wert)
                  void chat.denken(d.wert)
                }}
              />
            </span>
          </label>
          <span className="chat-platz" />
          <KontingentAnzeige sichtbar={sichtbar} />
        </div>
    </div>
  )
}
