// Molekülzeichner (Ketcher) für das Reaktionsschema eines Ansatzes. Läuft ganz offline: Indigo rechnet als WASM in
// der App, Strukturen gehen an keinen Dienst. Wird erst geladen, wenn er gebraucht wird (großes Paket).
import './ketcherVorgaben' // vor Ketcher: größere Standardschrift
import { useEffect, useRef, useState } from 'react'
import { Editor } from 'ketcher-react'
import { $getSelection, $isRangeSelection, $selectAll, type LexicalEditor } from 'lexical'
import type { Ketcher } from 'ketcher-core'
import { StandaloneStructServiceProvider } from 'ketcher-standalone/dist/binaryWasm'
import 'ketcher-react/dist/index.css'
import { alsTeil, teileMitSchritten, zerlegeRxn, type SchemaTeil } from '../../shared/schemaTeile'
import { api } from './api'
import { schreibtGerade } from './bearbeiten'
import { t } from '../../shared/sprache'
import { indigoTeilen } from './strukturen'

indigoTeilen(StandaloneStructServiceProvider) // Weiche für den gemeinsamen Indigo-Worker, bevor der erste Zeichner ihn übernimmt (siehe strukturen.ts)
const anbieter = new StandaloneStructServiceProvider()

// Im Zeichner: Methylgruppen als einfacher Strich (H-Beschriftung nur an Heteroatomen) und Aromaten wie in ChemDraw
// mit Doppelbindungen statt Kreis. Sonst bleibt Ketchers gut lesbare Bildschirmgröße.
const ANZEIGE = { showHydrogenLabels: 'Hetero', 'dearomatize-on-load': true }

// Pfeil wie in ChemDraw (gefüllte Spitze) als Standard, Wunsch: Ketcher nimmt den ersten sichtbaren Pfeil der
// Liste, deshalb ist der offene Pfeil ausgeblendet; die übrigen Pfeilarten bleiben.
const KNOEPFE = { 'reaction-arrow-open-angle': { hidden: true } }

// Gespeichertes Bild im Stil der Angewandten und der ACS-Zeitschriften (ACS Document 1996: Bindungslänge 14,4 pt,
// Linien 0,6 pt, Arial 10 pt, ohne Atomfarben); entspricht Ketchers Knopf "ACS Style", gilt aber nur für das Bild
// Der Nutzer wollte größere Schrift: Atombeschriftung 12 statt 10 pt.
const ACS_BILD = {
  'render-coloring': false,
  'render-font-size': 12,
  'render-font-size-unit': 'pt',
  'render-font-size-sub': 10,
  'render-font-size-sub-unit': 'pt',
  'image-resolution': 600,
  'bond-length': 14.4,
  'bond-length-unit': 'pt',
  'render-bond-thickness': 0.6,
  'render-bond-thickness-unit': 'pt',
  'render-bond-spacing': 0.18,
  'render-stereo-bond-width': 2,
  'render-stereo-bond-width-unit': 'pt',
  'render-hash-spacing': 2.5,
  'render-hash-spacing-unit': 'pt'
}

// Freier Text (Bedingungen, Beschriftungen aus ChemDraw) wird im Bild relativ zur Bindungslänge des Bildschirms
// gezeichnet (13 px bei 40 px Bindung), beim ACS-Bild also nur gut 4,5 pt neben 12-pt-Atomen. Für das Bild wird er
// deshalb in einer Kopie der Zeichnung vergrößert; die gespeicherte Zeichnung (.ket) bleibt, wie sie ist.
const TEXT_STANDARD_PX = 13
export function mitGroesseremText(ket: string, faktor = 2.2): string {
  try {
    type Teil = { text?: string; font?: { size?: number; family?: string } }
    type Knoten = {
      type?: string
      data?: { content?: string }
      paragraphs?: { parts?: Teil[] }[]
      boundingBox?: { width?: number; height?: number }
    }
    const k = JSON.parse(ket) as { root?: { nodes?: Knoten[] } }
    for (const knoten of k.root?.nodes ?? []) {
      if (knoten.type !== 'text') continue
      // neues Format (Ketcher 3): Absätze mit Teilen und font.size in px
      if (Array.isArray(knoten.paragraphs)) {
        for (const p of knoten.paragraphs) for (const t of p.parts ?? []) t.font = { ...t.font, size: Math.round((t.font?.size ?? TEXT_STANDARD_PX) * faktor) }
        if (knoten.boundingBox?.width) knoten.boundingBox.width *= faktor
        if (knoten.boundingBox?.height) knoten.boundingBox.height *= faktor
        continue
      }
      // älteres Format: Draft.js-Inhalt mit CUSTOM_FONT_SIZE_…px
      if (typeof knoten.data?.content !== 'string') continue
      const inhalt = JSON.parse(knoten.data.content) as { blocks?: { text?: string; inlineStyleRanges?: { offset: number; length: number; style: string }[] }[] }
      for (const block of inhalt.blocks ?? []) {
        const stile = (block.inlineStyleRanges ??= [])
        const mitGroesse = stile.filter((s) => /^CUSTOM_FONT_SIZE_\d+(\.\d+)?px$/.test(s.style))
        for (const s of mitGroesse) s.style = `CUSTOM_FONT_SIZE_${Math.round(parseFloat(s.style.slice(17)) * faktor)}px`
        if (!mitGroesse.length && block.text) stile.push({ offset: 0, length: block.text.length, style: `CUSTOM_FONT_SIZE_${Math.round(TEXT_STANDARD_PX * faktor)}px` })
      }
      knoten.data.content = JSON.stringify(inhalt)
    }
    return JSON.stringify(k)
  } catch {
    return ket
  }
}

// Indigo schneidet das Bild genau an den Atomen ab; Endstriche und Beschriftungen am Rand würden sonst angeschnitten
export function mitRand(svg: string, anteil = 0.05): string {
  const m = /<svg\b[^>]*>/.exec(svg)
  if (!m) return svg
  const kopf = m[0]
  const b = Number(/\bwidth="([\d.]+)/.exec(kopf)?.[1])
  const h = Number(/\bheight="([\d.]+)/.exec(kopf)?.[1])
  const vb = /\bviewBox="([-\d.]+)[ ,]+([-\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)"/.exec(kopf)
  if (!b || !h || !vb) return svg
  const [x, y, vw, vh] = vb.slice(1).map(Number)
  const r = Math.max(vw, vh) * anteil
  const neu = kopf
    .replace(/\bwidth="[\d.]+/, `width="${Math.round(b * (1 + (2 * r) / vw))}`)
    .replace(/\bheight="[\d.]+/, `height="${Math.round(h * (1 + (2 * r) / vh))}`)
    .replace(vb[0], `viewBox="${x - r} ${y - r} ${vw + 2 * r} ${vh + 2 * r}"`)
  return svg.slice(0, m.index) + neu + svg.slice(m.index + kopf.length)
}

// Das gespeicherte Bild soll genau so aussehen wie die Zeichnung in Ketcher (Wunsch): die Zeichenfläche von
// Ketcher selbst (SVG von Raphaël) ohne die unsichtbaren Hilfsflächen für Hover und Auswahl, eng um die Zeichnung
// geschnitten. Maße in Ketchers eigenen Einheiten, deshalb gleich groß, egal wie weit hineingezoomt war.
function leinwandSvg(): string | null {
  const svg = document.querySelector<SVGSVGElement>('.zeichner-flaeche [class*="intermediateCanvas"] > svg')
  const ctm = svg?.getScreenCTM()
  if (!svg || !ctm) return null
  const zurueck = ctm.inverse()
  const kopie = svg.cloneNode(true) as SVGSVGElement
  const original = [...svg.children]
  const kopien = [...kopie.children]
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  original.forEach((el, i) => {
    if (el.tagName === 'defs') return
    const stil = getComputedStyle(el)
    if (el.tagName === 'desc' || stil.display === 'none' || stil.visibility === 'hidden' || Number(stil.opacity) === 0) return kopien[i].remove()
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) return
    for (const [x, y] of [
      [r.left, r.top],
      [r.right, r.bottom]
    ]) {
      const p = new DOMPoint(x, y).matrixTransform(zurueck)
      x0 = Math.min(x0, p.x)
      y0 = Math.min(y0, p.y)
      x1 = Math.max(x1, p.x)
      y1 = Math.max(y1, p.y)
    }
  })
  if (!Number.isFinite(x0) || x1 - x0 < 1 || y1 - y0 < 1) return null
  const rand = 0.03 * Math.max(x1 - x0, y1 - y0) + 4
  const b = x1 - x0 + 2 * rand
  const h = y1 - y0 + 2 * rand
  kopie.setAttribute('viewBox', `${(x0 - rand).toFixed(2)} ${(y0 - rand).toFixed(2)} ${b.toFixed(2)} ${h.toFixed(2)}`)
  kopie.setAttribute('width', b.toFixed(2))
  kopie.setAttribute('height', h.toFixed(2))
  kopie.removeAttribute('style')
  kopie.removeAttribute('class')
  for (const el of kopie.querySelectorAll('[style]')) el.removeAttribute('style')
  return new XMLSerializer().serializeToString(kopie)
}

// chemdraw: ChemDraw-Datei, aus der die Zeichnung kommt (Feld chemdraw im Ansatz); null: in Ketcher geändert, die
// ChemDraw-Datei gilt nicht mehr; undefined: unverändert
export type ZeichnerErgebnis = { ket: string; svg: string; teile: SchemaTeil[]; leer: boolean; chemdraw?: string | null }

type Props = {
  titel: string
  anfang: string | null // bisherige Zeichnung (KET, Molfile, RXN oder base64-CDX)
  zusatz: string | null // Struktur aus ChemDraw (base64-CDX), die nach dem Öffnen dazukommt
  uebernehmen: (e: ZeichnerErgebnis) => Promise<string | null> // gibt eine Fehlermeldung zurück oder null
  ohneTabelle?: boolean // ohne das Häkchen für die Tabelle (z. B. Suche nach einem Grundgerüst im Stammbaum)
  schliessen: () => void
}

function istLeer(ket: string): boolean {
  try {
    const k = JSON.parse(ket) as { root?: { nodes?: unknown[] } }
    return !k.root?.nodes?.length
  } catch {
    return false
  }
}

// Edukte und Produkte der Reaktion mit Molmasse und Summenformel, lokal mit Indigo
async function bestimmeTeile(k: Ketcher): Promise<SchemaTeil[]> {
  if (!k.containsReaction()) return []
  const { edukte, produkte } = zerlegeRxn(await k.getRxn('v2000'))
  const teile: SchemaTeil[] = []
  for (const [seite, bloecke] of [
    ['edukt', edukte],
    ['produkt', produkte]
  ] as const) {
    for (const struct of bloecke) {
      const werte = await k.structService.calculate({ struct, properties: ['molecular-weight', 'gross'] })
      const smiles = await k.structService.convert({ struct, output_format: 'chemical/x-daylight-smiles' as never })
      teile.push(alsTeil(seite, smiles.struct, werte['molecular-weight'], werte.gross))
    }
  }
  // mehrere Schritte: Produkte und Edukte späterer Schritte in ihre Stufe (über die Lage der Pfeile)
  return teileMitSchritten(await k.getKet(), teile, async (s) => String((await k.structService.calculate({ struct: s, properties: ['gross'] })).gross ?? ''))
}

export default function Molekuelzeichner({ titel, anfang, zusatz, uebernehmen, schliessen, ohneTabelle }: Props) {
  const ketcher = useRef<Ketcher | null>(null)
  const [bereit, setBereit] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState('')
  const [tabelle, setTabelle] = useState(true)
  // Zeichnung beim Öffnen (KET): hat sich in Ketcher nichts geändert, bleibt eine vermerkte ChemDraw-Datei gültig
  const anfangKet = useRef<string | null>(null)

  // solange der Zeichner offen ist, schließt das X des Fensters ihn (wie „Abbrechen“) und nicht das Programm
  const schliessenRef = useRef(schliessen)
  schliessenRef.current = schliessen
  useEffect(() => {
    api.zeichnerOffen?.(true)
    const ab = api.beiZeichnerSchliessen?.(() => schliessenRef.current())
    return () => {
      api.zeichnerOffen?.(false)
      ab?.()
    }
  }, [])

  const fuegeEin = async (k: Ketcher, base64: string) => {
    try {
      await k.addFragment(base64)
    } catch (e) {
      setMeldung(t('Die Struktur aus ChemDraw ließ sich nicht lesen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }))
    }
  }

  // Ketcher meldet sich zweimal fertig (Editor für kleine und für große Moleküle); nur einmal laden
  const init = async (k: Ketcher) => {
    if (ketcher.current === k) return
    ketcher.current = k
    // nur beim Entwickeln für Tests erreichbar, im gebauten Programm nicht
    if (import.meta.env.DEV) (window as unknown as { __zeichner?: Ketcher }).__zeichner = k
    k.editor.setOptions(JSON.stringify(ANZEIGE))
    if (anfang) {
      try {
        await k.setMolecule(anfang)
      } catch (e) {
        setMeldung(t('Die bisherige Zeichnung ließ sich nicht öffnen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }))
      }
    }
    try {
      anfangKet.current = await k.getKet()
    } catch {
      anfangKet.current = null
    }
    if (zusatz) await fuegeEin(k, zusatz)
    setBereit(true)
  }

  const ausChemDraw = async () => {
    const k = ketcher.current
    if (!k) return
    setMeldung('')
    const r = await api.chemdrawLesen()
    if ('fehler' in r) return setMeldung(r.fehler)
    await fuegeEin(k, r.base64)
  }

  // Strg+V: ChemDraw legt keinen Text in die Zwischenablage, nur sein eigenes Format und ein Bild. Ohne Text fügt
  // die App das ChemDraw-Format ein; mit Text (Molfile, SMILES, Kopien aus Ketcher) macht es Ketcher selbst.
  useEffect(() => {
    const beimEinfuegen = (e: ClipboardEvent) => {
      if (!ketcher.current || schreibtGerade() || e.clipboardData?.getData('text/plain')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      void ausChemDraw()
    }
    window.addEventListener('paste', beimEinfuegen, true)
    return () => window.removeEventListener('paste', beimEinfuegen, true)
  })

  // Textfeld von Ketcher: eine gewählte Schriftgröße gilt dort nur für markierten Text, ohne Markierung passierte
  // nichts Sichtbares. Ist nichts markiert, wird vorher der ganze Text markiert, dann gilt die Größe für alles.
  useEffect(() => {
    const vorGroesse = (e: MouseEvent) => {
      const knopf = (e.target as HTMLElement | null)?.closest?.('button[data-testid$="-option"]')
      if (!knopf || !/^\d+-option$/.test(knopf.getAttribute('data-testid') ?? '')) return
      let feld: (HTMLElement & { __lexicalEditor?: LexicalEditor }) | null = null
      for (let p = knopf.parentElement; p && !feld; p = p.parentElement) feld = p.querySelector('[contenteditable="true"]')
      const ed = feld?.__lexicalEditor
      if (!ed) return
      ed.update(
        () => {
          const sel = $getSelection()
          if (!$isRangeSelection(sel) || sel.isCollapsed()) $selectAll()
        },
        { discrete: true }
      )
    }
    window.addEventListener('mousedown', vorGroesse, true)
    return () => window.removeEventListener('mousedown', vorGroesse, true)
  }, [])

  const fertig = async () => {
    const k = ketcher.current
    if (!k) return
    setLaeuft(true)
    setMeldung('')
    try {
      const ket = await k.getKet()
      const leer = istLeer(ket)
      // Bild genau wie im Zeichner (ohne Markierung); nur ohne Zeichenfläche (Peptidmodus) rechnet Indigo eins
      k.editor.selection(null)
      await new Promise((r) => requestAnimationFrame(r))
      const svg = leer
        ? ''
        : (leinwandSvg() ?? mitRand(await (await k.generateImage(mitGroesseremText(ket), { outputFormat: 'svg', ...ACS_BILD } as Parameters<Ketcher['generateImage']>[1])).text()))
      // im Peptidmodus (Makromoleküle) gibt es keine Reaktion zum Zerlegen
      const makro = !!(window as unknown as { isPolymerEditorTurnedOn?: boolean }).isPolymerEditorTurnedOn
      const teile = leer || !tabelle || makro ? [] : await bestimmeTeile(k)
      // in Ketcher geändert: die vermerkte ChemDraw-Datei gilt nicht mehr
      const cd = anfangKet.current !== null && ket !== anfangKet.current ? null : undefined
      const fehler = await uebernehmen({ ket, svg, teile, leer, chemdraw: cd })
      if (fehler) setMeldung(fehler)
      else schliessen()
    } catch (e) {
      setMeldung(e instanceof Error ? e.message : String(e))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <div className="zeichner" role="dialog" aria-modal="true" aria-label={titel}>
      <div className="zeichner-kopf">
        <strong>{titel}</strong>
        <button type="button" className="knopf zweit" onClick={ausChemDraw} disabled={!bereit} title={t('Aus ChemDraw kopierte Struktur einfügen · Strg+V')}>
          {t('Aus ChemDraw einfügen')}
        </button>
        {!ohneTabelle && (
          <label className="zeichner-option">
            <input type="checkbox" checked={tabelle} onChange={(e) => setTabelle(e.target.checked)} />
            {t('Stoffe und Molmassen in die Tabelle übernehmen')}
          </label>
        )}
        <span className="zeichner-meldung" role="status">
          {!bereit ? t('Zeichner wird geladen …') : meldung}
        </span>
        <button type="button" className="knopf" onClick={fertig} disabled={!bereit || laeuft}>
          {laeuft ? t('Übernimmt …') : t('Übernehmen')}
        </button>
        <button type="button" className="knopf zweit" onClick={schliessen}>
          {t('Abbrechen')}
        </button>
      </div>
      <div className="zeichner-flaeche">
        <Editor staticResourcesUrl="" structServiceProvider={anbieter} buttons={KNOEPFE} errorHandler={(m) => setMeldung(String(m))} onInit={init} />
      </div>
    </div>
  )
}
