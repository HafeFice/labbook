// Laborbuch NMR, 2D-Ansicht (Merkliste Punkt 3, 27.10.2026): das von TopSpin verarbeitete Spektrum (pdata/1/2rr) als
// Höhenlinien, F2 unten (ppm nach rechts fallend), F1 rechts (ppm nach unten steigend), wie in TopSpin und MestReNova.
// Positive Linien blau, negative rot (z. B. CH₂ im editierten HSQC), oben und links die Projektion (größter Wert je
// Spalte bzw. Zeile im Ausschnitt). Bedienung wie im 1D-Fenster: Ziehen zoomt, Doppelklick zeigt alles, rechte
// Maustaste ziehen verschiebt, das Mausrad setzt die unterste Höhenlinie (wie in TopSpin), Strg+C kopiert das Bild.
// Hat TopSpin nicht verarbeitet (nur ser), verarbeitet die App selbst (verarbeite2D) und sagt das oben rechts;
// sonst wird nichts verarbeitet, gerechnet ist nur die Rauschschätzung, nach der die Höhenlinien gestaffelt werden.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { autoPhaseF2, brukerSpektrum2D, hoehenlinien, mischePhaseF2, mitWerten, stufen, verarbeite2D, verkleinere, type Spektrum2D } from '../../../shared/nmr/zweiD'
import { nmr, type AndockStand, type Geladen } from './api'
import { AndockKnoepfe, AndockReiter } from './AndockKopf'
import { appName, t } from '../../../shared/sprache'
import { dezimal } from '../format'
import { kopfStil } from '../farben'
import { GlobaleTipps } from '../GlobaleTipps'
import { Knopf, Zahlfeld } from './Band'
import { SYM as NMR_SYM } from './symbole'

type Ansicht = { l2: number; r2: number; o1: number; u1: number } // F2 links > rechts, F1 oben < unten (ppm)
const zahl = (v: number, s = 2) => dezimal(v.toFixed(s))
const kurz = (pfad: string) => (pfad.split('/').pop() ?? pfad).replace(/\.zip$/i, '')
const BLAU = '#1d4ed8'
const ROT = '#c62828'
const HILFE = 'Ziehen zoomt · Doppelklick alles · Rad Höhenlinien · rechte Maustaste ziehen: verschieben · F alles · Strg+C Bild'

// schöne Teilung: 1, 2 oder 5 · 10^k
function teilung(spanne: number, ziel: number): number {
  const roh = spanne / Math.max(1, ziel)
  const p = 10 ** Math.floor(Math.log10(roh))
  for (const f of [1, 2, 5, 10]) if (f * p >= roh) return f * p
  return 10 * p
}

const ganz = (s: Spektrum2D): Ansicht => ({ l2: s.f2.links, r2: s.f2.rechts, o1: s.f1.rechts, u1: s.f1.links })

// gespeicherte Auswertung einer 2D-Messung (Dateien\<Messung>_<Experiment>.nmr.json im Eintrag): bisher nur die
// zusätzliche Phase in F2 (seit 19.11.2026)
type Auswertung2D = { version: 1; art: '2D'; messung: string; experiment: string; phaseF2Zusatz: [number, number] }
function lesePhaseF2(roh: unknown, messung: string, experiment: string): [number, number] {
  const r = roh as Partial<Auswertung2D> | null
  const z = r?.phaseF2Zusatz
  return r?.art === '2D' && r.messung === messung && r.experiment === experiment && Array.isArray(z) && z.length === 2 && z.every((v) => typeof v === 'number' && Number.isFinite(v)) ? [z[0], z[1]] : [0, 0]
}

type Bild = { b: number; h: number; s: number; projektionen: boolean }
function raender(z: Bild) {
  const f = z.s / 11
  const proj = z.projektionen ? Math.round(64 * f) : 0
  return { links: Math.round(10 * f) + proj, oben: Math.round(8 * f) + proj, rechts: Math.round(54 * f), unten: Math.round(36 * f), proj }
}

// alles zeichnen, für den Bildschirm und für den Export (größer, ohne Zeiger)
function zeichne2D(g: CanvasRenderingContext2D, sp: Spektrum2D, a: Ansicht, z: Bild, basis: number, pos: boolean, neg: boolean, zeiger: { p2: number; p1: number; text: string } | null, auswahl: { x0: number; y0: number; x1: number; y1: number } | null) {
  const { b, h, s } = z
  const f = s / 11
  const r = raender(z)
  const x0 = r.links
  const x1 = b - r.rechts
  const y0 = r.oben
  const y1 = h - r.unten
  const X = (ppm: number) => x0 + ((a.l2 - ppm) / (a.l2 - a.r2)) * (x1 - x0)
  const Y = (ppm: number) => y0 + ((ppm - a.o1) / (a.u1 - a.o1)) * (y1 - y0)
  g.clearRect(0, 0, b, h)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, b, h)

  // sichtbarer Bereich in Indizes; Gitter höchstens so fein wie der Bildschirm
  const s2 = (ppm: number) => ((ppm - sp.f2.links) / (sp.f2.rechts - sp.f2.links)) * (sp.n2 - 1)
  const s1 = (ppm: number) => ((ppm - sp.f1.links) / (sp.f1.rechts - sp.f1.links)) * (sp.n1 - 1)
  const c0 = Math.max(0, Math.floor(s2(a.l2)))
  const c1 = Math.min(sp.n2 - 1, Math.ceil(s2(a.r2)))
  const z0 = Math.max(0, Math.floor(s1(a.u1)))
  const z1 = Math.min(sp.n1 - 1, Math.ceil(s1(a.o1)))
  if (c1 - c0 < 1 || z1 - z0 < 1) return
  const gitter = verkleinere(sp, z0, z1, c0, c1, Math.round((y1 - y0) / (1.2 * f)), Math.round((x1 - x0) / (1.2 * f)))
  // Gitterpunkt (Spalte gx, Zeile gy) → Bildschirm
  const ppm2 = (gx: number) => sp.f2.links + ((sp.f2.rechts - sp.f2.links) * (c0 + (gx / (gitter.spalten - 1)) * (c1 - c0))) / (sp.n2 - 1)
  const ppm1 = (gy: number) => sp.f1.links + ((sp.f1.rechts - sp.f1.links) * (z0 + (gy / (gitter.zeilen - 1)) * (z1 - z0))) / (sp.n1 - 1)
  const ax = X(ppm2(1)) - X(ppm2(0))
  const bx = X(ppm2(0))
  const ay = Y(ppm1(1)) - Y(ppm1(0))
  const by = Y(ppm1(0))

  // Höhenlinien
  g.save()
  g.beginPath()
  g.rect(x0, y0, x1 - x0, y1 - y0)
  g.clip()
  const faktor = Math.max(1.3, (sp.hoechster / basis) ** (1 / 15))
  const hoehen = stufen(basis, sp.hoechster, faktor)
  g.lineWidth = Math.max(1, 0.9 * f)
  for (const [an, vz, farbe] of [[pos, 1, BLAU], [neg, -1, ROT]] as [boolean, number, string][]) {
    if (!an) continue
    g.strokeStyle = farbe
    g.beginPath()
    for (const hh of hoehen) {
      const l = hoehenlinien(gitter.werte, gitter.zeilen, gitter.spalten, vz * hh)
      for (let i = 0; i < l.length; i += 4) {
        g.moveTo(ax * l[i] + bx, ay * l[i + 1] + by)
        g.lineTo(ax * l[i + 2] + bx, ay * l[i + 3] + by)
      }
    }
    g.stroke()
  }
  g.restore()

  // Projektionen: größter Wert je Spalte (oben) und je Zeile (links) im Ausschnitt
  if (z.projektionen) {
    const oben = new Float32Array(gitter.spalten)
    const links = new Float32Array(gitter.zeilen)
    for (let gy = 0; gy < gitter.zeilen; gy++)
      for (let gx = 0; gx < gitter.spalten; gx++) {
        const v = Math.max(0, gitter.werte[gy * gitter.spalten + gx])
        if (v > oben[gx]) oben[gx] = v
        if (v > links[gy]) links[gy] = v
      }
    const mo = Math.max(...oben) || 1
    const ml = Math.max(...links) || 1
    g.save()
    g.beginPath()
    g.rect(x0, 0, x1 - x0, y0) // nur über bzw. neben dem Rahmen, nicht darüber hinaus
    g.rect(0, y0, x0, y1 - y0)
    g.clip()
    g.strokeStyle = '#2b2f36'
    g.lineWidth = f
    g.beginPath()
    oben.forEach((v, gx) => {
      const x = ax * gx + bx
      const y = y0 - 4 * f - (v / mo) * (r.proj - 8 * f)
      if (gx === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    })
    links.forEach((v, gy) => {
      const y = ay * gy + by
      const x = x0 - 4 * f - (v / ml) * (r.proj - 8 * f)
      if (gy === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    })
    g.stroke()
    g.restore()
  }

  // Rahmen und Achsen: F2 unten, F1 rechts
  g.strokeStyle = '#a3abb5'
  g.lineWidth = f
  g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0)
  g.fillStyle = '#4b5664'
  g.font = `${s}px "Segoe UI", sans-serif`
  const achse = (von: number, bis: number, laenge: number, setze: (p: number, text: string) => void) => {
    const sp2 = Math.abs(von - bis)
    const t = teilung(sp2, Math.max(4, Math.floor(laenge / (55 * f))))
    const stellen = Math.max(0, -Math.floor(Math.log10(t) + 1e-9))
    const lo = Math.min(von, bis)
    const hi = Math.max(von, bis)
    for (let k = Math.ceil(lo / t - 1e-9); k * t <= hi + 1e-9; k++) setze(k * t, zahl(k * t, stellen))
  }
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.beginPath()
  achse(a.l2, a.r2, x1 - x0, (p, text) => {
    const x = Math.round(X(p)) + 0.5
    g.moveTo(x, y1)
    g.lineTo(x, y1 + 5 * f)
    g.fillText(text, x, y1 + 7 * f)
  })
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  achse(a.o1, a.u1, y1 - y0, (p, text) => {
    const y = Math.round(Y(p)) + 0.5
    g.moveTo(x1, y)
    g.lineTo(x1 + 5 * f, y)
    g.fillText(text, x1 + 7 * f, y)
  })
  g.stroke()
  // Achsentitel mittig unter bzw. neben der Achse; der rechte um 90° gedreht, Schrift nach links ins Bild
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.fillText(`δ ${sp.kern2} (ppm)`, (x0 + x1) / 2, y1 + 20 * f)
  g.save()
  g.translate(b - 4 * f, (y0 + y1) / 2)
  g.rotate(Math.PI / 2)
  g.textBaseline = 'top'
  g.fillText(`δ ${sp.kern1} (ppm)`, 0, 0)
  g.restore()

  if (auswahl) {
    g.fillStyle = 'rgba(30, 35, 45, 0.07)'
    g.strokeStyle = '#8a929d'
    g.setLineDash([4, 3])
    const rx = Math.min(auswahl.x0, auswahl.x1)
    const ry = Math.min(auswahl.y0, auswahl.y1)
    g.fillRect(rx, ry, Math.abs(auswahl.x1 - auswahl.x0), Math.abs(auswahl.y1 - auswahl.y0))
    g.strokeRect(rx + 0.5, ry + 0.5, Math.abs(auswahl.x1 - auswahl.x0), Math.abs(auswahl.y1 - auswahl.y0))
    g.setLineDash([])
  }
  if (zeiger) {
    const x = Math.round(X(zeiger.p2)) + 0.5
    const y = Math.round(Y(zeiger.p1)) + 0.5
    g.strokeStyle = 'rgba(31, 95, 191, 0.45)'
    g.lineWidth = 1
    g.setLineDash([3, 3])
    g.beginPath()
    g.moveTo(x, y0)
    g.lineTo(x, y1)
    g.moveTo(x0, y)
    g.lineTo(x1, y)
    g.stroke()
    g.setLineDash([])
    g.font = `${s}px "Segoe UI", sans-serif`
    const w = g.measureText(zeiger.text).width + 10
    const bx2 = x + 8 + w > x1 ? x - 8 - w : x + 8
    const by2 = Math.max(y0, Math.min(y1 - s * 1.8, y - s * 2.2))
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.fillRect(bx2, by2, w, s * 1.7)
    g.strokeStyle = 'rgba(31, 95, 191, 0.6)'
    g.strokeRect(bx2 + 0.5, by2 + 0.5, w, s * 1.7)
    g.fillStyle = '#1f5fbf'
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(zeiger.text, bx2 + 5, by2 + s * 0.85)
  }
}

export function NmrZweiD({ geladen, lade, andock = null }: { geladen: Geladen; lade: (experiment?: string) => void; andock?: AndockStand | null }) {
  const p = geladen.paket
  // TopSpins 2rr, wenn da; sonst aus ser selbst verarbeitet (dann steht oben rechts, wie)
  const { sp: sp0, fehler, wie } = useMemo(() => {
    try {
      const z = p.zweiD
      if (!z) return { sp: null, fehler: '', wie: '' }
      if (z.rr) return { sp: brukerSpektrum2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.rr, p.titel), fehler: '', wie: '' }
      if (!z.ser) return { sp: null, fehler: t('Zur 2D-Messung fehlen die Rohdaten (ser).'), wie: '' }
      const s = verarbeite2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.ser, p.titel)
      const v = s.verarbeitung
      const ph = (x: [number, number]) => `${zahl(x[0], 1)}° / ${zahl(x[1], 1)}°`
      const wie =
        t('In der App aus den Rohdaten verarbeitet (TopSpin hat nicht gespeichert): {art}, {n} t1-Punkte.', { art: v.art, n: v.t1Punkte }) +
        ' ' +
        (v.art === 'QF' ? t('Betrag, ohne Phase.') : t('Phase F2 {f2} ({wie}), F1 {f1}.', { f2: ph(v.phaseF2), wie: v.f2Automatisch ? t('automatisch') : t('aus procs'), f1: ph(v.phaseF1) })) +
        ' ' +
        t('Fensterfunktion und Punktzahl aus procs und proc2s, ohne lineare Vorhersage.')
      return { sp: s as Spektrum2D, fehler: '', wie }
    } catch (x) {
      return { sp: null, fehler: t('Das 2D-Spektrum ließ sich nicht lesen: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }), wie: '' }
    }
  }, [p])
  // Phase in F2 (Wahl vom 19.11.2026): Zusatz zur gespeicherten Phase, gemischt aus Real- und Imaginärteil in F2.
  // Der Imaginärteil wird erst gerechnet, wenn man die Phase anfasst (aus den Rohdaten dauert das so lange wie das
  // Öffnen); bei TopSpins Verarbeitung ist es −2ir. Ohne beides (oder bei Betragsspektren) gibt es keine Phase.
  const [zusatz, setZusatz] = useState<[number, number]>(() => lesePhaseF2(geladen.auswertung?.daten, p.pfad, p.experiment))
  const [brauchtImag, setBrauchtImag] = useState(() => zusatz[0] !== 0 || zusatz[1] !== 0)
  const stempel = useRef<unknown>(geladen.auswertung?.stempel ?? null)
  // Betragsspektren haben keine Phase: aus den Rohdaten mit QF, von TopSpin mit PH_mod 2 (z. B. HMBC)
  const betrag = (!!wie && /QF/.test(wie)) || /##\$PH_mod=\s*2/.test(p.procs)
  const phaseGeht = !!sp0 && !betrag && !!(p.zweiD?.ser || p.zweiD?.ir)
  const imag = useMemo(() => {
    const z = p.zweiD
    if (!brauchtImag || !z || !sp0 || betrag) return null
    try {
      if (z.rr && z.ir) return Float32Array.from(brukerSpektrum2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.ir, p.titel).werte, (v) => -v)
      if (!z.rr && z.ser) return verarbeite2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.ser, p.titel, [90, 0]).werte
    } catch {
      return null
    }
    return null
  }, [brauchtImag, p, sp0, betrag])
  const sp = useMemo(() => {
    if (!sp0 || !imag || imag.length !== sp0.werte.length || (zusatz[0] === 0 && zusatz[1] === 0)) return sp0
    return mitWerten(sp0, mischePhaseF2(sp0.werte, imag, sp0.n1, sp0.n2, zusatz[0], zusatz[1]))
  }, [sp0, imag, zusatz])
  const speicherUhr = useRef<number | undefined>(undefined)
  const setzePhase = (z: [number, number]) => {
    const neu: [number, number] = [Math.round(z[0] * 10) / 10, Math.round(z[1] * 10) / 10]
    setBrauchtImag(true)
    setZusatz(neu)
    if (!geladen.ordner) return setMeldung(t('Phase F2 geändert; nicht gespeichert, weil die Messung zu keinem Eintrag gehört.'))
    window.clearTimeout(speicherUhr.current)
    speicherUhr.current = window.setTimeout(async () => {
      const daten: Auswertung2D = { version: 1, art: '2D', messung: p.pfad, experiment: p.experiment, phaseF2Zusatz: neu }
      const r = await nmr.speichern(daten, stempel.current)
      if ('fehler' in r) setMeldung(r.fehler)
      else stempel.current = r.stempel
    }, 600)
  }
  const phaseAutomatisch = () => {
    if (!sp0) return
    setBrauchtImag(true)
    // Imaginärteil sofort rechnen (der useMemo oben folgt beim nächsten Zeichnen)
    const z = p.zweiD
    let im: Float32Array | null = imag
    try {
      if (!im && z?.rr && z.ir) im = Float32Array.from(brukerSpektrum2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.ir, p.titel).werte, (v) => -v)
      if (!im && z && !z.rr && z.ser) im = verarbeite2D(p.procs, z.proc2s, p.acqus, z.acqu2s, z.ser, p.titel, [90, 0]).werte
    } catch {
      im = null
    }
    if (!im) return setMeldung(t('Für die Phase in F2 fehlt der Imaginärteil (TopSpin-Datei 2ir oder die Rohdaten ser).'))
    const a = autoPhaseF2(sp0.werte, im, sp0.n1, sp0.n2)
    setzePhase([a.d0, a.d1])
    setMeldung(t('Phase F2 automatisch: {d0}° / {d1}° zusätzlich; Absorption an den stärksten Signalen {vorher} → {nachher} (1 = rein absorptiv).', { d0: zahl(a.d0, 1), d1: zahl(a.d1, 1), vorher: zahl(a.vorher, 2), nachher: zahl(a.mass, 2) }))
  }
  useEffect(() => () => window.clearTimeout(speicherUhr.current), [])
  const [ansicht, setAnsicht] = useState<Ansicht | null>(null)
  const [basis, setBasis] = useState(0)
  const [pos, setPos] = useState(true)
  const [neg, setNeg] = useState(true)
  const [projektionen, setProjektionen] = useState(true)
  const [zeiger, setZeiger] = useState<{ p2: number; p1: number; wert: number } | null>(null)
  const [auswahl, setAuswahl] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [meldung, setMeldung] = useState('')
  const [groesse, setGroesse] = useState({ b: 900, h: 600 })
  const flaeche = useRef<HTMLCanvasElement>(null)
  const huelle = useRef<HTMLDivElement>(null)
  const zug = useRef<{ art: 'zoom' | 'schieben'; x: number; y: number; a: Ansicht } | null>(null)
  const [schiebt, setSchiebt] = useState(false)

  // neue Messung: ganze Ansicht und Höhenlinien nach dem Rauschen; eine geänderte Phase lässt beides stehen
  useEffect(() => {
    if (!sp0) return
    setAnsicht(ganz(sp0))
    setBasis(8 * sp0.rauschen)
    document.title = `${appName()} NMR · ${kurz(p.pfad)} (2D)`
  }, [sp0, p.pfad])

  useEffect(() => {
    const el = huelle.current
    if (!el) return
    const ro = new ResizeObserver(() => setGroesse({ b: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [sp !== null])

  const bild = (): Bild => ({ b: groesse.b, h: groesse.h, s: 11, projektionen })
  const ppmAus = (x: number, y: number, a: Ansicht) => {
    const r = raender(bild())
    const x0 = r.links
    const x1 = groesse.b - r.rechts
    const y0 = r.oben
    const y1 = groesse.h - r.unten
    return { p2: a.l2 - ((x - x0) / (x1 - x0)) * (a.l2 - a.r2), p1: a.o1 + ((y - y0) / (y1 - y0)) * (a.u1 - a.o1), drin: x >= x0 && x <= x1 && y >= y0 && y <= y1 }
  }

  useEffect(() => {
    const c = flaeche.current
    if (!c || !sp || !ansicht || !basis) return
    const f = window.devicePixelRatio || 1
    c.width = Math.round(groesse.b * f)
    c.height = Math.round(groesse.h * f)
    c.style.width = `${groesse.b}px`
    c.style.height = `${groesse.h}px`
    const g = c.getContext('2d')!
    g.setTransform(f, 0, 0, f, 0, 0)
    const text = zeiger ? `${zahl(zeiger.p2, 3)} / ${zahl(zeiger.p1, sp.kern1 === '1H' ? 3 : 2)}` : '' // Intensität steht unten
    zeichne2D(g, sp, ansicht, bild(), basis, pos, neg, zeiger ? { p2: zeiger.p2, p1: zeiger.p1, text } : null, auswahl)
  })

  // Mausrad: unterste Höhenlinie (hoch = mehr Linien, wie in TopSpin); nicht passiv, sonst rollt die Seite
  useEffect(() => {
    const c = flaeche.current
    if (!c) return
    const rad = (ev: WheelEvent) => {
      ev.preventDefault()
      setBasis((b) => b * (ev.deltaY < 0 ? 1 / 1.25 : 1.25))
    }
    c.addEventListener('wheel', rad, { passive: false })
    return () => c.removeEventListener('wheel', rad)
  }, [sp !== null])

  const bildPng = async (b = 2400, h = 1800): Promise<Uint8Array | null> => {
    if (!sp || !ansicht) return null
    const c = document.createElement('canvas')
    c.width = b
    c.height = h
    zeichne2D(c.getContext('2d')!, sp, ansicht, { b, h, s: 26, projektionen }, basis, pos, neg, null, null)
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  }
  const kopiereBild = async () => {
    const png = await bildPng()
    if (!png) return
    const r = await nmr.bildKopieren(png)
    setMeldung(r ? r.fehler : t('Bild in der Zwischenablage.'))
  }
  const exportiere = async () => {
    const png = await bildPng()
    if (!png) return
    const r = await nmr.speichernUnter(png, `${kurz(p.pfad)}${p.experiment ? `_${p.experiment}` : ''}.png`)
    if (r) setMeldung('fehler' in r ? r.fehler : t('Gespeichert: {pfad}', { pfad: r.pfad }))
  }
  const inEintrag = async () => {
    const png = await bildPng()
    const r = await nmr.inEintrag({ png: png ?? undefined })
    setMeldung('fehler' in r ? r.fehler : t('In den Eintrag übernommen: {was}.', { was: r.ok }))
  }

  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null
      if (t?.closest?.('select, input, textarea')) return
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'c') {
        if (window.getSelection()?.toString()) return
        ev.preventDefault()
        void kopiereBild()
      } else if (ev.ctrlKey || ev.metaKey || ev.altKey) return
      else if (ev.key.toLowerCase() === 'f' && sp) setAnsicht(ganz(sp))
      else if (ev.key === '+') setBasis((b) => b / 1.25)
      else if (ev.key === '-') setBasis((b) => b * 1.25)
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  })

  const lage = (ev: { clientX: number; clientY: number }) => {
    const r = flaeche.current?.getBoundingClientRect()
    return r ? { x: ev.clientX - r.left, y: ev.clientY - r.top } : { x: 0, y: 0 }
  }
  const runter = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ansicht || (ev.button !== 0 && ev.button !== 2)) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    const q = lage(ev)
    zug.current = { art: ev.button === 2 ? 'schieben' : 'zoom', x: q.x, y: q.y, a: ansicht }
    setSchiebt(ev.button === 2)
  }
  const bewegen = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sp || !ansicht) return
    const q = lage(ev)
    const zg = zug.current
    if (zg?.art === 'schieben') {
      const r = raender(bild())
      const dx = ((q.x - zg.x) / (groesse.b - r.links - r.rechts)) * (zg.a.l2 - zg.a.r2)
      const dy = ((q.y - zg.y) / (groesse.h - r.oben - r.unten)) * (zg.a.u1 - zg.a.o1)
      setAnsicht({ l2: zg.a.l2 + dx, r2: zg.a.r2 + dx, o1: zg.a.o1 - dy, u1: zg.a.u1 - dy })
      setZeiger(null)
      return
    }
    if (zg?.art === 'zoom') setAuswahl({ x0: zg.x, y0: zg.y, x1: q.x, y1: q.y })
    const w = ppmAus(q.x, q.y, ansicht)
    if (!w.drin) return setZeiger(null)
    const c = Math.round(((w.p2 - sp.f2.links) / (sp.f2.rechts - sp.f2.links)) * (sp.n2 - 1))
    const z = Math.round(((w.p1 - sp.f1.links) / (sp.f1.rechts - sp.f1.links)) * (sp.n1 - 1))
    const wert = c >= 0 && c < sp.n2 && z >= 0 && z < sp.n1 ? sp.werte[z * sp.n2 + c] : 0
    setZeiger({ p2: w.p2, p1: w.p1, wert })
  }
  const hoch = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const zg = zug.current
    zug.current = null
    setSchiebt(false)
    setAuswahl(null)
    if (!zg || !ansicht || zg.art !== 'zoom') return
    const q = lage(ev)
    if (Math.abs(q.x - zg.x) < 5 || Math.abs(q.y - zg.y) < 5) return
    const a = ppmAus(zg.x, zg.y, ansicht)
    const b = ppmAus(q.x, q.y, ansicht)
    setAnsicht({ l2: Math.max(a.p2, b.p2), r2: Math.min(a.p2, b.p2), o1: Math.min(a.p1, b.p1), u1: Math.max(a.p1, b.p1) })
  }

  if (fehler) return <div className="nmr-fehler">{fehler}</div>
  if (!sp) return <div className="nmr-laedt">{t('Laborbuch NMR lädt die Messung …')}</div>
  // Knöpfe wie im 1D-Fenster (Band.tsx, Umbau vom 17.11.2026)
  const knopf = (titel: string, symbol: ReactNode, tun: () => void, extra: { an?: boolean; tipp?: string } = {}) => <Knopf titel={titel} symbol={symbol} tun={tun} an={extra.an} tipp={extra.tipp} />
  return (
    <div className="nmr" onContextMenu={(ev) => ev.preventDefault()}>
      <GlobaleTipps kopfFett />
      <header className="nmr-titel">
        <span className="nmr-logo">{SYM.kolben}</span>
        <b>{appName()} NMR</b>
        {andock && <AndockReiter s={andock} />}
        <span className="nmr-datei">
          {!andock && `${kurz(p.pfad)} · `}
          {p.experiment ? `${p.experiment} · ` : ''}
          {sp.kern2}/{sp.kern1} · {sp.pulsprogramm || '2D'}
          {sp.loesungsmittel ? ` · ${sp.loesungsmittel}` : ''}
          {sp.frequenz_MHz ? ` · ${Math.round(sp.frequenz_MHz)} MHz` : ''}
          {sp.scans ? ` · ${sp.scans} Scans` : ''}
        </span>
        <span className="nmr-rechts">
          <span
            className="nmr-chip leise"
            title={[wie || t('Spektrum, wie in TopSpin verarbeitet'), zusatz[0] !== 0 || zusatz[1] !== 0 ? t('Phase F2 zusätzlich {d0}° / {d1}° (im Eintrag gespeichert).', { d0: zahl(zusatz[0], 1), d1: zahl(zusatz[1], 1) }) : ''].filter(Boolean).join('\n')}
          >
            {zusatz[0] !== 0 || zusatz[1] !== 0 ? t('2D, Phase F2 angepasst') : wie ? t('2D, in der App verarbeitet') : t('2D, nur Ansicht')}
          </span>
          {geladen.nr && (
            <span className="nmr-nr" style={geladen.farbe ? kopfStil(geladen.farbe) : undefined} title={geladen.titel ? `${t('Eintrag {nr}', { nr: geladen.nr })}\n${geladen.titel}` : t('Eintrag {nr}', { nr: geladen.nr })}>
              {NMR_SYM.buch}
              {geladen.nr}
            </span>
          )}
          {andock && <AndockKnoepfe s={andock} />}
        </span>
      </header>
      <div className="nmr-kopf">
      <div className="nmr-band zweid">
        {p.experimente.length > 1 && (
          <div className="nmr-gruppe">
            <div className="nmr-gruppe-knoepfe">
              <label className="nmr-feld">
                <span>{t('Experiment')}</span>
                <select value={p.experiment} onChange={(ev) => lade(ev.target.value)}>
                  {p.experimente.map((x) => (
                    <option key={x} value={x}>
                      {x || t('eins')}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="nmr-gruppe-titel">{t('Messung')}</div>
          </div>
        )}
        <div className="nmr-gruppe">
          <div className="nmr-gruppe-knoepfe">
            {knopf(t('Alles'), SYM.alles, () => setAnsicht(ganz(sp)), { tipp: t('Ganzes Spektrum (F, oder Doppelklick)') })}
            {knopf(t('Mehr Linien'), SYM.mehr, () => setBasis((b) => b / 1.25), { tipp: t('Unterste Höhenlinie tiefer (Rad nach oben, +)') })}
            {knopf(t('Weniger Linien'), SYM.weniger, () => setBasis((b) => b * 1.25), { tipp: t('Unterste Höhenlinie höher (Rad nach unten, −)') })}
            {knopf(t('Positiv'), SYM.positiv, () => setPos((x) => !x), { an: pos, tipp: t('Positive Signale (blau) zeigen') })}
            {knopf(t('Negativ'), SYM.negativ, () => setNeg((x) => !x), { an: neg, tipp: t('Negative Signale (rot) zeigen, z. B. CH₂ im editierten HSQC') })}
            {knopf(t('Projektion'), SYM.projektion, () => setProjektionen((x) => !x), { an: projektionen, tipp: t('Oben und links der größte Wert je Spalte und Zeile im Ausschnitt') })}
          </div>
          <div className="nmr-gruppe-titel">{t('Ansicht')}</div>
        </div>
        {phaseGeht && (
          <div className="nmr-gruppe">
            <div className="nmr-gruppe-knoepfe">
              <Knopf titel={t('Automatisch')} symbol={NMR_SYM.phaseAuto} tun={phaseAutomatisch} tipp={t('Phase in F2 so, dass die stärksten Kreuzsignale möglichst rein absorptiv sind; gerechnet wird nur F2, F1 bleibt.')} />
              <Knopf
                titel={t('Von Hand')}
                symbol={NMR_SYM.phaseHand}
                an={zusatz[0] !== 0 || zusatz[1] !== 0}
                tipp={t('Phase in F2 zusätzlich zur gespeicherten: 0. und 1. Ordnung in Grad')}
                menueBreite={260}
                menue={() => (
                  <>
                    <div className="nmr-aufklapp-titel">{t('Phase F2 zusätzlich')}</div>
                    <Zahlfeld titel={t('0. Ordnung (°)')} wert={zusatz[0]} schritt={1} stellen={1} setze={(v) => setzePhase([v, zusatz[1]])} />
                    <Zahlfeld titel={t('1. Ordnung (°)')} wert={zusatz[1]} schritt={1} stellen={1} setze={(v) => setzePhase([zusatz[0], v])} />
                    <label className="nmr-zeile nmr-regler">
                      <span>{t('0. Ordnung')}</span>
                      <input type="range" min={-180} max={180} step={0.5} value={zusatz[0]} onChange={(ev) => setzePhase([Number(ev.target.value), zusatz[1]])} />
                    </label>
                    <label className="nmr-zeile nmr-regler">
                      <span>{t('1. Ordnung')}</span>
                      <input type="range" min={-180} max={180} step={0.5} value={zusatz[1]} onChange={(ev) => setzePhase([zusatz[0], Number(ev.target.value)])} />
                    </label>
                    <p className="nmr-aufklapp-hinweis">{t('Pfeiltasten im Feld: 1° je Druck. Gespeichert im Eintrag; die Rohdaten bleiben unverändert.')}</p>
                    <div className="nmr-knoepfe">
                      <button type="button" onClick={() => setzePhase([0, 0])} disabled={zusatz[0] === 0 && zusatz[1] === 0}>
                        {t('Wie gespeichert')}
                      </button>
                    </div>
                  </>
                )}
              />
            </div>
            <div className="nmr-gruppe-titel">{t('Phase F2')}</div>
          </div>
        )}
        <div className="nmr-gruppe">
          <div className="nmr-gruppe-knoepfe">
            {knopf(t('Bild kopieren'), SYM.kopieren, () => void kopiereBild(), { tipp: t('Strg+C') })}
            {knopf(t('Als PNG'), SYM.bild, () => void exportiere())}
            {geladen.ordner && knopf(t('In den Eintrag'), SYM.eintrag, () => void inEintrag(), { tipp: t('Bild in den Kasten Bilder des Eintrags') })}
          </div>
          <div className="nmr-gruppe-titel">{t('Export')}</div>
        </div>
      </div>
      </div>
      <main className="nmr-mitte zweid">
        <section className="nmr-flaeche">
          <div className="nmr-huelle" ref={huelle}>
            <canvas
              ref={flaeche}
              className={schiebt ? 'schiebt' : ''}
              onPointerDown={runter}
              onPointerMove={bewegen}
              onPointerUp={hoch}
              onPointerLeave={() => setZeiger(null)}
              onDoubleClick={() => setAnsicht(ganz(sp))}
            />
          </div>
        </section>
      </main>
      <footer className="nmr-status">
        {zeiger ? (
          <>
            <span>
              δ {sp.kern2} {zahl(zeiger.p2, 3)} ppm
            </span>
            <span>
              δ {sp.kern1} {zahl(zeiger.p1, sp.kern1 === '1H' ? 3 : 2)} ppm
            </span>
            <span>{t('Intensität')} {zeiger.wert.toExponential(2)}</span>
          </>
        ) : (
          <span>
            {t('{n2} × {n1} Punkte · unterste Linie {x} × Rauschen (geschätzt)', { n2: sp.n2, n1: sp.n1, x: zahl(basis / sp.rauschen, 1) })}
          </span>
        )}
        <span className="nmr-meldung" title={t(HILFE)}>
          {meldung || t(HILFE)}
        </span>
      </footer>
    </div>
  )
}

const s = (d: ReactNode) => (
  <svg className="nmr-sym" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
const SYM = {
  kolben: s(
    <>
      <path d="M9 3h6" />
      <path d="M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.5V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  alles: s(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />),
  mehr: s(<path d="M12 4c4 0 8 3 8 8s-4 8-8 8-8-3-8-8 4-8 8-8zM12 8c2 0 4 2 4 4s-2 4-4 4-4-2-4-4 2-4 4-4zM12 11v2M11 12h2" />),
  weniger: s(<path d="M12 4c4 0 8 3 8 8s-4 8-8 8-8-3-8-8 4-8 8-8zM9 12h6" />),
  positiv: s(<path d="M12 5v14M5 12h14" />),
  negativ: s(<path d="M5 12h14" />),
  projektion: s(<path d="M4 20h16M4 20V4M7 17c2 0 2-8 4-8s2 8 4 8 2-4 3-4" />),
  kopieren: s(<path d="M8 8h12v12H8zM16 8V4H4v12h4" />),
  bild: s(<path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 9h.01" />),
  eintrag: s(<path d="M5 4h14v16H5zM9 12l2 2 4-4" />)
}
