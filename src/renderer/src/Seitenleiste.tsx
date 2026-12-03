import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react'

// Abgeschnittener Titel läuft beim Darüberfahren durch, bis man ihn ganz gelesen hat, und zurück (Wunsch vom
// 23.11.2026: „Beim hoovern den Schriftzug laufen lassen, damit man den ganzen Titel an der Seitenleiste lesen kann“).
// In 0.99.12 über text-indent mit Pausen in Prozent der Laufzeit: das Laufen begann erst nach etwa 2 s und zitterte
// (Rückmeldung vom 23.11.2026 mit Video; text-indent springt in ganzen Bildpunkten). Jetzt verschiebt transform den
// inneren Text als Ganzes (ohne Sprünge), nach 0,35 s gleichmäßig mit 45 px/s hin, schneller zurück, Pausen in Sekunden.
// Solange er läuft, steht das Datum nicht daneben (sonst bleiben in der schmalen Leiste etwa 70 px), auch beim
// offenen Eintrag; gemessen wird deshalb erst im nächsten Bild.
const laeufe = new WeakMap<HTMLElement, Animation>()
function titelLaufen(ev: ReactMouseEvent<HTMLElement>): void {
  const knopf = ev.currentTarget
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  knopf.classList.add('titel-laeuft')
  requestAnimationFrame(() => {
    let laeuft = false
    for (const el of knopf.querySelectorAll<HTMLElement>('.eintrag-titel')) {
      const innen = el.querySelector<HTMLElement>('.titel-text')
      const weg = el.scrollWidth - el.clientWidth
      if (!innen || weg <= 2) continue
      el.classList.add('laeuft')
      const strecke = weg + 6
      const start = 350
      const hin = (strecke / 45) * 1000
      const amEnde = 1200
      const zurueck = hin * 0.45
      const amAnfang = 900
      const ganz = start + hin + amEnde + zurueck + amAnfang
      const bei = (ms: number) => ms / ganz
      laeufe.get(innen)?.cancel()
      laeufe.set(
        innen,
        innen.animate(
          [
            { transform: 'translateX(0)', offset: 0 },
            { transform: 'translateX(0)', offset: bei(start), easing: 'linear' },
            { transform: `translateX(-${strecke}px)`, offset: bei(start + hin) },
            { transform: `translateX(-${strecke}px)`, offset: bei(start + hin + amEnde), easing: 'ease-in-out' },
            { transform: 'translateX(0)', offset: bei(start + hin + amEnde + zurueck) },
            { transform: 'translateX(0)', offset: 1 }
          ],
          { duration: ganz, iterations: Infinity }
        )
      )
      laeuft = true
    }
    if (!laeuft) knopf.classList.remove('titel-laeuft')
  })
}
function titelHalt(ev: ReactMouseEvent<HTMLElement>): void {
  ev.currentTarget.classList.remove('titel-laeuft')
  for (const el of ev.currentTarget.querySelectorAll<HTMLElement>('.eintrag-titel.laeuft')) {
    el.classList.remove('laeuft')
    const innen = el.querySelector<HTMLElement>('.titel-text')
    if (innen) {
      laeufe.get(innen)?.cancel()
      laeufe.delete(innen)
    }
  }
}
import { PlusSymbol } from './symbole'
import type { EintragKurz, Fundstelle, Projekt } from '../../shared/typen'
import { api } from './api'
import { useLaufendeGespraeche } from './chatLaufend'
import { datumDe } from './format'
import { einsetzen } from './Bearbeitbar'
import { t } from '../../shared/sprache'
import { verschiebe } from '../../shared/reihenfolge'
import { ExportMenue } from './ExportMenue'
import { TimerKnopf, TimerZeilen } from './Timer'
import { RueckmeldungKnopf } from './Rueckmeldung'
import { dunkler, punktFarbe } from './farben'
import { findeBefehle, type BefehlId } from './befehle'
import { FassungFrage } from './Fassungen'
import { ansatzVon, setzeAnsatz, useAnsatzStand } from './ansatzWahl'
import { anschlussVeraltet } from '../../shared/einrichtung'

type Props = {
  liste: EintragKurz[]
  projekte: Projekt[]
  farbeVon: (projekt: string) => string
  aktiv: string | null
  waehle: (ordner: string) => void
  neu?: () => void // fehlt, solange nicht geschrieben werden darf
  neuesProjekt?: (p: Projekt) => Promise<string | null> // gibt eine Fehlermeldung zurück oder null
  entferneProjekt?: (name: string) => Promise<string | null> // ebenso; geht nur, wenn kein Eintrag dazugehört
  projektFarbe?: (name: string, farbe: string) => Promise<string | null>
  verschieben?: (ordner: string, vor: string | null) => void // vor = null: ans Ende
  // Rechtsklick auf einen Eintrag (Wunsch vom 25.10.2026); geben eine Fehlermeldung zurück oder null
  anpinnen?: (ordner: string, an: boolean) => Promise<string | null>
  titelAendern?: (ordner: string, titel: string) => Promise<string | null>
  projektSetzen?: (ordner: string, projekt: string) => Promise<string | null>
  kopieren?: (e: EintragKurz) => void
  loeschen?: (ordner: string) => Promise<string | null> // in den Papierkorb
  ansatzLoeschen?: (ordner: string, ansatzId: string) => void // öffnet die Rückfrage (AnsatzLoeschen.tsx)
  ordneProjekte?: (namen: string[]) => Promise<string | null>
  einrichtung?: () => void // Zahnrad unten: Einrichtung öffnen
  modus: 'laborbuch' | 'notizbuch' | 'uebersicht'
  setzeModus: (m: 'laborbuch' | 'notizbuch' | 'uebersicht') => void
  // Beziehungen zwischen Einträgen aus dem Stammbaum (von → nach): für „Stammbaum für … anzeigen“ per Rechtsklick
  beziehungen?: [string, string][]
}

// Vorschläge für die Farbe eines neuen Projekts, gut unterscheidbar von Lila, Dunkelblau und Orange
const FARBEN = ['#1F6F78', '#2E7D32', '#B23A48', '#6B5B95', '#8D6E63', '#00838F']

function ProjektFormular({ anlegen, schliessen, vergeben }: { anlegen: (p: Projekt) => Promise<string | null>; schliessen: () => void; vergeben: string[] }) {
  const [name, setName] = useState('')
  const [farbe, setFarbe] = useState(FARBEN.find((f) => !vergeben.includes(f.toLowerCase())) ?? FARBEN[0])
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const absenden = async (e: FormEvent) => {
    e.preventDefault()
    setLaeuft(true)
    const f = await anlegen({ name: name.trim(), farbe })
    setLaeuft(false)
    if (f) setFehler(f)
    else schliessen()
  }
  return (
    <form className="projekt-formular" onSubmit={absenden} onKeyDown={(e) => e.key === 'Escape' && schliessen()}>
      <input type="color" value={farbe} onChange={(e) => setFarbe(e.target.value)} aria-label={t('Farbe des Projekts')} />
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name des Projekts')} aria-label={t('Name des Projekts')} maxLength={40} required autoFocus />
      <button type="submit" disabled={laeuft || !name.trim()}>
        {t('Anlegen')}
      </button>
      <button type="button" onClick={schliessen} aria-label={t('Abbrechen')}>
        ✕
      </button>
      {fehler && <p className="fehler-text">{fehler}</p>}
    </form>
  )
}

// Fundstelle der Volltextsuche unter dem Titel, das Gesuchte hervorgehoben
function Fund({ f }: { f: Fundstelle }) {
  const [a, b] = f.markiert
  return (
    <span className="eintrag-fund" title={`${f.wo}: ${f.ausschnitt}`}>
      <span className="fund-wo">{f.wo}:</span> {f.ausschnitt.slice(0, a)}
      <mark>{f.ausschnitt.slice(a, b)}</mark>
      {f.ausschnitt.slice(b)}
    </span>
  )
}

// so viele Einträge zeigt ein Projektordner, bevor „Alle anzeigen“ kommt (wie die Projekte in der Claude-App)
const KURZ = 8
const ZU_SPEICHER = 'laborbuch.ordner.zu'

function gemerktZu(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(ZU_SPEICHER) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

// Ordner wie in der Vorlage: Rückwand mit Reiter dunkler, ein Blatt darin, Vorderseite einfarbig in der Projektfarbe
// (die schräg dunklere Hälfte ist seit 28.10.2026 weg, Wunsch)
const VORNE = 'M1.1 8c0-.7.5-1.2 1.2-1.2h4.6c.4 0 .7-.1 1-.4l.6-.6c.3-.3.6-.4 1-.4h8.2c.7 0 1.2.6 1.2 1.3l-.7 7.5c-.1.7-.7 1.3-1.4 1.3H3.2c-.7 0-1.3-.6-1.4-1.3z'
function OrdnerSymbol({ farbe }: { farbe: string }) {
  return (
    <svg className="ordner-symbol" width="19" height="16" viewBox="0 0 20 17" aria-hidden="true">
      <path d="M1.5 2.6c0-.9.7-1.6 1.6-1.6h3.8c.4 0 .8.2 1.1.5l1.1 1.1h7.8c.9 0 1.6.7 1.6 1.6v9.3H1.5z" fill={dunkler(farbe, 0.2)} />
      <path d="M3.4 4.4c0-.4.3-.8.8-.8h9.9l1.9 1.9v6.5H3.4z" fill="#eef2f6" />
      <path d="M14.1 3.6v1.3c0 .4.3.6.6.6h1.3z" fill="#cfd6de" />
      <path d={VORNE} fill={farbe} />
    </svg>
  )
}

const PinSymbol = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 17v5" />
    <path d="M9 10.8V4h6v6.8l3 3.2v1H6v-1z" />
  </svg>
)

export function Seitenleiste(props: Props) {
  const { liste, projekte, farbeVon, aktiv, waehle, neu, neuesProjekt, entferneProjekt, projektFarbe, verschieben, einrichtung, setzeModus } = props
  const { anpinnen, titelAendern, projektSetzen, kopieren, loeschen, ansatzLoeschen, ordneProjekte, beziehungen } = props
  const [suche, setSuche] = useState('')
  const [sucheOffen, setSucheOffen] = useState(false)
  const sucheZeigen = sucheOffen || !!suche
  const suchFeld = useRef<HTMLInputElement>(null)
  // Fokus ins Suchfeld, sobald es gezeichnet ist (Durchsicht vom 17.11.2026: aus der Beschreibung heraus blieb der
  // Cursor im Text, und der Suchbegriff wurde dort hineingetippt und gespeichert). Vorher den Fokus aus dem Text nehmen.
  const fokusWunsch = useRef(false)
  const oeffneSuche = () => {
    const aktiv = document.activeElement as HTMLElement | null
    if (aktiv && aktiv !== suchFeld.current) aktiv.blur()
    fokusWunsch.current = true
    setSucheOffen(true)
    if (suchFeld.current) {
      fokusWunsch.current = false
      suchFeld.current.focus()
      suchFeld.current.select()
    }
  }
  useLayoutEffect(() => {
    if (!fokusWunsch.current || !sucheZeigen || !suchFeld.current) return
    fokusWunsch.current = false
    suchFeld.current.focus()
    suchFeld.current.select()
  }, [sucheZeigen])
  // Strg+K (App.tsx) schickt laborbuch:suchen
  const oeffneSucheRef = useRef(oeffneSuche)
  oeffneSucheRef.current = oeffneSuche
  useEffect(() => {
    const auf = () => oeffneSucheRef.current()
    window.addEventListener('laborbuch:suchen', auf)
    return () => window.removeEventListener('laborbuch:suchen', auf)
  }, [])
  useAnsatzStand() // neu zeichnen, wenn ein anderer Ansatz gewählt wird
  const { laufend, ungelesen } = useLaufendeGespraeche() // Claude arbeitet im Gespräch dieses Eintrags bzw. ist fertig, noch nicht gelesen
  const [funde, setFunde] = useState<Map<string, Fundstelle>>(new Map())
  const listeRef = useRef<HTMLElement>(null)
  // Projektordner: zugeklappte (pro Rechner gemerkt) und solche, die alle Einträge zeigen
  const [zu, setZu] = useState<Set<string>>(gemerktZu)
  const [alleZeigen, setAlleZeigen] = useState<Set<string>>(new Set())
  // verwandte Reaktionen unter einem Eintrag (Rechtsklick „Stammbaum für … anzeigen“, Rückmeldung vom 07.11.2026)
  const [verwandtVon, setVerwandtVon] = useState<string | null>(null)
  const klappe = (name: string) =>
    setZu((z) => {
      const neu = new Set(z)
      if (neu.has(name)) neu.delete(name)
      else neu.add(name)
      try {
        localStorage.setItem(ZU_SPEICHER, JSON.stringify([...neu]))
      } catch {
        /* nur nicht gemerkt */
      }
      return neu
    })

  // Volltext: ab zwei Zeichen auch Stoffe, CAS, Produkte und Text der Einträge (kurz nach dem letzten Tippen)
  useEffect(() => {
    const q = suche.trim()
    if (q.length < 2) {
      setFunde(new Map())
      return
    }
    let ab = false
    const uhr = setTimeout(() => {
      api
        .volltext(q)
        .then((f) => !ab && setFunde(new Map(f.map((x) => [x.ordner, x]))))
        .catch(() => !ab && setFunde(new Map()))
    }, 150)
    return () => {
      ab = true
      clearTimeout(uhr)
    }
  }, [suche, liste])
  const [projektNeu, setProjektNeu] = useState(false)
  const [projektWeg, setProjektWeg] = useState<{ name: string; fehler?: string } | null>(null)
  const zuProjekt = projektWeg ? liste.filter((e) => e.projekt === projektWeg.name) : []
  const projektEntfernen = async (name: string) => {
    const f = await entferneProjekt?.(name)
    if (f) return setProjektWeg({ name, fehler: f })
    setProjektWeg(null)
  }
  const [zieht, setZieht] = useState<string | null>(null)
  const [ziel, setZiel] = useState<{ ordner: string; unten: boolean } | null>(null)
  // Projekte per Ziehen ordnen (Wunsch)
  const [projektZieht, setProjektZieht] = useState<string | null>(null)
  const [projektZiel, setProjektZiel] = useState<{ name: string; unten: boolean } | null>(null)
  const ordnenBar = (name: string) => !!ordneProjekte && !!name && projekte.some((p) => p.name === name)
  const ordneUm = async (name: string, z: { name: string; unten: boolean }) => {
    if (!ordneProjekte || name === z.name) return
    const namen = projekte.map((p) => p.name).filter((n) => n !== name)
    const i = namen.indexOf(z.name)
    if (i < 0) return
    namen.splice(z.unten ? i + 1 : i, 0, name)
    if (namen.join('\n') === projekte.map((p) => p.name).join('\n')) return
    const f = await ordneProjekte(namen)
    if (f) setHinweis(f)
  }
  // Rechtsklick-Menü eines Eintrags, Umbenennen in der Liste, Nachfrage vor dem Löschen, Fehlermeldungen
  const [menue, setMenue] = useState<{ e: EintragKurz; x: number; y: number; projekte: boolean } | null>(null)
  // Rechtsklick auf einen Ansatz unter dem Eintrag (Rückmeldung vom 09.11.2026: Rechtsklick, Löschen, Bestätigung)
  const [ansatzMenue, setAnsatzMenue] = useState<{ ordner: string; id: string; index: number; name: string; x: number; y: number } | null>(null)
  const [umbenennen, setUmbenennen] = useState<string | null>(null)
  const [loeschFrage, setLoeschFrage] = useState<EintragKurz | null>(null)
  const [fassungVon, setFassungVon] = useState<EintragKurz | null>(null)
  const [hinweis, setHinweis] = useState<string | null>(null)
  const mitMenue = !!(anpinnen || titelAendern || projektSetzen || kopieren || loeschen || beziehungen)
  const tue = async (p: Promise<string | null> | undefined) => {
    const f = await p
    if (f) setHinweis(f)
  }
  useEffect(() => {
    if (!menue && !ansatzMenue) return
    const zu = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return
      if (ev.type === 'mousedown' && (ev.target as HTMLElement | null)?.closest?.('.kontext-menue')) return
      setMenue(null)
      setAnsatzMenue(null)
    }
    window.addEventListener('mousedown', zu)
    window.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    window.addEventListener('resize', zu)
    listeRef.current?.addEventListener('scroll', zu)
    const l = listeRef.current
    return () => {
      window.removeEventListener('mousedown', zu)
      window.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
      window.removeEventListener('resize', zu)
      l?.removeEventListener('scroll', zu)
    }
  }, [menue, ansatzMenue])

  // Sortieren per Ziehen (oder Alt+Pfeil): Ziel ist immer eine Stelle in der ganzen Liste, auch wenn gefiltert ist,
  // nämlich vor dem Zieleintrag oder vor dessen Nachfolger
  const setzeUm = (ordner: string, z: { ordner: string; unten: boolean }) => {
    if (!verschieben) return
    const ordnung = liste.map((e) => e.ordner)
    const vor = z.unten ? (ordnung[ordnung.indexOf(z.ordner) + 1] ?? null) : z.ordner
    if (verschiebe(ordnung, ordner, vor).join('\n') !== ordnung.join('\n')) verschieben(ordner, vor)
  }
  const ziehenEnde = () => {
    setZieht(null)
    setZiel(null)
  }

  const sucht = suche.trim().length > 0
  const treffer = useMemo(() => {
    const q = suche.trim().toLowerCase()
    return liste.filter((e) => !q || `${e.nr} ${e.titel}`.toLowerCase().includes(q) || funde.has(e.ordner))
  }, [liste, suche, funde])
  const titelPasst = (e: EintragKurz) => `${e.nr} ${e.titel}`.toLowerCase().includes(suche.trim().toLowerCase())

  // Ordner in der Reihenfolge der Projekte, dazu Projektnamen aus Einträgen, die es in der Liste nicht gibt, und
  // „Ohne Projekt“; je Ordner die Einträge in der Reihenfolge der Liste
  const ordner = useMemo(() => {
    const namen = [...projekte.map((p) => p.name)]
    for (const e of liste) if (e.projekt && !namen.includes(e.projekt)) namen.push(e.projekt)
    const gruppen = namen.map((name) => ({ name, eintraege: treffer.filter((e) => e.projekt === name && !e.angepinnt), alle: liste.filter((e) => e.projekt === name).length }))
    const ohne = treffer.filter((e) => !e.projekt && !e.angepinnt)
    if (liste.some((e) => !e.projekt)) gruppen.push({ name: '', eintraege: ohne, alle: liste.filter((e) => !e.projekt).length })
    return gruppen
  }, [projekte, liste, treffer])
  // was gerade zu sehen ist, in der Reihenfolge am Bildschirm (für Pfeiltasten und Export)
  const gezeigt = (g: { name: string; eintraege: EintragKurz[] }) => {
    if (sucht) return g.eintraege
    if (zu.has(g.name)) return g.eintraege.filter((e) => e.ordner === aktiv)
    if (alleZeigen.has(g.name) || g.eintraege.length <= KURZ + 1) return g.eintraege
    const kurz = g.eintraege.slice(0, KURZ)
    const a = g.eintraege.find((e) => e.ordner === aktiv)
    return a && !kurz.includes(a) ? [...kurz, a] : kurz
  }
  // verwandte Reaktionen eines Eintrags: Vorstufen (stellen her, was er einsetzt, auch über mehrere Schritte) und
  // Folgestufen (setzen ein, was er herstellt), je nach Abstand; Reaktionen aus allen Projekten. Dazu weitere: zwei
  // Schritte entfernt, aber weder Vor- noch Folgestufe, z. B. ein wiederholter Ansatz aus derselben Vorstufe oder eine
  // andere Reaktion, die dasselbe Produkt einsetzt
  type Verwandt = { nr: string; schritte: number }
  const verwandte = (nr: string): { vor: Verwandt[]; nach: Verwandt[]; weitere: Verwandt[] } => {
    const sammle = (richtung: 'vor' | 'nach') => {
      const aus = new Map<string, number>()
      let ebene = [nr]
      for (let schritt = 1; ebene.length && schritt < 30; schritt++) {
        const naechste: string[] = []
        for (const x of ebene)
          for (const [a, b] of beziehungen ?? []) {
            const y = richtung === 'vor' ? (b === x ? a : null) : a === x ? b : null
            if (y && y !== nr && !aus.has(y)) {
              aus.set(y, schritt)
              naechste.push(y)
            }
          }
        ebene = naechste
      }
      return [...aus].map(([n, schritte]) => ({ nr: n, schritte })).sort((p, q) => p.schritte - q.schritte || p.nr.localeCompare(q.nr, 'de', { numeric: true }))
    }
    const vor = sammle('vor')
    const nach = sammle('nach')
    const bekannt = new Set([nr, ...vor.map((x) => x.nr), ...nach.map((x) => x.nr)])
    const nachbarn = (x: string) => (beziehungen ?? []).flatMap(([a, b]) => (a === x ? [b] : b === x ? [a] : []))
    const weitere = [...new Set(nachbarn(nr).flatMap(nachbarn))]
      .filter((x) => !bekannt.has(x))
      .sort((p, q) => p.localeCompare(q, 'de', { numeric: true }))
      .map((x) => ({ nr: x, schritte: 2 }))
    return { vor, nach, weitere }
  }
  const nachNr = useMemo(() => new Map(liste.map((e) => [e.nr, e])), [liste])
  const verwandtListe = (e: EintragKurz) => {
    const { vor, nach, weitere } = verwandte(e.nr)
    const zeile = (x: Verwandt, richtung: string) => {
      const ziel = nachNr.get(x.nr)
      return (
        <button key={richtung + x.nr} type="button" className={'verwandt-zeile' + (ziel?.ordner === aktiv ? ' aktiv' : '')} disabled={!ziel} onClick={() => ziel && waehle(ziel.ordner)} title={ziel ? `${x.nr} ${ziel.titel}` : x.nr}>
          <span className="verwandt-nr">{x.nr}</span>
          <span className="verwandt-titel">{ziel?.titel || ''}</span>
          {x.schritte > 1 && richtung !== 'weitere' && <span className="verwandt-schritte">{t('{n} Schritte', { n: x.schritte })}</span>}
        </button>
      )
    }
    return (
      <div key={'verwandt-' + e.ordner} className="verwandt" role="group" aria-label={t('Verwandte Reaktionen von {nr}', { nr: e.nr })}>
        <div className="verwandt-kopf">
          <span>{t('Stammbaum von {nr}', { nr: e.nr })}</span>
          <button type="button" className="verwandt-zu" onClick={() => setVerwandtVon(null)} aria-label={t('Schließen')} title={t('Schließen')}>
            ✕
          </button>
        </div>
        {!vor.length && !nach.length && !weitere.length && <p className="verwandt-leer">{t('Keine verwandten Reaktionen gefunden.')}</p>}
        {/* je Gruppe ein kleiner Zweig wie die Ordner der Leiste: feine Linie, hohle Punkte vor den Nummern (Rückmeldung vom
            08.11.2026: „genauso fein wie der andere Strich links … kleine Kreischen vor den Probennummern“) */}
        {(
          [
            ['nach', t('Folgestufen'), nach, undefined],
            ['vor', t('Vorstufen'), vor, undefined],
            ['weitere', t('Weitere verwandte'), weitere, t('Gleiche Vorstufe oder gleiches Produkt eingesetzt, z. B. ein wiederholter Ansatz')]
          ] as const
        ).map(([richtung, titel, liste, tipp]) =>
          liste.length ? (
            <div key={richtung} className="verwandt-block">
              <div className="verwandt-gruppe" title={tipp}>
                {titel} <span className="verwandt-zahl">{liste.length}</span>
              </div>
              <div className="verwandt-zweig">{liste.map((x) => zeile(x, richtung))}</div>
            </div>
          ) : null
        )}
      </div>
    )
  }
  const angepinnt = treffer.filter((e) => e.angepinnt)
  const sichtbar = [...angepinnt, ...ordner.flatMap((g) => gezeigt(g))]

  // Pfeiltasten in der Liste wählen den nächsten Eintrag (wie im Explorer)
  const gehe = (i: number) => {
    const e = sichtbar[i]
    if (!e) return
    waehle(e.ordner)
    requestAnimationFrame(() => listeRef.current?.querySelectorAll<HTMLButtonElement>('button.eintrag')[i]?.focus())
  }
  // der geöffnete Eintrag ist in der Liste zu sehen (auch beim Start, wenn er weiter unten in einem Ordner steht)
  useEffect(() => {
    requestAnimationFrame(() => listeRef.current?.querySelector('button.eintrag.aktiv')?.scrollIntoView({ block: 'nearest' }))
  }, [aktiv])

  // ein Eintrag in der Liste (auch unter „Angepinnt“); beim Umbenennen ein Eingabefeld an seiner Stelle
  const eintragKnopf = (e: EintragKurz) => {
    const i = sichtbar.indexOf(e)
    if (umbenennen === e.ordner)
      return (
        <div key={e.ordner} className="eintrag umbenennen">
          <span className="eintrag-nr">{e.nr}</span>
          <input
            defaultValue={e.titel}
            autoFocus
            onFocus={(ev) => ev.currentTarget.select()}
            aria-label={t('Kurzbezeichnung von {nr}', { nr: e.nr })}
            maxLength={200}
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') setUmbenennen(null)
              else if (ev.key === 'Enter') ev.currentTarget.blur()
            }}
            onBlur={(ev) => {
              const neu = ev.currentTarget.value.trim()
              setUmbenennen(null)
              if (neu !== e.titel.trim()) void tue(titelAendern?.(e.ordner, neu))
            }}
          />
        </div>
      )
    return (
      <button
        key={e.ordner}
        type="button"
        className={
          'eintrag' +
          (e.ordner === aktiv ? ' aktiv' : '') +
          (e.ordner === zieht ? ' zieht' : '') +
          (ziel?.ordner === e.ordner && zieht !== e.ordner ? (ziel.unten ? ' ziel-unten' : ' ziel-oben') : '')
        }
        aria-current={e.ordner === aktiv}
        title={verschieben && !e.angepinnt ? t('Ziehen zum Sortieren, Rechtsklick für mehr · Alt+↑/↓') : mitMenue ? t('Rechtsklick für mehr') : undefined}
        onClick={() => waehle(e.ordner)}
        onMouseEnter={titelLaufen}
        onMouseLeave={titelHalt}
        onContextMenu={(ev: ReactMouseEvent) => {
          if (!mitMenue) return
          ev.preventDefault()
          setAnsatzMenue(null)
          setMenue({ e, x: ev.clientX, y: ev.clientY, projekte: false })
        }}
        draggable={!!verschieben && !e.angepinnt}
        onDragStart={(ev) => {
          setZieht(e.ordner)
          ev.dataTransfer.effectAllowed = 'move'
          ev.dataTransfer.setData('text/plain', e.nr)
        }}
        onDragOver={(ev) => {
          if (!zieht) return
          ev.preventDefault()
          const r = ev.currentTarget.getBoundingClientRect()
          setZiel({ ordner: e.ordner, unten: ev.clientY > r.top + r.height / 2 })
        }}
        onDrop={(ev) => {
          ev.preventDefault()
          if (zieht && ziel) setzeUm(zieht, ziel)
          ziehenEnde()
        }}
        onDragEnd={ziehenEnde}
        onKeyDown={(ev) => {
          if (!ev.altKey && !ev.ctrlKey && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
            ev.preventDefault()
            gehe(i + (ev.key === 'ArrowDown' ? 1 : -1))
            return
          }
          if (!ev.altKey || !verschieben) return
          if (ev.key === 'ArrowUp' && sichtbar[i - 1]) setzeUm(e.ordner, { ordner: sichtbar[i - 1].ordner, unten: false })
          else if (ev.key === 'ArrowDown' && sichtbar[i + 1]) setzeUm(e.ordner, { ordner: sichtbar[i + 1].ordner, unten: true })
          else return
          ev.preventDefault()
        }}
      >
        <span className="eintrag-text">
          <span className="eintrag-zeile">
            {e.angepinnt && <span className="punkt" style={{ background: e.projekt ? punktFarbe(farbeVon(e.projekt)) : '#9aa3ad' }} />}
            <span className="eintrag-nr">{e.nr}</span>
            {laufend.has(e.ordner) ? (
              <span className="eintrag-claude" title={t('Claude arbeitet im Gespräch zu diesem Eintrag')} aria-label={t('Claude arbeitet')} />
            ) : (
              ungelesen.has(e.ordner) && <span className="eintrag-claude fertig" title={t('Claude hat geantwortet, noch nicht gelesen')} aria-label={t('Neue Antwort von Claude')} />
            )}
            {e.konflikt && (
              <span className="eintrag-konflikt" title={t('Konfliktkopie: Zwei Rechner haben gleichzeitig geändert.')}>
                ⚠
              </span>
            )}
            <span className="eintrag-datum">{datumDe(e.datum)}</span>
          </span>
          <span className="eintrag-titel">
            <span className="titel-text">{e.titel || t('Ohne Kurzbezeichnung')}</span>
          </span>
          {funde.has(e.ordner) && !titelPasst(e) && <Fund f={funde.get(e.ordner)!} />}
        </span>
      </button>
    )
  }

  // Ansätze eines Eintrags als Unterpunkte („ST201 A“, „ST201 B“), sobald es mehr als einen gibt; ein Klick öffnet den
  // Eintrag mit diesem Ansatz (ansatzWahl.ts, Rückmeldung vom 09.11.2026). Nur beim geöffneten Eintrag (Rückmeldung vom 09.11.2026:
  // „Die sollten erst ausklappen, wenn man auf den Versuch geht. sonst sind sie nicht sichtbar“)
  const ansatzPunkte = (e: EintragKurz) =>
    (aktiv === e.ordner ? (e.ansaetze ?? []) : []).map((x, i) => {
      const an = aktiv === e.ordner && ansatzVon(e.ordner) === i
      // Nummer des Ansatzes wie im Kopf des Eintrags: die eigene (z. B. ST201_1), sonst Nummer und Buchstabe mit
      // Leerzeichen wie im Banner („ST201 A“, Wunsch vom 23.11.2026: in der Seitenleiste wie im Titel)
      const nummer = x.nummer || `${e.nr} ${x.id}`
      return (
        <button
          key={`${e.ordner}|${x.id}`}
          type="button"
          className={'eintrag eintrag-ansatz' + (an ? ' aktiv' : '')}
          onMouseEnter={titelLaufen}
          onMouseLeave={titelHalt}
          onClick={() => {
            setzeAnsatz(e.ordner, i)
            waehle(e.ordner)
          }}
          onContextMenu={
            ansatzLoeschen
              ? (ev) => {
                  ev.preventDefault()
                  setMenue(null)
                  setAnsatzMenue({ ordner: e.ordner, id: x.id, index: i, name: nummer, x: ev.clientX, y: ev.clientY })
                }
              : undefined
          }
          title={[nummer, x.name, x.titel].filter(Boolean).join(' · ')}
        >
          <span className="eintrag-text">
            <span className="eintrag-nr">{nummer}</span>
            {(x.titel || x.name) && (
              <span className="eintrag-titel">
                <span className="titel-text">{x.titel || x.name}</span>
              </span>
            )}
          </span>
        </button>
      )
    })

  // Befehle in der Suche (P9, zum Ausprobieren): über den Einträgen, Enter führt den ersten aus, wenn kein Eintrag passt
  const befehle = findeBefehle(suche, (id) => (id === 'neu' ? !!neu : id === 'einrichtung' ? !!einrichtung : true))
  const fuehreAus = (id: BefehlId) => {
    setSuche('')
    if (id === 'neu') neu?.()
    else if (id === 'laborbuch') setzeModus('laborbuch')
    else if (id === 'notizbuch') setzeModus('notizbuch')
    else if (id === 'uebersicht') setzeModus('uebersicht')
    else if (id === 'einrichtung') einrichtung?.()
    else if (id === 'export') requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.links-fuss .ppt-export .ppt-knopf')?.click())
    else if (id === 'timer') requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.links-fuss button[aria-label="' + t('Timer') + '"]')?.click())
  }

  return (
    <aside className="links" aria-label={t('Laborbuch-Einträge')}>
      {/* Umschalter Laborbuch/Übersicht steht seit 09.11.2026 in der Kopfleiste; hier oben zwei Zeilen wie „Neu“ und
          „Suchen“ in der Claude-App, mit dem Tastenkürzel rechts (Variante C aus dem Nebengespräch) */}
      <div className="links-kopf">
        <button className="neu" type="button" disabled={!neu} onClick={neu} title={neu ? t('Neuer Eintrag · Strg+N') : t('Laborbuch nicht gefunden, die App kann nicht schreiben')}>
          <PlusSymbol />
          <span className="zeile-text">{t('Neuer Eintrag')}</span>
          <kbd className="zeile-taste">{t('Strg+N')}</kbd>
        </button>
        {/* „Suchen“ klappt darunter das Suchfeld auf, sonst ist es nicht zu sehen (Rückmeldung vom 09.11.2026: „Sobald man auf
            Suchen klickt, klappt darunter eine Suchzeile auf, die man sonst nicht sieht“); Strg+K ebenso */}
        <button type="button" className={'such-zeile' + (sucheZeigen ? ' an' : '')} aria-expanded={sucheZeigen} onClick={() => (sucheZeigen && !suche ? setSucheOffen(false) : oeffneSuche())} title={t('Suchen (Strg+K): Nummer, Stoff, Text …')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="M20 20l-4.5-4.5" />
          </svg>
          <span className="zeile-text">{t('Suchen')}</span>
          <kbd className="zeile-taste">{t('Strg+K')}</kbd>
        </button>
        {sucheZeigen && (
        <label className="suche">
          <span className="sr">{t('Einträge durchsuchen')}</span>
          <input
            ref={suchFeld}
            type="search"
            placeholder={t('Nummer, Stoff, Text …')}
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            onBlur={() => !suche && setSucheOffen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSuche('')
                setSucheOffen(false)
              } else if (e.key === 'Enter' && befehle.length && !sichtbar.length) {
                e.preventDefault()
                fuehreAus(befehle[0].id)
              } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
                e.preventDefault()
                gehe(0)
              }
            }}
          />
        </label>
        )}
        {projektWeg && (
          <div className="projekt-frage" role="alertdialog" aria-label={t('Projekt entfernen')} onKeyDown={(e) => e.key === 'Escape' && setProjektWeg(null)}>
            {projektWeg.fehler || zuProjekt.length ? (
              <>
                <p>
                  {projektWeg.fehler ??
                    (zuProjekt.length === 1
                      ? t('Zu {projekt} gehört noch ein Eintrag ({nummern}). Erst einem anderen Projekt zuordnen, dann lässt es sich entfernen.', { projekt: projektWeg.name, nummern: zuProjekt[0].nr })
                      : t('Zu {projekt} gehören noch {n} Einträge ({nummern}). Erst einem anderen Projekt zuordnen, dann lässt es sich entfernen.', {
                          projekt: projektWeg.name,
                          n: zuProjekt.length,
                          nummern:
                            zuProjekt
                              .slice(0, 5)
                              .map((e) => e.nr)
                              .join(', ') + (zuProjekt.length > 5 ? ' …' : '')
                        }))}
                </p>
                <button type="button" onClick={() => setProjektWeg(null)} autoFocus>
                  OK
                </button>
              </>
            ) : (
              <>
                <p>{einsetzen(t('Projekt {name} entfernen? Es gehört kein Eintrag dazu.'), { name: <strong>{projektWeg.name}</strong> })}</p>
                <button type="button" className="gefahr" onClick={() => projektEntfernen(projektWeg.name)}>
                  {t('Entfernen')}
                </button>
                <button type="button" onClick={() => setProjektWeg(null)} autoFocus>
                  {t('Abbrechen')}
                </button>
              </>
            )}
          </div>
        )}
        {fassungVon && <FassungFrage key={fassungVon.ordner} eintrag={fassungVon} schliessen={() => setFassungVon(null)} />}
        {loeschFrage && (
          <div className="projekt-frage" role="alertdialog" aria-label={t('Eintrag löschen')} onKeyDown={(e) => e.key === 'Escape' && setLoeschFrage(null)}>
            <p>
              {einsetzen(t('{nr} löschen? Der Eintrag kommt mit allen Dateien in den Papierkorb ({ordner}) und lässt sich von dort zurückholen. Messdaten im Rohdaten-Ordner bleiben, wo sie sind.'), {
                nr: <strong>{loeschFrage.nr}</strong>,
                ordner: <code>Laborbuch\_Papierkorb</code>
              })}
            </p>
            <button
              type="button"
              className="gefahr"
              onClick={() => {
                const o = loeschFrage.ordner
                setLoeschFrage(null)
                void tue(loeschen?.(o))
              }}
            >
              {t('Löschen')}
            </button>
            <button type="button" onClick={() => setLoeschFrage(null)} autoFocus>
              {t('Abbrechen')}
            </button>
          </div>
        )}
        {hinweis && (
          <div className="projekt-frage" role="alertdialog" aria-label={t('Hinweis')} onKeyDown={(e) => e.key === 'Escape' && setHinweis(null)}>
            <p>{hinweis}</p>
            <button type="button" onClick={() => setHinweis(null)} autoFocus>
              OK
            </button>
          </div>
        )}
        {neuesProjekt && projektNeu && (
          <ProjektFormular anlegen={neuesProjekt} schliessen={() => setProjektNeu(false)} vergeben={projekte.map((p) => p.farbe.toLowerCase())} />
        )}
      </div>
      <nav className="liste" ref={listeRef}>
        {befehle.length > 0 && (
          <section className="befehle" aria-label={t('Befehle')}>
            {befehle.map((b) => (
              <button key={b.id} type="button" className="befehl" onClick={() => fuehreAus(b.id)}>
                <span className="befehl-pfeil" aria-hidden="true">›</span>
                {t(b.name)}
              </button>
            ))}
          </section>
        )}
        {angepinnt.length > 0 && (
          <section className="ordner angepinnt-bereich" aria-label={t('Angepinnt')}>
            <div className="ordner-kopf angepinnt-kopf">
              <PinSymbol />
              <span className="ordner-name">{t('Angepinnt')}</span>
            </div>
            {angepinnt.map((e) => [eintragKnopf(e), ...ansatzPunkte(e)])}
          </section>
        )}
        {ordner.map((g) => {
          if (sucht && !g.eintraege.length) return null
          const offen = sucht || !zu.has(g.name)
          const farbe = g.name ? punktFarbe(farbeVon(g.name)) : '#9aa3ad'
          const zeigen = gezeigt(g)
          const mehr = !sucht && offen && !alleZeigen.has(g.name) && g.eintraege.length > zeigen.length
          // Claude arbeitet oder hat geantwortet in einem Eintrag, der zugeklappt bzw. unter „Alle anzeigen“ steckt
          const versteckt = g.eintraege.filter((e) => !zeigen.includes(e))
          const claudeVerdeckt = versteckt.some((e) => laufend.has(e.ordner)) ? 'arbeitet' : versteckt.some((e) => ungelesen.has(e.ordner)) ? 'fertig' : null
          return (
            <section key={g.name || '(ohne)'} className="ordner" style={{ '--ordner-farbe': farbe } as CSSProperties}>
              <div
                className={
                  'ordner-kopf' +
                  (offen ? ' offen' : '') +
                  (projektZieht === g.name ? ' zieht' : '') +
                  (projektZiel?.name === g.name && projektZieht !== g.name ? (projektZiel.unten ? ' ziel-unten' : ' ziel-oben') : '')
                }
                draggable={ordnenBar(g.name) && !sucht}
                onDragStart={(ev) => {
                  if (!ordnenBar(g.name) || sucht) return
                  setProjektZieht(g.name)
                  ev.dataTransfer.effectAllowed = 'move'
                  ev.dataTransfer.setData('text/plain', g.name)
                }}
                onDragOver={(ev) => {
                  if (!projektZieht || !ordnenBar(g.name)) return
                  ev.preventDefault()
                  const r = ev.currentTarget.getBoundingClientRect()
                  setProjektZiel({ name: g.name, unten: ev.clientY > r.top + r.height / 2 })
                }}
                onDrop={(ev) => {
                  ev.preventDefault()
                  if (projektZieht && projektZiel) void ordneUm(projektZieht, projektZiel)
                  setProjektZieht(null)
                  setProjektZiel(null)
                }}
                onDragEnd={() => {
                  setProjektZieht(null)
                  setProjektZiel(null)
                }}
                title={ordnenBar(g.name) && !sucht ? t('Ziehen: Projekte sortieren') : undefined}
              >
                <button type="button" className="ordner-knopf" aria-expanded={offen} onClick={() => klappe(g.name)} title={offen ? t('Zuklappen') : t('Aufklappen')}>
                  <svg className="ordner-pfeil" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                  <OrdnerSymbol farbe={farbe} />
                  <span className="ordner-name">{g.name || t('Ohne Projekt')}</span>
                  {claudeVerdeckt && (
                    <span
                      className={'eintrag-claude' + (claudeVerdeckt === 'fertig' ? ' fertig' : '')}
                      title={claudeVerdeckt === 'fertig' ? t('Claude hat geantwortet, noch nicht gelesen') : t('Claude arbeitet im Gespräch zu einem Eintrag hier')}
                    />
                  )}
                  <span className="ordner-zahl">{sucht ? t('{n} von {m}', { n: g.eintraege.length, m: g.alle }) : g.alle}</span>
                </button>
                {projektFarbe && g.name && (
                  <label className="ordner-farbe" title={t('Farbe von {projekt} ändern', { projekt: g.name })} style={{ background: farbe }}>
                    <input
                      type="color"
                      defaultValue={farbeVon(g.name)}
                      aria-label={t('Farbe von {projekt}', { projekt: g.name })}
                      ref={(el) => {
                        // erst beim Schließen der Farbauswahl speichern (React-onChange käme bei jeder Bewegung)
                        if (el && !el.dataset.hoert) {
                          el.dataset.hoert = '1'
                          el.addEventListener('change', async () => {
                            const f = await projektFarbe(g.name, el.value)
                            if (f) setProjektWeg({ name: g.name, fehler: f })
                          })
                        }
                      }}
                    />
                  </label>
                )}
                {entferneProjekt && g.name && (
                  <button type="button" className="ordner-weg" aria-label={t('Projekt {projekt} entfernen', { projekt: g.name })} title={t('Projekt {projekt} entfernen', { projekt: g.name })} onClick={() => setProjektWeg({ name: g.name })}>
                    ✕
                  </button>
                )}
              </div>
              {zeigen.map((e) => (verwandtVon === e.ordner ? [eintragKnopf(e), ...ansatzPunkte(e), verwandtListe(e)] : [eintragKnopf(e), ...ansatzPunkte(e)]))}
              {mehr && (
                <button type="button" className="ordner-mehr" onClick={() => setAlleZeigen((a) => new Set(a).add(g.name))}>
                  {t('Alle anzeigen ({n})', { n: g.eintraege.length })}
                </button>
              )}
              {offen && !sucht && alleZeigen.has(g.name) && g.eintraege.length > KURZ + 1 && (
                <button
                  type="button"
                  className="ordner-mehr"
                  onClick={() =>
                    setAlleZeigen((a) => {
                      const n = new Set(a)
                      n.delete(g.name)
                      return n
                    })
                  }
                >
                  {t('Weniger anzeigen')}
                </button>
              )}
            </section>
          )
        })}
        {sucht && !sichtbar.length && !befehle.length && <p className="liste-leer">{t('Keine Einträge.')}</p>}
        {neuesProjekt && !projektNeu && !sucht && (
          <button type="button" className="ordner-neu" onClick={() => setProjektNeu(true)} title={t('Neues Projekt mit eigener Farbe anlegen')}>
            + {t('Neues Projekt')}
          </button>
        )}
      </nav>
      {menue && (
        <div
          className="kontext-menue"
          role="menu"
          aria-label={t('Eintrag {nr}', { nr: menue.e.nr })}
          style={{ left: Math.min(menue.x, window.innerWidth - 230), top: Math.min(menue.y, window.innerHeight - (menue.projekte ? 80 + 34 * projekte.length : 266)) }}
        >
          {menue.projekte ? (
            <>
              <button type="button" role="menuitem" className="kontext-zurueck" onClick={() => setMenue({ ...menue, projekte: false })}>
                ‹ {t('Zu Projekt verschieben')}
              </button>
              {projekte.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  role="menuitem"
                  disabled={p.name === menue.e.projekt}
                  onClick={() => {
                    setMenue(null)
                    void tue(projektSetzen?.(menue.e.ordner, p.name))
                  }}
                >
                  <OrdnerSymbol farbe={punktFarbe(farbeVon(p.name))} />
                  {p.name}
                  {p.name === menue.e.projekt && <span className="kontext-haken">✓</span>}
                </button>
              ))}
            </>
          ) : (
            <>
              {beziehungen && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenue(null)
                    setVerwandtVon((v) => (v === menue.e.ordner ? null : menue.e.ordner))
                  }}
                  title={t('Verwandte Reaktionen zeigen')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="6" height="6" rx="1" />
                    <rect x="15" y="15" width="6" height="6" rx="1" />
                    <path d="M9 6h4a2 2 0 0 1 2 2v7" />
                  </svg>
                  {t('Stammbaum für {nr} anzeigen', { nr: menue.e.nr })}
                </button>
              )}
              {anpinnen && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenue(null)
                    void tue(anpinnen(menue.e.ordner, !menue.e.angepinnt))
                  }}
                >
                  <PinSymbol />
                  {menue.e.angepinnt ? t('Lösen') : t('Anpinnen')}
                </button>
              )}
              {titelAendern && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenue(null)
                    setUmbenennen(menue.e.ordner)
                  }}
                  title={t('Kurzbezeichnung ändern')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                  </svg>
                  {t('Umbenennen')}
                </button>
              )}
              {projektSetzen && projekte.length > 0 && (
                <button type="button" role="menuitem" onClick={() => setMenue({ ...menue, projekte: true })}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
                  </svg>
                  {t('Zu Projekt verschieben')}
                  <span className="kontext-pfeil">›</span>
                </button>
              )}
              {kopieren && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenue(null)
                    kopieren(menue.e)
                  }}
                  title={t('Als Kopie anlegen')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="8" y="8" width="12" height="12" rx="2" />
                    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                  </svg>
                  {t('Kopieren')}
                </button>
              )}
              {loeschen && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenue(null)
                    setFassungVon(menue.e)
                  }}
                  title={t('Frühere Fassung zurückholen')}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  {t('Ältere Fassung …')}
                </button>
              )}
              {loeschen && (
                <>
                  <hr />
                  <button
                    type="button"
                    role="menuitem"
                    className="kontext-gefahr"
                    onClick={() => {
                      setMenue(null)
                      setLoeschFrage(menue.e)
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 7h16" />
                      <path d="M10 11v6M14 11v6" />
                      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
                      <path d="M9 7V4h6v3" />
                    </svg>
                    {t('Löschen')}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
      {ansatzMenue && ansatzLoeschen && (
        <div className="kontext-menue" role="menu" aria-label={ansatzMenue.name} style={{ left: Math.min(ansatzMenue.x, window.innerWidth - 230), top: Math.min(ansatzMenue.y, window.innerHeight - 100) }}>
          {/* umbenennen wie am Reiter (Wunsch vom 23.11.2026: „Umbenennungen sollte man vielleicht auch per Rechtsklick auf den Namen
              machen können“): Ansatz wählen, dann öffnet der Reiter sein Feld (Ereignis an StoechiometrieV2) */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const m = ansatzMenue
              setAnsatzMenue(null)
              setzeAnsatz(m.ordner, m.index)
              waehle(m.ordner)
              requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('ansatz-umbenennen', { detail: { ordner: m.ordner, id: m.id } })))
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 20h4L19 9l-4-4L4 16v4z" />
              <path d="M13.5 6.5l4 4" />
            </svg>
            {t('{name} umbenennen', { name: ansatzMenue.name })}
          </button>
          <hr />
          <button
            type="button"
            role="menuitem"
            className="kontext-gefahr"
            onClick={() => {
              const m = ansatzMenue
              setAnsatzMenue(null)
              ansatzLoeschen(m.ordner, m.id)
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16" />
              <path d="M10 11v6M14 11v6" />
              <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
              <path d="M9 7V4h6v3" />
            </svg>
            {t('{name} löschen', { name: ansatzMenue.name })}
          </button>
        </div>
      )}
      <TimerZeilen />
      <div className="links-fuss">
        <span>{liste.length === 1 ? t('1 Eintrag') : t('{n} Einträge', { n: liste.length })}</span>
        <UpdateKnopf />
        <AnschlussKnopf />
        <span className="fuss-rechts">
          <RueckmeldungKnopf eintrag={aktiv} />
          <TimerKnopf vorschlag={aktiv} />
          <ExportMenue alle={liste} sichtbar={sucht ? sichtbar : liste} filter="Alle" aktiv={aktiv} farbeVon={farbeVon} />
          {einrichtung && (
            <button type="button" className="ppt-knopf zahnrad" onClick={einrichtung} aria-label={t('Einrichtung')} title={t('Einrichtung: Ordner, Claude Code, Rohdaten')}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
              </svg>
            </button>
          )}
        </span>
      </div>
    </aside>
  )
}

// Anschluss für die Claude-App (Cowork) älter als der mitgelieferte: Knopf unten links neben dem Update, bis er erneuert
// ist (seit 10.11.2026; vorher stand das nur in der Einrichtung und ging nach Updates leicht unter). Geprüft beim Start,
// beim Zurückkommen ins Fenster (höchstens alle 10 Minuten) und nach dem Klick.
function AnschlussKnopf() {
  const [alt, setAlt] = useState(false)
  const [meldung, setMeldung] = useState('')
  useEffect(() => {
    let zuletzt = 0
    const pruefe = () => {
      if (Date.now() - zuletzt < 10 * 60_000) return
      zuletzt = Date.now()
      void api.einrichtung
        ?.stand()
        .then((s) => {
          const ca = s?.claudeApp
          setAlt(!!ca?.anschluss && ca.anschluss.aktiv && !!ca.mitgeliefert && anschlussVeraltet(ca.anschluss.version, ca.mitgeliefert))
        })
        .catch(() => undefined)
    }
    pruefe()
    window.addEventListener('focus', pruefe)
    return () => window.removeEventListener('focus', pruefe)
  }, [])
  if (!alt) return null
  // Rückmeldung vom 11.11.2026: es öffnete sich „einfach nur ein Ordner“; jetzt steht daneben, was zu tun ist (nur noch einmal)
  const erneuern = async () => {
    const r = await api.einrichtung.anschluss()
    setMeldung('fehler' in r ? r.fehler : r.geoeffnet ? t('In der Claude-App „Installieren“ klicken.') : t('Claude-App öffnen, Einstellungen, Erweiterungen: die im Explorer markierte Datei Laborbuch.mcpb hineinziehen und „Installieren“ klicken.'))
  }
  return (
    <span className="anschluss-huelle">
      <button type="button" className="anschluss-knopf" onClick={() => void erneuern()} title={t('Der Laborbuch-Anschluss in der Claude-App ist älter als diese App. Ein Klick erneuert ihn.')}>
        {t('Anschluss erneuern')}
      </button>
      {meldung && (
        <span className="anschluss-hinweis" role="status">
          {meldung} {t('Das ist nur einmal nötig, danach bleibt der Anschluss mit jedem Update aktuell.')}
          <button type="button" className="anschluss-zu" aria-label={t('Schließen')} onClick={() => setMeldung('')}>
            ✕
          </button>
        </span>
      )}
    </span>
  )
}

// Update aus der Nextcloud oder dem OneDrive: erscheint unten links, sobald eine neuere Fassung ganz angekommen ist; gesucht wird beim
// Start, alle 30 Minuten und beim Zurückkommen ins Fenster (höchstens alle 5 Minuten)
function UpdateKnopf() {
  const [stand, setStand] = useState<{ version: string; bereit: boolean } | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState('')
  useEffect(() => {
    let zuletzt = 0
    const pruefe = () => {
      if (Date.now() - zuletzt < 5 * 60_000) return
      zuletzt = Date.now()
      void api.update
        ?.pruefen()
        .then((r) => setStand(r.neu ? { version: r.version, bereit: r.bereit } : null))
        .catch(() => undefined)
    }
    pruefe()
    const uhr = window.setInterval(() => {
      zuletzt = 0
      pruefe()
    }, 30 * 60_000)
    window.addEventListener('focus', pruefe)
    return () => {
      window.clearInterval(uhr)
      window.removeEventListener('focus', pruefe)
    }
  }, [])
  if (!stand) return null
  const installieren = async () => {
    setLaeuft(true)
    setMeldung('')
    const r = await api.update.installieren()
    if (r) {
      setLaeuft(false)
      setMeldung(r.fehler)
    }
  }
  return (
    <button
      type="button"
      className="update-knopf"
      disabled={!stand.bereit || laeuft}
      onClick={() => void installieren()}
      title={meldung || (stand.bereit ? t('Version {version} installieren (die App startet neu)', { version: stand.version }) : t('Version {version} kommt gerade an.', { version: stand.version }))}
    >
      {laeuft ? t('Wird vorbereitet …') : stand.bereit ? t('Update {version}', { version: stand.version }) : t('Update {version} lädt …', { version: stand.version })}
    </button>
  )
}
