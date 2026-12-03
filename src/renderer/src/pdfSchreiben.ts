// Export als PDF: dieselben Seiten wie beim PowerPoint-Export (Aufteilung aus src/shared/pptAufbau.ts), hier als
// HTML mit fest gesetzten Elementen in cm. Bilder werden nicht eingebettet, sondern über lbdatei: aus dem Vault
// geladen; gedruckt wird im Hauptprozess (printToPDF in einem unsichtbaren Fenster ohne JavaScript).
// Aussehen nach Rückmeldung vom 28.10.2026: Kopf als durchlaufendes Band wie in der App, Schrift eine Stufe
// kleiner, Abschnitte mit Linie und mehr Luft davor, Schema im Rahmen, die Bilder des Eintrags zu viert in einer
// Reihe (so, wie sie in der App zu sehen sind, als data:-Adresse), Literatur.
import { api } from './api'
import { dateiAdresse } from './markdown'
import { alsHex, kopfGrundfarbe, kopfVerlauf } from './farben'
import { bilderFuerExport } from './Bilder'
import { eintragInhalt, rasterBreitePx, verteile, FOLIE, SCHRIFT, type Absatz, type BildMasse, type Lauf, type Platziert } from '../../shared/pptAufbau'
import type { ExportStand } from './pptSchreiben'
import { sprache, t } from '../../shared/sprache'
import { FARBWERT } from '../../shared/schriftfarbe'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const cm = (x: number) => `${x.toFixed(3)}cm`
// Bilder des Eintrags kommen schon gezeichnet als data:-Adresse, alles andere aus dem Vault
const quelle = (pfad: string) => (pfad.startsWith('data:') ? pfad : dateiAdresse(pfad))

function messe(pfad: string): Promise<BildMasse | null> {
  return new Promise((ok) => {
    const img = new Image()
    img.onload = () => ok({ breitePx: img.naturalWidth || 300, hoehePx: img.naturalHeight || 150 })
    img.onerror = () => ok(null)
    img.src = quelle(pfad)
  })
}

// Farbe mit Weiß gemischt (Kopf der Stofftabelle: Projektfarbe zu 9 %)
export function getoent(hex: string, anteil: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#F4F7FA'
  const n = parseInt(m[1], 16)
  const mische = (c: number) => Math.round(255 - (255 - c) * anteil)
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => mische(c).toString(16).padStart(2, '0')).join('').toUpperCase()
}

function laeufe(ls: Lauf[]): string {
  return ls
    .map((l) => {
      // mehrere Leerzeichen bleiben stehen (Produktzeile), wie in PowerPoint
      let t = esc(l.text)
        .replace(/\n/g, '<br>')
        .replace(/ {2,}/g, (m) => '&nbsp;'.repeat(m.length - 1) + ' ')
      if (l.tief) t = `<sub>${t}</sub>`
      if (l.hoch) t = `<sup>${t}</sup>`
      if (l.unter) t = `<u>${t}</u>`
      if (l.durch) t = `<s>${t}</s>`
      if (l.kursiv) t = `<i>${t}</i>`
      if (l.fett) t = `<b>${t}</b>`
      if (l.grau) t = `<span class="grau">${t}</span>`
      if (l.farbe && FARBWERT.test(l.farbe)) t = `<span style="color:${l.farbe}">${t}</span>`
      return t
    })
    .join('')
}

function absaetze(as: Absatz[]): string {
  const nummern: number[] = []
  return as
    .map((a) => {
      const klasse = [a.abstand ? 'abstand' : '', a.art === 'ueberschrift' ? 'ueber' : ''].filter(Boolean).join(' ')
      const einzug = a.art === 'punkt' || a.art === 'nummer' ? ` style="padding-left:${(0.5 * (a.ebene + 1)).toFixed(2)}cm"` : ''
      nummern.length = a.ebene + 1
      const zeichen = a.art === 'punkt' ? '•' : a.art === 'nummer' ? `${(nummern[a.ebene] = (nummern[a.ebene] ?? 0) + 1)}.` : ''
      return `<p class="${klasse}"${einzug}>${zeichen ? `<span class="zeichen">${zeichen}</span>` : ''}${laeufe(a.laeufe) || '&nbsp;'}</p>`
    })
    .join('')
}

function element(p: Platziert, farbe: string): string {
  const ort = `left:${cm(p.x)};top:${cm(p.y)};width:${cm(p.b)}`
  // Abschnitt wie in Entwurf 5: Nummer grau, Titel in der Projektfarbe
  if (p.art === 'abschnitt') return `<div class="el abschnitt" style="${ort};height:${cm(p.h)}">${p.nr ? `<span class="nr">${p.nr}</span>` : ''}<span style="color:${farbe}">${esc(p.text)}</span></div>`
  if (p.art === 'text') return `<div class="el text${p.klein ? ' klein' : ''}" style="${ort}">${absaetze(p.absaetze)}</div>`
  if (p.art === 'tabelle' && p.arten) {
    // Stofftabelle wie in Entwurf 4: getönter Kopf, feine Linien, Stufen in der Projektfarbe, Lücke vor jeder weiteren
    const spalten = p.spalten.map((s) => `<col style="width:${(s * 100).toFixed(2)}%">`).join('')
    const zeilen = p.zeilen
      .map((z, i) => {
        const art = p.arten![i]
        const hoch = `height:${cm(p.hoehen[i])}`
        if (art === 'luecke') return `<tr class="luecke" style="${hoch}"><td colspan="${z.length}"></td></tr>`
        if (art === 'stufe') return `<tr class="stufe" style="${hoch};color:${farbe}"><td colspan="${z.length}">${laeufe(z[0])}</td></tr>`
        const zellen = z.map((c, k) => `<td${p.rechts?.[k] ? ' class="r"' : ''}>${laeufe(c)}</td>`).join('')
        return `<tr class="${art}" style="${hoch}${art === 'kopf' ? `;background:${getoent(farbe, 0.09)};color:${farbe}` : ''}">${zellen}</tr>`
      })
      .join('')
    return `<table class="el stoffe" style="${ort}"><colgroup>${spalten}</colgroup>${zeilen}</table>`
  }
  if (p.art === 'tabelle') {
    const spalten = p.spalten.map((s) => `<col style="width:${(s * 100).toFixed(2)}%">`).join('')
    const zeilen = p.zeilen.map((z, i) => `<tr${p.kopf && i === 0 ? ' class="kopfzeile"' : ''}>${z.map((c) => `<td>${laeufe(c)}</td>`).join('')}</tr>`).join('')
    return `<table class="el" style="${ort}"><colgroup>${spalten}</colgroup>${zeilen}</table>`
  }
  // Schema ohne Rahmen; Unterschrift mittig unter dem Bild (beim Schema über die ganze Breite)
  const bild = `<img class="el" src="${esc(quelle(p.pfad))}" style="${ort};height:${cm(p.h)}" alt="">`
  const ub = p.flaeche ? FOLIE.breite - 2 * FOLIE.rand : Math.max(p.b, 3)
  const ux = p.flaeche ? FOLIE.rand : p.x + p.b / 2 - ub / 2
  const unter = p.unter.length ? `<div class="el unter" style="left:${cm(ux)};top:${cm(p.y + p.h + 0.06)};width:${cm(ub)}">${laeufe(p.unter)}</div>` : ''
  return bild + unter
}

const STIL = `
@page { size: ${FOLIE.breite}cm ${FOLIE.hoehe}cm; margin: 0 }
html, body { margin: 0; padding: 0 }
body { font-family: Aptos, 'Segoe UI Variable Text', 'Segoe UI', sans-serif; color: #1F2328; -webkit-print-color-adjust: exact; print-color-adjust: exact }
.seite { position: relative; width: ${FOLIE.breite}cm; height: ${FOLIE.hoehe}cm; overflow: hidden; break-after: page }
.seite:last-child { break-after: auto }
.el { position: absolute; margin: 0; box-sizing: border-box }
.band { left: 0; top: 0; width: ${FOLIE.breite}cm; height: 1.75cm; color: #fff; display: flex; align-items: stretch }
.band > div { display: flex; flex-direction: column; justify-content: center; padding: 0 0.5cm; min-width: 0 }
.band > div + div { border-left: 1px solid rgba(255, 255, 255, 0.22) }
.band .feld { font-size: 6.5pt; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.72; margin-bottom: 1pt }
.band .nr { font-size: 19pt; font-weight: 800; letter-spacing: 0.03em; line-height: 1 }
.band .mitte { flex: 1 }
.band .titel { font-size: 12pt; font-weight: 700; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.band .projekt { font-size: 8pt; opacity: 0.8; margin-top: 1pt }
.band .datum { font-size: 10pt; font-weight: 600 }
.fuss { left: ${FOLIE.rand}cm; width: ${FOLIE.breite - 2 * FOLIE.rand}cm; top: ${FOLIE.hoehe - 0.65}cm; display: flex; justify-content: space-between; font-size: 7pt; color: #8C959F; border-top: 0.5pt solid #E3E6EA; padding-top: 0.08cm }
/* Aussehen nach Entwurf 5 mit der Tabelle aus Entwurf 4 (Wahl vom 28.10.2026); PowerPoint zeichnet dasselbe */
.abschnitt { display: flex; align-items: flex-end; font-size: ${SCHRIFT.abschnitt}pt; font-weight: 700 }
.abschnitt .nr { display: inline-block; width: 0.55cm; color: #8C959F; font-weight: 600 }
.text { font-size: ${SCHRIFT.text}pt; line-height: 1.25 }
.text.klein { font-size: ${SCHRIFT.klein}pt; color: #57606A; line-height: 1.2 }
.text p { margin: 0; position: relative }
.text p.abstand { margin-top: 5pt }
.text p.ueber { font-size: ${SCHRIFT.text + 1}pt; margin-top: 4pt }
.text .zeichen { position: absolute; margin-left: -0.45cm; color: #8C959F }
.grau { color: #6E7781 }
table.el { border-collapse: collapse; table-layout: fixed; font-size: ${SCHRIFT.tabelle}pt; line-height: 1.25 }
table.el td { padding: 0.06cm 0.12cm; vertical-align: top; overflow-wrap: anywhere; border-bottom: 0.5pt solid #EEF1F4 }
table.el tr:last-child td { border-bottom: 0 }
table.el tr.kopfzeile td { background: #F4F7FA; font-weight: 700 }
table.el.stoffe { border-collapse: separate; border-spacing: 0; border-radius: 0.2cm; overflow: hidden }
table.el.stoffe td { padding: 0 0.15cm; vertical-align: middle; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
table.el.stoffe td.r { text-align: right }
table.el.stoffe tr.kopf td { font-size: ${SCHRIFT.tabelle - 1.5}pt; font-weight: 600; border-bottom: 0 }
table.el.stoffe tr.stufe td { font-size: ${SCHRIFT.tabelle - 1}pt; font-weight: 700; border-bottom: 0 }
table.el.stoffe tr.luecke td { padding: 0; border-bottom: 0 }
img.el { object-fit: contain }
.unter { font-size: ${SCHRIFT.beschriftung}pt; line-height: 1.2; color: #57606A; text-align: center }
sub, sup { font-size: 0.75em; line-height: 0 }
`

// Einträge in der gegebenen Reihenfolge als HTML-Seiten für den PDF-Druck
export async function alsPdfSeiten(ordnerListe: string[], farbeVon: (projekt: string) => string, stand?: (s: ExportStand) => void): Promise<{ html: string; seiten: number; fehlend: string[] }> {
  const fehlend: string[] = []
  const seiten: string[] = []
  for (let i = 0; i < ordnerListe.length; i++) {
    const ordner = ordnerListe[i]
    const e = await api.eintrag(ordner)
    if (!e) {
      fehlend.push(ordner)
      continue
    }
    stand?.({ fertig: i, gesamt: ordnerListe.length, nr: e.nr })
    const bilder = (await bilderFuerExport(ordner, e.felder)).map((b) => ({ pfad: b.daten, breitePx: rasterBreitePx(b), unterschrift: b.unterschrift, ansatz: b.ansatz }))
    const inhalt = eintragInhalt(ordner, e.felder, e.text, { nebenAlsSeite: true, bilder })
    const masse = new Map<string, BildMasse | null>()
    for (const b of inhalt.bloecke) if (b.art === 'bild' && !masse.has(b.pfad)) masse.set(b.pfad, await messe(b.pfad))
    const folien = verteile(inhalt.bloecke, (pfad) => masse.get(pfad) ?? null, { abschnittAbstand: 0.5 })
    const projektFarbe = farbeVon(inhalt.projekt)
    const farbe = alsHex(kopfGrundfarbe(projektFarbe))
    folien.forEach((teil, k) => {
      const kopf = [
        `<div class="el band" style="background:${kopfVerlauf(projektFarbe)}">`,
        `<div><span class="feld">${esc(t('Laborbuch-Nr.'))}</span><span class="nr">${esc(inhalt.nr)}</span></div>`,
        `<div class="mitte"><span class="feld">${esc(t('Kurzbezeichnung'))}</span><span class="titel">${esc(inhalt.titel)}</span>${inhalt.projekt ? `<span class="projekt">${esc(inhalt.projekt)}</span>` : ''}</div>`,
        `<div><span class="feld">${esc(t('Datum'))}</span><span class="datum">${esc(inhalt.datum)}</span></div>`,
        `</div>`,
        `<div class="el fuss"><span>${esc(inhalt.nr)}${inhalt.titel ? ` · ${esc(inhalt.titel)}` : ''}</span><span>${folien.length > 1 ? esc(t('Seite {n} von {m}', { n: k + 1, m: folien.length })) : ''}</span></div>`
      ].join('')
      seiten.push(`<section class="seite">${kopf}${teil.map((p) => element(p, farbe)).join('')}</section>`)
    })
  }
  stand?.({ fertig: ordnerListe.length, gesamt: ordnerListe.length, nr: '' })
  const html = `<!doctype html><html lang="${sprache()}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src lbdatei: data:; style-src 'unsafe-inline'"><title>Laborbuch</title><style>${STIL}</style></head><body>${seiten.join('\n')}</body></html>`
  return { html, seiten: seiten.length, fehlend }
}
