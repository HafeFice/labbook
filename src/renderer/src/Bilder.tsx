// Bilder eines Eintrags ganz oben im Kasten "Daten" (Wunsch vom 25.10.2026): alle Bilder aus Dateien\ an einem
// Ort, auch die von Claude abgelegten; ansehen, vergrößern, drehen, zuschneiden, Text daraufsetzen wie in PowerPoint
// (z. B. "30 % EA in cHex, KMnO₄" über einer DC, auch außerhalb des Fotos), kopieren, neue Bilder per Ziehen oder aus
// der Zwischenablage. Drehung, Ausschnitt und Beschriftungen stehen im Eintrag (Feld bilder); die Bilddatei selbst
// bleibt unverändert, es entsteht keine zweite Datei.
// Alles wird als SVG im "Bildraum" gezeichnet (das gedrehte ganze Bild in Pixeln, siehe shared/bildBearbeiten.ts):
// so sitzt die Beschriftung in der Kachel, groß und in der Kopie an derselben Stelle und wächst mit dem Bild.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { api } from './api'
import { setzeOderEntferne, type Aendern } from './bearbeiten'
import { dateiAdresse } from './markdown'
import { t } from '../../shared/sprache'
import { wendeAufWerteAn } from '../../shared/aenderungen'
import { ansatzDesBilds, bildZuAnsatz, bilderDesAnsatzes, mischeBildfolge } from '../../shared/ansatzInhalt'
import { ansatzNummer } from '../../shared/kopie'
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'
import { bildTransform, dreheAusschnitt, gedreht, normDrehung, nurText, ordneBilder, saeubere, umfasse, verschiebeBild, zerlegeText, type Drehung, type Rechteck } from '../../shared/bildBearbeiten'
import { ZOOM_MAX } from './zoom'
import { formatKuerzel } from './kuerzel'

type Roh = Record<string, unknown>
type BildDatei = { pfad: string; name: string; groesse: number; zeit: number }
// x, y: Mitte des Texts relativ zum Bildraum (auch außerhalb von 0 bis 1); groesse: Schrifthöhe relativ zur Breite;
// text mit <b>, <sub>, <sup> und Zeilenwechseln; farbe; kasten: weißer Grund hinter dem Text
export type Beschriftung = { x: number; y: number; text: string; groesse?: number; farbe?: string; kasten?: boolean }
// Ausschnitt relativ zum Bildraum (0 bis 1): links, oben, Breite, Höhe
export type Ausschnitt = Rechteck
// unterschrift: Text unter dem Bild (z. B. Laufmittel einer DC); fehlt sie, steht der Dateiname da
type BildAngaben = { beschriftungen: Beschriftung[]; ausschnitt: Ausschnitt | null; drehung: Drehung; unterschrift?: string }
type Masse = { w: number; h: number }
const GROESSE = 0.035
const KURZ = 8 // so viele Bilder, bevor "Alle anzeigen" kommt
const BILD_ZIEHEN = 'application/x-laborbuch-bild' // Kachel wird gezogen (Reihenfolge), keine Datei von außen
const SCHRIFT = '"Segoe UI", sans-serif'
const FARBEN = ['#1f2329', '#ffffff', '#c62828', '#1f5fbf', '#2e7d32']
const FARBNAMEN: Record<string, string> = { '#1f2329': 'Schwarz', '#ffffff': 'Weiß', '#c62828': 'Rot', '#1f5fbf': 'Blau', '#2e7d32': 'Grün' }

const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const zahl = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const rund = (v: number) => Math.round(v * 10000) / 10000 // ein Zehntelpromille des Bilds reicht

function angabenVon(felder: Roh, pfad: string): BildAngaben {
  const b = liste(felder.bilder).find((x) => x.datei === pfad)
  const beschriftungen = liste(b?.beschriftungen)
    .filter((x) => typeof x.text === 'string' && nurText(x.text).trim())
    .map((x) => ({
      x: zahl(x.x, 0.5),
      y: zahl(x.y, 0.5),
      text: String(x.text),
      ...(typeof x.groesse === 'number' ? { groesse: x.groesse } : {}),
      ...(typeof x.farbe === 'string' && /^#[0-9a-f]{6}$/i.test(x.farbe) ? { farbe: x.farbe } : {}),
      ...(x.kasten === true ? { kasten: true } : {})
    }))
  const a = b?.ausschnitt as Roh | undefined
  const ausschnitt =
    a && [a.x, a.y, a.b, a.h].every((v) => typeof v === 'number' && Number.isFinite(v)) && (a.b as number) > 0 && (a.h as number) > 0
      ? { x: a.x as number, y: a.y as number, b: a.b as number, h: a.h as number }
      : null
  const unterschrift = typeof b?.unterschrift === 'string' && b.unterschrift.trim() ? b.unterschrift : undefined
  return { beschriftungen, ausschnitt, drehung: normDrehung(b?.drehung), ...(unterschrift ? { unterschrift } : {}) }
}

// Maße eines Texts im Bildraum (Pixel), gemessen mit derselben Schrift wie beim Zeichnen
const messer = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
function schrift(px: number, fett?: boolean, klein?: boolean) {
  return `${fett ? 700 : 600} ${klein ? px * 0.7 : px}px ${SCHRIFT}`
}
function textMasse(t: Beschriftung, raum: Masse) {
  const px = (t.groesse ?? GROESSE) * raum.w
  const zeilen = zerlegeText(t.text)
  const breiten = zeilen.map((z) =>
    z.reduce((s, l) => {
      if (!messer) return s + l.t.length * px * 0.55
      messer.font = schrift(px, l.fett, l.tief || l.hoch)
      return s + messer.measureText(l.t).width
    }, 0)
  )
  const zh = px * 1.25
  const b = Math.max(px * 0.5, ...breiten)
  const h = zeilen.length * zh
  const cx = t.x * raum.w
  const cy = t.y * raum.h
  return { px, zh, zeilen, breiten, kasten: { x: cx - b / 2, y: cy - h / 2, b, h }, cx, cy }
}
const rand = (r: Rechteck, d: number): Rechteck => ({ x: r.x - d, y: r.y - d, b: r.b + 2 * d, h: r.h + 2 * d })

// was gezeigt und kopiert wird: der Ausschnitt (oder das ganze Bild) und alle Beschriftungen, in Pixeln
function blickfeld(raum: Masse, a: BildAngaben): Rechteck {
  const basis = a.ausschnitt ? { x: a.ausschnitt.x * raum.w, y: a.ausschnitt.y * raum.h, b: a.ausschnitt.b * raum.w, h: a.ausschnitt.h * raum.h } : { x: 0, y: 0, b: raum.w, h: raum.h }
  const texte = a.beschriftungen.map((t) => {
    const m = textMasse(t, raum)
    return rand(m.kasten, m.px * 0.35)
  })
  return umfasse([basis, ...texte])
}

// Name für ein eingefügtes Bild: Bild_2026-10-25_143012.png
function zeitName(typ: string): string {
  const d = new Date()
  const zwei = (n: number) => String(n).padStart(2, '0')
  const endung = typ === 'image/jpeg' ? 'jpg' : typ === 'image/gif' ? 'gif' : typ === 'image/webp' ? 'webp' : 'png'
  return `Bild_${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}_${zwei(d.getHours())}${zwei(d.getMinutes())}${zwei(d.getSeconds())}.${endung}`
}

const anzeigeName = (name: string) => name.replace(/\.[^.]+$/, '').replace(/_/g, ' ')
// Adresse mit dem Stand der Datei: ersetzt jemand ein Bild unter demselben Namen (z. B. Claude), lädt die Kachel es neu
// statt der zwischengespeicherten Fassung (bis 02.11.2026 blieb das alte Bild stehen)
const bildAdresse = (pfad: string, zeit?: number) => dateiAdresse(pfad) + (zeit ? `?v=${Math.round(zeit)}` : '')

// Größe eines Bilds in Pixeln (einmal je Adresse)
const masse = new Map<string, Promise<Masse>>()
function useMasse(url: string): Masse | null {
  const [m, setM] = useState<Masse | null>(null)
  useEffect(() => {
    let ab = false
    let p = masse.get(url)
    if (!p) {
      p = new Promise((ok) => {
        const img = new Image()
        img.onload = () => ok({ w: img.naturalWidth || 1200, h: img.naturalHeight || 900 })
        img.onerror = () => ok({ w: 1200, h: 900 })
        img.src = url
      })
      masse.set(url, p)
    }
    void p.then((x) => !ab && setM(x))
    return () => {
      ab = true
    }
  }, [url])
  return m
}

// Bild so, wie es zu sehen ist (gedreht, Ausschnitt, Beschriftungen, weißer Grund) auf einer Zeichenfläche;
// hoechstens: längste Seite in Pixeln (Export), sonst in voller Größe
async function zeichneBild(pfad: string, angaben: BildAngaben, hoechstens?: number): Promise<HTMLCanvasElement | string> {
  const b = await api.bildLesen(pfad)
  if ('fehler' in b) return b.fehler
  const u = URL.createObjectURL(new Blob([new Uint8Array(b.daten)], { type: b.typ }))
  try {
    const img = new Image()
    img.src = u
    await img.decode()
    const m = { w: img.naturalWidth || 1200, h: img.naturalHeight || 900 }
    const raum = gedreht(m, angaben.drehung)
    const r = blickfeld(raum, angaben)
    const f = hoechstens ? Math.min(1, hoechstens / Math.max(r.b, r.h)) : 1
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(r.b * f))
    c.height = Math.max(1, Math.round(r.h * f))
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.scale(f, f)
    g.translate(-r.x, -r.y)
    // Bild: nur der Ausschnitt, gedreht
    g.save()
    const a = angaben.ausschnitt ?? { x: 0, y: 0, b: 1, h: 1 }
    g.beginPath()
    g.rect(a.x * raum.w, a.y * raum.h, a.b * raum.w, a.h * raum.h)
    g.clip()
    if (angaben.drehung === 90) g.translate(m.h, 0)
    else if (angaben.drehung === 180) g.translate(m.w, m.h)
    else if (angaben.drehung === 270) g.translate(0, m.w)
    g.rotate((angaben.drehung * Math.PI) / 180)
    g.drawImage(img, 0, 0, m.w, m.h)
    g.restore()
    for (const t of angaben.beschriftungen) zeichneText(g, t, raum)
    return c
  } finally {
    URL.revokeObjectURL(u)
  }
}

// als PNG in die Zwischenablage; gibt die Meldung zurück
async function kopiere(pfad: string, angaben: BildAngaben): Promise<string> {
  try {
    const c = await zeichneBild(pfad, angaben)
    if (typeof c === 'string') return c
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
    if (!blob) return t('Das Bild ließ sich nicht zeichnen.')
    const fehler = await api.bildKopieren(new Uint8Array(await blob.arrayBuffer()))
    return fehler ? fehler.fehler : t('Kopiert, so wie es hier zu sehen ist.')
  } catch (x) {
    return t('Kopieren ging nicht: {fehler}', { fehler: x instanceof Error ? x.message : String(x) })
  }
}

// Rechtsklick auf ein Bild, als Kachel oder groß (Wunsch vom 04.12.2026): kopieren oder speichern. Mit Beschriftung,
// Ausschnitt oder Drehung wird so gespeichert, wie es zu sehen ist (PNG), und das Menü bietet zusätzlich die unveränderte
// Datei; ohne Änderungen wird die Datei selbst gespeichert. Gibt die Meldung zurück ('' ohne Wahl oder bei Abbruch).
const veraendert = (a: BildAngaben) => !!a.ausschnitt || a.drehung !== 0 || a.beschriftungen.length > 0
async function bildMenue(pfad: string, name: string, angaben: BildAngaben): Promise<string> {
  const anders = veraendert(angaben)
  const wahl = await api.bildMenue(anders)
  if (!wahl) return ''
  if (wahl === 'kopieren') return kopiere(pfad, angaben)
  try {
    let r: { gespeichert: string } | { fehler: string } | null
    if (wahl === 'speichern' && anders) {
      const c = await zeichneBild(pfad, angaben)
      if (typeof c === 'string') return c
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
      if (!blob) return t('Das Bild ließ sich nicht zeichnen.')
      r = await api.bildSpeichernUnter(name.replace(/\.[^.]+$/, '') + '.png', new Uint8Array(await blob.arrayBuffer()))
    } else {
      const b = await api.bildLesen(pfad)
      if ('fehler' in b) return b.fehler
      r = await api.bildSpeichernUnter(name, new Uint8Array(b.daten))
    }
    return !r ? '' : 'fehler' in r ? r.fehler : t('Gespeichert unter {pfad}', { pfad: r.gespeichert })
  } catch (x) {
    return t('Speichern ging nicht: {grund}', { grund: x instanceof Error ? x.message : String(x) })
  }
}

// Bilder eines Eintrags für den PDF-Export, so wie sie in der App zu sehen sind (als JPEG, längste Seite 1400 px), in
// derselben Reihenfolge (bis 02.11.2026 nach Dateinamen). Ohne die übertragenen Originalfolien: die stehen ohnehin als
// Inhalt im Eintrag.
export async function bilderFuerExport(ordner: string, felder: Roh): Promise<{ daten: string; breite: number; hoehe: number; unterschrift?: string; ansatz: number }[]> {
  const r = await api.bilder(ordner)
  if ('fehler' in r) return []
  const aus: { daten: string; breite: number; hoehe: number; unterschrift?: string; ansatz: number }[] = []
  // nach Ansätzen sortiert (stabil: innerhalb eines Ansatzes bleibt die Reihenfolge der App)
  const reihe = ordneBilder(r, felder.bildfolge)
    .map((b, k) => ({ b, k, ansatz: ansatzDesBilds(felder, b.pfad) }))
    .sort((x, y) => x.ansatz - y.ansatz || x.k - y.k)
  for (const { b, ansatz } of reihe) {
    if (/^Originalfolie/i.test(b.name)) continue
    try {
      const angaben = angabenVon(felder, b.pfad)
      const c = await zeichneBild(`Laborbuch/${ordner}/${b.pfad}`, angaben, 1400)
      if (typeof c !== 'string') aus.push({ daten: c.toDataURL('image/jpeg', 0.88), breite: c.width, hoehe: c.height, ansatz, ...(angaben.unterschrift ? { unterschrift: angaben.unterschrift } : {}) })
    } catch {
      /* Bild nicht lesbar: im Export fehlt es */
    }
  }
  return aus
}

// eine Beschriftung auf die Zeichenfläche (wie BildText im SVG)
function zeichneText(g: CanvasRenderingContext2D, t: Beschriftung, raum: Masse) {
  const m = textMasse(t, raum)
  const farbe = t.farbe ?? FARBEN[0]
  if (t.kasten) {
    const k = rand(m.kasten, m.px * 0.3)
    g.fillStyle = 'rgba(255,255,255,0.94)'
    g.beginPath()
    g.roundRect(k.x, k.y, k.b, k.h, m.px * 0.25)
    g.fill()
  }
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  m.zeilen.forEach((z, i) => {
    let x = m.cx - m.breiten[i] / 2
    const y = m.kasten.y + m.zh * (i + 0.5)
    for (const l of z) {
      g.font = schrift(m.px, l.fett, l.tief || l.hoch)
      const dy = l.tief ? m.px * 0.28 : l.hoch ? -m.px * 0.32 : 0
      if (!t.kasten) {
        g.lineWidth = m.px * 0.22
        g.strokeStyle = farbe === '#ffffff' ? 'rgba(20,24,32,0.85)' : 'rgba(255,255,255,0.92)'
        g.strokeText(l.t, x, y + dy)
      }
      g.fillStyle = farbe
      g.fillText(l.t, x, y + dy)
      x += g.measureText(l.t).width
    }
  })
}

// eine Beschriftung im SVG; runter: zum Verschieben (große Ansicht)
function BildText(props: { t: Beschriftung; raum: Masse; gewaehlt?: boolean; versteckt?: boolean; runter?: (e: ReactPointerEvent) => void; doppel?: () => void }) {
  const { t, raum, gewaehlt, versteckt, runter, doppel } = props
  const m = textMasse(t, raum)
  const farbe = t.farbe ?? FARBEN[0]
  const k = rand(m.kasten, m.px * 0.3)
  return (
    <g className={'bild-text' + (runter ? ' beweglich' : '')} onPointerDown={runter} onDoubleClick={doppel} style={versteckt ? { visibility: 'hidden' } : undefined}>
      {t.kasten && <rect x={k.x} y={k.y} width={k.b} height={k.h} rx={m.px * 0.25} fill="rgba(255,255,255,0.94)" />}
      {m.zeilen.map((z, i) => (
        <text
          key={i}
          x={m.cx}
          y={m.kasten.y + m.zh * (i + 0.5)}
          textAnchor="middle"
          dominantBaseline="central"
          paintOrder="stroke"
          strokeLinejoin="round"
          fontWeight={600}
          fontFamily={SCHRIFT}
          fontSize={m.px}
          fill={farbe}
          stroke={t.kasten ? 'none' : farbe === '#ffffff' ? 'rgba(20,24,32,0.85)' : 'rgba(255,255,255,0.92)'}
          strokeWidth={m.px * 0.22}
        >
          {z.length ? z.map((l, j) => (
            <tspan key={j} fontWeight={l.fett ? 700 : undefined} fontSize={l.tief || l.hoch ? m.px * 0.7 : undefined} baselineShift={l.tief ? 'sub' : l.hoch ? 'super' : undefined}>
              {l.t}
            </tspan>
          )) : ' '}
        </text>
      ))}
      {/* Fläche zum Greifen, auch zwischen den Buchstaben */}
      {runter && <rect x={k.x} y={k.y} width={k.b} height={k.h} fill="transparent" />}
      {gewaehlt && <rect className="bild-text-rahmen" x={k.x} y={k.y} width={k.b} height={k.h} fill="none" vectorEffect="non-scaling-stroke" />}
    </g>
  )
}

// das Bild mit allem darauf als SVG; feld: sichtbarer Bereich in Pixeln des Bildraums
function BildFlaeche(props: { url: string; m: Masse; angaben: BildAngaben; feld: Rechteck; ganz?: boolean; children?: React.ReactNode; svgRef?: React.Ref<SVGSVGElement>; className?: string; ereignisse?: React.SVGProps<SVGSVGElement>; name: string }) {
  const { url, m, angaben, feld, ganz, children, svgRef, className, ereignisse, name } = props
  const id = useId()
  const raum = gedreht(m, angaben.drehung)
  const a = !ganz && angaben.ausschnitt ? angaben.ausschnitt : { x: 0, y: 0, b: 1, h: 1 }
  return (
    <svg ref={svgRef} className={className} viewBox={`${feld.x} ${feld.y} ${feld.b} ${feld.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={name} {...ereignisse}>
      <rect x={feld.x} y={feld.y} width={feld.b} height={feld.h} fill="#fff" />
      <clipPath id={id}>
        <rect x={a.x * raum.w} y={a.y * raum.h} width={a.b * raum.w} height={a.h * raum.h} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <image href={url} width={m.w} height={m.h} transform={bildTransform(angaben.drehung, m.w, m.h)} />
      </g>
      {children}
    </svg>
  )
}

// ansatz: gewählter Ansatz. Seit 10.11.2026 gehört jedes Bild zu einem Ansatz (bilder[].ansatz, ohne Angabe zum
// ersten); gezeigt werden die Bilder des gewählten, neue Bilder kommen zu ihm (shared/ansatzInhalt.ts).
// fuerAlle: die Bilder gelten für alle Ansätze (geltung.ts): alle zeigen, neue ohne Ansatz (seit 18.11.2026)
export function Bilder({ ordner, felder, aendern, ablegen, ansatz = 0, fuerAlle = false }: { ordner: string; felder: Roh; aendern: Aendern | null; ablegen: boolean; ansatz?: number; fuerAlle?: boolean }) {
  const fRef = useRef(felder)
  fRef.current = felder
  const ansatzRef = useRef(ansatz)
  ansatzRef.current = ansatz
  const [bilder, setBilder] = useState<BildDatei[] | null>(null)
  // Ziehen einer Kachel: welche, und vor bzw. hinter welche sie fiele
  const [zieht, setZieht] = useState<string | null>(null)
  const [ziel, setZiel] = useState<{ pfad: string; dahinter: boolean } | null>(null)
  const [offen, setOffen] = useState<{ i: number; schneiden: boolean } | null>(null)
  const [meldung, setMeldung] = useState('')
  const [drueber, setDrueber] = useState(false)
  const [alle, setAlle] = useState(false)
  const vaultPfad = (p: string) => `Laborbuch/${ordner}/${p}`

  // Fotos vom Handy mit der Nummer dieses Eintrags (Laborbuch\Eingang\ST201_….jpg) kommen von selbst hierher
  // (Wunsch): die App verschiebt sie wie beim Klick im Eingang, erst kopieren ohne Überschreiben, dann löschen
  const lade = useCallback(async () => {
    if (ablegen) {
      const ein = await api.eingang(ordner).catch(() => [])
      for (const d of ein) {
        if (d.eintrag?.toLowerCase() !== ordner.toLowerCase() || !/\.(png|jpe?g|gif|webp)$/i.test(d.name)) continue
        await api.ausEingang(ordner, d.name).catch(() => null) // schon von einem anderen Rechner geholt: egal
      }
    }
    const r = await api.bilder(ordner)
    setBilder('fehler' in r ? [] : r)
  }, [ordner, ablegen])
  useEffect(() => {
    void lade()
    // auch bei Änderungen im Eingang (null: irgendwo im Laborbuch, z. B. ein neues Foto vom Handy)
    return api.beiAenderung?.((o) => {
      if (o === ordner || o === null || o === 'Eingang') void lade()
    })
  }, [ordner, lade])

  // Beschriftung, Ausschnitt und Drehung eines Bilds; ohne alles fällt der Eintrag für das Bild weg
  const speichereAngaben = (pfad: string, neu: BildAngaben, was: string) => {
    if (!aendern) return
    const rest = liste(felder.bilder).filter((x) => x.datei !== pfad)
    const bisher = liste(felder.bilder).find((x) => x.datei === pfad)
    const unterschrift = 'unterschrift' in neu ? neu.unterschrift?.trim() : typeof bisher?.unterschrift === 'string' ? bisher.unterschrift : undefined
    const eintrag = {
      datei: pfad,
      ...(neu.beschriftungen.length ? { beschriftungen: neu.beschriftungen } : {}),
      ...(neu.ausschnitt ? { ausschnitt: neu.ausschnitt } : {}),
      ...(neu.drehung ? { drehung: neu.drehung } : {}),
      ...(unterschrift ? { unterschrift } : {}),
      ...(typeof bisher?.ansatz === 'string' && bisher.ansatz ? { ansatz: bisher.ansatz } : {})
    }
    const alle = Object.keys(eintrag).length > 1 ? [...rest, eintrag] : rest
    aendern([setzeOderEntferne(['bilder'], alle.length ? alle : undefined)], `${t('Bilder')} › ${anzeigeName(pfad.split('/').pop() ?? pfad)} › ${was}`)
  }

  // Bild in den Papierkorb des Laborbuchs; seine Angaben (Text, Ausschnitt, Drehung) fallen aus dem Eintrag
  const entferne = async (b: BildDatei) => {
    const r = await api.bildInPapierkorb(ordner, b.pfad)
    if ('fehler' in r) return setMeldung(r.fehler)
    const rest = liste(felder.bilder).filter((x) => x.datei !== b.pfad)
    const folge = Array.isArray(felder.bildfolge) ? felder.bildfolge.filter((x) => x !== b.pfad) : null
    const aenderungen = [
      ...(rest.length !== liste(felder.bilder).length ? [setzeOderEntferne(['bilder'], rest.length ? rest : undefined)] : []),
      ...(folge && folge.length !== (felder.bildfolge as unknown[]).length ? [setzeOderEntferne(['bildfolge'], folge.length ? folge : undefined)] : [])
    ]
    if (aendern && aenderungen.length) aendern(aenderungen, `${t('Bilder')} › ${anzeigeName(b.name)} › ${t('entfernt')}`)
    // ohne Meldung (Wunsch vom 28.10.2026): die Kachel verschwindet, das reicht
    setMeldung('')
    void lade()
  }

  const legeAb = async (name: string, daten: Uint8Array) => {
    const r = await api.dateiAblegen(ordner, name, daten)
    setMeldung('fehler' in r ? r.fehler : '')
    // neues Bild zum gewählten Ansatz; der Stand wird gleich fortgeschrieben, damit mehrere Bilder nacheinander
    // (mehrere Dateien fallen gelassen) einander nicht überschreiben
    const vorn = `Laborbuch/${ordner}/`
    if (!('fehler' in r) && aendern && ansatzRef.current > 0 && r.pfad.startsWith(vorn)) {
      const ae = bildZuAnsatz(fRef.current, r.pfad.slice(vorn.length), ansatzRef.current)
      if (ae.length) {
        fRef.current = wendeAufWerteAn(fRef.current, ae)
        aendern(ae, t('Bilder'))
      }
    }
    void lade()
  }
  const fallen = async (e: DragEvent) => {
    e.preventDefault()
    setDrueber(false)
    if (!ablegen || e.dataTransfer.types.includes(BILD_ZIEHEN)) return
    for (const f of Array.from(e.dataTransfer.files)) {
      if (!/^image\//.test(f.type)) {
        setMeldung(t('{name}: nur Bilder.', { name: f.name }))
        continue
      }
      await legeAb(f.name, new Uint8Array(await f.arrayBuffer()))
    }
  }
  // Strg+V, solange die Maus über den Bildern steht: ein Bild aus der Zwischenablage hier ablegen (vor dem Einfügen
  // einer ChemDraw-Struktur ins Schema, deshalb in der Einfangphase)
  const ueber = useRef(false)
  useEffect(() => {
    if (!ablegen) return
    const einfuegenPerTaste = (e: ClipboardEvent) => {
      if (!ueber.current || offen) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, [contenteditable="true"], .cm-editor, .ProseMirror')) return
      const datei = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile()
      if (!datei) return
      e.preventDefault()
      e.stopPropagation()
      void datei.arrayBuffer().then((b) => legeAb(zeitName(datei.type), new Uint8Array(b)))
    }
    window.addEventListener('paste', einfuegenPerTaste, true)
    return () => window.removeEventListener('paste', einfuegenPerTaste, true)
  })
  const einfuegen = async () => {
    const r = await api.bildAusZwischenablage()
    if ('fehler' in r) return setMeldung(r.fehler)
    await legeAb(zeitName('image/png'), r.daten)
  }

  if (!bilder) return null
  const reiheAlle = ordneBilder(bilder, felder.bildfolge)
  const reihe = fuerAlle ? reiheAlle : bilderDesAnsatzes(reiheAlle, felder, ansatz)
  const nummern = !fuerAlle && liste(felder.ansaetze).length > 1 ? liste(felder.ansaetze).map((_, k) => ansatzNummer(felder, k)) : []
  const gezeigt = offen !== null ? reihe[offen.i] : null
  // Kachel fallen gelassen: neue Reihenfolge aller Bilder in den Eintrag
  const umordnen = () => {
    if (aendern && zieht && ziel) {
      const alt = reihe.map((b) => b.pfad)
      const neu = verschiebeBild(alt, zieht, ziel.pfad, ziel.dahinter)
      // die Bilder der anderen Ansätze behalten ihre Plätze in der gemeinsamen Reihenfolge
      if (neu.join('\n') !== alt.join('\n')) aendern([setzeOderEntferne(['bildfolge'], mischeBildfolge(reiheAlle.map((b) => b.pfad), neu))], `${t('Bilder')} › ${t('Reihenfolge')}`)
    }
    setZieht(null)
    setZiel(null)
  }
  return (
    <div
      className={'bilder' + (drueber ? ' drueber' : '')}
      onMouseEnter={() => (ueber.current = true)}
      onMouseLeave={() => (ueber.current = false)}
      onDragOver={(e) => {
        if (!ablegen || !e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes(BILD_ZIEHEN)) return
        e.preventDefault()
        setDrueber(true)
      }}
      onDragLeave={() => setDrueber(false)}
      onDrop={(e) => void fallen(e)}
    >
      <div className="bilder-kopf">
        <h3 id="h-bilder">{t('Bilder')}</h3>
        {ablegen && (
          <button
            type="button"
            className="knopf-symbol im-kopf"
            onClick={() => void einfuegen()}
            aria-label={t('Aus Zwischenablage')}
            title={`${t('Aus Zwischenablage')} · ${t('Bild aus der Zwischenablage einfügen · Strg+V')}`}
          >
            <Linien groesse={13}>{BAUSTEIN_SYMBOL.bilder}</Linien>
          </button>
        )}
      </div>
      {reihe.length ? (
        <div className="bilder-raster">
          {(alle ? reihe : reihe.slice(0, KURZ)).map((b, i) => (
            <Kachel
              key={b.pfad}
              ziehen={
                aendern
                  ? {
                      start: () => setZieht(b.pfad),
                      ueber: (dahinter) => zieht && (ziel?.pfad !== b.pfad || ziel.dahinter !== dahinter) && setZiel({ pfad: b.pfad, dahinter }),
                      fallen: umordnen,
                      ende: () => (setZieht(null), setZiel(null)),
                      seite: zieht && zieht !== b.pfad && ziel?.pfad === b.pfad ? (ziel.dahinter ? 'rechts' : 'links') : null,
                      gezogen: zieht === b.pfad
                    }
                  : null
              }
              url={bildAdresse(vaultPfad(b.pfad), b.zeit)}
              name={b.name}
              angaben={angabenVon(felder, b.pfad)}
              oeffnen={(schneiden) => setOffen({ i, schneiden })}
              kopieren={async () => setMeldung(await kopiere(vaultPfad(b.pfad), angabenVon(felder, b.pfad)))}
              menue={() => void bildMenue(vaultPfad(b.pfad), b.name, angabenVon(felder, b.pfad)).then((m) => m && setMeldung(m))}
              bearbeitbar={!!aendern}
              entfernen={aendern && ablegen ? () => void entferne(b) : null}
              unterschreiben={aendern ? (u) => speichereAngaben(b.pfad, { ...angabenVon(felder, b.pfad), unterschrift: u || undefined }, t('Unterschrift')) : null}
              zuAnsatz={
                aendern && nummern.length
                  ? {
                      nummern,
                      aktuell: ansatzDesBilds(felder, b.pfad),
                      setze: (k) => {
                        const ae = bildZuAnsatz(felder, b.pfad, k)
                        if (ae.length) aendern(ae, `${t('Bilder')} › ${anzeigeName(b.name)} › ${nummern[k]}`)
                      }
                    }
                  : null
              }
            />
          ))}
        </div>
      ) : (
        <p className="klein">{ablegen ? t('Noch keine Bilder. Bilder hierher ziehen oder mit Strg+V aus der Zwischenablage einfügen.') : t('Keine Bilder.')}</p>
      )}
      {reihe.length > KURZ && (
        <button type="button" className="knopf-klein bilder-alle" onClick={() => setAlle((a) => !a)}>
          {alle ? t('Weniger zeigen') : t('Alle {n} Bilder zeigen', { n: reihe.length })}
        </button>
      )}
      {meldung && (
        <p className="rohdaten-meldung" role="status">
          {meldung}
        </p>
      )}
      {offen !== null && gezeigt && (
        <BildAnsicht
          key={gezeigt.pfad + gezeigt.zeit}
          pfad={vaultPfad(gezeigt.pfad)}
          zeit={gezeigt.zeit}
          name={gezeigt.name}
          angaben={angabenVon(felder, gezeigt.pfad)}
          schneidenAnfangs={offen.schneiden}
          speichern={aendern ? (neu, was) => speichereAngaben(gezeigt.pfad, neu, was) : null}
          weiter={(r) => setOffen((o) => (o === null ? null : { i: (o.i + r + reihe.length) % reihe.length, schneiden: false }))}
          schliessen={() => setOffen(null)}
        />
      )}
    </div>
  )
}

// Kachel: Klick vergrößert; beim Darüberfahren Kopieren und Zuschneiden direkt hier (Wunsch)
// ziehen: Reihenfolge per Ziehen (nur beim Bearbeiten); seite: hier fiele die gezogene Kachel hin
type Ziehen = { start: () => void; ueber: (dahinter: boolean) => void; fallen: () => void; ende: () => void; seite: 'links' | 'rechts' | null; gezogen: boolean }
function Kachel(props: { url: string; name: string; angaben: BildAngaben; oeffnen: (schneiden: boolean) => void; kopieren: () => void; menue: () => void; bearbeitbar: boolean; entfernen: (() => void) | null; unterschreiben: ((u: string) => void) | null; ziehen: Ziehen | null; zuAnsatz?: { nummern: string[]; aktuell: number; setze: (k: number) => void } | null }) {
  const { url, name, angaben, oeffnen, kopieren, menue, bearbeitbar, entfernen, unterschreiben, ziehen } = props
  const m = useMasse(url)
  // Entfernen mit Rückfrage: erst fragt der Knopf, nach 4 s vergisst er die Frage wieder
  const [fragt, setFragt] = useState(false)
  useEffect(() => {
    if (!fragt) return
    const uhr = setTimeout(() => setFragt(false), 4000)
    return () => clearTimeout(uhr)
  }, [fragt])
  const raum = m ? gedreht(m, angaben.drehung) : null
  return (
    <div
      className={'bild-kachel' + (ziehen?.seite ? ` ziel-${ziehen.seite}` : '') + (ziehen?.gezogen ? ' gezogen' : '')}
      draggable={!!ziehen}
      onDragStart={
        ziehen
          ? (e) => {
              e.dataTransfer.setData(BILD_ZIEHEN, name)
              e.dataTransfer.effectAllowed = 'move'
              ziehen.start()
            }
          : undefined
      }
      onDragOver={
        ziehen
          ? (e) => {
              if (!e.dataTransfer.types.includes(BILD_ZIEHEN)) return
              e.preventDefault()
              e.stopPropagation()
              const r = e.currentTarget.getBoundingClientRect()
              ziehen.ueber(e.clientX > r.left + r.width / 2)
            }
          : undefined
      }
      onDrop={
        ziehen
          ? (e) => {
              if (!e.dataTransfer.types.includes(BILD_ZIEHEN)) return
              e.preventDefault()
              e.stopPropagation()
              ziehen.fallen()
            }
          : undefined
      }
      onDragEnd={ziehen?.ende}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return
        e.preventDefault()
        menue()
      }}
    >
      <button
        type="button"
        className="bild-kachel-knopf"
        onClick={() => oeffnen(false)}
        title={ziehen ? t('{name}: Klick vergrößert, Ziehen sortiert', { name }) : t('{name}: Klick vergrößert', { name })}
      >
        <span className="bild-rahmen">
          {m && raum && (
            <BildFlaeche url={url} m={m} angaben={angaben} feld={blickfeld(raum, angaben)} name={name}>
              {angaben.beschriftungen.map((t, i) => (
                <BildText key={i} t={t} raum={raum} />
              ))}
            </BildFlaeche>
          )}
        </span>
      </button>
      <Unterschrift text={angaben.unterschrift} name={anzeigeName(name)} speichern={unterschreiben} />
      <span className="kachel-knoepfe">
        {props.zuAnsatz && (
          <select className="kachel-ansatz" value={props.zuAnsatz.aktuell} title={t('Zu einem anderen Ansatz')} aria-label={t('Zu einem anderen Ansatz')} onChange={(e) => props.zuAnsatz?.setze(Number(e.target.value))}>
            {props.zuAnsatz.nummern.map((n, k) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={kopieren} title={t('Kopieren, wie angezeigt')}>
          {t('Kopieren')}
        </button>
        {bearbeitbar && (
          <button type="button" onClick={() => oeffnen(true)} title={t('Ausschnitt wählen')}>
            {t('Zuschneiden')}
          </button>
        )}
        {entfernen && (
          <button
            type="button"
            className={'kachel-weg' + (fragt ? ' fragt' : '')}
            onClick={() => (fragt ? (setFragt(false), entfernen()) : setFragt(true))}
            aria-label={fragt ? t('{label}: wirklich entfernen', { label: anzeigeName(name) }) : t('{label} entfernen', { label: anzeigeName(name) })}
            title={fragt ? t('Noch einmal klicken: in den Papierkorb') : t('Bild entfernen (in den Papierkorb)')}
          >
            {fragt ? t('Entfernen?') : '✕'}
          </button>
        )}
      </span>
    </div>
  )
}

// Text unter der Kachel (Wunsch vom 29.10.2026, z. B. das Laufmittel einer DC): Klick macht ihn bearbeitbar,
// Enter oder Wegklicken speichert, Esc bricht ab; leer heißt wieder der Dateiname
function Unterschrift(props: { text: string | undefined; name: string; speichern: ((u: string) => void) | null }) {
  const { text, name, speichern } = props
  const [wert, setWert] = useState<string | null>(null)
  const fertig = (behalten: boolean) => {
    if (wert !== null && behalten && speichern && wert.trim() !== (text ?? '')) speichern(wert.trim())
    setWert(null)
  }
  if (wert !== null)
    return (
      <input
        className="bild-name bild-unterschrift-feld"
        value={wert}
        autoFocus
        placeholder={name}
        aria-label={t('Unterschrift zu {name}', { name })}
        onChange={(e) => setWert(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') fertig(true)
          else if (e.key === 'Escape') fertig(false)
        }}
        onBlur={() => fertig(true)}
      />
    )
  return speichern ? (
    <button type="button" className={'bild-name bild-unterschrift' + (text ? ' eigen' : '')} onClick={() => setWert(text ?? '')} title={t('Beschriftung schreiben, z. B. das Laufmittel', { name })}>
      {text ?? name}
    </button>
  ) : (
    <span className={'bild-name' + (text ? ' eigen' : '')} title={text ? name : undefined}>
      {text ?? name}
    </span>
  )
}

// Bild groß, Bearbeiten wie in PowerPoint: drehen (↺ ↻), Text setzen ("+ Text" oder Doppelklick auf eine freie Stelle,
// auch neben das Foto), direkt im Bild tippen, Teile fett, hoch- oder tiefgestellt (Strg+B, Strg+Umschalt++, Strg+#),
// Größe (A−, A+ oder Griff unten rechts), Farbe, weißer Kasten; Text ziehen zum Verschieben, Doppelklick zum Ändern,
// Entf entfernt; Zuschneiden (Rahmen aufziehen); Strg+C oder "Kopieren" legt das Bild so, wie es zu sehen ist, in die
// Zwischenablage. Pfeiltasten blättern, Esc schließt. Gespeichert wird beim Schließen oder Blättern; Drehung und
// Ausschnitt gleich.
function BildAnsicht(props: {
  pfad: string
  zeit?: number
  name: string
  angaben: BildAngaben
  schneidenAnfangs: boolean
  speichern: ((a: BildAngaben, was: string) => void) | null
  weiter: (r: number) => void
  schliessen: () => void
}) {
  const { pfad, name, speichern, weiter, schliessen } = props
  const url = bildAdresse(pfad, props.zeit)
  const m = useMasse(url)
  const [texte, setTexte] = useState<Beschriftung[]>(props.angaben.beschriftungen)
  const [ausschnitt, setAusschnitt] = useState<Ausschnitt | null>(props.angaben.ausschnitt)
  const [drehung, setDrehung] = useState<Drehung>(props.angaben.drehung)
  const [setzen, setSetzen] = useState(false)
  const [schneiden, setSchneiden] = useState(props.schneidenAnfangs && !!speichern)
  const [rahmen, setRahmen] = useState<Ausschnitt | null>(props.angaben.ausschnitt)
  const [gewaehlt, setGewaehlt] = useState<number | null>(null)
  const [bearbeite, setBearbeite] = useState<number | null>(null)
  const [meldung, setMeldung] = useState('')
  const flaeche = useRef<SVGSVGElement>(null)
  const editor = useRef<HTMLDivElement>(null)
  const zug = useRef<{ i: number; dx: number; dy: number; schon: boolean } | null>(null)
  // zweiter Klick kurz nach dem ersten auf denselben Text öffnet ihn zum Bearbeiten; der Doppelklick selbst kommt beim
  // Text nicht an, weil die Fläche die Maus fürs Verschieben hält
  const letzterKlick = useRef<{ i: number; zeit: number } | null>(null)
  const textGeoeffnet = useRef(0)
  const griff = useRef<{ i: number; start: number; g0: number; ax: number } | null>(null)
  const aufziehen = useRef<{ x: number; y: number } | null>(null)
  // Zuschneide-Rahmen anpassen: an einer Ecke oder Kante (n, s, w, o und Ecken) oder innen zum Verschieben
  const ziehRahmen = useRef<{ art: string; start: Ausschnitt; p0: { x: number; y: number } } | null>(null)
  const geaendert = useRef(false)
  // näher heranzoomen (Wunsch vom 28.10.2026): Faktor und Mitte des Blicks im Bildraum (Pixel); null = ganzes Feld
  const [zoom, setZoom] = useState<{ k: number; cx: number; cy: number } | null>(null)
  const buehne = useRef<HTMLDivElement>(null)
  const schieben = useRef<{ sx: number; sy: number; cx: number; cy: number; massstab: number } | null>(null)
  const sichtRef = useRef<{ feld: Rechteck; sicht: Rechteck } | null>(null)
  useEffect(() => setZoom(null), [pfad, drehung, schneiden])
  const stand = useRef({ texte, ausschnitt, drehung })
  stand.current = { texte, ausschnitt, drehung }
  const raum = m ? gedreht(m, drehung) : null
  // Blickfeld beim Bearbeiten: bleibt fest, solange man Text setzt, zieht oder größer macht (vorher rückte das ganze
  // Bild mit, Video vom 25.10.2026); neu nur nach Drehen oder Zuschneiden. Rundum Platz für Text neben dem Foto.
  const feldFest = useMemo(() => {
    if (!raum) return null
    return rand(blickfeld(raum, { beschriftungen: stand.current.texte, ausschnitt, drehung }), Math.max(raum.w, raum.h) * 0.12)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raum?.w, raum?.h, ausschnitt, drehung])

  const angabenJetzt = (z: Partial<BildAngaben> = {}): BildAngaben => {
    const s = { ...stand.current, ...z }
    const a = 'ausschnitt' in z ? z.ausschnitt ?? null : s.ausschnitt
    return {
      beschriftungen: (z.beschriftungen ?? s.texte)
        .filter((t) => nurText(t.text).trim())
        .map((t) => ({ ...t, x: rund(t.x), y: rund(t.y), ...(t.groesse !== undefined ? { groesse: rund(t.groesse) } : {}) })),
      ausschnitt: a ? { x: rund(a.x), y: rund(a.y), b: rund(a.b), h: rund(a.h) } : null,
      drehung: z.drehung ?? s.drehung
    }
  }
  const sichern = useCallback(() => {
    if (geaendert.current && speichern) speichern(angabenJetzt(), t('Beschriftung'))
    geaendert.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speichern])
  const aendere = (neu: Beschriftung[]) => {
    geaendert.current = true
    setTexte(neu)
  }
  const aendereGewaehlt = (f: (b: Beschriftung) => Beschriftung) => {
    if (gewaehlt === null) return
    aendere(texte.map((b, k) => (k === gewaehlt ? f(b) : b)))
  }

  // Text im Bild fertig bearbeitet: übernehmen, leer heißt weg
  const fertig = useCallback(() => {
    const i = bearbeite
    const el = editor.current
    setBearbeite(null)
    if (i === null || !el) return
    const neu = saeubere(el)
    const t = stand.current.texte
    if (!nurText(neu).trim()) {
      geaendert.current = true
      setTexte(t.filter((_, k) => k !== i))
      setGewaehlt(null)
    } else if (neu !== t[i]?.text) {
      geaendert.current = true
      setTexte(t.map((b, k) => (k === i ? { ...b, text: neu } : b)))
    }
  }, [bearbeite])

  const zu = useCallback(() => {
    if (bearbeite !== null) fertig()
    // fertig setzt den Stand erst beim nächsten Zeichnen; deshalb über den Ref sichern, nachdem React gezeichnet hat
    setTimeout(() => {
      sichern()
      schliessen()
    }, 0)
  }, [bearbeite, fertig, sichern, schliessen])
  const blaettern = (r: number) => {
    if (bearbeite !== null) fertig()
    setTimeout(() => {
      sichern()
      weiter(r)
    }, 0)
  }

  // Drehung und Ausschnitt gleich speichern (eigener Schritt für Strg+Z)
  const setzeAusschnitt = (a: Ausschnitt | null) => {
    setAusschnitt(a)
    setSchneiden(false)
    if (!speichern) return
    speichern(angabenJetzt({ ausschnitt: a }), a ? t('Ausschnitt') : t('ganzes Bild'))
    geaendert.current = false
  }
  const drehe = (rechts: boolean) => {
    const d = normDrehung(drehung + (rechts ? 90 : -90))
    const a = ausschnitt ? dreheAusschnitt(ausschnitt, rechts) : null
    setDrehung(d)
    setAusschnitt(a)
    setRahmen(a)
    if (!speichern) return
    speichern(angabenJetzt({ drehung: d, ausschnitt: a }), t('Drehung'))
    geaendert.current = false
  }
  const kopieren = () => void kopiere(pfad, angabenJetzt()).then(setMeldung)

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (bearbeite !== null) {
        if (e.key === 'Escape') {
          e.preventDefault()
          fertig()
        }
        return
      }
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !schneiden) {
        e.preventDefault()
        kopieren()
      } else if (e.key === 'Escape') {
        if (schneiden) setSchneiden(false)
        else if (gewaehlt !== null) setGewaehlt(null)
        else zu()
      } else if (e.key === 'Enter' && schneiden && rahmen) setzeAusschnitt(rahmen)
      else if ((e.key === 'Enter' || e.key === 'F2') && gewaehlt !== null) setBearbeite(gewaehlt)
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !schneiden && gewaehlt === null) blaettern(e.key === 'ArrowRight' ? 1 : -1)
      else if ((e.key === 'Delete' || e.key === 'Backspace') && gewaehlt !== null && speichern) {
        aendere(texte.filter((_, k) => k !== gewaehlt))
        setGewaehlt(null)
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  })

  // Mausrad: zur Maus hin vergrößern, der Punkt unter der Maus bleibt stehen; bis ZOOM_MAX, zurück bis zum ganzen Feld
  useEffect(() => {
    const el = buehne.current
    if (!el) return
    const rad = (e: WheelEvent) => {
      const s = sichtRef.current
      if (!s || !raum || schneiden) return
      e.preventDefault()
      const p = lage(e)
      const px = p.x * raum.w
      const py = p.y * raum.h
      const kAlt = s.feld.b / s.sicht.b
      const k = Math.min(ZOOM_MAX, Math.max(1, kAlt * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))))
      if (k <= 1.001) return setZoom(null)
      const b = s.feld.b / k
      const h = s.feld.h / k
      const x = px - ((px - s.sicht.x) / s.sicht.b) * b
      const y = py - ((py - s.sicht.y) / s.sicht.h) * h
      setZoom({ k, cx: x + b / 2, cy: y + h / 2 })
    }
    el.addEventListener('wheel', rad, { passive: false })
    return () => el.removeEventListener('wheel', rad)
  })

  // Punkt im Bildraum (relativ, auch außerhalb des Bilds) aus der Mausposition
  const lage = (e: { clientX: number; clientY: number }) => {
    const svg = flaeche.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm || !raum) return { x: 0.5, y: 0.5 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: p.x / raum.w, y: p.y / raum.h }
  }
  const neuerText = (p: { x: number; y: number }) => {
    if (!speichern) return
    const vorher = gewaehlt !== null ? texte[gewaehlt] : null
    // wie der zuletzt gewählte Text (Größe, Farbe, Kasten), sonst die Vorgaben
    aendere([...texte, { x: p.x, y: p.y, text: '', ...(vorher?.groesse ? { groesse: vorher.groesse } : {}), ...(vorher?.farbe ? { farbe: vorher.farbe } : {}), ...(vorher?.kasten ? { kasten: true } : {}) }])
    setGewaehlt(texte.length)
    setBearbeite(texte.length)
    setSetzen(false)
  }
  const runterAufFlaeche = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (bearbeite !== null) fertig()
    if (schneiden) {
      // neben dem Rahmen: einen neuen aufziehen (Griffe und Inneres haben eigene Handgriffe, siehe greifeRahmen)
      const p = lage(e)
      aufziehen.current = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }
      setRahmen(null)
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (setzen) return neuerText(lage(e))
    setGewaehlt(null)
    if (zoom) {
      schieben.current = { sx: e.clientX, sy: e.clientY, cx: zoom.cx, cy: zoom.cy, massstab: flaeche.current?.getScreenCTM()?.a || 1 }
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }
  const greifeRahmen = (e: ReactPointerEvent, art: string) => {
    if (!rahmen) return
    e.stopPropagation()
    ziehRahmen.current = { art, start: rahmen, p0: lage(e) }
    flaeche.current?.setPointerCapture(e.pointerId)
  }
  const runterAufText = (e: ReactPointerEvent, i: number) => {
    if (!speichern || schneiden || bearbeite === i) return
    e.stopPropagation()
    const jetzt = performance.now()
    if (letzterKlick.current?.i === i && jetzt - letzterKlick.current.zeit < 450) {
      letzterKlick.current = null
      zug.current = null
      textGeoeffnet.current = jetzt
      setGewaehlt(i)
      setBearbeite(i)
      return
    }
    letzterKlick.current = { i, zeit: jetzt }
    if (bearbeite !== null) fertig()
    const p = lage(e)
    zug.current = { i, dx: p.x - texte[i].x, dy: p.y - texte[i].y, schon: false }
    setGewaehlt(i)
    flaeche.current?.setPointerCapture(e.pointerId)
  }
  const runterAufGriff = (e: ReactPointerEvent, i: number) => {
    if (!raum) return
    e.stopPropagation()
    const mass = textMasse(texte[i], raum)
    const p = lage(e)
    griff.current = { i, start: Math.hypot(p.x * raum.w - mass.cx, p.y * raum.h - mass.cy), g0: texte[i].groesse ?? GROESSE, ax: mass.cx }
    flaeche.current?.setPointerCapture(e.pointerId)
  }
  const bewegen = (e: ReactPointerEvent) => {
    const v = schieben.current
    if (v && zoom) return setZoom({ ...zoom, cx: v.cx - (e.clientX - v.sx) / v.massstab, cy: v.cy - (e.clientY - v.sy) / v.massstab })
    const s = aufziehen.current
    const p = lage(e)
    const zr = ziehRahmen.current
    if (zr) {
      const r0 = zr.start
      const dx = p.x - zr.p0.x
      const dy = p.y - zr.p0.y
      const k = (v: number) => Math.min(1, Math.max(0, v))
      const MIN = 0.02
      if (zr.art === 'innen') {
        setRahmen({ ...r0, x: Math.min(1 - r0.b, Math.max(0, r0.x + dx)), y: Math.min(1 - r0.h, Math.max(0, r0.y + dy)) })
        return
      }
      let x0 = r0.x
      let y0 = r0.y
      let x1 = r0.x + r0.b
      let y1 = r0.y + r0.h
      if (zr.art.includes('w')) x0 = Math.min(x1 - MIN, k(r0.x + dx))
      if (zr.art.includes('o')) x1 = Math.max(x0 + MIN, k(r0.x + r0.b + dx))
      if (zr.art.includes('n')) y0 = Math.min(y1 - MIN, k(r0.y + dy))
      if (zr.art.includes('s')) y1 = Math.max(y0 + MIN, k(r0.y + r0.h + dy))
      setRahmen({ x: x0, y: y0, b: x1 - x0, h: y1 - y0 })
      return
    }
    if (s) {
      const q = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }
      setRahmen({ x: Math.min(s.x, q.x), y: Math.min(s.y, q.y), b: Math.abs(q.x - s.x), h: Math.abs(q.y - s.y) })
      return
    }
    const g = griff.current
    if (g && raum) {
      const mass = textMasse(texte[g.i], raum)
      const d = Math.hypot(p.x * raum.w - mass.cx, p.y * raum.h - mass.cy)
      const neu = Math.min(0.3, Math.max(0.008, (g.g0 * d) / Math.max(1, g.start)))
      setTexte((t) => t.map((b, k) => (k === g.i ? { ...b, groesse: neu } : b)))
      geaendert.current = true
      return
    }
    const z = zug.current
    if (!z) return
    z.schon = true
    // im festen Blickfeld bleiben, sonst verschwände der Text am Rand
    const f = feldFest
    const kx = (v: number) => (f && raum ? Math.min((f.x + f.b) / raum.w, Math.max(f.x / raum.w, v)) : v)
    const ky = (v: number) => (f && raum ? Math.min((f.y + f.h) / raum.h, Math.max(f.y / raum.h, v)) : v)
    setTexte((t) => t.map((b, k) => (k === z.i ? { ...b, x: kx(p.x - z.dx), y: ky(p.y - z.dy) } : b)))
    geaendert.current = true
  }
  const loslassen = () => {
    schieben.current = null
    zug.current = null
    griff.current = null
    ziehRahmen.current = null
    if (aufziehen.current) {
      aufziehen.current = null
      // zu klein (versehentlicher Klick): kein Rahmen
      setRahmen((r) => (r && r.b > 0.01 && r.h > 0.01 ? r : null))
    }
  }
  const groesse = (f: number) => aendereGewaehlt((b) => ({ ...b, groesse: Math.min(0.3, Math.max(0.008, (b.groesse ?? GROESSE) * f)) }))
  // Formatierung im Textfeld (nur der markierte Teil), wie in PowerPoint
  const format = (befehl: 'bold' | 'subscript' | 'superscript') => {
    if (bearbeite === null) return
    editor.current?.focus()
    document.execCommand(befehl)
  }

  // Textfeld über der bearbeiteten Beschriftung: gleiche Stelle und Größe wie im Bild
  const [feldLage, setFeldLage] = useState<{ left: number; top: number; px: number; farbe: string; kasten: boolean; text: string } | null>(null)
  useLayoutEffect(() => {
    if (bearbeite === null || !raum || !flaeche.current) return setFeldLage(null)
    const t = texte[bearbeite]
    if (!t) return setFeldLage(null)
    const ctm = flaeche.current.getScreenCTM()
    const buehne = flaeche.current.parentElement?.getBoundingClientRect()
    if (!ctm || !buehne) return
    const mass = textMasse(t, raum)
    const p = new DOMPoint(mass.cx, mass.cy).matrixTransform(ctm)
    setFeldLage({ left: p.x - buehne.left, top: p.y - buehne.top, px: mass.px * ctm.a, farbe: t.farbe ?? FARBEN[0], kasten: !!t.kasten, text: t.text })
    // nur beim Öffnen des Felds, nicht bei jedem Tastendruck
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bearbeite])
  useEffect(() => {
    const el = editor.current
    if (!el || !feldLage) return
    // Text als Text einsetzen, nie als HTML (Prüfung vom 16.11.2026); Zeilen wie bisher mit <br>, leere Zeile als <br>
    el.replaceChildren(...feldLage.text.split('\n').flatMap((z, i) => [...(i ? [document.createElement('br')] : []), z ? document.createTextNode(z) : document.createElement('br')]))
    el.focus()
    const s = window.getSelection()
    s?.selectAllChildren(el)
    s?.collapseToEnd()
  }, [feldLage])

  if (!m || !raum) return <div className="bild-ansicht" role="dialog" aria-modal="true" aria-label={t('Bild {name}', { name })} />
  const angaben = { beschriftungen: texte, ausschnitt, drehung }
  // beim Bearbeiten etwas Platz rund um das Bild, damit sich Text auch daneben setzen lässt (wie auf einer Folie)
  const feld = schneiden ? { x: 0, y: 0, b: raum.w, h: raum.h } : speichern && feldFest ? feldFest : blickfeld(raum, angaben)
  // vergrößert: ein Teil des Felds um die Mitte des Blicks, am Rand des Felds gehalten
  const sicht = zoom && !schneiden ? (() => {
    const b = feld.b / zoom.k
    const h = feld.h / zoom.k
    return { x: Math.min(feld.x + feld.b - b, Math.max(feld.x, zoom.cx - b / 2)), y: Math.min(feld.y + feld.h - h, Math.max(feld.y, zoom.cy - h / 2)), b, h }
  })() : feld
  sichtRef.current = { feld, sicht }
  // Größe der Griffe am Zuschneide-Rahmen: 10 Bildschirmpixel
  const griffGroesse = 10 / (flaeche.current?.getScreenCTM()?.a || 1)
  const g = gewaehlt !== null ? texte[gewaehlt] : null
  const gm = g ? textMasse(g, raum) : null
  return (
    <div className="bild-ansicht" role="dialog" aria-modal="true" aria-label={t('Bild {name}', { name })}>
      <div className="bild-leiste">
        <span className="bild-leiste-name">{anzeigeName(name)}</span>
        {speichern && schneiden && (
          <>
            <button type="button" className="knopf" disabled={!rahmen} onClick={() => rahmen && setzeAusschnitt(rahmen)} title={t('Ausschnitt zeigen · Enter')}>
              {t('Übernehmen')}
            </button>
            {ausschnitt && (
              <button type="button" className="knopf zweit" onClick={() => setzeAusschnitt(null)} title={t('Ganzes Bild zeigen')}>
                {t('Ganzes Bild')}
              </button>
            )}
            <button
              type="button"
              className="knopf zweit"
              onClick={() => {
                setSchneiden(false)
                setRahmen(ausschnitt)
              }}
              title={t('Abbrechen')}
            >
              {t('Abbrechen')}
            </button>
          </>
        )}
        {speichern && !schneiden && (
          <>
            <span className="bild-gruppe">
              <button type="button" className="knopf zweit symbol" onClick={() => drehe(false)} title={t('Nach links drehen')} aria-label={t('Nach links drehen')}>
                ↺
              </button>
              <button type="button" className="knopf zweit symbol" onClick={() => drehe(true)} title={t('Nach rechts drehen')} aria-label={t('Nach rechts drehen')}>
                ↻
              </button>
              <button
                type="button"
                className="knopf zweit"
                onClick={() => {
                  setSetzen(false)
                  setRahmen(ausschnitt)
                  setSchneiden(true)
                }}
                title={t('Ausschnitt aufziehen')}
              >
                {t('Zuschneiden')}
              </button>
            </span>
            <span className="bild-gruppe">
              <button type="button" className={'knopf zweit' + (setzen ? ' an' : '')} onClick={() => setSetzen((s) => !s)} title={t('Dann ins Bild klicken')}>
                + {t('Text')}
              </button>
              <button type="button" className="knopf zweit symbol" disabled={bearbeite === null} onMouseDown={(e) => e.preventDefault()} onClick={() => format('bold')} title={t('Fett · Strg+B')} aria-label={t('Fett')}>
                <b>{t('F')}</b>
              </button>
              <button type="button" className="knopf zweit symbol" disabled={bearbeite === null} onMouseDown={(e) => e.preventDefault()} onClick={() => format('superscript')} title={t('Hochgestellt · Strg+Umschalt+Plus')} aria-label={t('Hochgestellt')}>
                x²
              </button>
              <button type="button" className="knopf zweit symbol" disabled={bearbeite === null} onMouseDown={(e) => e.preventDefault()} onClick={() => format('subscript')} title={t('Tiefgestellt · Strg+#')} aria-label={t('Tiefgestellt')}>
                x₂
              </button>
              <button type="button" className="knopf zweit symbol" disabled={!g} onMouseDown={(e) => e.preventDefault()} onClick={() => groesse(1 / 1.15)} title={t('Text kleiner')} aria-label={t('Text kleiner')}>
                A−
              </button>
              <button type="button" className="knopf zweit symbol" disabled={!g} onMouseDown={(e) => e.preventDefault()} onClick={() => groesse(1.15)} title={t('Text größer')} aria-label={t('Text größer')}>
                A+
              </button>
              {FARBEN.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={'farbknopf' + ((g?.farbe ?? FARBEN[0]) === f && g ? ' an' : '')}
                  style={{ background: f }}
                  disabled={!g}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => aendereGewaehlt((b) => ({ ...b, farbe: f === FARBEN[0] ? undefined : f }))}
                  title={t('Textfarbe {farbe}', { farbe: t(FARBNAMEN[f]) })}
                  aria-label={t('Textfarbe {farbe}', { farbe: t(FARBNAMEN[f]) })}
                />
              ))}
              <button
                type="button"
                className={'knopf zweit' + (g?.kasten ? ' an' : '')}
                disabled={!g}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => aendereGewaehlt((b) => ({ ...b, kasten: b.kasten ? undefined : true }))}
                title={t('Weißer Kasten hinter dem Text')}
              >
                {t('Kasten')}
              </button>
              <button
                type="button"
                className="knopf zweit"
                disabled={!g}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setBearbeite(null)
                  aendere(texte.filter((_, k) => k !== gewaehlt))
                  setGewaehlt(null)
                }}
                title={t('Text entfernen · Entf')}
              >
                {t('Entfernen')}
              </button>
            </span>
          </>
        )}
        {!schneiden && (
          <button type="button" className="knopf zweit" onClick={kopieren} title={t('Kopieren, wie angezeigt · Strg+C')}>
            {t('Kopieren')}
          </button>
        )}
        {zoom && (
          <button type="button" className="knopf zweit" onClick={() => setZoom(null)} title={t('Ganzes Bild zeigen')}>
            {Math.round(zoom.k * 100)} %
          </button>
        )}
        <span className="bild-leiste-meldung" role="status">
          {meldung || (setzen ? t('Ins Bild oder daneben klicken, wo der Text stehen soll') : schneiden ? t('Rahmen aufziehen, an Ecken und Kanten anpassen, dann „Übernehmen“') : '')}
        </span>
        <button type="button" className="einrichtung-zu" onClick={zu} aria-label={t('Schließen')} title={t('Schließen')}>
          ✕
        </button>
      </div>
      <div ref={buehne} className="bild-buehne" onPointerDown={(e) => e.target === e.currentTarget && !schneiden && bearbeite === null && zu()}>
        {!schneiden && (
          <button type="button" className="bild-blaettern links" onClick={() => blaettern(-1)} aria-label={t('Vorheriges Bild')}>
            ‹
          </button>
        )}
        <BildFlaeche
          url={url}
          m={m}
          angaben={angaben}
          feld={sicht}
          ganz={schneiden}
          name={name}
          svgRef={flaeche}
          className={'bild-gross' + (setzen || schneiden ? ' setzen' : zoom ? ' gezoomt' : '')}
          ereignisse={{
            onPointerDown: runterAufFlaeche,
            onPointerMove: bewegen,
            onPointerUp: loslassen,
            onContextMenu: (e) => {
              if (schneiden || bearbeite !== null) return
              e.preventDefault()
              void bildMenue(pfad, name, angabenJetzt()).then((m) => m && setMeldung(m))
            },
            onDoubleClick: (e) => {
              // nicht, wenn eben ein vorhandener Text geöffnet wurde (dessen Doppelklick landet hier)
              if (performance.now() - textGeoeffnet.current < 700) return
              if (!schneiden && speichern && bearbeite === null && (e.target as Element).closest('.bild-text') === null) neuerText(lage(e))
            }
          }}
        >
          {!schneiden &&
            texte.map((t, i) => (
              <BildText
                key={i}
                t={t}
                raum={raum}
                gewaehlt={gewaehlt === i && bearbeite !== i}
                versteckt={bearbeite === i}
                runter={speichern ? (e) => runterAufText(e, i) : undefined}
                doppel={speichern ? () => setBearbeite(i) : undefined}
              />
            ))}
          {!schneiden && g && gm && bearbeite === null && speichern && (
            <rect
              className="bild-text-griff"
              x={gm.kasten.x + gm.kasten.b + gm.px * 0.3 - gm.px * 0.22}
              y={gm.kasten.y + gm.kasten.h + gm.px * 0.3 - gm.px * 0.22}
              width={gm.px * 0.44}
              height={gm.px * 0.44}
              onPointerDown={(e) => runterAufGriff(e, gewaehlt!)}
            />
          )}
          {schneiden && rahmen && (
            <g className="schnitt-rahmen">
              <path
                d={`M0 0H${raum.w}V${raum.h}H0Z M${rahmen.x * raum.w} ${rahmen.y * raum.h}h${rahmen.b * raum.w}v${rahmen.h * raum.h}h${-rahmen.b * raum.w}Z`}
                fillRule="evenodd"
                fill="rgba(15, 18, 24, 0.5)"
                pointerEvents="none"
              />
              {/* innen: Rahmen verschieben; Ecken und Kanten: Ränder ziehen, bevor man übernimmt (Wunsch) */}
              <rect className="schnitt-innen" x={rahmen.x * raum.w} y={rahmen.y * raum.h} width={rahmen.b * raum.w} height={rahmen.h * raum.h} fill="transparent" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" onPointerDown={(e) => greifeRahmen(e, 'innen')} />
              {(() => {
                const x0 = rahmen.x * raum.w
                const y0 = rahmen.y * raum.h
                const x1 = x0 + rahmen.b * raum.w
                const y1 = y0 + rahmen.h * raum.h
                const xm = (x0 + x1) / 2
                const ym = (y0 + y1) / 2
                const punkte: [string, number, number][] = [['nw', x0, y0], ['n', xm, y0], ['no', x1, y0], ['o', x1, ym], ['so', x1, y1], ['s', xm, y1], ['sw', x0, y1], ['w', x0, ym]]
                return punkte.map(([art, x, y]) => (
                  <rect
                    key={art}
                    className={'schnitt-griff griff-' + art}
                    x={x - griffGroesse / 2}
                    y={y - griffGroesse / 2}
                    width={griffGroesse}
                    height={griffGroesse}
                    onPointerDown={(e) => greifeRahmen(e, art)}
                  />
                ))
              })()}
            </g>
          )}
        </BildFlaeche>
        {feldLage && (
          <div
            ref={editor}
            className={'bild-text-editor' + (feldLage.kasten ? ' kasten' : '')}
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            style={{ left: feldLage.left, top: feldLage.top, fontSize: feldLage.px, color: feldLage.farbe }}
            onBlur={fertig}
            onKeyDown={(e) => {
              // Tastenkürzel wie in der Beschreibung (kuerzel.ts): fett, hoch, tief; hier gibt es nur diese Formate
              const f = formatKuerzel(e)
              if (f === 'fett' || f === 'hoch' || f === 'tief' || f === 'ohne') {
                e.preventDefault()
                document.execCommand({ fett: 'bold', hoch: 'superscript', tief: 'subscript', ohne: 'removeFormat' }[f])
              } else if (e.key === 'Enter' && !e.shiftKey) {
                // Enter beendet wie in einem Feld, Umschalt+Enter ist eine neue Zeile
                e.preventDefault()
                e.currentTarget.blur()
              }
              e.stopPropagation()
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={t('Text der Beschriftung')}
          />
        )}
        {!schneiden && (
          <button type="button" className="bild-blaettern rechts" onClick={() => blaettern(1)} aria-label={t('Nächstes Bild')}>
            ›
          </button>
        )}
      </div>
    </div>
  )
}
