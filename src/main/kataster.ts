// Chemikalienkataster lesen (Excel im Nextcloud-Hauptordner, Blätter Box 1 bis Box 4, KS, TKS), nur lesend. Gültig ist
// laut Gemeinsam\Chemikalienkataster.md immer die Excel-Datei dort. Die App nimmt daraus Name, Summenformel, CAS,
// Menge und den Lagerplatz (Blatt und Abschnitt) für die Vorschläge beim Eintragen eines Stoffs, dazu Reinheit,
// Hersteller und die Gefahrensymbole (GHS-Codes als Text) für den Hinweis beim Darüberfahren (P4, 07.11.2026).
// Seit Ende Oktober 2026 liegt die Excel im Unterordner Chemikalienbestand; gesucht wird im Hauptordner und in
// Unterordnern, deren Name mit „Chemikal“ beginnt.
// Seit 0.98.0 (Prüfung vom 16.11.2026: „nur noch eine Excel-Liste wählen und Spalten zuordnen“) lässt sich in der
// Einrichtung jede Excel- oder CSV-Liste wählen; die App schlägt Kopfzeile und Spalten vor (zuordnungVorschlag), man
// prüft sie an einer Vorschau und speichert sie als feste Zuordnung (Bestandsliste.tsx, bestandsliste.ts).
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, extname, isAbsolute, join } from 'node:path'
import type { KatasterStoff } from '../shared/typen'
import { zipLies, zipVerzeichnis, type ZipEintrag } from './zip.ts'

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function entschluessle(t: string): string {
  return t.replace(/&(amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (_m, n: string, d?: string, h?: string) =>
    d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENTITAETEN[n.toLowerCase()]
  )
}

// Text eines XML-Abschnitts ohne Tags (mit und ohne Namensraum-Kürzel wie x:)
function nurText(xml: string): string {
  return entschluessle(xml.replace(/<[^>]+>/g, ''))
}

function spalte(ref: string): number {
  let n = 0
  for (const c of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64)
  return n - 1
}

// Tabelle aus einer .xlsx: je Blatt die Zeilen als Listen von Zellentexten
export function leseXlsx(buf: Buffer): { blatt: string; zeilen: string[][] }[] {
  const eintraege = new Map<string, ZipEintrag>(zipVerzeichnis(buf).map((e) => [e.name, e]))
  const datei = (name: string) => {
    const e = eintraege.get(name)
    return e ? zipLies(buf, e).toString('utf8') : ''
  }
  const geteilt = [...datei('xl/sharedStrings.xml').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => nurText(m[1]))
  const bezuege = new Map<string, string>()
  for (const m of datei('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1])?.[1]
    const ziel = /\bTarget="([^"]+)"/.exec(m[1])?.[1]
    if (id && ziel) bezuege.set(id, ziel.replace(/^\/?(xl\/)?/, 'xl/'))
  }
  const blaetter: { blatt: string; zeilen: string[][] }[] = []
  for (const m of datei('xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?>/g)) {
    const name = entschluessle(/\bname="([^"]*)"/.exec(m[1])?.[1] ?? '')
    const rid = /\br:id="([^"]+)"/.exec(m[1])?.[1]
    const pfad = rid ? bezuege.get(rid) : undefined
    if (!pfad) continue
    const zeilen: string[][] = []
    for (const z of datei(pfad).matchAll(/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      // Zeilennummer wie in Excel: leere Zeilen fehlen in der Datei, sie kommen als leere Zeilen dazu (so passt
      // „Kopfzeile in Zeile 3“ aus der Einrichtung zu Excel; Prüfung vom 08.11.2026); nicht über große Lücken hinweg
      const nr = Number(/\br="(\d+)"/.exec(z[1])?.[1])
      if (nr > zeilen.length + 1 && nr - zeilen.length <= 10000) while (zeilen.length < nr - 1) zeilen.push([])
      const zeile: string[] = []
      for (const c of z[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1]
        if (!ref || !c[2]) continue
        const typ = /\bt="([^"]+)"/.exec(c[1])?.[1]
        const v = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2])?.[1]
        const inline = /<(?:\w+:)?is>([\s\S]*?)<\/(?:\w+:)?is>/.exec(c[2])?.[1]
        const text = typ === 's' && v !== undefined ? (geteilt[Number(v)] ?? '') : inline !== undefined ? nurText(inline) : v !== undefined ? entschluessle(v) : ''
        zeile[spalte(ref)] = text.trim()
      }
      zeilen.push(Array.from(zeile, (x) => x ?? ''))
    }
    blaetter.push({ blatt: name, zeilen })
  }
  return blaetter
}

// Tabelle aus einer CSV-Datei (ein Blatt): Trennzeichen Semikolon, Tabulator oder Komma, je nachdem, welches in den
// ersten Zeilen außerhalb von Anführungszeichen am häufigsten vorkommt; Text als UTF-8, sonst Windows-1252 (so speichert
// Excel unter einem deutschen Windows „CSV (Trennzeichen-getrennt)“)
export function leseCsv(buf: Buffer, blatt = 'CSV'): { blatt: string; zeilen: string[][] }[] {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    text = new TextDecoder('windows-1252').decode(buf)
  }
  text = text.replace(/^\uFEFF/, '')
  const zaehle = (z: string, c: string) => {
    let n = 0
    let q = false
    for (const ch of z) {
      if (ch === '"') q = !q
      else if (ch === c && !q) n++
    }
    return n
  }
  const probe = text.split(/\r?\n/).slice(0, 30)
  const trenner = [';', '\t', ','].map((c) => ({ c, n: probe.reduce((s, z) => s + zaehle(z, c), 0) })).reduce((a, b) => (b.n > a.n ? b : a)).c
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let q = false
  let warQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        feld += '"'
        i++
      } else if (ch === '"') q = false
      else feld += ch
      continue
    }
    if (ch === '"' && !feld.trim() && !warQ) {
      q = true
      warQ = true
      feld = ''
      continue
    }
    if (ch === trenner || ch === '\n' || ch === '\r') {
      zeile.push(feld.trim())
      feld = ''
      warQ = false
      if (ch !== trenner) {
        if (ch === '\r' && text[i + 1] === '\n') i++
        zeilen.push(zeile)
        zeile = []
      }
      continue
    }
    feld += ch
  }
  if (feld || zeile.length) {
    zeile.push(feld.trim())
    zeilen.push(zeile)
  }
  return [{ blatt, zeilen }]
}

// Bestandsliste lesen: .xlsx oder .csv (andere Formate wie das alte .xls nicht)
export function leseTabelle(datei: string): { blatt: string; zeilen: string[][] }[] {
  const buf = readFileSync(datei)
  return extname(datei).toLowerCase() === '.csv' ? leseCsv(buf, basename(datei, extname(datei))) : leseXlsx(buf)
}

// Kataster aus den Blättern: Kopfzeile mit Name, Summenformel und CAS; eine Zeile, in der nur die erste Zelle Text
// hat, ist eine Abschnittsüberschrift (z. B. "Anhydrides and Acyl Chlorides")
export function katasterAus(blaetter: { blatt: string; zeilen: string[][] }[]): KatasterStoff[] {
  const aus: KatasterStoff[] = []
  for (const { blatt, zeilen } of blaetter) {
    let kopf: Record<string, number> | null = null
    let abschnitt = ''
    for (const z of zeilen) {
      const gefuellt = z.filter((x) => x).length
      const klein = z.map((x) => x.toLowerCase())
      if (klein.includes('name') && klein.some((x) => /summenformel|formel/.test(x))) {
        kopf = {}
        klein.forEach((x, i) => {
          if (x === 'name') kopf!.name = i
          else if (/summenformel|^formel$/.test(x)) kopf!.formel = i
          else if (x === 'cas') kopf!.cas = i
          else if (x === 'menge') kopf!.menge = i
          else if (x === 'einheit') kopf!.einheit = i
          else if (/^reinheit/.test(x)) kopf!.reinheit = i
          else if (x === 'hersteller') kopf!.hersteller = i
          else if (/gefahrensymbol|^ghs$/.test(x)) kopf!.ghs = i
        })
        continue
      }
      if (gefuellt === 1 && z.findIndex((x) => x) === 0) {
        abschnitt = z.find((x) => x) ?? ''
        if (abschnitt === blatt) abschnitt = ''
        continue
      }
      if (!kopf || kopf.name === undefined) continue
      const name = z[kopf.name] ?? ''
      if (!name) continue
      const menge = [kopf.menge !== undefined ? z[kopf.menge] : '', kopf.einheit !== undefined ? z[kopf.einheit] : ''].filter(Boolean).join(' ')
      aus.push({
        name,
        formel: kopf.formel !== undefined ? z[kopf.formel] || undefined : undefined,
        cas: kopf.cas !== undefined ? z[kopf.cas] || undefined : undefined,
        ort: abschnitt ? `${blatt} · ${abschnitt}` : blatt,
        menge: menge || undefined,
        reinheit: kopf.reinheit !== undefined ? z[kopf.reinheit] || undefined : undefined,
        hersteller: kopf.hersteller !== undefined ? z[kopf.hersteller] || undefined : undefined,
        ghs: kopf.ghs !== undefined ? z[kopf.ghs] || undefined : undefined
      })
    }
  }
  return aus
}

// Listen ohne Kopfzeile (Rückmeldung vom 08.11.2026: „Boc2O ist übrigens im Chemikalienkataster der HU, also müssten wir das
// drin haben“; die HU-Liste und der HU/TU-Bestand haben keine Kopfzeile und andere Spalten). Die Spalten
// erkennt die App am Inhalt: die CAS-Spalte (ohne sie wird das Blatt übersprungen, z. B. eine Bestellliste mit Links),
// links davon der Name, dazu Summenformel, Menge, Lagerort und Hersteller, soweit es sie gibt.
const CAS = /^\d{2,7}-\d{2}-\d$/
// Summenformel nach Hill (mit C vorn), damit Raumcodes wie BT02 oder Kürzel wie FL nicht als Formel gelten
const FORMEL = /^C\d*(?:[A-Z][a-z]?\d*)+$/
const MENGE = /^\s*[\d.,]+\s*(?:µg|ug|mg|g|kg|µl|ul|ml|l)\s*$/i
const ORT = /\b(?:box|ks|tks|tk|fach|kühl|kuehl|tiefk|schrank|regal|giftschrank)\b|\d-\d{3}|^\d{3}\b/i
const zelle = (x: string | undefined) => (x === undefined || /^#(?:VALUE|N\/A|REF|DIV\/0)!?$/i.test(x.trim()) ? '' : x.trim())

// Reste eines früheren CSV-Exports in der HU-Liste: eine Zelle, die auf ein angefangenes Zeichen wie „&gt“ oder „&#039“
// endet, wurde am Semikolon getrennt; die Zeile ist dann eine Spalte zu breit. Wieder zusammenfügen und das Zeichen
// lesen („TCI,&gt“ + „0.98“ → „TCI,>0.98“). Gefunden in der Prüfung vom 08.11.2026.
function geflickt(r: string[]): string[] {
  const aus: string[] = []
  for (let i = 0; i < r.length; i++) {
    if (/&(?:gt|lt|amp|quot|apos|#\d+)$/i.test(r[i]) && i + 1 < r.length) {
      aus.push(entschluessle(`${r[i]};${r[i + 1]}`))
      i++
    } else aus.push(r[i])
  }
  return aus
}

export function katasterOhneKopf(blatt: string, zeilen: string[][], quelle: string): KatasterStoff[] {
  const roh = zeilen.map((r) => geflickt(r.map(zelle))).filter((r) => r.filter(Boolean).length >= 2)
  if (!roh.length) return []
  const zahlIn = (liste: string[][], i: number, re: RegExp | ((x: string) => boolean)) => liste.filter((r) => r[i] && (typeof re === 'function' ? re(r[i]) : re.test(r[i]))).length
  const besteIn = (liste: string[][], spalten: number[], re: RegExp | ((x: string) => boolean), mindestens: number) => {
    let i = -1
    let n = mindestens - 1
    for (const sp of spalten) {
      const c = zahlIn(liste, sp, re)
      if (c > n) (i = sp), (n = c)
    }
    return i
  }
  const spaltenVon = (liste: string[][]) => Array.from({ length: Math.max(...liste.map((r) => r.length)) }, (_, i) => i)
  const casSpalte = besteIn(roh, spaltenVon(roh), CAS, Math.max(3, Math.ceil(roh.length * 0.2)))
  if (casSpalte < 0) return []
  // Einträge auf zwei Zeilen (die erste endet kurz hinter der CAS, die zweite hat keine CAS und setzt die letzte Zelle
  // fort): zu einer Zeile zusammenfügen, sonst würde die zweite ein Eintrag ohne Namen (z. B. nur „BT02“)
  const hatCas = (r: string[]) => r.some((x) => CAS.test(x))
  const letzte = (r: string[]) => r.reduce((l, x, i) => (x ? i : l), -1)
  const voll: string[][] = []
  for (const r of roh) {
    const vorige = voll[voll.length - 1]
    if (vorige && !hatCas(r) && CAS.test(vorige[casSpalte] ?? '') && letzte(vorige) <= casSpalte + 1) {
      const v = vorige.slice(0, letzte(vorige) + 1)
      voll[voll.length - 1] = [...v.slice(0, -1), [v[v.length - 1], r[0]].filter(Boolean).join(' '), ...r.slice(1)]
    } else voll.push(r)
  }
  const alle = spaltenVon(voll)
  const zahl = (i: number, re: RegExp | ((x: string) => boolean)) => zahlIn(voll, i, re)
  const beste = (spalten: number[], re: RegExp | ((x: string) => boolean), mindestens: number) => besteIn(voll, spalten, re, mindestens)
  const wortig = (x: string) => /[A-Za-zÄÖÜäöüß]{3,}/.test(x) && !CAS.test(x) && !MENGE.test(x) && !/^\d+$/.test(x)
  const links = alle.filter((i) => i < casSpalte)
  const nameSpalte = beste(links.length ? links : alle.filter((i) => i !== casSpalte), wortig, 1)
  const frei = (i: number) => i !== casSpalte && i !== nameSpalte
  const zehntel = Math.max(2, Math.ceil(voll.length * 0.1))
  const formelSpalte = beste(alle.filter(frei), FORMEL, zehntel)
  const mengeSpalte = beste(alle.filter((i) => frei(i) && i !== formelSpalte), MENGE, zehntel)
  // ein Wert, der in mehr als der Hälfte der Zeilen gleich ist (z. B. der Raumcode BT02), ist kein Lagerplatz
  const haeufig = (i: number) => {
    const n = new Map<string, number>()
    for (const r of voll) if (r[i]) n.set(r[i], (n.get(r[i]) ?? 0) + 1)
    return new Set([...n].filter(([, c]) => c > voll.length / 2).map(([x]) => x))
  }
  const ortSpalte = beste(alle.filter((i) => frei(i) && i !== formelSpalte && i !== mengeSpalte), ORT, zehntel)
  // auch wenn der Code in einer verschobenen Zeile in der Ortsspalte steht: was in irgendeiner Spalte in mehr als der
  // Hälfte der Zeilen steht, gilt nicht als Platz
  const ortGleich = new Set(alle.flatMap((i) => [...haeufig(i)]))
  const vergeben = new Set([casSpalte, nameSpalte, formelSpalte, mengeSpalte, ortSpalte])
  const herstellerSpalte = beste(alle.filter((i) => i > casSpalte && !vergeben.has(i)), wortig, zehntel)
  void zahl
  const aus: KatasterStoff[] = []
  for (const r of voll) {
    const cas = r[casSpalte] && CAS.test(r[casSpalte]) ? r[casSpalte] : ''
    const name = nameSpalte >= 0 ? r[nameSpalte] : ''
    if (!cas && (!name || !wortig(name))) continue
    // eine Zeile ohne CAS mit nur wenigen Zellen ist eher eine Abschnittsüberschrift
    if (!cas && r.filter(Boolean).length < 3) continue
    const platz = ortSpalte >= 0 && r[ortSpalte] && !ortGleich.has(r[ortSpalte]) ? r[ortSpalte] : ''
    const menge = mengeSpalte >= 0 && MENGE.test(r[mengeSpalte] ?? '') ? r[mengeSpalte] : undefined
    aus.push({
      name: name || cas,
      formel: formelSpalte >= 0 && FORMEL.test(r[formelSpalte] ?? '') ? r[formelSpalte] : undefined,
      cas: cas || undefined,
      ort: platz ? `${platz} · ${quelle}` : quelle,
      menge,
      hersteller: herstellerSpalte >= 0 ? r[herstellerSpalte] || undefined : undefined
    })
  }
  return aus
}

// kurzer Name einer Liste für die Anzeige („HU-Liste“); das Kataster Box 1–4 behält seine bisherige Anzeige ohne Zusatz
export function quelleVon(datei: string): string | null {
  const n = basename(datei)
  if (/^Chemikalienkataster/i.test(n)) return null
  const hu = /(^|[^a-z])HU([^a-z]|$)/i.test(n)
  const tu = /(^|[^a-z])TU([^a-z]|$)/i.test(n)
  if (hu && tu) return 'HU/TU-Bestand'
  if (hu) return 'HU-Liste'
  if (tu) return 'TU-Liste'
  return n.replace(/\.(xlsx|csv)$/i, '')
}

// Feste Zuordnung einer Bestandsliste (P11, Einrichtung mit Claude, 08.11.2026; Rückmeldung vom 07.11.2026: „je nach Gruppe
// das individuell verbinden“): welche Datei, welche Blätter, in welcher Zeile die Kopfzeile steht und welche Spalte
// (Buchstabe wie in Excel) was enthält. Gilt für diese Datei statt der Erkennung; die übrigen Listen bleiben, wie sie sind.
export const KATASTER_FELDER = ['name', 'formel', 'cas', 'menge', 'einheit', 'ort', 'reinheit', 'hersteller', 'ghs'] as const
export type KatasterFeld = (typeof KATASTER_FELDER)[number]
export type KatasterZuordnung = {
  datei: string // absoluter Pfad der .xlsx oder .csv
  blaetter?: string[] // nur diese Blätter (fehlt: alle)
  kopfzeile?: number // Zeile der Spaltenköpfe (1 = erste), die Daten beginnen darunter; fehlt: Daten ab Zeile 1
  spalten: Partial<Record<KatasterFeld, string>> // z. B. { name: 'B', cas: 'D', ort: 'A' }; name muss sein
  quelle?: string // kurzer Name der Liste für die Anzeige, z. B. „HU-Liste“
}
const SPALTE = /^[A-Z]{1,2}$/
export function pruefeKatasterZuordnung(roh: unknown): KatasterZuordnung[] {
  if (!Array.isArray(roh)) return []
  const aus: KatasterZuordnung[] = []
  for (const x of roh.slice(0, 20)) {
    if (!x || typeof x !== 'object') continue
    const z = x as Record<string, unknown>
    // nur absolute Pfade auf diesem Rechner (keine Netzwerkpfade)
    if (typeof z.datei !== 'string' || !/\.(xlsx|csv)$/i.test(z.datei.trim()) || z.datei.length > 500 || !isAbsolute(z.datei.trim()) || /^[\\/]{2}/.test(z.datei.trim())) continue
    const sp = z.spalten && typeof z.spalten === 'object' ? (z.spalten as Record<string, unknown>) : {}
    const spalten: Partial<Record<KatasterFeld, string>> = {}
    for (const f of KATASTER_FELDER) if (typeof sp[f] === 'string' && SPALTE.test((sp[f] as string).trim().toUpperCase())) spalten[f] = (sp[f] as string).trim().toUpperCase()
    if (!spalten.name) continue
    const blaetter = Array.isArray(z.blaetter) ? z.blaetter.filter((b): b is string => typeof b === 'string' && !!b.trim()).slice(0, 50) : []
    aus.push({
      datei: z.datei.trim(),
      ...(blaetter.length ? { blaetter } : {}),
      ...(typeof z.kopfzeile === 'number' && Number.isInteger(z.kopfzeile) && z.kopfzeile >= 1 && z.kopfzeile <= 1000 ? { kopfzeile: z.kopfzeile } : {}),
      spalten,
      ...(typeof z.quelle === 'string' && z.quelle.trim() ? { quelle: z.quelle.trim().slice(0, 40) } : {})
    })
  }
  return aus
}

// Liste nach der Zuordnung: je Zeile unter der Kopfzeile ein Eintrag, wenn sie einen Namen hat; eine Zeile, in der nur
// die erste Zelle Text hat, ist eine Abschnittsüberschrift (wie im Kataster); Lagerort aus Blatt, Abschnitt und Spalte ort
export function katasterNachZuordnung(blaetter: { blatt: string; zeilen: string[][] }[], z: KatasterZuordnung): KatasterStoff[] {
  const aus: KatasterStoff[] = []
  const quelle = z.quelle ?? quelleVon(z.datei)
  const index = Object.fromEntries(Object.entries(z.spalten).map(([f, s]) => [f, spalte(`${s}1`)])) as Partial<Record<KatasterFeld, number>>
  const wert = (r: string[], f: KatasterFeld) => (index[f] !== undefined ? zelle(r[index[f]!]) : '')
  for (const b of blaetter) {
    if (z.blaetter && !z.blaetter.some((n) => n.toLowerCase() === b.blatt.toLowerCase())) continue
    let abschnitt = ''
    for (const r of b.zeilen.slice(z.kopfzeile ?? 0)) {
      const gefuellt = r.filter((x) => zelle(x)).length
      // steht der Name selbst in Spalte A, ist eine Zeile mit nur dem Namen ein Stoff, keine Überschrift
      if (gefuellt === 1 && zelle(r[0]) && !wert(r, 'cas') && index.name !== 0) {
        abschnitt = zelle(r[0])
        continue
      }
      const name = wert(r, 'name')
      if (!name) continue
      const ort = [blaetter.length > 1 || z.blaetter ? b.blatt : '', abschnitt, wert(r, 'ort'), quelle ?? ''].filter(Boolean).join(' · ')
      const menge = [wert(r, 'menge'), wert(r, 'einheit')].filter(Boolean).join(' ')
      aus.push({
        name,
        ...(wert(r, 'formel') ? { formel: wert(r, 'formel') } : {}),
        ...(wert(r, 'cas') ? { cas: wert(r, 'cas') } : {}),
        ort: ort || b.blatt,
        ...(menge ? { menge } : {}),
        ...(wert(r, 'reinheit') ? { reinheit: wert(r, 'reinheit') } : {}),
        ...(wert(r, 'hersteller') ? { hersteller: wert(r, 'hersteller') } : {}),
        ...(wert(r, 'ghs') ? { ghs: wert(r, 'ghs') } : {})
      })
    }
  }
  return aus
}

// Spaltenbuchstabe wie in Excel (0 → A, 26 → AA)
export function spaltenBuchstabe(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

// Spaltenköpfe, die die App kennt (deutsch und englisch); verglichen ohne Einheiten in Klammern und ohne Satzzeichen
const KOPF: Record<KatasterFeld, RegExp> = {
  name: /^(name|stoffname|substanz(name)?|substance( name)?|stoff|chemikalie(nname)?|chemical( name)?|compound( name)?|verbindung|bezeichnung|produkt( ?name)?|product( name)?|reagenz|reagent|artikel( ?bezeichnung)?)$/,
  cas: /^(cas|cas ?(nr|no|nummer|number|rn)|casrn|cas registry number)$/,
  formel: /^(formel|summenformel|formula|molecular formula|sum formula|chem formel|chemical formula|molek(ü|ue)lformel)$/,
  menge: /^(menge|amount|quantity|qty|inhalt|gebinde( ?gr(ö|oe)(ß|ss)e)?|packungsgr(ö|oe)(ß|ss)e|size|f(ü|ue)llmenge)$/,
  einheit: /^(einheit|unit|units|me)$/,
  ort: /^(ort|lagerort|lagerplatz|standort|location|storage( location)?|aufbewahrung(sort)?|schrank|raum|room|regal|shelf|platz|box|fach)$/,
  reinheit: /^(reinheit|purity|grade|qualit(ä|ae)t|assay)$/,
  hersteller: /^(hersteller|lieferant|supplier|manufacturer|vendor|firma|company|bezugsquelle|brand|marke|anbieter)$/,
  ghs: /^(ghs( (symbole|piktogramme|pictograms|codes))?|gefahrensymbole?|gefahr(en)?|hazards?( (symbols|pictograms|class))?|piktogramme?|pictograms?)$/
}
const kopfText = (x: string) =>
  x
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/[._:#/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// Felder einer möglichen Kopfzeile: je Zelle höchstens ein Feld, je Feld die erste passende Zelle
export function kopfFelder(zeile: string[]): Partial<Record<KatasterFeld, number>> {
  const aus: Partial<Record<KatasterFeld, number>> = {}
  zeile.forEach((x, i) => {
    const n = kopfText(x ?? '')
    if (!n) return
    const f = KATASTER_FELDER.find((k) => aus[k] === undefined && KOPF[k].test(n))
    if (f) aus[f] = i
  })
  return aus
}

// Spalten einer Liste ohne Kopfzeile am Inhalt: CAS, links davon der Name, dazu Summenformel, Menge, Lagerort und
// Hersteller (dieselben Muster wie katasterOhneKopf)
function spaltenAusInhalt(zeilen: string[][]): Partial<Record<KatasterFeld, number>> {
  const roh = zeilen.map((r) => r.map(zelle)).filter((r) => r.filter(Boolean).length >= 2)
  if (!roh.length) return {}
  const breite = Math.max(...roh.map((r) => r.length))
  const zahl = (i: number, test: (x: string) => boolean) => roh.filter((r) => r[i] && test(r[i])).length
  const beste = (spalten: number[], test: (x: string) => boolean, mindestens: number) => {
    let b = -1
    let n = mindestens - 1
    for (const i of spalten) {
      const c = zahl(i, test)
      if (c > n) (b = i), (n = c)
    }
    return b
  }
  const alle = Array.from({ length: breite }, (_, i) => i)
  const wortig = (x: string) => /[A-Za-zÄÖÜäöüß]{3,}/.test(x) && !CAS.test(x) && !MENGE.test(x) && !/^\d+$/.test(x)
  const zehntel = Math.max(2, Math.ceil(roh.length * 0.1))
  const aus: Partial<Record<KatasterFeld, number>> = {}
  const cas = beste(alle, (x) => CAS.test(x), Math.max(2, Math.ceil(roh.length * 0.2)))
  if (cas >= 0) aus.cas = cas
  const frei = (i: number) => !Object.values(aus).includes(i)
  const links = alle.filter((i) => cas >= 0 && i < cas)
  const name = beste(links.length ? links : alle.filter(frei), wortig, 1)
  if (name >= 0) aus.name = name
  const formel = beste(alle.filter(frei), (x) => FORMEL.test(x), zehntel)
  if (formel >= 0) aus.formel = formel
  const menge = beste(alle.filter(frei), (x) => MENGE.test(x), zehntel)
  if (menge >= 0) aus.menge = menge
  const ort = beste(alle.filter(frei), (x) => ORT.test(x), zehntel)
  if (ort >= 0) aus.ort = ort
  const hersteller = beste(alle.filter((i) => frei(i) && (cas < 0 || i > cas)), wortig, zehntel)
  if (hersteller >= 0) aus.hersteller = hersteller
  return aus
}

// Vorschlag für eine neue Liste: die Zeile unter den ersten 40, in der die meisten bekannten Spaltenköpfe stehen (mit
// Name oder CAS), sonst die Spalten am Inhalt und keine Kopfzeile. Blätter: das beste und jedes weitere, in dem dieselbe
// Zeile denselben Namenskopf hat; ohne Kopfzeile die Blätter mit erkannter Namensspalte. Der Name muss nicht erkannt
// sein; dann wählt man ihn in der Einrichtung.
export type ZuordnungEntwurf = Omit<KatasterZuordnung, 'spalten'> & { spalten: Partial<Record<KatasterFeld, string>> }
export function zuordnungVorschlag(blaetter: { blatt: string; zeilen: string[][] }[], datei: string): ZuordnungEntwurf {
  let best: { b: number; zeile: number; felder: Partial<Record<KatasterFeld, number>>; n: number } | null = null
  blaetter.forEach((b, bi) => {
    b.zeilen.slice(0, 40).forEach((z, zi) => {
      const felder = kopfFelder(z)
      const n = Object.keys(felder).length
      if (n < 2 || (felder.name === undefined && felder.cas === undefined)) return
      if (!best || n > best.n) best = { b: bi, zeile: zi, felder, n }
    })
  })
  const alsBuchstaben = (f: Partial<Record<KatasterFeld, number>>) =>
    Object.fromEntries(Object.entries(f).map(([k, i]) => [k, spaltenBuchstabe(i as number)])) as Partial<Record<KatasterFeld, string>>
  const mehrere = blaetter.length > 1
  if (best) {
    const b: { b: number; zeile: number; felder: Partial<Record<KatasterFeld, number>> } = best
    const gleich = blaetter.filter((x, i) => i === b.b || (kopfFelder(x.zeilen[b.zeile] ?? []).name ?? -1) === (b.felder.name ?? -2)).map((x) => x.blatt)
    return { datei, ...(mehrere ? { blaetter: gleich } : {}), kopfzeile: b.zeile + 1, spalten: alsBuchstaben(b.felder) }
  }
  const je = blaetter.map((x) => ({ blatt: x.blatt, felder: spaltenAusInhalt(x.zeilen) }))
  const mitName = je.filter((x) => x.felder.name !== undefined && x.felder.cas !== undefined)
  const erstes = mitName[0] ?? je[0]
  return { datei, ...(mehrere && mitName.length ? { blaetter: mitName.map((x) => x.blatt) } : {}), spalten: erstes ? alsBuchstaben(erstes.felder) : {} }
}

// alle Listen einer Datei: Blätter mit Kopfzeile wie das Kataster, die übrigen über ihre Spalten
export function katasterAusDatei(blaetter: { blatt: string; zeilen: string[][] }[], quelle: string | null): KatasterStoff[] {
  const aus: KatasterStoff[] = []
  for (const b of blaetter) {
    const mitKopf = katasterAus([b])
    if (mitKopf.length) aus.push(...(quelle ? mitKopf.map((s) => ({ ...s, ort: `${s.ort} · ${quelle}` })) : mitKopf))
    else aus.push(...katasterOhneKopf(b.blatt, b.zeilen, quelle ?? 'Liste'))
  }
  return aus
}

let zwischen: { schluessel: string; stoffe: KatasterStoff[] } | null = null

// Feste Zuordnungen aus den Einstellungen für Leser ohne Electron (Werkzeug bestand_suchen, auch im Anschluss für die
// Claude-App): die App setzt die Quelle beim Start (index.ts); ohne sie gelten nur die von selbst gefundenen Listen
let zuordnungQuelle: () => KatasterZuordnung[] = () => []
export function setzeZuordnungQuelle(f: () => KatasterZuordnung[]): void {
  zuordnungQuelle = f
}
export function aktuelleZuordnung(): KatasterZuordnung[] {
  try {
    return zuordnungQuelle()
  } catch {
    return []
  }
}

// Suche im Bestand für Claude (bestand_suchen): je Begriff die Flaschen, deren Name, CAS oder Summenformel ihn enthält;
// ohne Groß- und Kleinschreibung, Leerzeichen, Bindestriche und Klammern, tiefgestellte Ziffern wie normale
export function sucheImBestand(stoffe: KatasterStoff[], begriff: string): KatasterStoff[] {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[₀-₉]/g, (d) => String(d.charCodeAt(0) - 0x2080))
      .replace(/[\s\-–,()[\]·.]/g, '')
  const b = norm(begriff)
  if (b.length < 2) return []
  return stoffe.filter((s) => [s.name, s.cas ?? '', s.formel ?? ''].some((x) => x && norm(x).includes(b)))
}

// Ordner, in denen Bestandslisten liegen: der Nextcloud-Hauptordner und Unterordner Chemikal… (z. B. Chemikalienbestand)
function bestandsOrdner(nextcloud: string): string[] | null {
  const ordner = [nextcloud]
  try {
    for (const n of readdirSync(nextcloud)) if (/^chemikal/i.test(n) && statSync(join(nextcloud, n)).isDirectory()) ordner.push(join(nextcloud, n))
  } catch {
    return null
  }
  return ordner
}

// alle Bestandslisten: die neueste Chemikalienkataster*.xlsx und jede andere .xlsx in einem Unterordner Chemikal…
// (im Hauptordner nur das Kataster, dort liegen auch andere Tabellen)
export function bestandsDateien(nextcloud: string): { datei: string; zeit: number }[] {
  const ordner = bestandsOrdner(nextcloud)
  if (!ordner) return []
  const kataster = katasterDatei(nextcloud)
  const weitere: { datei: string; zeit: number }[] = []
  for (const o of ordner.slice(1)) {
    try {
      for (const n of readdirSync(o)) {
        if (!/\.xlsx$/i.test(n) || n.startsWith('~$') || /^Chemikalienkataster/i.test(n)) continue
        weitere.push({ datei: join(o, n), zeit: statSync(join(o, n)).mtimeMs })
      }
    } catch {
      /* Ordner nicht lesbar */
    }
  }
  return [...(kataster ? [kataster] : []), ...weitere.sort((a, b) => a.datei.localeCompare(b.datei))]
}

// neueste Datei Chemikalienkataster*.xlsx im Nextcloud-Hauptordner oder in einem Unterordner Chemikal… (z. B.
// Chemikalienbestand); null, wenn keine da ist
export function katasterDatei(nextcloud: string): { datei: string; zeit: number } | null {
  const ordner = bestandsOrdner(nextcloud)
  if (!ordner) return null
  const funde: { datei: string; zeit: number }[] = []
  for (const o of ordner) {
    try {
      for (const n of readdirSync(o)) if (/^Chemikalienkataster.*\.xlsx$/i.test(n) && !n.startsWith('~$')) funde.push({ datei: join(o, n), zeit: statSync(join(o, n)).mtimeMs })
    } catch {
      /* Ordner nicht lesbar */
    }
  }
  return funde.sort((a, b) => b.zeit - a.zeit)[0] ?? null
}

// alle Listen zusammen. Derselbe Eintrag (Name, CAS, Platz, Menge, Hersteller) aus zwei verschiedenen Listen nur einmal;
// innerhalb einer Liste bleibt jede Zeile, denn dort sind es getrennte Flaschen (Prüfung vom 08.11.2026). Eine Liste,
// die sich nicht lesen lässt, steht unter fehler; dann wird nicht zwischengespeichert, beim nächsten Mal neu versucht.
// zuordnung: Listen mit fester Spaltenzuordnung aus der Einrichtung (P11); sie gelten zusätzlich, auch wenn sie woanders
// liegen, und für diese Dateien statt der Erkennung
export function ladeKataster(nextcloud: string, zuordnung: KatasterZuordnung[] = []): { datei: string; dateien: string[]; fehler: string[]; stoffe: KatasterStoff[] } | null {
  const gleich = (a: string, b: string) => a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase()
  const dateien = bestandsDateien(nextcloud)
  for (const z of zuordnung) {
    if (dateien.some((d) => gleich(d.datei, z.datei))) continue
    // eine zugeordnete Liste, die es nicht mehr gibt, fällt weg (sonst gälte sie bei jedem Laden als unlesbar und nichts
    // würde gemerkt; Prüfung vom 08.11.2026)
    try {
      dateien.push({ datei: z.datei, zeit: statSync(z.datei).mtimeMs })
    } catch {
      /* nicht da */
    }
  }
  if (!dateien.length) return null
  const schluessel = dateien.map((d) => `${d.datei}|${d.zeit}`).join('\n') + JSON.stringify(zuordnung)
  const namen = dateien.map((d) => d.datei)
  if (zwischen && zwischen.schluessel === schluessel) return { datei: namen[0], dateien: namen, fehler: [], stoffe: zwischen.stoffe }
  const stoffe: KatasterStoff[] = []
  const fehler: string[] = []
  const vonDatei = new Map<string, number>()
  dateien.forEach((d, di) => {
    const quelle = quelleVon(d.datei)
    let liste: KatasterStoff[] = []
    try {
      const z = zuordnung.find((x) => gleich(x.datei, d.datei))
      liste = z ? katasterNachZuordnung(leseTabelle(d.datei), z) : katasterAusDatei(leseTabelle(d.datei), quelle)
    } catch {
      fehler.push(d.datei)
      return
    }
    for (const st of liste) {
      const platz = quelle && st.ort.endsWith(` · ${quelle}`) ? st.ort.slice(0, -` · ${quelle}`.length) : quelle && st.ort === quelle ? '' : st.ort
      const k = [st.name.toLowerCase(), st.cas ?? '', platz.toLowerCase(), st.menge ?? '', st.hersteller ?? ''].join('|')
      const schon = vonDatei.get(k)
      if (schon !== undefined && schon !== di) continue
      vonDatei.set(k, di)
      stoffe.push(st)
    }
  })
  if (!fehler.length) zwischen = { schluessel, stoffe }
  return { datei: namen[0], dateien: namen, fehler, stoffe }
}
