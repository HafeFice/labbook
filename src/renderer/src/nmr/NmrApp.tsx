// Laborbuch NMR: eigene NMR-Auswertung im eigenen Fenster (Wunsch vom 25.10.2026: die häufigen Funktionen von
// MestReNova, ohne MestReNova). Aufbau seit dem Umbau vom 17.11.2026 (Rückmeldung: Funktionen lagen verstreut und zum Teil
// doppelt vor, Symbole und Namen waren nicht eindeutig): oben ein Band mit vier Reitern, jede Funktion steht an genau
// einer Stelle.
//   Datei         Spektren hinzufügen (auch aus anderen Einträgen), an- und ausklicken, überlagert oder gestapelt,
//                 Kopieren, Speichern, in den Eintrag
//   Verarbeitung  Gewichtung, Datenpunkte, Phase, Basislinie, Glätten, Referenz; die Einstellungen klappen am Knopf auf
//   Analyse       Peaks (automatisch, ab einer Schwelle, einzeln), Integrale, Abstand zweier Linien (Kopplung)
//   Ansicht       Raster, Beschriftungen, Integralkurven, Linienfarbe
// Rechts in der Zeile der Reiter, immer zu sehen: Zoomen, hinein, heraus, ganzer Bereich, Höhe, Rückgängig.
// Links die Listen (Integrale, Multipletts, Peaks) und darunter immer der Bericht.
// Bedienung wie in MestReNova (Video vom 26.10.2026): Z Zoomen, I Integrieren, K Peaks ab einer Schwelle (Rahmen
// aufziehen, die untere Kante ist die Schwelle), Umschalt+K einzelner Peak (der Zeiger springt auf die Spitze), J Abstand
// messen, L Referenz (Peak anklicken, Liste der Lösungsmittel). Ein angeklicktes Integral lässt sich an den Rändern
// ziehen und im Reiter Integrale genau einstellen (Von, Bis, normierter Wert). Dazu wie in Laborbuch LC-MS: Mausrad Höhe
// (die Grundlinie bleibt dabei stehen), Umschalt+Mausrad Breite, Strg+Ziehen integriert, Strg+Umschalt+Ziehen entfernt
// Integrale, Alt+Klick teilt, Doppelklick alles, Strg+C Bild, Strg+Z/Strg+Y, R Höhe, F alles, P Peaks automatisch,
// A Autophase, B Basislinie. Rechte Maustaste: ziehen verschiebt das Spektrum, ein Klick öffnet das Menü (auf einer
// Peak-Beschriftung: Peak entfernen, alle entfernen). Was unter dem Zeiger liegt (Beschriftung, Integralklammer,
// Integralkurve), wird hervorgehoben; an Klammer und Kurve lassen sich die Ränder jedes Integrals ziehen, die Kurven
// selbst nach oben und unten. Das Fenster ist ein eigenes Programm: in der Oberfläche keine Verweise auf andere Programme.
// Gerechnet wird mit src/shared/nmr (an echten Messungen gegen TopSpin geprüft); die Rohdaten bleiben unverändert,
// gespeichert wird die Auswertung im Eintrag.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { autoPhase, basislinieVon, leseMessung, phase, phaseWie, ppmAchse, savitzkyGolay, transformiere, VORGABEN, type Einstellungen, type Messung } from '../../../shared/nmr/verarbeitung'
import { bericht, findePeaks, gipfel, integralBereiche, integriere, LM_SIGNALE, lmSignaleVoll, loesungsmittelSignale, loesungsmittelText, multiplett, rauschen, type Achse, type Art, type LmSignal, type Multiplett, type Peak } from '../../../shared/nmr/analyse'
import { bezugNach, INTEGRAL_HOEHE, leseAuswertung, type NmrAuswertung, type NmrIntegral } from '../../../shared/nmr/auswertung'
import { brukerSpektrum } from '../../../shared/bruker'
import { signalBereich } from '../../../shared/nmrBeschriftung'
import { SvgKontext } from '../../../shared/svgKontext'
import { nmr, type Geladen, type Paket } from './api'
import { NmrZweiD } from './NmrZweiD'
import { AndockKnoepfe, AndockReiter, useAndock, type ReiterBefehl } from './AndockKopf'
import { appName, t } from '../../../shared/sprache'
import { dezimal } from '../format'
import { kopfStil } from '../farben'
import { GlobaleTipps } from '../GlobaleTipps'
import { geometrie, integralBand, ppmVonX, RAND, RASTER_FOLGE, SCHRIFT, trifft, wertAusY, xVon, yAusWert, zeichne, type Abstand, type Ansicht, type Auswahl, type Raster, type Treffer, type Zeichnung } from './zeichnen'
import { Aufklapp, Gruppe, Klein, Knopf, Punkt, Regler, Wahl, Zahlfeld } from './Band'
import { SpektrumWahl } from './SpektrumWahl'
import { SYM } from './symbole'

type Reiter = 'Datei' | 'Verarbeitung' | 'Analyse' | 'Ansicht'
const REITER: Reiter[] = ['Datei', 'Verarbeitung', 'Analyse', 'Ansicht']
type Tafel = 'Integrale' | 'Multipletts' | 'Peaks'
const TAFELN: Tafel[] = ['Integrale', 'Multipletts', 'Peaks']
// schwelle: Peaks ab einer Höhe in einem aufgezogenen Bereich; einzeln: der Peak unter dem Zeiger; abstand: Abstand
// zweier Linien in Hz (Kopplungskonstante); phase: Phase von Hand mit der Maus (ziehen: 0. bzw. 1. Ordnung, Klick: Drehpunkt)
type Werkzeug = 'zoom' | 'integral' | 'schwelle' | 'einzeln' | 'abstand' | 'referenz' | 'phase'
// Linienfarbe des Spektrums (Wunsch: wählbar); gilt für alle Messungen, je Rechner gemerkt.
// Vorgabe: erst Blau, am 11.11.2026 Schwarz („nehmen wir doch lieber Schwarz“), seit 17.11.2026 wieder Blau
// („Standardlinienfarbe in dem Blau finde ich doch besser“). Der Schlüssel ist jedes Mal neu, damit die bis dahin
// gemerkte Vorgabe nicht weiter gilt.
const LINIENFARBEN = [
  { name: 'Blau', wert: '#1d4ed8' },
  { name: 'Schwarz', wert: '#2b2f36' },
  { name: 'Rot', wert: '#c62828' },
  { name: 'Grün', wert: '#2e7d32' },
  { name: 'Lila', wert: '#7b3fa0' }
]
const FARBE_SCHLUESSEL = 'laborbuch-nmr-linienfarbe-3'
// Raster der Ansicht, je Rechner gemerkt (ein Klick schaltet weiter: senkrecht, waagrecht, beides, aus)
const RASTER_SCHLUESSEL = 'laborbuch-nmr-raster'
function gemerktesRaster(): Raster {
  try {
    const r = localStorage.getItem(RASTER_SCHLUESSEL) as Raster | null
    if (r && RASTER_FOLGE.includes(r)) return r
  } catch {
    // ohne Speicher die Vorgabe
  }
  return 'aus'
}
// Dichte des Rasters: 1 grob, 2 mittel (Vorgabe), 3 fein
const DICHTE_SCHLUESSEL = 'laborbuch-nmr-raster-dichte'
function gemerkteDichte(): 1 | 2 | 3 {
  try {
    const d = Number(localStorage.getItem(DICHTE_SCHLUESSEL))
    if (d === 1 || d === 2 || d === 3) return d
  } catch {
    // ohne Speicher die Vorgabe
  }
  return 2
}
function gemerkteFarbe(): string {
  try {
    const f = localStorage.getItem(FARBE_SCHLUESSEL)
    if (f && /^#[0-9a-f]{6}$/i.test(f)) return f
  } catch {
    // ohne Speicher die Vorgabe
  }
  return LINIENFARBEN[0].wert
}
// Integralkurven heben sich von der Linie ab: grün, bei grünlicher Linie blau
function integralFarbe(linie: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(linie.slice(i, i + 2), 16))
  return g > r && g > b ? '#1f5fbf' : '#2e7d32'
}
// überlagerte Spektren der Reihe nach (ohne Blau, das hat das Hauptspektrum)
const FARBEN = ['#d9822b', '#2b2f36', '#2e7d32', '#8e44ad', '#c62828', '#0e7490']
const ARTEN: (Art | 'auto')[] = ['auto', 's', 'd', 't', 'q', 'p', 'dd', 'dt', 'td', 'ddd', 'm']
const SI_WAHL = [16384, 32768, 65536, 131072, 262144]
// Tasten und Maus, für das Feld „Tasten“ in der Fußzeile (vorher eine lange Zeile, die rechts abgeschnitten war)
const TASTEN: [string, string][] = [
  ['Z', 'Zoomen: Bereich aufziehen'],
  ['I', 'Integrieren: Bereich aufziehen (auch Strg+Ziehen)'],
  ['K', 'Peaks ab einer Schwelle: Rahmen aufziehen'],
  ['Umschalt+K', 'Einzelnen Peak setzen'],
  ['J', 'Abstand zweier Linien messen (Kopplung)'],
  ['L', 'Referenz setzen; das gewählte Lösungsmittel steht dann über dem Peak'],
  ['P', 'Automatische Peaks an oder aus'],
  ['A', 'Phase automatisch'],
  ['B', 'Basislinie an oder aus'],
  ['F', 'Ganzer Messbereich (auch Doppelklick)'],
  ['R', 'Höhe anpassen'],
  ['+ / −', 'Hinein- und herauszoomen'],
  ['Mausrad', 'Höhe; mit Umschalt die Breite'],
  ['Rechte Maustaste', 'Ziehen verschiebt, Klick öffnet das Menü'],
  ['Alt+Klick', 'Integral an dieser Stelle teilen'],
  ['Strg+Umschalt+Ziehen', 'Integrale im Bereich entfernen'],
  ['← / →', 'Voriges, nächstes Integral'],
  ['Entf', 'Gewähltes Integral oder gewählten Peak entfernen'],
  ['Strg+C', 'Bild kopieren'],
  ['Strg+Z / Strg+Y', 'Rückgängig, wiederholen'],
  ['Esc', 'Werkzeug und Auswahl zurück']
]

type Fertig = { y: Float64Array; achse: Achse }
// geladenes Vergleichsspektrum; ob es zu sehen ist und wie weit es senkrecht verschoben ist, steht in der Auswertung
// (NmrAuswertung.ueberlagert), damit Rückgängig beides mitnimmt
type Vergleich = { name: string; pfad: string; experiment: string; m: Messung; e: Einstellungen; fertig: Fertig; farbe: string }
// index: Stelle in NmrAuswertung.ueberlagert (darüber wird geändert und entfernt)
type Ueberlagert = Vergleich & { sichtbar: boolean; versatz: number; index: number }
type PeakH = Peak & { hand?: boolean }

const zahl = (v: number, s = 2) => dezimal(v.toFixed(s))
// höchster Wert eines Spektrums (gemerkt, die Spektren ändern sich nicht, nur ihre Verarbeitung erzeugt neue)
const hoechste = new WeakMap<Float64Array, number>()
function hoechster(y: Float64Array): number {
  let h = hoechste.get(y)
  if (h === undefined) {
    h = 0
    for (let i = 0; i < y.length; i++) if (y[i] > h) h = y[i]
    hoechste.set(y, h)
  }
  return h
}
const kurz = (pfad: string) => (pfad.split('/').pop() ?? pfad).replace(/\.zip$/i, '')

// Verarbeitung von der fid bis zum fertigen Realteil; t: schon transformiert (ohne Phase), wird nicht verändert. Beim
// Ziehen der Phase mit der Maus ändert sich nur die Phase, die Transformation bleibt dieselbe.
function rechne(m: Messung, e: Einstellungen, t = transformiere(m, e)): Fertig {
  const re = new Float64Array(t.re)
  const im = new Float64Array(t.im)
  phase(re, im, e.ph0, e.ph1)
  let y: Float64Array = re
  const b = basislinieVon(y, e)
  if (b) y = y.map((v, i) => v - b[i])
  if (e.glaetten > 0) y = savitzkyGolay(y, e.glaetten)
  const a = ppmAchse(m, y.length, e.verschiebung)
  return { y, achse: { ...a, n: y.length, sf_MHz: m.sf_MHz } }
}

// Ausgangspunkt einer neuen Auswertung: TopSpins Einstellungen, Phase passend zu TopSpins Spektrum (wenn da), sonst
// automatisch; Basislinie an
function startEinstellungen(m: Messung, r1: Float32Array | null, spiegeln = false): Einstellungen {
  const e: Einstellungen = { ...VORGABEN, ...m.topspin, basislinie: 'whittaker', ph0: 0, ph1: 0, verschiebung: 0, glaetten: 0, ...(spiegeln ? { spiegeln: true } : {}) }
  if (m.kern === '13C' && !m.topspin.lb) e.lb = 1
  const t = transformiere(m, r1 ? { ...e, si: r1.length } : e)
  const [p0, p1] = r1 ? phaseWie(t.re, t.im, r1) : autoPhase(t.re, t.im)
  return { ...e, ph0: Math.round(p0 * 10) / 10, ph1: Math.round(p1 * 10) / 10 }
}

function r1Aus(p: Paket): Float32Array | null {
  if (!p.r1 || !p.procs) return null
  try {
    return brukerSpektrum(p.procs, p.acqus, p.r1).werte
  } catch {
    return null
  }
}

// Vergleichsspektrum laden und wie eine neue Messung verarbeiten; überlagern lassen sich nur Spektren desselben Kerns
async function ladeVergleich(pfad: string, experiment: string | undefined, kern: string, farbe: string): Promise<Vergleich | { fehler: string; kernFalsch?: boolean }> {
  const p = await nmr.fremd(pfad, experiment)
  if ('fehler' in p) return p
  if (p.zweiD) return { fehler: t('{name} ist eine 2D-Messung; überlagern lassen sich nur 1D-Spektren.', { name: kurz(pfad) }), kernFalsch: true }
  const m = leseMessung(p.acqus, p.fid, p.procs, p.titel)
  if (m.kern !== kern) return { fehler: t('{name} ist ein {kern}-Spektrum; überlagern lassen sich nur {soll}-Spektren.', { name: kurz(pfad), kern: m.kern, soll: kern }), kernFalsch: true }
  const e = startEinstellungen(m, r1Aus(p))
  return { name: kurz(pfad), pfad, experiment: p.experiment, m, e, fertig: rechne(m, e), farbe }
}
// größter Wert eines Spektrums im Ausschnitt
function maxImAusschnitt(f: Fertig, v: { links: number; rechts: number }): number {
  const schritt = (f.achse.ppmLinks - f.achse.ppmRechts) / (f.achse.n - 1)
  const i0 = Math.max(0, Math.floor((f.achse.ppmLinks - v.links) / schritt))
  const i1 = Math.min(f.achse.n - 1, Math.ceil((f.achse.ppmLinks - v.rechts) / schritt))
  let max = 0
  for (let i = i0; i <= i1; i++) if (f.y[i] > max) max = f.y[i]
  return max
}

// automatische Integralbereiche (nur 1H): aus den Peaks, geteilt, wo die Linie zur Grundlinie zurückkehrt; ohne
// winzige Bereiche
// Rückmeldung vom 05.11.2026 („häufig etwas willkürlich“): Wasser bekommt kein Integral (breit, Lage schwankt,
// sagt nichts über die Probe); die Mindestgröße (3 %, wie beim Bezug auf 1 H) gilt am größten Signal ohne Lösungsmittel
// und Wasser, vorher 1 % am größten überhaupt, oft dem Lösungsmittel. lm: Lösungsmittel der Messung, auf der Achse,
// auf der integriert wird (beim ersten Öffnen nicht referenziert, daher ±0,15 ppm)
// Lösungsmittel, das beim Eichen zugeordnet wurde (Taste L), an seiner jetzigen Lage; vorher keins. Bis 0.99.4 galten
// die erwarteten Lagen aus der Tabelle, auch im ungeeichten Spektrum; dort traf das oft ein Signal der Probe
// (Wunsch vom 19.11.2026: „automatische Peakerfassung ohne vorherige LM Zuordnung. Falls LM schon zugeordnet wird,
// dann nicht nochmal das Lösungsmittel umsetzen auf einen anderen Peak“).
function zugeordnetesLm(x: NmrAuswertung | null | undefined): LmSignal[] {
  if (!x?.lmMarke) return []
  const ppm = x.lmMarke.ppm + x.einstellungen.verschiebung
  return [/H₂O|HDO/.test(x.lmMarke.text) ? { ppm, art: '', wasser: true } : { ppm, art: '' }]
}

function autoIntegrale(f: Fertig, schwelle: number, lm: LmSignal[] = []): NmrIntegral[] {
  const peaks = findePeaks(f.y, f.achse, { schwelle })
  const trifft = (b: { von: number; bis: number }, x: LmSignal) => x.ppm <= Math.max(b.von, b.bis) + 0.15 && x.ppm >= Math.min(b.von, b.bis) - 0.15
  const bereiche = integralBereiche(f.y, f.achse, peaks).filter((b) => !lm.some((x) => x.wasser && trifft(b, x)))
  const flaechen = bereiche.map((b) => integriere(f.y, f.achse, b))
  const probe = flaechen.filter((_, i) => !lm.some((x) => trifft(bereiche[i], x)))
  const groesste = Math.max(0, ...(probe.length ? probe : flaechen))
  // auto: automatisch gesetzt (seit 11.11.2026; „Automatische entfernen“ in der Liste links nimmt nur diese weg)
  return bereiche.filter((_, i) => flaechen[i] >= 0.03 * groesste).map((b) => ({ von: b.von, bis: b.bis, auto: true as const }))
}

// Lösungsmittel zur Auswahl beim Referenzieren (Fulmer et al., Organometallics 2010, 29, 2176): gleicher Kern, das
// der Messung zuerst, gleiche Namen nur einmal
const LM_NAMEN: Record<string, string> = { CDCL3: 'CDCl3', DMSO: 'DMSO-d6', 'DMSO-D6': 'DMSO-d6', MEOD: 'CD3OD', CD3OD: 'CD3OD', D2O: 'D2O', ACETONE: 'Aceton-d6', 'ACETONE-D6': 'Aceton-d6', CD3CN: 'CD3CN', C6D6: 'C6D6', CD2CL2: 'CD2Cl2' }
function loesungsmittelListe(kern: string, messung: string): { name: string; signale: LmSignal[] }[] {
  const gesehen = new Set<string>()
  const aus: { name: string; signale: LmSignal[] }[] = []
  const namen = Object.keys(LM_SIGNALE).sort((a, b) => Number(b === messung.toUpperCase()) - Number(a === messung.toUpperCase()))
  for (const n of namen) {
    const signale = lmSignaleVoll(n, kern)
    const schluessel = signale.map((x) => x.ppm).join('|')
    if (!signale.length || gesehen.has(schluessel)) continue
    gesehen.add(schluessel)
    aus.push({ name: loesungsmittelText(LM_NAMEN[n] ?? n), signale })
  }
  return aus
}

// Referenz geändert (Lösungsmittel, Zahlfeld, Zurücksetzen): Integrale und Peak-Kästen wandern mit dem Spektrum mit.
// Vorher blieben sie in ppm stehen und lagen danach neben ihren Peaks (Bild vom 05.11.2026: automatische
// Integrale beim ersten Öffnen, dann auf CD3OD 3,31 geeicht, alle um 0,09 ppm daneben)
function mitEinstellungen(x: NmrAuswertung, e: Einstellungen): NmrAuswertung {
  const d = e.verschiebung - x.einstellungen.verschiebung
  if (!d) return { ...x, einstellungen: e }
  const mit = <T extends { von: number; bis: number }>(b: T): T => ({ ...b, von: b.von + d, bis: b.bis + d })
  return { ...x, einstellungen: e, integrale: x.integrale.map(mit), peakBereiche: x.peakBereiche.map(mit) }
}

export function NmrApp() {
  const [geladen, setGeladen] = useState<Geladen | null>(null)
  const [zweiD, setZweiD] = useState<Geladen | null>(null)
  const [fehler, setFehler] = useState('')
  const andock = useAndock()
  const [m, setM] = useState<Messung | null>(null)
  const [a, setA] = useState<NmrAuswertung | null>(null)
  const [verlauf, setVerlauf] = useState<NmrAuswertung[]>([])
  const [vorwaerts, setVorwaerts] = useState<NmrAuswertung[]>([])
  const [reiter, setReiter] = useState<Reiter>('Analyse')
  const [tafel, setTafel] = useState<Tafel>('Integrale')
  const [ansicht, setAnsicht] = useState<Ansicht | null>(null)
  const [meldung, setMeldung] = useState('')
  const [zeiger, setZeiger] = useState<{ ppm: number; wert: number; y: number; fang?: boolean } | null>(null)
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('zoom')
  const [gewaehlt, setGewaehlt] = useState<number | null>(null)
  const [amRand, setAmRand] = useState(false)
  // Menü der rechten Maustaste: auf einem Integral, auf einer Peak-Beschriftung (peak: seine Lage) oder daneben
  const [menue, setMenue] = useState<{ x: number; y: number; ppm: number; integral: number | null; peak?: number } | null>(null)
  const [frage, setFrage] = useState<{ art: 'bezug' | 'referenz'; index?: number; ppm?: number; wert: string } | null>(null)
  const [weitere, setWeitere] = useState<{ pfad: string; name: string }[]>([])
  // geladene Vergleichsspektren (auch entfernte bleiben, bis das Fenster schließt: Rückgängig holt sie ohne neues Lesen zurück)
  const [vergleiche, setVergleiche] = useState<Vergleich[]>([])
  const [wahlOffen, setWahlOffen] = useState(false)
  const [raster, setRasterStand] = useState<Raster>(gemerktesRaster)
  const [rasterDichte, setRasterDichteStand] = useState<1 | 2 | 3>(gemerkteDichte)
  const [integralKurven, setIntegralKurven] = useState(true)
  const [schilderAn, setSchilderAn] = useState(true)
  const [linienfarbe, setLinienfarbe] = useState(gemerkteFarbe)
  // was unter dem Zeiger liegt (Peak-Beschriftung, Integral, Integralkurve, Griff eines überlagerten Spektrums), wird
  // hervorgehoben; treffer: wo zuletzt was gezeichnet wurde
  const [ziel, setZiel] = useState<{ peak: number } | { integral: number; kurve?: boolean } | { griff: number } | null>(null)
  const [schiebt, setSchiebt] = useState(false)
  // Peakliste: in der Tabelle gewählter Peak (ppm), im Spektrum immer beschriftet und markiert
  const [peakGewaehlt, setPeakGewaehlt] = useState<number | null>(null)
  // Abstand zweier Linien (Werkzeug J): bleibt stehen, bis neu gemessen oder Esc gedrückt wird
  const [abstand, setAbstand] = useState<Omit<Abstand, 'text'> | null>(null)
  // was das Werkzeug Schwelle beim Loslassen setzen würde (rote Striche über den Peaks)
  const [peakVorschau, setPeakVorschau] = useState<Peak[]>([])
  // umlaufende Strichlinie der Auswahl beim Ziehen
  const [ameisen, setAmeisen] = useState(0)
  // kurz „kopiert“ am Knopf zeigen (Rückmeldung vom 17.11.2026: „Bericht kopieren macht zurzeit nichts“; die Meldung
  // stand nur klein in der Fußzeile)
  const [kopiert, setKopiert] = useState<'bericht' | 'bild' | 'peaks' | 'eintrag' | null>(null)
  const [tastenOffen, setTastenOffen] = useState(false)
  const tastenKnopf = useRef<HTMLButtonElement>(null)
  // dieselbe Liste am Info-Knopf oben rechts neben den Zoom-Knöpfen (Wunsch vom 19.11.2026): beim Daraufzeigen offen,
  // solange die Maus auf Knopf oder Liste ist; ein Klick hält sie fest, bis man daneben klickt oder Esc drückt
  const [infoOffen, setInfoOffen] = useState<'nein' | 'zeigen' | 'fest'>('nein')
  const infoKnopf = useRef<HTMLButtonElement>(null)
  const infoUhr = useRef<number | undefined>(undefined)
  const infoRein = () => {
    window.clearTimeout(infoUhr.current)
    setInfoOffen((x) => (x === 'nein' ? 'zeigen' : x))
  }
  const infoRaus = () => {
    window.clearTimeout(infoUhr.current)
    infoUhr.current = window.setTimeout(() => setInfoOffen((x) => (x === 'zeigen' ? 'nein' : x)), 350)
  }
  const infoZu = useCallback(() => setInfoOffen('nein'), [])
  useEffect(() => () => window.clearTimeout(infoUhr.current), [])
  // Phase von Hand: Drehpunkt der 1. Ordnung (ppm) und die Phase beim Start (Abbrechen stellt sie wieder her)
  const [drehpunkt, setDrehpunkt] = useState<number | null>(null)
  const phaseVorher = useRef<{ ph0: number; ph1: number } | null>(null)
  // zuletzt benutztes Verfahren der Basislinie (B und der Knopf schalten zwischen ihm und „aus“)
  const letzteBasis = useRef<'whittaker' | 'polynom'>('whittaker')
  const treffer = useRef<Treffer>({ peaks: [], integrale: [], griffe: [] })
  const waehleFarbe = (f: string) => {
    setLinienfarbe(f)
    try {
      localStorage.setItem(FARBE_SCHLUESSEL, f)
    } catch {
      // nur für diese Sitzung
    }
  }
  const setRaster = (r: Raster) => {
    setRasterStand(r)
    try {
      localStorage.setItem(RASTER_SCHLUESSEL, r)
    } catch {
      // nur für diese Sitzung
    }
  }
  const setRasterDichte = (d: 1 | 2 | 3) => {
    setRasterDichteStand(d)
    try {
      localStorage.setItem(DICHTE_SCHLUESSEL, String(d))
    } catch {
      // nur für diese Sitzung
    }
  }
  const zeigeKopiert = (was: NonNullable<typeof kopiert>) => {
    setKopiert(was)
    setTimeout(() => setKopiert((x) => (x === was ? null : x)), 1600)
  }
  const stempel = useRef<unknown>(null)
  const r1 = useRef<Float32Array | null>(null)
  const flaeche = useRef<HTMLCanvasElement>(null)
  const huelle = useRef<HTMLDivElement>(null)
  const [groesse, setGroesse] = useState({ b: 900, h: 500 })

  // Laden (auch beim Wechsel des Experiments)
  const ladeNr = useRef(0)
  const lade = useCallback(async (experiment?: string) => {
    const nr = ++ladeNr.current
    setFehler('')
    // Ungespeichertes zuerst sichern: der Hauptprozess speichert unter dem gerade geladenen Experiment, und das wechselt
    // mit nmr.laden (sonst konnte die Auswertung des alten Experiments unter dem neuen landen)
    if (ausstehend.current) speichern()
    const r = await nmr.laden(experiment)
    if (nr !== ladeNr.current) return
    if ('fehler' in r) return setFehler(r.fehler)
    // 2D-Messung: eigene Ansicht (NmrZweiD), ohne Verarbeitung und ohne gespeicherte Auswertung
    if (r.paket.zweiD) {
      setM(null)
      setA(null)
      setGeladen(null)
      setVergleiche([])
      setZweiD(r)
      return
    }
    setZweiD(null)
    const messung = leseMessung(r.paket.acqus, r.paket.fid, r.paket.procs, r.paket.titel)
    r1.current = r1Aus(r.paket)
    const gespeichert = r.auswertung ? leseAuswertung(r.auswertung.daten, r.paket.pfad, r.paket.experiment) : null
    stempel.current = r.auswertung?.stempel ?? null
    let neu: NmrAuswertung
    if (gespeichert) neu = gespeichert
    else {
      const e = startEinstellungen(messung, r1.current)
      neu = {
        version: 1,
        messung: r.paket.pfad,
        experiment: r.paket.experiment,
        einstellungen: e,
        integrale: [],
        bezug: null,
        peakSchwelle: 12,
        // neu geöffnet: keine automatischen Peaks und Integrale, erst auf Klick (Rückmeldung vom 18.11.2026)
        peaksAus: true,
        peakBereiche: [],
        peaksWeg: [],
        peaksHand: [],
        stapeln: false,
        integralHoehe: INTEGRAL_HOEHE,
        ueberlagert: []
      }
    }
    setM(messung)
    setA(neu)
    ausstehend.current = false
    setAenderungen(0)
    setVerlauf([])
    setVorwaerts([])
    setAnsicht(null)
    setGeladen(r)
    setVergleiche([])
    setGewaehlt(null)
    setAbstand(null)
    setTafel(messung.kern === '1H' ? 'Integrale' : 'Multipletts')
    document.title = `${appName()} NMR · ${kurz(r.paket.pfad)}`
    // weitere Messungen des Eintrags (erst danach darf das Fenster sie lesen), dann die gemerkten Vergleichsspektren
    // wieder dazu (der Reihe nach, damit die Farben gleich bleiben)
    const w = await nmr.weitere()
    if (nr !== ladeNr.current) return
    setWeitere(w)
    const da: Vergleich[] = []
    const falsch: string[] = []
    for (const u of neu.ueberlagert) {
      const v = await ladeVergleich(u.pfad, u.experiment, messung.kern, FARBEN[da.length % FARBEN.length])
      if (nr !== ladeNr.current) return
      if ('fehler' in v) {
        // gerade nicht lesbar (z. B. Nextcloud noch nicht fertig): bleibt gemerkt; anderer Kern: fällt weg
        if (v.kernFalsch) falsch.push(u.pfad)
        continue
      }
      da.push(v)
      setVergleiche([...da])
    }
    // vom jetzigen Stand aus, nicht vom Stand beim Laden: sonst gingen Änderungen verloren, die gemacht wurden, während
    // die Vergleichsspektren noch luden (Durchsicht vom 17.11.2026)
    const jetzt = aJetzt.current ?? neu
    if (falsch.length) setzeA({ ...jetzt, ueberlagert: jetzt.ueberlagert.filter((u) => !falsch.includes(u.pfad)) })
  }, [])
  useEffect(() => {
    void lade()
  }, [lade])

  // fertiges Spektrum (nur neu, wenn sich die Verarbeitung ändert); die Transformation nur, wenn sich Fensterfunktion
  // oder Punktzahl ändern
  const e = a?.einstellungen
  const transformiert = useMemo(() => (m && e ? transformiere(m, e) : null), [m, e?.fenster, e?.lb, e?.gb, e?.si, e?.spiegeln])
  const fertig = useMemo(() => (m && e && transformiert ? rechne(m, e, transformiert) : null), [m, e, transformiert])
  // Peaks und Multipletts laufen beim Ziehen (Phase von Hand, Regler) einen Moment nach: so folgt die Linie flüssig
  // (an einer echten Messung brauchten sie zusammen rund 20 ms je Bild, die Basislinie weitere 25 ms)
  const fertigSpaet = useDeferredValue(fertig)
  const aSpaet = useDeferredValue(a)
  // Rauschen des fertigen Spektrums (für die Frage, ob unter dem Zeiger eine Spitze liegt)
  const rausch = useMemo(() => (fertig ? rauschen(fertig.y) : 0), [fertig])
  // Peaks: automatisch (Schwelle × Rauschen, abschaltbar mit P; dazu mindestens halb so viel Prominenz, damit
  // Rauschwellen auf breiten Signalen nicht mitzählen) und von Hand: ab einer Schwelle in einem aufgezogenen Bereich
  // (K) oder einzeln (Umschalt+K, der Gipfel an der gemerkten Stelle, bis 0,6 Hz daneben). Was doppelt ist (unter
  // 0,25 Hz), nur einmal, von Hand gesetzt geht vor; per Rechtsklick entfernte (bis 0,5 Hz daneben) nicht
  const peaks: PeakH[] = useMemo(() => {
    const fertig = fertigSpaet
    const a = aSpaet
    if (!fertig || !a) return []
    const alleAuto: PeakH[] = a.peaksAus ? [] : findePeaks(fertig.y, fertig.achse, { schwelle: a.peakSchwelle, prominenz: a.peakSchwelle / 2 })
    // „Automatisch“ setzt die deutlichen Peaks: mindestens so viele Prozent des höchsten Signals der Probe (Vorgabe 4 %
    // bei ¹H, sonst 0; einstellbar am Knopf). Bis 17.11.2026 abends wurden alle über dem Rauschen gesetzt und die kleinen
    // nur nicht beschriftet; das sah wie ein Fehler aus („nicht alle gepickten Peaks werden beschriftet“). Kleinere setzt
    // man mit „Ab Schwelle“ oder „Einzeln“. Das Lösungsmittel zählt nicht als höchstes Signal, aber erst, wenn es mit L
    // zugeordnet ist (¹H ±0,05 ppm, sonst ±0,7 ppm um das zugeordnete Signal: ein Septett wie DMSO-d6 im ¹³C ist
    // 1,3 ppm breit). Bis 0.99.4 galt die erwartete Lage, ±0,15 bzw. ±1,7 ppm, auch im ungeeichten Spektrum.
    const anteil = (a.peakAnteil ?? (m?.kern === '1H' ? 4 : 0)) / 100
    const lm = zugeordnetesLm(a).map((x) => x.ppm)
    const probe = alleAuto.filter((p) => !lm.some((l) => Math.abs(l - p.ppm) < (m?.kern === '1H' ? 0.05 : 0.7)))
    const bezug = (probe.length ? probe : alleAuto).reduce((h, p) => Math.max(h, p.hoehe), 0)
    const auto: PeakH[] = anteil > 0 ? alleAuto.filter((p) => p.hoehe >= anteil * bezug) : alleAuto
    const bereich: PeakH[] = a.peakBereiche.flatMap((b) => findePeaks(fertig.y, fertig.achse, { von: b.von, bis: b.bis, schwelle: 3, anteil: 0 }).filter((p) => p.hoehe >= b.min)).map((p) => ({ ...p, hand: true }))
    const einzeln: PeakH[] = a.peaksHand.flatMap((h) => {
      const g = gipfel(fertig.y, fertig.achse, h + a.einstellungen.verschiebung, 0.6 / fertig.achse.sf_MHz)
      return g ? [{ ...g, hand: true }] : []
    })
    const weg = (p: Peak) => a.peaksWeg.some((w) => Math.abs(p.ppm - a.einstellungen.verschiebung - w) * fertig.achse.sf_MHz < 0.5)
    const aus: PeakH[] = []
    for (const p of [...auto, ...bereich, ...einzeln].sort((x, y) => y.ppm - x.ppm)) {
      if (weg(p)) continue
      const v = aus[aus.length - 1]
      if (v && (v.ppm - p.ppm) * fertig.achse.sf_MHz < 0.25) {
        if (p.hand) v.hand = true
        continue
      }
      aus.push({ ...p })
    }
    return aus
  }, [fertigSpaet, aSpaet, m])
  // überlagerte Spektren in der Reihenfolge der Auswertung, soweit schon geladen
  const ueber: Ueberlagert[] = useMemo(
    () =>
      (a?.ueberlagert ?? []).flatMap((u, index) => {
        const v = vergleiche.find((x) => x.pfad === u.pfad && x.experiment === u.experiment) ?? vergleiche.find((x) => x.pfad === u.pfad)
        return v ? [{ ...v, sichtbar: !u.aus, versatz: u.versatz ?? 0, index }] : []
      }),
    [a?.ueberlagert, vergleiche]
  )
  const stapeln = !!a?.stapeln
  // zugeordnetes Lösungsmittel (nur nach dem Eichen mit L): zählt nicht bei den H der Integrale und im ¹³C-Bericht
  const lmSignale = zugeordnetesLm(a).map((x) => x.ppm)
  // für den Vorschlag im Dialog „Referenz setzen“: die bekannten Lagen der Tabelle (nur ein Vorschlag, keine Zuordnung)
  const lmVorschlag = m ? loesungsmittelSignale(m.loesungsmittel, m.kern) : []
  // Lösungsmittel im Spektrum beschriften: nur das Signal, auf das man mit L (oder „Referenz hier setzen“) geeicht hat,
  // mit dem Namen des gewählten Signals über der Spitze. Bis 0.99.2 wurden Restsignal und Wasser von selbst an der
  // erwarteten Lage gesucht; vor dem Eichen stand der Name dann am falschen Peak (Rückmeldung vom 19.11.2026: „CDCl3
  // falsch gesetzt, am besten keine automatische Identifizierung der Lösungsmittelsignale“).
  const lmMarken = useMemo(() => {
    const lmm = a?.lmMarke
    if (!lmm || !fertig) return []
    const ppm = lmm.ppm + (a?.einstellungen.verschiebung ?? 0)
    const g = gipfel(fertig.y, fertig.achse, ppm, 0.6 / fertig.achse.sf_MHz)
    return [{ ppm: g?.ppm ?? ppm, hoehe: g?.hoehe ?? 0, text: lmm.text }]
  }, [a?.lmMarke, a?.einstellungen.verschiebung, fertig])
  const istLm = (von: number, bis: number) => lmSignale.some((p) => p <= Math.max(von, bis) + 0.02 && p >= Math.min(von, bis) - 0.02 && Math.abs(von - bis) < 0.25)

  // Integrale mit Werten und H; Bezug: gewähltes Integral, sonst das kleinste deutliche = 1 H
  const integrale = useMemo(() => {
    if (!fertig || !a) return []
    const werte = a.integrale.map((i) => integriere(fertig.y, fertig.achse, i))
    const ohneLm = werte.filter((_, k) => !istLm(a.integrale[k].von, a.integrale[k].bis))
    const groesste = Math.max(0, ...ohneLm)
    let faktor: number
    if (a.bezug && werte[a.bezug.index]) faktor = a.bezug.h / werte[a.bezug.index]
    else {
      const klein = ohneLm.filter((w) => w >= 0.03 * groesste)
      faktor = klein.length ? 1 / Math.min(...klein) : 1
    }
    return a.integrale.map((i, k) => ({ ...i, wert: werte[k], h: werte[k] * faktor, lm: istLm(i.von, i.bis) }))
  }, [fertig, a])
  const integraleSpaet = useDeferredValue(integrale)
  const multipletts: Multiplett[] = useMemo(() => {
    const fertig = fertigSpaet
    const integrale = integraleSpaet
    if (!fertig || !m) return []
    if (m.kern !== '1H') return peaks.filter((p) => !lmSignale.some((l) => Math.abs(l - p.ppm) < 0.7)).map((p) => ({ von: p.ppm, bis: p.ppm, zentrum: p.ppm, art: 's' as Art, j: [], h: 0, peaks: [p] }))
    return integrale
      .filter((i) => !i.lm)
      .map((i) => {
        const mu = multiplett(fertig.y, fertig.achse, { von: i.von, bis: i.bis }, Math.round(i.h))
        return i.art ? { ...mu, art: i.art, j: i.art === mu.art ? mu.j : [] } : mu
      })
  }, [fertigSpaet, integraleSpaet, peaks, m])
  const berichtText = m && fertig ? bericht(m.kern, m.sfo1_MHz, m.loesungsmittel, multipletts) : ''

  // Ganzer Bereich (Knopf, Taste F, Doppelklick, Menü): der ganze Messbereich von Rand zu Rand (Rückmeldung vom
  // 19.11.2026: der Knopf zeigte nur den Bereich mit Signal, zum Beispiel 7,9 bis 0,6 ppm statt 16 bis −3 ppm)
  const ganzAnsicht = (f: Fertig): Ansicht => skaliere(f, { links: f.achse.ppmLinks, rechts: f.achse.ppmRechts, yMin: 0, yMax: 1 })
  // Ansicht beim Öffnen: Bereich mit deutlichem Signal, dazu alle Integrale und Peaks (auch kleine wie eine Säure bei 12 ppm)
  const startAnsicht = (f: Fertig): Ansicht => {
    let [links, rechts] = signalBereich(f.y, f.achse.ppmLinks, f.achse.ppmRechts) ?? [f.achse.ppmLinks, f.achse.ppmRechts]
    const rand = (f.achse.ppmLinks - f.achse.ppmRechts) * 0.02
    for (const i of a?.integrale ?? []) {
      links = Math.max(links, i.von + rand)
      rechts = Math.min(rechts, i.bis - rand)
    }
    for (const p of peaks) {
      links = Math.max(links, p.ppm + rand)
      rechts = Math.min(rechts, p.ppm - rand)
    }
    return skaliere(f, { links: Math.min(links, f.achse.ppmLinks), rechts: Math.max(rechts, f.achse.ppmRechts), yMin: 0, yMax: 1 })
  }
  // Höhe nach dem größten Signal im Ausschnitt; die Grundlinie steht immer an derselben Stelle (unten mit 4 % Luft).
  // Mit Integralkurven bleibt oben ein Streifen frei, damit sie nicht durch die Peaks laufen (Wunsch).
  // Gestapelt bekommt jedes Spektrum einen Streifen dieser Höhe.
  // Überlagert (nicht gestapelt) zählen auch die verschobenen Vergleichsspektren mit, damit keins oben hinausragt.
  const stapelN = stapeln ? ueber.filter((u) => u.sichtbar).length : 0
  const skaliere = (f: Fertig, v: Ansicht): Ansicht => {
    let max = maxImAusschnitt(f, v)
    const luft = integralKurven && (a?.integrale.length ?? 0) > 0 ? 1.4 : 1.08
    let oben = (max * luft || 1) * (1 + stapelN)
    if (!stapeln) {
      const h = hoechster(f.y)
      for (const u of ueber) if (u.sichtbar) max = Math.max(max, (maxImAusschnitt(u.fertig, v) * h) / (hoechster(u.fertig.y) || 1) + u.versatz * h)
      oben = Math.max(oben, max * 1.08)
    }
    return { ...v, yMax: oben, yMin: -oben * 0.04 }
  }
  useEffect(() => {
    if (fertig && ansicht) setAnsicht(skaliere(fertig, ansicht))
    // auch wenn ein Vergleichsspektrum dazukommt oder fertig geladen ist: ein gemerkter Versatz ragte sonst oben hinaus
  }, [stapelN, stapeln, integralKurven, ueber.length])
  useEffect(() => {
    if (fertig && !ansicht) setAnsicht(startAnsicht(fertig))
  }, [fertig, ansicht])

  // Änderung mit Rückgängig und Speichern (gespeichert wird kurz nach der letzten Änderung, spätestens beim Schließen).
  // Regler und Ziehen melden laufend (merken = false) und am Ende einmal mit merken: Rückgängig springt dann zum Stand
  // vor dem Ziehen.
  const aJetzt = useRef<NmrAuswertung | null>(null)
  aJetzt.current = a
  const vorZug = useRef<NmrAuswertung | null>(null)
  const ausstehend = useRef(false)
  const [aenderungen, setAenderungen] = useState(0)
  const setzeA = (neu: NmrAuswertung) => {
    aJetzt.current = neu
    ausstehend.current = true
    setA(neu)
    setAenderungen((n) => n + 1)
  }
  const aendere = (f: (x: NmrAuswertung) => NmrAuswertung, merken = true) => {
    const alt = aJetzt.current
    if (!alt) return
    const neu = f(alt)
    setzeA(neu)
    if (!merken) {
      vorZug.current ??= alt
      return
    }
    const vorher = vorZug.current ?? alt
    vorZug.current = null
    if (JSON.stringify(vorher) === JSON.stringify(neu)) return
    setVerlauf((v) => [...v.slice(-49), vorher])
    setVorwaerts([])
  }
  const setzeE = (teil: Partial<Einstellungen>, merken = true) => aendere((x) => mitEinstellungen(x, { ...x.einstellungen, ...teil }), merken)
  // Spektrum spiegeln (nur bei Messungen anderer Hersteller angeboten): Phase, Integrale und Peaks gehörten zur anderen
  // Richtung, deshalb beginnt die Auswertung neu (automatische Phase; das Spektrum aus der Datei passt gespiegelt nicht
  // mehr als Vorbild). Rückgängig holt den Stand davor zurück.
  const spiegle = (an: boolean) =>
    aendere((x) => {
      if (!m) return x
      const neu = startEinstellungen(m, an ? null : r1.current, an)
      return {
        ...x,
        einstellungen: neu,
        // wie beim ersten Öffnen: Integrale erst auf Klick
        integrale: [],
        bezug: null,
        peakBereiche: [],
        peaksWeg: [],
        peaksHand: []
      }
    })
  // ein von Hand geändertes Integral gilt nicht mehr als automatisch gesetzt
  const ohneAuto = (i: NmrIntegral): NmrIntegral => {
    const { auto: _auto, ...rest } = i
    return rest
  }
  const setzeIntegral = (k: number, teil: Partial<NmrIntegral>, merken = true) =>
    aendere((x) => ({ ...x, integrale: x.integrale.map((i, j) => (j === k ? ohneAuto({ ...i, ...teil }) : i)) }), merken)
  // Liste links: automatisch gesetzte Integrale (und damit ihre Multipletts) mit einem Klick weg (Rückmeldung vom 11.11.2026);
  // ältere Auswertungen kennen den Unterschied nicht, dort nimmt der Knopf alle weg. Strg+Z holt sie zurück.
  const entferneAutomatische = () => {
    setGewaehlt(null)
    aendere((x) => {
      const integrale = x.integrale.some((i) => i.auto) ? x.integrale.filter((i) => !i.auto) : []
      return { ...x, integrale, bezug: bezugNach(x.integrale, integrale, x.bezug) }
    })
  }
  const rueckgaengig = () => {
    const v = verlauf[verlauf.length - 1]
    const jetzt = aJetzt.current
    if (!v || !jetzt) return
    setVerlauf((x) => x.slice(0, -1))
    setVorwaerts((x) => [...x, jetzt])
    setzeA(v)
    setMeldung('') // eine Meldung zur rückgängig gemachten Änderung gilt nicht mehr
  }
  const wiederholen = () => {
    const v = vorwaerts[vorwaerts.length - 1]
    const jetzt = aJetzt.current
    if (!v || !jetzt) return
    setVorwaerts((x) => x.slice(0, -1))
    setVerlauf((x) => [...x, jetzt])
    setzeA(v)
    setMeldung('') // eine Meldung zur rückgängig gemachten Änderung gilt nicht mehr
  }
  const speichern = useCallback(() => {
    const jetzt = aJetzt.current
    if (!jetzt || !ausstehend.current) return
    ausstehend.current = false
    void nmr.speichern(jetzt, stempel.current).then((r) => {
      if ('fehler' in r) setMeldung(r.fehler)
      else stempel.current = r.stempel
    })
  }, [])
  useEffect(() => {
    if (!aenderungen || !geladen?.ordner) return
    const t = setTimeout(speichern, 700)
    return () => clearTimeout(t)
  }, [aenderungen, geladen?.ordner, speichern])
  useEffect(() => {
    const zu = () => geladen?.ordner && speichern()
    window.addEventListener('beforeunload', zu)
    return () => window.removeEventListener('beforeunload', zu)
  }, [geladen?.ordner, speichern])
  // gewähltes Integral, das es nicht mehr gibt (Rückgängig, Entfernen): keins
  useEffect(() => {
    if (gewaehlt !== null && a && gewaehlt >= a.integrale.length) setGewaehlt(null)
  }, [a, gewaehlt])
  // gewählter Peak, den es so nicht mehr gibt (entfernt, neu referenziert, andere Verarbeitung): keiner
  useEffect(() => {
    if (peakGewaehlt !== null && !peaks.some((p) => p.ppm === peakGewaehlt)) setPeakGewaehlt(null)
  }, [peaks, peakGewaehlt])

  // Größe der Zeichenfläche folgt dem Fenster
  useEffect(() => {
    const el = huelle.current
    if (!el) return
    const ro = new ResizeObserver(() => setGroesse({ b: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fertig !== null])

  const [auswahl, setAuswahl] = useState<Auswahl | null>(null)
  // die Strichlinie der Auswahl läuft um, solange gezogen wird (Wunsch vom 17.11.2026: beim Ziehen soll man sehen,
  // dass gezogen wird)
  const ziehtAuswahl = auswahl !== null
  useEffect(() => {
    if (!ziehtAuswahl) return
    const uhr = setInterval(() => setAmeisen((x) => (x + 1) % 9000), 60)
    return () => clearInterval(uhr)
  }, [ziehtAuswahl])
  const zeichnung = (b: number, h: number, schrift = SCHRIFT, mitZeiger = true): Zeichnung | null => {
    if (!fertig || !ansicht || !a) return null
    const hMax = hoechster(fertig.y)
    const hSicht = maxImAusschnitt(fertig, ansicht) || hMax
    const sichtbare = ueber.map((u, nr) => ({ u, nr })).filter((x) => x.u.sichtbar)
    const kurven = [
      { y: fertig.y, ppmLinks: fertig.achse.ppmLinks, ppmRechts: fertig.achse.ppmRechts, farbe: linienfarbe },
      ...sichtbare.map(({ u, nr }, k) => ({
        y: u.fertig.y,
        // überlagert: auf die Höhe des Hauptspektrums gebracht. Gestapelt: jedes füllt seinen Streifen, gemessen am
        // größten Signal im Ausschnitt (mindestens 5 % seines höchsten, damit ein leerer Ausschnitt nicht nur Rauschen
        // aufbläst); vorher ragten die Spektren nach dem Hineinzoomen in den Streifen darüber
        faktor: stapeln ? hSicht / Math.max(maxImAusschnitt(u.fertig, ansicht), 0.05 * (hoechster(u.fertig.y) || 1)) : hMax / (hoechster(u.fertig.y) || 1),
        ppmLinks: u.fertig.achse.ppmLinks,
        ppmRechts: u.fertig.achse.ppmRechts,
        farbe: u.farbe,
        // Streifen von der Grundlinie bis yMax gleich hoch (vorher mit dem Rand unter der Grundlinie gerechnet: jeder
        // Streifen 4 % zu hoch, das oberste Spektrum war oben abgeschnitten)
        versatz: stapeln ? ((k + 1) * ansicht.yMax) / (stapelN + 1) : u.versatz * hMax,
        // überlagert bekommt jedes einen Griff am linken Rand zum senkrechten Verschieben (nicht im Bild für den Export)
        ...(mitZeiger && !stapeln ? { griff: nr } : {})
      }))
    ]
    const kurvenIntegral = integralKurven
      ? integrale.map((i) => {
          const schritt = (fertig.achse.ppmLinks - fertig.achse.ppmRechts) / (fertig.achse.n - 1)
          const i0 = Math.max(0, Math.round((fertig.achse.ppmLinks - i.von) / schritt))
          const i1 = Math.min(fertig.achse.n - 1, Math.round((fertig.achse.ppmLinks - i.bis) / schritt))
          const werte: number[] = []
          let s = 0
          const gesamt = Math.max(1e-12, Math.abs(i.wert / schritt))
          const max = Math.max(...integrale.map((x) => Math.abs(x.wert))) || 1
          const hoehe = Math.abs(i.wert) / max
          for (let k = i0; k <= i1; k++) {
            s += fertig.y[k]
            werte.push((s / gesamt) * hoehe)
          }
          return { von: i.von, bis: i.bis, werte }
        })
      : []
    return {
      breite: b,
      hoehe: h,
      kurven,
      ansicht,
      peaks: peaks.length > 200 ? [...peaks].sort((p, q) => q.hoehe - p.hoehe).slice(0, 200) : peaks,
      peakHervor: !mitZeiger ? null : ziel && 'peak' in ziel ? ziel.peak : peakGewaehlt,
      drehpunkt: mitZeiger && werkzeug === 'phase' ? drehpunkt : null,
      integrale: integrale.map((i, k) => ({ von: i.von, bis: i.bis, text: i.lm ? t('LM') : zahl(i.h, 2), gewaehlt: gewaehlt === k, bezug: a.bezug?.index === k, hervor: mitZeiger && !!ziel && 'integral' in ziel && ziel.integral === k })),
      integralKurven: kurvenIntegral,
      integralHoehe: a.integralHoehe,
      streifen: 1 + stapelN,
      integralGroesse: a.integralGroesse ?? 1,
      integralFarbe: integralFarbe(linienfarbe),
      schilder: schilderAn && m?.kern === '1H' ? multipletts.map((x) => ({ ppm: x.zentrum, text: `${zahl(x.zentrum)} ${x.art}` })) : [],
      lmMarken,
      auswahl: mitZeiger ? auswahl : null,
      ameisen: mitZeiger ? ameisen : 0,
      peakVorschau: mitZeiger ? peakVorschau : [],
      abstand: mitZeiger && abstand ? { ...abstand, text: `${zahl(Math.abs(abstand.von - abstand.bis) * fertig.achse.sf_MHz, 1)} Hz` } : null,
      zeiger: mitZeiger && zeiger ? { ppm: zeiger.ppm, y: zeiger.y, fang: zeiger.fang, text: `${zahl(zeiger.ppm, 4)} [${zeiger.wert.toExponential(2)}]` } : null,
      raster,
      rasterDichte,
      schrift
    }
  }

  // Zeichnen (scharf auf hochauflösenden Bildschirmen)
  useEffect(() => {
    const c = flaeche.current
    const z = zeichnung(groesse.b, groesse.h)
    if (!c || !z) return
    const f = window.devicePixelRatio || 1
    c.width = Math.round(groesse.b * f)
    c.height = Math.round(groesse.h * f)
    c.style.width = `${groesse.b}px`
    c.style.height = `${groesse.h}px`
    const g = c.getContext('2d')!
    g.setTransform(f, 0, 0, f, 0, 0)
    treffer.current = zeichne(g, z)
  })

  // Bild als PNG (Export, Kopieren, in den Eintrag): größer gezeichnet, weißer Grund, ohne Fadenkreuz und Auswahl
  const bildPng = async (b = 2000, h = 1000): Promise<Uint8Array | null> => {
    const z = zeichnung(b, h, (24 * b) / 2000, false)
    if (!z) return null
    const c = document.createElement('canvas')
    c.width = b
    c.height = h
    zeichne(c.getContext('2d')!, { ...z, integrale: z.integrale?.map((i) => ({ ...i, gewaehlt: false })) })
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  }
  const kopiereBild = async () => {
    const png = await bildPng()
    if (!png) return
    const r = await nmr.bildKopieren(png)
    setMeldung(r ? r.fehler : t('Bild in der Zwischenablage.'))
    if (!r) zeigeKopiert('bild')
  }
  const kopiereBericht = async () => {
    const r = await nmr.textKopieren(berichtText)
    setMeldung(r ? r.fehler : t('Bericht in der Zwischenablage.'))
    if (!r) zeigeKopiert('bericht')
  }
  const inEintrag = async () => {
    const png = await bildPng()
    const r = await nmr.inEintrag({ png: png ?? undefined, bericht: berichtText })
    setMeldung('fehler' in r ? r.fehler : t('In den Eintrag übernommen: {was}.', { was: r.ok }))
    if (!('fehler' in r)) zeigeKopiert('eintrag')
  }
  // Bild als SVG (Vektorgrafik, z. B. für PowerPoint oder Illustrator): dieselbe Zeichnung wie das PNG; Schriftbreiten
  // und Grundlinien misst eine echte Zeichenfläche, damit die Texte genauso sitzen
  const bildSvg = (b = 2000, h = 1000): string | null => {
    const z = zeichnung(b, h, 24, false)
    if (!z) return null
    const mess = document.createElement('canvas').getContext('2d')!
    const svg = new SvgKontext({
      breite: (font, text) => {
        mess.font = font
        return mess.measureText(text).width
      },
      grundlinie: (font, art) => {
        mess.font = font
        mess.textBaseline = 'alphabetic'
        const normal = mess.measureText('Hg').actualBoundingBoxAscent
        mess.textBaseline = art as CanvasTextBaseline
        return normal - mess.measureText('Hg').actualBoundingBoxAscent
      }
    })
    zeichne(svg as unknown as CanvasRenderingContext2D, { ...z, integrale: z.integrale?.map((i) => ({ ...i, gewaehlt: false })) })
    return svg.ergebnis(b, h)
  }
  // Peakliste als Tabelle (Semikolon, Punkt als Dezimalzeichen wie die Daten-CSV); Hz = δ · Bezugsfrequenz
  const peaklisteCsv = (): string => {
    const groesster = Math.max(0, ...peaks.map((p) => p.hoehe)) || 1
    const zeilen = ['Nr;ppm;Hz;Intensitaet;relativ_Prozent']
    peaks.forEach((p, k) => zeilen.push(`${k + 1};${p.ppm.toFixed(4)};${(p.ppm * (m?.sf_MHz ?? 0)).toFixed(2)};${p.hoehe.toExponential(4)};${((100 * p.hoehe) / groesster).toFixed(1)}`))
    return zeilen.join('\n') + '\n'
  }
  const exportiere = async (art: 'png' | 'svg' | 'csv' | 'txt' | 'peaks') => {
    if (!fertig || !geladen) return
    const name = kurz(geladen.paket.pfad) + (geladen.paket.experiment ? `_${geladen.paket.experiment}` : '')
    let daten: Uint8Array | string | null = null
    if (art === 'png') daten = await bildPng(3000, 1500)
    else if (art === 'svg') daten = bildSvg()
    else if (art === 'txt') daten = berichtText + '\n'
    else if (art === 'peaks') daten = peaklisteCsv()
    else {
      const zeilen = ['ppm;Intensitaet']
      for (let i = 0; i < fertig.achse.n; i++) zeilen.push(`${(fertig.achse.ppmLinks - (i * (fertig.achse.ppmLinks - fertig.achse.ppmRechts)) / (fertig.achse.n - 1)).toFixed(5)};${fertig.y[i].toExponential(6)}`)
      daten = zeilen.join('\n') + '\n'
    }
    if (!daten) return
    const r = await nmr.speichernUnter(daten, art === 'peaks' ? `${name}_Peaks.csv` : `${name}.${art}`)
    if (r) setMeldung('fehler' in r ? r.fehler : t('Gespeichert: {pfad}', { pfad: r.pfad }))
  }

  // Phase, Integrale, Referenz, Überlagern
  const autophase = () => {
    if (!m || !a) return
    const tr = transformiere(m, a.einstellungen)
    const [p0, p1] = autoPhase(tr.re, tr.im)
    setzeE({ ph0: Math.round(p0 * 10) / 10, ph1: Math.round(p1 * 10) / 10 })
    setMeldung(t('Phase automatisch gesetzt.'))
  }
  // Phase so, dass das Spektrum dem schon verarbeiteten Spektrum gleicht, das mit der Messung gespeichert ist
  const phaseMessung = () => {
    if (!m || !a || !r1.current) return
    const tr = transformiere(m, { ...a.einstellungen, si: r1.current.length })
    const [p0, p1] = phaseWie(tr.re, tr.im, r1.current)
    setzeE({ ph0: Math.round(p0 * 10) / 10, ph1: Math.round(p1 * 10) / 10 })
    setMeldung(t('Phase wie im gespeicherten Spektrum der Messung.'))
  }
  const integrierenAuto = () => {
    if (!fertig || !a) return
    setGewaehlt(null)
    aendere((x) => ({ ...x, integrale: autoIntegrale(fertig, x.peakSchwelle, zugeordnetesLm(x)), bezug: null }))
  }
  const fuegeIntegralHinzu = (von: number, bis: number) => {
    const neu = { von: Math.max(von, bis), bis: Math.min(von, bis) }
    const liste = [...(aJetzt.current?.integrale ?? []), neu].sort((p, q) => q.von - p.von)
    aendere((x) => ({ ...x, integrale: liste, bezug: bezugNach(x.integrale, liste, x.bezug) }))
    setGewaehlt(liste.indexOf(neu))
  }
  const entferneIntegrale = (von: number, bis: number) => {
    const hi = Math.max(von, bis)
    const lo = Math.min(von, bis)
    setGewaehlt(null)
    aendere((x) => {
      const integrale = x.integrale.filter((i) => i.bis > hi || i.von < lo)
      return { ...x, integrale, bezug: bezugNach(x.integrale, integrale, x.bezug) }
    })
  }
  const entferneIntegral = (k: number) => {
    setGewaehlt(null)
    aendere((x) => {
      const integrale = x.integrale.filter((_, j) => j !== k)
      return { ...x, integrale, bezug: bezugNach(x.integrale, integrale, x.bezug) }
    })
  }
  const teileIntegral = (ppm: number) =>
    aendere((x) => {
      const k = x.integrale.findIndex((i) => ppm <= i.von && ppm >= i.bis)
      if (k < 0) return x
      const i = x.integrale[k]
      const neu = [...x.integrale.slice(0, k), { von: i.von, bis: ppm }, { von: ppm, bis: i.bis }, ...x.integrale.slice(k + 1)]
      return { ...x, integrale: neu, bezug: bezugNach(x.integrale, neu, x.bezug) }
    })
  // Spitze des Peaks unter dem Zeiger (im Umkreis von 8 px, ragt der Peak darüber hinaus, bis zu seinem Gipfel):
  // darauf eicht das Referenz-Werkzeug (Wunsch: auf den höchsten Teil des Peaks), darauf zielen „Einzeln“ und
  // „Abstand messen“. Nur was mindestens dreimal so hoch ist wie das Rauschen: auf der leeren Grundlinie gibt es keine
  // Spitze (seit 17.11.2026; vorher sprang der Zeiger dort auf die nächste Rauschwelle).
  const spitze = (ppm: number) => {
    if (!fertig || !ansicht) return null
    const g = gipfel(fertig.y, fertig.achse, ppm, (8 * (ansicht.links - ansicht.rechts)) / Math.max(1, groesse.b - RAND.links - RAND.rechts))
    return g && g.hoehe >= 3 * rausch ? g : null
  }
  const fragReferenz = (ppm: number) => {
    // vorgeschlagen wird das nächste Signal eines Lösungsmittels der Messung (bis 0,3 ppm daneben)
    const ist = spitze(ppm)?.ppm ?? ppm
    const soll = [...lmVorschlag].sort((p, q) => Math.abs(p - ist) - Math.abs(q - ist)).find((l) => Math.abs(l - ist) < 0.3)
    setFrage({ art: 'referenz', ppm: ist, wert: zahl(soll ?? ist, 2) })
  }
  // Peaks setzen und entfernen (seit 17.11.2026 drei getrennte Wege wie in MestReNova: automatisch, ab einer Schwelle,
  // einzeln). Gemerkt wird ohne die Referenz-Verschiebung, damit die Peaks beim Eichen mitwandern.
  const roh = (x: NmrAuswertung, ppm: number) => Math.round((ppm - x.einstellungen.verschiebung) * 1e5) / 1e5
  const nahHz = (p: number, q: number, hz: number) => Math.abs(p - q) * (fertig?.achse.sf_MHz ?? 1) < hz
  const entfernePeak = (ppm: number) => {
    aendere((x) => ({ ...x, peaksWeg: [...x.peaksWeg, roh(x, ppm)], peaksHand: x.peaksHand.filter((h) => !nahHz(h, roh(x, ppm), 0.6)) }))
    setZiel(null)
    if (peakGewaehlt === ppm) setPeakGewaehlt(null)
    setMeldung(t('Peak {ppm} entfernt. Strg+Z holt ihn zurück.', { ppm: zahl(ppm, 2) }))
  }
  const entferneAllePeaks = () => {
    aendere((x) => ({ ...x, peaksAus: true, peakBereiche: [], peaksHand: [], peaksWeg: [] }))
    setZiel(null)
    setPeakGewaehlt(null)
    setMeldung(t('Alle Peaks entfernt. Strg+Z holt sie zurück.'))
  }
  // einzeln: der Gipfel an dieser Stelle; war er entfernt worden, gilt das nicht mehr
  const setzePeakEinzeln = (ppm: number) => {
    aendere((x) => ({ ...x, peaksHand: [...x.peaksHand.filter((h) => !nahHz(h, roh(x, ppm), 0.6)), roh(x, ppm)], peaksWeg: x.peaksWeg.filter((w) => !nahHz(w, roh(x, ppm), 0.6)) }))
    setPeakGewaehlt(null)
    setMeldung(t('Peak bei {ppm} ppm gesetzt.', { ppm: zahl(ppm, 2) }))
  }
  // ab einer Schwelle: alle Peaks im Bereich, die mindestens so hoch sind wie die untere Kante des Rahmens
  const peaksAbSchwelle = (von: number, bis: number, min: number): Peak[] => (fertig ? findePeaks(fertig.y, fertig.achse, { von: Math.max(von, bis), bis: Math.min(von, bis), schwelle: 3, anteil: 0 }).filter((p) => p.hoehe >= min) : [])
  const setzePeaksSchwelle = (von: number, bis: number, min: number) => {
    const neu = peaksAbSchwelle(von, bis, min)
    if (!neu.length) return setMeldung(t('In diesem Bereich ragt kein Peak über die Schwelle.'))
    aendere((x) => ({
      ...x,
      peakBereiche: [...x.peakBereiche, { von: Math.max(von, bis), bis: Math.min(von, bis), min }],
      peaksWeg: x.peaksWeg.filter((w) => !neu.some((p) => nahHz(w, roh(x, p.ppm), 0.6)))
    }))
    setMeldung(neu.length === 1 ? t('1 Peak gesetzt.') : t('{n} Peaks gesetzt.', { n: neu.length }))
  }
  // Peak aus der Peakliste zeigen: gewählt (beschriftet und markiert); liegt er außerhalb des Ausschnitts oder soll
  // hineingezoomt werden (Doppelklick), rückt der Ausschnitt auf ihn
  const zeigePeak = (ppm: number, zoomen = false) => {
    setPeakGewaehlt(ppm)
    setGewaehlt(null)
    if (!fertig || !ansicht || !m) return
    const breite = ansicht.links - ansicht.rechts
    if (!zoomen && ppm <= ansicht.links && ppm >= ansicht.rechts) return
    const b = zoomen ? Math.min(breite, m.kern === '1H' ? 0.5 : 5) : breite
    const links = Math.min(fertig.achse.ppmLinks, Math.max(fertig.achse.ppmRechts + b, ppm + b / 2))
    setAnsicht(skaliere(fertig, { ...ansicht, links, rechts: links - b }))
  }
  // Peakliste in die Zwischenablage (Tabulator, Komma wie in der Anzeige; passt so in Excel)
  const kopierePeaks = async () => {
    const groesster = Math.max(0, ...peaks.map((p) => p.hoehe)) || 1
    const zeilen = [[t('Nr.'), 'δ (ppm)', 'Hz', t('Höhe (%)')].join('\t'), ...peaks.map((p, k) => `${k + 1}\t${zahl(p.ppm, 4)}\t${zahl(p.ppm * (m?.sf_MHz ?? 0), 2)}\t${zahl((100 * p.hoehe) / groesster, 1)}`)]
    const r = await nmr.textKopieren(zeilen.join('\n') + '\n')
    setMeldung(r ? r.fehler : t('Peakliste ({n} Peaks) in der Zwischenablage.', { n: peaks.length }))
    if (!r) zeigeKopiert('peaks')
  }

  // Phase von Hand mit der Maus: linke Maustaste ziehen ändert die 0. Ordnung, rechte Maustaste (oder Strg) die
  // 1. Ordnung um den Drehpunkt (dort bleibt die Phase stehen), Umschalt macht es feiner; ein Klick setzt den Drehpunkt
  // auf die Spitze des Peaks. Zu Beginn liegt der Drehpunkt auf dem höchsten Signal im Ausschnitt. Fertig (Enter)
  // behält die Phase, Abbrechen (Escape) stellt die vom Start wieder her.
  useEffect(() => {
    if (werkzeug !== 'phase') {
      phaseVorher.current = null
      return
    }
    const x = aJetzt.current
    if (!x || !fertig || !ansicht) return
    phaseVorher.current = { ph0: x.einstellungen.ph0, ph1: x.einstellungen.ph1 }
    setGewaehlt(null)
    if (drehpunkt !== null && drehpunkt <= ansicht.links && drehpunkt >= ansicht.rechts) return
    const schritt = (fertig.achse.ppmLinks - fertig.achse.ppmRechts) / (fertig.achse.n - 1)
    const i0 = Math.max(0, Math.floor((fertig.achse.ppmLinks - ansicht.links) / schritt))
    const i1 = Math.min(fertig.achse.n - 1, Math.ceil((fertig.achse.ppmLinks - ansicht.rechts) / schritt))
    let best = i0
    for (let i = i0; i <= i1; i++) if (Math.abs(fertig.y[i]) > Math.abs(fertig.y[best])) best = i
    setDrehpunkt(fertig.achse.ppmLinks - best * schritt)
  }, [werkzeug])
  const beendePhase = (behalten: boolean) => {
    const vorher = phaseVorher.current
    const jetzt = aJetzt.current?.einstellungen
    phaseVorher.current = null
    setWerkzeug('zoom')
    if (!behalten && vorher && jetzt && (vorher.ph0 !== jetzt.ph0 || vorher.ph1 !== jetzt.ph1)) {
      setzeE(vorher)
      setMeldung(t('Phase wie vor dem Bearbeiten.'))
    } else setMeldung('')
  }
  // Anteil des Drehpunkts an der Breite des Spektrums (Phase 1. Ordnung wirkt mit k / n, Drehpunkt am linken Rand)
  const drehAnteil = () => {
    if (!fertig || drehpunkt === null) return 0
    const schritt = (fertig.achse.ppmLinks - fertig.achse.ppmRechts) / (fertig.achse.n - 1)
    return Math.min(1, Math.max(0, (fertig.achse.ppmLinks - drehpunkt) / schritt / fertig.achse.n))
  }
  const winkel = (w: number) => Math.round((((((w + 180) % 360) + 360) % 360) - 180) * 10) / 10
  // Spektrum dazunehmen (aus diesem Eintrag, aus einem anderen Reiter oder über die Suche); gibt den Fehler zurück
  // experiment: ein bestimmtes Experiment der Messung (das in einem anderen Reiter offene), sonst das erste
  const ueberlagere = async (pfad: string, experiment?: string): Promise<string | null> => {
    if (!m) return null
    const sagen = (text: string) => {
      setMeldung(text)
      return text
    }
    const gleich = (u: { pfad: string; experiment: string }) => u.pfad === pfad && (experiment === undefined || u.experiment === experiment)
    if (aJetzt.current?.ueberlagert.some(gleich)) return sagen(t('{name} ist schon dabei.', { name: kurz(pfad) }))
    let v: Vergleich | undefined = vergleiche.find(gleich)
    if (!v) {
      const r = await ladeVergleich(pfad, experiment, m.kern, FARBEN[vergleiche.length % FARBEN.length])
      if ('fehler' in r) return sagen(r.fehler)
      v = r
      setVergleiche((x) => [...x, r])
    }
    const neu = v
    aendere((x) => ({ ...x, ueberlagert: [...x.ueberlagert, { pfad, experiment: neu.experiment, verschiebung: 0 }] }))
    setMeldung(t('{name} dazugenommen (auf die Höhe des Hauptspektrums gebracht).', { name: neu.name }))
    return null
  }
  // index: Stelle in der Liste der Auswertung (auch für Einträge, die gerade nicht lesbar sind: sie lassen sich so
  // wenigstens entfernen; vorher über Pfad und Experiment gesucht, was nicht traf, wenn die Messung inzwischen ein
  // anderes Experiment lieferte)
  const aendereUeber = (index: number, f: (u: NmrAuswertung['ueberlagert'][number]) => NmrAuswertung['ueberlagert'][number] | null, merken = true) =>
    aendere((x) => ({ ...x, ueberlagert: x.ueberlagert.flatMap((u, j) => (j === index ? ((n) => (n ? [n] : []))(f(u)) : [u])) }), merken)
  const entferneUeberlagert = (index: number) => aendereUeber(index, () => null)
  const schalteUeberlagert = (index: number) =>
    aendereUeber(index, (u) => {
      const { aus, ...rest } = u
      return aus ? rest : { ...rest, aus: true as const }
    })
  const setzeVersatz = (index: number, versatz: number, merken = true) => aendereUeber(index, (u) => ({ ...u, versatz: Math.round(versatz * 1000) / 1000 }), merken)
  // alle sichtbaren überlagerten Spektren in gleichen Abständen übereinander (Regler „Versatz“ unter Datei);
  // ausgeblendete und nicht lesbare zählen nicht mit und behalten ihren Versatz
  const verteileUeber = (abstand: number, merken: boolean) => {
    const sicht = new Set(ueber.filter((u) => u.sichtbar).map((u) => u.index))
    aendere((x) => {
      let k = 0
      return { ...x, ueberlagert: x.ueberlagert.map((u, j) => (sicht.has(j) ? { ...u, versatz: Math.round(++k * abstand * 1000) / 1000 } : u)) }
    }, merken)
  }
  const setzeStapeln = (an: boolean) => aendere((x) => ({ ...x, stapeln: an }))
  // Hinein- und Herauszoomen um die Mitte des Ausschnitts (Knöpfe oben rechts, Tasten + und −)
  const zoome = (faktor: number) => {
    if (!fertig || !ansicht) return
    const mitte = (ansicht.links + ansicht.rechts) / 2
    const halb = Math.min((fertig.achse.ppmLinks - fertig.achse.ppmRechts) / 2, ((ansicht.links - ansicht.rechts) / 2) * faktor)
    let links = mitte + halb
    let rechts = mitte - halb
    if (links > fertig.achse.ppmLinks) [links, rechts] = [fertig.achse.ppmLinks, fertig.achse.ppmLinks - 2 * halb]
    if (rechts < fertig.achse.ppmRechts) [links, rechts] = [fertig.achse.ppmRechts + 2 * halb, fertig.achse.ppmRechts]
    setAnsicht(skaliere(fertig, { ...ansicht, links, rechts }))
  }

  // Maus auf dem Spektrum
  type Zug =
    | { x0: number; art: Auswahl['art']; y0?: number }
    | { art: 'rand'; k: number; seite: 'von' | 'bis' }
    | { art: 'schieben'; x: number; y: number; v: Ansicht; bewegt: boolean }
    | { art: 'phase'; ordnung: 0 | 1; y: number; ph0: number; ph1: number; bewegt: boolean }
    // Integralkurven nach oben oder unten ziehen (alle gemeinsam); ohne Ziehen wählt der Klick das Integral
    | { art: 'kurve'; k: number; x: number; y: number; hoehe: number; bewegt: boolean; rand?: { k: number; seite: 'von' | 'bis' } }
    // überlagertes Spektrum an seinem Griff senkrecht verschieben (k: Stelle in der Liste der Auswertung)
    | { art: 'griff'; k: number; y: number; versatz: number; bewegt: boolean }
    // Abstand messen: von dieser Spitze aus
    | { art: 'abstand'; von: Peak; x: number; bewegt: boolean }
  const zug = useRef<Zug | null>(null)
  const lage = (ev: { clientX: number; clientY: number }) => {
    const r = flaeche.current?.getBoundingClientRect()
    return r ? { x: ev.clientX - r.left, y: ev.clientY - r.top } : { x: 0, y: 0 }
  }
  const ppmAus = (ev: { clientX: number; clientY: number }) => (ansicht ? ppmVonX({ breite: groesse.b, ansicht }, lage(ev).x) : 0)
  // Rand eines Integrals unter dem Zeiger (6 px Spielraum): das gewählte überall, jedes andere an seiner Klammer und
  // seiner Kurve (dort, wo es hervorgehoben wird); liegen zwei Ränder aufeinander, der des Integrals, in dem der Zeiger
  // steht. nurGewaehlt: beim Integrieren und Peak-Kasten nicht die anderen, sonst ließe sich kein Bereich direkt
  // daneben aufziehen
  const randUnter = (p: { x: number; y: number }, nurGewaehlt = false): { k: number; seite: 'von' | 'bis' } | null => {
    if (!ansicht || !a) return null
    const z = { breite: groesse.b, ansicht }
    const ppm = ppmVonX(z, p.x)
    const nah = (k: number) => {
      const i = a.integrale[k]
      if (!i) return null
      const dv = Math.abs(xVon(z, i.von) - p.x)
      const db = Math.abs(xVon(z, i.bis) - p.x)
      return Math.min(dv, db) > 6 ? null : { k, seite: dv <= db ? ('von' as const) : ('bis' as const), d: Math.min(dv, db), drin: ppm <= i.von && ppm >= i.bis }
    }
    const g = gewaehlt !== null ? nah(gewaehlt) : null
    if (g || nurGewaehlt) return g
    const kandidaten = treffer.current.integrale
      .filter((t) => p.y >= t.r.y0 && p.y <= t.r.y1)
      .map((t) => nah(t.nr))
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((u, w) => Number(w.drin) - Number(u.drin) || u.d - w.d)
    return kandidaten[0] ?? null
  }
  // Griff eines überlagerten Spektrums, Peak-Beschriftung oder Integral (Klammer mit Wert, Kurve) unter dem Zeiger
  const zielUnter = (p: { x: number; y: number }): { peak: number } | { integral: number; kurve?: boolean } | { griff: number } | null => {
    const gr = treffer.current.griffe.find((t) => trifft(t.r, p.x, p.y))
    if (gr) return { griff: gr.nr }
    const pk = treffer.current.peaks.find((t) => trifft(t.r, p.x, p.y))
    if (pk) return { peak: pk.ppm }
    const ig = treffer.current.integrale.find((t) => trifft(t.r, p.x, p.y))
    return ig ? { integral: ig.nr, ...(ig.kurve ? { kurve: true } : {}) } : null
  }
  // Spitze am Zeiger oder, wenn dort keine ist, die Stelle selbst mit der Höhe der Linie (Werkzeug Abstand)
  const stelle = (ppm: number): Peak => {
    const sp = spitze(ppm)
    if (sp || !fertig) return sp ?? { ppm, hoehe: 0, i: 0 }
    const schritt = (fertig.achse.ppmLinks - fertig.achse.ppmRechts) / (fertig.achse.n - 1)
    const i = Math.min(fertig.achse.n - 1, Math.max(0, Math.round((fertig.achse.ppmLinks - ppm) / schritt)))
    return { ppm, hoehe: fertig.y[i], i }
  }
  const bereichText = (von: number, bis: number) => `${zahl(Math.max(von, bis), 2)} – ${zahl(Math.min(von, bis), 2)} ppm`
  const runter = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ansicht || !a) return
    setMenue(null)
    const p = lage(ev)
    // Phase von Hand: links 0. Ordnung, rechts oder mit Strg 1. Ordnung; ein Klick ohne Ziehen setzt den Drehpunkt
    if (werkzeug === 'phase' && (ev.button === 0 || ev.button === 2)) {
      const e0 = aJetzt.current?.einstellungen
      if (!e0) return
      ev.currentTarget.setPointerCapture(ev.pointerId)
      zug.current = { art: 'phase', ordnung: ev.button === 2 || ev.ctrlKey ? 1 : 0, y: p.y, ph0: e0.ph0, ph1: e0.ph1, bewegt: false }
      return
    }
    // rechte Maustaste: ziehen verschiebt das Spektrum, ein Klick ohne Ziehen öffnet beim Loslassen das Menü
    if (ev.button === 2) {
      ev.currentTarget.setPointerCapture(ev.pointerId)
      zug.current = { art: 'schieben', x: p.x, y: p.y, v: ansicht, bewegt: false }
      return
    }
    if (ev.button !== 0) return
    const ppm = ppmAus(ev)
    if (ev.altKey) return teileIntegral(ppm)
    if (werkzeug === 'referenz') {
      fragReferenz(ppm)
      setWerkzeug('zoom')
      return
    }
    // einzelner Peak: der Gipfel, auf den der Zeiger gesprungen ist
    if (werkzeug === 'einzeln' && !ev.ctrlKey) {
      const sp = spitze(ppm)
      if (sp) setzePeakEinzeln(sp.ppm)
      else setMeldung(t('An dieser Stelle ist kein Peak.'))
      return
    }
    if (werkzeug === 'abstand' && !ev.ctrlKey) {
      ev.currentTarget.setPointerCapture(ev.pointerId)
      zug.current = { art: 'abstand', von: stelle(ppm), x: p.x, bewegt: false }
      return
    }
    // Griff eines überlagerten Spektrums: senkrecht verschieben
    const gr = treffer.current.griffe.find((t) => trifft(t.r, p.x, p.y))
    if (gr) {
      ev.currentTarget.setPointerCapture(ev.pointerId)
      const u = ueber[gr.nr]
      if (!u) return
      zug.current = { art: 'griff', k: u.index, y: p.y, versatz: u.versatz, bewegt: false }
      return
    }
    const rand = randUnter(p, werkzeug !== 'zoom')
    ev.currentTarget.setPointerCapture(ev.pointerId)
    const art: Auswahl['art'] = ev.ctrlKey && ev.shiftKey ? 'loeschen' : ev.ctrlKey || werkzeug === 'integral' ? 'integral' : werkzeug === 'schwelle' ? 'schwelle' : 'zoom'
    // Auf einer Integralkurve entscheidet die Richtung des Ziehens: senkrecht verschiebt die Kurven, waagrecht zieht den
    // Rand des Integrals (wenn die Maus an einem Rand herunterging) oder zoomt wie sonst. Bei schmalen Integralen liegt
    // die ganze Kurve in Reichweite eines Rands; ohne diese Regel ließ sie sich dort nicht verschieben.
    const tr = art === 'zoom' ? zielUnter(p) : null
    if (tr && 'integral' in tr && tr.kurve) {
      zug.current = { art: 'kurve', k: tr.integral, x: p.x, y: p.y, hoehe: a.integralHoehe, bewegt: false, ...(rand ? { rand } : {}) }
      return
    }
    if (rand) {
      setGewaehlt(rand.k)
      setTafel('Integrale')
      zug.current = { art: 'rand', k: rand.k, seite: rand.seite }
      return
    }
    // Klick auf ein Integral (im Spektrum, an der Klammer, am Wert, an der Kurve) wählt es: Ränder dann ziehbar, Werte
    // im Reiter Integrale; Klick auf eine Peak-Beschriftung wählt den Peak (in der Peakliste markiert).
    if (art === 'zoom') {
      zug.current = { x0: ppm, art, y0: p.y }
      setPeakGewaehlt(tr && 'peak' in tr ? tr.peak : null)
      if (tr && 'peak' in tr) return setGewaehlt(null)
      const k = tr && 'integral' in tr ? tr.integral : integrale.findIndex((i) => ppm <= i.von && ppm >= i.bis)
      setGewaehlt(k >= 0 ? k : null)
      if (k >= 0) setTafel('Integrale')
      return
    }
    zug.current = { x0: ppm, art, y0: p.y }
  }
  const bewegen = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!fertig || !ansicht) return
    const p = lage(ev)
    let zg = zug.current
    const z = zeichnung(groesse.b, groesse.h, SCHRIFT, false)
    if (zg?.art === 'phase') {
      // nach oben ziehen dreht positiv: 0,5° je Pixel (1. Ordnung 1° je Pixel), mit Umschalt ein Zehntel davon
      const dy = zg.y - p.y
      if (!zg.bewegt && Math.abs(dy) < 3) return
      zg.bewegt = true
      const fein = ev.shiftKey ? 0.1 : 1
      if (zg.ordnung === 0) setzeE({ ph0: winkel(zg.ph0 + dy * 0.5 * fein) }, false)
      else {
        const d1 = Math.round(dy * fein * 10) / 10
        setzeE({ ph1: Math.round((zg.ph1 + d1) * 10) / 10, ph0: winkel(zg.ph0 - d1 * drehAnteil()) }, false)
      }
      setZeiger(null)
      return
    }
    if (zg?.art === 'schieben') {
      // Spektrum mit der Maus mitnehmen, waagrecht nicht über die Messung hinaus (ein Zittern unter 4 px zählt nicht)
      const dx = p.x - zg.x
      const dy = p.y - zg.y
      if (!zg.bewegt && Math.hypot(dx, dy) < 4) return
      if (!zg.bewegt) setSchiebt(true)
      zg.bewegt = true
      if (!z) return
      const { oben, unten } = geometrie(z)
      const spanne = zg.v.links - zg.v.rechts
      const links = Math.min(fertig.achse.ppmLinks, Math.max(fertig.achse.ppmRechts + spanne, zg.v.links + (dx * spanne) / Math.max(1, groesse.b - RAND.links - RAND.rechts)))
      const proPx = (zg.v.yMax - zg.v.yMin) / Math.max(1, unten - oben)
      setAnsicht({ links, rechts: links - spanne, yMin: zg.v.yMin + dy * proPx, yMax: zg.v.yMax + dy * proPx })
      setZeiger(null)
      return
    }
    if (zg?.art === 'griff') {
      // Versatz als Anteil der Höhe des höchsten Signals im Hauptspektrum
      const dy = p.y - zg.y
      if (!zg.bewegt && Math.abs(dy) < 3) return
      zg.bewegt = true
      if (!z) return
      const { oben, unten } = geometrie(z)
      const proPx = (ansicht.yMax - ansicht.yMin) / Math.max(1, unten - oben)
      setzeVersatz(zg.k, zg.versatz - (dy * proPx) / (hoechster(fertig.y) || 1), false)
      setZeiger(null)
      return
    }
    if (zg?.art === 'kurve') {
      const dx = p.x - zg.x
      const dy = p.y - zg.y
      if (!zg.bewegt) {
        if (Math.hypot(dx, dy) < 4) return
        // waagrecht gezogen: der Rand des Integrals, sonst ein Zoom-Bereich ab der Stelle, an der die Maus herunterging
        if (Math.abs(dx) > Math.abs(dy)) {
          if (zg.rand) {
            setGewaehlt(zg.rand.k)
            setTafel('Integrale')
            zg = zug.current = { art: 'rand', k: zg.rand.k, seite: zg.rand.seite }
          } else zg = zug.current = { x0: ppmVonX({ breite: groesse.b, ansicht }, zg.x), art: 'zoom', y0: zg.y }
        } else zg.bewegt = true
      }
      if (zg.art === 'kurve') {
        if (!z) return
        const { weg } = integralBand(z)
        const start = zg.hoehe
        aendere((x) => ({ ...x, integralHoehe: Math.min(1, Math.max(0, start - dy / Math.max(1, weg))) }), false)
        setZeiger(null)
        return
      }
    }
    const ppm = ppmAus(ev)
    if (zg?.art === 'abstand') {
      const b = stelle(ppm)
      if (Math.abs(p.x - zg.x) >= 4) zg.bewegt = true
      if (zg.bewegt) setAbstand({ von: zg.von.ppm, bis: b.ppm, hVon: zg.von.hoehe, hBis: b.hoehe })
      setZeiger({ ppm: b.ppm, wert: b.hoehe, y: z ? yAusWert(z, b.hoehe) : p.y, fang: true })
      return
    }
    // Werkzeuge, die auf eine Peakspitze zielen (Referenz, einzelner Peak, Abstand, Drehpunkt der Phase): das
    // Fadenkreuz springt auf die Spitze, die ein Klick träfe
    const sp = (werkzeug === 'referenz' || werkzeug === 'phase' || werkzeug === 'einzeln' || werkzeug === 'abstand') && !zg ? spitze(ppm) : null
    if (sp) setZeiger({ ppm: sp.ppm, wert: sp.hoehe, y: z ? yAusWert(z, sp.hoehe) : p.y, fang: true })
    else {
      const schritt = (fertig.achse.ppmLinks - fertig.achse.ppmRechts) / (fertig.achse.n - 1)
      const i = Math.round((fertig.achse.ppmLinks - ppm) / schritt)
      const wert = fertig.y[Math.min(fertig.achse.n - 1, Math.max(0, i))]
      setZeiger({ ppm, wert, y: z ? yAusWert(z, wert) : p.y })
    }
    if (!zg) {
      const rand = randUnter(p, werkzeug !== 'zoom')
      const unter = werkzeug === 'referenz' || werkzeug === 'phase' || werkzeug === 'einzeln' || werkzeug === 'abstand' ? null : zielUnter(p)
      // auf einer Integralkurve gilt der Zeiger für beides (senkrecht die Kurve, waagrecht der Rand)
      const aufKurve = werkzeug === 'zoom' && !!unter && 'integral' in unter && !!unter.kurve
      setAmRand(rand !== null && !aufKurve)
      const tr = aufKurve ? unter : rand ? { integral: rand.k } : unter
      setZiel((alt) => (JSON.stringify(alt) === JSON.stringify(tr) ? alt : tr))
      return
    }
    if (zg.art === 'rand') setzeIntegral(zg.k, { [zg.seite]: ppm }, false)
    else if (zg.art === 'schwelle') {
      // Schwelle: die untere Kante des Rahmens; gesetzt würden die Peaks im Bereich, die darüber hinausragen
      const min = z ? Math.min(wertAusY(z, zg.y0 ?? p.y), wertAusY(z, p.y)) : 0
      const vorschau = Math.abs(p.x - xVon({ breite: groesse.b, ansicht }, zg.x0)) >= 4 ? peaksAbSchwelle(zg.x0, ppm, min) : []
      setPeakVorschau(vorschau)
      setAuswahl({ von: zg.x0, bis: ppm, art: 'schwelle', min, text: vorschau.length === 1 ? t('1 Peak') : t('{n} Peaks', { n: vorschau.length }) })
    } else if (zg.art === 'zoom' || zg.art === 'integral' || zg.art === 'loeschen') setAuswahl({ von: zg.x0, bis: ppm, art: zg.art, text: zg.art === 'loeschen' ? t('Integrale entfernen') : bereichText(zg.x0, ppm) })
  }
  const hoch = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const zg = zug.current
    zug.current = null
    setAuswahl(null)
    setPeakVorschau([])
    setSchiebt(false)
    if (!zg || !ansicht || !fertig) return
    const ppm = ppmAus(ev)
    if (zg.art === 'phase') {
      // einmal für Rückgängig merken (Stand vor dem Ziehen); ohne Ziehen: Drehpunkt auf die Spitze des Peaks
      const jetzt = aJetzt.current?.einstellungen
      if (zg.bewegt && jetzt) setzeE({ ph0: jetzt.ph0, ph1: jetzt.ph1 })
      else if (!zg.bewegt) setDrehpunkt(spitze(ppm)?.ppm ?? ppm)
      return
    }
    if (zg.art === 'griff') {
      // einmal für Rückgängig merken
      if (zg.bewegt) aendere((x) => x)
      return
    }
    if (zg.art === 'kurve') {
      if (zg.bewegt) aendere((x) => x)
      else {
        setGewaehlt(zg.k)
        setPeakGewaehlt(null)
        setTafel('Integrale')
      }
      return
    }
    if (zg.art === 'abstand') {
      if (!zg.bewegt) {
        setAbstand(null)
        setMeldung(t('Von einer Linie zur anderen ziehen; der Zeiger springt auf die Spitzen.'))
        return
      }
      const b = stelle(ppm)
      setAbstand({ von: zg.von.ppm, bis: b.ppm, hVon: zg.von.hoehe, hBis: b.hoehe })
      setMeldung(t('Abstand {hz} Hz ({ppm} ppm).', { hz: zahl(Math.abs(zg.von.ppm - b.ppm) * fertig.achse.sf_MHz, 2), ppm: zahl(Math.abs(zg.von.ppm - b.ppm), 4) }))
      return
    }
    if (zg.art === 'schieben') {
      if (zg.bewegt) return
      // Rechtsklick ohne Ziehen: Menü. Auf einer Peak-Beschriftung für diesen Peak (Wunsch vom 17.11.2026: nicht
      // gleich löschen, sondern „Peak entfernen“ und „Alle Peaks entfernen“ zur Wahl), auf einem Integral für dieses;
      // das Integral wird dabei gewählt, damit man sieht, wofür das Menü gilt.
      const tr = zielUnter(lage(ev))
      if (tr && 'peak' in tr) {
        setPeakGewaehlt(tr.peak)
        setGewaehlt(null)
        setMenue({ x: ev.clientX, y: ev.clientY, ppm, integral: null, peak: tr.peak })
        return
      }
      const k = tr && 'integral' in tr ? tr.integral : integrale.findIndex((i) => ppm <= i.von && ppm >= i.bis)
      if (k >= 0) {
        setGewaehlt(k)
        setPeakGewaehlt(null)
        setTafel('Integrale')
      }
      setMenue({ x: ev.clientX, y: ev.clientY, ppm, integral: k >= 0 ? k : null })
      return
    }
    if (zg.art === 'rand') {
      // Ränder in Ordnung bringen (von links, bis rechts) und einmal für Rückgängig merken
      const i = aJetzt.current?.integrale[zg.k]
      if (i) setzeIntegral(zg.k, { von: Math.max(i.von, i.bis), bis: Math.min(i.von, i.bis) })
      return
    }
    const breitePx = Math.abs(xVon({ breite: groesse.b, ansicht }, ppm) - xVon({ breite: groesse.b, ansicht }, zg.x0))
    if (zg.art === 'schwelle') {
      // Peaks ab einer Schwelle (bis 17.11.2026 „Peaks von Hand“: nahm die Peaks, deren Spitze im Rahmen lag; die
      // Regel war nicht zu erraten). Ohne Ziehen: der Peak an dieser Stelle, wie beim Werkzeug Einzeln.
      if (breitePx < 4) {
        const sp = spitze(ppm)
        if (sp) setzePeakEinzeln(sp.ppm)
        return
      }
      const z = zeichnung(groesse.b, groesse.h, SCHRIFT, false)
      if (!z) return
      const jetzt = lage(ev)
      setzePeaksSchwelle(zg.x0, ppm, Math.min(wertAusY(z, zg.y0 ?? jetzt.y), wertAusY(z, jetzt.y)))
      return
    }
    if (breitePx < 4) return
    if (zg.art === 'integral') fuegeIntegralHinzu(zg.x0, ppm)
    else if (zg.art === 'loeschen') entferneIntegrale(zg.x0, ppm)
    else setAnsicht(skaliere(fertig, { ...ansicht, links: Math.max(zg.x0, ppm), rechts: Math.min(zg.x0, ppm) }))
  }
  // Mausrad: Höhe (um die Grundlinie, sie bleibt stehen); mit Umschalt die Breite um den Zeiger (nicht passiv, sonst
  // rollt die Seite)
  useEffect(() => {
    const c = flaeche.current
    if (!c) return
    const rad = (ev: WheelEvent) => {
      ev.preventDefault()
      setAnsicht((v) => {
        if (!v || !fertig) return v
        const f = ev.deltaY < 0 ? 1 / 1.25 : 1.25
        if (ev.shiftKey) {
          const r = c.getBoundingClientRect()
          const p = ppmVonX({ breite: groesse.b, ansicht: v }, ev.clientX - r.left)
          const links = Math.min(fertig.achse.ppmLinks, p + (v.links - p) * f)
          const rechts = Math.max(fertig.achse.ppmRechts, p - (p - v.rechts) * f)
          return { ...v, links, rechts }
        }
        return { ...v, yMin: v.yMin * f, yMax: v.yMax * f }
      })
    }
    c.addEventListener('wheel', rad, { passive: false })
    return () => c.removeEventListener('wheel', rad)
  }, [fertig, groesse.b])

  // Tasten wie in MestReNova (Z, I, K, Umschalt+K, J, L) und wie in Laborbuch LC-MS
  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      // in Text- und Zahlfeldern gelten die Tasten dem Feld (Regler und Knöpfe nicht)
      const t = ev.target as HTMLElement | null
      if (t?.closest?.('select, textarea, input:not([type=range]):not([type=checkbox])')) return
      // ein Regler mit Fokus behält seine Tasten (Pfeile, Pos1, Ende, Bild auf/ab; Entf soll dort nichts löschen)
      if (t?.matches?.('input[type=range]') && /^(Arrow|Home|End|Page|Delete|Backspace)/.test(ev.key)) return
      if (zweiD) return // die 2D-Ansicht hat eigene Tasten
      const strg = ev.ctrlKey || ev.metaKey
      const k = ev.key.toLowerCase()
      if (strg && k === 'z') {
        ev.preventDefault()
        if (ev.shiftKey) wiederholen()
        else rueckgaengig()
      } else if (strg && k === 'y') {
        ev.preventDefault()
        wiederholen()
      } else if (strg && k === 'c') {
        // markierter Text (z. B. im Bericht) wird wie gewohnt kopiert, sonst das Bild
        if (window.getSelection()?.toString()) return
        ev.preventDefault()
        void kopiereBild()
      } else if (strg || ev.altKey) return
      else if (k === 'z') setWerkzeug('zoom')
      else if (k === 'i') setWerkzeug((w) => (w === 'integral' ? 'zoom' : 'integral'))
      else if (k === 'k') {
        // K: Peaks ab einer Schwelle, Umschalt+K: einzelner Peak
        const neu: Werkzeug = ev.shiftKey ? 'einzeln' : 'schwelle'
        setWerkzeug((w) => (w === neu ? 'zoom' : neu))
      } else if (k === 'j') setWerkzeug((w) => (w === 'abstand' ? 'zoom' : 'abstand'))
      else if (k === 'l') setWerkzeug((w) => (w === 'referenz' ? 'zoom' : 'referenz'))
      else if (k === 'r') fertig && ansicht && setAnsicht(skaliere(fertig, ansicht))
      else if (k === 'f') fertig && setAnsicht(ganzAnsicht(fertig))
      else if (ev.key === '+' || ev.key === '=') zoome(1 / 1.5)
      else if (ev.key === '-' || ev.key === '−') zoome(1.5)
      else if (k === 'p') aendere((x) => ({ ...x, peaksAus: !x.peaksAus }))
      else if (k === 'a') autophase()
      else if (k === 'b') {
        const jetzt = a?.einstellungen.basislinie ?? 'keine'
        if (jetzt !== 'keine') letzteBasis.current = jetzt
        setzeE({ basislinie: jetzt === 'keine' ? letzteBasis.current : 'keine' })
      } else if (ev.key === 'Escape') {
        setMenue(null)
        setFrage(null)
        setWahlOffen(false)
        if (werkzeug === 'phase') beendePhase(false)
        else setWerkzeug('zoom')
        setGewaehlt(null)
        setPeakGewaehlt(null)
        setAbstand(null)
      } else if (ev.key === 'Enter' && werkzeug === 'phase') beendePhase(true)
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && gewaehlt !== null) entferneIntegral(gewaehlt)
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && peakGewaehlt !== null) entfernePeak(peakGewaehlt)
      else if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && gewaehlt !== null && integrale.length) {
        ev.preventDefault()
        setGewaehlt((gewaehlt + (ev.key === 'ArrowRight' ? 1 : -1) + integrale.length) % integrale.length)
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  })

  // angedockt auch beim Laden und bei einem Fehler die Kopfzeile, sonst fehlten Reiter und Schließen
  const nurKopf = (inhalt: ReactNode) =>
    andock ? (
      <div className="nmr">
        <header className="nmr-titel">
          <span className="nmr-logo">{SYM.kolben}</span>
          <b>{appName()} NMR</b>
          <AndockReiter s={andock} />
          <span className="nmr-rechts">
            <AndockKnoepfe s={andock} />
          </span>
        </header>
        {inhalt}
      </div>
    ) : (
      inhalt
    )
  if (fehler) return nurKopf(<div className="nmr-fehler">{fehler}</div>)
  if (zweiD) return <NmrZweiD geladen={zweiD} lade={(x) => void lade(x)} andock={andock} />
  if (!geladen || !m || !a || !fertig) return nurKopf(<div className="nmr-laedt">{t('Laborbuch NMR lädt die Messung …')}</div>)
  const ein = a.einstellungen
  const sel = gewaehlt !== null ? integrale[gewaehlt] : undefined
  const summeH = integrale.filter((i) => !i.lm).reduce((s, i) => s + i.h, 0)
  const wechsle = (w: Werkzeug) => setWerkzeug((x) => (x === w && w !== 'zoom' ? 'zoom' : w))
  const WERKZEUG_NAME: Record<Werkzeug, string> = { zoom: t('Zoomen'), integral: t('Integrieren'), schwelle: t('Peaks ab Schwelle'), einzeln: t('Einzelner Peak'), abstand: t('Abstand messen'), referenz: t('Referenz setzen'), phase: t('Phase von Hand') }
  const WERKZEUG_HINWEIS: Record<Werkzeug, string> = {
    zoom: t('Bereich aufziehen zum Hineinzoomen · Doppelklick zeigt alles'),
    integral: t('Bereich über ein Signal ziehen'),
    schwelle: t('Rahmen ziehen: gesetzt werden die Peaks, die über die untere Kante hinausragen'),
    einzeln: t('Peak anklicken; der Zeiger springt auf die Spitze'),
    abstand: t('Von einer Linie zur anderen ziehen'),
    referenz: t('Peak mit bekannter Lage anklicken'),
    phase: t('Im Spektrum nach oben oder unten ziehen')
  }
  const RASTER_NAME: Record<Raster, string> = { aus: t('aus'), senkrecht: t('senkrechte Linien'), waagrecht: t('waagrechte Linien'), beide: t('kariert') }
  const rasterSymbol = { aus: SYM.rasterAus, senkrecht: SYM.rasterSenkrecht, waagrecht: SYM.rasterWaagrecht, beide: SYM.rasterBeide }[raster]
  const autoTipp = a.integrale.some((i) => i.auto) ? t('Entfernt die automatisch gesetzten Integrale und ihre Multipletts; Strg+Z holt sie zurück') : t('Entfernt alle Integrale und ihre Multipletts; Strg+Z holt sie zurück')
  const entferneAlleIntegrale = () => {
    setGewaehlt(null)
    aendere((x) => ({ ...x, integrale: [], bezug: null }))
  }
  // Basislinie an und aus; beim Einschalten das zuletzt benutzte Verfahren
  const schalteBasis = () => {
    if (ein.basislinie !== 'keine') letzteBasis.current = ein.basislinie
    setzeE({ basislinie: ein.basislinie === 'keine' ? letzteBasis.current : 'keine' })
  }
  // Fensterfunktion wählen, mit brauchbaren Werten für die gewählte Art (Lorentz-Gauß braucht eine negative
  // Linienbreite und einen Gauß-Anteil über 0, sonst tut sie nichts)
  const waehleFenster = (f: Einstellungen['fenster']) =>
    setzeE(f === 'gauss' ? { fenster: f, lb: ein.lb < 0 ? ein.lb : -1, gb: ein.gb > 0 ? ein.gb : 0.3 } : f === 'exp' ? { fenster: f, lb: ein.lb > 0 ? ein.lb : m.kern === '13C' ? 1 : 0.3 } : { fenster: f })
  // Rechtsklick auf einen Reiter (Wunsch vom 17.11.2026): die Messung eines anderen Reiters hier überlagern
  const ueberlagereReiter = async (id: number) => {
    const x = (await nmr.offene()).find((o) => o.id === id)
    if (!x) return setMeldung(t('Diese Messung ist nicht mehr offen.'))
    if (!(await ueberlagere(x.pfad, x.experiment))) setReiter('Datei')
  }
  const reiterBefehle = (teil: { id: number; art: 'nmr' | 'lcms' }): ReiterBefehl[] =>
    teil.id === andock?.ich ? [{ name: t('Spektrum hinzufügen …'), symbol: SYM.hinzu, tun: () => setWahlOffen(true) }] : teil.art === 'nmr' ? [{ name: t('In diesem Spektrum überlagern'), symbol: SYM.ueberlagert, tun: () => void ueberlagereReiter(teil.id) }] : []
  const abstandHz = abstand ? Math.abs(abstand.von - abstand.bis) * fertig.achse.sf_MHz : 0
  const ersterVersatz = Math.min(1, Math.max(0, ueber.find((u) => u.sichtbar)?.versatz ?? 0))

  return (
    <div className="nmr" onContextMenu={(ev) => ev.preventDefault()}>
      <GlobaleTipps kopfFett />
      <header className="nmr-titel">
        <span className="nmr-logo">{SYM.kolben}</span>
        <b>{appName()} NMR</b>
        {andock && <AndockReiter s={andock} befehle={reiterBefehle} />}
        <span className="nmr-datei">
          {!andock && `${kurz(geladen.paket.pfad)} · `}
          {geladen.paket.experiment ? `${geladen.paket.experiment} · ` : ''}
          {m.kern} · {m.loesungsmittel} · {Math.round(m.sfo1_MHz)} MHz{m.scans ? ` · ${m.scans} Scans` : ''}
        </span>
        <span className="nmr-rechts">
          {geladen.nr && (
            <span className="nmr-nr" style={geladen.farbe ? kopfStil(geladen.farbe) : undefined} title={geladen.titel ? `${t('Eintrag {nr}', { nr: geladen.nr })}\n${geladen.titel}` : t('Eintrag {nr}', { nr: geladen.nr })}>
              {SYM.buch}
              {geladen.nr}
            </span>
          )}
          {!geladen.ordner && <span className="nmr-chip leise">{t('Ohne Eintrag')}</span>}
          {andock && <AndockKnoepfe s={andock} />}
        </span>
      </header>

      {/* Reiterzeile in der Farbe des Projekts (Entwurf B, Wunsch vom 18.11.2026); ohne Eintrag wie bisher */}
      <div className={'nmr-kopf' + (geladen?.farbe ? ' farbig' : '')} style={geladen?.farbe ? kopfStil(geladen.farbe) : undefined}>
        <nav className="nmr-reiter">
          <div className="nmr-reiter-liste" role="tablist">
            {REITER.map((r) => (
              <button key={r} type="button" role="tab" aria-selected={reiter === r} className={(reiter === r ? 'an' : '') + (r === 'Analyse' ? ' betont' : '')} onClick={() => setReiter(r)}>
                {t(r)}
              </button>
            ))}
          </div>
          {/* immer zu sehen, in jedem Reiter (Wunsch vom 17.11.2026: „Zoom-Knöpfe und Funktionen sollten auch irgendwo oben stehen“) */}
          <div className="nmr-schnell" role="toolbar" aria-label={t('Ansicht und Rückgängig')}>
            <Klein titel={t('Zoomen: Bereich im Spektrum aufziehen')} kuerzel="Z" symbol={SYM.lupe} an={werkzeug === 'zoom'} tun={() => setWerkzeug('zoom')} />
            <Klein titel={t('Hineinzoomen')} kuerzel="+" symbol={SYM.lupePlus} tun={() => zoome(1 / 1.5)} />
            <Klein titel={t('Herauszoomen')} kuerzel="−" symbol={SYM.lupeMinus} tun={() => zoome(1.5)} />
            <Klein titel={t('Ganzer Messbereich')} kuerzel="F" symbol={SYM.alles} tun={() => setAnsicht(ganzAnsicht(fertig))} />
            <Klein titel={t('Höhe an das größte Signal im Ausschnitt anpassen')} kuerzel="R" symbol={SYM.hoehe} tun={() => ansicht && setAnsicht(skaliere(fertig, ansicht))} />
            <span className="nmr-schnell-trenner" />
            <Klein titel={t('Rückgängig')} kuerzel="Strg+Z" symbol={SYM.rueck} aus={!verlauf.length} tun={rueckgaengig} />
            <Klein titel={t('Wiederholen')} kuerzel="Strg+Y" symbol={SYM.vor} aus={!vorwaerts.length} tun={wiederholen} />
            <span className="nmr-schnell-trenner" />
            <button
              ref={infoKnopf}
              type="button"
              className={'nmr-klein nmr-info-knopf' + (infoOffen !== 'nein' ? ' an' : '')}
              aria-label={t('Tasten und Maus: was wie geht')}
              aria-expanded={infoOffen !== 'nein'}
              onClick={() => setInfoOffen((x) => (x === 'fest' ? 'nein' : 'fest'))}
              onMouseEnter={infoRein}
              onMouseLeave={infoRaus}
            >
              {SYM.info}
            </button>
          </div>
          {infoOffen !== 'nein' && (
            <Aufklapp anker={infoKnopf.current} zu={infoZu} breite={430} rechts>
              <div className="nmr-info-liste" onMouseEnter={infoRein} onMouseLeave={infoRaus}>
                <div className="nmr-aufklapp-titel">{t('Tasten und Maus')}</div>
                <dl className="nmr-tasten">
                  {TASTEN.map(([taste, was]) => (
                    <div key={taste}>
                      <dt>
                        <kbd>{t(taste)}</kbd>
                      </dt>
                      <dd>{t(was)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Aufklapp>
          )}
        </nav>
        <div className="nmr-band" role="tabpanel" aria-label={t(reiter)}>
          {reiter === 'Datei' && (
            <>
              <Gruppe titel={t('Spektren')} breit>
                <Knopf titel={t('Hinzu­fügen')} symbol={SYM.hinzu} tun={() => setWahlOffen(true)} tipp={t('Nimmt ein weiteres Spektrum zum Vergleichen dazu: aus diesem Eintrag, aus einem anderen Reiter oder über die Suche aus jedem anderen Eintrag.')} />
                <div className="nmr-spektren" role="list" aria-label={t('Geladene Spektren')}>
                  <div className="nmr-spektrum-marke haupt" role="listitem" title={`${kurz(geladen.paket.pfad)}\n${geladen.titel || m.titel || `${m.kern}, ${m.datum}`}`}>
                    <label className="nmr-punkt-wahl" title={t('Linienfarbe ändern')}>
                      <span className="nmr-punkt" style={{ background: linienfarbe }} />
                      <input type="color" value={linienfarbe} onChange={(ev) => waehleFarbe(ev.target.value)} aria-label={t('Linienfarbe')} />
                    </label>
                    <span className="name">{kurz(geladen.paket.pfad)}</span>
                  </div>
                  {/* alle gemerkten, auch die, die noch laden oder gerade nicht lesbar sind (die lassen sich so entfernen) */}
                  {a.ueberlagert.map((u, index) => {
                    const v = ueber.find((x) => x.index === index)
                    const name = v?.name ?? kurz(u.pfad)
                    return (
                      <div key={u.pfad + u.experiment + index} className={'nmr-spektrum-marke' + (u.aus ? ' aus' : '') + (v ? '' : ' fehlt')} role="listitem">
                        <button
                          type="button"
                          className="nmr-spektrum-schalter"
                          onClick={() => schalteUeberlagert(index)}
                          disabled={!v}
                          aria-pressed={!u.aus}
                          title={`${name}\n${!v ? t('Wird noch geladen oder ist gerade nicht lesbar. Das Kreuz entfernt es.') : u.aus ? t('Klick blendet das Spektrum ein') : t('Klick blendet das Spektrum aus')}`}
                        >
                          <span className="nmr-punkt" style={{ background: v?.farbe ?? '#b9c0c9' }} />
                          <span className="name">{name}</span>
                        </button>
                        <button type="button" className="nmr-spektrum-weg" title={t('Entfernen')} aria-label={t('{name} entfernen', { name })} onClick={() => entferneUeberlagert(index)}>
                          {SYM.mal}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </Gruppe>
              <Gruppe titel={t('Anordnung')}>
                <Knopf titel={t('Über­lagert')} symbol={SYM.ueberlagert} an={!stapeln} aus={!ueber.length} tun={() => setzeStapeln(false)} tipp={t('Alle Spektren auf derselben Grundlinie. Jedes weitere lässt sich an seinem Griff am linken Rand des Spektrums nach oben oder unten ziehen.')} />
                <Knopf titel={t('Gestapelt')} symbol={SYM.gestapelt} an={stapeln} aus={!ueber.length} tun={() => setzeStapeln(true)} tipp={t('Jedes Spektrum in einem eigenen Streifen, übereinander.')} />
                <label className="nmr-feld nmr-band-regler" title={t('Schiebt die überlagerten Spektren in gleichen Abständen nach oben auseinander')}>
                  <span>{t('Versatz')}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={ersterVersatz}
                    disabled={!ueber.length || stapeln}
                    onChange={(ev) => verteileUeber(Number(ev.target.value), false)}
                    onPointerUp={(ev) => verteileUeber(Number((ev.target as HTMLInputElement).value), true)}
                    onKeyUp={(ev) => verteileUeber(Number((ev.target as HTMLInputElement).value), true)}
                  />
                </label>
              </Gruppe>
              {geladen.paket.experimente.length > 1 && (
                <Gruppe titel={t('Messung')}>
                  <label className="nmr-feld">
                    <span>{t('Experiment')}</span>
                    <select value={geladen.paket.experiment} onChange={(ev) => void lade(ev.target.value)}>
                      {geladen.paket.experimente.map((x) => (
                        <option key={x} value={x}>
                          {x || t('eins')}
                        </option>
                      ))}
                    </select>
                  </label>
                </Gruppe>
              )}
              <Gruppe titel={t('In die Zwischenablage')}>
                <Knopf titel={kopiert === 'bild' ? t('Kopiert') : t('Bild')} symbol={kopiert === 'bild' ? SYM.haken : SYM.kopieren} tun={() => void kopiereBild()} kuerzel="Strg+C" tipp={t('Kopiert das Spektrum als Bild, zum Einfügen in andere Programme.')} />
                <Knopf titel={kopiert === 'bericht' ? t('Kopiert') : t('Bericht')} symbol={kopiert === 'bericht' ? SYM.haken : SYM.bericht} tun={() => void kopiereBericht()} tipp={t('Kopiert den Bericht mit den Multipletts als Text.')} />
                <Knopf titel={kopiert === 'peaks' ? t('Kopiert') : t('Peakliste')} symbol={kopiert === 'peaks' ? SYM.haken : SYM.peakliste} tun={() => void kopierePeaks()} aus={!peaks.length} tipp={t('Kopiert die Peakliste als Tabelle, zum Einfügen in Excel.')} />
              </Gruppe>
              <Gruppe titel={t('Als Datei speichern')}>
                <Knopf titel="PNG" symbol={SYM.bild} tun={() => void exportiere('png')} tipp={t('Spektrum als Bild (PNG).')} />
                <Knopf titel="SVG" symbol={SYM.vektor} tun={() => void exportiere('svg')} tipp={t('Spektrum als Vektorgrafik, zum Beispiel für PowerPoint, Illustrator oder Inkscape.')} />
                <Knopf titel={t('Daten')} symbol={SYM.tabelle} tun={() => void exportiere('csv')} tipp={t('Alle Punkte des Spektrums als Tabelle (CSV): ppm und Intensität.')} />
                <Knopf titel={t('Peakliste')} symbol={SYM.peakliste} tun={() => void exportiere('peaks')} aus={!peaks.length} tipp={t('Peakliste als Tabelle (CSV).')} />
                <Knopf titel={t('Bericht')} symbol={SYM.bericht} tun={() => void exportiere('txt')} tipp={t('Bericht mit den Multipletts als Textdatei.')} />
              </Gruppe>
              <Gruppe titel={t('Laborbuch')}>
                <Knopf haupt titel={kopiert === 'eintrag' ? t('Über­nommen') : t('In den Eintrag')} symbol={kopiert === 'eintrag' ? SYM.haken : SYM.eintrag} tun={() => void inEintrag()} aus={!geladen.ordner} tipp={t('Legt das Bild in den Kasten Bilder des Eintrags und hängt den Bericht an die Beschreibung.')} />
              </Gruppe>
            </>
          )}
          {reiter === 'Verarbeitung' && (
            <>
              <Gruppe titel={t('Messsignal')}>
                <Knopf
                  titel={t('Rauschen / Schärfe')}
                  symbol={SYM.gewichtung}
                  an={ein.fenster !== 'keine'}
                  tun={() => waehleFenster(ein.fenster === 'keine' ? 'exp' : 'keine')}
                  tipp={t('Gewichtet das Messsignal, bevor daraus das Spektrum gerechnet wird. „Weniger Rauschen“ dämpft das Rauschen und macht die Linien etwas breiter. „Schärfere Linien“ trennt eng benachbarte Linien besser und rauscht dafür mehr. Fachbegriff: Fensterfunktion (Apodisierung).')}
                  menue={() => (
                    <>
                      <Wahl
                        wert={ein.fenster}
                        setze={waehleFenster}
                        wahl={[
                          { wert: 'exp', name: t('Weniger Rauschen'), tipp: t('Exponentielle Gewichtung') },
                          { wert: 'gauss', name: t('Schärfere Linien'), tipp: t('Lorentz-Gauß-Gewichtung') },
                          { wert: 'keine', name: t('Aus') }
                        ]}
                      />
                      {ein.fenster === 'exp' && <Zahlfeld titel={t('Verbreiterung der Linien (Hz)')} wert={ein.lb} schritt={0.1} setze={(v) => setzeE({ lb: v })} />}
                      {ein.fenster === 'gauss' && (
                        <div className="nmr-im-paar">
                          <Zahlfeld titel={t('Linienbreite (Hz, negativ)')} wert={ein.lb} schritt={0.1} setze={(v) => setzeE({ lb: v })} />
                          <Zahlfeld titel={t('Gauß-Anteil (0 bis 1)')} wert={ein.gb} schritt={0.05} setze={(v) => setzeE({ gb: v })} />
                        </div>
                      )}
                      <p className="nmr-aufklapp-hinweis">{ein.fenster === 'gauss' ? t('Je negativer die Linienbreite, desto schärfer die Linien und desto stärker das Rauschen.') : t('Üblich sind 0,3 Hz bei ¹H und 1 Hz bei ¹³C.')}</p>
                    </>
                  )}
                />
                <Knopf
                  titel={t('Daten­punkte')}
                  symbol={SYM.punkte}
                  tipp={`${t('Aus wie vielen Punkten das Spektrum besteht. Mehr Punkte zeichnen die Linie feiner; Peaklagen und Kopplungen lassen sich genauer ablesen. An der Messung ändert das nichts. Fachbegriff: Nullauffüllung (Zero Filling).')}\n${t('Jetzt: {n}k Punkte', { n: ein.si / 1024 })}`}
                  menueBreite={270}
                  menue={(zu) => (
                    <>
                      <Wahl
                        wert={ein.si}
                        wahl={SI_WAHL.map((x) => ({ wert: x, name: `${x / 1024}k` }))}
                        setze={(v) => {
                          setzeE({ si: v })
                          zu()
                        }}
                      />
                      <p className="nmr-aufklapp-hinweis">{t('Die Messung selbst hat {n}k Punkte.', { n: zahl(m.re.length / 1024, 0) })}</p>
                    </>
                  )}
                />
              </Gruppe>
              <Gruppe titel={t('Phase')}>
                <Knopf titel={t('Auto­matisch')} symbol={SYM.phaseAuto} tun={autophase} kuerzel="A" tipp={t('Stellt die Phase automatisch ein: danach stehen alle Signale aufrecht auf der Grundlinie, keine Seite taucht darunter.')} />
                <Knopf titel={t('Von Hand')} symbol={SYM.phaseHand} an={werkzeug === 'phase'} tun={() => (werkzeug === 'phase' ? beendePhase(true) : setWerkzeug('phase'))} tipp={t('Phase selbst einstellen: im Spektrum nach oben oder unten ziehen oder die Regler benutzen, die dann über dem Spektrum stehen.')} />
                <Knopf titel={t('Vom Gerät')} symbol={SYM.phaseGeraet} tun={phaseMessung} aus={!r1.current} tipp={t('Übernimmt die Phase aus dem Spektrum, das das Messgerät schon fertig gerechnet und mit der Messung gespeichert hat.')} />
              </Gruppe>
              <Gruppe titel={t('Grundlinie')}>
                <Knopf
                  titel={t('Basislinie')}
                  symbol={SYM.basis}
                  an={ein.basislinie !== 'keine'}
                  tun={schalteBasis}
                  kuerzel="B"
                  tipp={t('Zieht eine schiefe oder gebogene Grundlinie gerade, damit die Integrale stimmen.')}
                  menueBreite={290}
                  menue={() => (
                    <>
                      <Wahl
                        wert={ein.basislinie}
                        setze={(v) => setzeE({ basislinie: v })}
                        wahl={[
                          { wert: 'whittaker', name: t('Anschmiegend'), tipp: t('Whittaker-Glätter') },
                          { wert: 'polynom', name: t('Polynom') },
                          { wert: 'keine', name: t('Aus') }
                        ]}
                      />
                      {ein.basislinie === 'whittaker' && (
                        <>
                          <Regler titel={t('Steifigkeit')} wert={ein.basislinieGlaette} min={4} max={10} schritt={0.5} einheit="" setze={(v, merken) => setzeE({ basislinieGlaette: v }, merken)} />
                          <p className="nmr-aufklapp-hinweis">{t('Schmiegt sich von unten an das Spektrum und folgt auch einer welligen Grundlinie. Je steifer, desto weniger folgt sie breiten Signalen.')}</p>
                        </>
                      )}
                      {ein.basislinie === 'polynom' && (
                        <>
                          <div className="nmr-zeile">
                            <span>{t('Ordnung des Polynoms')}</span>
                            <Wahl wert={ein.basislinieOrdnung} wahl={[1, 2, 3, 4, 5, 6].map((x) => ({ wert: x, name: String(x) }))} setze={(v) => setzeE({ basislinieOrdnung: v })} />
                          </div>
                          <p className="nmr-aufklapp-hinweis">{t('Eine glatte Kurve durch die Stellen ohne Signal. Ordnung 3 passt meist; höher nur bei stark gebogener Grundlinie.')}</p>
                        </>
                      )}
                    </>
                  )}
                />
                <Knopf
                  titel={t('Glätten')}
                  symbol={SYM.glatt}
                  an={ein.glaetten > 0}
                  tun={() => setzeE({ glaetten: ein.glaetten ? 0 : 4 })}
                  tipp={t('Mindert das Rauschen im fertigen Spektrum. Feine Aufspaltungen können dabei verschwimmen. Die Rohdaten bleiben unverändert.')}
                  menue={() => (
                    <Wahl
                      wert={ein.glaetten}
                      setze={(v) => setzeE({ glaetten: v })}
                      wahl={[
                        { wert: 0, name: t('Aus') },
                        { wert: 2, name: t('Leicht') },
                        { wert: 4, name: t('Mittel') },
                        { wert: 8, name: t('Stark') }
                      ]}
                    />
                  )}
                />
              </Gruppe>
              <Gruppe titel={t('Achse')}>
                <Knopf
                  titel={t('Referenz')}
                  symbol={SYM.referenz}
                  an={werkzeug === 'referenz'}
                  tun={() => wechsle('referenz')}
                  kuerzel="L"
                  tipp={t('Eicht die ppm-Achse: einen Peak mit bekannter Lage anklicken, meist das Restsignal des Lösungsmittels, und den Sollwert wählen.')}
                  menue={() => (
                    <>
                      <Zahlfeld titel={t('Verschiebung der Achse (ppm)')} wert={ein.verschiebung} stellen={4} schritt={0.01} setze={(v) => setzeE({ verschiebung: v })} />
                      <div className="nmr-knoepfe">
                        <button type="button" onClick={() => setzeE({ verschiebung: 0 })} disabled={!ein.verschiebung}>
                          {t('Auf 0 zurück')}
                        </button>
                      </div>
                    </>
                  )}
                />
              </Gruppe>
              <Gruppe titel={t('Neu beginnen')}>
                <Knopf
                  titel={t('Zurück­setzen')}
                  symbol={SYM.zurueck}
                  tun={() => {
                    const e2 = startEinstellungen(m, r1.current)
                    aendere((x) => mitEinstellungen(x, e2))
                    setMeldung(t('Verarbeitung wie beim ersten Öffnen.'))
                  }}
                  tipp={t('Stellt die Verarbeitung wie beim ersten Öffnen ein: Werte aus der Messung, Phase passend zum gespeicherten Spektrum. Integrale und Peaks bleiben.')}
                  // nur bei Messungen anderer Hersteller und versteckt im Aufklappfeld: wird fast nie gebraucht
                  menue={
                    geladen.paket.fremd
                      ? () => (
                          <label className="nmr-haken" title={t('Nur nötig, wenn die Signale spiegelverkehrt liegen, etwa das Lösungsmittel an der falschen Stelle. Die Auswertung beginnt dann neu.')}>
                            <input type="checkbox" checked={!!ein.spiegeln} onChange={(ev) => spiegle(ev.target.checked)} /> {t('Spektrum spiegeln')}
                          </label>
                        )
                      : undefined
                  }
                />
              </Gruppe>
            </>
          )}
          {reiter === 'Analyse' && (
            <>
              <Gruppe titel={t('Peaks setzen')}>
                <Knopf
                  titel={t('Auto­matisch')}
                  symbol={SYM.peaksAuto}
                  an={!a.peaksAus}
                  // schaltet an und aus wie die Taste P (Durchsicht vom 17.11.2026: der Knopf zeigte an/aus, setzte beim
                  // Klick aber neu und holte dabei einzeln entfernte Peaks zurück); die holt jetzt ein eigener Knopf zurück
                  tun={() => aendere((x) => ({ ...x, peaksAus: !x.peaksAus }))}
                  kuerzel="P"
                  tipp={t('Zeigt die deutlichen Peaks oder blendet sie wieder aus. Was als deutlich gilt, stellt der Pfeil unter dem Knopf ein.')}
                  menue={() => (
                    <>
                      <Regler titel={t('Schwelle (× Rauschen)')} wert={a.peakSchwelle} min={3} max={200} schritt={1} einheit="" setze={(v, merken) => aendere((x) => ({ ...x, peakSchwelle: v }), merken)} />
                      <Regler titel={t('Mindesthöhe (% des höchsten Signals)')} wert={a.peakAnteil ?? (m.kern === '1H' ? 4 : 0)} min={0} max={20} schritt={0.5} einheit=" %" setze={(v, merken) => aendere((x) => ({ ...x, peakAnteil: v }), merken)} />
                      <p className="nmr-aufklapp-hinweis">{t('Kleinere Peaks setzt „Ab Schwelle“ oder „Einzeln“. Das Lösungsmittel zählt nicht als höchstes Signal.')}</p>
                      <div className="nmr-knoepfe">
                        <button type="button" disabled={!a.peaksWeg.length} onClick={() => aendere((x) => ({ ...x, peaksWeg: [] }))} title={t('Zeigt die Peaks wieder, die einzeln entfernt wurden')}>
                          {t('Entfernte zurückholen')}
                        </button>
                      </div>
                    </>
                  )}
                />
                <Knopf titel={t('Ab Schwelle')} symbol={SYM.peakSchwelle} an={werkzeug === 'schwelle'} tun={() => wechsle('schwelle')} kuerzel="K" tipp={t('Einen Rahmen über einen Bereich ziehen: gesetzt werden dort alle Peaks, die über die untere Kante des Rahmens hinausragen. Rote Striche zeigen schon beim Ziehen, welche das sind.')} />
                <Knopf titel={t('Einzeln')} symbol={SYM.peakEinzeln} an={werkzeug === 'einzeln'} tun={() => wechsle('einzeln')} kuerzel="Umschalt+K" tipp={t('Einen Peak nach dem anderen anklicken. Der Zeiger springt dabei auf die Spitze des nächsten Peaks.')} />
                <Knopf titel={t('Alle entfernen')} symbol={SYM.peaksWeg} aus={!peaks.length} tun={entferneAllePeaks} tipp={t('Entfernt alle Peaks. Einen einzelnen entfernt ein Rechtsklick auf seine Zahl.')} />
              </Gruppe>
              <Gruppe titel={t('Integrale')}>
                <Knopf titel={t('Auto­matisch')} symbol={SYM.integralAuto} tun={integrierenAuto} aus={m.kern !== '1H'} tipp={t('Setzt die Integrale neu: ein Bereich je Signalgruppe, Wasser ausgenommen.')} />
                <Knopf titel={t('Von Hand')} symbol={SYM.integralHand} an={werkzeug === 'integral'} tun={() => wechsle('integral')} aus={m.kern !== '1H'} kuerzel="I" tipp={t('Einen Bereich über ein Signal ziehen. Das geht auch jederzeit mit Strg+Ziehen.')} />
                <Knopf titel={t('Alle entfernen')} symbol={SYM.integraleWeg} aus={!integrale.length} tun={entferneAlleIntegrale} tipp={t('Entfernt alle Integrale und ihre Multipletts. Ein einzelnes entfernt ein Rechtsklick darauf.')} />
              </Gruppe>
              <Gruppe titel={t('Kopplung')}>
                <Knopf titel={t('Abstand messen')} symbol={SYM.kopplung} an={werkzeug === 'abstand'} tun={() => wechsle('abstand')} kuerzel="J" tipp={t('Misst den Abstand zweier Linien in Hz, zum Beispiel eine Kopplungskonstante: von einer Spitze zur anderen ziehen.')} />
              </Gruppe>
            </>
          )}
          {reiter === 'Ansicht' && (
            <>
              <Gruppe titel={t('Anzeigen')}>
                <Knopf titel={t('Raster')} symbol={rasterSymbol} an={raster !== 'aus'} tun={() => setRaster(RASTER_FOLGE[(RASTER_FOLGE.indexOf(raster) + 1) % RASTER_FOLGE.length])} tipp={`${t('Hilfslinien im Spektrum. Jeder Klick schaltet weiter: senkrecht, waagrecht, kariert, aus.')}\n${t('Jetzt: {stand}', { stand: RASTER_NAME[raster] })}`}
                  menue={() => (
                    <div className="nmr-zeile">
                      <span>{t('Dichte der Linien')}</span>
                      <Wahl
                        wert={rasterDichte}
                        setze={(d) => {
                          setRasterDichte(d)
                          if (raster === 'aus') setRaster('senkrecht')
                        }}
                        wahl={[
                          { wert: 1 as const, name: t('Grob') },
                          { wert: 2 as const, name: t('Mittel') },
                          { wert: 3 as const, name: t('Fein') }
                        ]}
                      />
                    </div>
                  )}
                />
                <Knopf titel={t('Multiplett-Schilder')} symbol={SYM.schild} an={schilderAn} tun={() => setSchilderAn((x) => !x)} aus={m.kern !== '1H'} tipp={t('Schilder über den Signalen mit Lage und Aufspaltung, zum Beispiel „7,26 d“.')} />
                <Knopf
                  titel={t('Integral­kurven')}
                  symbol={SYM.kurven}
                  an={integralKurven}
                  tun={() => setIntegralKurven((x) => !x)}
                  aus={m.kern !== '1H'}
                  tipp={t('Stufenkurven über den Integralen. Im Spektrum lassen sie sich mit der Maus nach oben und unten ziehen.')}
                  menue={() => (
                    <>
                      <Regler titel={t('Größe der Kurven')} wert={a.integralGroesse ?? 1} min={0.25} max={3} schritt={0.05} einheit=" ×" setze={(v, merken) => aendere((x) => ({ ...x, integralGroesse: v }), merken)} />
                      <Regler titel={t('Höhe über dem Spektrum')} wert={a.integralHoehe} min={0} max={1} schritt={0.02} einheit="" ohneZahl setze={(v, merken) => aendere((x) => ({ ...x, integralHoehe: v }), merken)} />
                    </>
                  )}
                />
              </Gruppe>
              <Gruppe titel={t('Linienfarbe')}>
                <div className="nmr-farben">
                  {LINIENFARBEN.map((x) => (
                    <button key={x.wert} type="button" className={'nmr-farbe' + (linienfarbe === x.wert ? ' an' : '')} style={{ background: x.wert }} title={t(x.name)} aria-label={t(x.name)} onClick={() => waehleFarbe(x.wert)} />
                  ))}
                  <label className={'nmr-farbe eigene' + (LINIENFARBEN.some((x) => x.wert === linienfarbe) ? '' : ' an')} title={t('Eigene Farbe')}>
                    <input type="color" value={linienfarbe} onChange={(ev) => waehleFarbe(ev.target.value)} aria-label={t('Eigene Farbe')} />
                  </label>
                </div>
              </Gruppe>
            </>
          )}
        </div>
      </div>

      <main className="nmr-mitte">
        <aside className="nmr-links">
          <div className="nmr-tafeln" role="tablist" aria-label={t('Listen')}>
            {TAFELN.map((x) => {
              const name = x === 'Multipletts' && m.kern !== '1H' ? t('Signale') : t(x)
              const anzahl = x === 'Integrale' ? integrale.length : x === 'Multipletts' ? multipletts.length : peaks.length
              return (
                <button key={x} type="button" role="tab" aria-selected={tafel === x} className={tafel === x ? 'an' : ''} onClick={() => setTafel(x)}>
                  {x === 'Integrale' ? SYM.integralZeichen : x === 'Multipletts' ? SYM.multiplett : SYM.peaks}
                  <span>{name}</span>
                  <i>{anzahl}</i>
                </button>
              )
            })}
          </div>
          <div className="nmr-tafel">
            {tafel === 'Integrale' &&
              (m.kern !== '1H' ? (
                <p className="nmr-leer">{t('Integrale gibt es hier nur für ¹H-Spektren.')}</p>
              ) : (
                <>
                  <div className="nmr-im">
                    <div className="nmr-im-kopf">
                      <button type="button" disabled={!integrale.length} onClick={() => setGewaehlt(gewaehlt === null ? 0 : (gewaehlt - 1 + integrale.length) % integrale.length)} title={t('Voriges Integral · ←')}>
                        ‹
                      </button>
                      <b>{sel ? t('Integral {n} von {m}', { n: gewaehlt! + 1, m: integrale.length }) : t('{n} Integrale', { n: integrale.length })}</b>
                      <button type="button" disabled={!integrale.length} onClick={() => setGewaehlt(gewaehlt === null ? 0 : (gewaehlt + 1) % integrale.length)} title={t('Nächstes Integral · →')}>
                        ›
                      </button>
                      {sel && (
                        <button type="button" className="nmr-im-weg" onClick={() => entferneIntegral(gewaehlt!)} title={t('Integral entfernen · Entf')}>
                          {SYM.weg}
                        </button>
                      )}
                    </div>
                    {sel ? (
                      <>
                        <div className="nmr-im-paar">
                          <Zahlfeld titel={t('Von (ppm)')} wert={sel.von} stellen={3} schritt={0.005} setze={(v) => setzeIntegral(gewaehlt!, { von: v })} />
                          <Zahlfeld titel={t('Bis (ppm)')} wert={sel.bis} stellen={3} schritt={0.005} setze={(v) => setzeIntegral(gewaehlt!, { bis: v })} />
                        </div>
                        <Zahlfeld
                          titel={sel.lm ? t('Normiert (Lösungsmittel, nicht im Bericht)') : t('Normiert (Zahl der H)')}
                          wert={Math.round(sel.h * 100) / 100}
                          stellen={2}
                          schritt={1}
                          setze={(v) => v > 0 && aendere((x) => ({ ...x, bezug: { index: gewaehlt!, h: v } }))}
                        />
                        <div className="nmr-im-werte">
                          <span>{t('Fläche (absolut)')}</span>
                          <b>{sel.wert.toExponential(4)}</b>
                          <span>{t('Summe aller Integrale')}</span>
                          <b>{zahl(summeH, 2)} H</b>
                          <span>{t('Bezug')}</span>
                          <b>{a.bezug ? (a.bezug.index === gewaehlt ? t('dieses Integral') : t('Integral {n} = {h} H', { n: a.bezug.index + 1, h: zahl(a.bezug.h, 2) })) : t('kleinstes deutliches = 1 H')}</b>
                        </div>
                        <label className="nmr-zeile">
                          <span>{t('Multiplizität')}</span>
                          <select value={a.integrale[gewaehlt!]?.art ?? 'auto'} onChange={(ev) => setzeIntegral(gewaehlt!, { art: ev.target.value === 'auto' ? undefined : (ev.target.value as Art) })}>
                            {ARTEN.map((x) => (
                              <option key={x} value={x}>
                                {x === 'auto' ? t('automatisch') : x}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    ) : (
                      <p className="nmr-leer">{t('Integral im Spektrum anklicken: Ränder dort ziehen, Werte hier einstellen. Neu mit I oder Strg+Ziehen.')}</p>
                    )}
                  </div>
                  <table className="nmr-tabelle">
                    <tbody>
                      {integrale.map((i, k) => (
                        <tr key={k} className={(gewaehlt === k ? 'gewaehlt ' : '') + (i.lm ? 'leise' : '')} onClick={() => setGewaehlt(k)} title={i.lm ? t('Lösungsmittel oder Wasser, nicht im Bericht') : undefined}>
                          <td>
                            {zahl(i.von)} – {zahl(i.bis)}
                          </td>
                          <td className="zahl">
                            <b>{i.lm ? t('LM') : zahl(i.h)}</b> {i.lm ? '' : 'H'}
                            {a.bezug?.index === k && (
                              <span className="nmr-bezug" title={t('Bezug')}>
                                {' '}
                                ●
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {a.integrale.some((i) => i.auto) && (
                    <div className="nmr-knoepfe">
                      <button type="button" onClick={entferneAutomatische} title={autoTipp}>
                        {t('Automatische entfernen')}
                      </button>
                    </div>
                  )}
                </>
              ))}

            {tafel === 'Multipletts' &&
              (multipletts.length ? (
                <table className="nmr-tabelle">
                  <tbody>
                    {multipletts.map((x, k) => (
                      <tr
                        key={k}
                        onClick={() => {
                          const j = integrale.findIndex((i) => !i.lm && Math.abs(i.von - x.von) < 1e-6 && Math.abs(i.bis - x.bis) < 1e-6)
                          if (j >= 0) setGewaehlt(j)
                        }}
                      >
                        <td>
                          {zahl(x.zentrum, m.kern === '13C' ? 1 : 2)} {m.kern === '1H' ? x.art : ''}
                        </td>
                        <td className="zahl">
                          {x.j.length ? <b>{x.j.map((j) => zahl(j, 1)).join(', ')} Hz</b> : null} {x.h ? `${x.h}H` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="nmr-leer">{m.kern === '1H' ? t('Noch keine Multipletts. Sie entstehen aus den Integralen: unter Analyse „Automatisch“ oder mit I einen Bereich aufziehen.') : t('Noch keine Signale. Unter Analyse lassen sich Peaks setzen.')}</p>
              ))}

            {tafel === 'Peaks' &&
              (peaks.length ? (
                <table className="nmr-tabelle nmr-peaks">
                  <thead>
                    <tr>
                      <th>{t('Nr.')}</th>
                      <th className="zahl">δ (ppm)</th>
                      <th className="zahl">Hz</th>
                      <th className="zahl">{t('Höhe %')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const groesster = Math.max(0, ...peaks.map((p) => p.hoehe)) || 1
                      return peaks.map((p, k) => (
                        <tr
                          key={p.ppm}
                          className={peakGewaehlt === p.ppm ? 'gewaehlt' : ''}
                          onMouseEnter={() => setZiel({ peak: p.ppm })}
                          onMouseLeave={() => setZiel(null)}
                          onClick={() => zeigePeak(p.ppm)}
                          onDoubleClick={() => zeigePeak(p.ppm, true)}
                          title={t('Klick: im Spektrum markieren · Doppelklick: hineinzoomen')}
                        >
                          <td>{k + 1}</td>
                          <td className="zahl">
                            <b>{zahl(p.ppm, 4)}</b>
                          </td>
                          <td className="zahl">{zahl(p.ppm * m.sf_MHz, 1)}</td>
                          <td className="zahl">{zahl((100 * p.hoehe) / groesster, 1)}</td>
                          <td className="zahl">
                            <button
                              type="button"
                              className="nmr-weg"
                              title={t('Peak entfernen · Entf')}
                              onClick={(ev) => {
                                ev.stopPropagation()
                                entfernePeak(p.ppm)
                              }}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))
                    })()}
                  </tbody>
                </table>
              ) : (
                <p className="nmr-leer">{t('Keine Peaks gesetzt. Unter Analyse: „Automatisch“ setzt alle deutlichen, „Ab Schwelle“ und „Einzeln“ setzen sie von Hand.')}</p>
              ))}
          </div>
          {/* Bericht immer unten links (Wunsch vom 17.11.2026), mit Kopieren und Übernehmen */}
          <section className="nmr-bericht-feld" aria-label={t('Bericht')}>
            <div className="nmr-bericht-kopf">
              {SYM.bericht}
              <b>{t('Bericht')}</b>
              <Klein titel={kopiert === 'bericht' ? t('Kopiert') : t('Bericht kopieren')} symbol={kopiert === 'bericht' ? SYM.haken : SYM.kopieren} tun={() => void kopiereBericht()} klasse={kopiert === 'bericht' ? 'gut' : ''} />
              <button type="button" className="nmr-haupt nmr-mit-symbol" onClick={() => void inEintrag()} disabled={!geladen.ordner} title={`${t('In den Eintrag übernehmen')}\n${t('Legt das Bild in den Kasten Bilder des Eintrags und hängt den Bericht an die Beschreibung.')}`}>
                {kopiert === 'eintrag' ? SYM.haken : SYM.eintrag}
                <span>{kopiert === 'eintrag' ? t('Übernommen') : t('In den Eintrag')}</span>
              </button>
            </div>
            <div className="nmr-bericht">{berichtText}</div>
          </section>
        </aside>

        <section className="nmr-flaeche">
          <div className="nmr-spalte">
            {werkzeug === 'phase' && (
              <div className="nmr-phase-leiste">
                <b>{t('Phase von Hand')}</b>
                <Regler titel={t('0. Ordnung')} wert={ein.ph0} min={-180} max={180} schritt={0.5} einheit="°" setze={(v, merken) => setzeE({ ph0: v }, merken)} />
                <Regler titel={t('1. Ordnung')} wert={ein.ph1} min={-360} max={360} schritt={0.5} einheit="°" setze={(v, merken) => setzeE({ ph1: v }, merken)} />
                {drehpunkt !== null && (
                  <span>
                    {t('Drehpunkt')} <b>{zahl(drehpunkt, 2)} ppm</b>
                  </span>
                )}
                <small>{t('Im Spektrum ziehen: 0. Ordnung · rechte Maustaste oder Strg: 1. Ordnung · Umschalt: fein · Klick: Drehpunkt')}</small>
                <button type="button" className="nmr-haupt" onClick={() => beendePhase(true)} title={t('Phase behalten · Enter')}>
                  {t('Fertig')}
                </button>
                <button type="button" onClick={() => beendePhase(false)} title={t('Phase wie vorher · Esc')}>
                  {t('Abbrechen')}
                </button>
              </div>
            )}
            <div className="nmr-huelle" ref={huelle}>
              <canvas
                ref={flaeche}
                className={'werkzeug-' + werkzeug + (schiebt ? ' schiebt' : auswahl ? ' zieht' : amRand ? ' am-rand' : ziel && ('griff' in ziel || ('integral' in ziel && ziel.kurve)) ? ' senkrecht' : ziel ? ' ueber-ziel' : '')}
                onPointerDown={runter}
                onPointerMove={bewegen}
                onPointerUp={hoch}
                onPointerLeave={() => {
                  setZeiger(null)
                  setAmRand(false)
                  setZiel(null)
                }}
                onDoubleClick={() => werkzeug === 'zoom' && setAnsicht(ganzAnsicht(fertig))}
                // das Menü öffnet beim Loslassen der rechten Maustaste (hoch), damit Ziehen verschieben kann
                onContextMenu={(ev) => ev.preventDefault()}
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="nmr-status">
        <span className="nmr-werkzeug-name" title={t('Gewähltes Werkzeug')}>
          {WERKZEUG_NAME[werkzeug]}
        </span>
        {zeiger ? (
          <>
            <span>δ {zahl(zeiger.ppm, 4)} ppm</span>
            <span>{zahl(zeiger.ppm * m.sf_MHz, 1)} Hz</span>
            <span>
              {t('Intensität')} {zeiger.wert.toExponential(2)}
            </span>
          </>
        ) : (
          <span title={t('Phase 0. und 1. Ordnung · Datenpunkte · Verbreiterung der Linien')}>
            {t('Phase')} {zahl(ein.ph0, 1)}° / {zahl(ein.ph1, 1)}° · {ein.si / 1024}k · LB {zahl(ein.lb, 1)} Hz
          </span>
        )}
        {abstand && (
          <span className="nmr-abstand" title={t('Zuletzt gemessener Abstand; Esc entfernt die Messlinie')}>
            Δ {zahl(abstandHz, 2)} Hz · {zahl(Math.abs(abstand.von - abstand.bis), 4)} ppm
          </span>
        )}
        <span className={'nmr-meldung' + (meldung ? ' neu' : '')} title={meldung || WERKZEUG_HINWEIS[werkzeug]}>
          {meldung || WERKZEUG_HINWEIS[werkzeug]}
        </span>
        <button ref={tastenKnopf} type="button" className={'nmr-tasten-knopf' + (tastenOffen ? ' an' : '')} onClick={() => setTastenOffen((x) => !x)} aria-expanded={tastenOffen} title={t('Tasten und Maus: was wie geht')}>
          {SYM.tasten}
          <span>{t('Tasten')}</span>
        </button>
        {tastenOffen && (
          <Aufklapp anker={tastenKnopf.current} zu={() => setTastenOffen(false)} breite={420} oben>
            <div className="nmr-aufklapp-titel">{t('Tasten und Maus')}</div>
            <dl className="nmr-tasten">
              {TASTEN.map(([taste, was]) => (
                <div key={taste}>
                  <dt>{t(taste)}</dt>
                  <dd>{t(was)}</dd>
                </div>
              ))}
            </dl>
          </Aufklapp>
        )}
      </footer>

      {menue && (
        <div
          className="nmr-menue"
          // im Fenster halten (mit Integral ist das Menü etwa 260 px hoch, sonst rund 150 px)
          style={{ left: Math.min(menue.x, window.innerWidth - 400), top: Math.min(menue.y, window.innerHeight - (menue.integral !== null ? 270 : 160)) }}
          onMouseLeave={() => setMenue(null)}
        >
          {menue.peak !== undefined && (
            <>
              <div className="nmr-menue-kopf">{t('Peak {ppm} ppm', { ppm: zahl(menue.peak, 2) })}</div>
              <Punkt symbol={SYM.weg} name={t('Peak entfernen')} tun={() => (entfernePeak(menue.peak!), setMenue(null))} />
              <Punkt symbol={SYM.peaksWeg} name={t('Alle Peaks entfernen')} tun={() => (entferneAllePeaks(), setMenue(null))} />
              <hr />
              <Punkt symbol={SYM.referenz} name={t('Als Referenz setzen …')} tun={() => (fragReferenz(menue.peak!), setMenue(null))} />
            </>
          )}
          {menue.integral !== null && integrale[menue.integral] && (
            <>
              {/* Zahl der H gleich hier (Wunsch vom 05.11.2026, vorher ein eigenes Fenster); Enter übernimmt */}
              <form
                className="nmr-menue-h"
                onSubmit={(ev) => {
                  ev.preventDefault()
                  const v = Number(String(new FormData(ev.currentTarget).get('h') ?? '').replace(',', '.'))
                  if (Number.isFinite(v) && v > 0) aendere((x) => ({ ...x, bezug: { index: menue.integral!, h: v } }))
                  setMenue(null)
                }}
              >
                <label>
                  {t('Zahl der H')}
                  <input name="h" autoFocus defaultValue={zahl(Math.round(integrale[menue.integral!].h * 100) / 100, Number.isInteger(Math.round(integrale[menue.integral!].h * 100) / 100) ? 0 : 2)} onFocus={(ev) => ev.currentTarget.select()} aria-label={t('Zahl der H in diesem Integral')} />
                </label>
                <button type="submit" title={t('Übernehmen; die anderen Integrale rechnen mit · Enter')}>
                  ↵
                </button>
              </form>
              <div className="nmr-menue-arten">
                {ARTEN.map((x) => (
                  <button
                    key={x}
                    type="button"
                    className={(a.integrale[menue.integral!]?.art ?? 'auto') === x ? 'an' : ''}
                    onClick={() => {
                      setzeIntegral(menue.integral!, { art: x === 'auto' ? undefined : x })
                      setMenue(null)
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <Punkt symbol={SYM.teilen} name={t('Integral hier teilen')} tun={() => (teileIntegral(menue.ppm), setMenue(null))} />
              <Punkt symbol={SYM.weg} name={t('Integral entfernen')} tun={() => (entferneIntegral(menue.integral!), setMenue(null))} />
              <Punkt symbol={SYM.integraleWeg} name={t('Alle Integrale entfernen')} tun={() => (entferneAlleIntegrale(), setMenue(null))} />
              <hr />
            </>
          )}
          {menue.peak === undefined && (
            <>
              <Punkt symbol={SYM.referenz} name={t('Referenz hier setzen …')} tun={() => (fragReferenz(menue.ppm), setMenue(null))} />
              {a.lmMarke && (
                <Punkt
                  symbol={SYM.weg}
                  name={t('Beschriftung „{name}“ entfernen', { name: a.lmMarke.text })}
                  tun={() => (aendere(({ lmMarke: _weg, ...x }) => x), setMenue(null))}
                />
              )}
              <Punkt symbol={SYM.alles} name={t('Ganzer Messbereich')} tun={() => (setAnsicht(ganzAnsicht(fertig)), setMenue(null))} />
              <Punkt symbol={SYM.kopieren} name={t('Bild kopieren')} tun={() => (void kopiereBild(), setMenue(null))} />
            </>
          )}
        </div>
      )}

      {wahlOffen && <SpektrumWahl weitere={weitere} dabei={a.ueberlagert.map((u) => u.pfad)} hinzu={ueberlagere} zu={() => setWahlOffen(false)} />}

      {frage && (
        <form
          className="nmr-frage"
          onSubmit={(ev) => {
            ev.preventDefault()
            const v = Number(frage.wert.replace(',', '.'))
            if (!Number.isFinite(v)) return
            if (frage.art === 'bezug' && frage.index !== undefined) aendere((x) => ({ ...x, bezug: { index: frage.index!, h: v } }))
            if (frage.art === 'referenz' && frage.ppm !== undefined) {
              const ist = frage.ppm
              // Soll-Wert eines bekannten Signals (zuerst das Lösungsmittel der Messung): sein Name kommt über den Peak
              const treffer = loesungsmittelListe(m.kern, m.loesungsmittel).flatMap((l) => l.signale.map((x) => ({ l, x }))).find(({ x }) => Math.abs(x.ppm - v) < 0.005)
              const text = treffer ? (treffer.x.wasser ? (treffer.l.name === 'D₂O' ? 'HDO' : 'H₂O') : treffer.l.name) : null
              aendere((x) => {
                const verschiebung = Math.round((x.einstellungen.verschiebung + v - ist) * 10000) / 10000
                const { lmMarke: _alt, ...ohne } = mitEinstellungen(x, { ...x.einstellungen, verschiebung })
                return text ? { ...ohne, lmMarke: { ppm: Math.round((ist - x.einstellungen.verschiebung) * 1e5) / 1e5, text } } : ohne
              })
            }
            setFrage(null)
          }}
        >
          {frage.art === 'referenz' ? (
            <>
              <div className="nmr-frage-titel">{t('Referenz setzen')}</div>
              <div className="nmr-im-paar">
                <label>
                  {t('Jetzt (ppm)')}
                  <input value={zahl(frage.ppm ?? 0, 4)} readOnly tabIndex={-1} />
                </label>
                <label>
                  {t('Soll (ppm)')}
                  <input autoFocus value={frage.wert} onChange={(ev) => setFrage({ ...frage, wert: ev.target.value })} />
                </label>
              </div>
              <div className="nmr-lm-liste" aria-label={t('Lösungsmittel')}>
                {loesungsmittelListe(m.kern, m.loesungsmittel).map((l) => (
                  <div key={l.name} className="nmr-lm">
                    <span>{t(l.name)}</span>
                    {l.signale.map((x) => (
                      <button
                        key={x.ppm}
                        type="button"
                        className={(frage.wert === zahl(x.ppm, 2) ? 'an' : '') + (x.wasser ? ' wasser' : '')}
                        title={x.wasser ? t('Wasser im Lösungsmittel; die Lage schwankt, zum Eichen besser das Restsignal') : t('Restsignal des Lösungsmittels')}
                        onClick={() => setFrage({ ...frage, wert: zahl(x.ppm, 2) })}
                      >
                        {x.wasser && <i>{l.name === 'D₂O' ? 'HDO' : 'H₂O'}</i>}
                        {zahl(x.ppm, 2)}
                        <small>{x.art}</small>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <label>
              {t('Zahl der H in diesem Integral')}
              <input autoFocus value={frage.wert} onChange={(ev) => setFrage({ ...frage, wert: ev.target.value })} />
            </label>
          )}
          <button type="submit" className="nmr-haupt">
            {t('Übernehmen')}
          </button>
          <button type="button" onClick={() => setFrage(null)}>
            {t('Abbrechen')}
          </button>
        </form>
      )}
    </div>
  )
}
