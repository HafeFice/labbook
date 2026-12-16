// Laborbuch NMR: was zu einer Messung gespeichert wird (im Eintrag unter Dateien\<Messung>.nmr.json), damit beim
// nächsten Öffnen alles wieder so dasteht: Verarbeitung, Integrale mit Bezug, Peak-Schwelle, überlagerte Spektren.
// Die Rohdaten selbst bleiben unverändert in NMR\.
import { VORGABEN, type Einstellungen } from './verarbeitung.ts'
import type { Art } from './analyse.ts'

export type NmrIntegral = { von: number; bis: number; art?: Art; auto?: true } // art: von Hand gesetzte Multiplizität; auto: automatisch gesetzt
// versatz: senkrechte Verschiebung in der überlagerten Ansicht, als Anteil der Höhe des höchsten Signals im
// Hauptspektrum (0 = auf derselben Grundlinie); aus: gerade ausgeblendet
export type NmrUeberlagert = { pfad: string; experiment: string; verschiebung: number; versatz?: number; aus?: true }
// Peaks von Hand (Werkzeug K wie in MestReNova): aufgezogener Kasten; Peaks darin ab der Höhe min (Intensität) zählen
export type NmrPeakBereich = { von: number; bis: number; min: number }
export type NmrAuswertung = {
  version: 1
  messung: string
  experiment: string
  einstellungen: Einstellungen
  integrale: NmrIntegral[]
  bezug: { index: number; h: number } | null // welches Integral wie viele H hat
  peakSchwelle: number // Vielfaches des Rauschens
  peakAnteil?: number // automatische Peaks: Mindesthöhe in % des höchsten Signals der Probe; fehlt: 4 bei ¹H, sonst 0
  peaksAus: boolean
  peakBereiche: NmrPeakBereich[]
  peaksWeg: number[] // per Rechtsklick entfernte Peaks, ppm ohne Referenz-Verschiebung (bleiben weg, auch wenn neu referenziert wird)
  peaksHand: number[] // einzeln gesetzte Peaks (Werkzeug „Einzeln“): ppm ohne Referenz-Verschiebung; gilt der Gipfel an dieser Stelle
  stapeln: boolean // überlagerte Spektren gestapelt statt übereinander
  integralHoehe: number // Lage der Integralkurven, 0 unten bis 1 oben (Vorgabe hoch über den Peaks)
  integralGroesse?: number // Größe der Integralkurven, 1 = Vorgabe; fehlt: 1
  ueberlagert: NmrUeberlagert[]
  // Beschriftung des Lösungsmittels, gesetzt beim Referenzieren (Taste L): ppm ohne Referenz-Verschiebung, Text wie
  // „CDCl₃“ oder „H₂O“. Seit 0.99.3 wird nichts mehr von selbst als Lösungsmittel beschriftet.
  lmMarke?: { ppm: number; text: string }
}

export const INTEGRAL_HOEHE = 1

const zahl = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

const lmMarkeAus = (v: unknown): { ppm: number; text: string } | null => {
  if (!v || typeof v !== 'object') return null
  const x = v as Record<string, unknown>
  return typeof x.ppm === 'number' && Number.isFinite(x.ppm) && typeof x.text === 'string' && x.text.trim() ? { ppm: x.ppm, text: x.text.trim().slice(0, 40) } : null
}

// Bezug beim Ändern der Integralliste behalten (Rückmeldung vom 16.12.2026: nach einem neu gesetzten Integral sprangen
// alle Werte auf „kleinstes deutliches = 1 H“ zurück). Das Bezugsintegral wird in der neuen Liste gesucht, erst als
// dasselbe Objekt, sonst mit denselben Grenzen; ist es weg (entfernt, geteilt), gibt es keinen Bezug mehr.
export function bezugNach(alt: NmrIntegral[], neu: NmrIntegral[], bezug: NmrAuswertung['bezug']): NmrAuswertung['bezug'] {
  const b = bezug ? alt[bezug.index] : undefined
  if (!bezug || !b) return null
  let k = neu.indexOf(b)
  if (k < 0) k = neu.findIndex((i) => i.von === b.von && i.bis === b.bis)
  return k < 0 ? null : { index: k, h: bezug.h }
}

// gespeicherte Auswertung prüfen; Unbekanntes oder Falsches fällt auf die Vorgaben zurück
export function leseAuswertung(roh: unknown, messung: string, experiment: string): NmrAuswertung | null {
  if (!roh || typeof roh !== 'object') return null
  const r = roh as Record<string, unknown>
  if (r.version !== 1 || r.messung !== messung || r.experiment !== experiment) return null
  const e = (r.einstellungen ?? {}) as Record<string, unknown>
  const einstellungen: Einstellungen = {
    fenster: e.fenster === 'keine' || e.fenster === 'gauss' ? e.fenster : 'exp',
    lb: zahl(e.lb, VORGABEN.lb),
    gb: zahl(e.gb, VORGABEN.gb),
    si: zahl(e.si, VORGABEN.si),
    ph0: zahl(e.ph0, 0),
    ph1: zahl(e.ph1, 0),
    basislinie: e.basislinie === 'keine' ? 'keine' : e.basislinie === 'polynom' ? 'polynom' : 'whittaker',
    basislinieGlaette: zahl(e.basislinieGlaette, VORGABEN.basislinieGlaette),
    basislinieOrdnung: Math.min(6, Math.max(1, Math.round(zahl(e.basislinieOrdnung, VORGABEN.basislinieOrdnung)))),
    glaetten: zahl(e.glaetten, 0),
    verschiebung: zahl(e.verschiebung, 0),
    ...(e.spiegeln === true ? { spiegeln: true } : {})
  }
  const integrale = (Array.isArray(r.integrale) ? r.integrale : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .filter((x) => typeof x.von === 'number' && typeof x.bis === 'number')
    .map((x) => ({ von: x.von as number, bis: x.bis as number, ...(typeof x.art === 'string' ? { art: x.art as Art } : {}), ...(x.auto === true ? { auto: true as const } : {}) }))
  const b = r.bezug as Record<string, unknown> | null
  return {
    version: 1,
    messung,
    experiment,
    einstellungen,
    integrale,
    bezug: b && typeof b.index === 'number' && typeof b.h === 'number' ? { index: b.index, h: b.h } : null,
    peakSchwelle: zahl(r.peakSchwelle, 10),
    peaksAus: r.peaksAus === true,
    peakBereiche: (Array.isArray(r.peakBereiche) ? r.peakBereiche : [])
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
      .filter((x) => [x.von, x.bis, x.min].every((v) => typeof v === 'number' && Number.isFinite(v)))
      .map((x) => ({ von: x.von as number, bis: x.bis as number, min: x.min as number })),
    peaksWeg: (Array.isArray(r.peaksWeg) ? r.peaksWeg : []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
    peaksHand: (Array.isArray(r.peaksHand) ? r.peaksHand : []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
    stapeln: r.stapeln === true,
    integralHoehe: Math.min(1, Math.max(0, zahl(r.integralHoehe, INTEGRAL_HOEHE))),
    ...(typeof r.integralGroesse === 'number' && Number.isFinite(r.integralGroesse) ? { integralGroesse: Math.min(4, Math.max(0.25, r.integralGroesse)) } : {}),
    ...(typeof r.peakAnteil === 'number' && Number.isFinite(r.peakAnteil) ? { peakAnteil: Math.min(50, Math.max(0, r.peakAnteil)) } : {}),
    ...(lmMarkeAus(r.lmMarke) ? { lmMarke: lmMarkeAus(r.lmMarke)! } : {}),
    ueberlagert: (Array.isArray(r.ueberlagert) ? r.ueberlagert : [])
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof x.pfad === 'string')
      .map((x) => ({ pfad: x.pfad as string, experiment: typeof x.experiment === 'string' ? x.experiment : '', verschiebung: zahl(x.verschiebung, 0), ...(zahl(x.versatz, 0) ? { versatz: zahl(x.versatz, 0) } : {}), ...(x.aus === true ? { aus: true as const } : {}) }))
  }
}

// Dateiname der Auswertung im Eintrag: Name der Messung (ohne .zip), dazu das Experiment
export function auswertungsName(messung: string, experiment: string): string {
  const basis = (messung.split('/').pop() ?? 'Messung').replace(/\.zip$/i, '')
  const exp = experiment ? `_${experiment.replace(/[\\/]/g, '_')}` : ''
  return `${basis}${exp}`.replace(/[^\p{L}\p{N} ._()-]/gu, '_').slice(0, 120) + '.nmr.json'
}
