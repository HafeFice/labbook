// Übersicht (Fahrplan Schritt 6): (a) Stammbaum der Synthesen, Verbindungen als Knoten, Reaktionen als Pfeile;
// (b) Claudes Gedächtnis als Netz der Notizen. Beides verschieb- und zoombar; ein Klick auf eine Nummer öffnet den
// Eintrag im Laborbuch.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react'
import type { Aenderung, GedaechtnisNetz, LagerEintrag, StammbaumQuelle } from '../../shared/typen'
import { aenderungenAusSchema } from '../../shared/schemaTeile'
import { EigeneWurzel } from './Stoechiometrie'
import type { ZeichnerErgebnis } from './Molekuelzeichner'
import { baueStammbaum, KNOTEN_B, KNOTEN_H, type Kante, type Knoten, type Reaktion, type Verweis } from '../../shared/stammbaum'
import { ordneNetz, type NetzKnoten } from '../../shared/netz'
import { lege3D } from '../../shared/netz3d'
import { Netz3D } from './Netz3D'
import { aromatischesMolfile, inchiSchluessel, strukturBild } from './strukturen'
import { MengenKarte } from './stammKarte'
import { useStammDaten, type StammDaten } from './stammDaten'
import { Stoffdatenbank, StrukturSymbol } from './Stoffdatenbank'
import { aehnlicheReaktionen, gesamtausbeute, kantenSchluessel, laengsterWeg, vorstufen, wocheVon, wochenEnde } from '../../shared/weg'
import { leseStammSuche, passtSuche } from '../../shared/stammSuche'
import { enthaelt, leseMolfile } from '../../shared/teilstruktur'
import { deutsch } from './format'
import { punktFarbe } from './farben'
import { chatHtml } from './markdown'
import { api } from './api'
import { BaumSymbol, GehirnSymbol } from './symbole'
import { ProjektAuswahl } from './ProjektAuswahl'
import { t } from '../../shared/sprache'

type Props = {
  farbeVon: (projekt: string) => string
  oeffne: (ordner: string) => void
}

type Sicht = { x: number; y: number; k: number }
// Ausschnitt, den die Fläche zeigen soll; runde zählt hoch, damit derselbe Ausschnitt noch einmal angefahren wird
// rand: rechts frei zu lassen (z. B. für die Karte mit Weg und Mengen)
type Ziel = { x: number; y: number; b: number; h: number; runde: number; rand?: number }
const PFEIL = 9 // Länge der Pfeilspitze im Stammbaum
const Molekuelzeichner = lazy(() => import('./Molekuelzeichner'))

// Fläche mit Verschieben (Ziehen) und Zoomen (Mausrad); passt sich beim Öffnen in den Rahmen ein
// ueber: Inhalt über der Fläche (z. B. die Karte mit den Mengen), mit data-klick, damit dort nichts verschiebt
// zeile2: zweite Zeile unter den Knöpfen (Rückmeldung vom 07.11.2026: Bedienknöpfe in einer Zeile, die Hervorhebungen wie
// „Grundgerüst: 5 Verbindungen“ in einer Zeile darunter, farbig)
// fuss: unten über der Fläche, links die Zählzeile, in der Mitte die Zeitleiste (Rückmeldung vom 08.11.2026: „Die Sachen mit
// „173 compounds, 104 entries, …“ bitte an den unteren Bildschirmrand“)
function Leinwand({ breite, hoehe, children, kopf, ziel, ueber, zeile2, fuss }: { breite: number; hoehe: number; children: ReactNode | ((zoom: number) => ReactNode); kopf?: ReactNode; ziel?: Ziel | null; ueber?: ReactNode; zeile2?: ReactNode; fuss?: ReactNode }) {
  const rahmen = useRef<HTMLDivElement>(null)
  const [sicht, setSicht] = useState<Sicht>({ x: 20, y: 20, k: 1 })
  const knoepfe = useRef<HTMLDivElement>(null)
  // fest: erst nach ein paar Pixeln Bewegung wird verschoben, so bleibt ein Klick auf eine Struktur ein Klick
  const ziehen = useRef<{ x: number; y: number; sx: number; sy: number; id: number; fest: boolean } | null>(null)
  const einpassen = () => {
    const r = rahmen.current?.getBoundingClientRect()
    if (!r || !breite || !hoehe) return
    // oben liegt die Leiste mit den Knöpfen über der Fläche; das Bild fängt darunter an
    const oben = (knoepfe.current ? knoepfe.current.offsetTop + knoepfe.current.offsetHeight : 0) + 14
    // unten liegt die Fußzeile (Zählzeile, Zeitleiste)
    const unten = fuss ? 52 : 20
    const k = Math.min(1.2, Math.max(0.15, Math.min((r.width - 40) / breite, (r.height - oben - unten) / hoehe)))
    setSicht({ k, x: (r.width - breite * k) / 2, y: oben + Math.max(0, (r.height - oben - unten - hoehe * k) / 2) })
  }
  useEffect(einpassen, [breite, hoehe])
  // Höhe der Knopfleiste (eine oder zwei Zeilen) als --leinwand-oben, damit die Karte mit den Mengen darunter anfängt
  useEffect(() => {
    const k = knoepfe.current
    const r = rahmen.current
    if (!k || !r || typeof ResizeObserver === 'undefined') return
    const setze = () => r.style.setProperty('--leinwand-oben', `${k.offsetTop + k.offsetHeight + 8}px`)
    setze()
    const beob = new ResizeObserver(setze)
    beob.observe(k)
    return () => beob.disconnect()
  }, [])
  useEffect(() => {
    const r = rahmen.current?.getBoundingClientRect()
    if (!r || !ziel) return
    const oben = (knoepfe.current ? knoepfe.current.offsetTop + knoepfe.current.offsetHeight : 0) + 14
    const frei = r.height - oben - (fuss ? 52 : 20)
    const breit = Math.max(200, r.width - (ziel.rand ?? 0))
    const k = Math.min(1, Math.max(0.15, Math.min((breit - 80) / ziel.b, frei / ziel.h)))
    setSicht({ k, x: (breit - ziel.b * k) / 2 - ziel.x * k, y: oben + Math.max(0, (frei - ziel.h * k) / 2) - ziel.y * k })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ziel?.x, ziel?.y, ziel?.b, ziel?.h, ziel?.runde, ziel?.rand])
  const rad = (e: ReactWheelEvent) => {
    if ((e.target as Element).closest('[data-klick]')) return
    const r = rahmen.current!.getBoundingClientRect()
    const mx = e.clientX - r.left
    const my = e.clientY - r.top
    setSicht((s) => {
      const k = Math.min(3, Math.max(0.1, s.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)))
      return { k, x: mx - ((mx - s.x) * k) / s.k, y: my - ((my - s.y) * k) / s.k }
    })
  }
  const runter = (e: ReactPointerEvent) => {
    if ((e.target as Element).closest('[data-klick]')) return
    ziehen.current = { x: e.clientX, y: e.clientY, sx: sicht.x, sy: sicht.y, id: e.pointerId, fest: false }
  }
  const bewegen = (e: ReactPointerEvent) => {
    const z = ziehen.current
    if (!z) return
    if (!z.fest) {
      if (Math.hypot(e.clientX - z.x, e.clientY - z.y) < 4) return
      z.fest = true
      ;(e.currentTarget as Element).setPointerCapture(z.id)
    }
    setSicht((s) => ({ ...s, x: z.sx + e.clientX - z.x, y: z.sy + e.clientY - z.y }))
  }
  const zoom = (f: number) => {
    const r = rahmen.current!.getBoundingClientRect()
    setSicht((s) => {
      const k = Math.min(3, Math.max(0.1, s.k * f))
      return { k, x: r.width / 2 - ((r.width / 2 - s.x) * k) / s.k, y: r.height / 2 - ((r.height / 2 - s.y) * k) / s.k }
    })
  }
  // Punktraster im Hintergrund (Wunsch vom 28.10.2026): wandert mit und wächst mit, etwa vier Punkte auf die
  // Breite eines Kastens. Beim Herauszoomen werden die Punkte kleiner und blasser und verschwinden schließlich, sonst
  // wirkt das dichter werdende Raster zu kräftig (Rückmeldung)
  const raster = (KNOTEN_B / 4) * sicht.k
  const deckung = 0.38 * Math.max(0, Math.min(1, (raster - 10) / 18))
  const punkt = Math.max(0.55, Math.min(1.05, 0.45 + raster / 70))
  return (
    <div
      className="leinwand"
      ref={rahmen}
      style={{
        backgroundImage: deckung > 0.005 ? `radial-gradient(circle, rgba(100, 100, 100, ${deckung.toFixed(3)}) ${punkt.toFixed(2)}px, transparent ${(punkt + 0.4).toFixed(2)}px)` : 'none',
        backgroundSize: `${raster}px ${raster}px`,
        backgroundPosition: `${sicht.x}px ${sicht.y}px`
      }}
      onWheel={rad}
      onPointerDown={runter}
      onPointerMove={bewegen}
      onPointerUp={() => (ziehen.current = null)}
    >
      <svg className="leinwand-svg" width="100%" height="100%">
        <defs>
          {/* Spitze in fester Größe (nicht mit der Strichstärke wachsend); der Strich endet an ihrem Fuß (siehe pfad) */}
          <marker id="pfeil" viewBox="0 0 10 10" refX="0" refY="5" markerUnits="userSpaceOnUse" markerWidth={PFEIL} markerHeight={PFEIL} orient="auto">
            <path d="M0 1 L10 5 L0 9 z" fill="#8a93a0" fillOpacity={0.55} />
          </marker>
          <marker id="pfeil-an" viewBox="0 0 10 10" refX="0" refY="5" markerUnits="userSpaceOnUse" markerWidth={PFEIL} markerHeight={PFEIL} orient="auto">
            <path d="M0 1 L10 5 L0 9 z" fill="#1f2329" />
          </marker>
        </defs>
        <g transform={`translate(${sicht.x} ${sicht.y}) scale(${sicht.k})`}>{typeof children === 'function' ? children(sicht.k) : children}</g>
      </svg>
      <div className="leinwand-oben" data-klick ref={knoepfe}>
      <div className="leinwand-knoepfe">
        {kopf}
        <button type="button" onClick={() => zoom(1.25)} title={t('Vergrößern')} aria-label={t('Vergrößern')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4M8 11h6M11 8v6" />
          </svg>
        </button>
        <button type="button" onClick={() => zoom(0.8)} title={t('Verkleinern')} aria-label={t('Verkleinern')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4M8 11h6" />
          </svg>
        </button>
        <button type="button" onClick={einpassen} title={t('Alles auf einmal zeigen')} aria-label={t('Alles zeigen')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
          </svg>
        </button>
      </div>
      {zeile2 && <div className="leinwand-zeile2">{zeile2}</div>}
      </div>
      {fuss && (
        <div className="leinwand-fuss" data-klick>
          {fuss}
        </div>
      )}
      {ueber}
    </div>
  )
}

// Peptid im Einbuchstabencode, umbrochen in Zeilen fester Breite (lange Peptide gekürzt)
const PEPTID_ZEICHEN = 18
const PEPTID_ZEILEN = 5
function PeptidText({ text }: { text: string }) {
  const zeilen: string[] = []
  for (let i = 0; i < text.length && zeilen.length < PEPTID_ZEILEN; i += PEPTID_ZEICHEN) zeilen.push(text.slice(i, i + PEPTID_ZEICHEN))
  if (text.length > PEPTID_ZEICHEN * PEPTID_ZEILEN) zeilen[PEPTID_ZEILEN - 1] = zeilen[PEPTID_ZEILEN - 1].slice(0, -1) + '…'
  const oben = (KNOTEN_H - 34) / 2 - (zeilen.length * 15) / 2 + 12
  return (
    <text className="stamm-peptid" textAnchor="middle">
      {zeilen.map((z, i) => (
        <tspan key={i} x={KNOTEN_B / 2} y={oben + i * 15}>
          {z}
        </tspan>
      ))}
      <title>{text}</title>
    </text>
  )
}

function StrukturBild({ smiles }: { smiles: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let ab = false
    void strukturBild(smiles).then((s) => !ab && setSrc(s))
    return () => {
      ab = true
    }
  }, [smiles])
  return src ? <image href={src} x={8} y={6} width={KNOTEN_B - 16} height={KNOTEN_H - 44} preserveAspectRatio="xMidYMid meet" /> : null
}

const tief = (s: string) => s.replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)])
type Roh = Record<string, unknown>

// Daten, Grundgerüst-Suche und Lagerorte kommen seit 07.11.2026 von der Übersicht (gemeinsam mit der Stoffdatenbank)
type StammProps = Props & {
  fokus?: Fokus | null
  daten: StammDaten
  neuLaden: () => void
  struktur: string[] | null
  setzeStruktur: (ids: string[] | null) => void
  strukturSuchen: () => void
  lager: Record<string, LagerEintrag>
  lagerSetzen: (schluessel: string, eintrag: LagerEintrag) => Promise<string | null>
  stoffFokus?: { id: string } | null
}
function Stammbaum({ farbeVon, oeffne, fokus, daten, neuLaden, struktur, setzeStruktur, strukturSuchen, lager, lagerSetzen, stoffFokus }: StammProps) {
  const { quellen, reaktionen, stand, fehler, unlesbar, namen } = daten
  const [projekt, setProjekt] = useState('Alle')
  const [markiert, setMarkiert] = useState<string | null>(null)
  // ein Eintrag im Blick: seine Verbindungen hervorgehoben, der Rest blass
  const [fokusNr, setFokusNr] = useState<string | null>(fokus?.nr ?? null)
  const [runde, setRunde] = useState(0)
  const [rechner, setRechner] = useState<string | null>(null) // Verbindung, deren Mengen die Karte zeigt
  const [nrMarkiert, setNrMarkiert] = useState<string | null>(null) // Nummernschild unter der Maus: seine Pfeile fett
  const schliesseRechner = useCallback(() => setRechner(null), [])
  // neuer Eintrag aus dem Stammbaum: der Stoff, an dessen „+“ geklickt wurde; danach der neue Eintrag
  const [neuVon, setNeuVon] = useState<Knoten | null>(null)
  const [neuAngelegt, setNeuAngelegt] = useState<{ nr: string; ordner: string } | null>(null)
  // Suche nach Wörtern oder Ausbeute (Einträge), P3; die Grundgerüst-Suche (Verbindungen) teilt sich der Stammbaum mit
  // der Stoffdatenbank
  const [treffer, setTreffer] = useState<{ text: string; nrn: string[] } | null>(null)
  const strukturTreffer = struktur
  // Zeitleiste: Index der gezeigten Woche (null: alles bis heute). Den Knopf zum Abspielen (der Baum wuchs Woche für
  // Woche von selbst) gibt es seit 08.11.2026 nicht mehr (Rückmeldung: „eine nette Spielerei aber nicht notwendig“)
  const [bis, setBis] = useState<number | null>(null)
  useEffect(() => {
    if (!fokus) return
    setFokusNr(fokus.nr)
    setProjekt('Alle')
    setRunde((r) => r + 1)
  }, [fokus])

  // eine neue Grundgerüst-Suche: alles andere Hervorgehobene weg, ganzer Baum
  useEffect(() => {
    if (struktur === null) return
    setRechner(null)
    setTreffer(null)
    setFokusNr(null)
    setProjekt('Alle')
    setRunde((r) => r + 1)
  }, [struktur])
  // aus der Stoffdatenbank „Im Stammbaum zeigen“: die Verbindung anklicken
  useEffect(() => {
    if (!stoffFokus) return
    setProjekt('Alle')
    setFokusNr(null)
    setTreffer(null)
    setRechner(stoffFokus.id)
    setRunde((r) => r + 1)
  }, [stoffFokus])

  const info = useMemo(() => new Map((quellen ?? []).map((q) => [q.nr, q])), [quellen])
  const projekte = useMemo(() => [...new Set((quellen ?? []).map((q) => q.projekt).filter(Boolean))], [quellen])
  const baum = useMemo(() => {
    if (!reaktionen || !quellen) return null
    const passt = (nr: string) => projekt === 'Alle' || info.get(nr)?.projekt === projekt
    const verweise: Verweis[] = quellen.flatMap((q) => q.verweise.map((v) => ({ nr: q.nr, ziel: v.ziel, art: v.art, ...(v.ansatz ? { ansatz: v.ansatz } : {}), ...(v.mw ? { mw: v.mw } : {}), ...(v.stufe ? { stufe: v.stufe } : {}) })))
    return baueStammbaum(
      reaktionen.filter((r) => passt(r.nr)),
      verweise.filter((v) => passt(v.nr))
    )
  }, [reaktionen, quellen, projekt, info])

  if (fehler) return <p className="fehler-text uebersicht-meldung">{fehler}</p>
  if (!baum)
    return (
      <p className="klein uebersicht-meldung">
        {t('Strukturen werden gelesen …')} {stand[1] ? t('{n} von {m} Schemata', { n: stand[0], m: stand[1] }) : ''} {t('(lokal mit Indigo; beim nächsten Öffnen geht es schneller)')}
      </p>
    )
  const nachId = new Map(baum.knoten.map((k) => [k.id, k]))
  const farbe = (nr: string) => punktFarbe(farbeVon(info.get(nr)?.projekt ?? ''))
  const ordnerVon = (nr: string) => info.get(nr)?.ordner ?? nr
  const angrenzend = (k: Kante) => markiert !== null && (k.von === markiert || k.nach === markiert)
  const aufWeg = (k: Kante) => mitWeg && weg!.kanten.has(kantenSchluessel(k))
  const fokusNrn = treffer ? treffer.nrn : fokusNr ? [fokusNr] : []
  const hervor = (k: Kante) => aufWeg(k) || angrenzend(k) || k.nr.some((n) => fokusNrn.includes(n)) || (nrMarkiert !== null && k.nr.includes(nrMarkiert))
  const eintraege = new Set(baum.kanten.flatMap((k) => k.nr))
  const imFokus = new Set([
    ...baum.knoten.filter((k) => fokusNrn.some((n) => k.erzeugtIn.includes(n) || k.verwendetIn.includes(n) || k.id === `nr:${n}`)).map((k) => k.id),
    ...(strukturTreffer ?? [])
  ])
  // Weg zur angeklickten Verbindung (P3): alle Vorstufen leuchten, der Rest wird blass; die längste Folge trägt die
  // Gesamtausbeute in der Karte
  const weg = rechner && nachId.has(rechner) ? vorstufen(baum.kanten, rechner) : null
  const mitWeg = !!weg && weg.knoten.size > 1
  const kette = rechner && nachId.has(rechner) ? laengsterWeg(baum.kanten, rechner) : []
  const inKette = new Set(kette.map(kantenSchluessel))
  const blass = (id: string) => (mitWeg ? !weg!.knoten.has(id) : (fokusNrn.length > 0 || strukturTreffer !== null) && imFokus.size > 0 && !imFokus.has(id))
  const wegFarben = mitWeg ? [...new Set(baum.kanten.filter((k) => weg!.kanten.has(kantenSchluessel(k))).map((k) => farbe(k.nr[0])))] : []
  // Ausschnitt: beim Weg alle seine Kästen links neben der Karte (Karte 300 px rechts), sonst der Eintrag im Blick
  const rahmenUm = (liste: Knoten[], extra: Partial<Ziel> = {}): Ziel => {
    const x = Math.min(...liste.map((k) => k.x)) - 40
    const y = Math.min(...liste.map((k) => k.y)) - 30
    return { x, y, b: Math.max(...liste.map((k) => k.x)) + KNOTEN_B + 40 - x, h: Math.max(...liste.map((k) => k.y)) + KNOTEN_H + 30 - y, runde, ...extra }
  }
  const fokusKnoten = baum.knoten.filter((k) => imFokus.has(k.id))
  // Zeitleiste: Kästen und Pfeile bleiben an ihrem Platz und erscheinen in der Woche ihres Eintrags; ohne Datum immer da
  const wochen = [...new Set(baum.kanten.flatMap((k) => k.nr).map((nr) => wocheVon(info.get(nr)?.datum ?? '')).filter((w): w is string => !!w))].sort()
  const grenze = bis !== null && wochen[bis] ? wochenEnde(wochen[bis]) : null
  const schonDa = (nr: string) => {
    const d = info.get(nr)?.datum ?? ''
    return !grenze || !/^\d{4}-\d{2}-\d{2}/.test(d) || d.slice(0, 10) <= grenze
  }
  const kanteDa = (k: Kante) => k.nr.some(schonDa)
  const knotenDa = (n: Knoten) => (n.erzeugtIn.length ? n.erzeugtIn.some(schonDa) : n.verwendetIn.length ? n.verwendetIn.some(schonDa) : true)
  const datumDe = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
  const zeitleiste =
    wochen.length >= 2 ? (
      <div className="zeitleiste" data-klick>
        {/* schmaler Streifen, links vom Regler dunkler; Regler ein weißer Kreis mit dunklem Rand (Rückmeldung vom 08.11.2026) */}
        <input
          type="range"
          min={0}
          max={wochen.length}
          step={1}
          value={bis ?? wochen.length}
          aria-label={t('Zeitleiste')}
          style={{ '--anteil': `${(((bis ?? wochen.length) / wochen.length) * 100).toFixed(2)}%` } as CSSProperties}
          onChange={(e) => {
            const v = Number(e.currentTarget.value)
            setBis(v >= wochen.length ? null : v)
          }}
        />
        <span className="zeitleiste-text">{grenze ? t('bis {datum}', { datum: datumDe(grenze) }) : t('bis heute')}</span>
      </div>
    ) : null
  const ziel: Ziel | null = mitWeg ? rahmenUm(baum.knoten.filter((k) => weg!.knoten.has(k.id)), { rand: 330 }) : fokusKnoten.length ? rahmenUm(fokusKnoten) : null

  // Anschlüsse: die Pfeile eines Kastens verteilen sich über seine Kante (nach der Lage des anderen Endes), statt
  // alle an einem Punkt in der Mitte zu beginnen bzw. zu enden
  const anschluss = new Map<string, { aus: number; ein: number }>()
  {
    const verteile = (gruppen: Map<string, Kante[]>, gegen: (k: Kante) => number, feld: 'aus' | 'ein') => {
      for (const liste of gruppen.values()) {
        const sortiert = [...liste].sort((p, q) => gegen(p) - gegen(q))
        const n = sortiert.length
        const spanne = Math.min(KNOTEN_H * 0.7, (n - 1) * 14)
        sortiert.forEach((k, i) => {
          const a = anschluss.get(k.von + '→' + k.nach) ?? { aus: 0, ein: 0 }
          a[feld] = n > 1 ? -spanne / 2 + (spanne * i) / (n - 1) : 0
          anschluss.set(k.von + '→' + k.nach, a)
        })
      }
    }
    const aus = new Map<string, Kante[]>()
    const ein = new Map<string, Kante[]>()
    for (const k of baum.kanten) {
      aus.set(k.von, [...(aus.get(k.von) ?? []), k])
      ein.set(k.nach, [...(ein.get(k.nach) ?? []), k])
    }
    // Höhe des anderen Endes, bei langen Pfeilen die des nächsten Wegpunkts
    const mitte = (id: string) => nachId.get(id)!.y + KNOTEN_H / 2
    verteile(aus, (k) => k.punkte?.[0].y ?? mitte(k.nach), 'aus')
    verteile(ein, (k) => k.punkte?.[k.punkte.length - 1].y ?? mitte(k.von), 'ein')
  }

  // Pfeil in S-Form (Wunsch vom 28.10.2026, wie ein S aus geraden Stücken und runden Bögen): waagerecht aus dem
  // Kasten, ein runder Bogen, ein gerades schräges Stück, ein zweiter Bogen, waagerecht in den Zielkasten. Ein Pfeil
  // über mehrere Ebenen läuft in jeder Ebene dazwischen waagerecht über seinen Wegpunkt (Lücke zwischen den Kästen) und
  // hat ein S je Abstand. ecken: Linienzug für die Lage der Nummernschilder
  const sStueck = (x1: number, y1: number, x2: number, y2: number): { d: string; ecken: { x: number; y: number }[] } => {
    const dx = x2 - x1
    const dy = y2 - y1
    if (dx < 30 || Math.abs(dy) < 1) {
      // zu kurz für ein S (oder gerade): der frühere weiche Bogen
      const m = Math.max(40, dx / 2)
      const punkt = (t: number) => {
        const u = 1 - t
        return { x: u * u * u * x1 + 3 * u * u * t * (x1 + m) + 3 * u * t * t * (x2 - m) + t * t * t * x2, y: u * u * u * y1 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y2 }
      }
      return { d: `C${x1 + m} ${y1}, ${x2 - m} ${y2}, ${x2} ${y2}`, ecken: Array.from({ length: 9 }, (_x, i) => punkt(i / 8)) }
    }
    const stummel = Math.min(70, Math.max(18, dx * 0.24))
    const ax = x1 + stummel
    const bx = x2 - stummel
    const lang = Math.hypot(bx - ax, dy)
    const ux = (bx - ax) / lang
    const uy = dy / lang
    const r = Math.min(34, stummel, lang / 2)
    return {
      d: `L${ax - r} ${y1} Q${ax} ${y1} ${ax + ux * r} ${y1 + uy * r} L${bx - ux * r} ${y2 - uy * r} Q${bx} ${y2} ${bx + r} ${y2} L${x2} ${y2}`,
      ecken: [
        { x: x1, y: y1 },
        { x: ax, y: y1 },
        { x: bx, y: y2 },
        { x: x2, y: y2 }
      ]
    }
  }
  const pfad = (k: Kante) => {
    const a = nachId.get(k.von)!
    const b = nachId.get(k.nach)!
    const an = anschluss.get(k.von + '→' + k.nach) ?? { aus: 0, ein: 0 }
    let x = a.x + KNOTEN_B
    let y = a.y + KNOTEN_H / 2 + an.aus
    let d = `M${x} ${y}`
    const ecken = [{ x, y }]
    for (const p of k.punkte ?? []) {
      const s = sStueck(x, y, p.x, p.y)
      x = p.x + KNOTEN_B
      y = p.y
      d += ` ${s.d} L${x} ${y}`
      ecken.push(...s.ecken.slice(1), { x, y })
    }
    // der Strich endet am Fuß der Spitze, die Spitze selbst reicht bis kurz vor den Kasten
    const s = sStueck(x, y, b.x - 2 - PFEIL, b.y + KNOTEN_H / 2 + an.ein)
    d += ` ${s.d}`
    ecken.push(...s.ecken.slice(1))
    // Punkt bei t (0 Anfang, 1 Ende) entlang des Linienzugs, für die Nummernschilder
    const stuecke = ecken.slice(1).map((q, i) => Math.hypot(q.x - ecken[i].x, q.y - ecken[i].y))
    const gesamt = stuecke.reduce((summe, l) => summe + l, 0)
    const punkt = (t: number) => {
      let rest = t * gesamt
      for (let i = 0; i < stuecke.length; i++) {
        if (rest <= stuecke[i] || i === stuecke.length - 1) {
          const f = stuecke[i] ? Math.min(1, rest / stuecke[i]) : 0
          return { x: ecken[i].x + (ecken[i + 1].x - ecken[i].x) * f, y: ecken[i].y + (ecken[i + 1].y - ecken[i].y) * f }
        }
        rest -= stuecke[i]
      }
      return ecken[ecken.length - 1]
    }
    return { d, punkt }
  }

  // Nummernschilder: in der Mitte des Pfeils, sonst weiter vorn oder hinten auf ihm, sonst darüber oder darunter;
  // nie auf einem anderen Schild oder einer Struktur
  const SCHILD_B = 64 // Nummernschilder etwas größer (Wunsch vom 28.10.2026)
  const SCHILD_H = 21
  // Text eines Schilds: mit Ansatz, wenn der Pfeil nur aus einem Ansatz des Eintrags kommt (ST219 E, mit Leerzeichen wie
  // im Titel und in der Seitenleiste); längere werden breiter
  const schildText = (k: Kante, nr: string) => (k.ansatz?.[nr] ? `${nr} ${k.ansatz[nr]}` : nr)
  const schildB = (k: Kante) => Math.max(SCHILD_B, ...k.nr.slice(0, 3).map((nr) => Math.ceil(schildText(k, nr).length * 7.6 + 12)))
  const schilder = new Map<string, { x: number; y: number }>()
  {
    const belegt = baum.knoten.map((k) => ({ x: k.x, y: k.y, b: KNOTEN_B, h: KNOTEN_H }))
    const frei = (x: number, y: number, h: number, b: number) =>
      belegt.every((r) => x + b / 2 + 3 < r.x || x - b / 2 - 3 > r.x + r.b || y + h + 3 < r.y || y - 3 > r.y + r.h)
    const reihe = [...baum.kanten].sort((a, b) => nachId.get(a.nach)!.y - nachId.get(b.nach)!.y || nachId.get(a.von)!.y - nachId.get(b.von)!.y)
    for (const k of reihe) {
      const p = pfad(k)
      const h = (SCHILD_H + 3) * Math.min(3, k.nr.length) - 3
      const b = schildB(k)
      let wahl: { x: number; y: number } | null = null
      const stellen = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88].map((t) => p.punkt(t))
      for (let s = 0; !wahl && s < 10; s++)
        for (const q of stellen) {
          for (const r of s ? [1, -1] : [0]) {
            const y = q.y - h / 2 + r * s * (h + 4)
            if (frei(q.x, y, h, b)) {
              wahl = { x: q.x, y }
              break
            }
          }
          if (wahl) break
        }
      const mitte = stellen[0]
      wahl ??= { x: mitte.x, y: mitte.y - h / 2 }
      belegt.push({ x: wahl.x - b / 2, y: wahl.y, b, h })
      schilder.set(k.von + '→' + k.nach, wahl)
    }
  }

  const knotenBild = (k: Knoten) => {
    const von = k.erzeugtIn
    const rand = von.length ? farbe(von[0]) : '#c3c9d2'
    return (
      <g
        key={k.id}
        transform={`translate(${k.x} ${k.y})`}
        style={mitWeg && weg!.knoten.has(k.id) ? ({ '--glow': farbe(k.erzeugtIn[0] ?? k.verwendetIn[0] ?? '') } as CSSProperties) : undefined}
        className={'stamm-knoten' + (knotenDa(k) ? '' : ' zukunft') + (markiert === k.id ? ' an' : '') + (imFokus.has(k.id) ? ' im-fokus' : '') + (blass(k.id) ? ' blass' : '') + (rechner === k.id ? ' gewaehlt' : '') + (mitWeg && weg!.knoten.has(k.id) && rechner !== k.id ? ' auf-weg' : '')}
        onPointerEnter={() => setMarkiert(k.id)}
        onPointerLeave={() => setMarkiert(null)}
        onClick={() => setRechner((r) => (r === k.id ? null : k.id))}>
        <rect width={KNOTEN_B} height={KNOTEN_H} rx={10} fill="#fff" stroke={rand} strokeWidth={markiert === k.id || imFokus.has(k.id) || rechner === k.id ? 2.5 : 1.5} />
        {k.text ? (
          <PeptidText text={k.text} />
        ) : k.smiles ? (
          <StrukturBild smiles={k.smiles} />
        ) : (
          <text x={KNOTEN_B / 2} y={KNOTEN_H / 2 - 10} textAnchor="middle" className="stamm-platzhalter">
            {t('ohne Struktur')}
          </text>
        )}
        {k.smiles && !k.text && (
          <g
            className="stamm-plus"
            transform={`translate(${KNOTEN_B} ${KNOTEN_H / 2})`}
            data-klick
            onClick={(e) => {
              e.stopPropagation()
              setNeuAngelegt(null)
              setNeuVon(k)
            }}
          >
            <circle r={10} />
            <path d="M-4.5 0H4.5M0 -4.5V4.5" />
            <title>{t('Neuer Eintrag aus diesem Stoff: das Produkt im Molekülzeichner rechts vom Pfeil zeichnen')}</title>
          </g>
        )}
        {k.formel && (
          <text x={KNOTEN_B / 2} y={KNOTEN_H - 24} textAnchor="middle" className="stamm-formel">
            {tief(k.formel.replace(/\s+/g, ''))}
          </text>
        )}
        <text x={KNOTEN_B / 2} y={KNOTEN_H - 9} textAnchor="middle" className="stamm-herkunft">
          {von.length ? t('aus {nummern}', { nummern: von.slice(0, 3).join(', ') + (von.length > 3 ? ' …' : '') }) : t('Ausgangsstoff')}
        </text>
        <title>
          {(von.length ? t('hergestellt in {nummern}', { nummern: von.join(', ') }) : t('Ausgangsstoff')) +
            (k.verwendetIn.length ? '\n' + t('eingesetzt in {nummern}', { nummern: k.verwendetIn.join(', ') }) : '') +
            (k.smiles ? `\n${k.smiles}` : '') +
            '\n' +
            t('Klick zeigt die Mengen')}
        </title>
      </g>
    )
  }

  // Neuer Eintrag aus dem Stammbaum (Wunsch vom 28.10.2026): der Molekülzeichner beginnt mit dem Stoff und einem
  // Pfeil; das gezeichnete Produkt wird ein neuer Eintrag mit der nächsten Nummer im Projekt des Stoffs. Das Schema des
  // neuen Eintrags ist die Reaktion, so hängt er gleich im Stammbaum; Edukt und Produkt kommen wie beim Zeichnen im
  // Eintrag in die Tabelle.
  const anlegen = async (e: ZeichnerErgebnis): Promise<string | null> => {
    if (!neuVon) return null
    if (!e.teile.some((x) => x.seite === 'produkt')) return t('Bitte das neue Molekül rechts vom Pfeil zeichnen, dann übernehmen.')
    const nrVon = neuVon.erzeugtIn[0] ?? neuVon.verwendetIn[0]
    const projektNeu = (nrVon && info.get(nrVon)?.projekt) || (projekt !== 'Alle' ? projekt : projekte[0]) || ''
    if (!projektNeu) return t('Bitte ein Projekt wählen.')
    const nr = await api.naechsteNummer(projektNeu)
    if (!nr) return t('Das Laborbuch hat noch kein Kürzel für die Nummern. Bitte den ersten Eintrag mit „Neuer Eintrag“ anlegen; dort wählst du das Kürzel.')
    const d = new Date()
    const datum = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const r = await api.neuerEintrag({ nr, datum, projekt: projektNeu, titel: '' })
    if ('fehler' in r) return r.fehler
    const s = await api.schemaSpeichern(r.ordner, 'A', e.ket, e.svg, null, 1)
    if ('fehler' in s) return s.fehler
    const ein = await api.eintrag(r.ordner)
    if (!ein) return t('Den Eintrag gibt es nicht mehr.')
    const ansatz = (Array.isArray(ein.felder.ansaetze) ? (ein.felder.ansaetze as Roh[])[0] : null) ?? {}
    const schluessel = await inchiSchluessel(e.teile.map((x) => x.smiles)).catch(() => new Map<string, string>())
    const aenderungen: Aenderung[] = [{ art: 'setze', pfad: ['ansaetze', 0, 'schema'], wert: s.schema }, ...aenderungenAusSchema(['ansaetze', 0], ansatz, e.teile, nr, schluessel)]
    const g = await api.speichern(r.ordner, ein.stempel, aenderungen)
    if (!g.ok) return t('Der Eintrag {nr} ist angelegt, das Schema ließ sich aber nicht eintragen. Bitte im Eintrag noch einmal zeichnen.', { nr })
    setNeuVon(null)
    setNeuAngelegt({ nr, ordner: r.ordner })
    setProjekt('Alle')
    setFokusNr(nr)
    neuLaden()
    setRunde((x) => x + 1)
    return null
  }

  return (
    <>
    {neuVon && (
      <EigeneWurzel>
        <Suspense fallback={null}>
          <Molekuelzeichner
            titel={t('Neuer Eintrag aus {stoff}', { stoff: neuVon.formel || t('diesem Stoff') })}
            anfang={`${neuVon.smiles}>>`}
            zusatz={null}
            uebernehmen={anlegen}
            schliessen={() => setNeuVon(null)}
          />
        </Suspense>
      </EigeneWurzel>
    )}
    <Leinwand
      breite={baum.breite}
      hoehe={baum.hoehe}
      ziel={ziel}
      fuss={
        <>
          <span className="leinwand-info">
            {/* Einzahl und Mehrzahl getrennt (vorher „1 Einträge“, gesehen im Oberflächentest am 19.11.2026) */}
            {[baum.knoten.length === 1 ? t('1 Verbindung') : t('{n} Verbindungen', { n: baum.knoten.length }), eintraege.size === 1 ? t('1 Eintrag') : t('{n} Einträge', { n: eintraege.size })].join(', ') +
              (unlesbar ? '; ' + (unlesbar === 1 ? t('1 Schema ohne lesbare Reaktion') : t('{n} Schemata ohne lesbare Reaktion', { n: unlesbar })) : '')}
          </span>
          {zeitleiste}
        </>
      }
      ueber={
        <>
          {rechner && nachId.get(rechner) ? (
            <MengenKarte
              k={nachId.get(rechner)!}
              info={info}
              reaktionen={reaktionen!}
              oeffne={oeffne}
              schliessen={schliesseRechner}
              kette={kette}
              nachId={nachId}
              farbe={farbe}
              lager={lager[rechner]}
              name={namen.get(rechner)?.name}
              cas={namen.get(rechner)?.cas}
              lagerSetzen={lagerSetzen}
              aehnlich={aehnlicheReaktionen(baum.kanten, (id) => nachId.get(id)?.formel, rechner)}
              zeigen={(text, nrn) => {
                setRechner(null)
                setFokusNr(null)
                setzeStruktur(null)
                setTreffer({ text: tief(text), nrn })
                setRunde((r) => r + 1)
              }}
            />
          ) : null}
        </>
      }
      kopf={
        <>
          <input
            className="leinwand-suche"
            placeholder={t('Nummer, Stoff oder Ausbeute > 70 %')}
            aria-label={t('Im Stammbaum suchen')}
            title={t('Nummer, Stoff, Titel oder Bedingung. Auch „Ausbeute > 70 %“.')}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              const roh = e.currentTarget.value.trim()
              const s = leseStammSuche(roh)
              setRechner(null)
              setzeStruktur(null)
              if (!s) {
                setFokusNr(null)
                setTreffer(null)
              } else if (s.nummer) {
                setTreffer(null)
                setFokusNr(s.nummer)
                setProjekt('Alle')
              } else {
                setFokusNr(null)
                setTreffer({ text: roh, nrn: (quellen ?? []).filter((q) => passtSuche(s, q)).map((q) => q.nr) })
                setProjekt('Alle')
              }
              setRunde((r) => r + 1)
            }}
          />
          {/* mit Text (Rückmeldung vom 07.11.2026: „Hier ist das Symbol nicht genug“) */}
          <button type="button" className="leinwand-struktur mit-text" onClick={strukturSuchen} title={t('Nach Grundgerüst suchen (bleibt auf diesem Rechner)')}>
            <StrukturSymbol />
            {t('Struktursuche')}
          </button>
          <span className="leinwand-projekt">
            <ProjektAuswahl alle label={t('Projekt im Stammbaum')} projekte={projekte.map((name) => ({ name, farbe: farbeVon(name) }))} wert={projekt === 'Alle' ? '' : projekt} setze={(name) => setProjekt(name || 'Alle')} />
          </span>
        </>
      }
      zeile2={
        <>
          {neuAngelegt && (
            <button type="button" className="leinwand-chip an" title={t('Den neuen Eintrag im Laborbuch öffnen')} onClick={() => oeffne(neuAngelegt.ordner)}>
              {t('{nr} öffnen', { nr: neuAngelegt.nr })}
            </button>
          )}
          {fokusNr && !treffer && (
            <button type="button" className="leinwand-chip an" title={t('Hervorhebung aufheben')} onClick={() => setFokusNr(null)}>
              {fokusNr}
              {imFokus.size ? '' : ' ' + t('kommt nicht vor')} ✕
            </button>
          )}
          {treffer && (
            <button type="button" className="leinwand-chip an" title={t('Hervorhebung aufheben')} onClick={() => setTreffer(null)}>
              {treffer.text}: {treffer.nrn.length === 1 ? t('1 Eintrag') : treffer.nrn.length ? t('{n} Einträge', { n: treffer.nrn.length }) : t('nichts gefunden')} ✕
            </button>
          )}
          {strukturTreffer && (
            <button type="button" className="leinwand-chip an" title={t('Hervorhebung aufheben')} onClick={() => setzeStruktur(null)}>
              {t('Grundgerüst')}: {strukturTreffer.length === 1 ? t('1 Verbindung') : strukturTreffer.length ? t('{n} Verbindungen', { n: strukturTreffer.length }) : t('nichts gefunden')} ✕
            </button>
          )}
        </>
      }
    >
      {/* Pfeilspitzen des Wegs in den Projektfarben: gleich lang wie die grauen, aber breiter (dicker Pfeil) */}
      {wegFarben.length > 0 && (
        <defs>
          {wegFarben.map((f, i) => (
            <marker key={f} id={`pfeil-weg-${i}`} viewBox="0 0 10 16" refX="0" refY="8" markerUnits="userSpaceOnUse" markerWidth={PFEIL} markerHeight={PFEIL * 1.6} orient="auto">
              <path d="M0 0 L10 8 L0 16 z" fill={f} />
            </marker>
          ))}
        </defs>
      )}
      {/* hervorgehobene Pfeile zuletzt, damit kein grauer über ihnen liegt */}
      {[...baum.kanten].sort((a, b) => Number(hervor(a)) - Number(hervor(b))).map((k) => {
        const p = pfad(k)
        const an = hervor(k)
        const w = aufWeg(k)
        // in der Projektfarbe des Eintrags (Rückmeldung vom 07.11.2026: „Wenn die Pfeile farbig sein sollen, dann aber immer in
        // der Projektfarbe“); dicke Pfeile ohne Animation (Rückmeldung vom 07.11.2026 später: „Die Animationen … sind doch
        // etwas zu viel. Einfach dicke Pfeile ohne Animationen anzeigen bitte.“; vorher zeichnete sich der Weg von der
        // ersten Stufe her und ein Muster lief in Pfeilrichtung)
        const wegFarbe = w ? farbe(k.nr[0]) : ''
        return (
          <g key={k.von + k.nach} className={(kanteDa(k) ? '' : 'zukunft ') + (blass(k.von) && blass(k.nach) ? 'blass' : '') || undefined}>
            <path
              d={p.d}
              fill="none"
              stroke={w ? wegFarbe : an ? '#1f2329' : '#8a93a0'}
              strokeOpacity={an || w ? 1 : 0.55}
              strokeWidth={w ? (inKette.has(kantenSchluessel(k)) ? 4.5 : 3.5) : an ? 2.2 : 1.4}
              strokeLinejoin="round"
              strokeDasharray={k.art === 'verweis' ? '6 4' : undefined}
              markerEnd={`url(#${w ? 'pfeil-weg-' + wegFarben.indexOf(wegFarbe) : an ? 'pfeil-an' : 'pfeil'})`}
            />
          </g>
        )
      })}
      {baum.knoten.map(knotenBild)}
      {/* Nummern auf den Pfeilen zuletzt, damit sie über allem liegen und anklickbar sind */}
      {baum.kanten.map((k) => {
        const s = schilder.get(k.von + '→' + k.nach)!
        const nrn = k.nr.filter(schonDa).slice(0, 3)
        const b = schildB(k)
        return (
          <g key={'n' + k.von + k.nach} transform={`translate(${s.x} ${s.y + 1})`} className={(nrn.length ? '' : 'zukunft ') + (blass(k.von) && blass(k.nach) ? 'blass' : '') || undefined}>
            {nrn.map((nr, i) => (
              <g key={nr} transform={`translate(0 ${i * (SCHILD_H + 3)})`} className="stamm-nr" data-klick onClick={() => oeffne(ordnerVon(nr))} onPointerEnter={() => setNrMarkiert(nr)} onPointerLeave={() => setNrMarkiert(null)}>
                <rect x={-b / 2} y={-1} width={b} height={SCHILD_H} rx={SCHILD_H / 2} fill={farbe(nr)} />
                <text x={0} y={SCHILD_H / 2 + 4.2} textAnchor="middle">
                  {schildText(k, nr)}
                </text>
                <title>{`${nr} ${info.get(nr)?.titel ?? ''}` + (k.ansatz?.[nr] ? ' ' + t('(nur aus Ansatz {a})', { a: k.ansatz[nr] }) : '') + (k.art === 'verweis' ? ' ' + t('(aus einer Angabe im Eintrag, nicht aus der Struktur)') : '') + '\n' + t('Klick öffnet den Eintrag')}</title>
              </g>
            ))}
          </g>
        )
      })}
    </Leinwand>
    </>
  )
}

const ORDNER_FARBEN = ['#2E8B57', '#B23A48', '#00838F', '#8D6E63', '#C08A1E', '#5C6B7A', '#7A9A3B']

// Seitenleiste des Gedächtnisses: Breite per Ziehen am linken Rand (Rückmeldung vom 07.11.2026: „kann man nicht verkleinern und
// vergrößern … ab einem bestimmten Punkt die Ansicht ganz einklappt. Kann man dann über Klicken und Ziehen nach links
// wieder ausklappen“); 0 = eingeklappt, pro Rechner gemerkt
const SEITE_SPEICHER = 'laborbuch.gedaechtnisSeite'
function gemerkteSeite(): number {
  try {
    const v = Number(localStorage.getItem(SEITE_SPEICHER) ?? 300)
    return Number.isFinite(v) && (v === 0 || (v >= 200 && v <= 640)) ? v : 300
  } catch {
    return 300
  }
}

function Gedaechtnis({ oeffne, farbeVon, projekte }: Props & { projekte: string[] }) {
  const [seite, setSeite] = useState(gemerkteSeite)
  const setzeSeite = (b: number) => {
    setSeite(b)
    try {
      localStorage.setItem(SEITE_SPEICHER, String(b))
    } catch {
      /* nur bis zum Neustart */
    }
  }
  const seiteZiehen = (start: ReactPointerEvent<HTMLDivElement>) => {
    const griff = start.currentTarget
    const rahmen = griff.parentElement?.getBoundingClientRect()
    if (!rahmen) return
    griff.setPointerCapture(start.pointerId)
    griff.classList.add('zieht')
    const bewegen = (e: PointerEvent) => {
      const b = rahmen.right - e.clientX
      setzeSeite(b < 150 ? 0 : Math.round(Math.min(640, Math.max(200, b))))
    }
    const los = () => {
      griff.classList.remove('zieht')
      griff.removeEventListener('pointermove', bewegen)
      griff.removeEventListener('pointerup', los)
    }
    griff.addEventListener('pointermove', bewegen)
    griff.addEventListener('pointerup', los)
  }
  const [netz, setNetz] = useState<GedaechtnisNetz | null>(null)
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [markiert, setMarkiert] = useState<string | null>(null)
  // Kugel (3D) oder flache Karte, je Rechner gemerkt; Vorgabe die Kugel (Wunsch vom 28.10.2026)
  const [ansicht, setAnsicht] = useState<'kugel' | 'karte'>(() => {
    try {
      return localStorage.getItem('gedaechtnisAnsicht') === 'karte' ? 'karte' : 'kugel'
    } catch {
      return 'kugel'
    }
  })
  const waehleAnsicht = (a: 'kugel' | 'karte') => {
    setAnsicht(a)
    try {
      localStorage.setItem('gedaechtnisAnsicht', a)
    } catch {
      /* ohne Speicher gilt die Wahl bis zum Neustart */
    }
  }
  useEffect(() => {
    void api.uebersicht.gedaechtnis().then(setNetz)
  }, [])
  const knoten3d = useMemo(
    () => (netz ? lege3D(netz.knoten.map((k) => ({ id: k.pfad, gruppe: k.ordner || 'Claude', gewicht: k.anzahl ? 4000 : k.zeichen })), netz.kanten, netz.start) : []),
    [netz]
  )
  const naben = useMemo(() => new Set(knoten3d.filter((k) => k.nabe).map((k) => k.id)), [knoten3d])
  useEffect(() => {
    setText(null)
    if (gewaehlt && gewaehlt !== 'Laborbuch/Einträge') void api.uebersicht.notiz(gewaehlt).then(setText)
  }, [gewaehlt])
  // Seitenverhältnis der sichtbaren Fläche (neben der Seitenleiste meist hochkant): das Netz wird in diesem Format
  // angeordnet, damit es die Fläche füllt; Mindestabstand nach dem Platz je Punkt
  const huelle = useRef<HTMLDivElement>(null)
  const [seiten, setSeiten] = useState(1.45)
  useEffect(() => {
    const h = huelle.current
    if (!h) return
    const ro = new ResizeObserver(() => {
      const f = h.querySelector('.leinwand')?.getBoundingClientRect()
      if (!f || f.width < 50 || f.height < 150) return
      const a = f.width / (f.height - 70)
      setSeiten((alt) => (Math.abs(alt - a) / alt > 0.15 ? a : alt))
    })
    ro.observe(h)
    return () => ro.disconnect()
  }, [netz])
  const B = Math.round(1300 * Math.sqrt(seiten))
  const H = Math.round(1300 / Math.sqrt(seiten))
  const knoten = useMemo<NetzKnoten[]>(() => {
    if (!netz) return []
    const abstand = 0.85 * Math.sqrt((B * H) / Math.max(1, netz.knoten.length))
    return ordneNetz(netz.knoten.map((k) => ({ id: k.pfad, gruppe: k.ordner || 'Claude', gewicht: k.anzahl ? 4000 : k.zeichen })), netz.kanten, netz.start, B, H, abstand)
  }, [netz, B, H])
  if (!netz) return <p className="klein uebersicht-meldung">{t('Notizen werden gelesen …')}</p>
  // nur der Laborbuch-Knoten, keine Notizen von Claude (z. B. in einem Testordner, der nur das Laborbuch enthält)
  if (!netz.knoten.some((k) => k.pfad !== 'Laborbuch/Einträge'))
    return <p className="klein uebersicht-meldung">{t('In diesem Ordner liegen keine Notizen von Claude (z. B. INDEX.md), nur das Laborbuch. Das Gedächtnis zeigt sie, sobald es welche gibt.')}</p>
  const gruppen = [...new Set(knoten.map((k) => k.gruppe))].sort()
  // Ordner eines Projekts (Name beginnt mit dem Projektnamen) in der Projektfarbe, die übrigen aus einer eigenen Reihe
  const projektVon = (g: string) => projekte.find((p) => g.toLowerCase().startsWith(p.toLowerCase()))
  const andere = gruppen.filter((g) => !projektVon(g))
  const farbe = (g: string) => {
    const p = projektVon(g)
    return p ? punktFarbe(farbeVon(p)) : ORDNER_FARBEN[andere.indexOf(g) % ORDNER_FARBEN.length]
  }
  const nachId = new Map(knoten.map((k) => [k.id, k]))
  // Größe am Bildschirm in px (bleibt beim Zoomen gleich)
  const radius = (k: NetzKnoten) => Math.min(11, 3.5 + Math.sqrt(k.gewicht) / 14)
  const beschriftung = (k: NetzKnoten) => (k.id === 'Laborbuch/Einträge' ? t('Laborbuch ({n} Einträge)', { n: String(netz.knoten.find((x) => x.pfad === k.id)?.anzahl) }) : name(k.id))
  // Beschriftungen nur, wo Platz ist (in Bildschirm-px gerechnet): gewählte und markierte zuerst, dann die großen;
  // beim Hineinzoomen werden es mehr
  const sichtbareNamen = (z: number) => {
    const belegt = knoten.map((k) => {
      const r = radius(k)
      return { x0: k.x * z - r, y0: k.y * z - r, x1: k.x * z + r, y1: k.y * z + r, id: k.id }
    })
    const zeigen = new Set<string>()
    const vorn = (k: NetzKnoten) => (k.id === gewaehlt ? 2 : 0) + (k.id === markiert ? 1 : 0)
    // Hauptknoten (meistverknüpft) vor den übrigen
    const nabe = (k: NetzKnoten) => (naben.has(k.id) ? 1 : 0)
    for (const k of [...knoten].sort((a, b) => vorn(b) - vorn(a) || nabe(b) - nabe(a) || b.gewicht - a.gewicht)) {
      const b = beschriftung(k).length * 6 + 4
      const r = radius(k)
      const kasten = { x0: k.x * z - b / 2, y0: k.y * z + r + 1, x1: k.x * z + b / 2, y1: k.y * z + r + 15 }
      const frei = belegt.every((p) => p.id === k.id || kasten.x1 < p.x0 || kasten.x0 > p.x1 || kasten.y1 < p.y0 || kasten.y0 > p.y1)
      if (!frei && !vorn(k)) continue
      zeigen.add(k.id)
      belegt.push({ ...kasten, id: k.id })
    }
    return zeigen
  }
  const nichtErreichbar = knoten.filter((k) => k.tiefe === null).sort((a, b) => a.id.localeCompare(b.id))
  // Seiten, die in jedem Projekt gleich heißen (PROJECT_STATE, AKTUELL, README), mit ihrem Ordner davor, sonst sind
  // sie im Netz nicht zu unterscheiden
  const name = (id: string) => {
    const teile = id.split('/')
    const n = teile.pop()!.replace(/\.md$/, '')
    return teile.length && /^(PROJECT_STATE|AKTUELL|README)$/i.test(n) ? `${teile.pop()} · ${n}` : n
  }
  const sel = gewaehlt ? nachId.get(gewaehlt) : null

  const fuss = (
    <span className="leinwand-info">
      {t('{n} Notizen, {m} Verweise; {u} nicht von INDEX.md aus erreichbar', { n: knoten.length, m: netz.kanten.length, u: nichtErreichbar.length })}
    </span>
  )
  const kopf = (
    <>
      <button type="button" className={'leinwand-chip' + (ansicht === 'kugel' ? ' an' : '')} onClick={() => waehleAnsicht('kugel')} title={t('Als drehbare Kugel zeigen')}>
        3D
      </button>
      <button type="button" className={'leinwand-chip' + (ansicht === 'karte' ? ' an' : '')} onClick={() => waehleAnsicht('karte')} title={t('Als flache Karte zeigen')}>
        {t('Karte')}
      </button>
    </>
  )

  return (
    <div className="gedaechtnis" ref={huelle}>
      {ansicht === 'kugel' ? (
        <Netz3D
          knoten={knoten3d}
          kanten={netz.kanten}
          farbe={farbe}
          beschriftung={(id) => (nachId.get(id) ? beschriftung(nachId.get(id)!) : name(id))}
          gewaehlt={gewaehlt}
          waehle={setGewaehlt}
          markiert={markiert}
          markiere={setMarkiert}
          kopf={kopf}
          fuss={fuss}
        />
      ) : (
      <Leinwand breite={B} hoehe={H} kopf={kopf} fuss={fuss}>
        {(z) => {
          const namen = sichtbareNamen(z)
          return (
            <>
              {netz.kanten.map((k) => {
                const a = nachId.get(k.von)
                const b = nachId.get(k.nach)
                if (!a || !b) return null
                const an = markiert === k.von || markiert === k.nach || gewaehlt === k.von || gewaehlt === k.nach
                return <line key={k.von + k.nach} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={an ? '#643779' : '#c9cfd8'} strokeWidth={(an ? 1.8 : 1) / z} />
              })}
              {knoten.map((k) => {
                const r = radius(k) / z
                const offen = k.tiefe === null
                return (
                  <g
                    key={k.id}
                    transform={`translate(${k.x} ${k.y})`}
                    className={'netz-knoten' + (gewaehlt === k.id ? ' an' : '')}
                    data-klick
                    onClick={() => setGewaehlt(k.id)}
                    onPointerEnter={() => setMarkiert(k.id)}
                    onPointerLeave={() => setMarkiert(null)}
                  >
                    {naben.has(k.id) && <circle r={r * 2.2} fill={farbe(k.gruppe)} opacity={0.16} />}
                    <circle
                      r={r}
                      fill={offen ? '#fff' : farbe(k.gruppe)}
                      stroke={farbe(k.gruppe)}
                      style={{ strokeWidth: (gewaehlt === k.id ? 3 : offen ? 2 : 1) / z }}
                      strokeDasharray={offen ? `${3 / z} ${2 / z}` : undefined}
                    />
                    {namen.has(k.id) && (
                      <text y={r + 11 / z} textAnchor="middle" style={{ fontSize: (naben.has(k.id) ? 11.5 : 10.5) / z, strokeWidth: 3 / z, fontWeight: naben.has(k.id) ? 600 : undefined }}>
                        {beschriftung(k)}
                      </text>
                    )}
                    <title>{k.id + '\n' + (offen ? t('nicht von INDEX.md aus erreichbar') : k.tiefe ? t('{n} Schritt(e) von INDEX.md', { n: k.tiefe }) : t('Einstieg'))}</title>
                  </g>
                )
              })}
            </>
          )
        }}
      </Leinwand>
      )}
      <div
        className={'gedaechtnis-griff' + (seite === 0 ? ' zu' : '')}
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Breite der Seitenleiste')}
        aria-valuenow={seite}
        tabIndex={0}
        title={seite === 0 ? t('Nach links ziehen öffnet die Seitenleiste wieder') : t('Ziehen: Breite · Doppelklick: zurücksetzen')}
        onPointerDown={seiteZiehen}
        onDoubleClick={() => setzeSeite(seite === 0 ? 300 : 300)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setzeSeite(seite === 0 ? 200 : Math.min(640, seite + 40))
          if (e.key === 'ArrowRight') setzeSeite(seite - 40 < 200 ? 0 : seite - 40)
        }}
      />
      {seite > 0 && (
      <aside className="gedaechtnis-seite" style={{ flexBasis: seite }}>
        {sel ? (
          <>
            <div className="gedaechtnis-titel">
              <strong>{name(sel.id)}</strong>
              <button type="button" onClick={() => setGewaehlt(null)} aria-label={t('Zurück zur Liste')}>
                ✕
              </button>
            </div>
            <p className="klein">
              {sel.id} · {sel.tiefe === null ? t('nicht von INDEX.md aus erreichbar') : sel.tiefe === 0 ? t('Einstieg für Claude') : t('{n} Schritt(e) von INDEX.md', { n: sel.tiefe })}
            </p>
            {sel.id === 'Laborbuch/Einträge' ? (
              <p className="klein">
                {t('Die Einträge des Laborbuchs stehen hier als ein Knoten.')}{' '}
                <button type="button" className="link-knopf" onClick={() => oeffne('')}>
                  {t('Zum Laborbuch')}
                </button>
              </p>
            ) : text === null ? (
              <p className="klein">{t('Wird gelesen …')}</p>
            ) : (
              <div className="text gedaechtnis-text" dangerouslySetInnerHTML={{ __html: chatHtml(text.replace(/^---\n[\s\S]*?\n---\n/, '')) }} />
            )}
          </>
        ) : (
          <>
            <div className="gedaechtnis-legende">
              {gruppen.map((g) => (
                <span key={g}>
                  <span className="punkt" style={{ background: farbe(g) }} /> {g}
                </span>
              ))}
            </div>
            {nichtErreichbar.length > 0 && (
              <>
                <h4>{t('Nicht von INDEX.md aus erreichbar')}</h4>
                <ul className="gedaechtnis-liste">
                  {nichtErreichbar.map((k) => (
                    <li key={k.id}>
                      <button type="button" className="link-knopf" onClick={() => setGewaehlt(k.id)}>
                        {k.id}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </aside>
      )}
    </div>
  )
}

export type Fokus = { nr: string } // neues Objekt je Klick, damit derselbe Eintrag noch einmal angefahren wird

export function Uebersicht({ farbeVon, oeffne, projekte, fokus }: Props & { projekte: string[]; fokus?: Fokus | null }) {
  const [reiter, setReiter] = useState<'stammbaum' | 'stoffe' | 'gedaechtnis'>(() => {
    try {
      const r = localStorage.getItem('laborbuch.uebersicht')
      return r === 'gedaechtnis' || r === 'stoffe' ? r : 'stammbaum'
    } catch {
      return 'stammbaum'
    }
  })
  // Stammbaum und Stoffdatenbank teilen Daten, Grundgerüst-Suche und Lagerorte (07.11.2026)
  const [laden, setLaden] = useState(0)
  const daten = useStammDaten(laden)
  const [struktur, setStruktur] = useState<string[] | null>(null)
  const [musterZeichnen, setMusterZeichnen] = useState(false)
  const [stoffFokus, setStoffFokus] = useState<{ id: string } | null>(null)
  const [lager, setLager] = useState<Record<string, LagerEintrag>>({})
  useEffect(() => {
    void api.lagerorte().then(setLager).catch(() => undefined)
  }, [laden])
  const lagerSetzen = async (schluessel: string, eintrag: LagerEintrag): Promise<string | null> => {
    const r = await api.lagerorteSetzen(schluessel, eintrag)
    if ('lagerorte' in r) setLager(r.lagerorte)
    return 'fehler' in r ? r.fehler : null
  }
  const ganzerBaum = useMemo(() => {
    if (!daten.reaktionen || !daten.quellen) return null
    const verweise: Verweis[] = daten.quellen.flatMap((q) => q.verweise.map((v) => ({ nr: q.nr, ziel: v.ziel, art: v.art, ...(v.ansatz ? { ansatz: v.ansatz } : {}), ...(v.mw ? { mw: v.mw } : {}), ...(v.stufe ? { stufe: v.stufe } : {}) })))
    return baueStammbaum(daten.reaktionen, verweise)
  }, [daten.reaktionen, daten.quellen])
  useEffect(() => {
    if (fokus) setReiter('stammbaum')
  }, [fokus])
  const waehle = (r: typeof reiter) => {
    setReiter(r)
    try {
      localStorage.setItem('laborbuch.uebersicht', r)
    } catch {
      /* egal */
    }
  }
  return (
    <div className="uebersicht">
      <div className="uebersicht-kopf">
        <h1>{t('Übersicht')}</h1>
        <div className="uebersicht-reiter" role="tablist">
          <button type="button" role="tab" aria-selected={reiter === 'stammbaum'} onClick={() => waehle('stammbaum')}>
            <BaumSymbol />
            {t('Stammbaum')}
          </button>
          <button type="button" role="tab" aria-selected={reiter === 'stoffe'} onClick={() => waehle('stoffe')} title={t('Alle Verbindungen als Liste, mit Lagerorten')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 3v6.5L4.6 18.2A1.9 1.9 0 0 0 6.3 21h11.4a1.9 1.9 0 0 0 1.7-2.8L15 9.5V3" />
              <path d="M8 3h8M6.5 15h11" />
            </svg>
            {t('Stoffe')}
          </button>
          <button type="button" role="tab" aria-selected={reiter === 'gedaechtnis'} onClick={() => waehle('gedaechtnis')}>
            <GehirnSymbol />
            {t('Gedächtnis')}
          </button>
        </div>
      </div>
      {musterZeichnen && ganzerBaum && (
        <EigeneWurzel>
          <Suspense fallback={null}>
            <Molekuelzeichner
              titel={t('Grundgerüst suchen')}
              ohneTabelle
              anfang={null}
              zusatz={null}
              uebernehmen={async (e) => {
                if (e.leer) return t('Bitte ein Grundgerüst zeichnen.')
                const muster = leseMolfile((await aromatischesMolfile(e.ket)) ?? '')
                if (!muster || !muster.atome.length) return t('Die Zeichnung ließ sich nicht lesen.')
                const ids: string[] = []
                for (const k of ganzerBaum.knoten) {
                  if (!k.smiles) continue
                  const m = leseMolfile((await aromatischesMolfile(k.smiles)) ?? '')
                  if (m && enthaelt(m, muster)) ids.push(k.id)
                }
                setStruktur(ids)
                setMusterZeichnen(false)
                return null
              }}
              schliessen={() => setMusterZeichnen(false)}
            />
          </Suspense>
        </EigeneWurzel>
      )}
      {reiter === 'stammbaum' ? (
        <Stammbaum
          farbeVon={farbeVon}
          oeffne={oeffne}
          fokus={fokus}
          daten={daten}
          neuLaden={() => setLaden((x) => x + 1)}
          struktur={struktur}
          setzeStruktur={setStruktur}
          strukturSuchen={() => setMusterZeichnen(true)}
          lager={lager}
          lagerSetzen={lagerSetzen}
          stoffFokus={stoffFokus}
        />
      ) : reiter === 'stoffe' ? (
        ganzerBaum && daten.quellen && daten.reaktionen ? (
          <Stoffdatenbank
            baum={ganzerBaum}
            quellen={daten.quellen}
            reaktionen={daten.reaktionen}
            namen={daten.namen}
            farbeVon={farbeVon}
            oeffne={oeffne}
            struktur={struktur}
            strukturWeg={() => setStruktur(null)}
            strukturSuchen={() => setMusterZeichnen(true)}
            lager={lager}
            lagerSetzen={lagerSetzen}
            imStammbaum={(id) => {
              setStoffFokus({ id })
              waehle('stammbaum')
            }}
          />
        ) : (
          <p className="klein uebersicht-meldung">{daten.fehler || t('Strukturen werden gelesen …')}</p>
        )
      ) : (
        <Gedaechtnis oeffne={oeffne} farbeVon={farbeVon} projekte={projekte} />
      )}
    </div>
  )
}
