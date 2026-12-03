// Womit die App eine Aufgabe erledigt: das eingebaute Werkzeug oder ein verbundenes Programm (apps.ts im
// Hauptprozess). Der Stand gilt je Rechner und kommt über die Brücke; alle Auswahlmenüs stellen gemeinsam um.
// "Apps verbinden" öffnet einen Dialog, der einmal im Fenster hängt (AppsVerbinden.tsx).
import { useEffect, useState } from 'react'
import type { AppArt, AppOrt, AppsStand } from '../../shared/typen'
import { api } from './api'

export type App = AppsStand['apps'][number]

// eingebautes Werkzeug je Ort, so heißt es im Menü
export const EINGEBAUT: Record<AppOrt, string> = {
  struktur: 'Ketcher',
  peptid: 'Sequenz',
  nmr: 'Laborbuch NMR',
  lcms: 'Laborbuch LC-MS'
}

export const ART_TEXT: Record<AppArt, string> = {
  struktur: 'Strukturen zeichnen',
  nmr: 'NMR-Spektren',
  lcms: 'LC-MS-Daten'
}

export function artFuer(ort: AppOrt): AppArt {
  return ort === 'peptid' ? 'struktur' : ort
}

const LEER: AppsStand = { apps: [], standard: {} }
let stand: AppsStand = LEER
let geladen: Promise<void> | null = null
const hoerer = new Set<(s: AppsStand) => void>()

// erst geladen, dann gilt der Stand (vorher sieht ein Wechsel auf ein Programm aus wie ein Umschalten, siehe
// PeptidAnsatz: dort ging ChemDraw sonst schon beim Öffnen eines Eintrags auf)
let istGeladen = false
export const appsGeladen = () => istGeladen

function setze(s: AppsStand): void {
  stand = s
  istGeladen = true
  for (const h of hoerer) h(s)
}

function lade(): Promise<void> {
  geladen ??= Promise.resolve()
    .then(() => api.apps.stand())
    .then(setze)
    .catch(() => undefined)
  return geladen
}

let abonniert = false
export function useApps(): AppsStand {
  const [s, setS] = useState(stand)
  useEffect(() => {
    hoerer.add(setS)
    void lade().then(() => setS(stand))
    if (!abonniert) {
      abonniert = true
      api.apps.beiAenderung?.(setze)
    }
    return () => {
      hoerer.delete(setS)
    }
  }, [])
  return s
}

// verbundene Programme, die an diesem Ort in Frage kommen
export function appsFuer(s: AppsStand, ort: AppOrt): App[] {
  return s.apps.filter((a) => a.art === artFuer(ort))
}

// gewähltes Programm an einem Ort; null: das eingebaute Werkzeug
export function gewaehlt(s: AppsStand, ort: AppOrt): App | null {
  const id = s.standard[ort]
  return (id && s.apps.find((a) => a.id === id && a.art === artFuer(ort))) || null
}

export async function waehle(ort: AppOrt, id: string | null): Promise<string | null> {
  const r = await api.apps.standard(ort, id)
  if ('fehler' in r) return r.fehler
  setze(r)
  return null
}

// Dialog "Apps verbinden": art oder arten eingrenzen (sonst alle), ort: dort gleich als Standard nehmen
export type VerbindenAnfrage = { art?: AppArt; arten?: AppArt[]; ort?: AppOrt }
const EREIGNIS = 'laborbuch:apps-verbinden'
export function oeffneVerbinden(anfrage: VerbindenAnfrage = {}): void {
  window.dispatchEvent(new CustomEvent<VerbindenAnfrage>(EREIGNIS, { detail: anfrage }))
}
export function beiVerbinden(fn: (a: VerbindenAnfrage) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<VerbindenAnfrage>).detail ?? {})
  window.addEventListener(EREIGNIS, h)
  return () => window.removeEventListener(EREIGNIS, h)
}

export function nachVerbinden(s: AppsStand): void {
  setze(s)
}
