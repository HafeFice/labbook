// Rückweg App → PowerPoint: Einträge als Folien (A4 hoch). Aussehen wie das PDF (Wahl vom 28.10.2026: Entwurf 5
// mit der Tabelle aus Entwurf 4, „in PowerPoint genauso“): Kopfband mit Verlauf (als Bild, PowerPoint-Formen können
// den Verlauf nicht), nummerierte Abschnitte, Stofftabelle mit getöntem Kopf, Unterschriften, Bilder des Eintrags,
// Fußzeile. Was auf welche Folie kommt, steht in src/shared/pptAufbau.ts. Das hier läuft im Fenster, weil pptxgenjs
// für SVG-Bilder (Schemata aus dem Zeichner) ein Canvas braucht; gespeichert wird über den Hauptprozess mit Dialog.
import { api } from './api'
import { alsHex, kopfGrundfarbe, kopfStil } from './farben'
import { bilderFuerExport } from './Bilder'
import { getoent } from './pdfSchreiben'
import { t } from '../../shared/sprache'
import { farbeSechs } from '../../shared/schriftfarbe'
import { eintragInhalt, rasterBreitePx, verteile, FOLIE, SCHRIFT, type BildMasse, type Lauf, type Platziert, type Absatz } from '../../shared/pptAufbau'

const ZOLL = 1 / 2.54 // pptxgenjs rechnet in Zoll
const SCHRIFTART = 'Aptos'

type Bild = { daten: string; masse: BildMasse }

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

async function ladeBild(pfad: string): Promise<Bild | null> {
  // Bilder des Eintrags kommen schon gezeichnet als data:-Adresse
  if (pfad.startsWith('data:'))
    return new Promise((ok) => {
      const img = new Image()
      img.onload = () => ok({ daten: pfad, masse: { breitePx: img.naturalWidth || 300, hoehePx: img.naturalHeight || 150 } })
      img.onerror = () => ok(null)
      img.src = pfad
    })
  const b = await api.bildLesen(pfad)
  if ('fehler' in b) return null
  const url = URL.createObjectURL(new Blob([b.daten as BlobPart], { type: b.typ }))
  try {
    const masse = await new Promise<BildMasse>((ok, nein) => {
      const img = new Image()
      img.onload = () => ok({ breitePx: img.naturalWidth || 300, hoehePx: img.naturalHeight || 150 })
      img.onerror = () => nein(new Error('Bild lässt sich nicht lesen'))
      img.src = url
    })
    return { daten: `data:${b.typ};base64,${base64(b.daten)}`, masse }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

type TextTeil = { text: string; options: Record<string, unknown> }

// Läufe in Textteile für pptxgenjs; ein Zeilenwechsel im Text wird ein Umbruch
function teile(laeufe: Lauf[], basis: Record<string, unknown>): TextTeil[] {
  const aus: TextTeil[] = []
  for (const l of laeufe) {
    const o: Record<string, unknown> = { ...basis }
    if (l.fett) o.bold = true
    if (l.kursiv) o.italic = true
    if (l.unter) o.underline = { style: 'sng' }
    if (l.durch) o.strike = 'sngStrike'
    if (l.tief) o.subscript = true
    if (l.hoch) o.superscript = true
    if (l.grau) o.color = '6E7781'
    if (l.farbe) o.color = farbeSechs(l.farbe)
    l.text.split('\n').forEach((stueck, i) => {
      if (i === 0 && !stueck) return
      aus.push({ text: stueck || ' ', options: i > 0 ? { ...o, softBreakBefore: true } : { ...o } })
    })
  }
  return aus
}

function absatzTeile(absaetze: Absatz[], schrift = SCHRIFT.text): TextTeil[] {
  const aus: TextTeil[] = []
  absaetze.forEach((a, i) => {
    const zeichen = { fontSize: a.art === 'ueberschrift' ? schrift + 1 : schrift }
    // Absatzangaben nur am ersten Teil: pptxgenjs beginnt sonst mit jedem Teil einen neuen Absatz
    const absatz: Record<string, unknown> = { paraSpaceBefore: a.abstand ? 6 : a.art === 'ueberschrift' && i > 0 ? 4 : 0 }
    if (a.art === 'punkt') Object.assign(absatz, { bullet: { indent: 14 }, indentLevel: a.ebene })
    if (a.art === 'nummer') Object.assign(absatz, { bullet: { type: 'number', indent: 16 }, indentLevel: a.ebene })
    const t = teile(a.laeufe, zeichen)
    if (!t.length) t.push({ text: ' ', options: { ...zeichen } })
    // der letzte Teil beendet den Absatz
    Object.assign(t[0].options, absatz)
    if (i < absaetze.length - 1) t[t.length - 1].options.breakLine = true
    aus.push(...t)
  })
  return aus
}

function farbeOhneRaute(f: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(f.trim())
  return m ? m[1].toUpperCase() : '0E2841'
}

type Folie = {
  addText: (t: unknown, o: Record<string, unknown>) => void
  addShape: (s: unknown, o: Record<string, unknown>) => void
  addImage: (o: Record<string, unknown>) => void
  addTable: (z: unknown, o: Record<string, unknown>) => void
  addNotes: (t: string) => void
}

// Kopfband wie im PDF und in der App: Verlauf in der Projektfarbe als Bild (CSS .band in pdfSchreiben.ts)
const BAND_H = 1.75
function kopfBand(projektFarbe: string): string {
  const s = kopfStil(projektFarbe) as Record<string, string>
  const b = 1600
  const h = Math.round((b * BAND_H) / FOLIE.breite)
  const c = document.createElement('canvas')
  c.width = b
  c.height = h
  const g = c.getContext('2d')!
  // linear-gradient(118deg …): 0° zeigt nach oben, im Uhrzeigersinn; Länge der Verlaufslinie wie in CSS
  const w = (118 * Math.PI) / 180
  const dx = Math.sin(w)
  const dy = -Math.cos(w)
  const l = Math.abs(b * dx) + Math.abs(h * dy)
  const lin = g.createLinearGradient(b / 2 - (dx * l) / 2, h / 2 - (dy * l) / 2, b / 2 + (dx * l) / 2, h / 2 + (dy * l) / 2)
  lin.addColorStop(0, s['--kopf-dunkel'])
  lin.addColorStop(0.62, s['--kopf-mitte'])
  lin.addColorStop(1, s['--kopf-hell'])
  g.fillStyle = lin
  g.fillRect(0, 0, b, h)
  // Glanz oben links und ein warmer Schein unten rechts (elliptisch, wie die radial-gradient im CSS)
  const schein = (mx: number, my: number, rx: number, ry: number, farbe: string, bis: number) => {
    g.save()
    g.translate(mx, my)
    g.scale(1, ry / rx)
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx)
    rg.addColorStop(0, farbe)
    rg.addColorStop(bis, 'rgba(0, 0, 0, 0)')
    g.fillStyle = rg
    g.fillRect(-mx, -my * (rx / ry), b, h * (rx / ry))
    g.restore()
  }
  schein(0, 0, 0.9 * b, 1.6 * h, `rgb(${s['--kopf-glanz']} / 0.38)`, 0.55)
  schein(b, h, 0.7 * b, 1.2 * h, 'rgba(255, 160, 120, 0.12)', 0.6)
  return c.toDataURL('image/png')
}

function kopf(folie: Folie, inhalt: { nr: string; titel: string; datum: string; projekt: string }, band: string, linie: unknown) {
  folie.addImage({ data: band, x: 0, y: 0, w: FOLIE.breite * ZOLL, h: BAND_H * ZOLL })
  const feld = { fontFace: SCHRIFTART, fontSize: 6.5, bold: true, color: 'FFFFFF', transparency: 28, charSpacing: 1.2 }
  const block = (x: number, w: number, oben: string, unten: TextTeil[]) =>
    folie.addText([{ text: oben.toUpperCase(), options: { ...feld, breakLine: true } }, ...unten], { x: x * ZOLL, y: 0, w: w * ZOLL, h: BAND_H * ZOLL, valign: 'middle', margin: 0, fontFace: SCHRIFTART })
  block(0.5, 3.4, t('Laborbuch-Nr.'), [{ text: inhalt.nr, options: { fontSize: 19, bold: true, color: 'FFFFFF' } }])
  block(4.45, 10.9, t('Kurzbezeichnung'), [
    { text: inhalt.titel, options: { fontSize: 12, bold: true, color: 'FFFFFF', breakLine: !!inhalt.projekt } },
    ...(inhalt.projekt ? [{ text: inhalt.projekt, options: { fontSize: 8, color: 'FFFFFF', transparency: 20 } }] : [])
  ])
  block(15.85, 2.9, t('Datum'), [{ text: inhalt.datum, options: { fontSize: 10, bold: true, color: 'FFFFFF' } }])
  // feine weiße Trennlinien zwischen den Feldern
  for (const x of [3.95, 15.35]) folie.addShape(linie, { x: x * ZOLL, y: 0, w: 0, h: BAND_H * ZOLL, line: { color: 'FFFFFF', width: 0.75, transparency: 78 } })
}

// Fußzeile wie im PDF: Nummer und Kurzbezeichnung links, Folie n von m rechts, darüber eine feine Linie
function fuss(folie: Folie, inhalt: { nr: string; titel: string }, seite: string, linie: unknown) {
  const y = FOLIE.hoehe - 0.65
  const b = FOLIE.breite - 2 * FOLIE.rand
  folie.addShape(linie, { x: FOLIE.rand * ZOLL, y: y * ZOLL, w: b * ZOLL, h: 0, line: { color: 'E3E6EA', width: 0.5 } })
  const text = { fontFace: SCHRIFTART, fontSize: 7, color: '8C959F', margin: 0, valign: 'top' }
  folie.addText(`${inhalt.nr}${inhalt.titel ? ` · ${inhalt.titel}` : ''}`, { ...text, x: FOLIE.rand * ZOLL, y: (y + 0.1) * ZOLL, w: (b * 0.7) * ZOLL, h: 0.4 * ZOLL })
  if (seite) folie.addText(seite, { ...text, x: (FOLIE.rand + b * 0.7) * ZOLL, y: (y + 0.1) * ZOLL, w: (b * 0.3) * ZOLL, h: 0.4 * ZOLL, align: 'right' })
}

function setze(folie: Folie, p: Platziert, bilder: Map<string, Bild | null>, farbe: string) {
  const ort = { x: p.x * ZOLL, y: p.y * ZOLL, w: p.b * ZOLL }
  if (p.art === 'abschnitt') {
    // wie Entwurf 5: Nummer grau, Titel in der Projektfarbe
    const zeile = { y: ort.y, h: p.h * ZOLL, fontFace: SCHRIFTART, fontSize: SCHRIFT.abschnitt, bold: true, valign: 'bottom', margin: 0 }
    if (p.nr) folie.addText(String(p.nr), { ...zeile, x: ort.x, w: 0.55 * ZOLL, color: '8C959F' })
    folie.addText(p.text, { ...zeile, x: ort.x + (p.nr ? 0.55 * ZOLL : 0), w: ort.w - (p.nr ? 0.55 * ZOLL : 0), color: farbe })
  } else if (p.art === 'text') {
    folie.addText(absatzTeile(p.absaetze, p.klein ? SCHRIFT.klein : SCHRIFT.text), { ...ort, h: p.h * ZOLL, fontFace: SCHRIFTART, color: p.klein ? '57606A' : '1F2328', valign: 'top', margin: 0 })
  } else if (p.art === 'tabelle' && p.arten) {
    // Stofftabelle wie im PDF: getönter Kopf, feine Linien unter den Zeilen, Stufen in der Projektfarbe
    const linie = { pt: 0.5, color: 'EEF1F4' }
    const ohne = { type: 'none' }
    const kopfGrund = getoent(`#${farbe}`, 0.09).slice(1)
    const zeilen = p.zeilen.map((z, i) => {
      const art = p.arten![i]
      // winzige Schrift, sonst macht PowerPoint die leere Zeile so hoch wie eine mit Text
      if (art === 'luecke') return [{ text: '', options: { colspan: z.length, fontSize: 1, border: [ohne, ohne, ohne, ohne] } }]
      if (art === 'stufe')
        return [{ text: teile(z[0], {}), options: { colspan: z.length, bold: true, color: farbe, fontSize: SCHRIFT.tabelle - 1, border: [ohne, ohne, ohne, ohne] } }]
      return z.map((zelle, k) => ({
        text: teile(zelle, {}).length ? teile(zelle, {}) : '',
        options: {
          align: p.rechts?.[k] ? 'right' : 'left',
          ...(art === 'kopf' ? { fill: { color: kopfGrund }, color: farbe, bold: true, fontSize: SCHRIFT.tabelle - 1.5 } : {}),
          border: [ohne, ohne, art === 'kopf' ? ohne : linie, ohne]
        }
      }))
    })
    folie.addTable(zeilen, {
      ...ort,
      colW: p.spalten.map((s) => s * p.b * ZOLL),
      rowH: p.hoehen.map((h) => h * ZOLL),
      fontFace: SCHRIFTART,
      fontSize: SCHRIFT.tabelle,
      color: '1F2328',
      valign: 'middle',
      margin: [0, 0.06, 0, 0.06],
      autoPage: false
    })
  } else if (p.art === 'tabelle') {
    const zeilen = p.zeilen.map((z, i) =>
      z.map((zelle) => ({
        text: teile(zelle, {}).length ? teile(zelle, {}) : '',
        options: { bold: p.kopf && i === 0, fill: p.kopf && i === 0 ? { color: 'F4F7FA' } : undefined }
      }))
    )
    folie.addTable(zeilen, {
      ...ort,
      colW: p.spalten.map((s) => s * p.b * ZOLL),
      fontFace: SCHRIFTART,
      fontSize: SCHRIFT.tabelle,
      color: '1F2328',
      valign: 'top',
      margin: [0.02, 0.05, 0.02, 0.05],
      border: { type: 'none' },
      autoPage: false
    })
  } else {
    // Schema ohne Rahmen; Unterschrift mittig unter dem Bild (beim Schema über die ganze Breite)
    const bild = bilder.get(p.pfad)
    if (bild) folie.addImage({ data: bild.daten, x: ort.x, y: ort.y, w: ort.w, h: p.h * ZOLL })
    if (p.unter.length) {
      const ub = p.flaeche ? FOLIE.breite - 2 * FOLIE.rand : Math.max(p.b, 3)
      const ux = p.flaeche ? FOLIE.rand : p.x + p.b / 2 - ub / 2
      folie.addText(teile(p.unter, {}), {
        x: ux * ZOLL,
        y: (p.y + p.h + 0.06) * ZOLL,
        w: ub * ZOLL,
        h: Math.max(p.unterH, 0.35) * ZOLL,
        fontFace: SCHRIFTART,
        fontSize: SCHRIFT.beschriftung,
        color: '57606A',
        align: 'center',
        valign: 'top',
        margin: 0
      })
    }
  }
}

export type ExportStand = { fertig: number; gesamt: number; nr: string }

// Einträge in der gegebenen Reihenfolge als PowerPoint (ArrayBuffer); farbeVon liefert die Projektfarbe
export async function alsPowerPoint(ordnerListe: string[], farbeVon: (projekt: string) => string, stand?: (s: ExportStand) => void): Promise<{ daten: ArrayBuffer; folien: number; fehlend: string[] }> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pres = new PptxGenJS()
  pres.defineLayout({ name: 'A4_HOCH', width: FOLIE.breite * ZOLL, height: FOLIE.hoehe * ZOLL })
  pres.layout = 'A4_HOCH'
  pres.title = 'Laborbuch'
  const fehlend: string[] = []
  let folienAnzahl = 0
  for (let i = 0; i < ordnerListe.length; i++) {
    const ordner = ordnerListe[i]
    const e = await api.eintrag(ordner)
    if (!e) {
      fehlend.push(ordner)
      continue
    }
    stand?.({ fertig: i, gesamt: ordnerListe.length, nr: e.nr })
    // wie im PDF: die Bilder des Eintrags zu viert in einer Reihe
    const eigene = (await bilderFuerExport(ordner, e.felder)).map((b) => ({ pfad: b.daten, breitePx: rasterBreitePx(b), unterschrift: b.unterschrift, ansatz: b.ansatz }))
    const inhalt = eintragInhalt(ordner, e.felder, e.text, { bilder: eigene })
    const bilder = new Map<string, Bild | null>()
    for (const b of inhalt.bloecke) if (b.art === 'bild' && !bilder.has(b.pfad)) bilder.set(b.pfad, await ladeBild(b.pfad))
    const folien = verteile(inhalt.bloecke, (pfad) => bilder.get(pfad)?.masse ?? null, { abschnittAbstand: 0.5 })
    const projektFarbe = farbeVon(inhalt.projekt)
    const farbe = farbeOhneRaute(alsHex(kopfGrundfarbe(projektFarbe)))
    const band = kopfBand(projektFarbe)
    folien.forEach((teil, k) => {
      const folie = pres.addSlide() as unknown as Folie
      kopf(folie, inhalt, band, pres.ShapeType.line)
      fuss(folie, inhalt, folien.length > 1 ? t('Folie {n} von {m}', { n: k + 1, m: folien.length }) : '', pres.ShapeType.line)
      for (const p of teil) setze(folie, p, bilder, farbe)
      folie.addNotes(inhalt.notizen)
      folienAnzahl++
    })
  }
  stand?.({ fertig: ordnerListe.length, gesamt: ordnerListe.length, nr: '' })
  const daten = (await pres.write({ outputType: 'arraybuffer' })) as ArrayBuffer
  return { daten, folien: folienAnzahl, fehlend }
}
