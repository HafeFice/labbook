// Brücke des Fensters Laborbuch NMR (src/preload/nmr.ts)
import type { AndockStand } from '../../../shared/typen'
export type { AndockStand }
export type Paket = {
  pfad: string
  experiment: string
  experimente: string[]
  acqus: string
  procs: string
  titel: string
  fid: Uint8Array
  r1: Uint8Array | null
  fremd?: boolean // anderes Format als TopSpin, von der App umgerechnet
  zweiD?: { proc2s: string; acqu2s: string; rr: Uint8Array | null; ir?: Uint8Array | null; ser: Uint8Array | null } // 2D: TopSpins 2rr (und 2ir für die Phase in F2), sonst die Rohdaten
}
export type Geladen = {
  paket: Paket
  name: string
  auswertung: { daten: unknown; stempel: unknown } | null
  ordner: string | null
  nr: string | null
  titel: string
  farbe?: string | null // Farbe des Projekts, zu dem der Eintrag gehört
}
type NmrApi = {
  sprache: 'de' | 'en'
  laden(experiment?: string): Promise<Geladen | { fehler: string }>
  weitere(): Promise<{ pfad: string; name: string }[]>
  fremd(pfad: string, experiment?: string): Promise<Paket | { fehler: string }>
  suche(text: string): Promise<{ pfad: string; name: string; geaendert: string }[]> // NMR-Messungen der Rohdaten, deren Name den Text enthält
  offene(): Promise<{ id: number; pfad: string; experiment: string; name: string }[]> // in anderen Reitern offene Messungen mit dem dort gezeigten Experiment
  speichern(daten: unknown, stempel: unknown): Promise<{ stempel: unknown } | { fehler: string }>
  inEintrag(z: { png?: Uint8Array; bericht?: string }): Promise<{ ok: string } | { fehler: string }>
  bildKopieren(png: Uint8Array): Promise<{ fehler: string } | null>
  textKopieren(text: string): Promise<{ fehler: string } | null>
  speichernUnter(daten: Uint8Array | string, vorschlag: string): Promise<{ pfad: string } | { fehler: string } | null>
  andock?: {
    stand(): Promise<AndockStand>
    bei(fn: (s: AndockStand) => void): () => void
    waehlen(id: number): void
    schliessen(id: number): void
    loesen(id: number): void
    gross(ja: boolean): void
    klein(ja: boolean): void
  }
}

declare global {
  interface Window {
    laborbuchNmr?: NmrApi
  }
}

export const nmr = window.laborbuchNmr as NmrApi
