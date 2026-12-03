// Reaktionsschema für Claude (Werkzeug schema_zeichnen, Plan vom 07.11.2026: Claude tat sich schwer, ein
// ChemDraw-Schema selbst zu schreiben). Claude gibt die Stoffe als SMILES und die Bedingungen als Text; ChemDraws
// Steuerelement zeichnet jede Struktur mit der Vorlage des Laborbuchs (Laborbuch\_Vorlagen, die der Angewandten geht
// vor), die App reiht sie auf wie in den Schemata des Nutzers: Edukte mit „+“, Pfeil mit den Bedingungen darüber (Reagenzien
// als Struktur darüber, wenn angegeben) und darunter, Produkte, unter jeder Struktur „Molecular Weight: …“ von
// ChemDraw. Aromaten mit allen Doppelbindungen (Wunsch vom 07.11.2026): ChemDraw liest aromatische SMILES als
// Ring mit Kreis; die Doppelbindungen verteilt kekulisiere hier auf seinem Atomgraphen, ChemDraw legt sie dann von
// selbst nach innen. Zum Schluss öffnet ChemDraw das zusammengesetzte Dokument und speichert CDX und SVG.
// Hat der Nutzer ein Molekül schon gezeichnet (vorbild: Dateien und InChIKey, gefunden in strukturIndex.ts), kommt statt der
// neu angeordneten Struktur sein Fragment aus jener Datei, so ausgerichtet wie bei ihm und mit seinen Abkürzungen,
// nur auf die Bindungslänge und Schrift der Vorlage gebracht (Rückmeldung vom 08.11.2026: „Erst das genau gleiche Molekül.“).
// Läuft im eigenen PowerShell-Prozess wie die anderen ChemDraw-Aufrufe (chemdraw.ts); nichts geht nach außen.
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chemdrawSkript, pruefeChemDraw } from './chemdraw.ts'

// vorbild: frühere Zeichnungen mit demselben Molekül, die beste zuerst (die nächste, wenn eine nicht geht)
export type SchemaStoff = { smiles: string; beschriftung?: string; vorbild?: { dateien: string[]; schluessel: string } }
export type SchemaEingabe = {
  edukte: SchemaStoff[]
  produkte: SchemaStoff[]
  reagenzien?: SchemaStoff[] // als Struktur über dem Pfeil
  ueber?: string | string[] // Bedingungen über dem Pfeil, je Zeile ein Eintrag (oder Text mit Zeilenumbrüchen)
  unter?: string | string[] // unter dem Pfeil
  molmasse?: boolean // „Molecular Weight: …“ unter jeder Struktur (Vorgabe ja)
  weitere?: SchemaSchritt[] // weitere Schritte, jeder vom ersten Produkt des vorigen aus
  anordnung?: 'automatisch' | 'waagerecht' | 'untereinander' // ab dem zweiten Schritt; automatisch: untereinander, wenn es nebeneinander zu breit wird
  kreise?: boolean | string[] // Schrittkreise (Vorgabe: A, B, … bei mehr als einem Schritt)
}
export type Gezeichnet = { xml: string; mw: number; exakt: number; formel: string }
// je Stoff: aus welcher Datei die Zeichnung kam (vorbild, mit tautomer: dort als anderes Tautomer oder mit anderer
// Bindung zum Metall gezeichnet) oder warum das Vorbild nicht ging (ohneVorbild)
export type SchemaErgebnis = {
  cdx: Buffer
  svg: string
  png: Buffer | null
  // schritt ab 1; imSchema: beim Anhängen der Stoff, der schon im Schema stand
  stoffe: { rolle: 'edukt' | 'reagenz' | 'produkt'; schritt: number; smiles: string; mw: number; exakt: number; formel: string; vorbild?: string; tautomer?: boolean; ohneVorbild?: string; imSchema?: boolean; wieVorstufe?: number }[]
}
export type SchemaHilfe = { schluessel: (struktur: string) => Promise<string | null>; festerSchluessel?: (struktur: string) => Promise<string | null> }

// ---------------------------------------------------------------------------------------------------------------
// Atomgraph aus ChemDraws CDXML: Knoten <n> (Element fehlt bei Kohlenstoff), Bindungen <b> (Order fehlt bei
// Einfachbindungen, aromatisch 1.5)

const attr = (tag: string, name: string): string | null => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null
const NODE = /<n\b[^>]*?(?:\/>|>[\s\S]*?<\/n>)/g
const BOND = /<b\b[^>]*?\/>/g

type Atom = { id: string; element: number; h: number; ladung: number }
type Bindung = { id: string; b: string; e: string; order: number }

function graph(xml: string): { atome: Map<string, Atom>; bindungen: Bindung[] } {
  const atome = new Map<string, Atom>()
  for (const m of xml.match(NODE) ?? []) {
    const kopf = m.slice(0, m.indexOf('>') + 1)
    const id = attr(kopf, 'id')
    if (!id) continue
    atome.set(id, { id, element: Number(attr(kopf, 'Element') ?? 6), h: Number(attr(kopf, 'NumHydrogens') ?? -1), ladung: Number(attr(kopf, 'Charge') ?? 0) })
  }
  const bindungen: Bindung[] = []
  for (const m of xml.match(BOND) ?? []) {
    const id = attr(m, 'id')
    const b = attr(m, 'B')
    const e = attr(m, 'E')
    if (id && b && e) bindungen.push({ id, b, e, order: Number(attr(m, 'Order') ?? 1) })
  }
  return { atome, bindungen }
}

// Braucht ein aromatisches Atom eine Doppelbindung im Ring? Kohlenstoff ja (außer geladen oder mit Doppelbindung nach
// außen, z. B. im Pyridon), Stickstoff/Phosphor wie im Pyridin ja, mit H oder drei Nachbarn wie im Pyrrol nein,
// positiv geladen (Pyridinium) ja; Sauerstoff, Schwefel, Selen nur positiv geladen
function brauchtDoppel(a: Atom, aromatisch: number, nachbarn: number, aussenDoppel: boolean): boolean {
  if (aussenDoppel) return false
  if (a.element === 6) return a.ladung === 0
  if (a.element === 7 || a.element === 15) {
    if (a.ladung > 0) return true
    if (a.ladung < 0) return false
    return a.h <= 0 && nachbarn <= 2 && aromatisch === 2
  }
  if (a.element === 8 || a.element === 16 || a.element === 34) return a.ladung > 0
  if (a.element === 5) return false
  return false
}

// Kekulé-Form: jede aromatische Bindung wird 1 oder 2, so dass jedes Atom, das eine Doppelbindung braucht, genau eine
// bekommt (vollständige Paarung, durch Ausprobieren; Atome mit den wenigsten Möglichkeiten zuerst). null, wenn es
// keine gibt (dann lieber eine Meldung als ein falsches Bild).
export function kekuleBindungen(xml: string): Map<string, 1 | 2> | null {
  const { atome, bindungen } = graph(xml)
  const aro = bindungen.filter((x) => x.order === 1.5)
  if (!aro.length) return new Map()
  const zahl = (id: string, f: (x: Bindung) => boolean) => bindungen.filter((x) => (x.b === id || x.e === id) && f(x)).length
  const braucht = new Set<string>()
  for (const id of new Set(aro.flatMap((x) => [x.b, x.e]))) {
    const a = atome.get(id)
    if (!a) continue
    if (brauchtDoppel(a, zahl(id, (x) => x.order === 1.5), zahl(id, () => true), zahl(id, (x) => x.order === 2) > 0)) braucht.add(id)
  }
  const nach = new Map<string, Bindung[]>()
  for (const x of aro) {
    if (!braucht.has(x.b) || !braucht.has(x.e)) continue
    nach.set(x.b, [...(nach.get(x.b) ?? []), x])
    nach.set(x.e, [...(nach.get(x.e) ?? []), x])
  }
  const gepaart = new Map<string, string>() // Atom → Bindung
  const versuche = (): boolean => {
    const offen = [...braucht].filter((id) => !gepaart.has(id))
    if (!offen.length) return true
    const moeglich = (id: string) => (nach.get(id) ?? []).filter((x) => !gepaart.has(x.b === id ? x.e : x.b))
    offen.sort((p, q) => moeglich(p).length - moeglich(q).length)
    const id = offen[0]
    for (const x of moeglich(id)) {
      const anderes = x.b === id ? x.e : x.b
      gepaart.set(id, x.id)
      gepaart.set(anderes, x.id)
      if (versuche()) return true
      gepaart.delete(id)
      gepaart.delete(anderes)
    }
    return false
  }
  if (!versuche()) return null
  const doppelt = new Set(gepaart.values())
  return new Map(aro.map((x) => [x.id, doppelt.has(x.id) ? 2 : 1]))
}

export function kekulisiere(xml: string): string | null {
  const neu = kekuleBindungen(xml)
  if (!neu) return null
  // die Kreise der Aromaten (Grafiken im Fragment) fallen weg
  return xml.replace(/<graphic\b[^>]*?GraphicType="Oval"[^>]*?\/>/g, '').replace(BOND, (b) => {
    const o = neu.get(attr(b, 'id') ?? '')
    if (!o) return b
    return o === 2 ? b.replace(/\sOrder="1\.5"/, ' Order="2"') : b.replace(/\sOrder="1\.5"/, '')
  })
}

// ---------------------------------------------------------------------------------------------------------------
// Bausteine des Dokuments

type Kasten = { x0: number; y0: number; x1: number; y1: number }
const zahlen = (s: string) => s.trim().split(/\s+/).map(Number)
const fmt = (v: number) => (Math.round(v * 100) / 100).toString()

// die äußeren Elemente eines Namens; Abkürzungen (z. B. NHBoc) tragen ein Fragment im Fragment, das zählt nicht extra
export function aeussere(xml: string, tag: string): string[] {
  const aus: string[] = []
  const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, 'g')
  let tiefe = 0
  let start = -1
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[2] === '/') {
      if (tiefe === 0) aus.push(m[0])
      continue
    }
    if (!m[1]) {
      if (tiefe === 0) start = m.index
      tiefe++
    } else if (tiefe > 0) {
      tiefe--
      if (tiefe === 0) aus.push(xml.slice(start, re.lastIndex))
    }
  }
  return aus
}

// die Strukturen eines Dokuments von ChemDraw (bei Salzen mehrere Fragmente) und ihr gemeinsamer Kasten
export function fragmente(xml: string): { xml: string; kasten: Kasten } {
  const teile = aeussere(xml, 'fragment')
  if (!teile.length) throw new Error('ChemDraw hat keine Struktur geliefert.')
  const k: Kasten = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const f of teile) {
    const bb = attr(f.slice(0, f.indexOf('>') + 1), 'BoundingBox')
    // ohne Kasten (kommt in älteren Zeichnungen vor): aus den Punkten der Atome
    const punkte = bb ? [] : [...f.matchAll(/<n\b[^>]*?\sp="([^"]+)"/g)].map((m) => zahlen(m[1]))
    const [a, b, c, d] = bb ? zahlen(bb) : punkte.length ? [Math.min(...punkte.map((p) => p[0])), Math.min(...punkte.map((p) => p[1])), Math.max(...punkte.map((p) => p[0])), Math.max(...punkte.map((p) => p[1]))] : [NaN, NaN, NaN, NaN]
    if (!Number.isFinite(a)) continue
    k.x0 = Math.min(k.x0, a, c)
    k.y0 = Math.min(k.y0, b, d)
    k.x1 = Math.max(k.x1, a, c)
    k.y1 = Math.max(k.y1, b, d)
  }
  if (!Number.isFinite(k.x0)) throw new Error('ChemDraw hat die Lage der Struktur nicht geliefert.')
  return { xml: teile.join(''), kasten: k }
}

// verschieben: alle Punkte (p) und Kästen (BoundingBox) um dx, dy
export function verschiebe(xml: string, dx: number, dy: number): string {
  return xml
    .replace(/\sp="([^"]+)"/g, (_m, v: string) => {
      const [x, y] = zahlen(v)
      return ` p="${fmt(x + dx)} ${fmt(y + dy)}"`
    })
    .replace(/\sBoundingBox="([^"]+)"/g, (_m, v: string) => {
      const [a, b, c, d] = zahlen(v)
      return ` BoundingBox="${fmt(a + dx)} ${fmt(b + dy)} ${fmt(c + dx)} ${fmt(d + dy)}"`
    })
}

// Fragment aus einer früheren Zeichnung auf die Vorlage bringen: Bindungslänge (Faktor aus der mittleren Länge seiner
// Bindungen, Zeichnungen des Nutzers haben meist 14,4 pt, die Vorlage 17), Schrift und Größe der Atombeschriftungen wie in
// der Vorlage, ohne Farben (Hervorhebungen gehören zur alten Zeichnung). Ausrichtung und Abkürzungen bleiben.
export function angleiche(fragment: string, quellKopf: string, zielKopf: string): string {
  const ziel = Number(attr(zielKopf, 'BondLength') ?? 17) || 17
  const pos = new Map<string, number[]>()
  for (const m of fragment.matchAll(/<n\b[^>]*?>/g)) {
    const id = attr(m[0], 'id')
    const p = attr(m[0], 'p')
    if (id && p) pos.set(id, zahlen(p))
  }
  const laengen = [...fragment.matchAll(BOND)]
    .map((m) => {
      const a = pos.get(attr(m[0], 'B') ?? '')
      const b = pos.get(attr(m[0], 'E') ?? '')
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0
    })
    .filter((x) => x > 0.5)
    .sort((x, y) => x - y)
  const quelle = laengen.length ? laengen[Math.floor(laengen.length / 2)] : Number(attr(quellKopf, 'BondLength') ?? ziel) || ziel
  const f = ziel / quelle
  const groesse = attr(zielKopf, 'LabelSize') ?? '12'
  const arial = /<font\b[^>]*\sid="(\d+)"[^>]*\sname="Arial"/.exec(zielKopf)?.[1]
  const quellNamen = new Map([...quellKopf.matchAll(/<font\b[^>]*?>/g)].map((m) => [attr(m[0], 'id') ?? '', attr(m[0], 'name') ?? '']))
  const zielIds = new Map([...zielKopf.matchAll(/<font\b[^>]*?>/g)].map((m) => [attr(m[0], 'name') ?? '', attr(m[0], 'id') ?? '']))
  return fragment
    .replace(/\sp="([^"]+)"/g, (_m, v: string) => {
      const [x, y] = zahlen(v)
      return ` p="${fmt(x * f)} ${fmt(y * f)}"`
    })
    .replace(/\sBoundingBox="([^"]+)"/g, (_m, v: string) => ` BoundingBox="${zahlen(v).map((z) => fmt(z * f)).join(' ')}"`)
    .replace(/<s\b[^>]*>/g, (s) => {
      let t = /\ssize="/.test(s) ? s.replace(/\ssize="[^"]*"/, ` size="${groesse}"`) : s
      const id = attr(s, 'font')
      const neu = id ? (zielIds.get(quellNamen.get(id) ?? '') ?? arial) : undefined
      if (id && neu) t = t.replace(/\sfont="[^"]*"/, ` font="${neu}"`)
      return t
    })
    .replace(/\scolor="\d+"/g, '')
}

// neue Kennungen ab start, damit sich die Strukturen im Dokument nicht in die Quere kommen; Verweise (B, E,
// SupersededBy, Listen von Bindungen) gehen mit. Gibt die Kennungen der Fragmente zurück
export function neueIds(xml: string, start: number): { xml: string; naechste: number; fragmente: number[] } {
  const karte = new Map<string, number>()
  let n = start
  for (const m of xml.matchAll(/\sid="(\d+)"/g)) if (!karte.has(m[1])) karte.set(m[1], n++)
  const um = (v: string) => (karte.has(v) ? String(karte.get(v)) : v)
  const aus = xml
    .replace(/\s(id|B|E|SupersededBy|Attachments)="(\d+)"/g, (_m, a: string, v: string) => ` ${a}="${um(v)}"`)
    .replace(/\s(BondCircularOrdering|BondOrdering|ConnectionOrder|Attachments)="([\d\s]+)"/g, (_m, a: string, v: string) => ` ${a}="${zahlen(v).map((x) => um(String(x))).join(' ')}"`)
  const fr = [...aus.matchAll(/<fragment\b[^>]*?\sid="(\d+)"/g)].map((m) => Number(m[1]))
  return { xml: aus, naechste: n, fragmente: fr }
}

// Text: zentriert (p = Mitte der Grundlinie), Schrift aus der Tabelle der Vorlage
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// formel: Ziffern direkt hinter einem Buchstaben oder einer Klammer tiefgestellt wie in den Schemata des Nutzers (K₂CO₃,
// Pd(PPh₃)₄, Boc₂O); Zahlen am Wortanfang bleiben (90 °C, 16 h, 2% TFA, (1.2 Äq.))
export function textLaeufe(zeile: string): { text: string; tief: boolean }[] {
  const aus: { text: string; tief: boolean }[] = []
  for (const m of zeile.matchAll(/\d+|[^\d]+/g)) {
    const tief = /^\d/.test(m[0]) && m.index > 0 && /[A-Za-z)\]]/.test(zeile[m.index - 1])
    const letzter = aus[aus.length - 1]
    if (letzter && letzter.tief === tief) letzter.text += m[0]
    else aus.push({ text: m[0], tief })
  }
  return aus
}
function textXml(id: number, x: number, y: number, zeilen: string[], font: string, groesse: number, formel = false, links = false): string {
  const lauf = (text: string, tief: boolean) => `<s font="${font}" size="${groesse}" face="${tief ? 32 : 0}">${esc(text)}</s>`
  const inhalt = formel
    ? zeilen.map((z, i) => textLaeufe(z + (i < zeilen.length - 1 ? '\n' : '')).map((l) => lauf(l.text, l.tief)).join('')).join('')
    : lauf(zeilen.join('\n'), false)
  // Kasten in voller Breite wie in den Schemata des Nutzers: ohne ihn brach ChemDraw manche Zeilen um (Testeintrag, „Molecular
  // Weight:“ und die Zahl untereinander)
  const halb = Math.max(...zeilen.map((z) => textBreite(z, groesse))) * 0.55
  // links: x ist der linke Rand (Bedingungen rechts vom senkrechten Pfeil, wie in den Schemata des Nutzers linksbündig)
  const [l, r] = links ? [x, x + 2 * halb] : [x - halb, x + halb]
  const kasten = `${fmt(l)} ${fmt(y - groesse * 0.8)} ${fmt(r)} ${fmt(y + (zeilen.length - 1) * groesse * 1.2 + groesse * 0.25)}`
  const art = links ? 'Left' : 'Center'
  return `<t id="${id}" p="${fmt(x)} ${fmt(y)}" BoundingBox="${kasten}" Justification="${art}" CaptionJustification="${art}" InterpretChemically="no" LineHeight="auto">${inhalt}</t>`
}
// ungefähre Breite eines Texts in Arial (mittlere Zeichenbreite gut die Hälfte der Schriftgröße)
const textBreite = (s: string, groesse: number) => s.length * groesse * 0.6

// Zeilen der Bedingungen: als Liste oder als Text; auch ein als Zeichen geschicktes „\n“ trennt (am 07.11.2026 stand
// sonst „H₂SO₄\nMeOH“ über dem Pfeil, Test in der App)
export function zeilenAus(v: string | string[] | undefined): string[] {
  const roh = Array.isArray(v) ? v.map((x) => String(x)) : [String(v ?? '')]
  return roh.flatMap((z) => z.split(/\r?\n|\\n/)).map((z) => z.trim()).filter(Boolean)
}

export const mwText = (mw: number) => `Molecular Weight: ${mw.toFixed(2).replace('.', ',')}`

// ---------------------------------------------------------------------------------------------------------------
// Anordnung. Ein Schritt steht auf einer Linie (y = 0 ist die Pfeilhöhe): Edukte mit „+“, Pfeil mit den Bedingungen,
// Produkte. Mehrere Schritte wie in den Schemata des Nutzers (Rückmeldung vom 04.11.2026 zu einem Eintrag mit drei Stufen: „drei Stufen
// untereinander, ohne eine Bindung zu drehen“): der erste waagerecht, jeder weitere mit senkrechtem Pfeil unter dem
// ersten Produkt des vorigen, Bedingungen rechts vom Pfeil, Schrittkreis links. Passt alles in eine Zeile, stehen alle
// Schritte nebeneinander wie in seinen zweistufigen Schemata. Schrittkreise (orange, weißer Buchstabe) nur bei mehr als einem Schritt.

export type SchemaSchritt = { reagenzien?: SchemaStoff[]; ueber?: string | string[]; unter?: string | string[]; produkte: SchemaStoff[] }
export type GezSchritt = { reagenzien: Gezeichnet[]; produkte: Gezeichnet[] }
// gesetzte Struktur: Kennungen ihrer Fragmente, Mitte in x, Unterkante der Unterschrift
type Platz = { ids: number[]; mitte: number; unten: number }
type SchrittXml = { edukte: number[]; produkte: number[]; pfeil: number; oberhalb: number[]; unterhalb: number[] }

export const ORANGE = { r: 0.749, g: 0.3059, b: 0.0824 } // Farbe der Schrittkreise in den Schemata des Nutzers
// breiter (in Bindungslängen) stehen die Schritte ab dem zweiten untereinander; ein zweistufiges Schema des Nutzers
// (nebeneinander) misst etwa 39, ein dreistufiges nebeneinander wäre etwa 68
export const WAAGERECHT_HOECHSTENS = 45

// Farbe in der Farbtabelle des Kopfs suchen oder anhängen. Nummer wie in CDXML: 0 und 1 sind Schwarz und Weiß, die
// Tabelle beginnt bei 2
export function mitFarbe(kopf: string, f = ORANGE): { kopf: string; index: number } {
  const neu = `<color r="${f.r}" g="${f.g}" b="${f.b}"/>`
  const m = /<colortable>([\s\S]*?)<\/colortable>/.exec(kopf)
  if (!m) {
    const ende = kopf.indexOf('>', kopf.indexOf('<CDXML')) + 1
    if (ende <= 0) return { kopf, index: 0 }
    return { kopf: `${kopf.slice(0, ende)}<colortable><color r="1" g="1" b="1"/><color r="0" g="0" b="0"/>${neu}</colortable>${kopf.slice(ende)}`, index: 4 }
  }
  const farben = [...m[1].matchAll(/<color\b[^>]*?\/>/g)].map((c) => ['r', 'g', 'b'].map((k) => Number(attr(c[0], k) ?? -1)))
  const i = farben.findIndex(([r, g, b]) => Math.abs(r - f.r) < 0.02 && Math.abs(g - f.g) < 0.02 && Math.abs(b - f.b) < 0.02)
  if (i >= 0) return { kopf, index: i + 2 }
  return { kopf: kopf.replace(m[0], `<colortable>${m[1]}${neu}</colortable>`), index: farben.length + 2 }
}

// Beschriftungen der Schrittkreise: true oder nichts → A, B, C … bei mehr als einem Schritt; false → keine; Liste →
// diese (leere Einträge: kein Kreis)
export function kreisTexte(k: boolean | string[] | undefined, n: number, ab = 'A'): (string | null)[] {
  if (k === false) return Array(n).fill(null)
  if (Array.isArray(k)) return Array.from({ length: n }, (_, i) => (String(k[i] ?? '').trim().slice(0, 4) || null))
  if (n < 2 && k !== true) return Array(n).fill(null)
  return Array.from({ length: n }, (_, i) => String.fromCharCode(ab.charCodeAt(0) + i))
}

// alle Punkte, Kästen und 3D-Lagen (Pfeile, Kreise) verschieben
export function verschiebeAlles(xml: string, dx: number, dy: number): string {
  return verschiebe(xml, dx, dy).replace(/(Head3D|Tail3D|Center3D|MajorAxisEnd3D|MinorAxisEnd3D)="([^"]+)"/g, (_m, a: string, v: string) => {
    const [px, py, pz] = zahlen(v)
    return `${a}="${fmt(px + dx)} ${fmt(py + dy)} ${pz}"`
  })
}

const stepXml = (id: number, s: SchrittXml) =>
  `<step id="${id}" ReactionStepReactants="${s.edukte.join(' ')}" ReactionStepProducts="${s.produkte.join(' ')}" ReactionStepArrows="${s.pfeil}"${s.oberhalb.length ? ` ReactionStepObjectsAboveArrow="${s.oberhalb.join(' ')}"` : ''}${s.unterhalb.length ? ` ReactionStepObjectsBelowArrow="${s.unterhalb.join(' ')}"` : ''}/>`

// Baukasten für ein Schema: Kennungen ab start, alles, was gesetzt wird, kommt in teile; kasten umfasst alles
export class Bau {
  id: number
  readonly teile: string[] = []
  readonly schritte: SchrittXml[] = []
  readonly kasten: Kasten = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  readonly font: string
  readonly groesse: number
  readonly bindung: number
  readonly zeile: number
  readonly abstand: number
  kreisFarbe = 0
  // Zeichenreihenfolge der Kreise: ohne Z legte ChemDraw die Buchstaben unter die Kreise (gesehen am 11.11.2026)
  z = 9000
  kreisRadius: number
  kreisSchrift: number

  readonly mitMw: boolean

  constructor(kopf: string, start: number, mitMw = true) {
    this.id = start
    this.mitMw = mitMw
    this.font = /<font\b[^>]*\sid="(\d+)"[^>]*\sname="Arial"/.exec(kopf)?.[1] ?? /<font\b[^>]*\sid="(\d+)"/.exec(kopf)?.[1] ?? '3'
    this.groesse = Number(attr(kopf, 'CaptionSize') ?? attr(kopf, 'LabelSize') ?? 12) || 12
    this.bindung = Number(attr(kopf, 'BondLength') ?? 17) || 17
    this.zeile = this.groesse * 1.2
    this.abstand = this.bindung * 0.9
    // Größe wie in den Schemata des Nutzers (Beschriftung 10 pt: Radius 13,6, Buchstabe 17,8 pt fett)
    this.kreisRadius = this.groesse * 1.36
    this.kreisSchrift = this.groesse * 1.78
  }

  nimm(x0: number, y0: number, x1: number, y1: number): void {
    this.kasten.x0 = Math.min(this.kasten.x0, x0, x1)
    this.kasten.y0 = Math.min(this.kasten.y0, y0, y1)
    this.kasten.x1 = Math.max(this.kasten.x1, x0, x1)
    this.kasten.y1 = Math.max(this.kasten.y1, y0, y1)
  }

  // mehrere Zeilen je als eigener Text untereinander (ChemDraw bricht spätere Zeilen sonst auf die Breite der ersten
  // um, gesehen an einer Produkt-ID über „Molecular Weight: …“); y: Grundlinie der ersten Zeile; links: x ist der
  // linke Rand statt der Mitte. Gibt die Kennungen zurück
  texte(x: number, y: number, zeilen: string[], formel = false, links = false): number[] {
    return zeilen.map((z, i) => {
      const tid = this.id++
      const yi = y + i * this.zeile
      this.teile.push(textXml(tid, x, yi, [z], this.font, this.groesse, formel, links))
      const w = textBreite(z, this.groesse)
      this.nimm(links ? x : x - w / 2, yi - this.groesse * 0.8, links ? x + w : x + w / 2, yi + this.groesse * 0.25)
      return tid
    })
  }

  unterschrift(st: SchemaStoff, g: Gezeichnet): string[] {
    return [...(st.beschriftung?.trim() ? [st.beschriftung.trim()] : []), ...(this.mitMw ? [mwText(g.mw)] : [])]
  }

  // Platz, den eine Struktur mit Unterschrift in der Breite braucht
  breiteVon(g: Gezeichnet, st: SchemaStoff): number {
    const k = fragmente(g.xml).kasten
    return Math.max(k.x1 - k.x0, ...this.unterschrift(st, g).map((z) => textBreite(z, this.groesse)))
  }

  hoeheVon(g: Gezeichnet): number {
    const k = fragmente(g.xml).kasten
    return k.y1 - k.y0
  }

  // eine Struktur mit Unterschrift so setzen, dass ihr Platz links bei x beginnt und ihre Mitte auf der Höhe y liegt;
  // y null: unten ist die Unterkante der Unterschrift (Reagenzien über dem Pfeil)
  setze(g: Gezeichnet, st: SchemaStoff, x: number, y: number | null, unten?: number): { breite: number; platz: Platz; oben: number } {
    const { xml: fx, kasten: k } = fragmente(g.xml)
    const unter = this.unterschrift(st, g)
    const breite = this.breiteVon(g, st)
    const mitte = (k.y0 + k.y1) / 2
    const hoehe = k.y1 - k.y0
    const zielMitte = y ?? (unten! - unter.length * this.zeile - 4 - hoehe / 2)
    const dx = x + (breite - (k.x1 - k.x0)) / 2 - k.x0
    const dy = zielMitte - mitte
    const n = neueIds(verschiebe(fx, dx, dy), this.id)
    this.id = n.naechste
    this.teile.push(n.xml)
    this.nimm(x + (breite - (k.x1 - k.x0)) / 2, zielMitte - hoehe / 2, x + (breite + (k.x1 - k.x0)) / 2, zielMitte + hoehe / 2)
    const erste = zielMitte + hoehe / 2 + this.zeile + 2
    this.texte(x + breite / 2, erste, unter)
    const untenKante = unter.length ? erste + (unter.length - 1) * this.zeile + this.groesse * 0.25 : zielMitte + hoehe / 2
    return { breite, oben: zielMitte - hoehe / 2, platz: { ids: n.fragmente, mitte: x + breite / 2, unten: untenKante } }
  }

  plus(x: number, y: number): number {
    this.teile.push(textXml(this.id++, x + this.groesse * 0.35, y + this.groesse * 0.35, ['+'], this.font, this.groesse))
    this.nimm(x, y - this.groesse * 0.4, x + this.groesse * 0.7, y + this.groesse * 0.4)
    return this.groesse * 0.7
  }

  // Pfeil von (x0, y0) nach (x1, y1), waagerecht oder senkrecht
  pfeil(x0: number, y0: number, x1: number, y1: number): number {
    const id = this.id++
    const l = Math.hypot(x1 - x0, y1 - y0)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    this.teile.push(
      `<arrow id="${id}" FillType="None" ArrowheadHead="Full" ArrowheadType="Solid" HeadSize="1000" ArrowheadCenterSize="875" ArrowheadWidth="250" Head3D="${fmt(x1)} ${fmt(y1)} 0" Tail3D="${fmt(x0)} ${fmt(y0)} 0" Center3D="${fmt(cx)} ${fmt(cy)} 0" MajorAxisEnd3D="${fmt(cx + l / 2)} ${fmt(cy)} 0" MinorAxisEnd3D="${fmt(cx)} ${fmt(cy + l / 2)} 0"/>`
    )
    this.nimm(x0 - 2, y0 - 2, x1 + 2, y1 + 2)
    return id
  }

  // Schrittkreis wie in den Schemata des Nutzers: gefüllter Kreis, Buchstabe weiß und fett in der Mitte
  kreis(cx: number, cy: number, beschriftung: string): void {
    const r = this.kreisRadius
    const gr = this.kreisSchrift
    this.teile.push(
      `<graphic id="${this.id++}" BoundingBox="${fmt(cx + r)} ${fmt(cy)} ${fmt(cx)} ${fmt(cy)}" Z="${this.z++}" color="${this.kreisFarbe}" GraphicType="Oval" OvalType="Circle Filled" Center3D="${fmt(cx)} ${fmt(cy)} 0" MajorAxisEnd3D="${fmt(cx + r)} ${fmt(cy)} 0" MinorAxisEnd3D="${fmt(cx)} ${fmt(cy + r)} 0"/>`
    )
    const w = textBreite(beschriftung, gr) * 0.6
    this.teile.push(
      `<t id="${this.id++}" p="${fmt(cx)} ${fmt(cy + gr * 0.36)}" BoundingBox="${fmt(cx - w)} ${fmt(cy - gr * 0.45)} ${fmt(cx + w)} ${fmt(cy + gr * 0.36)}" Z="${this.z++}" color="1" InterpretChemically="no" Justification="Center" CaptionJustification="Center" LabelJustification="Center"><s font="${this.font}" size="${fmt(gr)}" color="1" face="1">${esc(beschriftung)}</s></t>`
    )
    this.nimm(cx - r, cy - r, cx + r, cy + r)
  }

  // Edukte nebeneinander ab x, Mitte auf y; gibt das rechte Ende und die Kennungen
  edukte(liste: SchemaStoff[], gez: Gezeichnet[], x: number, y: number): { x: number; ids: number[] } {
    const ids: number[] = []
    liste.forEach((st, i) => {
      if (i) x += this.abstand + this.plus(x + this.abstand, y) + this.abstand
      const r = this.setze(gez[i], st, x, y)
      ids.push(...r.platz.ids)
      x += r.breite
    })
    return { x, ids }
  }

  // ein Schritt waagerecht: Pfeil ab x auf der Höhe y, danach die Produkte; edukte: Kennungen der Edukte
  waagerecht(x: number, y: number, s: SchemaSchritt, g: GezSchritt, kreis: string | null, edukte: number[]): { x: number; produkte: Platz[] } {
    const ueber = zeilenAus(s.ueber)
    const unter = zeilenAus(s.unter)
    const reag = s.reagenzien ?? []
    const breiten = reag.map((st, i) => this.breiteVon(g.reagenzien[i], st))
    const reagGesamt = breiten.reduce((a, b) => a + b, 0) + Math.max(0, breiten.length - 1) * this.abstand
    const laenge = Math.max(this.bindung * 4.5, ...[...ueber, ...unter].map((z) => textBreite(z, this.groesse) + this.groesse * 1.5), reagGesamt + this.groesse * 1.5, kreis ? 2 * this.kreisRadius + this.groesse : 0)
    const x0 = x + this.abstand * 1.4
    const x1 = x0 + laenge
    const pfeil = this.pfeil(x0, y, x1, y)
    const oberhalb: number[] = []
    const unterhalb: number[] = []
    // Bedingungen über dem Pfeil: letzte Zeile knapp darüber; Reagenzien als Struktur darüber
    let obenKante = y - 4
    if (ueber.length) {
      oberhalb.push(...this.texte((x0 + x1) / 2, y - 4 - (ueber.length - 1) * this.zeile - this.groesse * 0.25, ueber, true))
      obenKante = y - 4 - ueber.length * this.zeile
    }
    let rx = (x0 + x1) / 2 - reagGesamt / 2
    let oben = obenKante
    reag.forEach((st, i) => {
      const r = this.setze(g.reagenzien[i], st, rx, null, obenKante - 4)
      oberhalb.push(...r.platz.ids)
      rx += r.breite + this.abstand
      oben = Math.min(oben, r.oben)
    })
    if (unter.length) unterhalb.push(...this.texte((x0 + x1) / 2, y + this.groesse + 5, unter, true))
    if (kreis) this.kreis((x0 + x1) / 2, oben - 6 - this.kreisRadius, kreis)
    let px = x1 + this.abstand * 1.4
    const produkte: Platz[] = []
    s.produkte.forEach((st, i) => {
      if (i) px += this.abstand + this.plus(px + this.abstand, y) + this.abstand
      const r = this.setze(g.produkte[i], st, px, y)
      produkte.push(r.platz)
      px += r.breite
    })
    this.schritte.push({ edukte, produkte: produkte.flatMap((p) => p.ids), pfeil, oberhalb, unterhalb })
    return { x: px, produkte }
  }

  // ein Schritt senkrecht unter einer Struktur (Mitte cx, Unterkante ihrer Unterschrift oben): Pfeil nach unten,
  // Reagenzien und Bedingungen rechts davon, Schrittkreis links, Produkte darunter um cx
  senkrecht(cx: number, oben: number, s: SchemaSchritt, g: GezSchritt, kreis: string | null, edukte: number[]): { produkte: Platz[] } {
    const zeilen = [...zeilenAus(s.ueber), ...zeilenAus(s.unter)]
    const reag = s.reagenzien ?? []
    const block = (st: SchemaStoff, gz: Gezeichnet) => this.hoeheVon(gz) + this.unterschrift(st, gz).length * this.zeile + 4
    const laenge = Math.max(this.bindung * 2, zeilen.length * this.zeile + 8, ...reag.map((st, i) => block(st, g.reagenzien[i]) + 6), kreis ? 2 * this.kreisRadius + 6 : 0)
    const y0 = oben + 6
    const y1 = y0 + laenge
    const mitte = (y0 + y1) / 2
    const pfeil = this.pfeil(cx, y0, cx, y1)
    const rechts: number[] = []
    let x = cx + this.abstand
    reag.forEach((st, i) => {
      const gz = g.reagenzien[i]
      const r = this.setze(gz, st, x, mitte - (block(st, gz) - this.hoeheVon(gz)) / 2)
      rechts.push(...r.platz.ids)
      x += r.breite + this.abstand
    })
    if (zeilen.length) rechts.push(...this.texte(x, mitte - (zeilen.length * this.zeile) / 2 + this.groesse * 0.8, zeilen, true, true))
    if (kreis) this.kreis(cx - this.abstand - this.kreisRadius, mitte, kreis)
    const breiten = s.produkte.map((st, i) => this.breiteVon(g.produkte[i], st))
    const plus = this.groesse * 0.7
    const gesamt = breiten.reduce((a, b) => a + b, 0) + Math.max(0, breiten.length - 1) * (2 * this.abstand + plus)
    const hoehe = Math.max(...s.produkte.map((_, i) => this.hoeheVon(g.produkte[i])))
    const py = y1 + 6 + hoehe / 2
    let px = cx - gesamt / 2
    const produkte: Platz[] = []
    s.produkte.forEach((st, i) => {
      if (i) px += this.abstand + this.plus(px + this.abstand, py) + this.abstand
      const r = this.setze(g.produkte[i], st, px, py)
      produkte.push(r.platz)
      px += r.breite
    })
    this.schritte.push({ edukte, produkte: produkte.flatMap((p) => p.ids), pfeil, oberhalb: rechts, unterhalb: [] })
    return { produkte }
  }

  // die Schritte als <step> (Kennungen ab der nächsten freien)
  stepXml(): string {
    return this.schritte.map((s) => stepXml(this.id++, s)).join('')
  }
}

export function setzeZusammen(e: SchemaEingabe, kopfRoh: string, gez: { edukte: Gezeichnet[]; reagenzien: Gezeichnet[]; produkte: Gezeichnet[]; weitere?: GezSchritt[] }): string {
  const schritte: SchemaSchritt[] = [{ reagenzien: e.reagenzien, ueber: e.ueber, unter: e.unter, produkte: e.produkte }, ...(e.weitere ?? [])]
  const gs: GezSchritt[] = [{ reagenzien: gez.reagenzien, produkte: gez.produkte }, ...(gez.weitere ?? [])]
  const kreise = kreisTexte(e.kreise, schritte.length)
  const farbe = kreise.some(Boolean) ? mitFarbe(kopfRoh) : { kopf: kopfRoh, index: 0 }
  const ordne = (untereinander: boolean): Bau => {
    const b = new Bau(farbe.kopf, 1000, e.molmasse !== false)
    b.kreisFarbe = farbe.index
    const ed = b.edukte(e.edukte, gez.edukte, 0, 0)
    let r = b.waagerecht(ed.x, 0, schritte[0], gs[0], kreise[0], ed.ids)
    for (let k = 1; k < schritte.length; k++) {
      const anker = r.produkte[0]
      r = untereinander ? { x: r.x, ...b.senkrecht(anker.mitte, anker.unten, schritte[k], gs[k], kreise[k], anker.ids) } : b.waagerecht(r.x, 0, schritte[k], gs[k], kreise[k], anker.ids)
    }
    return b
  }
  const art = e.anordnung ?? 'automatisch'
  let b = ordne(art === 'untereinander')
  if (art === 'automatisch' && schritte.length > 1 && b.kasten.x1 - b.kasten.x0 > WAAGERECHT_HOECHSTENS * b.bindung) b = ordne(true)
  // alles ins Positive (ChemDraw zeichnet die Seite ab 0, 0), mit Rand
  const dx = 40 - b.kasten.x0
  const dy = 40 - b.kasten.y0
  const inhalt = verschiebeAlles(b.teile.join(''), dx, dy)
  const scheme = `<scheme id="${b.id++}">${b.stepXml()}</scheme>`
  // ChemDraw bricht Text am Rand der Druckseite um (WidthPages; gesehen am Testeintrag: „Molecular Weight:“ und die Zahl
  // untereinander, wenn das Produkt weiter rechts als etwa 570 pt steht); daher genug Seiten in der Breite
  const breite = Math.ceil(b.kasten.x1 + dx + 400)
  const hoehe = Math.ceil(b.kasten.y1 + dy + 200)
  return `${farbe.kopf.replace(/\sBoundingBox="[^"]*"/, '')}<page id="999" BoundingBox="0 0 ${breite} ${Math.max(600, hoehe)}" HeaderPosition="36" FooterPosition="36" PrintTrimMarks="yes" HeightPages="${Math.max(2, Math.ceil(hoehe / 600))}" WidthPages="${Math.max(2, Math.ceil(breite / 500))}">${inhalt}${scheme}</page></CDXML>\n`
}

// ---------------------------------------------------------------------------------------------------------------
// An ein vorhandenes Schema anhängen (Auswertung der Gespräche vom 11.11.2026: in einem Eintrag hat Claude das vorhandene Schema der
// ersten Stufe ersetzt, um die nächste dazuzuzeichnen). Die vorhandene Zeichnung bleibt Zeichen für Zeichen, wie sie ist; die
// neuen Schritte kommen senkrecht unter den Stoff, an den angehängt wird (anker: sein Fragment im Dokument), im Maß und
// in der Schrift seines Dokuments, mit Schrittkreisen nur, wenn das Schema schon welche hat (dann die nächsten
// Buchstaben) oder kreise eigene Beschriftungen nennt.

const kastenAus = (tag: string): Kasten | null => {
  const bb = attr(tag, 'BoundingBox')
  if (!bb) return null
  const [a, b, c, d] = zahlen(bb)
  return [a, b, c, d].every(Number.isFinite) ? { x0: Math.min(a, c), y0: Math.min(b, d), x1: Math.max(a, c), y1: Math.max(b, d) } : null
}
const ueberlappt = (p: Kasten, q: Kasten, rand = 2) => p.x0 < q.x1 - rand && q.x0 < p.x1 - rand && p.y0 < q.y1 - rand && q.y0 < p.y1 - rand

// vorhandene Schrittkreise: gefüllte Kreise mit einem Buchstaben darin
export function vorhandeneKreise(seite: string): { buchstaben: string[]; farbe: number; radius: number; schrift: number } | null {
  const ohne = aeussere(seite, 'fragment').reduce((s, f) => s.replace(f, ''), seite)
  const texte = aeussere(ohne, 't').map((t) => ({ kasten: kastenAus(t.slice(0, t.indexOf('>') + 1)), inhalt: t.replace(/<[^>]+>/g, '').trim(), groesse: Number(/<s\b[^>]*\ssize="([^"]+)"/.exec(t)?.[1] ?? 0) }))
  const aus: { buchstabe: string; farbe: number; radius: number; schrift: number }[] = []
  for (const m of ohne.matchAll(/<graphic\b[^>]*?\/?>/g)) {
    if (!/GraphicType="Oval"/.test(m[0]) || !/OvalType="[^"]*Filled/.test(m[0])) continue
    const c = attr(m[0], 'Center3D')
    const a = attr(m[0], 'MajorAxisEnd3D')
    if (!c || !a) continue
    const [cx, cy] = zahlen(c)
    const r = Math.abs(zahlen(a)[0] - cx) || 10
    const t = texte.find((x) => x.kasten && /^[A-Z]$/.test(x.inhalt) && Math.abs((x.kasten.x0 + x.kasten.x1) / 2 - cx) < r && Math.abs((x.kasten.y0 + x.kasten.y1) / 2 - cy) < r)
    if (t) aus.push({ buchstabe: t.inhalt, farbe: Number(attr(m[0], 'color') ?? 0), radius: r, schrift: t.groesse || r * 1.3 })
  }
  if (!aus.length) return null
  return { buchstaben: aus.map((x) => x.buchstabe), farbe: aus[0].farbe, radius: aus[0].radius, schrift: aus[0].schrift }
}

export function haengeAn(doc: string, anker: string, schritte: SchemaSchritt[], gs: GezSchritt[], o: { molmasse?: boolean; kreise?: boolean | string[] } = {}): string {
  let kopf = kopfAus(doc)
  let seite = doc.slice(kopf.length)
  const ak = fragmente(anker).kasten
  const ankerIds = [Number(attr(anker.slice(0, anker.indexOf('>') + 1), 'id'))]
  const vorher = new Bau(kopf, 0, o.molmasse !== false)
  // was sonst im Dokument steht: Fragmente, Texte, Pfeile, Grafiken
  const fremde = aeussere(seite, 'fragment').filter((f) => f !== anker)
  const ohne = aeussere(seite, 'fragment').reduce((s, f) => s.replace(f, ''), seite)
  const texte = aeussere(ohne, 't').map((t) => kastenAus(t.slice(0, t.indexOf('>') + 1))).filter((k): k is Kasten => !!k)
  const andere = [...ohne.matchAll(/<(?:arrow|graphic)\b[^>]*?\/?>/g)].map((m) => kastenAus(m[0])).filter((k): k is Kasten => !!k)
  // Unterkante der Unterschrift des Ankers: Texte unter ihm, der Reihe nach von oben
  let unten = ak.y1
  for (const k of [...texte].sort((p, q) => p.y0 - q.y0)) {
    const mx = (k.x0 + k.x1) / 2
    if (mx >= ak.x0 - 10 && mx <= ak.x1 + 10 && k.y0 >= ak.y1 - 3 && k.y0 <= unten + vorher.groesse * 1.5) unten = Math.max(unten, k.y1)
  }
  const da = vorhandeneKreise(seite)
  let kreise: (string | null)[]
  let farbe = 0
  if (Array.isArray(o.kreise)) kreise = kreisTexte(o.kreise, schritte.length)
  else if (da && o.kreise !== false) {
    const letzter = da.buchstaben.reduce((a, b) => (b > a ? b : a))
    kreise = kreisTexte(true, schritte.length, String.fromCharCode(letzter.charCodeAt(0) + 1))
  } else kreise = Array(schritte.length).fill(null)
  if (kreise.some(Boolean)) {
    if (da) farbe = da.farbe
    else ({ kopf, index: farbe } = mitFarbe(kopf))
  }
  const maxId = Math.max(0, ...[...doc.matchAll(/\sid="(\d+)"/g)].map((m) => Number(m[1])))
  const b = new Bau(kopf, maxId + 1, o.molmasse !== false)
  b.kreisFarbe = farbe
  if (da) {
    b.kreisRadius = da.radius
    b.kreisSchrift = da.schrift
  }
  let a = { mitte: (ak.x0 + ak.x1) / 2, unten, ids: ankerIds }
  schritte.forEach((s, k) => {
    a = b.senkrecht(a.mitte, a.unten, s, gs[k], kreise[k], a.ids).produkte[0]
  })
  const belegt = [...fremde.map((f) => fragmente(f).kasten), ...texte.filter((k) => k.y0 > unten - 1), ...andere]
  if (belegt.some((k) => ueberlappt(k, b.kasten)))
    throw new Error('Unter dem Stoff, an den angehängt werden soll, steht im Schema schon etwas. Dann das ganze Schema neu zeichnen: weitere_schritte und ersetzen: true (die Moleküle kommen wieder aus [Name]s Zeichnungen).')
  const neu = b.teile.join('')
  const steps = b.stepXml()
  const s0 = seite.indexOf('<scheme')
  const s1 = seite.lastIndexOf('</scheme>')
  if (s0 >= 0 && s1 > s0) seite = seite.slice(0, s0) + neu + seite.slice(s0, s1) + steps + seite.slice(s1)
  else {
    const p = seite.lastIndexOf('</page>')
    seite = `${seite.slice(0, p)}${neu}<scheme id="${b.id++}">${steps}</scheme>${seite.slice(p)}`
  }
  // die Seite groß genug für die neuen Schritte
  seite = seite.replace(/<page\b[^>]*>/, (tag) => {
    let t = tag
    const k = kastenAus(tag)
    if (k) t = t.replace(/\sBoundingBox="[^"]*"/, ` BoundingBox="${fmt(Math.min(k.x0, b.kasten.x0 - 20))} ${fmt(Math.min(k.y0, b.kasten.y0 - 20))} ${fmt(Math.max(k.x1, b.kasten.x1 + 40))} ${fmt(Math.max(k.y1, b.kasten.y1 + 60))}"`)
    const hp = Number(attr(tag, 'HeightPages') ?? 0)
    const noetig = Math.ceil((b.kasten.y1 + 100) / 600)
    if (hp && noetig > hp) t = t.replace(/\sHeightPages="[^"]*"/, ` HeightPages="${noetig}"`)
    return t
  })
  return kopf + seite
}

// Kopf des Dokuments (Einstellungen der Vorlage, Schriften, Farben) bis vor <page
export function kopfAus(xml: string): string {
  const i = xml.indexOf('<page')
  if (i < 0) throw new Error('ChemDraw hat kein Dokument geliefert.')
  return xml.slice(0, i)
}

// ---------------------------------------------------------------------------------------------------------------
// Ausrichten wie die Vorstufe (Rückmeldung vom 04.11.2026: „Zeichenebene wie bei den anderen Einträgen beibehalten
// wenn möglich. d.h. keine Bindung drehen“). Ein Produkt, das in keiner früheren Zeichnung steht, übernimmt für den Teil,
// den es mit seinem Ausgangsstoff gemeinsam hat, dessen Atomlagen; der Rest kommt aus ChemDraws Anordnung, starr
// mitgedreht und am gemeinsamen Teil angesetzt. Die Beschriftungen der Atome setzt ChemDraw danach selbst neu (geprüft am
// 11.11.2026: Knoten verschoben, ihre Texte entfernt, ChemDraw schreibt „H₂N“, „HO“ wieder richtig).

// ord: Bindungsordnung je Nachbar; ring: Atom liegt in einem Ring
type GAtom = { id: string; el: string; x: number; y: number; nb: string[]; ord: Map<string, number>; ring: boolean }

// Atome und Bindungen der äußeren Ebene; eine Abkürzung (Knoten mit eigenem Fragment, z. B. Boc) zählt als ein Atom mit
// ihrer Beschriftung als Element
export function atomGraph(xml: string): Map<string, GAtom> {
  const g = new Map<string, GAtom>()
  for (const f of aeussere(xml, 'fragment')) {
    const roh = f.slice(f.indexOf('>') + 1, f.lastIndexOf('</fragment>'))
    const innen = aeussere(roh, 'fragment').reduce((s, x) => s.replace(x, ''), roh)
    for (const n of innen.match(NODE) ?? []) {
      const kopf = n.slice(0, n.indexOf('>') + 1)
      const id = attr(kopf, 'id')
      const p = attr(kopf, 'p')
      const typ = attr(kopf, 'NodeType')
      if (!id || !p || typ === 'ExternalConnectionPoint') continue
      const el = typ && typ !== 'Element' ? `X:${n.replace(/<[^>]+>/g, '').trim()}` : String(attr(kopf, 'Element') ?? 6)
      const [x, y] = zahlen(p)
      g.set(id, { id, el, x, y, nb: [], ord: new Map(), ring: false })
    }
    for (const b of innen.match(BOND) ?? []) {
      const B = attr(b, 'B')
      const E = attr(b, 'E')
      if (B && E && g.has(B) && g.has(E)) {
        const o = Number(attr(b, 'Order') ?? 1)
        g.get(B)!.nb.push(E)
        g.get(E)!.nb.push(B)
        g.get(B)!.ord.set(E, o)
        g.get(E)!.ord.set(B, o)
      }
    }
  }
  // im Ring: es gibt einen zweiten Weg zwischen den Enden einer seiner Bindungen
  const verbunden = (von: string, nach: string, ohne: [string, string]) => {
    const gesehen = new Set([von])
    const offen = [von]
    while (offen.length) {
      const x = offen.pop()!
      for (const n of g.get(x)!.nb) {
        if ((x === ohne[0] && n === ohne[1]) || (x === ohne[1] && n === ohne[0]) || gesehen.has(n)) continue
        if (n === nach) return true
        gesehen.add(n)
        offen.push(n)
      }
    }
    return false
  }
  for (const a of g.values()) a.ring = a.nb.some((n) => verbunden(a.id, n, [a.id, n]))
  return g
}

// größter gemeinsamer zusammenhängender Teil (gierig von jedem passenden Atompaar aus wachsen lassen, das größte
// Ergebnis gilt): Element gleich, Ringatom nur auf Ringatom (sonst lief eine Kette in einen Ring), jede Bindung zwischen zugeordneten Atomen gibt es auch im anderen Molekül.
// Bindungsordnungen müssen nicht gleich sein (Kekulé-Formen sind in zwei Zeichnungen oft verschieden verteilt), entscheiden
// aber bei mehreren Möglichkeiten (am 11.11.2026 kam sonst beim Säurechlorid aus der Säure das C=O auf den Platz der OH)
export function gemeinsameAtome(p: Map<string, GAtom>, a: Map<string, GAtom>): Map<string, string> {
  const sig = (g: Map<string, GAtom>, x: GAtom) => `${x.el}|${x.nb.map((i) => g.get(i)!.el).sort().join(',')}`
  // wie viele zugeordnete Bindungen dieselbe Ordnung haben
  const gleich = (m: Map<string, string>) => {
    let n = 0
    for (const [pi, ai] of m) for (const pn of p.get(pi)!.nb) if (pi < pn && m.has(pn) && p.get(pi)!.ord.get(pn) === a.get(ai)!.ord.get(m.get(pn)!)) n++
    return n
  }
  let best = new Map<string, string>()
  let bestGleich = -1
  const aListe = [...a.values()]
  for (const sp of p.values()) {
    if (sp.el.startsWith('X:')) continue
    for (const sa of aListe) {
      if (sp.el !== sa.el || sp.ring !== sa.ring || sp.nb.length !== sa.nb.length || sig(p, sp) !== sig(a, sa)) continue
      const map = new Map([[sp.id, sa.id]])
      const belegt = new Set([sa.id])
      const reihe = [sp.id]
      while (reihe.length) {
        const pid = reihe.shift()!
        const aid = map.get(pid)!
        for (const pn of p.get(pid)!.nb) {
          if (map.has(pn)) continue
          const pa = p.get(pn)!
          const kand = a.get(aid)!.nb.filter((an) => !belegt.has(an) && a.get(an)!.el === pa.el && a.get(an)!.ring === pa.ring && pa.nb.every((q) => !map.has(q) || a.get(an)!.nb.includes(map.get(q)!)))
          if (!kand.length) continue
          // Nachbarschaft vor Bindungsordnung (Kekulé-Formen verschieden verteilt: sonst lief der Abgleich im Ring falsch herum)
          const wert = (an: string) => (sig(a, a.get(an)!) === sig(p, pa) ? 4 : 0) + (a.get(an)!.nb.length === pa.nb.length ? 2 : 0) + (a.get(aid)!.ord.get(an) === p.get(pid)!.ord.get(pn) ? 1 : 0)
          kand.sort((x, y) => wert(y) - wert(x))
          map.set(pn, kand[0])
          belegt.add(kand[0])
          reihe.push(pn)
        }
      }
      if (map.size < best.size) continue
      const g = gleich(map)
      if (map.size > best.size || g > bestGleich) {
        best = map
        bestGleich = g
      }
    }
  }
  return best
}

const bindungsMittel = (g: Map<string, GAtom>): number => {
  const l: number[] = []
  for (const x of g.values()) for (const n of x.nb) if (x.id < n) l.push(Math.hypot(x.x - g.get(n)!.x, x.y - g.get(n)!.y))
  l.sort((u, v) => u - v)
  return l.length ? l[Math.floor(l.length / 2)] : 0
}

// produkt: Dokument von ChemDraw (aus der SMILES); anker: Fragment(e) des Ausgangsstoffs, wie sie im Schema stehen.
// null, wenn zu wenig gemeinsam ist (unter 4 Atomen oder unter 40 % des Produkts)
export function richteAus(produkt: string, anker: string): { xml: string; gemeinsam: number } | null {
  const P = atomGraph(produkt)
  const A = atomGraph(anker)
  if (!P.size || !A.size) return null
  const map = gemeinsameAtome(P, A)
  if (map.size < 4 || map.size < P.size * 0.4) return null
  const bp = bindungsMittel(P)
  const ba = bindungsMittel(A)
  if (!bp || !ba) return null
  const f = bp / ba
  const ziel = new Map([...map].map(([pid, aid]) => [pid, { x: A.get(aid)!.x * f, y: A.get(aid)!.y * f }]))
  // starre Abbildung der Produktlage auf die Ankerlage (Drehung, oder gespiegelt, wenn das besser passt)
  const ids = [...map.keys()]
  const pm = { x: ids.reduce((s, i) => s + P.get(i)!.x, 0) / ids.length, y: ids.reduce((s, i) => s + P.get(i)!.y, 0) / ids.length }
  const zm = { x: ids.reduce((s, i) => s + ziel.get(i)!.x, 0) / ids.length, y: ids.reduce((s, i) => s + ziel.get(i)!.y, 0) / ids.length }
  const abbildung = (spiegel: number) => {
    let h = 0
    let k = 0
    for (const i of ids) {
      const px = P.get(i)!.x - pm.x
      const py = (P.get(i)!.y - pm.y) * spiegel
      const qx = ziel.get(i)!.x - zm.x
      const qy = ziel.get(i)!.y - zm.y
      h += px * qx + py * qy
      k += px * qy - py * qx
    }
    const w = Math.atan2(k, h)
    const t = (x: number, y: number) => {
      const px = x - pm.x
      const py = (y - pm.y) * spiegel
      return { x: zm.x + px * Math.cos(w) - py * Math.sin(w), y: zm.y + px * Math.sin(w) + py * Math.cos(w) }
    }
    const rest = ids.reduce((s, i) => {
      const q = t(P.get(i)!.x, P.get(i)!.y)
      return s + Math.hypot(q.x - ziel.get(i)!.x, q.y - ziel.get(i)!.y)
    }, 0)
    return { t, rest }
  }
  const a1 = abbildung(1)
  const a2 = abbildung(-1)
  const T = a1.rest <= a2.rest ? a1.t : a2.t
  // die übrigen Atome: mitgedreht und um so viel verschoben, wie ihr nächstes gemeinsames Atom (über die Bindungen)
  // gerückt ist; so sitzen neue Gruppen an der richtigen Stelle
  const neu = new Map<string, { x: number; y: number }>()
  for (const at of P.values()) {
    const z = ziel.get(at.id)
    if (z) {
      neu.set(at.id, z)
      continue
    }
    const gesehen = new Set([at.id])
    let rand = [at.id]
    let m: string | null = null
    while (rand.length && !m) {
      const weiter: string[] = []
      for (const r of rand)
        for (const n of P.get(r)!.nb) {
          if (gesehen.has(n)) continue
          gesehen.add(n)
          if (map.has(n)) m = m ?? n
          weiter.push(n)
        }
      rand = weiter
    }
    const q = T(at.x, at.y)
    if (!m) {
      neu.set(at.id, q)
      continue
    }
    const qm = T(P.get(m)!.x, P.get(m)!.y)
    const zmm = ziel.get(m)!
    neu.set(at.id, { x: q.x + zmm.x - qm.x, y: q.y + zmm.y - qm.y })
  }
  // liegt ein neu gesetztes Atom fast auf einem anderen, nicht gebundenen, lieber ChemDraws Anordnung lassen (die Lagen aus
  // der Vorstufe bleiben, wie sie sind: der Nutzer zeichnet z. B. die beiden O am Sulfonyl dicht nebeneinander)
  const lagen = [...neu.entries()]
  for (let i = 0; i < lagen.length; i++)
    for (let j = i + 1; j < lagen.length; j++) {
      const [ia, pa] = lagen[i]
      const [ib, pb] = lagen[j]
      if ((!map.has(ia) || !map.has(ib)) && !P.get(ia)!.nb.includes(ib) && Math.hypot(pa.x - pb.x, pa.y - pb.y) < 0.45 * bp) return null
    }
  const xml = produkt
    .replace(NODE, (n) => {
      const kopf = n.slice(0, n.indexOf('>') + 1)
      const q = neu.get(attr(kopf, 'id') ?? '')
      if (!q) return n
      return n.replace(/\sp="[^"]*"/, ` p="${fmt(q.x)} ${fmt(q.y)}"`).replace(/<t\b[\s\S]*?<\/t>/g, '')
    })
    .replace(/(<fragment\b[^>]*?)\sBoundingBox="[^"]*"/g, '$1')
  return { xml, gemeinsam: map.size }
}

// ---------------------------------------------------------------------------------------------------------------
// ChemDraw: Strukturen zeichnen (eine Sitzung für alle) und das fertige Dokument speichern. Nur ASCII in den Skripten
// (Windows PowerShell 5 liest sie sonst falsch)

const zeichneSkript = [
  "$ErrorActionPreference = 'Stop'",
  'try {',
  '  $liste = Get-Content -Raw -Encoding UTF8 $env:LB_EIN | ConvertFrom-Json',
  '  $aus = @()',
  '  foreach ($st in $liste) {',
  '    $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
  '    $c.AllowInvisibleView = $true',
  '    if ($env:LB_VORLAGE) { if ($c.Open($env:LB_VORLAGE, $false)) { $c.Objects.Clear() } }',
  // Fragment aus einer früheren Zeichnung (schon auf die Vorlage gebracht): nur für Molmasse und Formel; nimmt
  // ChemDraw es nicht an, gilt wieder die SMILES (ersatz), statt dass das ganze Schema scheitert
  '    $ersatz = $false',
  "    if ($st.xml) { try { $c.Objects.Data('text/xml') = $st.xml } catch { $ersatz = $true } ; if ($c.Atoms.Count -lt 1) { $ersatz = $true } }",
  "    if (-not $st.xml -or $ersatz) { $c.Objects.Clear(); $c.Objects.Data('chemical/x-daylight-smiles') = $st.smiles }",
  '    if ($c.Atoms.Count -lt 1) { $aus += @{ fehler = $st.smiles }; continue }',
  "    $aus += @{ xml = $c.Objects.Data('text/xml'); mw = $c.Objects.MolecularWeight; exakt = $c.Objects.ExactMass; formel = $c.Objects.Formula; ersatz = $ersatz }",
  '  }',
  '  [IO.File]::WriteAllText($env:LB_AUS, (ConvertTo-Json -InputObject @($aus) -Depth 4), [Text.Encoding]::UTF8)',
  '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
].join('\n')

// frühere Zeichnungen als CDXML (nur lesen, nichts wird gespeichert) und das leere Dokument der Vorlage für deren Kopf
const leseSkript = [
  "$ErrorActionPreference = 'Stop'",
  'try {',
  '  $liste = Get-Content -Raw -Encoding UTF8 $env:LB_EIN | ConvertFrom-Json',
  '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
  '  $c.AllowInvisibleView = $true',
  '  if ($env:LB_VORLAGE) { if ($c.Open($env:LB_VORLAGE, $false)) { $c.Objects.Clear() } }',
  "  $vorlage = $c.Objects.Data('text/xml')",
  '  $aus = @()',
  '  foreach ($f in $liste) {',
  '    $d = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
  '    $d.AllowInvisibleView = $true',
  "    if ($d.Open($f, $false)) { $aus += @{ xml = $d.Objects.Data('text/xml') } } else { $aus += @{ fehler = $f } }",
  '  }',
  '  [IO.File]::WriteAllText($env:LB_AUS, (ConvertTo-Json -InputObject @{ vorlage = $vorlage; dateien = @($aus) } -Depth 4), [Text.Encoding]::UTF8)',
  '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
].join('\n')

// Fragment mit diesem InChIKey aus einer früheren Zeichnung, auf die Vorlage gebracht, als eigenes Dokument; sonst der
// Grund, warum nicht. schluessel: InChIKey eines CDXML-Dokuments (Indigo, strukturIndex.ts)
export async function fragmentAusVorbild(
  xml: string,
  gesucht: string,
  zielKopf: string,
  schluessel: (cdxml: string) => Promise<string | null>
): Promise<{ xml: string } | { grund: string }> {
  const quellKopf = kopfAus(xml)
  const seite = xml.slice(xml.indexOf('<page'))
  // die Seite bekommt eine Kennung, die im Fragment nicht vorkommt
  const doc = (k: string, f: string) => `${k}<page id="${Math.max(0, ...[...f.matchAll(/\sid="(\d+)"/g)].map((m) => Number(m[1]))) + 1}">${f}</page></CDXML>\n`
  for (const f of aeussere(seite, 'fragment')) {
    if ((await schluessel(doc(quellKopf, f))) !== gesucht) continue
    const neu = doc(zielKopf, angleiche(f, quellKopf, zielKopf))
    // nach dem Angleichen noch einmal: dasselbe Molekül?
    if ((await schluessel(neu)) !== gesucht) return { grund: 'nach dem Angleichen an die Vorlage nicht mehr dasselbe Molekül' }
    return { xml: neu }
  }
  return { grund: 'in der Datei kein Fragment mit diesem Molekül (z. B. aus zwei Teilen gezeichnet)' }
}

const speichereSkript = [
  "$ErrorActionPreference = 'Stop'",
  'try {',
  '  $c = New-Object -ComObject ChemDrawControl_x64.ChemDrawCtl',
  '  $c.AllowInvisibleView = $true',
  "  if (-not $c.Open($env:LB_CDXML, $false)) { throw 'ChemDraw could not open the scheme' }",
  "  if ($c.Atoms.Count -lt 1) { throw 'the scheme has no structures' }",
  '  $c.SaveAs($env:LB_CDX)',
  '  $c.SaveAs($env:LB_SVG)',
  '  $c.SaveAs($env:LB_PNG)',
  '} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 3 }'
].join('\n')

// anhang: an das Schema in dieser ChemDraw-Datei anhängen; e.edukte ist dann genau der Stoff darin, an den die neuen
// Schritte kommen (gefunden über den InChIKey, braucht hilfe), er wird nicht neu gezeichnet
export async function zeichneSchema(e: SchemaEingabe, vorlage: string | null, hilfe?: SchemaHilfe, anhang?: { datei: string }): Promise<SchemaErgebnis> {
  pruefeChemDraw()
  const schritte: SchemaSchritt[] = [{ reagenzien: e.reagenzien, ueber: e.ueber, unter: e.unter, produkte: e.produkte }, ...(e.weitere ?? [])]
  type Stoff = SchemaStoff & { rolle: 'edukt' | 'reagenz' | 'produkt'; schritt: number }
  const alle: Stoff[] = [
    ...e.edukte.map((x) => ({ ...x, rolle: 'edukt' as const, schritt: 1 })),
    ...schritte.flatMap((s, k) => [...(s.reagenzien ?? []).map((x) => ({ ...x, rolle: 'reagenz' as const, schritt: k + 1 })), ...s.produkte.map((x) => ({ ...x, rolle: 'produkt' as const, schritt: k + 1 }))])
  ]
  if (anhang && (e.edukte.length !== 1 || !hilfe)) throw new Error('Zum Anhängen genau einen Stoff als edukte angeben: den im vorhandenen Schema, an den die neuen Schritte kommen.')
  const ordner = await mkdtemp(join(tmpdir(), 'laborbuch-schema-'))
  const vorlageDa = vorlage && existsSync(vorlage) ? vorlage : ''
  try {
    // Vorbilder: frühere Zeichnungen lesen und je Stoff das Fragment mit demselben InChIKey nehmen, aus der besten Datei,
    // in der es geht; beim Anhängen auch das vorhandene Schema
    const vonVorbild = new Map<number, { xml: string; datei: string; tautomer: boolean }>()
    const ohneVorbild = new Map<number, string>()
    const mitVorbild = alle.map((x, i) => [x, i] as const).filter(([x]) => x.vorbild?.dateien.length)
    let vorlageXml = ''
    let anhangXml = ''
    if ((mitVorbild.length && hilfe) || anhang) {
      const dateien = [...new Set([...(anhang ? [anhang.datei] : []), ...mitVorbild.flatMap(([x]) => x.vorbild!.dateien)])]
      const ein = join(ordner, 'vorbilder.json')
      const aus = join(ordner, 'vorbilder_aus.json')
      await writeFile(ein, JSON.stringify(dateien), 'utf8')
      try {
        await chemdrawSkript(leseSkript, { LB_EIN: ein, LB_AUS: aus, LB_VORLAGE: vorlageDa }, 'ChemDraw hat die früheren Zeichnungen nicht gelesen')
        const r = JSON.parse((await readFile(aus, 'utf8')).replace(/^﻿/, '')) as { vorlage?: string; dateien?: ({ xml?: string } | null)[] }
        vorlageXml = String(r.vorlage ?? '')
        if (anhang) anhangXml = String(r.dateien?.[0]?.xml ?? '')
        const zielKopf = kopfAus(vorlageXml)
        for (const [x, i] of hilfe ? mitVorbild : []) {
          const gruende: string[] = []
          for (const datei of x.vorbild!.dateien) {
            const xml = r.dateien?.[dateien.indexOf(datei)]?.xml
            const f = typeof xml === 'string' ? await fragmentAusVorbild(xml, x.vorbild!.schluessel, zielKopf, hilfe!.schluessel) : { grund: 'ChemDraw konnte die Datei nicht öffnen' }
            if ('xml' in f) {
              // gleicher Standard-InChIKey, aber anders gezeichnetes Tautomer (oder Metall gebunden statt als Ion)?
              const [a, b] = hilfe!.festerSchluessel ? await Promise.all([hilfe!.festerSchluessel(x.smiles), hilfe!.festerSchluessel(f.xml)]) : [null, null]
              vonVorbild.set(i, { xml: f.xml, datei, tautomer: !!a && !!b && a !== b })
              break
            }
            gruende.push(f.grund)
          }
          if (!vonVorbild.has(i)) ohneVorbild.set(i, [...new Set(gruende)].join('; '))
        }
      } catch (err) {
        if (anhang) throw err
        for (const [, i] of mitVorbild) ohneVorbild.set(i, (err as Error).message)
      }
    }
    if (anhang && !anhangXml.includes('<page')) throw new Error(`ChemDraw konnte das vorhandene Schema nicht öffnen: ${anhang.datei}`)
    const ein = join(ordner, 'smiles.json')
    const aus = join(ordner, 'strukturen.json')
    await writeFile(ein, JSON.stringify(alle.map((x, i) => (vonVorbild.has(i) ? { smiles: x.smiles, xml: vonVorbild.get(i)!.xml } : { smiles: x.smiles }))), 'utf8')
    await chemdrawSkript(zeichneSkript, { LB_EIN: ein, LB_AUS: aus, LB_VORLAGE: vorlageDa }, 'ChemDraw hat die Strukturen nicht gezeichnet')
    const roh = JSON.parse((await readFile(aus, 'utf8')).replace(/^﻿/, '')) as ({ xml: string; mw: number; exakt: number; formel: string; ersatz?: boolean } | { fehler: string })[]
    const gez: Gezeichnet[] = roh.map((r, i) => {
      if (!r || 'fehler' in r || typeof r.xml !== 'string') throw new Error(`ChemDraw hat diese SMILES nicht gelesen: ${alle[i].smiles}`)
      // ChemDraw nahm das Fragment nicht an: dann wie ohne Vorbild aus der SMILES
      if (r.ersatz && vonVorbild.has(i)) {
        vonVorbild.delete(i)
        ohneVorbild.set(i, 'ChemDraw nahm das Fragment aus der früheren Zeichnung nicht an')
      }
      // Das Fragment des Nutzers bleibt, wie er es gezeichnet hat (auch ohne Kekulé-Form); ChemDraw liefert nur die Zahlen
      const v = vonVorbild.get(i)
      if (v) return { xml: v.xml, mw: Number(r.mw), exakt: Number(r.exakt), formel: String(r.formel ?? '') }
      const k = kekulisiere(r.xml)
      if (k === null) throw new Error(`Für ${alle[i].smiles} fand sich keine Kekulé-Form; bitte die SMILES mit Doppelbindungen schreiben (z. B. C1=CC=CC=C1).`)
      return { xml: k, mw: Number(r.mw), exakt: Number(r.exakt), formel: String(r.formel ?? '') }
    })
    // Stelle jedes Stoffs in alle (und gez) je Schritt
    const stellen: { reagenzien: number[]; produkte: number[] }[] = []
    let n = e.edukte.length
    for (const s of schritte) {
      const nr = (s.reagenzien ?? []).length
      stellen.push({ reagenzien: Array.from({ length: nr }, (_, j) => n + j), produkte: s.produkte.map((_, j) => n + nr + j) })
      n += nr + s.produkte.length
    }
    // beim Anhängen: der Stoff, an den angehängt wird, als Fragment im vorhandenen Schema (gleicher InChIKey)
    let anker: string | null = null
    const kopfAnhang = anhang ? kopfAus(anhangXml) : ''
    if (anhang) {
      const seite = anhangXml.slice(kopfAnhang.length)
      const gesucht = await hilfe!.schluessel(e.edukte[0].smiles)
      const doc = (f: string) => `${kopfAnhang}<page id="${Math.max(0, ...[...f.matchAll(/\sid="(\d+)"/g)].map((m) => Number(m[1]))) + 1}">${f}</page></CDXML>\n`
      for (const f of aeussere(seite, 'fragment')) if (gesucht && (await hilfe!.schluessel(doc(f))) === gesucht) anker = f
      if (!anker) throw new Error(`Im vorhandenen Schema steht ${e.edukte[0].smiles} nicht (kein Fragment mit demselben InChIKey). Stimmt die SMILES, auch die Stereochemie? Sonst das ganze Schema neu zeichnen (weitere_schritte, ersetzen: true).`)
    }
    // Produkte ohne frühere Zeichnung so ausrichten wie ihren Ausgangsstoff (erster Schritt: das erste Edukt oder beim
    // Anhängen der Stoff im Schema; danach das erste Produkt des vorigen Schritts); ChemDraw setzt dann die
    // Beschriftungen neu, und nur, wenn es danach noch dasselbe Molekül ist, gilt die neue Lage
    const ausgerichtet = new Map<number, number>()
    if (hilfe) {
      const vorher = new Map<number, Gezeichnet>()
      for (let k = 0; k < schritte.length; k++) {
        const quelle = k === 0 ? (anker ?? (e.edukte.length ? gez[0].xml : null)) : gez[stellen[k - 1].produkte[0]]?.xml
        if (!quelle) continue
        for (const i of stellen[k].produkte) {
          if (vonVorbild.has(i)) continue
          let r: { xml: string; gemeinsam: number } | null = null
          try {
            r = richteAus(gez[i].xml, fragmente(quelle).xml)
          } catch {
            r = null
          }
          if (!r) continue
          vorher.set(i, gez[i])
          gez[i] = { ...gez[i], xml: r.xml }
          ausgerichtet.set(i, r.gemeinsam)
        }
      }
      if (vorher.size) {
        const liste = [...vorher.keys()]
        const ein2 = join(ordner, 'ausgerichtet.json')
        const aus2 = join(ordner, 'ausgerichtet_aus.json')
        await writeFile(ein2, JSON.stringify(liste.map((i) => ({ smiles: alle[i].smiles, xml: gez[i].xml }))), 'utf8')
        let r2: ({ xml?: string; ersatz?: boolean } | null)[] = []
        try {
          await chemdrawSkript(zeichneSkript, { LB_EIN: ein2, LB_AUS: aus2, LB_VORLAGE: vorlageDa }, 'ChemDraw hat die ausgerichteten Strukturen nicht gezeichnet')
          r2 = JSON.parse((await readFile(aus2, 'utf8')).replace(/^\uFEFF/, '')) as typeof r2
        } catch {
          r2 = []
        }
        for (const [j, i] of liste.entries()) {
          const r = r2[j]
          const ok = !!r && typeof r.xml === 'string' && !r.ersatz && (await hilfe.schluessel(r.xml)) === (await hilfe.schluessel(alle[i].smiles))
          if (ok) gez[i] = { ...gez[i], xml: kekulisiere(r!.xml!) ?? r!.xml! }
          else {
            gez[i] = vorher.get(i)!
            ausgerichtet.delete(i)
          }
        }
      }
    }
    const gs: GezSchritt[] = stellen.map((st) => ({ reagenzien: st.reagenzien.map((i) => gez[i]), produkte: st.produkte.map((i) => gez[i]) }))
    let cdxml: string
    if (anhang) {
      // die neuen Strukturen ins Maß und in die Schrift des vorhandenen Schemas bringen
      const angepasst = (g: Gezeichnet): Gezeichnet => ({ ...g, xml: angleiche(fragmente(g.xml).xml, kopfAus(g.xml), kopfAnhang) })
      cdxml = haengeAn(anhangXml, anker!, schritte, gs.map((g) => ({ reagenzien: g.reagenzien.map(angepasst), produkte: g.produkte.map(angepasst) })), { molmasse: e.molmasse, kreise: e.kreise })
    } else {
      cdxml = setzeZusammen(e, kopfAus(gez[0].xml), { edukte: gez.slice(0, e.edukte.length), reagenzien: gs[0].reagenzien, produkte: gs[0].produkte, weitere: gs.slice(1) })
    }
    const datei = join(ordner, 'schema.cdxml')
    await writeFile(datei, cdxml, 'utf8')
    const cdx = join(ordner, 'schema.cdx')
    const svg = join(ordner, 'schema.svg')
    const png = join(ordner, 'schema.png')
    await chemdrawSkript(speichereSkript, { LB_CDXML: datei, LB_CDX: cdx, LB_SVG: svg, LB_PNG: png }, 'ChemDraw hat das Schema nicht gespeichert')
    return {
      cdx: await readFile(cdx),
      svg: await readFile(svg, 'utf8'),
      png: existsSync(png) ? await readFile(png) : null,
      stoffe: alle.map((x, i) => ({
        rolle: x.rolle,
        schritt: x.schritt,
        smiles: x.smiles,
        mw: gez[i].mw,
        exakt: gez[i].exakt,
        formel: gez[i].formel,
        ...(vonVorbild.has(i) ? { vorbild: vonVorbild.get(i)!.datei, ...(vonVorbild.get(i)!.tautomer ? { tautomer: true } : {}) } : {}),
        ...(ohneVorbild.has(i) ? { ohneVorbild: ohneVorbild.get(i) } : {}),
        ...(anhang && i === 0 ? { imSchema: true } : {}),
        ...(ausgerichtet.has(i) ? { wieVorstufe: ausgerichtet.get(i) } : {})
      }))
    }
  } finally {
    await rm(ordner, { recursive: true, force: true })
  }
}
