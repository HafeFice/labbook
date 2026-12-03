// Moleküle aus den früheren ChemDraw-Zeichnungen im Laborbuch, damit schema_zeichnen ein Molekül, das der Nutzer schon
// gezeichnet hat, so ausgerichtet übernimmt wie er (Rückmeldung vom 08.11.2026: „die Moleküle ähnlich aussehen wie in meinen
// vorherigen Zeichnungen und nicht komplett in der Zeichenebene gedreht“; zum Umfang: „Erst das genau gleiche
// Molekül.“). Gleich heißt: derselbe vollständige Standard-InChIKey, also auch dieselbe Stereochemie und Protonierung;
// Tautomere und die Bindung an ein Metall unterscheidet er nicht (dafür gibt es den festen Schlüssel mit /FixedH, mit
// dem schema_zeichnen sagt, wenn der Nutzer ein anderes Tautomer gezeichnet hat). Indigo (WebAssembly, dasselbe wie im
// Zeichner der App) liest jede .cdx und .cdxml unter Laborbuch\<Eintrag>\Dateien und gibt je Molekül den Schlüssel;
// was eine Datei enthält, merkt sich die App je Rechner (Größe und Änderungszeit der Datei, dazu die Fassung von
// Indigo), damit beim nächsten Mal nur neue oder geänderte Dateien gelesen werden. Nichts geht nach außen.
//
// Rangfolge, wenn ein Molekül mehrfach gezeichnet ist (stufe): zuerst Zeichnungen des Nutzers in seinen Einträgen (das
// Schema, auf das ein Ansatz zeigt, und alle anderen Dateien, z. B. die Zeichnungen aus seinen Folien), dann
// Schemadateien, auf die kein Ansatz mehr zeigt (ersetzte Fassungen), und alles in TEST-Einträgen (dort hat Claude vor
// der Markierung gezeichnet, Prüfung vom 08.11.2026), zuletzt, was Claude gezeichnet hat (schema_zeichnen schreibt die
// Datei in die Liste claude_gezeichnet des Ansatzes; die Liste nennt die Datei, nicht das Feld, und bleibt deshalb
// richtig, wenn das Feld später eine andere Datei bekommt); innerhalb einer Stufe der neuere Eintrag (Datum, dann
// Nummer).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { eintragsDatei, gueltigerOrdner, teileFrontmatter } from './laborbuch.ts'

type Optionen = { set(k: string, v: string): void; delete?: () => void }
type Indigo = { convert(struct: string, format: string, opt: Optionen): string; version?: () => string; MapStringString: new () => Optionen }

let geladen: Promise<Indigo> | null = null
export function indigo(): Promise<Indigo> {
  geladen ??= import('indigo-ketcher/jsNoRender')
    .then((m) => (m.default ?? (m as unknown as () => Promise<unknown>))() as Promise<Indigo>)
    .catch((e) => {
      geladen = null
      throw e
    })
  return geladen
}

// ein Aufruf von Indigo mit Optionen; die Optionen leben im Speicher des WebAssembly und werden danach freigegeben
function wandle(ind: Indigo, struktur: string, format: string, fest = false): string {
  const m = new ind.MapStringString()
  try {
    m.set('ignore-stereochemistry-errors', 'true')
    if (fest) m.set('inchi-options', '/FixedH')
    return ind.convert(struktur, format, m)
  } finally {
    m.delete?.()
  }
}
const SCHLUESSEL = /^[A-Z]{14}-[A-Z]{10}-[A-Z]$/

// InChIKey einer Struktur (SMILES, Molfile, KET, CDXML oder base64-CDX); null, wenn Indigo sie nicht lesen kann.
// fest: mit festen Wasserstoffen (/FixedH), unterscheidet Tautomere
export async function inchiSchluessel(struktur: string, fest = false): Promise<string | null> {
  const ind = await indigo()
  try {
    const k = wandle(ind, struktur, 'inchi-key', fest).trim()
    return SCHLUESSEL.test(k) ? k : null
  } catch {
    return null
  }
}

// Schlüssel der Moleküle einer ChemDraw-Datei; Textbausteine wie „PCl5 60 °C“ lassen sich nicht lesen und fehlen.
// null, wenn Indigo die Datei gar nicht lesen kann (das merkt sich die App nicht, beim nächsten Mal wieder versucht)
export async function schluesselDerDatei(inhalt: Buffer, endung: string): Promise<string[] | null> {
  const ind = await indigo()
  const roh = endung.toLowerCase() === 'cdxml' ? inhalt.toString('utf8').replace(/^﻿/, '') : inhalt.toString('base64')
  let ket: Record<string, unknown>
  try {
    ket = JSON.parse(wandle(ind, roh, 'ket')) as Record<string, unknown>
  } catch {
    return null
  }
  const knoten = ((ket.root as { nodes?: unknown[] } | undefined)?.nodes ?? []) as { $ref?: unknown }[]
  const aus = new Set<string>()
  for (const n of knoten) {
    const r = n?.$ref
    if (typeof r !== 'string' || !/^mol\d+$/.test(r)) continue
    try {
      const k = wandle(ind, JSON.stringify({ root: { nodes: [{ $ref: r }] }, [r]: ket[r] }), 'inchi-key').trim()
      if (SCHLUESSEL.test(k)) aus.add(k)
    } catch {
      /* kein Molekül (Text, Pseudoatom) */
    }
  }
  return [...aus]
}

// stufe: 0 Zeichnung des Nutzers, 1 ersetzte Schemafassung oder TEST-Eintrag, 2 von Claude gezeichnet
export type Zeichnung = { datei: string; rel: string; nr: string; datum: string; stufe: 0 | 1 | 2 }
type Gemerkt = { groesse: number; zeit: number; schluessel: string[] }
type Speicher = { version: 2; indigo: string; dateien: Record<string, Gemerkt> }

const DATUM = /^\d{4}-\d{2}-\d{2}$/
const zahlIn = (nr: string) => Number(/\d+/.exec(nr)?.[0] ?? 0)

// Stufe, dann neueres Datum, dann höhere Nummer, dann Dateiname (für gleiche Reihenfolge auf beiden Rechnern)
export function rangfolge(a: Zeichnung, b: Zeichnung): number {
  if (a.stufe !== b.stufe) return a.stufe - b.stufe
  if (a.datum !== b.datum) return a.datum < b.datum ? 1 : -1
  if (zahlIn(a.nr) !== zahlIn(b.nr)) return zahlIn(b.nr) - zahlIn(a.nr)
  return a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0
}

const dateiName = (v: unknown) => (typeof v === 'string' ? v.replace(/^Dateien\//, '').toLowerCase() : '')

// alle ChemDraw-Dateien der Einträge mit Datum des Eintrags und Stufe (siehe oben), in der Rangfolge
export async function zeichnungen(vault: string): Promise<Zeichnung[]> {
  const lb = join(vault, 'Laborbuch')
  const aus: Zeichnung[] = []
  let namen: string[] = []
  try {
    namen = await readdir(lb)
  } catch {
    return aus
  }
  for (const nr of namen) {
    if (nr.startsWith('_') || nr.startsWith('.') || !gueltigerOrdner(nr)) continue
    let dateien: string[]
    try {
      dateien = (await readdir(join(lb, nr, 'Dateien'))).filter((d) => /\.(cdx|cdxml)$/i.test(d))
    } catch {
      continue
    }
    if (!dateien.length) continue
    let datum = ''
    const vonClaude = new Set<string>()
    const genutzt = new Set<string>()
    const notiz = eintragsDatei(vault, nr)
    if (notiz) {
      try {
        const { felder } = teileFrontmatter(readFileSync(notiz, 'utf8'))
        datum = DATUM.test(String(felder.datum ?? '')) ? String(felder.datum) : ''
        for (const a of Array.isArray(felder.ansaetze) ? felder.ansaetze : []) {
          const h = a && typeof a === 'object' ? (a as Record<string, unknown>) : {}
          // das Schema des Ansatzes und die weiteren Zeichenfelder
          for (const f of [h, ...(Array.isArray(h.schemata) ? h.schemata : [])]) {
            const name = dateiName(f && typeof f === 'object' ? (f as Record<string, unknown>).chemdraw : '')
            if (name) genutzt.add(name)
          }
          for (const c of Array.isArray(h.claude_gezeichnet) ? h.claude_gezeichnet : []) if (dateiName(c)) vonClaude.add(dateiName(c))
        }
      } catch {
        /* ohne Kopf: kein Datum */
      }
    }
    const test = /^test/i.test(nr)
    for (const d of dateien) {
      const n = d.toLowerCase()
      const stufe = vonClaude.has(n) ? 2 : test || (!genutzt.has(n) && /_schema(_\d+)?\.cdx(ml)?$/i.test(n)) ? 1 : 0
      aus.push({ datei: join(lb, nr, 'Dateien', d), rel: `${nr}/Dateien/${d}`, nr, datum, stufe })
    }
  }
  return aus.sort(rangfolge)
}

// Ort des Speichers je Laborbuch (verschiedene Ordner, z. B. Testordner, mischen sich nicht)
export function speicherOrt(vault: string, wurzel?: string): string {
  const basis = wurzel ?? join(process.env.LOCALAPPDATA || tmpdir(), 'Laborbuch', 'Strukturen')
  return join(basis, `index-${createHash('sha1').update(vault.toLowerCase()).digest('hex').slice(0, 12)}.json`)
}

export const HOECHSTENS_VORBILDER = 3

export type Suchergebnis = {
  treffer: Map<string, Zeichnung[]> // je gesuchtem Schlüssel bis zu drei Zeichnungen desselben Moleküls, die beste zuerst
  geruest: Map<string, Zeichnung> // ohne Treffer: eine Zeichnung mit gleichem Gerüst (erster Block), aber anderer Stereochemie oder Ladung
  fertig: boolean
  gelesen: number
  gesamt: number
}

const pause = () => new Promise<void>((r) => setImmediate(r))

export class StrukturIndex {
  private speicher: Speicher | null = null
  private kette: Promise<unknown> = Promise.resolve()
  private vault: string
  private ort: string
  constructor(vault: string, ort: string) {
    this.vault = vault
    this.ort = ort
  }

  private async lade(): Promise<Speicher> {
    if (this.speicher) return this.speicher
    const ind = await indigo()
    const fassung = String(ind.version?.() ?? '')
    try {
      const s = JSON.parse(await readFile(this.ort, 'utf8')) as Speicher
      // mit einer anderen Fassung von Indigo neu lesen (sie liest manche Datei anders)
      if (s && s.version === 2 && s.indigo === fassung && s.dateien && typeof s.dateien === 'object') return (this.speicher = s)
    } catch {
      /* noch keiner oder unlesbar: neu */
    }
    return (this.speicher = { version: 2, indigo: fassung, dateien: {} })
  }

  private async sichere(): Promise<void> {
    if (!this.speicher) return
    await mkdir(dirname(this.ort), { recursive: true })
    const tmp = `${this.ort}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(this.speicher))
    await rename(tmp, this.ort)
  }

  // Schlüssel einer Datei, aus dem Speicher oder neu gelesen; null, wenn Indigo sie nicht lesen konnte
  private async schluessel(z: Zeichnung, s: Speicher): Promise<{ schluessel: string[]; neu: boolean } | null> {
    const st = await stat(z.datei)
    const alt = s.dateien[z.rel]
    if (alt && alt.groesse === st.size && alt.zeit === Math.round(st.mtimeMs)) return { schluessel: alt.schluessel, neu: false }
    const schluessel = await schluesselDerDatei(await readFile(z.datei), z.datei.split('.').pop() ?? '')
    if (!schluessel) return null
    s.dateien[z.rel] = { groesse: st.size, zeit: Math.round(st.mtimeMs), schluessel }
    return { schluessel, neu: true }
  }

  // sucht die gesuchten Schlüssel in der Rangfolge; frist in ms ab dem Aufruf (auch wenn die Suche hinter einer
  // anderen warten muss): danach hört sie auf und sagt, wie weit sie kam (was gelesen ist, bleibt gemerkt). Eine Suche
  // nach der anderen, damit der Speicher nicht doppelt geschrieben wird.
  suche(gesucht: string[], frist = Infinity): Promise<Suchergebnis> {
    const start = Date.now()
    const lauf = this.kette.then(() => this.sucheJetzt(gesucht, start + frist))
    this.kette = lauf.catch(() => undefined)
    return lauf
  }

  private async sucheJetzt(gesucht: string[], ende: number): Promise<Suchergebnis> {
    const s = await this.lade()
    const alle = await zeichnungen(this.vault)
    const offen = new Set(gesucht.filter((k) => SCHLUESSEL.test(k)))
    const treffer = new Map<string, Zeichnung[]>()
    const geruest = new Map<string, Zeichnung>()
    let gelesen = 0
    let geaendert = false
    let fertig = true
    for (const z of alle) {
      if (!offen.size && gesucht.length) break
      if (Date.now() > ende) {
        fertig = false
        break
      }
      let r: { schluessel: string[]; neu: boolean } | null
      try {
        r = await this.schluessel(z, s)
      } catch {
        r = null
      }
      gelesen++
      if (!r || r.neu) await pause()
      if (!r) continue
      if (r.neu) geaendert = true
      for (const k of r.schluessel) {
        if (!offen.has(k)) continue
        const l = [...(treffer.get(k) ?? []), z]
        treffer.set(k, l)
        if (l.length >= HOECHSTENS_VORBILDER) offen.delete(k)
      }
      for (const k of offen) if (!treffer.has(k) && !geruest.has(k) && r.schluessel.some((x) => x.slice(0, 14) === k.slice(0, 14))) geruest.set(k, z)
    }
    // Einträge, deren Dateien es nicht mehr gibt, vergessen
    if (fertig && !gesucht.length) {
      const da = new Set(alle.map((z) => z.rel))
      for (const rel of Object.keys(s.dateien))
        if (!da.has(rel)) {
          delete s.dateien[rel]
          geaendert = true
        }
    }
    if (geaendert) await this.sichere().catch(() => undefined)
    for (const k of treffer.keys()) geruest.delete(k)
    return { treffer, geruest, fertig: fertig || ![...offen].some((k) => !treffer.has(k)), gelesen, gesamt: alle.length }
  }

  // alles einmal lesen (im Hintergrund nach dem Start, wenn der Speicher schon existiert)
  aufwaermen(): Promise<Suchergebnis> {
    return this.suche([])
  }
}

const instanzen = new Map<string, StrukturIndex>()
let wurzel: string | undefined
export function setzeStrukturSpeicher(ordner: string): void {
  wurzel = ordner
}
export function strukturIndex(vault: string): StrukturIndex {
  const ort = speicherOrt(vault, wurzel)
  let i = instanzen.get(ort)
  if (!i) instanzen.set(ort, (i = new StrukturIndex(vault, ort)))
  return i
}
export function strukturSpeicherDa(vault: string): boolean {
  return existsSync(speicherOrt(vault, wurzel))
}
