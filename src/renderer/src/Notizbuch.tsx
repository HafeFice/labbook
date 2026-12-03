// Notizbuch (Wunsch vom 12.11.2026: „eine leere Fläche wie schon beim Stammbaum, aber hier soll man Bilder
// ablegen, Pfeile zeichnen, Strukturen einzeichnen/ablegen, Text schreiben per Hand oder per Textfeld“; zum Entwurf:
// „genau so will ich es haben. Die Export Funktion vielleicht eher unten […] einfache Funktionen wie das Reinkopieren
// von ChemDraw/Bildern/Text/etc. aus der Zwischenablage“). Modell und Speichern: shared/notizbuch.ts und
// main/notizbuchAblage.ts. Links die Liste der Notizbücher (NotizbuchListe), in der Mitte die Fläche (Notizbuch).
// Die Fläche ist HTML mit SVG darin, in Weltkoordinaten; die Ansicht (Faktor, Verschiebung) ist eine CSS-Transformation.
import { punktFarbe } from './farben'
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import type { DragEvent as RDragEvent, FocusEvent as RFocusEvent, KeyboardEvent as RKeyboardEvent, MouseEvent as RMouseEvent, PointerEvent as RPointerEvent } from 'react'
import { api } from './api'
import { sprache, t } from '../../shared/sprache'
import { andocken, formPfad, fuehreZusammen, NB_PASTELL, gedrehterKasten, gemeinsamGedreht, gemeinsamSkaliert, gesamtKasten, gleicheObjekte, kasten, mitFormat, NB_FARBEN, NB_FORMEN, neueId, NOTIZ_FARBE, NOTIZ_GRAU, saubereHtml, verschoben, type NbAusschnitt, type NbForm, type NbObjekt, type NbStrichart, type Notizbuch as NbDaten, type NotizbuchKurz } from '../../shared/notizbuch'
import { meldeNbFrage } from './nbFrage'
import { rechneAnsatz } from '../../shared/stoechiometrie'
import { artVon } from '../../shared/rohdaten'
import { ladeVorschau, type Vorschau } from './Rohdaten'
import { alsFormat, strukturBild } from './strukturen'
import { deutsch } from './format'
import { chatHtml } from './markdown'
import type { ZeichnerErgebnis } from './Molekuelzeichner'
import type { EintragKurz, RohdatenFund } from '../../shared/typen'

const Molekuelzeichner = lazy(() => import('./Molekuelzeichner'))

type Kasten = { x: number; y: number; b: number; h: number }
type Ansicht = { k: number; x: number; y: number }
type Werkzeug = 'waehlen' | 'hand' | 'stift' | 'marker' | 'radierer' | 'text' | 'notiz' | 'pfeil' | 'form' | 'rahmen' | 'reaktion'
type Strich = Extract<NbObjekt, { art: 'strich' }>
type Pfeil = Extract<NbObjekt, { art: 'pfeil' }>
type MitKasten = Exclude<NbObjekt, Strich | Pfeil>

const K_MIN = 0.1
const K_MAX = 4
const MARKE = 'laborbuch-notizbuch:' // Objekte der Fläche in der Zwischenablage (Text mit dieser Marke vorn)
// Haftnotizen in hellen Tönen der fünf Farben; Schwarz gibt ein sehr helles Grau (13.11.2026, vorher Gelb wie bei Gelb)
const PASTELL = NB_PASTELL
const FARB_NAMEN: Record<string, string> = { '#16202c': 'Schwarz', '#2b4fd6': 'Blau', '#c0392b': 'Rot', '#2b8a6e': 'Grün', '#f4c430': 'Gelb' }

const klemme = (k: number) => Math.min(K_MAX, Math.max(K_MIN, k))
// drehbar (13.11.2026, Wunsch: Abbildungen, Zettel und Text drehen wie in PowerPoint)
const DREHBAR = new Set<string>(['bild', 'struktur', 'notiz', 'text', 'form'])
const GROESSEN = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64]
const STAERKEN = [1, 1.5, 2.2, 3.5, 5, 8]
const RADIER = 9 // Halbmesser des Radierers auf dem Bildschirm (px), so groß wie der Kreis an der Maus
const RADIER_PUNKTE: [number, number][] = [
  [0, 0],
  ...Array.from({ length: 8 }, (_, i) => [RADIER * Math.cos((i * Math.PI) / 4), RADIER * Math.sin((i * Math.PI) / 4)] as [number, number]),
  ...Array.from({ length: 4 }, (_, i) => [(RADIER / 2) * Math.cos((i * Math.PI) / 2 + Math.PI / 4), (RADIER / 2) * Math.sin((i * Math.PI) / 2 + Math.PI / 4)] as [number, number])
]
type FormWahl = NbForm | 'linie' | 'doppellinie'
const FORM_WAHL: { id: FormWahl; name: string }[] = [
  { id: 'linie', name: 'Linie' },
  { id: 'doppellinie', name: 'Doppelpfeil' },
  { id: 'eckig', name: 'Rechteck' },
  { id: 'rechteck', name: 'Abgerundetes Rechteck' },
  { id: 'ellipse', name: 'Ellipse' },
  { id: 'dreieck', name: 'Dreieck' },
  { id: 'raute', name: 'Raute' },
  { id: 'fuenfeck', name: 'Fünfeck' },
  { id: 'sechseck', name: 'Sechseck' },
  { id: 'stern', name: 'Stern' },
  { id: 'sprechblase', name: 'Sprechblase' },
  { id: 'wolke', name: 'Wolke' },
  { id: 'zylinder', name: 'Zylinder' },
  { id: 'klammer-eckig', name: 'Eckige Klammern' },
  { id: 'klammer-geschweift', name: 'Geschweifte Klammer' },
  { id: 'plus', name: 'Plus' },
  { id: 'blockpfeil', name: 'Blockpfeil' },
  { id: 'doppelblockpfeil', name: 'Doppelter Blockpfeil' },
  { id: 'gleichgewicht', name: 'Gleichgewichtspfeil' },
  { id: 'retro', name: 'Retrosynthesepfeil' }
]
const strichMuster = (art: NbStrichart | undefined, breite: number) => (art === 'gestrichelt' ? `${r1(breite * 3.2)} ${r1(breite * 2.4)}` : art === 'gepunktet' ? `0.1 ${r1(Math.max(3, breite * 2.4))}` : undefined)
// Farbe mit Weiß gemischt (Füllung von Formen und Rahmen)
function hell(farbe: string, anteil = 0.84): string {
  const m = /^#([0-9a-f]{6})$/i.exec(farbe)
  if (!m) return '#f1f2f5'
  const n = parseInt(m[1], 16)
  const k = (v: number) => Math.round(v + (255 - v) * anteil)
  return `rgb(${k(n >> 16)}, ${k((n >> 8) & 255)}, ${k(n & 255)})`
}
const alsHtmlText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const normGrad = (a: number) => Math.round((((((a % 360) + 540) % 360) - 180) * 10)) / 10
function mitDrehung<T extends NbObjekt>(o: T, grad: number): T {
  const { drehung: _alt, ...rest } = o as T & { drehung?: number }
  const g = normGrad(grad)
  return (g && g !== -180 ? { ...rest, drehung: g } : g === -180 ? { ...rest, drehung: 180 } : rest) as T
}
// Kasten eines zugeschnittenen Bilds nach neuem Ausschnitt; das ganze Bild bleibt, wo es ist (auch gedreht)
type SchnittStart = { x: number; y: number; b: number; h: number; d: number; a: NbAusschnitt }
function schnittKasten(s: SchnittStart, n: NbAusschnitt): Kasten {
  const W = s.b / Math.max(0.04, 1 - s.a.l - s.a.r)
  const H = s.h / Math.max(0.04, 1 - s.a.o - s.a.u)
  const w = (s.d * Math.PI) / 180
  const [c, si] = [Math.cos(w), Math.sin(w)]
  const ab = (a: NbAusschnitt, b: number, h: number) => [a.l * W + b / 2 - W / 2, a.o * H + h / 2 - H / 2]
  const [u0, v0] = ab(s.a, s.b, s.h)
  const ix = s.x + s.b / 2 - (u0 * c - v0 * si)
  const iy = s.y + s.h / 2 - (u0 * si + v0 * c)
  const b = W * (1 - n.l - n.r)
  const h = H * (1 - n.o - n.u)
  const [u1, v1] = ab(n, b, h)
  const cx = ix + u1 * c - v1 * si
  const cy = iy + u1 * si + v1 * c
  return { x: r1(cx - b / 2), y: r1(cy - h / 2), b: r1(b), h: r1(h) }
}
const OHNE_SCHNITT: NbAusschnitt = { l: 0, o: 0, r: 0, u: 0 }
function mitAusschnitt(o: Extract<NbObjekt, { art: 'bild' }>, a: NbAusschnitt): Extract<NbObjekt, { art: 'bild' }> {
  const { ausschnitt: _alt, ...rest } = o
  const q = (v: number) => Math.round(v * 10000) / 10000
  const n = { l: q(a.l), o: q(a.o), r: q(a.r), u: q(a.u) }
  return n.l || n.o || n.r || n.u ? { ...rest, ausschnitt: n } : rest
}
// Stelle des Doppelklicks: dort steht nach dem Öffnen der Textcursor
let caretZiel: { x: number; y: number } | null = null
const r1 = (v: number) => Math.round(v * 10) / 10

// Bild einer Seite für Claude (notizbuch_lesen, 16.11.2026): der Hauptprozess fragt, die offene Seite zeichnet es wie
// beim Export; ist die Seite nicht offen, gibt es kein Bild
const bildGeber = new Map<string, () => Promise<Uint8Array | null>>()
api.notizbuch?.beiBildAnfrage?.(({ id, name }) => {
  const g = bildGeber.get(name)
  void (g ? g().catch(() => null) : Promise.resolve(null)).then((d) => api.notizbuch.bildAntwort(id, d))
})
export const vaultAdresse = (pfad: string, stand?: number) => 'lbdatei://vault/' + pfad.split('/').map(encodeURIComponent).join('/') + (stand ? `?v=${stand}` : '')
const hatKasten = (o: NbObjekt): o is MitKasten => o.art !== 'strich' && o.art !== 'pfeil'
const uhrzeit = () => new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
const innen = (a: Kasten, r: Kasten) => a.x >= r.x && a.y >= r.y && a.x + a.b <= r.x + r.b && a.y + a.h <= r.y + r.h
const normiert = (x1: number, y1: number, x2: number, y2: number): Kasten => ({ x: Math.min(x1, x2), y: Math.min(y1, y2), b: Math.abs(x2 - x1), h: Math.abs(y2 - y1) })

// Kasten aus Punkten mit Rand (Striche, Pfeile mit Spitze)
function umPunkte(p: number[], rand: number): Kasten {
  const xs = p.filter((_, i) => i % 2 === 0)
  const ys = p.filter((_, i) => i % 2 === 1)
  const x = Math.min(...xs) - rand
  const y = Math.min(...ys) - rand
  return { x, y, b: Math.max(...xs) + rand - x, h: Math.max(...ys) + rand - y }
}

// Strich als weiche Linie durch die Mitten der Punktpaare
function glatt(p: number[]): string {
  if (p.length < 4) return ''
  if (p.length === 4) return `M${p[0]} ${p[1]}L${p[2]} ${p[3]}`
  let d = `M${p[0]} ${p[1]}`
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${p[i]} ${p[i + 1]} ${r1((p[i] + p[i + 2]) / 2)} ${r1((p[i + 1] + p[i + 3]) / 2)}`
  return d + `L${p[p.length - 2]} ${p[p.length - 1]}`
}

// weniger Punkte, gleiche Form (Ramer-Douglas-Peucker)
function vereinfache(p: number[], eps: number): number[] {
  const n = p.length / 2
  if (n < 3) return p
  const behalten = new Array<boolean>(n).fill(false)
  behalten[0] = behalten[n - 1] = true
  const stapel: [number, number][] = [[0, n - 1]]
  while (stapel.length) {
    const [a, b] = stapel.pop()!
    const [ax, ay, bx, by] = [p[2 * a], p[2 * a + 1], p[2 * b], p[2 * b + 1]]
    const l = Math.hypot(bx - ax, by - ay) || 1e-9
    let best = -1
    let weit = eps
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - p[2 * i + 1]) - (ax - p[2 * i]) * (by - ay)) / l
      if (d > weit) {
        weit = d
        best = i
      }
    }
    if (best >= 0) {
      behalten[best] = true
      stapel.push([a, best], [best, b])
    }
  }
  return p.filter((_, i) => behalten[Math.floor(i / 2)])
}

// Größe eines Bilds im Vault, verkleinert auf höchstens maxB × maxH
function masse(pfad: string, maxB: number, maxH: number): Promise<{ b: number; h: number }> {
  return new Promise((fertig) => {
    const img = new Image()
    img.onload = () => {
      const b = img.naturalWidth || maxB
      const h = img.naturalHeight || maxH
      const f = Math.min(1, maxB / b, maxH / h)
      fertig({ b: Math.round(b * f), h: Math.round(h * f) })
    }
    img.onerror = () => fertig({ b: maxB, h: Math.round(maxH * 0.7) })
    img.src = vaultAdresse(pfad)
  })
}

// natürliche Größe eines Bilds; null, wenn es sich nicht laden lässt
function naturGroesse(pfad: string): Promise<{ b: number; h: number } | null> {
  return new Promise((fertig) => {
    const img = new Image()
    img.onload = () => fertig(img.naturalWidth && img.naturalHeight ? { b: img.naturalWidth, h: img.naturalHeight } : null)
    img.onerror = () => fertig(null)
    img.src = vaultAdresse(pfad)
  })
}

// Texte eines Objekts (Suche links, Frage an Claude)
function texteVon(o: NbObjekt): string[] {
  if (o.art === 'text' || o.art === 'notiz' || o.art === 'claude') return [o.text]
  if (o.art === 'rahmen') return [o.titel]
  if (o.art === 'reaktion') return [o.ueber, o.unter]
  if (o.art === 'pfeil') return [o.text ?? '']
  if (o.art === 'eintrag') return [o.ordner]
  if (o.art === 'messung') return [o.titel ?? o.pfad]
  return []
}

// ---------------------------------------------------------------------------------------------------------------
// Austausch zwischen der Liste links und der Fläche (beide hängen in App.tsx an verschiedenen Stellen)

type NbStand = { objekte: NbObjekt[]; gespeichert: number }
let nbStand: NbStand = { objekte: [], gespeichert: 0 }
const hoerer = new Set<() => void>()
function melde(s: Partial<NbStand>) {
  nbStand = { ...nbStand, ...s }
  for (const f of hoerer) f()
}
const useNbStand = () =>
  useSyncExternalStore(
    (f) => {
      hoerer.add(f)
      return () => void hoerer.delete(f)
    },
    () => nbStand
  )
const kanal: { speichern: (() => Promise<void>) | null; springe: ((id: string) => void) | null; projekt: ((p: string) => void) | null } = { speichern: null, springe: null, projekt: null }

// ---------------------------------------------------------------------------------------------------------------
// Karten mit Daten aus dem Laborbuch

type KartenDaten = { nr: string; titel: string; projekt: string; schema: string | null; ausbeuten: number[] } | null
const karten = new Map<string, Promise<KartenDaten>>()
function ladeKarte(ordner: string): Promise<KartenDaten> {
  let p = karten.get(ordner)
  if (!p) {
    p = api
      .eintrag(ordner)
      .then((e) => {
        if (!e) return null
        const ansaetze = (Array.isArray(e.felder.ansaetze) ? e.felder.ansaetze : []) as Record<string, unknown>[]
        const erster = ansaetze[0] ?? {}
        const schema = typeof erster.schema === 'string' && erster.schema ? `Laborbuch/${ordner}/${erster.schema}` : null
        // alle Ausbeuten, wie der Eintrag sie rechnet (mehrere Produkte: die Spanne)
        const ausbeuten: number[] = []
        for (const a of ansaetze) {
          try {
            for (const x of rechneAnsatz(a).produkte) {
              const z = x?.ausbeute_prozent?.zahl
              if (typeof z === 'number' && Number.isFinite(z)) ausbeuten.push(z)
            }
          } catch {
            /* Ansatz ohne Rechnung */
          }
        }
        return { nr: e.nr, titel: e.titel, projekt: e.projekt, schema, ausbeuten }
      })
      .catch(() => null)
    karten.set(ordner, p)
  }
  return p
}

function useGeladen<T>(lade: () => Promise<T>, schluessel: string): T | undefined {
  const [w, setW] = useState<{ s: string; v: T } | null>(null)
  useEffect(() => {
    let ab = false
    void lade().then((v) => !ab && setW({ s: schluessel, v }))
    return () => {
      ab = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluessel])
  return w && w.s === schluessel ? w.v : undefined
}

function EintragKarte({ ordner }: { ordner: string }) {
  const d = useGeladen(() => ladeKarte(ordner), ordner)
  const [ohneBild, setOhneBild] = useState(false)
  const a = d?.ausbeuten ?? []
  const lo = a.length ? Math.min(...a) : 0
  const hi = a.length ? Math.max(...a) : 0
  return (
    <div className="nb-karte">
      <div className="nb-karte-kopf">
        <b>{d?.nr || ordner}</b>
        <span className="nb-karte-titel">{d?.titel ?? ''}</span>
        {a.length > 0 && (
          <span className="nb-ausbeute" title={a.length > 1 ? t('Ausbeuten von {n} Produkten, wie der Eintrag sie rechnet', { n: a.length }) : t('Ausbeute, wie der Eintrag sie rechnet')}>
            {Math.round(lo) === Math.round(hi) ? deutsch(lo, 0) : `${deutsch(lo, 0)}–${deutsch(hi, 0)}`} %
          </span>
        )}
      </div>
      <div className="nb-karte-bild">
        {d?.schema && !ohneBild ? (
          <img src={vaultAdresse(d.schema)} alt="" draggable={false} onError={() => setOhneBild(true)} />
        ) : (
          <span className="nb-leise">{d === null ? t('Eintrag nicht gefunden') : d?.schema ? t('Schema-Bild fehlt') : d ? t('ohne Reaktionsschema') : ''}</span>
        )}
      </div>
      <div className="nb-fuss">{t('Aus dem Eintrag · Doppelklick öffnet')}</div>
    </div>
  )
}

const istNmr = (o: { pfad: string; messart?: string }) => (o.messart ?? artVon(o.pfad)) === 'NMR'
const istMs = (o: { pfad: string; messart?: string }) => ['LCMS', 'HRMS'].includes(o.messart ?? artVon(o.pfad))

function MessungKarte({ o }: { o: Extract<NbObjekt, { art: 'messung' }> }) {
  const nmr = istNmr(o)
  const vorschau = nmr || istMs(o)
  const v = useGeladen<Vorschau | { fehler: string } | null>(() => (vorschau ? ladeVorschau(o.pfad, nmr ? 'nmr' : 'ms') : Promise.resolve(null)), o.pfad)
  const gut = v && !('fehler' in v) ? v : null
  const B = 300
  const H = 90
  return (
    <div className="nb-karte nb-messkarte">
      <div className="nb-karte-kopf">
        <b>{nmr ? 'NMR' : istMs(o) ? 'LC-MS' : o.messart || t('Messung')}</b>
        <span className="nb-karte-titel">{o.titel || o.pfad.split('/').pop()}</span>
      </div>
      <div className="nb-karte-bild">
        {gut ? (
          <svg viewBox={`0 0 ${B} ${H}`} preserveAspectRatio="none">
            {gut.spuren.map((s, j) => (
              <polyline
                key={j}
                fill="none"
                stroke={j ? '#c2410c' : '#1d2b44'}
                strokeWidth="1.1"
                vectorEffect="non-scaling-stroke"
                points={s.punkte.map((p, i) => `${((i / Math.max(1, s.punkte.length - 1)) * B).toFixed(1)},${(H - 3 - p * (H - 8)).toFixed(1)}`).join(' ')}
              />
            ))}
          </svg>
        ) : (
          <span className="nb-leise">{v && 'fehler' in v ? v.fehler : vorschau ? t('Vorschau wird geladen …') : t('ohne Vorschau')}</span>
        )}
      </div>
      <div className="nb-fuss">{gut ? `${gut.kopf ? gut.kopf + ' · ' : ''}${gut.links} … ${gut.rechts}` : ''}{gut ? ' · ' : ''}{t('Doppelklick öffnet')}</div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Objekte

// Text zum Bearbeiten an Ort und Stelle; formatierbar (rich): Text und Zettel mit der Formatleiste (13.11.2026)
type Fertig = (id: string, feld: string, text: string, el: HTMLElement, weiter: Element | null, html?: string) => void
function Feld(p: { an: boolean; fokus: boolean; wert: string; html?: string; rich?: boolean; feld: string; id: string; className?: string; platzhalter?: string; einzeilig?: boolean; fertig: Fertig }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!p.an || !p.fokus || !el) return
    // erst nach dem Klick, der das Feld angelegt hat (sonst nimmt die Fläche den Fokus gleich wieder)
    const bild = requestAnimationFrame(() => {
      el.focus()
      const s = window.getSelection()
      let r: Range | null = null
      if (caretZiel) {
        const c = document.caretRangeFromPoint?.(caretZiel.x, caretZiel.y)
        if (c && el.contains(c.startContainer)) r = c
        caretZiel = null
      }
      if (!r) {
        r = document.createRange()
        r.selectNodeContents(el)
        if (p.wert) r.collapse(false)
      }
      s?.removeAllRanges()
      s?.addRange(r)
    })
    return () => cancelAnimationFrame(bild)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.an, p.fokus])
  const gemeinsam = {
    ref,
    className: 'nb-feld' + (p.className ? ' ' + p.className : '') + (!p.wert ? ' nb-ohne-text' : ''),
    'data-feld': p.feld,
    'data-platzhalter': p.platzhalter,
    suppressContentEditableWarning: true,
    spellCheck: p.an,
    onBlur: (e: RFocusEvent<HTMLDivElement>) => p.fertig(p.id, p.feld, e.currentTarget.innerText.replace(/\n$/, ''), e.currentTarget, e.relatedTarget as Element | null, p.rich ? saubereHtml(e.currentTarget.innerHTML) : undefined),
    onKeyDown: (e: RKeyboardEvent<HTMLDivElement>) => {
      e.stopPropagation()
      if (e.key === 'Escape' || (p.einzeilig && e.key === 'Enter')) {
        e.preventDefault()
        e.currentTarget.blur()
      }
    }
  }
  if (p.rich)
    return (
      <div
        {...gemeinsam}
        contentEditable={p.an ? 'true' : false}
        // Einfügen nur als Text (keine fremden Formate aus Word oder dem Browser)
        onPaste={(e) => {
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }}
        dangerouslySetInnerHTML={{ __html: p.html ? saubereHtml(p.html) : alsHtmlText(p.wert) }}
      />
    )
  return (
    <div {...gemeinsam} contentEditable={p.an ? 'plaintext-only' : false}>
      {p.wert}
    </div>
  )
}

const ECKEN = ['nw', 'ne', 'sw', 'se'] as const
function Griffe({ k, drehen }: { k: number; drehen?: boolean }) {
  return (
    <>
      {ECKEN.map((e) => (
        <span key={e} className={'nb-griff ' + e} data-griff={e} style={{ transform: `scale(${1 / k})` }} />
      ))}
      {drehen && (
        <span className="nb-griff drehen" data-griff="drehen" style={{ top: -26 / k, transform: `scale(${1 / k})` }} title={t('Drehen (Umschalt: in 15°-Schritten)')}>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 12a8 8 0 1 1-2.4-5.7 M20.5 3.5v5h-5" />
          </svg>
        </span>
      )}
    </>
  )
}
// schwarze Marken beim Zuschneiden wie in PowerPoint: Ecken als Winkel, Kanten als Balken
const SCHNITT = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const
function SchnittMarken({ k }: { k: number }) {
  return (
    <>
      {SCHNITT.map((e) => (
        <span key={e} className={'nb-schnitt-marke ' + e} data-schnitt={e} style={{ '--s': 1 / k } as CSSProperties} />
      ))}
    </>
  )
}

type ObjektProps = {
  o: NbObjekt
  alle?: NbObjekt[] // nur für Pfeile an Objekten
  k: number
  gewaehlt: boolean
  griffe: boolean
  bearbeitet: boolean
  entwurf?: boolean
  stand?: number
  schneiden?: boolean
  fertig: Fertig
}

const Objekt = memo(function Objekt(p: ObjektProps) {
  const { o, k, bearbeitet } = p
  const kl = 'nb-o nb-' + o.art + (p.gewaehlt ? ' gewaehlt' : '') + (p.entwurf ? ' entwurf' : '') + (bearbeitet ? ' bearbeitet' : '')
  const g = p.griffe && !p.entwurf ? <Griffe k={k} drehen={DREHBAR.has(o.art)} /> : null
  const feld = (name: string, wert: string, extra: { className?: string; platzhalter?: string; einzeilig?: boolean; fokus?: boolean; rich?: boolean; html?: string } = {}) => (
    <Feld an={bearbeitet} fokus={extra.fokus ?? true} wert={wert} html={extra.html} rich={extra.rich} feld={name} id={o.id} className={extra.className} platzhalter={extra.platzhalter} einzeilig={extra.einzeilig} fertig={p.fertig} />
  )

  if (o.art === 'strich') {
    const kb = umPunkte(o.punkte, o.breite / 2 + 2)
    const d = glatt(o.punkte)
    return (
      <div className={kl + (o.marker ? ' marker' : '')} data-id={o.id} style={{ left: kb.x, top: kb.y, width: kb.b, height: kb.h }}>
        <svg width={kb.b} height={kb.h} viewBox={`${kb.x} ${kb.y} ${kb.b} ${kb.h}`}>
          <path d={d} fill="none" stroke={o.farbe} strokeWidth={o.breite} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={o.marker ? 0.42 : 1} />
          {!p.entwurf && <path d={d} className="nb-treffer" data-id={o.id} strokeWidth={Math.max(12 / k, o.breite + 6)} />}
        </svg>
      </div>
    )
  }
  if (o.art === 'pfeil') {
    const pk = (o.von || o.nach) && p.alle ? andocken(o, p.alle) : o.punkte
    const [x1, y1, x2, y2] = pk
    const B = o.breite ?? 2.2
    const L = r1(10 + B * 1.4) // Spitze wächst mit der Linie
    const kb = umPunkte(pk, Math.max(16, L + B))
    const w = Math.atan2(y2 - y1, x2 - x1)
    const s = 0.42
    const kopf = (xa: number, ya: number, wa: number) => [xa, ya, xa - L * Math.cos(wa - s), ya - L * Math.sin(wa - s), xa - L * Math.cos(wa + s), ya - L * Math.sin(wa + s)].map(r1).join(' ')
    const lang = Math.hypot(x2 - x1, y2 - y1) > L * (o.spitze === 'beide' ? 2 : 1)
    const vorn = lang && o.spitze !== 'keine'
    const hinten = lang && o.spitze === 'beide'
    return (
      <div className={kl} data-id={o.id} style={{ left: kb.x, top: kb.y, width: kb.b, height: kb.h }}>
        <svg width={kb.b} height={kb.h} viewBox={`${kb.x} ${kb.y} ${kb.b} ${kb.h}`}>
          <line
            x1={hinten ? x1 + L * 0.7 * Math.cos(w) : x1}
            y1={hinten ? y1 + L * 0.7 * Math.sin(w) : y1}
            x2={vorn ? x2 - L * 0.7 * Math.cos(w) : x2}
            y2={vorn ? y2 - L * 0.7 * Math.sin(w) : y2}
            stroke={o.farbe}
            strokeWidth={B}
            strokeLinecap="round"
            strokeDasharray={strichMuster(o.strichart, B)}
          />
          {vorn && <polygon points={kopf(x2, y2, w)} fill={o.farbe} />}
          {hinten && <polygon points={kopf(x1, y1, w + Math.PI)} fill={o.farbe} />}
          {!p.entwurf && <line x1={x1} y1={y1} x2={x2} y2={y2} className="nb-treffer" data-id={o.id} strokeWidth={Math.max(12 / k, 10, B + 6)} />}
        </svg>
        {(o.text || bearbeitet) && (
          <div className="nb-pfeil-text" style={{ left: (x1 + x2) / 2 - kb.x, top: (y1 + y2) / 2 - kb.y, color: o.farbe }}>
            {feld('text', o.text ?? '', { einzeilig: true, platzhalter: t('Beschriftung') })}
          </div>
        )}
      </div>
    )
  }
  const stil: CSSProperties = { left: o.x, top: o.y, width: o.b, height: o.h, ...(o.drehung ? { transform: `rotate(${o.drehung}deg)` } : {}) }
  switch (o.art) {
    case 'text':
      return (
        <div className={kl} data-id={o.id} style={{ ...stil, height: 'auto', minHeight: o.h, color: o.farbe, fontSize: o.groesse ?? 18 }}>
          {feld('text', o.text, { platzhalter: t('Text'), rich: true, html: o.html })}
          {g}
        </div>
      )
    case 'notiz':
      return (
        <div className={kl} data-id={o.id} style={{ ...stil, height: 'auto', minHeight: o.h, background: o.farbe ?? NOTIZ_FARBE, ...(o.groesse ? { fontSize: o.groesse } : {}) }}>
          {feld('text', o.text, { platzhalter: t('Notiz'), rich: true, html: o.html })}
          {g}
        </div>
      )
    case 'claude':
      return (
        <div className={kl} data-id={o.id} style={{ ...stil, height: 'auto', minHeight: o.h }}>
          <div className="nb-claude-kopf">
            <b className="nb-claude-name">Claude</b>
            {o.frage && <span className="nb-claude-frage">{o.frage}</span>}
          </div>
          {/* Antwort als Markdown wie im Chat; zum Bearbeiten (Doppelklick) als Text */}
          {bearbeitet ? feld('text', o.text) : <div className="chat-text nb-claude-text" dangerouslySetInnerHTML={{ __html: chatHtml(o.text) }} />}
          {g}
        </div>
      )
    case 'bild': {
      const a = o.ausschnitt
      const quelle = vaultAdresse(o.datei, p.stand)
      if (!a && !p.schneiden)
        return (
          <div className={kl} data-id={o.id} style={stil}>
            <img src={quelle} alt={o.unterschrift ?? ''} draggable={false} />
            {g}
          </div>
        )
      // zugeschnitten (13.11.2026): das ganze Bild liegt im Kasten, nur der Ausschnitt ist zu sehen; beim Zuschneiden
      // steht der Rest blass daneben wie in PowerPoint
      const q = a ?? OHNE_SCHNITT
      const W = o.b / Math.max(0.04, 1 - q.l - q.r)
      const H = o.h / Math.max(0.04, 1 - q.o - q.u)
      const lage: CSSProperties = { left: -q.l * W, top: -q.o * H, width: W, height: H }
      return (
        <div className={kl + ' geschnitten' + (p.schneiden ? ' schneidet' : '')} data-id={o.id} style={stil}>
          {p.schneiden && <img className="nb-geist" src={quelle} alt="" draggable={false} style={lage} data-schnitt="innen" />}
          <div className="nb-ausschnitt" data-schnitt={p.schneiden ? 'innen' : undefined}>
            <img src={quelle} alt={o.unterschrift ?? ''} draggable={false} style={lage} />
          </div>
          {p.schneiden ? <SchnittMarken k={k} /> : g}
        </div>
      )
    }
    case 'struktur':
      return (
        <div className={kl} data-id={o.id} style={stil} title={o.cdx ? t('Doppelklick öffnet die Struktur in ChemDraw') : undefined}>
          <img src={vaultAdresse(o.datei, p.stand)} alt="" draggable={false} />
          {g}
        </div>
      )
    case 'eintrag':
      return (
        <div className={kl} data-id={o.id} style={stil}>
          <EintragKarte ordner={o.ordner} />
          {g}
        </div>
      )
    case 'messung':
      return (
        <div className={kl} data-id={o.id} style={stil}>
          <MessungKarte o={o} />
          {g}
        </div>
      )
    case 'rahmen':
      return (
        <div className={kl} data-id={o.id} style={{ ...stil, borderColor: o.farbe ?? undefined, ...(o.linie === 'durchgezogen' ? { borderStyle: 'solid' } : {}), ...(o.fuellung ? { background: hell(o.farbe ?? '#a99bd6', 0.88) } : {}) }}>
          <div className={'nb-rahmen-titel' + (!o.titel && !bearbeitet ? ' ohne' : '')} style={{ color: o.farbe ?? undefined }}>
            {feld('titel', o.titel, { einzeilig: true, platzhalter: t('Rahmen') })}
          </div>
          <span className="nb-rahmen-rand nb-rand-oben" />
          <span className="nb-rahmen-rand nb-rand-unten" />
          <span className="nb-rahmen-rand nb-rand-links" />
          <span className="nb-rahmen-rand nb-rand-rechts" />
          {g}
        </div>
      )
    case 'form': {
      const f = o.farbe ?? NB_FARBEN[0]
      const s = Math.max(1, o.b)
      const h = Math.max(1, o.h)
      const { d, offen } = formPfad((NB_FORMEN as readonly string[]).includes(o.form) ? o.form : 'rechteck', s, h)
      const B = o.breite ?? 2
      const fuellung = offen || !o.fuellung ? 'none' : o.fuellung === 'voll' ? f : hell(f)
      return (
        <div className={kl} data-id={o.id} style={stil}>
          <svg width={s} height={h} viewBox={`0 0 ${s} ${h}`}>
            <path d={d} fill={fuellung} stroke={f} strokeWidth={B} strokeDasharray={strichMuster(o.strichart, B)} strokeLinecap={offen || o.strichart === 'gepunktet' ? 'round' : 'butt'} strokeLinejoin="round" />
            {!p.entwurf && <path d={d} className={'nb-treffer' + (fuellung !== 'none' ? ' gefuellt' : '')} data-id={o.id} strokeWidth={Math.max(12 / k, 10, B + 6)} />}
          </svg>
          {g}
        </div>
      )
    }
    case 'reaktion': {
      const f = o.farbe ?? NB_FARBEN[0]
      return (
        <div className={kl} data-id={o.id} style={{ ...stil, color: f }}>
          {feld('ueber', o.ueber, { className: 'nb-reaktion-ueber', einzeilig: true, platzhalter: t('Reagenzien') })}
          <svg className="nb-reaktion-pfeil" width={o.b} height="14" viewBox={`0 0 ${Math.max(20, o.b)} 14`} preserveAspectRatio="none">
            <line x1="0" y1="7" x2={Math.max(20, o.b) - 9} y2="7" stroke={f} strokeWidth="2" />
            <polygon points={`${Math.max(20, o.b)},7 ${Math.max(20, o.b) - 13},1.5 ${Math.max(20, o.b) - 13},12.5`} fill={f} />
          </svg>
          {feld('unter', o.unter, { className: 'nb-reaktion-unter', einzeilig: true, platzhalter: t('Bedingungen'), fokus: false })}
          {g}
        </div>
      )
    }
  }
})

// ---------------------------------------------------------------------------------------------------------------
// Sinnbilder der Werkzeuge (24 × 24, Linien)

function Sinnbild({ d, gestrichelt }: { d: string; gestrichelt?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={gestrichelt ? '3 2.6' : undefined} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
const WERKZEUGE: { id: Werkzeug | 'struktur' | 'eintrag' | 'bild' | 'messung'; name: string; taste?: string; d: string; gestrichelt?: boolean; gruppe: number }[] = [
  { id: 'waehlen', name: 'Wählen', taste: 'V', d: 'M6 3l12 9.5-5.6.9 3.2 6.4-2.4 1.2-3.2-6.4L6 18.5z', gruppe: 0 },
  { id: 'hand', name: 'Hand', taste: 'H', d: 'M8 12.5V5.8a1.4 1.4 0 0 1 2.8 0V11M10.8 10.5V4.4a1.4 1.4 0 0 1 2.8 0v6.1M13.6 10.6V5.6a1.4 1.4 0 0 1 2.8 0v7.8c0 4-2.4 7.1-6.3 7.1-2.6 0-4.4-1.4-5.5-3.5L3 13.6a1.4 1.4 0 0 1 2.4-1.4L8 15', gruppe: 0 },
  { id: 'stift', name: 'Stift', taste: 'P', d: 'M4 20l1-4.6L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.6 19z M14 6.6l3.4 3.4', gruppe: 1 },
  { id: 'marker', name: 'Marker', taste: 'M', d: 'M4 21h9 M9.5 15.5l-3 3 1 1.5h3l1.5-1.5 M9.5 15.5l8-11 3.5 2.7-7.5 11.3z', gruppe: 1 },
  { id: 'radierer', name: 'Radierer', taste: 'E', d: 'M8 20h12 M4.6 14.6l8.6-9.3a2 2 0 0 1 2.9 0l3.2 3.2a2 2 0 0 1 0 2.8L11.9 20H8.6z M9 10.5l5.3 5.3', gruppe: 1 },
  { id: 'text', name: 'Text', taste: 'T', d: 'M5 7V4.5h14V7 M12 4.5v15 M9 19.5h6', gruppe: 2 },
  { id: 'notiz', name: 'Notiz', taste: 'N', d: 'M4.5 4.5h15v9.5l-5.5 5.5H4.5z M14 19.5V14h5.5', gruppe: 2 },
  { id: 'pfeil', name: 'Pfeil', taste: 'A', d: 'M5 19L19 5 M10 5h9v9', gruppe: 2 },
  { id: 'form', name: 'Form', taste: 'R', d: 'M4 6h16v12H4z', gruppe: 2 },
  { id: 'rahmen', name: 'Rahmen', taste: 'F', d: 'M3.5 5.5h17v13h-17z', gestrichelt: true, gruppe: 2 },
  { id: 'struktur', name: 'Struktur', taste: 'S', d: 'M12 3.2l7.6 4.4v8.8L12 20.8l-7.6-4.4V7.6z M12 7.4l3.8 2.2', gruppe: 3 },
  { id: 'reaktion', name: 'Reaktion', taste: 'K', d: 'M3 13h16 M15.5 9.5L19 13l-3.5 3.5 M6 8.5h8', gruppe: 3 },
  { id: 'eintrag', name: 'Eintrag', d: 'M4.5 4.5h15v15h-15z M4.5 9h15 M8 13h8 M8 16h5', gruppe: 3 },
  { id: 'bild', name: 'Bild', d: 'M4 5h16v14H4z M4 16l4.5-4.5 4 4 2.5-2.5 5 5 M15.5 9.2h.01', gruppe: 3 },
  { id: 'messung', name: 'Messung', d: 'M3 18h3.2l1.8-8 2.2 11L12.6 4l2.2 13.4 1.6-5.4H21', gruppe: 3 }
]

// ---------------------------------------------------------------------------------------------------------------
// Fläche

type Zug =
  | { art: 'schieben'; sx: number; sy: number; ax: number; ay: number }
  | { art: 'bewegen'; sx: number; sy: number; wx: number; wy: number; vorher: NbObjekt[]; ids: Set<string>; bewegt: boolean }
  | { art: 'groesse'; id: string; ecke: string; vorher: NbObjekt[]; start: Kasten & { d: number }; wx: number; wy: number }
  | { art: 'drehen'; id: string; vorher: NbObjekt[]; cx: number; cy: number; bewegt: boolean }
  | { art: 'gruppeGroesse'; ids: Set<string>; ecke: string; vorher: NbObjekt[]; start: Kasten; bewegt: boolean }
  | { art: 'gruppeDrehen'; ids: Set<string>; vorher: NbObjekt[]; cx: number; cy: number; a0: number; bewegt: boolean }
  | { art: 'schnitt'; id: string; griff: string; vorher: NbObjekt[]; start: SchnittStart; wx: number; wy: number }
  | { art: 'wahl'; wx: number; wy: number; dazu: string[] }
  | { art: 'zeichnen' }
  | { art: 'radieren'; vorher: NbObjekt[]; weg: Set<string> }
  | { art: 'aufziehen'; wx: number; wy: number; id: string; von?: string; was: 'pfeil' | 'form' | 'rahmen' | 'reaktion'; spitze?: 'keine' | 'beide' }

type Dialog =
  | { art: 'struktur' }
  | { art: 'stoffe' }
  | { art: 'eintrag'; verbinde?: string }
  | { art: 'messung' }
  | { art: 'claude'; ids: string[] }
  | { art: 'zeichner'; ersetze?: string; anfang?: string } // ersetze: Struktur auf der Seite, die neu gezeichnet wird

type Props = {
  name: string
  nurLesen: boolean
  projekte: string[]
  farbeVon: (projekt: string) => string
  liste: EintragKurz[]
  aktuelleNr: string | null
  oeffneEintrag: (ordner: string) => void
}

export function Notizbuch(props: Props) {
  const { name, nurLesen } = props
  const [nb, setNb] = useState<NbDaten | null>(null)
  const nbRef = useRef<NbDaten | null>(null)
  // Fassung der Datei, von der diese Seite ausgeht, und ihre Prüfsumme: Änderungen von außen (Claude zeichnet, der
  // andere Rechner) werden damit zusammengeführt statt überschrieben (16.11.2026)
  const basisRef = useRef<NbDaten | null>(null)
  const standRef = useRef<string | null>(null)
  nbRef.current = nb
  const objekte = useMemo(() => nb?.objekte ?? [], [nb])
  const [fehler, setFehler] = useState('')
  const [hinweis, setHinweis] = useState('')
  const [gespeichertUm, setGespeichertUm] = useState('')
  const [ansicht, setAnsicht] = useState<Ansicht>({ k: 1, x: 0, y: 0 })
  const ansichtRef = useRef(ansicht)
  ansichtRef.current = ansicht
  const [groesse, setGroesse] = useState({ b: 800, h: 600 })
  const [werkzeug, setWerkzeug] = useState<Werkzeug>('waehlen')
  const [farbe, setFarbe] = useState(NB_FARBEN[0])
  const [form, setForm] = useState<FormWahl>('rechteck')
  const [schnitt, setSchnitt] = useState<{ id: string; vorher: NbObjekt[] } | null>(null)
  const [radierOrt, setRadierOrt] = useState<{ x: number; y: number } | null>(null)
  const [formatStand, setFormatStand] = useState({ groesse: 0, fett: false, kursiv: false, unter: false, durch: false, hoch: false, tief: false })
  const menueRef = useRef<HTMLDivElement>(null)
  const [auswahl, setAuswahl] = useState<string[]>([])
  const [bearbeite, setBearbeite] = useState<string | null>(null)
  const [entwurf, setEntwurfState] = useState<NbObjekt | null>(null)
  const entwurfRef = useRef<NbObjekt | null>(null)
  const setEntwurf = (o: NbObjekt | null) => {
    entwurfRef.current = o
    setEntwurfState(o)
  }
  const [wahlRahmen, setWahlRahmenState] = useState<Kasten | null>(null)
  const wahlRef = useRef<Kasten | null>(null)
  const setWahlRahmen = (k: Kasten | null) => {
    wahlRef.current = k
    setWahlRahmenState(k)
  }
  const [menue, setMenue] = useState<{ x: number; y: number; wx: number; wy: number } | null>(null)
  const [exportOffen, setExportOffen] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [bildStand, setBildStand] = useState<Record<string, number>>({})
  const [leertaste, setLeertaste] = useState(false)
  const leertasteRef = useRef(false)
  leertasteRef.current = leertaste
  const [laeuft, setLaeuft] = useState('')
  const flaeche = useRef<HTMLDivElement>(null)
  const welt = useRef<HTMLDivElement>(null)
  const dateiWahl = useRef<HTMLInputElement>(null)
  const zug = useRef<Zug | null>(null)
  const maus = useRef<{ wx: number; wy: number } | null>(null)
  const undo = useRef<NbObjekt[][]>([])
  const redo = useRef<NbObjekt[][]>([])
  const geaendert = useRef(false)
  const speicherUhr = useRef<number | null>(null)
  const frisch = useRef<{ id: string; vorher: NbObjekt[] } | null>(null) // neues Textfeld: leer wieder weg, ohne Schritt zum Rückgängigmachen
  const geoeffnet = useRef(new Map<string, number>()) // Strukturen in ChemDraw geöffnet: Bild → Zeit der Datei beim Öffnen
  // neue Strukturen, die gerade in ChemDraw gezeichnet werden: kommen nach dem Speichern auf die Seite
  const wartend = useRef<{ bild: string; cdx: string; seit: number; wx: number; wy: number }[]>([])
  const wartendFertig = useRef<(w: { cdx: string; wx: number; wy: number }, bild: string) => Promise<void>>(async () => undefined)
  const hinweisUhr = useRef<number | null>(null)

  const zeigeHinweis = (text: string) => {
    setHinweis(text)
    if (hinweisUhr.current) clearTimeout(hinweisUhr.current)
    hinweisUhr.current = window.setTimeout(() => setHinweis(''), 4500)
  }

  // ---- Laden und Speichern
  const speichern = useCallback(async () => {
    if (speicherUhr.current) {
      clearTimeout(speicherUhr.current)
      speicherUhr.current = null
    }
    const daten = nbRef.current
    if (!geaendert.current || !daten || nurLesen) return
    geaendert.current = false
    let geschrieben = daten
    let r = await api.notizbuch.schreibe(name, daten, standRef.current ?? undefined)
    // inzwischen anders in der Datei (Claude, der andere Rechner): zusammenführen und das Ergebnis schreiben
    for (let i = 0; i < 3 && 'konflikt' in r; i++) {
      if (!uebernimmFremd(r.nb, r.stand)) return // hier nichts, was nicht schon in der Datei steht
      const jetzt = nbRef.current
      if (!jetzt) return
      geschrieben = jetzt
      r = await api.notizbuch.schreibe(name, jetzt, standRef.current ?? undefined)
    }
    if ('konflikt' in r) {
      geaendert.current = true
      setFehler(t('Nicht gespeichert: die Seite wird gerade auch anderswo geändert.'))
    } else if ('fehler' in r) {
      geaendert.current = true
      setFehler(t('Nicht gespeichert: {grund}', { grund: r.fehler }))
    } else {
      basisRef.current = geschrieben
      standRef.current = r.stand
      setFehler('')
      setGespeichertUm(uhrzeit())
      melde({ gespeichert: Date.now() })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, nurLesen])

  useEffect(() => {
    kanal.speichern = speichern
    return () => {
      if (kanal.speichern === speichern) kanal.speichern = null
      void speichern()
    }
  }, [speichern])

  const setzeNb = (n: NbDaten) => {
    nbRef.current = n
    setNb(n)
    geaendert.current = true
    if (speicherUhr.current) clearTimeout(speicherUhr.current)
    speicherUhr.current = window.setTimeout(() => void speichern(), 800)
  }
  // neue Objekte; vorher: Stand für Rückgängig (ohne: Zwischenschritt beim Ziehen)
  const setzeObjekte = (neu: NbObjekt[], vorher?: NbObjekt[]) => {
    const alt = nbRef.current
    if (!alt) return
    if (vorher) {
      undo.current.push(vorher)
      if (undo.current.length > 200) undo.current.shift()
      redo.current = []
    }
    setzeNb({ ...alt, objekte: neu })
  }
  const merke = (vorher: NbObjekt[]) => {
    undo.current.push(vorher)
    if (undo.current.length > 200) undo.current.shift()
    redo.current = []
  }
  const aendere = (f: (l: NbObjekt[]) => NbObjekt[]) => {
    const l = nbRef.current?.objekte ?? []
    const neu = f(l)
    if (neu !== l) setzeObjekte(neu, l)
  }

  useEffect(() => {
    let ab = false
    void api.notizbuch.lies(name).then((r) => {
      if (ab) return
      if ('fehler' in r) return setFehler(r.fehler)
      const { stand, ...daten } = r
      nbRef.current = daten
      basisRef.current = daten
      standRef.current = stand
      setNb(daten)
      requestAnimationFrame(() => zeigeKasten(gesamtKasten(daten.objekte)))
    })
    return () => {
      ab = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  // Fassung von außen übernehmen: mit dem zusammenführen, was hier inzwischen geändert wurde (shared/notizbuch.ts);
  // Strg+Z nimmt die fremde Änderung zurück. true: hier gibt es noch etwas, das in die Datei muss.
  function uebernimmFremd(fremdRoh: NbDaten & { stand?: string }, stand: string): boolean {
    const { stand: _s, ...fremd } = fremdRoh
    const lokal = nbRef.current
    const basis = basisRef.current
    basisRef.current = fremd
    standRef.current = stand
    const neu = lokal && basis ? fuehreZusammen(basis, lokal, fremd) : fremd
    if (!lokal || !gleicheObjekte(neu, lokal)) {
      if (lokal) merke(lokal.objekte)
      nbRef.current = neu
      setNb(neu)
    }
    return !gleicheObjekte(neu, fremd)
  }
  // die Datei der Seite wurde von außen geändert (Meldung aus dem Hauptprozess): nachladen
  const ladeNach = async () => {
    const r = await api.notizbuch.lies(name)
    if ('fehler' in r || r.stand === standRef.current) return
    if (uebernimmFremd(r, r.stand)) {
      geaendert.current = true
      if (speicherUhr.current) clearTimeout(speicherUhr.current)
      speicherUhr.current = window.setTimeout(() => void speichern(), 300)
    } else if (!speicherUhr.current) geaendert.current = false
  }
  const ladeNachRef = useRef(ladeNach)
  ladeNachRef.current = ladeNach
  useEffect(() => api.notizbuch.beiAenderung?.((n) => n === name && void ladeNachRef.current()), [name])

  useEffect(() => melde({ objekte }), [objekte])
  useEffect(() => () => melde({ objekte: [] }), [])

  // Projekt (Farbe in der Liste) aus der Liste links
  useEffect(() => {
    kanal.projekt = (p: string) => {
      const n = nbRef.current
      if (!n) return
      const { projekt: _alt, ...rest } = n
      setzeNb(p ? { ...rest, projekt: p } : rest)
      void speichern()
    }
    return () => {
      kanal.projekt = null
    }
  })

  // Text, Notizen und Antworten wachsen mit ihrem Inhalt: die Höhe im Modell nachziehen (für Obsidian und den Export)
  useLayoutEffect(() => {
    const w = welt.current
    if (!w || !nb) return
    const fix = new Map<string, number>()
    for (const el of w.querySelectorAll<HTMLElement>('.nb-o.nb-text, .nb-o.nb-notiz, .nb-o.nb-claude')) {
      const id = el.dataset.id
      if (!id || id === bearbeite || el.classList.contains('entwurf')) continue
      const o = nb.objekte.find((x) => x.id === id)
      if (o && hatKasten(o) && el.offsetHeight > o.h + 1) fix.set(id, el.offsetHeight)
    }
    if (fix.size) setzeNb({ ...nb, objekte: nb.objekte.map((o) => (fix.has(o.id) && hatKasten(o) ? { ...o, h: fix.get(o.id)! } : o)) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nb, bearbeite])

  // Größe der Fläche (Übersichtskarte, Alles zeigen)
  useEffect(() => {
    const el = flaeche.current
    if (!el) return
    const ro = new ResizeObserver(() => setGroesse({ b: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [nb !== null])

  // ---- Ansicht
  const weltPunkt = (cx: number, cy: number) => {
    const r = flaeche.current!.getBoundingClientRect()
    const a = ansichtRef.current
    return { wx: (cx - r.left - a.x) / a.k, wy: (cy - r.top - a.y) / a.k }
  }
  const mitte = () => {
    const el = flaeche.current
    const a = ansichtRef.current
    return el ? { wx: (el.clientWidth / 2 - a.x) / a.k, wy: (el.clientHeight / 2 - 40 - a.y) / a.k } : { wx: 0, wy: 0 }
  }
  const zoomUm = (f: number, sx?: number, sy?: number) => {
    const el = flaeche.current
    if (!el) return
    const mx = sx ?? el.clientWidth / 2
    const my = sy ?? el.clientHeight / 2
    setAnsicht((a) => {
      const k = klemme(a.k * f)
      return { k, x: mx - ((mx - a.x) * k) / a.k, y: my - ((my - a.y) * k) / a.k }
    })
  }
  const zeigeKasten = (kb: Kasten | null, maxK = 1) => {
    const el = flaeche.current
    if (!el) return
    if (!kb) return setAnsicht({ k: 1, x: 60, y: 50 })
    const B = el.clientWidth
    const H = el.clientHeight - 80 // unten die Werkzeugleiste
    const k = klemme(Math.min(maxK, (B - 120) / Math.max(kb.b, 1), (H - 80) / Math.max(kb.h, 1)))
    setAnsicht({ k, x: (B - kb.b * k) / 2 - kb.x * k, y: Math.max(30, (H - kb.h * k) / 2) - kb.y * k })
  }
  const zeigeAlles = () => zeigeKasten(gesamtKasten(nbRef.current?.objekte ?? []))

  useEffect(() => {
    kanal.springe = (id: string) => {
      const o = nbRef.current?.objekte.find((x) => x.id === id)
      if (!o) return
      const kb = kasten(o)
      zeigeKasten({ x: kb.x - 40, y: kb.y - 40, b: kb.b + 80, h: kb.h + 80 }, 1.2)
      setAuswahl([id])
    }
    return () => {
      kanal.springe = null
    }
  })

  // Mausrad: Zoom zur Maus hin (wie im Stammbaum)
  useEffect(() => {
    const el = flaeche.current
    if (!el) return
    const rad = (e: WheelEvent) => {
      if ((e.target as Element).closest('.nb-schwebe')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomUm(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', rad, { passive: false })
    return () => el.removeEventListener('wheel', rad)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nb !== null])

  // ---- Objekte anlegen
  const fuegeHinzu = (o: NbObjekt | NbObjekt[], waehlen = true) => {
    const neu = Array.isArray(o) ? o : [o]
    aendere((l) => [...l, ...neu])
    if (waehlen) setAuswahl(neu.map((x) => x.id))
  }
  // Bilder, deren Kasten nicht zum Bild passt (bis 0.91.0 konnte Claude Breite und Höhe frei angeben): das Bild stand
  // dann mit weißen Streifen im Kasten (Rückmeldung vom 17.11.2026: „künstlicher Rand“). Der Kasten schrumpft auf das
  // Seitenverhältnis des Bilds; das Bild selbst bleibt, wo und wie groß es war. Je Bild einmal, Strg+Z nimmt es zurück.
  const angepasst = useRef(new Set<string>())
  const bildKaesten = objekte.map((o) => (o.art === 'bild' && !o.ausschnitt ? `${o.id}:${o.b}x${o.h}` : '')).filter(Boolean).join(' ')
  useEffect(() => {
    if (nurLesen || !bildKaesten) return
    let aktuell = true
    void (async () => {
      const neu = new Map<string, { x: number; y: number; b: number; h: number }>()
      for (const o of nbRef.current?.objekte ?? []) {
        if (o.art !== 'bild' || o.ausschnitt || angepasst.current.has(o.id) || !(o.b > 0) || !(o.h > 0)) continue
        const g = await naturGroesse(o.datei)
        if (!g) continue
        angepasst.current.add(o.id)
        const f = Math.min(o.b / g.b, o.h / g.h)
        const b = g.b * f
        const h = g.h * f
        // unter 2 % sieht man nichts (Rundung beim Anlegen)
        if ((o.b - b) / o.b < 0.02 && (o.h - h) / o.h < 0.02) continue
        neu.set(o.id, { x: r1(o.x + (o.b - b) / 2), y: r1(o.y + (o.h - h) / 2), b: r1(b), h: r1(h) })
      }
      const l = nbRef.current?.objekte
      if (!aktuell || !neu.size || !l) return
      setzeObjekte(l.map((o) => (neu.has(o.id) ? { ...o, ...neu.get(o.id)! } : o)), l)
    })()
    return () => {
      aktuell = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bildKaesten, nurLesen])
  const tinte = () => (farbe === NB_FARBEN[4] ? NB_FARBEN[0] : farbe)
  const neuerText = (wx: number, wy: number, text?: string) => {
    if (text !== undefined) {
      const zeilen = text.split(/\r?\n/)
      const b = Math.min(560, Math.max(160, Math.max(...zeilen.map((z) => z.length)) * 8.6 + 16))
      return fuegeHinzu({ id: neueId(), art: 'text', x: r1(wx), y: r1(wy), b: Math.round(b), h: Math.round(zeilen.length * 22 + 12), text, farbe: tinte(), groesse: 16 })
    }
    const o: NbObjekt = { id: neueId(), art: 'text', x: r1(wx), y: r1(wy - 14), b: 260, h: 30, text: '', farbe: tinte(), groesse: 18 }
    const l = nbRef.current?.objekte ?? []
    frisch.current = { id: o.id, vorher: l }
    setzeObjekte([...l, o])
    setAuswahl([o.id])
    setBearbeite(o.id)
    setWerkzeug('waehlen')
  }
  const neueNotiz = (wx: number, wy: number) => {
    const o: NbObjekt = { id: neueId(), art: 'notiz', x: r1(wx - 100), y: r1(wy - 60), b: 200, h: 130, text: '', farbe: PASTELL[farbe] ?? NOTIZ_FARBE }
    const l = nbRef.current?.objekte ?? []
    frisch.current = { id: o.id, vorher: l }
    setzeObjekte([...l, o])
    setAuswahl([o.id])
    setBearbeite(o.id)
    setWerkzeug('waehlen')
  }

  // Textfeld fertig: Text übernehmen, Höhe nachziehen; ein leeres neues Textfeld verschwindet wieder
  const feldFertig = useCallback((id: string, feld: string, text: string, el: HTMLElement, weiter: Element | null, html?: string) => {
    const l = nbRef.current?.objekte ?? []
    const o = l.find((x) => x.id === id)
    if (!o) return
    const huelle = el.closest('.nb-o') as HTMLElement | null
    const bleibt = !!(weiter && huelle?.contains(weiter))
    if (!bleibt) setBearbeite((b) => (b === id ? null : b))
    const f = frisch.current?.id === id ? frisch.current : null
    if (!bleibt && f) frisch.current = null
    if (!bleibt && (o.art === 'text' || o.art === 'notiz') && !text.trim()) {
      if (f) setzeObjekte(f.vorher)
      else setzeObjekte(l.filter((x) => x.id !== id), l)
      setAuswahl((a) => a.filter((x) => x !== id))
      return
    }
    let neu: NbObjekt = o
    if ((o as Record<string, unknown>)[feld] !== text) neu = { ...o, [feld]: text } as NbObjekt
    // formatierter Text: html nur, wenn wirklich etwas formatiert ist
    if (html !== undefined && (neu.art === 'text' || neu.art === 'notiz')) {
      const h = mitFormat(html) ? html : undefined
      if (h !== neu.html) {
        const { html: _alt, ...rest } = neu
        neu = (h ? { ...rest, html: h } : rest) as NbObjekt
      }
    }
    if ((neu.art === 'text' || neu.art === 'notiz' || neu.art === 'claude') && huelle && huelle.offsetHeight > neu.h + 1) neu = { ...neu, h: huelle.offsetHeight }
    if (neu !== o) setzeObjekte(l.map((x) => (x.id === id ? neu : x)), f ? f.vorher : l)
    else if (f) merke(f.vorher)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Objekt unter der Maus, alle Arten. Der Doppelklick kommt wegen setPointerCapture an der Fläche an, nicht am Objekt
  // (deshalb ging der Text eines Zettels per Doppelklick nicht auf, Hinweis vom 13.11.2026)
  const idUnter = (cx: number, cy: number): string | undefined => {
    for (const el of document.elementsFromPoint(cx, cy)) {
      const h = (el as HTMLElement).closest?.('[data-id]') as HTMLElement | null
      if (!h || h.classList.contains('entwurf') || !welt.current?.contains(h)) continue
      return h.dataset.id
    }
    return undefined
  }

  // Objekt unter der Maus (ohne Striche und Pfeile, ohne das gerade gezeichnete und ohne ausnahme)
  const objektUnter = (cx: number, cy: number, ausnahme?: string): string | undefined => {
    for (const el of document.elementsFromPoint(cx, cy)) {
      const h = (el as HTMLElement).closest?.('[data-id]') as HTMLElement | null
      if (!h || h.classList.contains('entwurf') || !welt.current?.contains(h)) continue
      const id = h.dataset.id
      const o = nbRef.current?.objekte.find((x) => x.id === id)
      if (o && hatKasten(o) && o.id !== ausnahme) return o.id
    }
    return undefined
  }

  // Auswahl samt Inhalt der gewählten Rahmen (Rahmen nehmen mit, was ganz in ihnen liegt)
  const mitInhalt = (ids: string[], l: NbObjekt[]): Set<string> => {
    const s = new Set(ids)
    for (const o of l) {
      if (o.art !== 'rahmen' || !s.has(o.id)) continue
      for (const x of l) if (x.id !== o.id && innen(kasten(x), o)) s.add(x.id)
    }
    return s
  }

  const entwurfFuer = (z: Extract<Zug, { art: 'aufziehen' }>, x2: number, y2: number, nach?: string, gerade?: boolean): NbObjekt => {
    if (gerade && z.was === 'pfeil') {
      // Umschalt: in 45°-Schritten
      const w = Math.round(Math.atan2(y2 - z.wy, x2 - z.wx) / (Math.PI / 4)) * (Math.PI / 4)
      const l = Math.hypot(x2 - z.wx, y2 - z.wy)
      x2 = z.wx + l * Math.cos(w)
      y2 = z.wy + l * Math.sin(w)
    }
    if (gerade && z.was === 'form') {
      // Umschalt: Quadrat, Kreis, gleichseitig
      const m = Math.max(Math.abs(x2 - z.wx), Math.abs(y2 - z.wy))
      x2 = z.wx + Math.sign(x2 - z.wx || 1) * m
      y2 = z.wy + Math.sign(y2 - z.wy || 1) * m
    }
    const r = normiert(z.wx, z.wy, x2, y2)
    switch (z.was) {
      case 'pfeil':
        return { id: z.id, art: 'pfeil', punkte: [r1(z.wx), r1(z.wy), r1(x2), r1(y2)], farbe: tinte(), ...(z.von ? { von: z.von } : {}), ...(nach ? { nach } : {}), ...(z.spitze ? { spitze: z.spitze } : {}) }
      case 'form':
        return { id: z.id, art: 'form', form: form as NbForm, ...r, farbe: tinte() }
      case 'rahmen':
        return { id: z.id, art: 'rahmen', ...r, titel: '', ...(farbe !== NB_FARBEN[0] ? { farbe } : {}) }
      case 'reaktion':
        return { id: z.id, art: 'reaktion', x: Math.min(z.wx, x2), y: z.wy - 32, b: Math.max(40, Math.abs(x2 - z.wx)), h: 64, ueber: '', unter: '', farbe: tinte() }
    }
  }

  const radiere = (cx: number, cy: number) => {
    const z = zug.current
    if (z?.art !== 'radieren') return
    const treffer = new Set<string>()
    for (const [dx, dy] of RADIER_PUNKTE) {
      for (const el of document.elementsFromPoint(cx + dx, cy + dy)) {
        const id = (el as HTMLElement).closest?.('[data-id]')?.getAttribute('data-id')
        const o = id ? nbRef.current?.objekte.find((x) => x.id === id) : undefined
        if (o && (o.art === 'strich' || o.art === 'pfeil' || o.art === 'form') && !z.weg.has(o.id)) treffer.add(o.id)
      }
    }
    if (!treffer.size) return
    for (const id of treffer) z.weg.add(id)
    setzeObjekte((nbRef.current?.objekte ?? []).filter((o) => !z.weg.has(o.id)))
  }

  // ---- Zuschneiden (13.11.2026, wie in PowerPoint: Rechtsklick, Zuschneiden, an den schwarzen Marken ziehen)
  const starteSchnitt = (id: string) => {
    setMenue(null)
    setAuswahl([id])
    setSchnitt({ id, vorher: nbRef.current?.objekte ?? [] })
    zeigeHinweis(t('Zuschneiden: an den schwarzen Marken ziehen, das Bild im Ausschnitt verschieben. Enter oder ein Klick daneben beendet.'))
  }
  const beendeSchnitt = () => {
    const sch = schnitt
    if (!sch) return
    setSchnitt(null)
    const vor = sch.vorher.find((o) => o.id === sch.id)
    const nach = nbRef.current?.objekte.find((o) => o.id === sch.id)
    if (vor && nach && JSON.stringify(vor) !== JSON.stringify(nach)) merke(sch.vorher)
  }
  const ganzesBild = (id: string) => {
    setMenue(null)
    aendere((l) =>
      l.map((o) => {
        if (o.id !== id || o.art !== 'bild' || !o.ausschnitt) return o
        return { ...mitAusschnitt(o, OHNE_SCHNITT), ...schnittKasten({ x: o.x, y: o.y, b: o.b, h: o.h, d: o.drehung ?? 0, a: o.ausschnitt }, OHNE_SCHNITT) }
      })
    )
  }

  // ---- Zeiger
  const runter = (e: RPointerEvent<HTMLDivElement>) => {
    if (!nb) return
    setMenue(null)
    setExportOffen(false)
    const ziel = e.target as HTMLElement
    if (ziel.closest('[contenteditable="plaintext-only"], [contenteditable="true"]')) return
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    flaeche.current?.focus({ preventScroll: true })
    const { wx, wy } = weltPunkt(e.clientX, e.clientY)
    const a = ansichtRef.current
    const fang = () => flaeche.current?.setPointerCapture(e.pointerId)
    if (schnitt) {
      const marke = (ziel.closest('[data-schnitt]') as HTMLElement | null)?.dataset.schnitt
      const amBild = (ziel.closest('[data-id]') as HTMLElement | null)?.dataset.id === schnitt.id
      const b = objekte.find((x) => x.id === schnitt.id)
      if (marke && amBild && e.button === 0 && b?.art === 'bild') {
        zug.current = { art: 'schnitt', id: b.id, griff: marke, vorher: objekte, start: { x: b.x, y: b.y, b: b.b, h: b.h, d: b.drehung ?? 0, a: b.ausschnitt ?? OHNE_SCHNITT }, wx, wy }
        fang()
        return
      }
      beendeSchnitt()
    }
    if (e.button === 1 || leertasteRef.current || werkzeug === 'hand') {
      e.preventDefault()
      zug.current = { art: 'schieben', sx: e.clientX, sy: e.clientY, ax: a.x, ay: a.y }
      fang()
      return
    }
    if (e.button !== 0) return
    const id = (ziel.closest('[data-id]') as HTMLElement | null)?.dataset.id
    const o = id ? objekte.find((x) => x.id === id) : undefined
    const w = nurLesen ? 'waehlen' : werkzeug
    if (w === 'waehlen') {
      const griff = (ziel.closest('[data-griff]') as HTMLElement | null)?.dataset.griff // auch auf dem Sinnbild im Drehgriff
      // mehrere gewählt: Griffe am gemeinsamen Kasten vergrößern bzw. drehen alle zusammen (27.11.2026)
      if (griff && auswahl.length > 1 && !nurLesen) {
        const ids = mitInhalt(auswahl, objekte)
        const k0 = gesamtKasten(objekte.filter((x) => ids.has(x.id)))
        if (k0) {
          if (griff === 'drehen') {
            const cx = k0.x + k0.b / 2
            const cy = k0.y + k0.h / 2
            zug.current = { art: 'gruppeDrehen', ids, vorher: objekte, cx, cy, a0: (Math.atan2(wy - cy, wx - cx) * 180) / Math.PI, bewegt: false }
          } else zug.current = { art: 'gruppeGroesse', ids, ecke: griff, vorher: objekte, start: k0, bewegt: false }
          fang()
          return
        }
      }
      if (griff && auswahl.length === 1 && !nurLesen) {
        const g = objekte.find((x) => x.id === auswahl[0])
        if (g && hatKasten(g)) {
          if (griff === 'drehen') {
            zug.current = { art: 'drehen', id: g.id, vorher: objekte, cx: g.x + g.b / 2, cy: g.y + g.h / 2, bewegt: false }
            fang()
            return
          }
          zug.current = { art: 'groesse', id: g.id, ecke: griff, vorher: objekte, start: { x: g.x, y: g.y, b: g.b, h: g.h, d: g.drehung ?? 0 }, wx, wy }
          fang()
          return
        }
      }
      if (o) {
        let neu = auswahl
        if (e.shiftKey) neu = auswahl.includes(o.id) ? auswahl.filter((x) => x !== o.id) : [...auswahl, o.id]
        else if (!auswahl.includes(o.id)) neu = [o.id]
        setAuswahl(neu)
        if (nurLesen || !neu.includes(o.id)) return
        zug.current = { art: 'bewegen', sx: e.clientX, sy: e.clientY, wx, wy, vorher: objekte, ids: mitInhalt(neu, objekte), bewegt: false }
        fang()
        return
      }
      if (!e.shiftKey) setAuswahl([])
      zug.current = { art: 'wahl', wx, wy, dazu: e.shiftKey ? auswahl : [] }
      fang()
      return
    }
    if (w === 'stift' || w === 'marker') {
      const marker = w === 'marker'
      setEntwurf({ id: neueId(), art: 'strich', punkte: [r1(wx), r1(wy)], farbe: marker && farbe === NB_FARBEN[0] ? NB_FARBEN[4] : farbe, breite: marker ? 16 : 2.2, ...(marker ? { marker: true } : {}) })
      zug.current = { art: 'zeichnen' }
      fang()
      return
    }
    if (w === 'radierer') {
      zug.current = { art: 'radieren', vorher: objekte, weg: new Set() }
      radiere(e.clientX, e.clientY)
      fang()
      return
    }
    if (w === 'text' || w === 'notiz') {
      e.preventDefault() // kein Fokuswechsel auf die Fläche nach dem Anlegen
      return w === 'text' ? neuerText(wx, wy) : neueNotiz(wx, wy)
    }
    if (w === 'pfeil' || w === 'form' || w === 'rahmen' || w === 'reaktion') {
      // Linie und Doppelpfeil aus der Formauswahl sind Pfeile ohne oder mit zwei Spitzen
      const linie = w === 'form' && (form === 'linie' || form === 'doppellinie')
      const was = linie ? 'pfeil' : w
      const z: Extract<Zug, { art: 'aufziehen' }> = { art: 'aufziehen', wx, wy, id: neueId(), was, ...(was === 'pfeil' && o && hatKasten(o) ? { von: o.id } : {}), ...(linie ? { spitze: form === 'linie' ? ('keine' as const) : ('beide' as const) } : {}) }
      zug.current = z
      setEntwurf(entwurfFuer(z, wx, wy))
      fang()
    }
  }

  const bewegen = (e: RPointerEvent<HTMLDivElement>) => {
    if (!nb) return
    const p = weltPunkt(e.clientX, e.clientY)
    maus.current = p
    if (werkzeug === 'radierer' && !nurLesen) {
      const r = flaeche.current!.getBoundingClientRect()
      setRadierOrt({ x: e.clientX - r.left, y: e.clientY - r.top })
    }
    const z = zug.current
    if (!z) return
    switch (z.art) {
      case 'schieben':
        setAnsicht((a) => ({ ...a, x: z.ax + e.clientX - z.sx, y: z.ay + e.clientY - z.sy }))
        return
      case 'bewegen': {
        if (!z.bewegt && Math.hypot(e.clientX - z.sx, e.clientY - z.sy) < 3) return
        z.bewegt = true
        const dx = r1(p.wx - z.wx)
        const dy = r1(p.wy - z.wy)
        setzeObjekte(z.vorher.map((o) => (z.ids.has(o.id) ? verschoben(o, dx, dy) : o)))
        return
      }
      case 'groesse': {
        // in der Ebene des (vielleicht gedrehten) Objekts; die gegenüberliegende Ecke bleibt stehen
        const s = z.start
        const w = (s.d * Math.PI) / 180
        const [c, si] = [Math.cos(w), Math.sin(w)]
        const dx = (p.wx - z.wx) * c + (p.wy - z.wy) * si
        const dy = -(p.wx - z.wx) * si + (p.wy - z.wy) * c
        const sx = z.ecke.includes('e') ? 1 : -1
        const sy = z.ecke.includes('s') ? 1 : -1
        let b = s.b + sx * dx
        let h = s.h + sy * dy
        const o = z.vorher.find((x2) => x2.id === z.id)
        // Bilder und Strukturen behalten ihr Seitenverhältnis (Umschalt: frei)
        if (o && (o.art === 'bild' || o.art === 'struktur') && !e.shiftKey) {
          const v = s.b / Math.max(1, s.h)
          if (Math.abs(b - s.b) / s.b > Math.abs(h - s.h) / s.h) h = b / v
          else b = h * v
        }
        b = Math.max(24, b)
        h = Math.max(o?.art === 'reaktion' ? 40 : 20, h)
        const ax = s.x + s.b / 2 + c * (-sx * s.b / 2) - si * (-sy * s.h / 2)
        const ay = s.y + s.h / 2 + si * (-sx * s.b / 2) + c * (-sy * s.h / 2)
        const mx = ax + c * (sx * b / 2) - si * (sy * h / 2)
        const my = ay + si * (sx * b / 2) + c * (sy * h / 2)
        setzeObjekte(z.vorher.map((x2) => (x2.id === z.id ? ({ ...x2, x: r1(mx - b / 2), y: r1(my - h / 2), b: r1(b), h: r1(h) } as NbObjekt) : x2)))
        return
      }
      case 'gruppeGroesse': {
        // ein Faktor für alle (Seitenverhältnis bleibt); die gegenüberliegende Ecke des gemeinsamen Kastens bleibt stehen
        const s = z.start
        const ax = z.ecke.includes('e') ? s.x : s.x + s.b
        const ay = z.ecke.includes('s') ? s.y : s.y + s.h
        const f = Math.max(0.1, Math.max(Math.abs(p.wx - ax) / Math.max(1, s.b), Math.abs(p.wy - ay) / Math.max(1, s.h)))
        z.bewegt = true
        setzeObjekte(z.vorher.map((x2) => (z.ids.has(x2.id) ? gemeinsamSkaliert(x2, ax, ay, f) : x2)))
        return
      }
      case 'gruppeDrehen': {
        let a = (Math.atan2(p.wy - z.cy, p.wx - z.cx) * 180) / Math.PI - z.a0
        if (e.shiftKey) a = Math.round(a / 15) * 15
        else {
          const n = Math.round(a / 90) * 90
          if (Math.abs(a - n) < 4) a = n
        }
        z.bewegt = true
        setzeObjekte(z.vorher.map((x2) => (z.ids.has(x2.id) ? gemeinsamGedreht(x2, z.cx, z.cy, a, DREHBAR.has(x2.art)) : x2)))
        return
      }
      case 'drehen': {
        let a = (Math.atan2(p.wy - z.cy, p.wx - z.cx) * 180) / Math.PI + 90
        if (e.shiftKey) a = Math.round(a / 15) * 15
        else {
          const n = Math.round(a / 90) * 90 // leicht einrasten bei 0°, 90°, 180°, 270°
          if (Math.abs(a - n) < 4) a = n
        }
        z.bewegt = true
        setzeObjekte(z.vorher.map((x2) => (x2.id === z.id ? mitDrehung(x2, a) : x2)))
        return
      }
      case 'schnitt': {
        const s = z.start
        const w = (s.d * Math.PI) / 180
        const [c, si] = [Math.cos(w), Math.sin(w)]
        const dx = (p.wx - z.wx) * c + (p.wy - z.wy) * si
        const dy = -(p.wx - z.wx) * si + (p.wy - z.wy) * c
        const W = s.b / Math.max(0.04, 1 - s.a.l - s.a.r)
        const H = s.h / Math.max(0.04, 1 - s.a.o - s.a.u)
        const kl = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
        const MIN = 0.04
        let { l, o: ob, r, u } = s.a
        let lage: Kasten | null = null
        if (z.griff === 'innen') {
          // Bild unter dem Ausschnitt verschieben, der Ausschnitt bleibt stehen
          const ddx = kl(-dx / W, -s.a.l, s.a.r)
          const ddy = kl(-dy / H, -s.a.o, s.a.u)
          ;[l, r, ob, u] = [s.a.l + ddx, s.a.r - ddx, s.a.o + ddy, s.a.u - ddy]
        } else {
          if (z.griff.includes('w')) l = kl(s.a.l + dx / W, 0, 1 - r - MIN)
          if (z.griff.includes('e')) r = kl(s.a.r - dx / W, 0, 1 - l - MIN)
          if (z.griff.includes('n')) ob = kl(s.a.o + dy / H, 0, 1 - u - MIN)
          if (z.griff.includes('s')) u = kl(s.a.u - dy / H, 0, 1 - ob - MIN)
          lage = schnittKasten(s, { l, o: ob, r, u })
        }
        const neu = { l, o: ob, r, u }
        setzeObjekte(z.vorher.map((x2) => (x2.id === z.id && x2.art === 'bild' ? { ...mitAusschnitt(x2, neu), ...(lage ?? {}) } : x2)))
        return
      }
      case 'wahl':
        setWahlRahmen(normiert(z.wx, z.wy, p.wx, p.wy))
        return
      case 'zeichnen': {
        const s = entwurfRef.current as Strich | null
        if (!s) return
        const n = s.punkte.length
        if (Math.hypot(p.wx - s.punkte[n - 2], p.wy - s.punkte[n - 1]) < 1.5 / ansichtRef.current.k) return
        setEntwurf({ ...s, punkte: [...s.punkte, r1(p.wx), r1(p.wy)] })
        return
      }
      case 'radieren':
        radiere(e.clientX, e.clientY)
        return
      case 'aufziehen':
        setEntwurf(entwurfFuer(z, p.wx, p.wy, z.was === 'pfeil' ? objektUnter(e.clientX, e.clientY, z.von) : undefined, e.shiftKey))
        return
    }
  }

  const hoch = (e: RPointerEvent<HTMLDivElement>) => {
    const z = zug.current
    zug.current = null
    if (!z) return
    switch (z.art) {
      case 'bewegen':
        if (z.bewegt) merke(z.vorher)
        return
      case 'groesse':
        merke(z.vorher)
        return
      case 'drehen':
      case 'gruppeGroesse':
      case 'gruppeDrehen':
        if (z.bewegt) merke(z.vorher)
        return
      case 'schnitt':
        return // ein Schritt zum Rückgängigmachen am Ende des Zuschneidens
      case 'wahl': {
        const r = wahlRef.current
        setWahlRahmen(null)
        if (!r || r.b * ansichtRef.current.k < 4) return
        const drin = objekte.filter((o) => innen(kasten(o), r)).map((o) => o.id)
        setAuswahl([...new Set([...z.dazu, ...drin])])
        return
      }
      case 'zeichnen': {
        const s = entwurfRef.current as Strich | null
        setEntwurf(null)
        if (!s) return
        let pk = vereinfache(s.punkte, 0.45 / ansichtRef.current.k).map(r1)
        if (pk.length === 2) pk = [...pk, r1(pk[0] + 0.2), pk[1]]
        fuegeHinzu({ ...s, punkte: pk }, false)
        return
      }
      case 'radieren':
        if (z.weg.size) merke(z.vorher)
        return
      case 'aufziehen': {
        const d = entwurfRef.current
        setEntwurf(null)
        if (!d) return
        const p = weltPunkt(e.clientX, e.clientY)
        const klein = Math.hypot(p.wx - z.wx, p.wy - z.wy) * ansichtRef.current.k < 6
        if (d.art === 'pfeil') {
          const nach = objektUnter(e.clientX, e.clientY, d.von)
          if (klein && !nach) return
          return fuegeHinzu({ ...d, ...(nach ? { nach } : {}) })
        }
        if (d.art === 'form') return fuegeHinzu(klein ? { ...d, x: r1(z.wx - 60), y: r1(z.wy - 40), b: 120, h: 80 } : d)
        if (d.art === 'rahmen') {
          const f = klein ? { ...d, x: r1(z.wx), y: r1(z.wy), b: 480, h: 320 } : d
          aendere((l) => [f, ...l])
          setAuswahl([f.id])
          setBearbeite(f.id)
          setWerkzeug('waehlen')
          return
        }
        if (d.art === 'reaktion') {
          const f = klein ? { ...d, x: r1(z.wx - 70), b: 140 } : d
          fuegeHinzu(f)
          setBearbeite(f.id)
          setWerkzeug('waehlen')
        }
      }
    }
  }

  const doppel = (e: RMouseEvent<HTMLDivElement>) => {
    const ziel = e.target as HTMLElement
    if (ziel.closest('[contenteditable="plaintext-only"], [contenteditable="true"]')) return
    if (schnitt) return beendeSchnitt()
    const id = idUnter(e.clientX, e.clientY)
    const o = id ? objekte.find((x) => x.id === id) : undefined
    if (o && (o.art === 'text' || o.art === 'notiz' || o.art === 'claude' || o.art === 'rahmen' || o.art === 'reaktion' || o.art === 'pfeil')) caretZiel = { x: e.clientX, y: e.clientY }
    if (!o) {
      if (werkzeug === 'waehlen' && !nurLesen) {
        const { wx, wy } = weltPunkt(e.clientX, e.clientY)
        neuerText(wx, wy)
      }
      return
    }
    oeffne(o)
  }

  const oeffne = (o: NbObjekt) => {
    switch (o.art) {
      case 'text':
      case 'notiz':
      case 'claude':
      case 'rahmen':
      case 'reaktion':
      case 'pfeil':
        if (!nurLesen) {
          setAuswahl([o.id])
          setBearbeite(o.id)
        }
        return
      case 'struktur':
        return void inChemDraw(o)
      case 'eintrag':
        return props.oeffneEintrag(o.ordner)
      case 'messung':
        return void messungOeffnen(o)
      default:
        return
    }
  }

  // ---- ChemDraw, Messungen
  // ohne ChemDraw oder ohne ChemDraw-Datei: im eingebauten Zeichner (Ketcher) öffnen, wenn die SMILES bekannt sind
  // (17.11.2026: „vielleicht hat ja jemand kein ChemDraw“); Übernehmen ersetzt die Struktur an derselben Stelle
  const inKetcher = (o: Extract<NbObjekt, { art: 'struktur' }>) => {
    if (!o.smiles || nurLesen) return false
    setDialog({ art: 'zeichner', ersetze: o.id, anfang: o.smiles })
    return true
  }
  const inChemDraw = async (o: Extract<NbObjekt, { art: 'struktur' }>) => {
    if (!o.cdx) return void (inKetcher(o) || zeigeHinweis(t('Zu dieser Struktur gibt es keine ChemDraw-Datei.')))
    const r = await api.strukturOeffnen(o.datei)
    if ('keine' in r) return void (inKetcher(o) || zeigeHinweis(t('Zu dieser Struktur gibt es keine ChemDraw-Datei.')))
    if ('fehler' in r) return void (('ohneChemDraw' in r && inKetcher(o)) || setFehler(r.fehler))
    geoeffnet.current.set(o.datei, r.seit)
    zeigeHinweis(t('In ChemDraw speichern, dann zurück ins Laborbuch: das Bild wird neu gezeichnet.'))
  }
  // Neue Struktur in ChemDraw zeichnen (17.11.2026: „Aus ChemDraw“ fügte nur die Zwischenablage ein, erwartet war ein
  // ChemDraw-Fenster): leere Zeichnung mit der Vorlage, nach dem Speichern erscheint die Struktur in der Mitte der Seite
  const neuInChemDraw = async () => {
    const ziel = mitte()
    const r = await api.notizbuch.strukturNeu(name)
    if ('fehler' in r) return setFehler(r.fehler)
    wartend.current.push({ ...r, ...ziel })
    zeigeHinweis(t('In ChemDraw zeichnen und speichern, dann zurück ins Laborbuch: die Struktur erscheint hier.'))
  }
  wartendFertig.current = async (w, bild) => fuegeHinzu(await strukturObjekt(bild, w.cdx, w.wx, w.wy))
  // nach dem Speichern in ChemDraw: Bild neu zeichnen, sobald das Fenster wieder vorn ist
  useEffect(() => {
    const auffrischen = async () => {
      for (const w of [...wartend.current]) {
        const r = await api.strukturBild(w.bild, w.seit)
        // noch nicht gespeichert oder noch leer: weiter warten
        if ('fehler' in r || !r.neu) continue
        wartend.current = wartend.current.filter((x) => x !== w)
        geoeffnet.current.set(r.bild, Date.now())
        await wartendFertig.current(w, r.bild)
      }
      for (const [datei, seit] of [...geoeffnet.current]) {
        const r = await api.strukturBild(datei, seit)
        if ('fehler' in r || !r.neu) continue
        setBildStand((s) => ({ ...s, [r.bild]: Date.now() }))
        if (r.bild !== datei) {
          geoeffnet.current.delete(datei)
          geoeffnet.current.set(r.bild, Date.now())
          const n = nbRef.current
          if (n) setzeNb({ ...n, objekte: n.objekte.map((o) => (o.art === 'struktur' && o.datei === datei ? { ...o, datei: r.bild } : o)) })
        }
      }
    }
    const beiFokus = () => void auffrischen()
    window.addEventListener('focus', beiFokus)
    return () => window.removeEventListener('focus', beiFokus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const messungOeffnen = async (o: Extract<NbObjekt, { art: 'messung' }>) => {
    const r = istNmr(o) ? await api.nmrFenster(o.pfad, o.ordner ?? null) : istMs(o) ? await api.chrompotatoOeffnen(o.pfad) : await api.rohdatenZeigen(o.pfad)
    if (r && 'fehler' in r) setFehler(r.fehler)
  }

  // ---- Zwischenablage, Dateien
  const strukturObjekt = async (datei: string, cdx: string | undefined, wx: number, wy: number, smiles?: string): Promise<NbObjekt> => {
    const m = await masse(datei, 300, 240)
    return { id: neueId(), art: 'struktur', x: r1(wx - m.b / 2), y: r1(wy - m.h / 2), b: m.b, h: m.h, datei, ...(cdx ? { cdx } : {}), ...(smiles ? { smiles } : {}) }
  }
  const bildObjekt = async (datei: string, wx: number, wy: number, b?: number, h?: number): Promise<NbObjekt> => {
    let m = b && h ? { b, h } : await masse(datei, 480, 380)
    const f = Math.min(1, 480 / m.b, 380 / m.h)
    m = { b: Math.round(m.b * f), h: Math.round(m.h * f) }
    return { id: neueId(), art: 'bild', x: r1(wx - m.b / 2), y: r1(wy - m.h / 2), b: m.b, h: m.h, datei }
  }

  // Objekte aus der Zwischenablage (eigene Kopie): neue Kennungen, Pfeile mitgenommen, an der Maus
  const fuegeObjekteEin = (l: NbObjekt[], wx: number, wy: number) => {
    const kb = gesamtKasten(l)
    if (!kb) return
    const ids = new Map(l.map((o) => [o.id, neueId()]))
    const dx = r1(wx - kb.x)
    const dy = r1(wy - kb.y)
    const neu = l
      .filter((o) => o.art !== 'pfeil' || ((!o.von || ids.has(o.von)) && (!o.nach || ids.has(o.nach))) || !(o.von || o.nach))
      .map((o) => {
        const x = verschoben({ ...o, id: ids.get(o.id)! } as NbObjekt, dx, dy)
        if (x.art === 'pfeil') return { ...x, ...(x.von ? { von: ids.get(x.von) } : {}), ...(x.nach ? { nach: ids.get(x.nach) } : {}) } as NbObjekt
        return x
      })
    fuegeHinzu(neu)
  }

  const einfuegen = async (wo?: { wx: number; wy: number }) => {
    if (nurLesen) return
    const ziel = wo ?? maus.current ?? mitte()
    setLaeuft(t('Füge ein …'))
    const r = await api.notizbuch.einfuegen(name).catch((x: unknown) => ({ fehler: String(x) }))
    setLaeuft('')
    if ('keine' in r) return zeigeHinweis(t('In der Zwischenablage ist nichts, was hier hineinpasst.'))
    if ('fehler' in r) return setFehler(r.fehler)
    if (r.art === 'text') {
      if (r.text.startsWith(MARKE)) {
        try {
          const d = JSON.parse(r.text.slice(MARKE.length)) as { objekte?: NbObjekt[] }
          if (Array.isArray(d.objekte)) return fuegeObjekteEin(d.objekte, ziel.wx, ziel.wy)
        } catch {
          /* dann als Text */
        }
      }
      return neuerText(ziel.wx, ziel.wy, r.text)
    }
    if (r.art === 'bild') return fuegeHinzu(await bildObjekt(r.datei, ziel.wx, ziel.wy, r.b, r.h))
    fuegeHinzu(await strukturObjekt(r.datei, r.cdx, ziel.wx, ziel.wy, r.smiles))
  }

  const kopiere = async (ids: string[], ausschneiden = false) => {
    const l = objekte.filter((o) => ids.includes(o.id))
    if (!l.length) return
    try {
      await navigator.clipboard.writeText(MARKE + JSON.stringify({ objekte: l }))
    } catch (x) {
      return setFehler(String(x))
    }
    if (ausschneiden) loesche(ids)
    else zeigeHinweis(t('Kopiert. Mit Strg+V hier oder in einem anderen Notizbuch einfügen.'))
  }

  // Datei von außen (Ziehen oder Werkzeug Bild): Bilder, ChemDraw-Dateien, Text
  const dateiAlsObjekt = async (f: File, wx: number, wy: number): Promise<NbObjekt | null> => {
    const endung = (f.name.split('.').pop() ?? '').toLowerCase()
    if (f.size > 30 * 1024 * 1024) {
      setFehler(t('{datei}: größer als 30 MB.', { datei: f.name }))
      return null
    }
    if (/^(txt|md|csv)$/.test(endung)) {
      neuerText(wx, wy, (await f.text()).slice(0, 20000))
      return null
    }
    const daten = new Uint8Array(await f.arrayBuffer())
    if (endung === 'cdx' || endung === 'cdxml') {
      const r = await api.notizbuch.ablegen(name, 'Struktur.' + endung, daten)
      if ('fehler' in r) {
        setFehler(r.fehler)
        return null
      }
      const b = await api.strukturBild(r.pfad.replace(/\.cdxml?$/i, '.svg'), 0)
      if ('fehler' in b) {
        setFehler(b.fehler)
        return null
      }
      return strukturObjekt(b.bild, r.pfad, wx, wy)
    }
    if (/^(png|jpe?g|gif|webp|svg|bmp)$/.test(endung)) {
      const r = await api.notizbuch.ablegen(name, f.name, daten)
      if ('fehler' in r) {
        setFehler(r.fehler)
        return null
      }
      return bildObjekt(r.pfad, wx, wy)
    }
    setFehler(t('{datei}: diese Art Datei kann das Notizbuch nicht zeigen.', { datei: f.name }))
    return null
  }
  const nimmDateien = async (dateien: File[], wx: number, wy: number) => {
    if (nurLesen) return
    setLaeuft(t('Lege ab …'))
    const neu: NbObjekt[] = []
    try {
      for (const [i, f] of dateien.entries()) {
        const o = await dateiAlsObjekt(f, wx + i * 28, wy + i * 28)
        if (o) neu.push(o)
      }
    } finally {
      setLaeuft('')
    }
    if (neu.length) fuegeHinzu(neu)
  }
  const fallen = (e: RDragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const { wx, wy } = weltPunkt(e.clientX, e.clientY)
    const dateien = [...e.dataTransfer.files]
    if (dateien.length) return void nimmDateien(dateien, wx, wy)
    const text = e.dataTransfer.getData('text/plain')
    if (text && !nurLesen) neuerText(wx, wy, text)
  }

  // ---- Bearbeiten
  const loesche = (ids: string[]) => {
    if (!ids.length) return
    const weg = new Set(ids)
    aendere((l) => l.filter((o) => !weg.has(o.id) && !(o.art === 'pfeil' && ((o.von && weg.has(o.von)) || (o.nach && weg.has(o.nach))))))
    setAuswahl([])
  }
  const dupliziere = (ids: string[]) => {
    const l = objekte.filter((o) => ids.includes(o.id))
    const kb = gesamtKasten(l)
    if (kb) fuegeObjekteEin(l, kb.x + 28, kb.y + 28)
  }
  const nachVorn = (ids: string[], vorn: boolean) => {
    const s = new Set(ids)
    aendere((l) => (vorn ? [...l.filter((o) => !s.has(o.id)), ...l.filter((o) => s.has(o.id))] : [...l.filter((o) => s.has(o.id)), ...l.filter((o) => !s.has(o.id))]))
  }
  const faerbe = (o: NbObjekt, f: string): NbObjekt => {
    if (o.art === 'notiz') return { ...o, farbe: PASTELL[f] ?? NOTIZ_FARBE }
    if (o.art === 'text' || o.art === 'strich' || o.art === 'pfeil' || o.art === 'form' || o.art === 'reaktion') return { ...o, farbe: o.art === 'strich' || f !== NB_FARBEN[4] ? f : o.farbe ?? NB_FARBEN[0] }
    if (o.art === 'rahmen') return { ...o, farbe: f }
    return o
  }
  const waehleFarbe = (f: string) => {
    setFarbe(f)
    if (!auswahl.length || nurLesen) return
    aendere((l) => {
      let anders = false
      const neu = l.map((o) => {
        if (!auswahl.includes(o.id)) return o
        const x = faerbe(o, f)
        if (x !== o) anders = true
        return x
      })
      return anders ? neu : l
    })
  }
  // Drehen per Menü: 90° links, 90° rechts, gerade (null)
  const drehe = (um: number | null) => {
    aendere((l) => {
      let anders = false
      const neu = l.map((o) => {
        if (!auswahl.includes(o.id) || !hatKasten(o) || !DREHBAR.has(o.art)) return o
        const x = mitDrehung(o, um === null ? 0 : (o.drehung ?? 0) + um)
        if (x.drehung !== o.drehung) anders = true
        return x
      })
      return anders ? neu : l
    })
  }
  // Linienstärke, Strichart, Spitzen, Füllung für die Auswahl (Rechtsklick, 13.11.2026)
  type LinienWahl = { breite?: number; strichart?: NbStrichart | 'durchgezogen'; spitze?: 'keine' | 'ende' | 'beide'; fuellung?: 'keine' | 'hell' | 'voll'; rahmenFuellung?: boolean; rahmenLinie?: 'durchgezogen' | 'gestrichelt' }
  const stil = (o: NbObjekt, w: LinienWahl): NbObjekt => {
    const ohne = <T extends object>(x: T, k: string): T => {
      const { [k]: _weg, ...rest } = x as Record<string, unknown>
      return rest as T
    }
    let x: NbObjekt = o
    if (w.breite !== undefined && (x.art === 'pfeil' || x.art === 'form' || x.art === 'strich')) x = { ...x, breite: w.breite }
    if (w.strichart !== undefined && (x.art === 'pfeil' || x.art === 'form')) x = w.strichart === 'durchgezogen' ? ohne(x, 'strichart') : { ...x, strichart: w.strichart }
    if (w.spitze !== undefined && x.art === 'pfeil') x = w.spitze === 'ende' ? ohne(x, 'spitze') : { ...x, spitze: w.spitze }
    if (w.fuellung !== undefined && x.art === 'form') x = w.fuellung === 'keine' ? ohne(x, 'fuellung') : { ...x, fuellung: w.fuellung }
    if (w.rahmenFuellung !== undefined && x.art === 'rahmen') x = w.rahmenFuellung ? { ...x, fuellung: true } : ohne(x, 'fuellung')
    if (w.rahmenLinie !== undefined && x.art === 'rahmen') x = w.rahmenLinie === 'durchgezogen' ? { ...x, linie: 'durchgezogen' } : ohne(x, 'linie')
    return x
  }
  const setzeLinie = (w: LinienWahl) => aendere((l) => (l.some((o) => auswahl.includes(o.id) && stil(o, w) !== o) ? l.map((o) => (auswahl.includes(o.id) ? stil(o, w) : o)) : l))
  // Rahmen um die Auswahl (Strg+G)
  const inRahmen = (ids: string[]) => {
    setMenue(null)
    const kb = gesamtKasten(objekte.filter((o) => ids.includes(o.id)))
    if (!kb || nurLesen) return
    const f: NbObjekt = { id: neueId(), art: 'rahmen', x: r1(kb.x - 24), y: r1(kb.y - 30), b: r1(kb.b + 48), h: r1(kb.h + 54), titel: '' }
    aendere((l) => [f, ...l])
    setAuswahl([f.id])
    setBearbeite(f.id)
  }
  // Rahmen so groß wie das, was ganz in ihm liegt
  const anInhalt = (id: string) => {
    setMenue(null)
    const f = objekte.find((o) => o.id === id)
    if (!f || f.art !== 'rahmen') return
    const kb = gesamtKasten(objekte.filter((o) => o.id !== id && innen(kasten(o), f)))
    if (!kb) return zeigeHinweis(t('In diesem Rahmen liegt noch nichts.'))
    aendere((l) => l.map((o) => (o.id === id ? { ...o, x: r1(kb.x - 24), y: r1(kb.y - 30), b: r1(kb.b + 48), h: r1(kb.h + 54) } : o)))
  }

  // Formatleiste für Text und Zettel (13.11.2026): mit Markierung für den markierten Teil, sonst für den ganzen Text
  const feldEl = () => (bearbeite ? (welt.current?.querySelector<HTMLElement>(`.nb-o[data-id="${bearbeite}"] .nb-feld[contenteditable="true"]`) ?? null) : null)
  const markiert = (el: HTMLElement) => {
    const sel = window.getSelection()
    return !!sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.getRangeAt(0).commonAncestorContainer)
  }
  const formatiere = (befehl: string, wert?: string) => {
    const el = feldEl()
    const sel = window.getSelection()
    if (!el || !sel) return
    const alles = !markiert(el)
    if (alles) {
      const r = document.createRange()
      r.selectNodeContents(el)
      sel.removeAllRanges()
      sel.addRange(r)
    }
    document.execCommand('styleWithCSS', false, befehl === 'foreColor' ? 'true' : 'false')
    document.execCommand(befehl, false, wert)
    if (alles) sel.collapseToEnd()
  }
  // Mehrere gewählte Texte und Zettel zugleich formatieren, ohne sie zu öffnen (Wunsch vom 02.12.2026: „dass man alle
  // markierten Textzeilen gleichzeitig größer, kleiner, kursiv, etc. machen“). Jeder Text wird in einem unsichtbaren
  // Feld mit denselben Befehlen formatiert wie beim Bearbeiten. Fett, kursiv usw. schalten alle gleich: hat der erste
  // Text es nicht, bekommen es alle, sonst verlieren es alle. Ein Schritt zum Rückgängigmachen.
  const UMSCHALTEN = new Set(['bold', 'italic', 'underline', 'strikeThrough', 'superscript', 'subscript'])
  const gewaehlteTexte = () => objekte.filter((o): o is Extract<NbObjekt, { art: 'text' | 'notiz' }> => auswahl.includes(o.id) && (o.art === 'text' || o.art === 'notiz'))
  const formatiereAlle = (befehl: string, wert?: string) => {
    const ziele = gewaehlteTexte()
    if (!ziele.length || nurLesen) return
    const vorher = document.activeElement as HTMLElement | null
    const tmp = document.createElement('div')
    tmp.contentEditable = 'true'
    Object.assign(tmp.style, { position: 'fixed', left: '-10000px', top: '0', whiteSpace: 'pre-wrap' })
    document.body.appendChild(tmp)
    const sel = window.getSelection()
    let ziel: boolean | null = null
    const neu = new Map<string, NbObjekt>()
    try {
      for (const o of ziele) {
        tmp.innerHTML = o.html ? saubereHtml(o.html) : alsHtmlText(o.text)
        tmp.focus()
        const r = document.createRange()
        r.selectNodeContents(tmp)
        sel?.removeAllRanges()
        sel?.addRange(r)
        document.execCommand('styleWithCSS', false, befehl === 'foreColor' ? 'true' : 'false')
        if (UMSCHALTEN.has(befehl)) {
          if (ziel === null) ziel = !document.queryCommandState(befehl)
          if (document.queryCommandState(befehl) !== ziel) document.execCommand(befehl, false)
        } else document.execCommand(befehl, false, wert)
        const html = saubereHtml(tmp.innerHTML)
        const { html: _alt, ...rest } = o
        neu.set(o.id, (mitFormat(html) ? { ...rest, html } : rest) as NbObjekt)
      }
    } finally {
      tmp.remove()
      sel?.removeAllRanges()
      vorher?.focus?.()
    }
    aendere((l) => l.map((o) => neu.get(o.id) ?? o))
  }
  const schriftAlle = (richtung: 1 | -1) => {
    const ziele = new Set(gewaehlteTexte().map((o) => o.id))
    if (!ziele.size || nurLesen) return
    const stufe = (v: number) => (richtung > 0 ? (GROESSEN.find((g) => g > v + 0.5) ?? GROESSEN[GROESSEN.length - 1]) : ([...GROESSEN].reverse().find((g) => g < v - 0.5) ?? GROESSEN[0]))
    aendere((l) => l.map((o) => (ziele.has(o.id) && (o.art === 'text' || o.art === 'notiz') ? ({ ...o, groesse: stufe(o.groesse ?? (o.art === 'text' ? 18 : 14.5)) } as NbObjekt) : o)))
  }
  // Schriftgröße am Anfang der Markierung (auch wenn die Markierung um ein Element herum liegt)
  const groesseAn = (el: HTMLElement): number => {
    const sel = window.getSelection()
    let k: Node | null = el
    if (sel && sel.rangeCount && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      const r = sel.getRangeAt(0)
      k = r.startContainer
      if (k.nodeType === 1 && k.childNodes[r.startOffset]) k = k.childNodes[r.startOffset]
    }
    const e = (k?.nodeType === 1 ? k : k?.parentElement) as Element | null
    return Math.round(parseFloat(getComputedStyle(e ?? el).fontSize) || 16)
  }
  const schrift = (richtung: 1 | -1) => {
    const el = feldEl()
    const o = objekte.find((x) => x.id === bearbeite)
    if (!el || !o || (o.art !== 'text' && o.art !== 'notiz')) return
    const stufe = (v: number) => (richtung > 0 ? (GROESSEN.find((g) => g > v + 0.5) ?? GROESSEN[GROESSEN.length - 1]) : ([...GROESSEN].reverse().find((g) => g < v - 0.5) ?? GROESSEN[0]))
    if (!markiert(el)) {
      // ohne Markierung: Schriftgröße des ganzen Objekts
      const neu = stufe(o.groesse ?? (o.art === 'text' ? 18 : 14.5))
      aendere((l) => l.map((x) => (x.id === o.id ? ({ ...x, groesse: neu } as NbObjekt) : x)))
      setFormatStand((f) => ({ ...f, groesse: neu }))
      return
    }
    const neu = stufe(groesseAn(el))
    document.execCommand('styleWithCSS', false, 'false')
    document.execCommand('fontSize', false, '7')
    const spans: HTMLElement[] = []
    for (const f of [...el.querySelectorAll('font[size="7"]')]) {
      const sp = document.createElement('span')
      sp.style.fontSize = neu + 'px'
      while (f.firstChild) sp.appendChild(f.firstChild)
      for (const innen2 of sp.querySelectorAll<HTMLElement>('[style]')) innen2.style.fontSize = ''
      f.replaceWith(sp)
      spans.push(sp)
    }
    if (spans.length) {
      const r = document.createRange()
      r.setStartBefore(spans[0])
      r.setEndAfter(spans[spans.length - 1])
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(r)
    }
    setFormatStand((f) => ({ ...f, groesse: neu }))
  }
  useEffect(() => {
    const o = objekte.find((x) => x.id === bearbeite)
    if (!o || (o.art !== 'text' && o.art !== 'notiz')) return
    const lies = () => {
      const el = feldEl()
      if (!el) return
      setFormatStand({
        groesse: groesseAn(el),
        fett: document.queryCommandState('bold'),
        kursiv: document.queryCommandState('italic'),
        unter: document.queryCommandState('underline'),
        durch: document.queryCommandState('strikeThrough'),
        hoch: document.queryCommandState('superscript'),
        tief: document.queryCommandState('subscript')
      })
    }
    const bild = requestAnimationFrame(lies)
    document.addEventListener('selectionchange', lies)
    return () => {
      cancelAnimationFrame(bild)
      document.removeEventListener('selectionchange', lies)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bearbeite])

  // Kontextmenü im Bild halten (es ist höher geworden)
  useLayoutEffect(() => {
    const el = menueRef.current
    const b = el?.parentElement
    if (!el || !b || !menue) return
    el.style.left = Math.max(8, Math.min(menue.x, b.clientWidth - el.offsetWidth - 8)) + 'px'
    el.style.top = Math.max(8, Math.min(menue.y, b.clientHeight - el.offsetHeight - 8)) + 'px'
  })

  const rueckgaengig = () => {
    const v = undo.current.pop()
    if (!v) return
    redo.current.push(nbRef.current?.objekte ?? [])
    setzeObjekte(v)
    setAuswahl((a) => a.filter((id) => v.some((o) => o.id === id)))
    setBearbeite(null)
  }
  const wiederholen = () => {
    const v = redo.current.pop()
    if (!v) return
    undo.current.push(nbRef.current?.objekte ?? [])
    setzeObjekte(v)
  }

  // ---- Export: die Fläche als eigenes HTML (Kopie der Objekte mit den Regeln aus styles.css), daraus PNG oder PDF
  const alsHtml = (ids: string[] | null, faktor: number): { html: string; b: number; h: number } | null => {
    const w = welt.current
    if (!w) return null
    const l = ids ? objekte.filter((o) => ids.includes(o.id)) : objekte
    // Kästen aus der Seite (Text wächst mit, Pfeile docken an), Rahmentitel ragen über den Rahmen
    const kaesten: Kasten[] = []
    for (const el of w.querySelectorAll<HTMLElement>(':scope > .nb-o')) {
      if (ids && !ids.includes(el.dataset.id ?? '')) continue
      if (el.classList.contains('entwurf')) continue
      const o = objekte.find((x) => x.id === el.dataset.id)
      const oben = el.classList.contains('nb-rahmen') ? 14 : 0
      kaesten.push(gedrehterKasten(el.offsetLeft, el.offsetTop - oben, el.offsetWidth, el.offsetHeight + oben, o && hatKasten(o) ? o.drehung : undefined))
    }
    const kb = kaesten.length ? kaesten.reduce((a, k) => ({ x: Math.min(a.x, k.x), y: Math.min(a.y, k.y), b: Math.max(a.x + a.b, k.x + k.b) - Math.min(a.x, k.x), h: Math.max(a.y + a.h, k.y + k.h) - Math.min(a.y, k.y) })) : gesamtKasten(l)
    if (!kb) return null
    const rand = 28
    const kopie = w.cloneNode(true) as HTMLElement
    for (const el of kopie.querySelectorAll<HTMLElement>(':scope > .nb-o')) if ((ids && !ids.includes(el.dataset.id ?? '')) || el.classList.contains('entwurf')) el.remove()
    for (const el of kopie.querySelectorAll('.nb-griff, .nb-wahlrahmen, .nb-schnitt-marke, .nb-geist')) el.remove()
    for (const el of kopie.querySelectorAll('.gewaehlt, .bearbeitet')) el.classList.remove('gewaehlt', 'bearbeitet')
    for (const el of kopie.querySelectorAll('[contenteditable]')) el.removeAttribute('contenteditable')
    for (const el of kopie.querySelectorAll('.nb-feld.nb-ohne-text')) el.remove()
    kopie.style.transform = `scale(${faktor}) translate(${rand - kb.x}px, ${rand - kb.y}px)`
    const regeln: string[] = []
    for (const blatt of Array.from(document.styleSheets)) {
      try {
        for (const r of Array.from(blatt.cssRules)) regeln.push(r.cssText)
      } catch {
        /* fremdes Stylesheet */
      }
    }
    const B = Math.ceil((kb.b + 2 * rand) * faktor)
    const H = Math.ceil((kb.h + 2 * rand) * faktor)
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${regeln.join('\n')}</style><style>@page{size:${B}px ${H}px;margin:0}html,body{margin:0;padding:0;width:${B}px;height:${H - 1}px;overflow:hidden;background:#fff;display:block}.nb-export-rahmen{position:relative;width:${B}px;height:${H - 1}px;overflow:hidden;break-inside:avoid}.nb-welt{position:absolute;left:0;top:0;transform-origin:0 0}</style></head><body class="nb-export"><div class="nb-export-rahmen">${kopie.outerHTML}</div></body></html>`
    return { html, b: B, h: H }
  }
  const alsPng = async (ids: string[] | null, maxSeite: number): Promise<Uint8Array | null> => {
    const roh = alsHtml(ids, 1)
    if (!roh) return null
    const f = Math.min(2, maxSeite / roh.b, maxSeite / roh.h)
    const s = alsHtml(ids, f)
    if (!s) return null
    const r = await api.notizbuch.bild(s.html, s.b, s.h)
    if ('fehler' in r) {
      setFehler(t('Kein Bild: {grund}', { grund: r.fehler }))
      return null
    }
    return r.daten
  }
  // Bild der ganzen Seite für Claude: erst den Stand der Datei übernehmen (Claude hat vielleicht eben gezeichnet)
  const alsPngRef = useRef(alsPng)
  alsPngRef.current = alsPng
  useEffect(() => {
    const geber = async () => {
      await ladeNachRef.current()
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
      return nbRef.current?.objekte.length ? alsPngRef.current(null, 1600) : null
    }
    bildGeber.set(name, geber)
    return () => {
      if (bildGeber.get(name) === geber) bildGeber.delete(name)
    }
  }, [name])
  const exportiere = async (wie: 'kopieren' | 'png' | 'pdf', ids: string[] | null = null) => {
    setExportOffen(false)
    setMenue(null)
    if (!(ids ?? objekte).length) return zeigeHinweis(t('Das Notizbuch ist noch leer.'))
    setLaeuft(t('Exportiere …'))
    try {
      if (wie === 'pdf') {
        // eine PDF-Seite darf höchstens 200 Zoll (19 200 Bildpunkte) messen, sonst zeigen manche Programme sie nicht:
        // sehr große Flächen kleiner, die Zeichnung bleibt scharf
        const roh = alsHtml(ids, 1)
        if (!roh) return
        const f = Math.min(1, 19000 / roh.b, 19000 / roh.h)
        const s = f < 1 ? alsHtml(ids, f) : roh
        if (!s) return
        const r = await api.pdfSpeichern(s.html, name)
        if ('fehler' in r) setFehler(r.fehler)
        else if ('pfad' in r) zeigeHinweis(t('Gespeichert: {pfad}', { pfad: r.pfad }))
        return
      }
      const png = await alsPng(ids, 7000)
      if (!png) return
      if (wie === 'kopieren') {
        const r = await api.bildKopieren(png)
        if (r?.fehler) setFehler(r.fehler)
        else zeigeHinweis(t('Als Bild in der Zwischenablage.'))
        return
      }
      const r = await api.notizbuch.pngSpeichern(png, name)
      if ('fehler' in r) setFehler(r.fehler)
      else if ('pfad' in r) zeigeHinweis(t('Gespeichert: {pfad}', { pfad: r.pfad }))
    } finally {
      setLaeuft('')
    }
  }

  // ---- Claude fragen: Frage mit einem Bild der Auswahl, ihren Texten und Kennungen ins Gespräch dieser Seite im
  // Claude-Fenster (16.11.2026, Rückmeldung: ein eigenes Gespräch je Seite; vorher ins allgemeine, Antwort als Blase daneben)
  const frageClaude = async (ids: string[], frage: string) => {
    if (!api.chat) return setFehler(t('Claude ist in dieser App nicht eingerichtet.'))
    const teile = objekte.filter((o) => ids.includes(o.id))
    if (!teile.length) return
    setLaeuft(t('Bild für Claude …'))
    const png = await alsPng(ids, 1600)
    setLaeuft('')
    const zeilen = teile.map((o) => {
      const x = texteVon(o)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' / ')
        .replace(/\s+/g, ' ')
      return `- ${o.id} (${o.art})${x ? ': ' + x.slice(0, 300) : ''}`
    })
    meldeNbFrage({ name, text: [frage, '', t('Markiert auf der Seite (Bild anbei):'), ...zeilen].join('\n'), bilder: png ? [{ typ: 'image/png', base64: alsBase64(png) }] : [] })
  }

  // ---- Tasten
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (!nbRef.current || dialog) return
      const ziel = e.target as HTMLElement | null
      if (ziel && (ziel.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName))) return
      // nur, wenn die Fläche gemeint ist (nicht im Claude-Fenster oder in der Liste links)
      if (ziel && ziel !== document.body && !ziel.closest('.nb')) return
      if (document.querySelector('.zeichner')) return
      const strg = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (e.key === ' ') {
        e.preventDefault()
        if (!e.repeat) setLeertaste(true)
        return
      }
      if (schnitt && (e.key === 'Enter' || e.key === 'Escape')) return e.preventDefault(), beendeSchnitt()
      if (strg && k === 'g' && !nurLesen && auswahl.length) return e.preventDefault(), inRahmen(auswahl)
      if (strg && (k === 'b' || k === 'i' || k === 'u') && !nurLesen && gewaehlteTexte().length)
        return e.preventDefault(), formatiereAlle(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline')
      if (strg && k === 'z' && !e.shiftKey) return e.preventDefault(), rueckgaengig()
      if (strg && (k === 'y' || (k === 'z' && e.shiftKey))) return e.preventDefault(), wiederholen()
      if (strg && k === 'a') return e.preventDefault(), setAuswahl(objekte.map((o) => o.id))
      if (strg && k === 'c') return e.preventDefault(), void kopiere(auswahl)
      if (strg && k === 'x' && !nurLesen) return e.preventDefault(), void kopiere(auswahl, true)
      if (strg && k === 'v') return e.preventDefault(), void einfuegen()
      if (strg && k === 'd' && !nurLesen) return e.preventDefault(), dupliziere(auswahl)
      if (strg && k === '0') return e.preventDefault(), zeigeAlles()
      if ((e.key === 'Delete' || e.key === 'Backspace') && !nurLesen) return e.preventDefault(), loesche(auswahl)
      if (e.key === 'Escape') {
        setAuswahl([])
        setMenue(null)
        setWerkzeug('waehlen')
        return
      }
      if (e.key === 'Enter' && auswahl.length === 1) {
        const o = objekte.find((x) => x.id === auswahl[0])
        if (o) return e.preventDefault(), oeffne(o)
      }
      if (strg || e.altKey) return
      const w = WERKZEUGE.find((x) => x.taste?.toLowerCase() === k)
      if (w) {
        e.preventDefault()
        werkzeugWahl(w.id)
      }
    }
    const los = (e: KeyboardEvent) => {
      if (e.key === ' ') setLeertaste(false)
    }
    window.addEventListener('keydown', taste)
    window.addEventListener('keyup', los)
    return () => {
      window.removeEventListener('keydown', taste)
      window.removeEventListener('keyup', los)
    }
  })

  const werkzeugWahl = (id: (typeof WERKZEUGE)[number]['id']) => {
    if (schnitt) beendeSchnitt()
    if (id !== 'radierer') setRadierOrt(null)
    if (id === 'struktur') return setDialog({ art: 'struktur' })
    if (id === 'eintrag') return setDialog({ art: 'eintrag' })
    if (id === 'messung') return setDialog({ art: 'messung' })
    if (id === 'bild') return dateiWahl.current?.click()
    setWerkzeug(id)
  }

  // Struktur aus Ketcher oder der Stoffliste: mit ChemDraw und der Vorlage (main), ohne ChemDraw als Bild von Indigo
  const strukturAusSmiles = async (smiles: string, wo?: { wx: number; wy: number }, ersetze?: string): Promise<string | null> => {
    // ersetzt: an der Mitte der alten Struktur, mit ihrer Drehung und Kennung (Pfeile bleiben angedockt)
    const alt = ersetze ? nbRef.current?.objekte.find((o): o is Extract<NbObjekt, { art: 'struktur' }> => o.id === ersetze && o.art === 'struktur') : undefined
    const ziel = alt ? { wx: alt.x + alt.b / 2, wy: alt.y + alt.h / 2 } : (wo ?? mitte())
    const setze = async (datei: string, cdx: string | undefined) => {
      const neu = await strukturObjekt(datei, cdx, ziel.wx, ziel.wy, smiles)
      if (!alt) return fuegeHinzu(neu)
      aendere((l) => l.map((o) => (o.id === alt.id ? { ...neu, id: alt.id, ...(alt.drehung ? { drehung: alt.drehung } : {}) } : o)))
    }
    setLaeuft(t('Zeichne die Struktur …'))
    try {
      const r = await api.notizbuch.struktur(name, smiles)
      if (!('fehler' in r) && r.art === 'struktur') {
        await setze(r.datei, r.cdx)
        return null
      }
      const svg = await strukturBild(smiles)
      if (!svg) return 'fehler' in r ? r.fehler : t('Die Struktur ließ sich nicht zeichnen.')
      const text = svg.startsWith('data:') ? decodeURIComponent(svg.replace(/^data:[^,]*,/, '')) : svg
      const a = await api.notizbuch.ablegen(name, 'Struktur.svg', new TextEncoder().encode(text))
      if ('fehler' in a) return a.fehler
      await setze(a.pfad, undefined)
      zeigeHinweis(t('ChemDraw war nicht erreichbar, die Struktur ist mit Indigo gezeichnet.'))
      return null
    } finally {
      setLaeuft('')
    }
  }
  const ausZeichner = async (e: ZeichnerErgebnis): Promise<string | null> => {
    if (e.leer) return null
    const smiles = (await alsFormat(e.ket, 'smiles').catch(() => '')).trim()
    if (!smiles) return t('Die Zeichnung ließ sich nicht als Struktur lesen.')
    const f = await strukturAusSmiles(smiles, undefined, dialog?.art === 'zeichner' ? dialog.ersetze : undefined)
    if (!f) setDialog(null)
    return f
  }

  if (fehler && !nb) return <div className="leer">{fehler}</div>
  if (!nb) return <div className="leer">{t('Notizbuch wird geladen.')}</div>

  const einzeln = auswahl.length === 1 ? objekte.find((o) => o.id === auswahl[0]) : undefined
  // gemeinsamer Kasten mehrerer gewählter Objekte mit Griffen zum Vergrößern und Drehen (nicht beim Bearbeiten eines Texts)
  const gruppenKasten = auswahl.length > 1 && !nurLesen && !bearbeite && !schnitt ? gesamtKasten(objekte.filter((o) => mitInhalt(auswahl, objekte).has(o.id))) : null
  const rahmen = objekte.filter((o) => o.art === 'rahmen')
  const uebrige = objekte.filter((o) => o.art !== 'rahmen')
  const raster = 24 * ansicht.k
  const deckung = 0.4 * Math.max(0, Math.min(1, (raster - 8) / 16))
  const zeiger = leertaste || werkzeug === 'hand' ? 'grab' : werkzeug === 'waehlen' ? 'default' : werkzeug === 'text' ? 'text' : werkzeug === 'radierer' && !nurLesen ? 'none' : 'crosshair'
  const projektFarbe = nb.projekt ? punktFarbe(props.farbeVon(nb.projekt)) : null
  const gewaehlteObjekte = objekte.filter((o) => auswahl.includes(o.id))
  const mitFarbe = gewaehlteObjekte.some((o) => ['text', 'notiz', 'strich', 'pfeil', 'form', 'rahmen', 'reaktion'].includes(o.art))
  const objektProps = (o: NbObjekt) => ({
    o,
    alle: o.art === 'pfeil' ? objekte : undefined,
    k: ansicht.k,
    gewaehlt: auswahl.includes(o.id),
    griffe: einzeln?.id === o.id && hatKasten(o) && !nurLesen && bearbeite !== o.id && schnitt?.id !== o.id,
    bearbeitet: bearbeite === o.id,
    stand: o.art === 'bild' || o.art === 'struktur' ? bildStand[o.datei] : undefined,
    schneiden: schnitt?.id === o.id,
    fertig: feldFertig
  })
  // was das Kontextmenü für die Auswahl anbietet
  const drehbare = gewaehlteObjekte.filter((o): o is MitKasten => hatKasten(o) && DREHBAR.has(o.art))
  const mitLinie = gewaehlteObjekte.filter((o) => o.art === 'pfeil' || o.art === 'form' || o.art === 'strich')
  const mitStrichart = gewaehlteObjekte.filter((o): o is Extract<NbObjekt, { art: 'pfeil' | 'form' }> => o.art === 'pfeil' || o.art === 'form')
  const pfeile = gewaehlteObjekte.filter((o): o is Pfeil => o.art === 'pfeil')
  const formen = gewaehlteObjekte.filter((o): o is Extract<NbObjekt, { art: 'form' }> => o.art === 'form' && !formPfad((NB_FORMEN as readonly string[]).includes(o.form) ? o.form : 'rechteck', 10, 10).offen)
  const rahmenWahl = gewaehlteObjekte.filter((o): o is Extract<NbObjekt, { art: 'rahmen' }> => o.art === 'rahmen')
  const breiteJetzt = mitLinie[0] ? (mitLinie[0].art === 'strich' ? mitLinie[0].breite : (mitLinie[0].breite ?? (mitLinie[0].art === 'form' ? 2 : 2.2))) : null
  const mitRahmenInhalt = (ids: string[]) => [...mitInhalt(ids, objekte)]
  const bearbeitet = objekte.find((o) => o.id === bearbeite)
  // ohne offenen Text: Leiste über den gewählten Texten und Zetteln (über dem Drehgriff, wenn mehrere gewählt sind)
  const texteGewaehlt = !bearbeitet && !nurLesen && !schnitt ? gewaehlteTexte() : []
  const mehrereTexte = texteGewaehlt.length > 0
  const formatLage = (() => {
    if (nurLesen) return null
    const offen = bearbeitet && (bearbeitet.art === 'text' || bearbeitet.art === 'notiz') ? bearbeitet : null
    if (!offen && !mehrereTexte) return null
    const kb = offen ? kasten(offen) : (gruppenKasten ?? gesamtKasten(texteGewaehlt))!
    let top = ansicht.y + kb.y * ansicht.k - (offen || !gruppenKasten ? 48 : 82)
    if (top < 6) top = ansicht.y + (kb.y + kb.h) * ansicht.k + 12
    return { left: Math.max(8, Math.min(ansicht.x + kb.x * ansicht.k, groesse.b - 470)), top }
  })()

  return (
    <div className="nb">
      <div className="nb-kopf">
        <h1>{name}</h1>
        <span className="nb-stand">
          {laeuft || (fehler ? <span className="nb-fehler">{fehler}</span> : nurLesen ? t('nur lesen') : gespeichertUm ? t('gespeichert {zeit}', { zeit: gespeichertUm }) : t('alles gespeichert'))}
        </span>
        <label className="nb-projekt" title={t('Projekt des Notizbuchs (Farbe in der Liste)')}>
          {projektFarbe && <i style={{ background: projektFarbe }} />}
          <select
            value={nb.projekt ?? ''}
            disabled={nurLesen}
            onChange={(e) => {
              kanal.projekt?.(e.target.value)
            }}
          >
            <option value="">{t('ohne Projekt')}</option>
            {props.projekte.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        {hinweis && <span className="nb-hinweis">{hinweis}</span>}
      </div>
      <div className="nb-buehne">
        <div
          className={'nb-flaeche werkzeug-' + werkzeug + (leertaste ? ' schiebt' : '')}
          ref={flaeche}
          tabIndex={-1}
          style={{
            cursor: zeiger,
            backgroundImage: deckung > 0.01 ? `radial-gradient(circle, rgba(110, 110, 120, ${deckung.toFixed(3)}) 1px, transparent 1.4px)` : 'none',
            backgroundSize: `${raster}px ${raster}px`,
            backgroundPosition: `${ansicht.x}px ${ansicht.y}px`
          }}
          onPointerDown={runter}
          onPointerMove={bewegen}
          onPointerUp={hoch}
          onPointerCancel={hoch}
          onPointerLeave={() => setRadierOrt(null)}
          onDoubleClick={doppel}
          onContextMenu={(e) => {
            e.preventDefault()
            const id = ((e.target as HTMLElement).closest('[data-id]') as HTMLElement | null)?.dataset.id
            if (id && !auswahl.includes(id)) setAuswahl([id])
            if (!id) setAuswahl([])
            const r = flaeche.current!.getBoundingClientRect()
            const { wx, wy } = weltPunkt(e.clientX, e.clientY)
            setMenue({ x: e.clientX - r.left, y: e.clientY - r.top, wx, wy })
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={fallen}
        >
          <div className="nb-welt" ref={welt} style={{ transform: `translate(${ansicht.x}px, ${ansicht.y}px) scale(${ansicht.k})` }}>
            {rahmen.map((o) => (
              <Objekt key={o.id} {...objektProps(o)} />
            ))}
            {uebrige.map((o) => (
              <Objekt key={o.id} {...objektProps(o)} />
            ))}
            {entwurf && <Objekt o={entwurf} alle={objekte} k={ansicht.k} gewaehlt={false} griffe={false} bearbeitet={false} entwurf fertig={feldFertig} />}
            {gruppenKasten && (
              <div className="nb-gruppe" style={{ left: gruppenKasten.x, top: gruppenKasten.y, width: gruppenKasten.b, height: gruppenKasten.h, borderWidth: 1 / ansicht.k }}>
                <Griffe k={ansicht.k} drehen />
              </div>
            )}
            {wahlRahmen && <div className="nb-wahlrahmen" style={{ left: wahlRahmen.x, top: wahlRahmen.y, width: wahlRahmen.b, height: wahlRahmen.h, borderWidth: 1 / ansicht.k }} />}
          </div>
          {werkzeug === 'radierer' && radierOrt && !nurLesen && <div className="nb-radierkreis" style={{ left: radierOrt.x - RADIER, top: radierOrt.y - RADIER, width: 2 * RADIER, height: 2 * RADIER }} />}
          {!objekte.length && <div className="nb-leer-hinweis">{t('Leere Fläche: unten ein Werkzeug wählen, mit Strg+V aus der Zwischenablage einfügen (ChemDraw, Bilder, Text) oder Dateien hierher ziehen.')}</div>}
        </div>

        {/* oben rechts: Rückgängig, Zoom */}
        <div className="nb-schwebe nb-ansicht">
          <button type="button" onClick={rueckgaengig} disabled={!undo.current.length} title={t('Rückgängig (Strg+Z)')} aria-label={t('Rückgängig')}>
            <Sinnbild d="M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </button>
          <button type="button" onClick={wiederholen} disabled={!redo.current.length} title={t('Wiederholen (Strg+Y)')} aria-label={t('Wiederholen')}>
            <Sinnbild d="M15 14l5-5-5-5 M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
          </button>
          <span className="nb-trenner" />
          <button type="button" onClick={() => zoomUm(1 / 1.25)} title={t('Verkleinern')} aria-label={t('Verkleinern')}>
            −
          </button>
          <button type="button" className="nb-prozent" onClick={() => setAnsicht((a) => ({ ...a, k: 1 }))} title={t('Auf 100 %')}>
            {Math.round(ansicht.k * 100)} %
          </button>
          <button type="button" onClick={() => zoomUm(1.25)} title={t('Vergrößern')} aria-label={t('Vergrößern')}>
            +
          </button>
          <button type="button" onClick={zeigeAlles} title={t('Alles zeigen (Strg+0)')}>
            {t('Alles')}
          </button>
        </div>

        {/* untere Zeile: links Export (Wunsch: „Die Export Funktion vielleicht eher unten“), in der Mitte die
            Werkzeuge, rechts die Übersichtskarte; bei wenig Platz bricht die Werkzeugleiste um */}
        <div className="nb-unten">
        <div className="nb-schwebe nb-export-leiste">
          <button type="button" className={exportOffen ? 'an' : ''} onClick={() => setExportOffen(!exportOffen)} aria-expanded={exportOffen}>
            <Sinnbild d="M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 19h14" />
            <span>{t('Exportieren')}</span>
          </button>
          {exportOffen && (
            <div className="nb-export-menue" role="menu">
              <button type="button" role="menuitem" onClick={() => void exportiere('kopieren', auswahl.length ? mitRahmenInhalt(auswahl) : null)}>
                {auswahl.length ? t('Auswahl als Bild kopieren') : t('Als Bild kopieren')}
              </button>
              <button type="button" role="menuitem" onClick={() => void exportiere('png')}>
                {t('Als PNG speichern …')}
              </button>
              <button type="button" role="menuitem" onClick={() => void exportiere('pdf')}>
                {t('Als PDF speichern …')}
              </button>
            </div>
          )}
        </div>

        <div className="nb-schwebe nb-werkzeuge" role="toolbar" aria-label={t('Werkzeuge')}>
          {werkzeug === 'form' && (
            <div className="nb-formwahl" role="listbox" aria-label={t('Formen')}>
              {FORM_WAHL.map((f) => (
                <button key={f.id} type="button" role="option" aria-selected={form === f.id} className={form === f.id ? 'an' : ''} onClick={() => setForm(f.id)} title={t(f.name) + (f.id === 'linie' || f.id === 'doppellinie' ? '' : ' · ' + t('Umschalt: gleich hoch wie breit'))}>
                  <FormBild f={f.id} />
                </button>
              ))}
            </div>
          )}
          {WERKZEUGE.map((w, i) => (
            <span key={w.id} className="nb-werkzeug-zelle">
              {i > 0 && WERKZEUGE[i - 1].gruppe !== w.gruppe && <span className="nb-trenner" />}
              <button
                type="button"
                className={'nb-werkzeug' + (werkzeug === w.id ? ' an' : '')}
                disabled={nurLesen && w.id !== 'waehlen' && w.id !== 'hand'}
                onClick={() => werkzeugWahl(w.id)}
                title={t(w.name) + (w.taste ? ` (${w.taste})` : '')}
                aria-pressed={werkzeug === w.id}
              >
                <Sinnbild d={w.d} gestrichelt={w.gestrichelt} />
                <span>{t(w.name)}</span>
              </button>
            </span>
          ))}
          <span className="nb-trenner" />
          <span className="nb-farben">
            {NB_FARBEN.map((f) => (
              <button key={f} type="button" className={'nb-farbe' + (farbe === f ? ' an' : '')} style={{ background: f }} onClick={() => waehleFarbe(f)} title={t(FARB_NAMEN[f]) + (mitFarbe ? ' · ' + t('auch für die Auswahl') : '')} aria-label={t(FARB_NAMEN[f])} />
            ))}
          </span>
        </div>

        <Uebersichtskarte objekte={objekte} ansicht={ansicht} groesse={groesse} setAnsicht={setAnsicht} />
        </div>

        {menue && (
          <div ref={menueRef} className="nb-schwebe kontext-menue nb-menue" style={{ left: menue.x, top: menue.y }} role="menu" onPointerDown={(e) => e.stopPropagation()}>
            {auswahl.length ? (
              <>
                {api.chat && (
                  <button type="button" role="menuitem" className="nb-claude-punkt" onClick={() => (setMenue(null), setDialog({ art: 'claude', ids: mitRahmenInhalt(auswahl) }))}>
                    ✦ {t('Claude fragen …')}
                  </button>
                )}
                {einzeln?.art === 'struktur' && einzeln.cdx && (
                  <button type="button" role="menuitem" onClick={() => (setMenue(null), void inChemDraw(einzeln))}>
                    {t('In ChemDraw öffnen')}
                  </button>
                )}
                {einzeln?.art === 'eintrag' && (
                  <button type="button" role="menuitem" onClick={() => (setMenue(null), props.oeffneEintrag(einzeln.ordner))}>
                    {t('Eintrag öffnen')}
                  </button>
                )}
                {einzeln?.art === 'messung' && (
                  <button type="button" role="menuitem" onClick={() => (setMenue(null), void messungOeffnen(einzeln))}>
                    {t('Messung öffnen')}
                  </button>
                )}
                {einzeln && hatKasten(einzeln) && !nurLesen && (
                  <button type="button" role="menuitem" onClick={() => (setMenue(null), setDialog({ art: 'eintrag', verbinde: einzeln.id }))}>
                    {t('Mit Eintrag verbinden …')}
                  </button>
                )}
                {einzeln?.art === 'bild' && !nurLesen && (
                  <button type="button" role="menuitem" onClick={() => starteSchnitt(einzeln.id)}>
                    {t('Zuschneiden')}
                  </button>
                )}
                {einzeln?.art === 'bild' && einzeln.ausschnitt && !nurLesen && (
                  <button type="button" role="menuitem" onClick={() => ganzesBild(einzeln.id)}>
                    {t('Ganzes Bild zeigen')}
                  </button>
                )}
                {einzeln?.art === 'rahmen' && (
                  <>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), setAuswahl(mitRahmenInhalt([einzeln.id])))}>
                      {t('Inhalt auswählen')}
                    </button>
                    {!nurLesen && (
                      <button type="button" role="menuitem" onClick={() => anInhalt(einzeln.id)}>
                        {t('An den Inhalt anpassen')}
                      </button>
                    )}
                    <button type="button" role="menuitem" onClick={() => void exportiere('png', mitRahmenInhalt([einzeln.id]))}>
                      {t('Rahmen als PNG speichern …')}
                    </button>
                  </>
                )}
                {!nurLesen && !(einzeln?.art === 'rahmen') && (
                  <button type="button" role="menuitem" onClick={() => inRahmen(auswahl)}>
                    {t('In einen Rahmen fassen')} <kbd>{t('Strg+G')}</kbd>
                  </button>
                )}
                <hr />
                <button type="button" role="menuitem" onClick={() => (setMenue(null), void kopiere(auswahl))}>
                  {t('Kopieren')} <kbd>{t('Strg+C')}</kbd>
                </button>
                {!nurLesen && (
                  <button type="button" role="menuitem" onClick={() => (setMenue(null), dupliziere(auswahl))}>
                    {t('Duplizieren')} <kbd>{t('Strg+D')}</kbd>
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => void exportiere('kopieren', mitRahmenInhalt(auswahl))}>
                  {t('Als Bild kopieren')}
                </button>
                {!nurLesen && (
                  <>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), nachVorn(auswahl, true))}>
                      {t('Nach vorn')}
                    </button>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), nachVorn(auswahl, false))}>
                      {t('Nach hinten')}
                    </button>
                  </>
                )}
                {!nurLesen && (drehbare.length > 0 || mitLinie.length > 0 || rahmenWahl.length > 0) && <hr />}
                {!nurLesen && drehbare.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Drehen')}</span>
                    <button type="button" onClick={() => drehe(-90)} title={t('90° nach links')} aria-label={t('90° nach links')}>
                      <Sinnbild d="M4 12a8 8 0 1 0 2.4-5.7 M3.5 3.5v5h5" />
                    </button>
                    <button type="button" onClick={() => drehe(90)} title={t('90° nach rechts')} aria-label={t('90° nach rechts')}>
                      <Sinnbild d="M20 12a8 8 0 1 1-2.4-5.7 M20.5 3.5v5h-5" />
                    </button>
                    <button type="button" onClick={() => drehe(null)} disabled={!drehbare.some((o) => o.drehung)} title={t('Gerade stellen')} aria-label={t('Gerade stellen')}>
                      0°
                    </button>
                  </div>
                )}
                {!nurLesen && mitLinie.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Stärke')}</span>
                    {STAERKEN.map((b) => (
                      <button key={b} type="button" className={breiteJetzt === b ? 'an' : ''} onClick={() => setzeLinie({ breite: b })} title={t('Linienstärke {n}', { n: deutsch(b, 1) })} aria-label={t('Linienstärke {n}', { n: deutsch(b, 1) })}>
                        <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                          <line x1="3" y1="6" x2="19" y2="6" stroke="currentColor" strokeWidth={Math.min(b, 7)} strokeLinecap="round" />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
                {!nurLesen && mitStrichart.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Strich')}</span>
                    {(['durchgezogen', 'gestrichelt', 'gepunktet'] as const).map((a) => (
                      <button key={a} type="button" className={(mitStrichart[0].strichart ?? 'durchgezogen') === a ? 'an' : ''} onClick={() => setzeLinie({ strichart: a })} title={t(a === 'durchgezogen' ? 'Durchgezogen' : a === 'gestrichelt' ? 'Gestrichelt' : 'Gepunktet')} aria-label={t(a === 'durchgezogen' ? 'Durchgezogen' : a === 'gestrichelt' ? 'Gestrichelt' : 'Gepunktet')}>
                        <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                          <line x1="2" y1="6" x2="20" y2="6" stroke="currentColor" strokeWidth="2" strokeLinecap={a === 'gepunktet' ? 'round' : 'butt'} strokeDasharray={a === 'gestrichelt' ? '5 3' : a === 'gepunktet' ? '0.1 4' : undefined} />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
                {!nurLesen && pfeile.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Spitzen')}</span>
                    {(['keine', 'ende', 'beide'] as const).map((a) => (
                      <button key={a} type="button" className={(pfeile[0].spitze ?? 'ende') === a ? 'an' : ''} onClick={() => setzeLinie({ spitze: a })} title={t(a === 'keine' ? 'Ohne Spitze' : a === 'ende' ? 'Spitze am Ende' : 'Spitzen an beiden Enden')} aria-label={t(a === 'keine' ? 'Ohne Spitze' : a === 'ende' ? 'Spitze am Ende' : 'Spitzen an beiden Enden')}>
                        <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true" fill="currentColor">
                          <line x1={a === 'beide' ? 6 : 2} y1="6" x2={a === 'keine' ? 20 : 16} y2="6" stroke="currentColor" strokeWidth="1.8" />
                          {a !== 'keine' && <polygon points="21,6 15,2.5 15,9.5" />}
                          {a === 'beide' && <polygon points="1,6 7,2.5 7,9.5" />}
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
                {!nurLesen && formen.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Füllung')}</span>
                    {(['keine', 'hell', 'voll'] as const).map((a) => (
                      <button key={a} type="button" className={(formen[0].fuellung ?? 'keine') === a ? 'an' : ''} onClick={() => setzeLinie({ fuellung: a })} title={t(a === 'keine' ? 'Ohne Füllung' : a === 'hell' ? 'Hell gefüllt' : 'Voll gefüllt')} aria-label={t(a === 'keine' ? 'Ohne Füllung' : a === 'hell' ? 'Hell gefüllt' : 'Voll gefüllt')}>
                        <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                          <rect x="3" y="1.5" width="16" height="9" rx="2" stroke="currentColor" strokeWidth="1.4" fill={a === 'keine' ? 'none' : a === 'hell' ? 'rgba(80, 90, 110, 0.18)' : 'currentColor'} />
                        </svg>
                      </button>
                    ))}
                  </div>
                )}
                {!nurLesen && rahmenWahl.length > 0 && (
                  <div className="nb-menue-reihe">
                    <span>{t('Rahmen')}</span>
                    <button type="button" className={rahmenWahl[0].linie !== 'durchgezogen' ? 'an' : ''} onClick={() => setzeLinie({ rahmenLinie: 'gestrichelt' })} title={t('Gestrichelt')} aria-label={t('Gestrichelt')}>
                      <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                        <rect x="2" y="1.5" width="18" height="9" rx="3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 2" />
                      </svg>
                    </button>
                    <button type="button" className={rahmenWahl[0].linie === 'durchgezogen' ? 'an' : ''} onClick={() => setzeLinie({ rahmenLinie: 'durchgezogen' })} title={t('Durchgezogen')} aria-label={t('Durchgezogen')}>
                      <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                        <rect x="2" y="1.5" width="18" height="9" rx="3" fill="none" stroke="currentColor" strokeWidth="1.4" />
                      </svg>
                    </button>
                    <button type="button" className={rahmenWahl[0].fuellung ? 'an' : ''} onClick={() => setzeLinie({ rahmenFuellung: !rahmenWahl[0].fuellung })} title={t('Fläche hell füllen')} aria-label={t('Fläche hell füllen')}>
                      <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
                        <rect x="2" y="1.5" width="18" height="9" rx="3" fill="rgba(124, 111, 224, 0.25)" stroke="currentColor" strokeWidth="1.4" />
                      </svg>
                    </button>
                  </div>
                )}
                {mitFarbe && !nurLesen && (
                  <div className="nb-menue-farben">
                    {NB_FARBEN.map((f) => (
                      <button key={f} type="button" className="nb-farbe" style={{ background: f }} onClick={() => waehleFarbe(f)} aria-label={t(FARB_NAMEN[f])} title={t(FARB_NAMEN[f])} />
                    ))}
                  </div>
                )}
                {!nurLesen && (
                  <>
                    <hr />
                    <button type="button" role="menuitem" className="kontext-gefahr" onClick={() => (setMenue(null), loesche(auswahl))}>
                      {t('Löschen')} <kbd>{t('Entf')}</kbd>
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                {!nurLesen && (
                  <>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), void einfuegen({ wx: menue.wx, wy: menue.wy }))}>
                      {t('Einfügen')} <kbd>{t('Strg+V')}</kbd>
                    </button>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), neuerText(menue.wx, menue.wy))}>
                      {t('Text hier')}
                    </button>
                    <button type="button" role="menuitem" onClick={() => (setMenue(null), neueNotiz(menue.wx, menue.wy))}>
                      {t('Notiz hier')}
                    </button>
                    <hr />
                  </>
                )}
                <button type="button" role="menuitem" onClick={() => (setMenue(null), setAuswahl(objekte.map((o) => o.id)))}>
                  {t('Alles auswählen')} <kbd>{t('Strg+A')}</kbd>
                </button>
                <button type="button" role="menuitem" onClick={() => (setMenue(null), zeigeAlles())}>
                  {t('Alles zeigen')} <kbd>{t('Strg+0')}</kbd>
                </button>
              </>
            )}
          </div>
        )}

        {formatLage && (
          <div className="nb-schwebe nb-formatleiste" style={formatLage} role="toolbar" aria-label={t('Format')} onPointerDown={(e) => (e.preventDefault(), e.stopPropagation())} onMouseDown={(e) => e.preventDefault()}>
            <button type="button" onClick={() => (mehrereTexte ? schriftAlle(-1) : schrift(-1))} title={mehrereTexte ? t('Kleiner (alle gewählten Texte)') : t('Kleiner (ohne Markierung: der ganze Text)')} aria-label={t('Kleiner')}>
              <span>A<small>−</small></span>
            </button>
            <span className="nb-format-groesse" title={t('Schriftgröße')}>{mehrereTexte ? (new Set(texteGewaehlt.map((o) => o.groesse ?? (o.art === 'text' ? 18 : 14.5))).size === 1 ? (texteGewaehlt[0].groesse ?? (texteGewaehlt[0].art === 'text' ? 18 : 14.5)) : '') : formatStand.groesse || ''}</span>
            <button type="button" onClick={() => (mehrereTexte ? schriftAlle(1) : schrift(1))} title={mehrereTexte ? t('Größer (alle gewählten Texte)') : t('Größer (ohne Markierung: der ganze Text)')} aria-label={t('Größer')}>
              <span>A<small>+</small></span>
            </button>
            <span className="nb-trenner" />
            {NB_FARBEN.map((f) => (
              <button key={f} type="button" className="nb-farbe" style={{ background: f }} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('foreColor', f)} title={t('Schriftfarbe {farbe}', { farbe: t(FARB_NAMEN[f]) })} aria-label={t(FARB_NAMEN[f])} />
            ))}
            <span className="nb-trenner" />
            <button type="button" className={!mehrereTexte && formatStand.fett ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('bold')} title={t('Fett (Strg+B)')} aria-label={t('Fett')}>
              <b>F</b>
            </button>
            <button type="button" className={!mehrereTexte && formatStand.kursiv ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('italic')} title={t('Kursiv (Strg+I)')} aria-label={t('Kursiv')}>
              <i>K</i>
            </button>
            <button type="button" className={!mehrereTexte && formatStand.unter ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('underline')} title={t('Unterstrichen (Strg+U)')} aria-label={t('Unterstrichen')}>
              <u>U</u>
            </button>
            <button type="button" className={!mehrereTexte && formatStand.durch ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('strikeThrough')} title={t('Durchgestrichen')} aria-label={t('Durchgestrichen')}>
              <s>S</s>
            </button>
            <button type="button" className={!mehrereTexte && formatStand.hoch ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('superscript')} title={t('Hochgestellt')} aria-label={t('Hochgestellt')}>
              <span>x<sup>2</sup></span>
            </button>
            <button type="button" className={!mehrereTexte && formatStand.tief ? 'an' : ''} onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('subscript')} title={t('Tiefgestellt')} aria-label={t('Tiefgestellt')}>
              <span>x<sub>2</sub></span>
            </button>
            <span className="nb-trenner" />
            <button type="button" onClick={() => (mehrereTexte ? formatiereAlle : formatiere)('removeFormat')} title={t('Formatierung entfernen')} aria-label={t('Formatierung entfernen')}>
              <Sinnbild d="M6 5h12 M12 5l-3 14 M4 20L20 4" />
            </button>
          </div>
        )}

        {dialog && dialog.art !== 'zeichner' && (
          <NbDialog
            dialog={dialog}
            liste={props.liste}
            aktuelleNr={props.aktuelleNr}
            schliessen={() => setDialog(null)}
            setDialog={setDialog}
            einfuegen={() => (setDialog(null), void einfuegen(mitte()))}
            inChemDraw={() => (setDialog(null), void neuInChemDraw())}
            datei={() => (setDialog(null), dateiWahl.current?.click())}
            stoff={async (smiles) => {
              const f = await strukturAusSmiles(smiles)
              if (f) setFehler(f)
              else setDialog(null)
            }}
            eintrag={(ordner, verbinde) => {
              setDialog(null)
              const quelle = verbinde ? objekte.find((o) => o.id === verbinde) : undefined
              const q = quelle ? kasten(quelle) : null
              const m = mitte()
              const karte: NbObjekt = { id: neueId(), art: 'eintrag', x: r1(q ? q.x + q.b + 90 : m.wx - 150), y: r1(q ? q.y : m.wy - 100), b: 300, h: 200, ordner }
              const neu: NbObjekt[] = [karte]
              if (quelle) neu.push({ id: neueId(), art: 'pfeil', punkte: [0, 0, 0, 0], von: quelle.id, nach: karte.id, farbe: NB_FARBEN[0] })
              fuegeHinzu(neu)
            }}
            messung={(f) => {
              setDialog(null)
              const m = mitte()
              const passend = props.liste.find((x) => f.name.toUpperCase().startsWith(x.nr.toUpperCase()))
              fuegeHinzu({ id: neueId(), art: 'messung', x: r1(m.wx - 160), y: r1(m.wy - 90), b: 320, h: 180, pfad: f.pfad, titel: f.name, ...(f.art ? { messart: f.art } : {}), ...(passend ? { ordner: passend.ordner } : {}) })
            }}
            frage={(ids, text) => {
              setDialog(null)
              void frageClaude(ids, text)
            }}
          />
        )}
        {dialog?.art === 'zeichner' && (
          <Suspense fallback={null}>
            <Molekuelzeichner titel={t('Struktur für das Notizbuch')} anfang={dialog.anfang ?? null} zusatz={null} ohneTabelle uebernehmen={ausZeichner} schliessen={() => setDialog(null)} />
          </Suspense>
        )}
        <input
          ref={dateiWahl}
          type="file"
          multiple
          accept="image/*,.cdx,.cdxml,.txt,.md"
          hidden
          onChange={(e) => {
            const l = [...(e.target.files ?? [])]
            e.target.value = ''
            const m = mitte()
            if (l.length) void nimmDateien(l, m.wx, m.wy)
          }}
        />
      </div>
    </div>
  )
}

// kleines Bild einer Form für die Auswahl über der Werkzeugleiste
function FormBild({ f }: { f: FormWahl }) {
  if (f === 'linie' || f === 'doppellinie')
    return (
      <svg width="24" height="18" viewBox="0 0 24 18" aria-hidden="true" fill="currentColor">
        <line x1={f === 'doppellinie' ? 7 : 3} y1={f === 'doppellinie' ? 13 : 15} x2={f === 'doppellinie' ? 17 : 21} y2={f === 'doppellinie' ? 5 : 3} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        {f === 'doppellinie' && <polygon points="21,2 14.5,3.6 18.6,8.6" />}
        {f === 'doppellinie' && <polygon points="3,16 9.5,14.4 5.4,9.4" />}
      </svg>
    )
  // groß gerechnet und verkleinert, damit Rundungen und Spitzen so aussehen wie auf der Fläche
  const { d } = formPfad(f, 72, 52)
  return (
    <svg width="24" height="18" viewBox="-12 -10 96 72" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function alsBase64(d: Uint8Array): string {
  let s = ''
  for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000))
  return btoa(s)
}

// Übersichtskarte unten rechts: alle Objekte klein, der sichtbare Ausschnitt als Rahmen; Klick oder Ziehen springt
function Uebersichtskarte({ objekte, ansicht, groesse, setAnsicht }: { objekte: NbObjekt[]; ansicht: Ansicht; groesse: { b: number; h: number }; setAnsicht: (a: Ansicht) => void }) {
  const B = 176
  const H = 112
  const sicht: Kasten = { x: -ansicht.x / ansicht.k, y: -ansicht.y / ansicht.k, b: groesse.b / ansicht.k, h: groesse.h / ansicht.k }
  const alle = gesamtKasten(objekte)
  const g = alle ? { x: Math.min(alle.x, sicht.x), y: Math.min(alle.y, sicht.y), b: Math.max(alle.x + alle.b, sicht.x + sicht.b) - Math.min(alle.x, sicht.x), h: Math.max(alle.y + alle.h, sicht.y + sicht.h) - Math.min(alle.y, sicht.y) } : sicht
  const s = Math.min((B - 12) / g.b, (H - 12) / g.h)
  const ox = (B - g.b * s) / 2 - g.x * s
  const oy = (H - g.h * s) / 2 - g.y * s
  const springe = (e: RPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const wx = (e.clientX - r.left - ox) / s
    const wy = (e.clientY - r.top - oy) / s
    setAnsicht({ ...ansicht, x: groesse.b / 2 - wx * ansicht.k, y: groesse.h / 2 - wy * ansicht.k })
  }
  return (
    <div className="nb-schwebe nb-karte-klein" title={t('Übersichtskarte: Klick springt dorthin')}>
      <svg
        width={B}
        height={H}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          springe(e)
        }}
        onPointerMove={(e) => e.buttons === 1 && springe(e)}
      >
        {objekte.map((o) => {
          const k = kasten(o)
          return <rect key={o.id} x={ox + k.x * s} y={oy + k.y * s} width={Math.max(1.5, k.b * s)} height={Math.max(1.5, k.h * s)} className={o.art === 'rahmen' ? 'rahmen' : o.art === 'strich' || o.art === 'pfeil' ? 'linie' : ''} />
        })}
        <rect className="sicht" x={ox + sicht.x * s} y={oy + sicht.y * s} width={sicht.b * s} height={sicht.h * s} />
      </svg>
      <span>{t('Übersichtskarte')}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Dialoge: Struktur, Stoffliste, Eintrag, Messung, Frage an Claude

type DialogProps = {
  dialog: Exclude<Dialog, { art: 'zeichner' }>
  liste: EintragKurz[]
  aktuelleNr: string | null
  schliessen: () => void
  setDialog: (d: Dialog) => void
  einfuegen: () => void
  inChemDraw: () => void
  datei: () => void
  stoff: (smiles: string) => Promise<void>
  eintrag: (ordner: string, verbinde?: string) => void
  messung: (f: RohdatenFund) => void
  frage: (ids: string[], text: string) => void
}

function NbDialog(p: DialogProps) {
  const d = p.dialog
  const [suche, setSuche] = useState(d.art === 'messung' ? (p.aktuelleNr ?? '') : '')
  const [funde, setFunde] = useState<RohdatenFund[] | null>(null)
  const [hinweise, setHinweise] = useState<string[]>([])
  const [stoffe, setStoffe] = useState<{ name: string; smiles: string; nr: string }[] | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const eingabe = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => eingabe.current?.focus(), [d.art])
  useEffect(() => {
    if (d.art !== 'stoffe') return
    void api.uebersicht.stammbaum().then((q) => {
      const s = new Map<string, { name: string; smiles: string; nr: string }>()
      for (const e of q) for (const z of e.zeilen ?? []) if (z.smiles && !s.has(z.smiles)) s.set(z.smiles, { name: z.name || z.smiles, smiles: z.smiles, nr: e.nr })
      setStoffe([...s.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')))
    })
  }, [d.art])
  const suchen = async () => {
    if (!suche.trim()) return
    setLaeuft(true)
    const r = await api.rohdatenSuchen(suche.trim()).catch(() => ({ funde: [], hinweise: [] }))
    setLaeuft(false)
    setFunde(r.funde)
    setHinweise(r.hinweise)
  }
  useEffect(() => {
    if (d.art === 'messung' && suche) void suchen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const q = suche.trim().toLowerCase()
  let titel = ''
  let inhalt: ReactNode = null
  if (d.art === 'struktur') {
    titel = t('Struktur einfügen')
    inhalt = (
      <div className="nb-wahl">
        <button type="button" onClick={() => p.setDialog({ art: 'zeichner' })}>
          <b>{t('Zeichnen')}</b>
          <span>{t('In Ketcher zeichnen; das Bild kommt von ChemDraw mit der Vorlage Angewandte.')}</span>
        </button>
        <button type="button" onClick={p.inChemDraw}>
          <b>{t('In ChemDraw zeichnen')}</b>
          <span>{t('ChemDraw öffnet sich mit einer leeren Zeichnung; nach dem Speichern erscheint die Struktur hier. Kopiertes aus ChemDraw geht mit Strg+V auf der Fläche.')}</span>
        </button>
        <button type="button" onClick={() => p.setDialog({ art: 'stoffe' })}>
          <b>{t('Aus der Stoffliste')}</b>
          <span>{t('Eine Verbindung aus den Einträgen wählen.')}</span>
        </button>
        <button type="button" onClick={p.datei}>
          <b>{t('Datei')}</b>
          <span>{t('Eine .cdx- oder .cdxml-Datei wählen (oder auf die Fläche ziehen).')}</span>
        </button>
      </div>
    )
  } else if (d.art === 'stoffe') {
    titel = t('Struktur aus der Stoffliste')
    const l = (stoffe ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || s.nr.toLowerCase().includes(q)).slice(0, 80)
    inhalt = (
      <>
        <input ref={eingabe} className="nb-such" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Name oder Nummer …')} />
        <div className="nb-treffer-liste">
          {stoffe === null && <span className="nb-leise">{t('Stoffliste wird geladen …')}</span>}
          {stoffe && !l.length && <span className="nb-leise">{t('Nichts gefunden.')}</span>}
          {l.map((s) => (
            <button
              key={s.smiles}
              type="button"
              disabled={laeuft}
              onClick={async () => {
                setLaeuft(true)
                await p.stoff(s.smiles)
                setLaeuft(false)
              }}
            >
              <b>{s.name}</b>
              <span>{s.nr}</span>
            </button>
          ))}
        </div>
      </>
    )
  } else if (d.art === 'eintrag') {
    titel = d.verbinde ? t('Mit Eintrag verbinden') : t('Eintrag als Karte')
    const l = p.liste.filter((e) => !q || e.nr.toLowerCase().includes(q) || e.titel.toLowerCase().includes(q) || e.ordner.toLowerCase().includes(q)).slice(0, 80)
    inhalt = (
      <>
        <input
          ref={eingabe}
          className="nb-such"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          placeholder={t('Nummer oder Titel …')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && l[0]) p.eintrag(l[0].ordner, d.verbinde)
          }}
        />
        <div className="nb-treffer-liste">
          {l.map((e) => (
            <button key={e.ordner} type="button" onClick={() => p.eintrag(e.ordner, d.verbinde)}>
              <b>{e.nr || e.ordner}</b>
              <span>{e.titel}</span>
            </button>
          ))}
          {!l.length && <span className="nb-leise">{t('Nichts gefunden.')}</span>}
        </div>
      </>
    )
  } else if (d.art === 'messung') {
    titel = t('Messung als Karte')
    inhalt = (
      <>
        <form
          className="nb-such-zeile"
          onSubmit={(e) => {
            e.preventDefault()
            void suchen()
          }}
        >
          <input ref={eingabe} className="nb-such" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Nummer des Eintrags, z. B. ST201')} />
          <button type="submit" disabled={laeuft}>
            {t('Suchen')}
          </button>
        </form>
        <div className="nb-treffer-liste">
          {laeuft && <span className="nb-leise">{t('Suche …')}</span>}
          {funde && !funde.length && !laeuft && <span className="nb-leise">{hinweise[0] ?? t('Nichts gefunden.')}</span>}
          {(funde ?? []).map((f) => (
            <button key={f.pfad} type="button" onClick={() => p.messung(f)}>
              <b>{f.name}</b>
              <span>{[f.art, f.ordner].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      </>
    )
  } else {
    titel = t('Claude fragen')
    inhalt = (
      <form
        className="nb-frage"
        onSubmit={(e) => {
          e.preventDefault()
          if (suche.trim()) p.frage(d.ids, suche.trim())
        }}
      >
        <textarea
          ref={eingabe}
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          rows={4}
          placeholder={t('Was möchtest du zur Auswahl wissen?')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (suche.trim()) p.frage(d.ids, suche.trim())
            }
          }}
        />
        <p className="nb-leise">{t('Die Frage geht mit einem Bild der Auswahl in das Gespräch dieser Seite rechts.')}</p>
        <button type="submit" className="haupt" disabled={!suche.trim()}>
          {t('Fragen')}
        </button>
      </form>
    )
  }
  return (
    <div className="nb-schwebe nb-dialog-huelle" onPointerDown={(e) => e.target === e.currentTarget && p.schliessen()}>
      <div className="nb-dialog" role="dialog" aria-label={titel} onKeyDown={(e) => e.key === 'Escape' && p.schliessen()}>
        <div className="nb-dialog-kopf">
          <b>{titel}</b>
          <button type="button" onClick={p.schliessen} aria-label={t('Schließen')}>
            ×
          </button>
        </div>
        {inhalt}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Liste der Notizbücher (links statt der Seitenleiste)

function wann(iso: string): string {
  const d = new Date(iso)
  const heute = new Date()
  const tag = (x: Date) => x.toDateString()
  if (tag(d) === tag(heute)) return t('heute')
  const gestern = new Date(heute.getTime() - 86400000)
  if (tag(d) === tag(gestern)) return t('gestern')
  if (sprache() === 'en') return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
}

export function NotizbuchListe(props: { aktiv: string | null; waehle: (name: string | null) => void; projekte: string[]; farbeVon: (projekt: string) => string; nurLesen: boolean }) {
  const { aktiv, waehle, nurLesen } = props
  const { objekte, gespeichert } = useNbStand()
  const [liste, setListe] = useState<NotizbuchKurz[] | null>(null)
  const [neu, setNeu] = useState<string | null>(null)
  const [umbenennen, setUmbenennen] = useState<{ alt: string; wert: string } | null>(null)
  const [menue, setMenue] = useState<{ name: string; x: number; y: number; loeschen?: boolean } | null>(null)
  const [suche, setSuche] = useState('')
  const [fehler, setFehler] = useState('')
  const [hinweis, setHinweis] = useState('')
  const lade = useCallback(() => api.notizbuch.liste().then(setListe), [])
  useEffect(() => {
    void lade()
  }, [gespeichert, lade])
  useEffect(() => {
    if (!liste) return
    if (liste.length && (!aktiv || !liste.some((n) => n.name === aktiv))) waehle(liste[0].name)
    if (!liste.length && aktiv) waehle(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste])
  useEffect(() => {
    if (!menue) return
    const zu = (e: PointerEvent) => !(e.target as Element).closest('.nb-listen-menue') && setMenue(null)
    window.addEventListener('pointerdown', zu)
    return () => window.removeEventListener('pointerdown', zu)
  }, [menue])

  const anlegen = async (name: string) => {
    const r = await api.notizbuch.neu(name)
    if ('fehler' in r) return setFehler(r.fehler)
    setFehler('')
    setNeu(null)
    await lade()
    waehle(r.name)
  }
  const benenneUm = async (alt: string, wert: string) => {
    if (alt === aktiv) await kanal.speichern?.()
    const r = await api.notizbuch.umbenennen(alt, wert)
    if ('fehler' in r) return setFehler(r.fehler)
    setFehler('')
    setUmbenennen(null)
    await lade()
    if (alt === aktiv) waehle(r.name)
  }
  const loesche = async (name: string) => {
    setMenue(null)
    if (name === aktiv) await kanal.speichern?.()
    const r = await api.notizbuch.loeschen(name)
    if ('fehler' in r) return setFehler(r.fehler)
    setHinweis(t('„{name}“ liegt jetzt im Papierkorb des Laborbuchs ({ziel}).', { name, ziel: r.ziel }))
    if (name === aktiv) waehle(null)
    await lade()
  }
  const setzeProjekt = async (name: string, projekt: string) => {
    setMenue(null)
    if (name === aktiv && kanal.projekt) return kanal.projekt(projekt)
    const nb = await api.notizbuch.lies(name)
    if ('fehler' in nb) return setFehler(nb.fehler)
    const { projekt: _alt, ...rest } = nb
    const r = await api.notizbuch.schreibe(name, projekt ? { ...rest, projekt } : rest)
    if ('fehler' in r) setFehler(r.fehler)
    await lade()
  }

  const q = suche.trim().toLowerCase()
  const treffer = q ? objekte.filter((o) => texteVon(o).some((x) => x.toLowerCase().includes(q))).slice(0, 30) : []
  const rahmen = objekte.filter((o): o is Extract<NbObjekt, { art: 'rahmen' }> => o.art === 'rahmen')
  const eintraege = objekte.filter((o): o is Extract<NbObjekt, { art: 'eintrag' }> => o.art === 'eintrag')
  const kurz = (s: string) => (s.length > 60 ? s.slice(0, 58) + '…' : s)

  return (
    <aside className="links nb-liste" aria-label={t('Notizbücher')}>
      <div className="nb-liste-kopf">{t('Notizbücher')}</div>
      <div className="nb-liste-teil">
        {liste?.map((n) =>
          umbenennen?.alt === n.name ? (
            <input
              key={n.name}
              className="nb-liste-eingabe"
              autoFocus
              value={umbenennen.wert}
              onChange={(e) => setUmbenennen({ ...umbenennen, wert: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void benenneUm(n.name, umbenennen.wert)
                if (e.key === 'Escape') setUmbenennen(null)
              }}
              onBlur={() => setUmbenennen(null)}
            />
          ) : (
            <button
              key={n.name}
              type="button"
              className={'nb-liste-punkt' + (n.name === aktiv ? ' an' : '')}
              onClick={() => waehle(n.name)}
              onDoubleClick={() => !nurLesen && setUmbenennen({ alt: n.name, wert: n.name })}
              onContextMenu={(e) => {
                e.preventDefault()
                if (!nurLesen) setMenue({ name: n.name, x: e.clientX, y: e.clientY })
              }}
              title={n.projekt ? `${n.name} · ${n.projekt}` : n.name}
              style={n.projekt ? ({ '--pf': punktFarbe(props.farbeVon(n.projekt)) } as CSSProperties) : undefined}
            >
              <i style={{ background: n.projekt ? punktFarbe(props.farbeVon(n.projekt)) : '#b8bec8' }} />
              <span className="nb-liste-name">{n.name}</span>
              <span className="nb-liste-zeit">{wann(n.geaendert)}</span>
            </button>
          )
        )}
        {liste && !liste.length && <p className="nb-leise">{t('Noch kein Notizbuch.')}</p>}
        {!nurLesen &&
          (neu === null ? (
            <button type="button" className="nb-liste-neu" onClick={() => setNeu('')}>
              + {t('Neues Notizbuch')}
            </button>
          ) : (
            <input
              className="nb-liste-eingabe"
              autoFocus
              value={neu}
              placeholder={t('Name des Notizbuchs')}
              onChange={(e) => setNeu(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && neu.trim()) void anlegen(neu)
                if (e.key === 'Escape') setNeu(null)
              }}
              onBlur={() => !neu.trim() && setNeu(null)}
            />
          ))}
        {fehler && <p className="nb-fehler">{fehler}</p>}
        {hinweis && <p className="nb-leise">{hinweis}</p>}
      </div>

      {aktiv && (
        <>
          <div className="nb-liste-ueber">{t('In diesem Notizbuch')}</div>
          <div className="nb-liste-teil">
            {rahmen.map((o) => (
              <button key={o.id} type="button" className="nb-liste-sprung" onClick={() => kanal.springe?.(o.id)}>
                <span className="nb-sinn">▣</span> {o.titel ? t('Rahmen „{titel}“', { titel: kurz(o.titel) }) : t('Rahmen ohne Titel')}
              </button>
            ))}
            {eintraege.map((o) => (
              <button key={o.id} type="button" className="nb-liste-sprung" onClick={() => kanal.springe?.(o.id)}>
                <span className="nb-sinn">⧉</span> {o.ordner}
              </button>
            ))}
            <input className="nb-liste-suche" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Text im Notizbuch suchen')} aria-label={t('Text im Notizbuch suchen')} />
            {treffer.map((o) => (
              <button key={o.id} type="button" className="nb-liste-sprung" onClick={() => kanal.springe?.(o.id)}>
                {kurz(texteVon(o).find((x) => x.toLowerCase().includes(q)) ?? '')}
              </button>
            ))}
            {q && !treffer.length && <p className="nb-leise">{t('Nichts gefunden.')}</p>}
          </div>
          <div className="nb-liste-ueber">{t('Gespeichert')}</div>
          <p className="nb-liste-ort">
            Laborbuch\_Notizbuch\{aktiv}.canvas
            <br />
            {t('auch in Obsidian lesbar')}
          </p>
        </>
      )}

      {menue && (
        <div className="kontext-menue nb-listen-menue" style={{ left: menue.x, top: menue.y }} role="menu">
          {menue.loeschen ? (
            <>
              <p className="nb-leise">{t('„{name}“ in den Papierkorb des Laborbuchs legen?', { name: menue.name })}</p>
              <button type="button" role="menuitem" className="kontext-gefahr" onClick={() => void loesche(menue.name)}>
                {t('Ja, in den Papierkorb')}
              </button>
              <button type="button" role="menuitem" onClick={() => setMenue(null)}>
                {t('Abbrechen')}
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" onClick={() => (setUmbenennen({ alt: menue.name, wert: menue.name }), setMenue(null))}>
                {t('Umbenennen')}
              </button>
              <div className="nb-menue-projekt">
                <span>{t('Projekt')}</span>
                <select value={liste?.find((n) => n.name === menue.name)?.projekt ?? ''} onChange={(e) => void setzeProjekt(menue.name, e.target.value)}>
                  <option value="">{t('ohne Projekt')}</option>
                  {props.projekte.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <hr />
              <button type="button" role="menuitem" className="kontext-gefahr" onClick={() => setMenue({ ...menue, loeschen: true })}>
                {t('In den Papierkorb …')}
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  )
}
