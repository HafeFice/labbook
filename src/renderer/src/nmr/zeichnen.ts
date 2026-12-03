// Laborbuch NMR: Spektrum auf die Zeichenfläche, angelehnt an MestReNova (Video vom 26.10.2026). Die Linie
// geht durch die Punkte in ihrer Reihenfolge; liegen viele auf einer Bildschirmspalte, nur der erste, der kleinste,
// der größte und der letzte (sieht aus wie die volle Linie, bleibt aber auch bei 256k Punkten flüssig; vorher je
// Spalte ein senkrechter Strich, das wirkte stufig). Achse unten in ppm (links hoch) mit Zwischenstrichen, Peak-
// Beschriftungen oben in einer Reihe ohne Linien bis zum Peak, über jedem gesetzten Peak ein kurzer Strich (Wunsch vom
// 17.11.2026, wie in MestReNova), Integralkurven hoch über den Peaks (Höhe einstellbar), Integralwerte mit Klammer
// unter der Achse, Multiplett-Schilder, Auswahl, Fadenkreuz mit Ablesung. Was unter dem Zeiger liegt
// (Peak-Beschriftung, Integral), wird hervorgehoben; zeichne meldet dafür zurück, wo es was gezeichnet hat.
// Rückmeldung vom 17.11.2026: Zahlen größer (Grundgröße 13 statt 11) und Peak-Zahlen schwarz statt grau; Integralbereiche
// in hellem, klarem Blau ohne Ränder (auch das gewählte); Raster senkrecht, waagrecht oder beides.
import { verteile } from '../../../shared/nmrBeschriftung'
import { t } from '../../../shared/sprache'
import { dezimal } from '../format'

// griff: überlagertes Spektrum Nummer griff bekommt links einen Griff zum senkrechten Verschieben
export type Kurve = { y: ArrayLike<number>; ppmLinks: number; ppmRechts: number; farbe: string; versatz?: number; faktor?: number; griff?: number }
export type Ansicht = { links: number; rechts: number; yMin: number; yMax: number }
export type IntegralBild = { von: number; bis: number; text: string; gewaehlt?: boolean; bezug?: boolean; hervor?: boolean }
export type Schild = { ppm: number; text: string }
// art schwelle: Peaks im Bereich ab der Höhe min (untere Kante des Rahmens); abstand: Messlinie zwischen zwei Stellen
export type Auswahl = { von: number; bis: number; art: 'zoom' | 'integral' | 'loeschen' | 'schwelle'; min?: number; max?: number; text?: string }
export type Raster = 'aus' | 'senkrecht' | 'waagrecht' | 'beide'
export const RASTER_FOLGE: Raster[] = ['aus', 'senkrecht', 'waagrecht', 'beide']
// Messlinie für Abstände (Kopplungskonstante): zwei Stellen mit ihrer Höhe im Spektrum, dazu der Text („7,2 Hz“)
export type Abstand = { von: number; bis: number; hVon: number; hBis: number; text: string }
export type Zeichnung = {
  breite: number
  hoehe: number
  kurven: Kurve[]
  ansicht: Ansicht
  peaks?: { ppm: number; hoehe: number; hand?: boolean }[] // hand: von Hand gesetzt (bei Platzmangel zuerst beschriftet)
  peakVorschau?: { ppm: number; hoehe: number }[] // was der Rahmen der Schwelle gerade setzen würde (rote Striche)
  peakHervor?: number | null // ppm des Peaks, dessen Beschriftung unter dem Zeiger liegt oder der in der Peakliste gewählt ist
  drehpunkt?: number | null // ppm des Drehpunkts der Phase 1. Ordnung (Phase von Hand)
  integrale?: IntegralBild[]
  integralKurven?: { von: number; bis: number; werte: number[] }[] // je Integral die aufsummierte Kurve (0 bis 1)
  integralHoehe?: number // Lage der Integralkurven: 0 unten, 1 oben
  streifen?: number // gestapelt: so viele Streifen übereinander; die Integralkurven bleiben im untersten (Hauptspektrum)
  integralGroesse?: number // Größe der Integralkurven, 1 = Vorgabe (die größte Kurve nimmt 22 % der Höhe ein)
  integralFarbe?: string // Farbe der Integralkurven (hebt sich von der Linienfarbe ab)
  schilder?: Schild[]
  lmMarken?: { ppm: number; hoehe: number; text: string }[] // Lösungsmittel, auf das geeicht wurde: kleiner grauer Name über der Spitze
  auswahl?: Auswahl | null
  ameisen?: number // Versatz der gestrichelten Linie der Auswahl (läuft beim Ziehen um)
  abstand?: Abstand | null
  zeiger?: { ppm: number; y: number; text: string; fang?: boolean } | null // Fadenkreuz: ppm, Höhe in px, Ablesung; fang: Punkt auf der Peakspitze
  raster?: Raster
  rasterDichte?: 1 | 2 | 3 // grob (nur an den Zahlen der Achse), mittel (auch an den Zwischenstrichen), fein
  dunkel?: boolean
  schrift?: number // Grundgröße in Pixeln (für den Export größer)
}

// Wo was gezeichnet ist, damit Zeiger und Klicks es finden: Peak-Beschriftungen, Integrale (Klammer mit Wert, Kurve),
// Griffe der überlagerten Spektren
export type Rechteck = { x0: number; y0: number; x1: number; y1: number }
export type Treffer = { peaks: { ppm: number; r: Rechteck }[]; integrale: { nr: number; r: Rechteck; kurve?: boolean }[]; griffe: { nr: number; r: Rechteck }[] }
export const trifft = (r: Rechteck, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1

export const RAND = { links: 18, rechts: 16, oben: 0, unten: 34 }
export const SCHRIFT = 13

export function xVon(z: Pick<Zeichnung, 'breite' | 'ansicht'>, ppm: number): number {
  const b = z.breite - RAND.links - RAND.rechts
  return RAND.links + ((z.ansicht.links - ppm) / (z.ansicht.links - z.ansicht.rechts)) * b
}
export function ppmVonX(z: Pick<Zeichnung, 'breite' | 'ansicht'>, x: number): number {
  const b = z.breite - RAND.links - RAND.rechts
  return z.ansicht.links - ((x - RAND.links) / b) * (z.ansicht.links - z.ansicht.rechts)
}

type Hoehen = Pick<Zeichnung, 'hoehe' | 'peaks' | 'schilder' | 'integrale' | 'schrift'>
// senkrechte Aufteilung: Platz oben für Beschriftungen, unten für Achse und Integralwerte (Klammern mit Abstand unter
// den Achsenzahlen, Wunsch vom 26.10.2026)
export function geometrie(z: Hoehen) {
  const s = z.schrift ?? SCHRIFT
  const f = Math.max(1, s / SCHRIFT)
  const oben = (z.peaks?.length ? s * 4.2 : 0) + (z.schilder?.length ? s * 2.4 : 0) + 8
  const achse = z.hoehe - (z.integrale?.length ? s * 2.5 + 20 * f : Math.max(RAND.unten, s * 2.2 + 8 * f))
  const unten = achse - (z.integrale?.length ? s * 1.6 : 0)
  const klammer = achse + 14 * f + s * 1.2 // Linie der Integralklammern
  return { s, f, oben, achse, unten, klammer }
}
export function yAusWert(z: Hoehen & Pick<Zeichnung, 'ansicht'>, v: number): number {
  const { oben, unten } = geometrie(z)
  return unten - ((v - z.ansicht.yMin) / (z.ansicht.yMax - z.ansicht.yMin || 1)) * (unten - oben)
}
export function wertAusY(z: Hoehen & Pick<Zeichnung, 'ansicht'>, y: number): number {
  const { oben, unten } = geometrie(z)
  return z.ansicht.yMin + ((unten - y) / (unten - oben || 1)) * (z.ansicht.yMax - z.ansicht.yMin)
}
// Band der Integralkurven: Höhe des Bands und Lage der gemeinsamen Grundlinie (für das Ziehen der Kurven mit der Maus)
export function integralBand(z: Hoehen & Pick<Zeichnung, 'integralHoehe' | 'streifen' | 'integralGroesse'>) {
  const { oben, unten } = geometrie(z)
  const hoch = (unten - oben) / Math.max(1, z.streifen ?? 1)
  const band = hoch * Math.min(0.95, 0.22 * Math.max(0.1, z.integralGroesse ?? 1))
  const lage = Math.min(1, Math.max(0, z.integralHoehe ?? 0.8))
  return { band, weg: hoch - band, basis: unten - (hoch - band) * lage }
}

// schöne Teilung der Achse: 1, 2 oder 5 · 10^k
function teilung(spanne: number, ziel: number): number {
  const roh = spanne / ziel
  const p = 10 ** Math.floor(Math.log10(roh))
  for (const f of [1, 2, 5, 10]) if (f * p >= roh) return f * p
  return 10 * p
}

const zahl = (v: number, stellen: number) => dezimal(v.toFixed(stellen))

export function zeichne(g: CanvasRenderingContext2D, z: Zeichnung): Treffer {
  const { s, f, oben, achse, unten, klammer } = geometrie(z)
  const farbeText = z.dunkel ? '#e6e9ee' : '#16202c' // Zahlen an Achse und Peaks: schwarz (Rückmeldung vom 17.11.2026)
  const farbeStrich = z.dunkel ? '#6b7584' : '#7d8794'
  const { breite, hoehe, ansicht } = z
  const yW = (v: number) => yAusWert(z, v)
  const treffer: Treffer = { peaks: [], integrale: [], griffe: [] }
  const raster = z.raster ?? 'aus'
  g.clearRect(0, 0, breite, hoehe)
  g.fillStyle = z.dunkel ? '#151a21' : '#ffffff'
  g.fillRect(0, 0, breite, hoehe)
  g.lineJoin = 'round'
  g.lineCap = 'round'

  // Integralbereiche hinterlegt, in hellem, klarem Blau (Rückmeldung vom 17.11.2026: „ein helleres, nicht so graues
  // Blau“, am Abend: „immer noch etwas zu dominant … schön dezent“; seitdem nur noch ein Hauch); das gewählte und das
  // unter dem Zeiger kräftiger, ohne Ränder links und rechts („andersfarbiger Hintergrund = ja, Berandungen = nein“).
  // Zuerst, damit Raster und Linie darüber liegen.
  for (const i of z.integrale ?? []) {
    const x0 = xVon(z, i.von)
    const x1 = xVon(z, i.bis)
    g.fillStyle = z.dunkel ? (i.gewaehlt ? 'rgba(80, 150, 255, 0.30)' : i.hervor ? 'rgba(80, 150, 255, 0.22)' : 'rgba(80, 150, 255, 0.12)') : i.gewaehlt ? '#dbe9fc' : i.hervor ? '#e9f1fd' : '#f5f9fe'
    g.fillRect(Math.min(x0, x1), oben, Math.abs(x1 - x0), unten - oben)
  }

  // Achse mit Zahlen etwa alle 45 bis 110 px und Zwischenstrichen (Wunsch: etwas detaillierter); Zahlen, die in
  // "δ (ppm)" hineinragen, fallen weg
  const spanne = ansicht.links - ansicht.rechts
  const schritt = teilung(spanne, Math.max(5, Math.floor(breite / (s * 4.2))))
  const stellen = Math.max(0, -Math.floor(Math.log10(schritt) + 1e-9))
  const mantisse = Math.round(schritt / 10 ** Math.floor(Math.log10(schritt) + 1e-9))
  const fein = schritt / (mantisse === 2 ? 4 : 5)
  // Raster (Rückmeldung vom 17.11.2026 abends: „etwas zu großspurig“): Hauptlinien an den Zahlen der Achse, ab der
  // mittleren Dichte dazu hellere Linien an den Zwischenstrichen, bei „fein“ noch einmal dazwischen. Waagrecht in
  // gleichen, glatten Abständen der Intensität (eine Linie auf der Grundlinie), ebenso gestuft.
  const dichte = z.rasterDichte ?? 2
  const farbeRaster = z.dunkel ? '#2a323e' : '#e2e7ed'
  const farbeRasterFein = z.dunkel ? '#1f2630' : '#eef1f5'
  const feinTeiler = dichte === 3 ? 2 : 1 // „fein“ halbiert die Zwischenstriche noch einmal
  if (raster === 'waagrecht' || raster === 'beide') {
    const grob = teilung(ansicht.yMax - ansicht.yMin, 7)
    const zwischen = dichte === 1 ? 1 : dichte === 2 ? 2 : 5
    const stufe = grob / zwischen
    g.lineWidth = f
    for (const haupt of [false, true]) {
      g.strokeStyle = haupt ? farbeRaster : farbeRasterFein
      g.beginPath()
      for (let k = Math.ceil(ansicht.yMin / stufe); k * stufe <= ansicht.yMax; k++) {
        if ((k % zwischen === 0) !== haupt) continue
        const y = Math.round(yW(k * stufe)) + 0.5
        if (y < oben || y > unten) continue
        g.moveTo(RAND.links, y)
        g.lineTo(breite - RAND.rechts, y)
      }
      g.stroke()
    }
  }
  if ((raster === 'senkrecht' || raster === 'beide') && dichte > 1) {
    // helle Linien an den Zwischenstrichen (die an den Zahlen der Achse kommen unten mit den Zahlen)
    const weite = fein / feinTeiler
    g.strokeStyle = farbeRasterFein
    g.lineWidth = f
    g.beginPath()
    for (let k = Math.ceil(ansicht.rechts / weite - 1e-9); k * weite <= ansicht.links + 1e-9; k++) {
      const x = Math.round(xVon(z, k * weite)) + 0.5
      g.moveTo(x, oben)
      g.lineTo(x, achse)
    }
    g.stroke()
  }
  g.font = `${s}px "Segoe UI", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.strokeStyle = farbeStrich
  g.fillStyle = farbeText
  g.lineWidth = f
  const einheitBreite = g.measureText('δ (ppm)').width + 6 * f
  g.beginPath()
  g.moveTo(RAND.links, achse + 0.5)
  g.lineTo(breite - RAND.rechts, achse + 0.5)
  g.stroke()
  g.beginPath()
  for (let k = Math.ceil(ansicht.rechts / fein - 1e-9); k * fein <= ansicht.links + 1e-9; k++) {
    const x = Math.round(xVon(z, k * fein)) + 0.5
    g.moveTo(x, achse)
    g.lineTo(x, achse + 3 * f)
  }
  g.stroke()
  for (let k = Math.ceil(ansicht.rechts / schritt - 1e-9); k * schritt <= ansicht.links + 1e-9; k++) {
    const p = k * schritt
    const x = Math.round(xVon(z, p)) + 0.5
    if (raster === 'senkrecht' || raster === 'beide') {
      g.strokeStyle = farbeRaster
      g.beginPath()
      g.moveTo(x, oben)
      g.lineTo(x, achse)
      g.stroke()
    }
    g.strokeStyle = farbeStrich
    g.beginPath()
    g.moveTo(x, achse)
    g.lineTo(x, achse + 6 * f)
    g.stroke()
    const text = zahl(p, stellen)
    if (x + g.measureText(text).width / 2 < breite - RAND.rechts - einheitBreite) g.fillText(text, x, achse + 7 * f)
  }
  g.textAlign = 'right'
  g.fillText('δ (ppm)', breite - RAND.rechts, achse + 7 * f)

  // Auswahl beim Ziehen: Zoomen (grau), Integrieren (blau), Entfernen (rot), Schwelle (rot: Bereich, unten die Linie
  // der Schwelle). Die gestrichelte Linie läuft um (ameisen), darüber steht, was aufgezogen ist.
  if (z.auswahl) {
    const x0 = xVon(z, z.auswahl.von)
    const x1 = xVon(z, z.auswahl.bis)
    const art = z.auswahl.art
    const rot = art === 'loeschen' || art === 'schwelle'
    const yBis = art === 'schwelle' && z.auswahl.min !== undefined ? Math.max(oben, Math.min(unten, yW(z.auswahl.min))) : unten
    const yVon = oben
    const links = Math.min(x0, x1)
    const b = Math.abs(x1 - x0)
    g.fillStyle = rot ? 'rgba(198, 40, 40, 0.09)' : art === 'integral' ? 'rgba(31, 95, 191, 0.14)' : 'rgba(30, 35, 45, 0.08)'
    g.fillRect(links, yVon, b, yBis - yVon)
    const farbe = rot ? '#c62828' : art === 'integral' ? '#1f5fbf' : '#4b5664'
    g.strokeStyle = farbe
    g.lineWidth = 1.2 * f
    g.setLineDash([5 * f, 4 * f])
    g.lineDashOffset = -(z.ameisen ?? 0)
    g.strokeRect(links + 0.5, yVon + 0.5, b, yBis - yVon)
    g.setLineDash([])
    g.lineDashOffset = 0
    if (art === 'schwelle') {
      // die Schwelle selbst: durchgezogene Linie über die ganze Breite des Bereichs
      g.lineWidth = 1.6 * f
      g.beginPath()
      g.moveTo(links, Math.round(yBis) + 0.5)
      g.lineTo(links + b, Math.round(yBis) + 0.5)
      g.stroke()
    }
    // kleine Pfeile an beiden Rändern zeigen die Richtung des Ziehens
    if (b > 26 * f && art !== 'schwelle') {
      const ym = (yVon + yBis) / 2
      g.lineWidth = 1.4 * f
      g.beginPath()
      for (const [x, r] of [[links, 1], [links + b, -1]] as const) {
        g.moveTo(x + r * 9 * f, ym - 4 * f)
        g.lineTo(x + r * 4 * f, ym)
        g.lineTo(x + r * 9 * f, ym + 4 * f)
      }
      g.stroke()
    }
    if (z.auswahl.text) {
      g.font = `600 ${s * 0.92}px "Segoe UI", sans-serif`
      const w = g.measureText(z.auswahl.text).width + s
      const mx = Math.max(RAND.links + w / 2, Math.min(breite - RAND.rechts - w / 2, links + b / 2))
      const my = yVon + 6 * f
      g.fillStyle = farbe
      g.beginPath()
      g.roundRect(mx - w / 2, my, w, s * 1.6, s * 0.8)
      g.fill()
      g.fillStyle = '#ffffff'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(z.auswahl.text, mx, my + s * 0.82)
    }
  }

  // Kurven
  g.save()
  g.beginPath()
  g.rect(RAND.links, 0, breite - RAND.links - RAND.rechts, unten + 1)
  g.clip()
  for (const k of z.kurven) {
    const n = k.y.length
    const schrittK = (k.ppmLinks - k.ppmRechts) / (n - 1)
    const index = (ppm: number) => (k.ppmLinks - ppm) / schrittK
    const i0 = Math.max(0, Math.floor(index(ansicht.links)))
    const i1 = Math.min(n - 1, Math.ceil(index(ansicht.rechts)))
    if (i1 <= i0) continue
    const versatz = k.versatz ?? 0
    const faktor = k.faktor ?? 1
    const xI = (i: number) => xVon(z, k.ppmLinks - i * schrittK)
    const yI = (i: number) => yW(k.y[i] * faktor + versatz)
    g.strokeStyle = k.farbe
    g.lineWidth = 1.15 * f
    g.beginPath()
    g.moveTo(xI(i0), yI(i0))
    const spalten = breite - RAND.links - RAND.rechts
    const proSpalte = (i1 - i0) / spalten
    if (proSpalte <= 4) {
      for (let i = i0 + 1; i <= i1; i++) g.lineTo(xI(i), yI(i))
    } else {
      // je Spalte erster, kleinster, größter, letzter Punkt in ihrer Reihenfolge
      for (let c = 0; c < spalten; c++) {
        const a = i0 + Math.floor(c * proSpalte)
        const b = Math.min(i1, i0 + Math.floor((c + 1) * proSpalte))
        if (b < a) continue
        let iMin = a
        let iMax = a
        for (let i = a; i <= b; i++) {
          if (k.y[i] < k.y[iMin]) iMin = i
          if (k.y[i] > k.y[iMax]) iMax = i
        }
        for (const i of [a, Math.min(iMin, iMax), Math.max(iMin, iMax), b]) g.lineTo(xI(i), yI(i))
      }
    }
    g.stroke()
  }
  g.restore()

  // Griffe der überlagerten Spektren am linken Rand, auf Höhe ihrer Grundlinie: ziehen verschiebt das Spektrum senkrecht
  for (const k of z.kurven) {
    if (k.griff === undefined) continue
    const y = Math.max(oben + 6 * f, Math.min(unten - 2 * f, yW(k.versatz ?? 0)))
    g.fillStyle = k.farbe
    g.beginPath()
    g.moveTo(2 * f, y - 6 * f)
    g.lineTo(RAND.links - 3 * f, y)
    g.lineTo(2 * f, y + 6 * f)
    g.closePath()
    g.fill()
    treffer.griffe.push({ nr: k.griff, r: { x0: 0, y0: y - 9 * f, x1: RAND.links + 2 * f, y1: y + 9 * f } })
  }

  // Drehpunkt der Phase 1. Ordnung (Phase von Hand): rote Linie mit Beschriftung
  if (z.drehpunkt !== null && z.drehpunkt !== undefined && z.drehpunkt <= ansicht.links && z.drehpunkt >= ansicht.rechts) {
    const x = Math.round(xVon(z, z.drehpunkt)) + 0.5
    g.strokeStyle = '#c62828'
    g.lineWidth = f
    g.setLineDash([6, 4])
    g.beginPath()
    g.moveTo(x, oben)
    g.lineTo(x, achse)
    g.stroke()
    g.setLineDash([])
    g.font = `600 ${s}px "Segoe UI", sans-serif`
    g.fillStyle = '#c62828'
    g.textBaseline = 'top'
    const text = t('Drehpunkt {ppm}', { ppm: zahl(z.drehpunkt, 2) })
    const rechtsDavon = x + 6 + g.measureText(text).width < breite - RAND.rechts
    g.textAlign = rechtsDavon ? 'left' : 'right'
    g.fillText(text, rechtsDavon ? x + 6 : x - 6, oben + 2)
  }

  // Integralkurven hoch über den Peaks: gemeinsame Grundlinie bei integralHoehe, Höhe nach der Fläche
  if (z.integralKurven?.length) {
    const { band, basis } = integralBand(z)
    g.strokeStyle = z.integralFarbe ?? '#1f5fbf'
    z.integralKurven.forEach((ik, nr) => {
      const x0 = xVon(z, ik.von)
      const x1 = xVon(z, ik.bis)
      if (Math.max(x0, x1) < RAND.links || Math.min(x0, x1) > breite - RAND.rechts) return
      g.lineWidth = (z.integrale?.[nr]?.hervor || z.integrale?.[nr]?.gewaehlt ? 1.9 : 1.3) * f
      g.beginPath()
      let yMin = basis
      ik.werte.forEach((w, j) => {
        const x = x0 + ((x1 - x0) * j) / Math.max(1, ik.werte.length - 1)
        const y = basis - w * band
        yMin = Math.min(yMin, y)
        if (j === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      })
      g.stroke()
      treffer.integrale.push({ nr, kurve: true, r: { x0: Math.min(x0, x1), y0: yMin - 5 * f, x1: Math.max(x0, x1), y1: basis + 5 * f } })
    })
  }

  // Integralwerte unter der Achse, blau, mit Klammer; Zahlen rücken auseinander, wenn nötig.
  // Unter dem Zeiger: Klammer dicker und hinterlegt
  g.font = `600 ${s}px "Segoe UI", sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'top'
  const integraleSicht = (z.integrale ?? [])
    .map((i, nr) => ({ ...i, nr }))
    .filter((i) => Math.min(i.von, i.bis) <= ansicht.links && Math.max(i.von, i.bis) >= ansicht.rechts)
    .sort((a, b) => b.von - a.von)
  const mitten = integraleSicht.map((i) => (xVon(z, i.von) + xVon(z, i.bis)) / 2)
  const breiteText = Math.max(0, ...integraleSicht.map((i) => g.measureText(i.text).width)) + s * 0.5
  const lageI = verteile(mitten, breiteText, RAND.links + breiteText / 2, breite - RAND.rechts - breiteText / 2)
  integraleSicht.forEach((i, k) => {
    const x0 = xVon(z, i.von)
    const x1 = xVon(z, i.bis)
    const farbe = i.gewaehlt || i.hervor ? '#123f86' : '#1f5fbf' // auch Bezug und gewähltes blau (Wunsch)
    const textBreite = g.measureText(i.text).width
    const r = { x0: Math.min(x0, x1, lageI[k] - textBreite / 2) - 3 * f, y0: klammer - 6 * f, x1: Math.max(x0, x1, lageI[k] + textBreite / 2) + 3 * f, y1: klammer + 3 * f + s * 1.3 }
    if (i.hervor || i.gewaehlt) {
      g.fillStyle = z.dunkel ? 'rgba(80, 130, 220, 0.18)' : i.gewaehlt ? '#dbe9fc' : '#e9f1fd'
      g.beginPath()
      g.roundRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 4 * f)
      g.fill()
    }
    g.strokeStyle = farbe
    g.lineWidth = (i.hervor || i.gewaehlt ? 1.7 : 1.1) * f
    g.beginPath()
    g.moveTo(x0, klammer - 4 * f)
    g.lineTo(x0, klammer)
    g.lineTo(x1, klammer)
    g.lineTo(x1, klammer - 4 * f)
    g.stroke()
    g.fillStyle = farbe
    g.fillText(i.text, lageI[k], klammer + 3 * f)
    treffer.integrale.push({ nr: i.nr, r })
  })

  // Peaks: über jedem gesetzten Peak ein kurzer Strich, oben in einer Reihe seine Zahl, senkrecht, darunter ein kurzer
  // Strich zur Lage (keine Linie bis zum Peak, Wunsch). Jeder gesetzte Peak bekommt eine Zahl (Rückmeldung vom
  // 17.11.2026 abends: „Nicht alle gepickten Peaks werden immer auch beschriftet angezeigt (bug?)“; bis dahin nur die
  // ab 4 % des höchsten im Ausschnitt, kleinere hatten einen Strich, aber keine Zahl). Welche Peaks „automatisch“ gesetzt
  // werden, entscheidet seitdem die Auswertung (NmrApp.tsx, Mindesthöhe), nicht mehr das Zeichnen. Nur wenn mehr Peaks
  // im Ausschnitt liegen, als Zahlen nebeneinander passen, fallen Zahlen weg: die von Hand gesetzten bleiben, dann
  // die höchsten. Unter dem Zeiger: rot hinterlegt, dazu ein Kreis auf der Spitze des Peaks
  const imBild = (z.peaks ?? []).filter((p) => p.ppm <= ansicht.links && p.ppm >= ansicht.rechts)
  const strichVon = (p: { ppm: number; hoehe: number }) => {
    const x = Math.round(xVon(z, p.ppm)) + 0.5
    const y = Math.max(oben + 9 * f, Math.min(unten, yW(p.hoehe)) - 4 * f)
    g.moveTo(x, y)
    g.lineTo(x, y - 7 * f)
  }
  if (imBild.length) {
    g.strokeStyle = farbeText
    g.lineWidth = 1.2 * f
    g.beginPath()
    imBild.forEach(strichVon)
    g.stroke()
  }
  if (z.peakVorschau?.length) {
    g.strokeStyle = '#c62828'
    g.lineWidth = 1.8 * f
    g.beginPath()
    z.peakVorschau.filter((p) => p.ppm <= ansicht.links && p.ppm >= ansicht.rechts).forEach(strichVon)
    g.stroke()
  }
  let sichtbarePeaks = imBild
  const platz = Math.max(1, Math.floor((breite - RAND.links - RAND.rechts) / (s * 1.25)))
  if (sichtbarePeaks.length > platz) sichtbarePeaks = [...sichtbarePeaks].sort((a, b) => Number(!!b.hand) - Number(!!a.hand) || b.hoehe - a.hoehe).slice(0, platz)
  // der hervorgehobene Peak (z. B. in der Peakliste gewählt) ist immer beschriftet, auch wenn er klein ist
  const gesucht = z.peakHervor ?? null
  const extra = gesucht === null || sichtbarePeaks.some((p) => Math.abs(p.ppm - gesucht) < 1e-9) ? undefined : imBild.find((p) => Math.abs(p.ppm - gesucht) < 1e-9)
  if (extra) sichtbarePeaks = [...sichtbarePeaks, extra]
  sichtbarePeaks.sort((a, b) => b.ppm - a.ppm)
  if (sichtbarePeaks.length) {
    const xs = sichtbarePeaks.map((p) => xVon(z, p.ppm))
    const lage = verteile(xs, s * 1.25, RAND.links + s, breite - RAND.rechts - s)
    const textUnten = (z.schilder?.length ? s * 2.4 : 0) + s * 3.2
    g.lineWidth = f
    g.font = `${s * 0.95}px "Segoe UI", sans-serif`
    sichtbarePeaks.forEach((p, i) => {
      const text = zahl(p.ppm, 2)
      const w = g.measureText(text).width
      const r = { x0: lage[i] - s * 0.6, y0: textUnten - w - 3 * f, x1: lage[i] + s * 0.6, y1: textUnten + 11 * f }
      const hervor = z.peakHervor !== null && z.peakHervor !== undefined && Math.abs(z.peakHervor - p.ppm) < 1e-9
      if (hervor) {
        g.fillStyle = z.dunkel ? 'rgba(220, 80, 80, 0.25)' : '#fdecec'
        g.beginPath()
        g.roundRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 3 * f)
        g.fill()
        g.strokeStyle = '#c62828'
        g.beginPath()
        g.arc(xs[i], yW(p.hoehe), 4 * f, 0, 2 * Math.PI)
        g.stroke()
      }
      g.strokeStyle = hervor ? '#c62828' : farbeStrich
      g.beginPath()
      g.moveTo(lage[i], textUnten + 3 * f)
      g.lineTo(lage[i], textUnten + 6 * f)
      g.lineTo(xs[i], textUnten + 11 * f)
      g.stroke()
      g.fillStyle = hervor ? '#c62828' : farbeText
      g.save()
      g.translate(lage[i], textUnten)
      g.rotate(-Math.PI / 2)
      g.textAlign = 'left'
      g.textBaseline = 'middle'
      g.fillText(text, 0, 0)
      g.restore()
      treffer.peaks.push({ ppm: p.ppm, r })
    })
  }

  // Multiplett-Schilder ganz oben ("7,78 d"); passen sie nicht nebeneinander (viele Multipletts, im Export mit größerer
  // Schrift), wird ihre Schrift kleiner, höchstens auf 60 %, und keins ragt über den Rand (vorher abgeschnitten)
  if (z.schilder?.length) {
    const sicht = z.schilder.filter((x) => x.ppm <= ansicht.links && x.ppm >= ansicht.rechts).sort((a, b) => b.ppm - a.ppm)
    const breitenBei = (gs: number) => {
      g.font = `600 ${gs}px "Segoe UI", sans-serif`
      return sicht.map((x) => g.measureText(x.text).width + gs)
    }
    let gs = s * 0.92
    let breiten = breitenBei(gs)
    const noetig = sicht.length * (Math.max(...breiten, 0) + 4)
    const platzS = breite - RAND.links - RAND.rechts
    if (noetig > platzS) {
      // die 4 px Abstand je Schild schrumpfen nicht mit: nur der Rest wird verkleinert (sonst ragte das letzte Schild
      // knapp über den Rand, gesehen am 17.11.2026 mit 17 Multipletts)
      const fest = sicht.length * 4
      gs = Math.max(0.6 * s, (gs * 0.99 * Math.max(1, platzS - fest)) / Math.max(1, noetig - fest))
      breiten = breitenBei(gs)
    }
    const wMax = Math.max(...breiten, 0)
    const xs = sicht.map((x) => xVon(z, x.ppm))
    const lage = verteile(xs, wMax + 4, RAND.links + wMax / 2, breite - RAND.rechts - wMax / 2)
    // ohne Kasten, in dem Blau der Integralwerte unter der Achse (Rückmeldung vom 17.11.2026 abends: die grauen Kästen
    // „passen irgendwie nicht so richtig zum Rest“): oben steht, was das Signal ist, unten, wie viele H es hat
    g.font = `600 ${gs}px "Segoe UI", sans-serif`
    g.fillStyle = z.dunkel ? '#8fb8ff' : '#1f5fbf'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    sicht.forEach((x, i) => g.fillText(x.text, lage[i], 4 + gs * 0.85))
  }

  // Lösungsmittel, auf das geeicht wurde: Name klein und grau über der Spitze (Wunsch vom 19.11.2026; ragt der Peak oben
  // hinaus, rechts daneben unter den Beschriftungen), mit hellem Rand, damit er auf der Linie lesbar bleibt
  if (z.lmMarken?.length) {
    g.font = `italic ${Math.round(s * 0.92)}px "Segoe UI", sans-serif`
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.lineWidth = 3
    g.strokeStyle = z.dunkel ? '#151a21' : '#ffffff'
    g.fillStyle = z.dunkel ? '#9aa4b2' : '#6a7480'
    for (const x of z.lmMarken) {
      if (x.ppm > ansicht.links || x.ppm < ansicht.rechts) continue
      const px = xVon(z, x.ppm)
      const spitzeY = yW(x.hoehe) - s * 0.8
      const w = g.measureText(x.text).width
      if (spitzeY >= oben + s * 1.2) {
        // über der Spitze, mittig; am Rand ganz ins Bild geschoben
        const mx = Math.max(RAND.links + w / 2 + 2, Math.min(breite - RAND.rechts - w / 2 - 2, px))
        g.textAlign = 'center'
        g.strokeText(x.text, mx, Math.min(unten - s, spitzeY))
        g.fillText(x.text, mx, Math.min(unten - s, spitzeY))
      } else {
        const py = oben + s * 2.5
        // am rechten Rand nach links schreiben, sonst wäre der Name abgeschnitten
        const links = px + 5 + w > breite - RAND.rechts
        g.textAlign = links ? 'right' : 'left'
        g.strokeText(x.text, links ? px - 5 : px + 5, py)
        g.fillText(x.text, links ? px - 5 : px + 5, py)
      }
    }
    g.lineWidth = f
  }

  // Messlinie für Abstände (Kopplungskonstante): von Spitze zu Spitze, darüber der Abstand in Hz
  if (z.abstand) {
    const a = z.abstand
    const xa = xVon(z, a.von)
    const xb = xVon(z, a.bis)
    const ya = Math.max(oben, Math.min(unten, yW(a.hVon)))
    const yb = Math.max(oben, Math.min(unten, yW(a.hBis)))
    const yl = Math.max(oben + s * 1.9, Math.min(ya, yb) - 14 * f)
    const farbe = '#0e7490'
    g.strokeStyle = farbe
    g.fillStyle = farbe
    g.lineWidth = 1.3 * f
    g.setLineDash([3 * f, 3 * f])
    g.beginPath()
    g.moveTo(xa, ya - 3 * f)
    g.lineTo(xa, yl - 5 * f)
    g.moveTo(xb, yb - 3 * f)
    g.lineTo(xb, yl - 5 * f)
    g.stroke()
    g.setLineDash([])
    g.beginPath()
    g.moveTo(xa, yl)
    g.lineTo(xb, yl)
    // Pfeilspitzen nach außen zeigend an beiden Enden
    const r = xb >= xa ? 1 : -1
    if (Math.abs(xb - xa) > 14 * f) {
      g.moveTo(xa + r * 5 * f, yl - 3.5 * f)
      g.lineTo(xa, yl)
      g.lineTo(xa + r * 5 * f, yl + 3.5 * f)
      g.moveTo(xb - r * 5 * f, yl - 3.5 * f)
      g.lineTo(xb, yl)
      g.lineTo(xb - r * 5 * f, yl + 3.5 * f)
    }
    g.stroke()
    for (const [x, y] of [[xa, ya], [xb, yb]] as const) {
      g.beginPath()
      g.arc(x, y, 3 * f, 0, 2 * Math.PI)
      g.fill()
    }
    g.font = `600 ${s}px "Segoe UI", sans-serif`
    const w = g.measureText(a.text).width + s
    const mx = Math.max(RAND.links + w / 2, Math.min(breite - RAND.rechts - w / 2, (xa + xb) / 2))
    g.beginPath()
    g.roundRect(mx - w / 2, yl - s * 1.75, w, s * 1.5, s * 0.75)
    g.fill()
    g.fillStyle = '#ffffff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(a.text, mx, yl - s * 1.0)
  }

  // Fadenkreuz mit Ablesung wie in MestReNova (ppm [Intensität]); beim Lösungsmittel-Werkzeug ein Punkt auf der
  // Peakspitze, auf die geeicht würde
  if (z.zeiger) {
    const x = Math.round(xVon(z, z.zeiger.ppm)) + 0.5
    const y = Math.round(z.zeiger.y) + 0.5
    g.strokeStyle = z.dunkel ? 'rgba(255,255,255,0.3)' : 'rgba(31, 95, 191, 0.45)'
    g.lineWidth = 1
    g.setLineDash([3, 3])
    g.beginPath()
    g.moveTo(x, oben)
    g.lineTo(x, achse)
    if (y > oben && y < unten) {
      g.moveTo(RAND.links, y)
      g.lineTo(breite - RAND.rechts, y)
    }
    g.stroke()
    g.setLineDash([])
    if (z.zeiger.fang && y > oben && y < unten) {
      g.fillStyle = '#c62828'
      g.beginPath()
      g.arc(x, y, 4 * f, 0, 2 * Math.PI)
      g.fill()
    }
    g.font = `${s * 0.92}px "Segoe UI", sans-serif`
    const w = g.measureText(z.zeiger.text).width + 10
    const bx = x + 8 + w > breite - RAND.rechts ? x - 8 - w : x + 8
    const by = Math.max(oben, Math.min(unten - s * 1.8, y - s * 2.2))
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.fillRect(bx, by, w, s * 1.7)
    g.strokeStyle = 'rgba(31, 95, 191, 0.6)'
    g.strokeRect(bx + 0.5, by + 0.5, w, s * 1.7)
    g.fillStyle = '#1f5fbf'
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(z.zeiger.text, bx + 5, by + s * 0.85)
  }
  return treffer
}
