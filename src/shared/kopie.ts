// Eintrag als Vorlage für einen neuen. Mit kommt, was den Ansatz beschreibt: Ansätze, Stoffe mit Name, Rolle,
// Bezug, Struktur, Molmasse, Dichte, Konzentration, Gehalt und Äquivalenten, Produkte mit Name, Struktur und Molmasse, das
// Reaktionsschema. Was im alten Ansatz eingesetzt, gemessen oder nur vorgeschlagen wurde, bleibt dort: Mengen,
// Volumen, Stoffmengen, Herkunft der Charge (quelle), Ausbeuten, Reinheit, Daten und offene Vorschläge von Claude.
import type { Aenderung } from './typen'
import { leseZahl, rechneAnsatz, weichtAb } from './stoechiometrie.ts'
import { VORGABEN as PEPTID_VORGABEN } from './peptid.ts'
import { t } from './sprache.ts'

type Roh = Record<string, unknown>

// gehalt_prozent seit 08.11.2026 (vorher fiel er weg, und eine kopierte NaH-Zeile mit 60 % rechnete als reiner Stoff)
const STOFF = ['name', 'rolle', 'bezug', 'cas', 'smiles', 'mw', 'dichte', 'konz_M', 'gehalt_prozent', 'aequiv', 'stufe', 'variante']
const PRODUKT = ['name', 'smiles', 'mw', 'variante', 'stufe']
const VON_CLAUDE = ['von', 'status', 'datum']

export type NeuerKopf = { nr: string; datum: string; projekt: string; titel: string }

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

// gewählte Felder; die Herkunft nur für Felder, die mitkommen
function nimm(zeile: Roh, felder: string[]): Roh {
  const aus: Roh = {}
  for (const f of felder) if (zeile[f] !== undefined && zeile[f] !== null && zeile[f] !== '') aus[f] = structuredClone(zeile[f])
  const h = zeile.herkunft
  if (h && typeof h === 'object' && !Array.isArray(h)) {
    const behalten = Object.fromEntries(Object.entries(h as Roh).filter(([k]) => k in aus))
    if (Object.keys(behalten).length) aus.herkunft = behalten
  }
  return aus
}

// ST201-A → ST305-A; eine ID, die nicht mit der alten Nummer beginnt, bleibt
export function neueProduktId(id: string, altNr: string, neuNr: string): string {
  return altNr && id.toUpperCase().startsWith(altNr.toUpperCase()) ? neuNr + id.slice(altNr.length) : id
}

// Dateien/ST201-A_Schema.svg → Dateien/ST305-A_Schema.svg; fremde Namen (z. B. aus ChemDraw) bleiben
export function neuerSchemaName(schema: string, altNr: string, neuNr: string): string {
  const teile = schema.split('/')
  const name = teile.pop() ?? ''
  const neu = altNr && name.toUpperCase().startsWith(`${altNr.toUpperCase()}-`) ? neuNr + name.slice(altNr.length) : name
  return [...teile, neu].join('/')
}

// Stoffe ohne offene Vorschläge, nur mit den Feldern, die mitkommen
function kopiereStoffe(a: Roh): Roh[] {
  return liste(a.stoffe)
    .filter((s) => s.status !== 'vorschlag')
    .map((s) => ({ ...nimm(s, STOFF), ...(s.von === 'claude' ? nimm(s, VON_CLAUDE) : {}) }))
}

// Produkt-ID im kopierten Ansatz: ST201-A → ST201-C, ST201 (einziger Ansatz) → ST201-C; andere IDs bleiben
export function ansatzProduktId(id: string, nr: string, altId: string, neuId: string): string {
  const gross = id.toUpperCase()
  if (nr && gross === nr.toUpperCase()) return `${nr}-${neuId}`
  const alt = `${nr}-${altId}`.toUpperCase()
  return nr && altId && gross.startsWith(alt) ? `${nr}-${neuId}${id.slice(alt.length)}` : id
}

// Peptid als Teil einer Kopie: ohne die abgehakte Checkliste (Protokoll der Arbeit, Zeitstempel) und ohne die
// Markierungen des alten Ansatzes (Prüfung vom 08.11.2026; vorher zeigte die Kopie nie getane Schritte als erledigt)
function peptidKopie(p: Roh): Roh {
  const k = structuredClone(p)
  delete k.checkliste
  delete k.herkunft
  return k
}

// ---------------------------------------------------------------------------------------------------------------
// Nummer eines Ansatzes (seit 10.11.2026). Rückmeldung vom 09.11.2026: „Das A und B sollte dann auch im Namen erscheinen,
// bzw. gehen wenn der zweite [Ansatz] wieder gelöscht wird und man sollte ihn oben im Header modifizieren können.
// Sodass man auch ST201_1, ST201_2, ... z.B. schreiben kann.“
// Ein Eintrag mit einem Ansatz heißt wie der Eintrag (ST201). Bei mehreren heißt jeder Ansatz Nummer-Buchstabe
// (ST201-A), solange er keine eigene Nummer hat (Feld nummer am Ansatz, z. B. ST201_1). Der Buchstabe (id) bleibt
// das feste Kennzeichen des Ansatzes im Eintrag; die Nummer ist, was man sieht und was die Produkte tragen.
const gross = (x: unknown) => String(x ?? '').trim().toUpperCase()
const gleich = (a: unknown, b: unknown) => gross(a) === gross(b)

export function ansatzNummerVon(a: Roh | undefined, nr: string, mehrere: boolean): string {
  if (!mehrere) return nr
  const eigen = typeof a?.nummer === 'string' ? a.nummer.trim() : ''
  return eigen || `${nr}-${String(a?.id ?? 'A')}`
}

export function ansatzNummer(felder: Roh, i: number, nr = String(felder.nr ?? '')): string {
  const ansaetze = liste(felder.ansaetze)
  return ansatzNummerVon(ansaetze[i], nr, ansaetze.length > 1)
}

// Eigene Nummer eines Ansatzes: dieselben Zeichen wie die Nummer eines Eintrags (gueltigeNummer im Hauptprozess), und
// sie beginnt mit der Nummer des Eintrags, ohne dass eine Ziffer folgt (ST2011 wäre ein anderer Eintrag). So bleiben
// Rohdaten (alles, was mit der Nummer beginnt), Stammbaum und Umbenennen des Eintrags eindeutig.
export function gueltigeAnsatzNummer(nummer: string, nr: string): boolean {
  if (!nr || nummer.length > 40 || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(nummer) || nummer.endsWith('.')) return false
  return gross(nummer).startsWith(gross(nr)) && !/\d/.test(nummer.charAt(nr.length))
}

// Wovon eine Produkt-ID abgeleitet ist. direkt: die Vorgabe Nummer-Buchstabe, an die eine Ziffer direkt anschließt
// (ST201-A2); an jede andere Nummer schließt sie mit Bindestrich an (ST201-2, ST201_1-2).
type Basis = { nummer: string; direkt: boolean }

// Produkt-ID, die der Nummer alt folgt, auf die Nummer neu umgeschrieben. null: die ID gehört nicht zu alt (eigener
// Name wie „Probe 1“, oder eine längere Nummer wie ST201_12 neben ST201_1) und bleibt, wie sie ist.
function folgeId(id: string, alt: Basis, neu: Basis): string | null {
  if (!alt.nummer || !id.toUpperCase().startsWith(alt.nummer.toUpperCase())) return null
  const rest = id.slice(alt.nummer.length)
  if (!rest) return neu.nummer
  const ziffer = /^\d/.test(rest)
  if (/^[\p{L}\p{N}]/u.test(rest) && !(alt.direkt && ziffer)) return null
  if (alt.direkt === neu.direkt) return neu.nummer + rest
  if (alt.direkt) return ziffer ? `${neu.nummer}-${rest}` : neu.nummer + rest // ST201-A2 → ST201_1-2
  return /^-\d/.test(rest) ? neu.nummer + rest.slice(1) : neu.nummer + rest // ST201_1-2 → ST201-A2
}

// alte und neue ID eines Produkts; behalten: die alte ID trägt auch ein Produkt eines anderen Ansatzes
type Paar = { alt: string; neu: string; behalten?: boolean }

// Produkte des Ansatzes i, deren ID der Nummer alt folgt, bekommen die Nummer neu. ohne: Index eines Ansatzes, der
// gleich entfernt wird (seine Produkte zählen nicht als „anderer Ansatz mit derselben ID“).
function folgendeProdukte(felder: Roh, i: number, alt: Basis, neu: Basis, ohne = -1): { aenderungen: Aenderung[]; paare: Paar[] } {
  const nr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze)
  const fremd = new Set(ansaetze.flatMap((a, k) => (k === i || k === ohne ? [] : liste(a.produkte))).map((p) => gross(p.id)))
  const aenderungen: Aenderung[] = []
  const paare: Paar[] = []
  liste(ansaetze[i]?.produkte).forEach((p, pi) => {
    const id = String(p.id ?? '')
    if (!id.trim()) return
    // Variante eines Screenings (ST250-M): ihr Buchstabe ist nicht der des Ansatzes, auch wenn er gleich lautet
    const v = typeof p.variante === 'string' ? p.variante.trim() : ''
    if (v && nr && gross(id).startsWith(gross(`${nr}-${v}`)) && !gross(id).startsWith(gross(`${alt.nummer}-${v}`))) return
    const wert = folgeId(id, alt, neu)
    if (wert === null || wert === id) return
    aenderungen.push({ art: 'setze', pfad: ['ansaetze', i, 'produkte', pi, 'id'], wert })
    if (!paare.some((x) => gleich(x.alt, id))) paare.push({ alt: id, neu: wert, ...(fremd.has(gross(id)) ? { behalten: true } : {}) })
  })
  return { aenderungen, paare }
}

// Daten (Feld zu) auf umbenannte Produkt-IDs umschreiben, je Zeile eine Änderung mit dem fertigen Wert, auch wenn
// mehrere IDs einer Zeile zugleich umbenannt werden. behalten: die alte ID bleibt zusätzlich stehen.
function datenUmbenennen(felder: Roh, paare: Paar[]): Aenderung[] {
  if (!paare.length) return []
  const nach = new Map(paare.map((p) => [gross(p.alt), p]))
  return liste(felder.daten).flatMap((d, i): Aenderung[] => {
    const zu = d.zu
    const vorher: unknown[] = typeof zu === 'string' ? [zu] : Array.isArray(zu) ? zu : []
    if (!vorher.some((x) => typeof x === 'string' && nach.has(gross(x)))) return []
    const neu: unknown[] = []
    const dazu = (x: unknown) => {
      if (!neu.some((y) => gleich(y, x))) neu.push(x)
    }
    for (const x of vorher) {
      const p = typeof x === 'string' ? nach.get(gross(x)) : undefined
      if (!p || p.behalten) dazu(x)
      if (p) dazu(p.neu)
    }
    const wert = typeof zu === 'string' && neu.length === 1 ? neu[0] : neu
    return JSON.stringify(wert) === JSON.stringify(zu) ? [] : [{ art: 'setze', pfad: ['daten', i, 'zu'], wert }]
  })
}

// Verweise im selben Eintrag (Feld quelle einer Stoffzeile, z. B. Stufe 2 aus dem Produkt der Stufe 1) auf umbenannte
// Produkt-IDs umschreiben. Verweise aus anderen Einträgen sieht diese Funktion nicht, sie bleiben stehen.
function quelleUmbenennen(felder: Roh, paare: Paar[], ohne = -1): Aenderung[] {
  const nach = new Map(paare.filter((p) => !p.behalten).map((p) => [gross(p.alt), p.neu]))
  if (!nach.size) return []
  return liste(felder.ansaetze).flatMap((a, k) =>
    k === ohne
      ? []
      : liste(a.stoffe).flatMap((s, j): Aenderung[] => {
          const neu = typeof s.quelle === 'string' && s.quelle.trim() ? nach.get(gross(s.quelle)) : undefined
          return neu ? [{ art: 'setze', pfad: ['ansaetze', k, 'stoffe', j, 'quelle'], wert: neu }] : []
        })
  )
}

// Nummer eines Ansatzes von Hand ändern (Kopf des Eintrags). Leer oder die Vorgabe Nummer-Buchstabe: der Ansatz hat
// wieder keine eigene Nummer. Produkt-IDs, die der alten Nummer folgen, gehen mit (Rückmeldung vom 09.11.2026: „Ja,
// mitgehen“), samt verknüpften Daten und Verweisen im Eintrag; eigene Namen bleiben.
export function ansatzNummerAendern(felder: Roh, i: number, eingabe: string): { aenderungen: Aenderung[]; nummer: string } | { fehler: string } {
  const nr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze)
  const a = ansaetze[i]
  if (!a || ansaetze.length < 2) return { fehler: t('Eine eigene Nummer bekommt ein Ansatz erst, wenn der Eintrag mehrere hat.') }
  const vorgabe = `${nr}-${String(a.id ?? 'A')}`
  const wunsch = eingabe.trim()
  const eigen = wunsch && !gleich(wunsch, vorgabe) ? wunsch : ''
  if (eigen) {
    if (!gueltigeAnsatzNummer(eigen, nr))
      return { fehler: t('Die Nummer eines Ansatzes beginnt mit der Nummer des Eintrags und darf danach Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. {nr}_1 oder {nr}-A.', { nr }) }
    if (ansaetze.some((_, k) => k !== i && gleich(ansatzNummer(felder, k, nr), eigen))) return { fehler: t('{nummer} heißt schon ein anderer Ansatz.', { nummer: eigen }) }
  }
  const alt = ansatzNummer(felder, i, nr)
  const neu = eigen || vorgabe
  if (alt === neu) return { aenderungen: [], nummer: neu }
  const kopf: Aenderung = eigen ? { art: 'setze', pfad: ['ansaetze', i, 'nummer'], wert: eigen } : { art: 'entferne', pfad: ['ansaetze', i, 'nummer'] }
  const f = folgendeProdukte(felder, i, { nummer: alt, direkt: gleich(alt, vorgabe) }, { nummer: neu, direkt: !eigen })
  return { aenderungen: [kopf, ...f.aenderungen, ...datenUmbenennen(felder, f.paare), ...quelleUmbenennen(felder, f.paare)], nummer: neu }
}

// Wird von zwei Ansätzen einer entfernt, heißt der verbleibende wieder wie der Eintrag: seine eigene Nummer fällt weg,
// seine Produkte heißen wieder ST201 statt ST201-A (ein weiteres ST201-2 statt ST201-A2), Daten und Verweise im Eintrag
// gehen mit. bleibt: Index des verbleibenden Ansatzes VOR dem Entfernen; die Änderungen gehören vor das Entfernen.
// Der Buchstabe des Ansatzes (id) bleibt, er ist bei einem einzigen Ansatz nirgends zu sehen.
export function idsFuerEinenAnsatz(felder: Roh, bleibt: number): { aenderungen: Aenderung[]; alt: string; neu: string } | null {
  const nr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze)
  const a = ansaetze[bleibt]
  if (!nr || ansaetze.length !== 2 || !a) return null
  const weg = bleibt === 0 ? 1 : 0
  const alt = ansatzNummer(felder, bleibt, nr)
  const aenderungen: Aenderung[] = []
  if (a.nummer !== undefined) aenderungen.push({ art: 'entferne', pfad: ['ansaetze', bleibt, 'nummer'] })
  if (!gleich(alt, nr)) {
    const f = folgendeProdukte(felder, bleibt, { nummer: alt, direkt: gleich(alt, `${nr}-${String(a.id ?? 'A')}`) }, { nummer: nr, direkt: false }, weg)
    aenderungen.push(...f.aenderungen, ...datenUmbenennen(felder, f.paare), ...quelleUmbenennen(felder, f.paare, weg))
  }
  return aenderungen.length ? { aenderungen, alt, neu: nr } : null
}

// Nummer für einen weiteren Ansatz, wenn alle vorhandenen eine eigene Nummer nach demselben Muster tragen:
// ST201_1, ST201_2 → ST201_3 (führende Nullen bleiben), ST201a, ST201b → ST201c. Sonst undefined: der neue Ansatz
// heißt nach der Vorgabe Nummer-Buchstabe.
export function naechsteAnsatzNummer(felder: Roh): string | undefined {
  const nr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze)
  if (!nr || ansaetze.length < 2) return undefined
  const nummern = ansaetze.map((a) => (typeof a.nummer === 'string' ? a.nummer.trim() : ''))
  if (nummern.some((n) => !n)) return undefined
  const vergeben = new Set(nummern.map(gross))
  const frei = (kandidat: string) => !vergeben.has(gross(kandidat)) && gueltigeAnsatzNummer(kandidat, nr)
  const teile = (muster: RegExp) => {
    const m = nummern.map((n) => muster.exec(n))
    return m.every((x) => x && x[1].length >= nr.length && gleich(x[1], m[0]?.[1])) ? (m as RegExpExecArray[]) : null
  }
  const zahl = teile(/^(.*?)(\d+)$/)
  if (zahl) {
    const breite = zahl.every((m) => m[2].length === zahl[0][2].length) && zahl.some((m) => m[2].startsWith('0')) ? zahl[0][2].length : 0
    const start = Math.max(...zahl.map((m) => parseInt(m[2], 10))) + 1
    for (let n = start; n < start + 100; n++) {
      const kandidat = zahl[0][1] + String(n).padStart(breite, '0')
      if (frei(kandidat)) return kandidat
    }
    return undefined
  }
  const buchstabe = teile(/^(.*?)([A-Za-z])$/)
  if (buchstabe) {
    const klein = buchstabe.every((m) => m[2] === m[2].toLowerCase())
    const hoechster = Math.max(...buchstabe.map((m) => m[2].toUpperCase().charCodeAt(0)))
    for (let c = hoechster + 1; c <= 90; c++) {
      const kandidat = buchstabe[0][1] + (klein ? String.fromCharCode(c).toLowerCase() : String.fromCharCode(c))
      if (frei(kandidat)) return kandidat
    }
  }
  return undefined
}

// Weiterer Ansatz im selben Eintrag als Kopie eines vorhandenen, nach denselben Regeln wie beim Eintrag: gleiche
// Stoffe mit Äquivalenten, gleiches Reaktionsschema (dieselbe Datei, bis man es im neuen Ansatz ändert), Produkte
// ohne Ergebnisse. Die Kurzbeschreibung bleibt leer, dort steht, was diesen Ansatz unterscheidet.
// nummern (seit 10.11.2026): die Nummer der Vorlage und die des neuen Ansatzes, wenn sie nicht die Vorgabe
// Nummer-Buchstabe sind (eigene Nummer wie ST201_1; die Vorlage als einziger Ansatz heißt wie der Eintrag).
// Produkt-IDs: Varianten (Screening) heißen Nummer-Variante, ein Zusatz bleibt (ST250-M1, das Zwischenprodukt der
// Variante M, wird ST250-C-M1); sonst behielte eine Variante wie ST250-B ihre ID und gäbe es sie doppelt (Prüfung
// vom 08.11.2026). Andere IDs folgen der Nummer (ST201-A2 → ST201-C2), eigene Namen bleiben.
export function kopiereAnsatz(a: Roh, nr: string, neuId: string, nummern?: { alt?: string; neu?: string }): Roh {
  const altId = String(a.id ?? '')
  const altVorgabe = `${nr}-${altId}`
  const neuVorgabe = `${nr}-${neuId}`
  const altNummer = nummern?.alt?.trim() || altVorgabe
  const neu: Basis = { nummer: nummern?.neu?.trim() || neuVorgabe, direkt: false }
  neu.direkt = gleich(neu.nummer, neuVorgabe)
  // wovon die IDs der Vorlage abgeleitet sein können: ihre eigene Nummer, die Vorgabe, die Nummer des Eintrags
  const basen: Basis[] = []
  if (!gleich(altNummer, altVorgabe) && !gleich(altNummer, nr)) basen.push({ nummer: altNummer, direkt: false })
  if (nr && altId) basen.push({ nummer: altVorgabe, direkt: true })
  const einziger = gleich(altNummer, nr)
  const neueId = (p: Roh): string => {
    const id = String(p.id ?? '')
    const v = typeof p.variante === 'string' ? p.variante.trim() : ''
    if (v) {
      for (const vorn of [`${altNummer}-${v}`, `${altVorgabe}-${v}`, `${nr}-${v}`]) if (id.toUpperCase().startsWith(vorn.toUpperCase())) return `${neu.nummer}-${v}${id.slice(vorn.length)}`
      return `${neu.nummer}-${v}`
    }
    if (nr && gleich(id, nr)) return neu.nummer
    for (const basis of basen) {
      const wert = folgeId(id, basis, neu)
      if (wert !== null) return wert
    }
    // die Vorlage ist der einzige Ansatz: ein weiteres Produkt ST201-2 wird ST201-B2
    return (einziger && nr ? folgeId(id, { nummer: nr, direkt: false }, neu) : null) ?? id
  }
  const n: Roh = { id: neuId }
  if (!neu.direkt) n.nummer = neu.nummer
  if (typeof a.schema === 'string' && a.schema) n.schema = a.schema
  n.stoffe = kopiereStoffe(a)
  // Peptid: Sequenz und Bedingungen kommen mit (sie beschreiben den Ansatz), Ergebnisse und abgehakte Schritte nicht
  if (a.peptid && typeof a.peptid === 'object') n.peptid = peptidKopie(a.peptid as Roh)
  const produkte = liste(a.produkte).map((p) => ({ id: neueId(p), ...nimm(p, PRODUKT) }))
  n.produkte = produkte.length ? produkte : [{ id: neu.nummer }]
  return n
}

// Kommt zu einem einzigen Ansatz ein zweiter dazu, heißt sein Produkt nach dem Datenformat nicht mehr STxxx,
// sondern STxxx-A. Verweise unter Daten (zu) ziehen mit. Andere IDs bleiben, wie sie sind.
export function idsFuerZweitenAnsatz(felder: Roh): { aenderungen: Aenderung[]; alt: string; neu: string } | null {
  const nr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze)
  if (!nr || ansaetze.length !== 1) return null
  const id = String(ansaetze[0].id ?? 'A')
  const neu = `${nr}-${id}`
  const aenderungen: Aenderung[] = []
  const paare: Paar[] = []
  // STxxx wird STxxx-A, ein weiteres Produkt STxxx-2 wird STxxx-A2
  liste(ansaetze[0].produkte).forEach((p, i) => {
    const alt = String(p.id ?? '')
    const zahl = alt.toUpperCase().startsWith(`${nr.toUpperCase()}-`) ? /^\d+$/.exec(alt.slice(nr.length + 1))?.[0] : undefined
    if (alt.toUpperCase() !== nr.toUpperCase() && !zahl) return
    const wert = zahl ? `${neu}${zahl}` : neu
    aenderungen.push({ art: 'setze', pfad: ['ansaetze', 0, 'produkte', i, 'id'], wert })
    if (!paare.some((x) => gleich(x.alt, alt))) paare.push({ alt, neu: wert })
  })
  if (!aenderungen.length) return null
  // Daten und Verweise im Eintrag (quelle) je Zeile einmal, mit allen neuen IDs zugleich (seit 10.11.2026; vorher je
  // alter ID eine eigene Änderung aus dem alten Stand: hingen an einer Messung zwei umbenannte IDs, blieb nur die
  // zweite Umbenennung stehen. Verweise im Eintrag zogen vorher nicht mit.)
  return { aenderungen: [...aenderungen, ...datenUmbenennen(felder, paare), ...quelleUmbenennen(felder, paare)], alt: nr, neu }
}

// Daten (Feld zu), die an der Produkt-ID alt hängen, an neu hängen; behalten: alt bleibt zusätzlich stehen (für eine
// ID, die mehrere Produkte hatten: die Daten galten für alle, also danach für beide IDs)
function datenUmhaengen(felder: Roh, alt: string, neu: string, behalten = false): Aenderung[] {
  const gleich = (x: unknown) => String(x).toUpperCase() === alt.toUpperCase()
  return liste(felder.daten).flatMap((d, i): Aenderung[] => {
    const zu = d.zu
    const vorher = typeof zu === 'string' ? [zu] : Array.isArray(zu) ? zu : []
    if (!vorher.some(gleich)) return []
    if (!behalten) return [{ art: 'setze', pfad: ['daten', i, 'zu'], wert: typeof zu === 'string' ? neu : vorher.map((x) => (gleich(x) ? neu : x)) }]
    if (vorher.some((x) => String(x).toUpperCase() === neu.toUpperCase())) return []
    return [{ art: 'setze', pfad: ['daten', i, 'zu'], wert: [...vorher, neu] }]
  })
}

// Stand bis 07.11.2026 (nach Rückmeldung vom 30.10.2026): nächste freie ID, ist STxxx vergeben, STxxx-2 bzw.
// STxxx-A2. Davor bekam jedes weitere Produkt dieselbe ID. Seit 07.11.2026 wieder so, siehe unten.
// ID eines weiteren Produkts: die Nummer des Eintrags, bei mehreren Ansätzen Nummer-Ansatz (z. B. ST201-A), auch
// wenn sie schon vergeben ist. Rückmeldung vom 07.11.2026: „Hier sollte keine -2, -3 dahinterstehen, sondern nur die Nummer,
// man kann ja bei Bedarf in den Namen hinten extra Information eintragen.“ Vorher bekam ein weiteres Produkt die
// nächste freie ID (ST201-2, ST201-A2). Produkte mit derselben ID unterscheidet dann der Name.
// Seit 10.11.2026 ist das die Nummer des Ansatzes (ansatzNummer): eine eigene Nummer wie ST201_1 gilt auch hier.
export function naechsteProduktId(felder: Roh, ai: number, nr = String(felder.nr ?? '')): string {
  return ansatzNummer(felder, ai, nr)
}

// Produkt-ID von Hand ändern (leer: ohne ID). Daten, die an der alten ID hängen, ziehen mit, wenn sie im Eintrag nur
// einmal vorkam. Hatten mehrere Produkte die alte ID, ist nicht zu sagen, welches gemeint war: dann hängen die Daten
// danach an beiden IDs, statt still beim anderen Produkt zu landen (Prüfung vom 07.11.2026)
export function produktIdAendern(felder: Roh, ai: number, pi: number, neu: string): Aenderung[] {
  const ansaetze = liste(felder.ansaetze)
  const alt = String(liste(ansaetze[ai]?.produkte)[pi]?.id ?? '')
  const pfad = ['ansaetze', ai, 'produkte', pi, 'id']
  const aenderungen: Aenderung[] = [neu ? { art: 'setze', pfad, wert: neu } : { art: 'entferne', pfad }]
  const anzahl = ansaetze.flatMap((x) => liste(x.produkte)).filter((p) => String(p.id ?? '').toUpperCase() === alt.toUpperCase()).length
  return alt && neu ? [...aenderungen, ...datenUmhaengen(felder, alt, neu, anzahl > 1)] : aenderungen
}

export function kopieFelder(felder: Roh, k: NeuerKopf): Roh {
  const altNr = String(felder.nr ?? '')
  const ansaetze = liste(felder.ansaetze).map((a) => {
    const n: Roh = { id: a.id }
    if (typeof a.titel === 'string' && a.titel) n.titel = a.titel
    if (typeof a.schema === 'string' && a.schema) n.schema = neuerSchemaName(a.schema, altNr, k.nr)
    n.stoffe = kopiereStoffe(a)
    if (a.peptid && typeof a.peptid === 'object') n.peptid = peptidKopie(a.peptid as Roh)
    n.produkte = liste(a.produkte).map((p) => ({ id: neueProduktId(String(p.id ?? ''), altNr, k.nr), ...nimm(p, PRODUKT) }))
    return n
  })
  const kopf: Roh = { format: 2, typ: 'ansatz', ...(felder.synthese === 'peptid' ? { synthese: 'peptid' } : {}), nr: k.nr, datum: k.datum, projekt: k.projekt, titel: k.titel }
  if (typeof felder.bedingungen === 'string' && felder.bedingungen) kopf.bedingungen = felder.bedingungen
  kopf.ansaetze = ansaetze.length ? ansaetze : [{ id: 'A', stoffe: [], produkte: [{ id: k.nr }] }]
  return kopf
}

// ---------------------------------------------------------------------------------------------------------------
// Ansatz aus einem ANDEREN Eintrag übernehmen (Rückmeldung vom 08.11.2026: „Lass uns [Eintrag] wiederholen, aber mit doppelter
// Ansatzgröße“ … „Claude sollte hier verstehen, dass er die Eintragung in dem neuen Laborbucheintrag machen sollte“;
// Werkzeug ansatz_uebernehmen). Wie beim Kopieren: Stoffe mit Rolle, Äquivalenten, Struktur, Molmasse, Dichte,
// Konzentration und Gehalt, Stufen samt Namen, Produkte ohne Ergebnisse. Anders als dort:
// - Mengen: die Bezugssubstanz jeder Stufe und Zeilen ohne Äquivalente (ein Lösungsmittel ohne Konzentration, alte
//   Zeilen mit fester Menge) behalten ihre Menge, mal faktor. Zeilen mit Äquivalenten oder Konzentration verlieren ihre
//   Menge nur, wenn die App dieselbe Art Menge (Masse, Volumen, Stoffmenge) daraus wieder rechnet; sonst (keine Molmasse,
//   keine Dichte, Bezug ohne Molmasse) bleibt auch ihre Menge, mal faktor (Prüfung vom 08.11.2026: vorher fielen solche
//   Mengen still weg).
// - quelle: zeigt eine Zeile auf ein Produkt dieses Ansatzes der Vorlage (z. B. Stufe 2 aus Stufe 1), zeigt sie im
//   neuen Ansatz auf das neue Produkt; ein Verweis auf einen anderen Eintrag bleibt (dasselbe Ausgangsmaterial), ein
//   Verweis auf einen anderen Ansatz der Vorlage bleibt und wird gesondert gemeldet.
// - Alles, was Claude hier einträgt, ist als von Claude markiert.
// Die Schemadateien kopiert das Werkzeug (Hauptprozess); hier nur die Felder.
const MENGEN = ['menge_mg', 'menge_g', 'volumen_uL', 'volumen_mL', 'stoffmenge_umol', 'stoffmenge_mmol', 'stoffmenge_mol']
const ART: Record<string, 'mg' | 'uL' | 'mmol'> = {
  menge_mg: 'mg',
  menge_g: 'mg',
  volumen_uL: 'uL',
  volumen_mL: 'uL',
  stoffmenge_umol: 'mmol',
  stoffmenge_mmol: 'mmol',
  stoffmenge_mol: 'mmol'
}
const STOFF_UEBERNEHMEN = STOFF

// Zahl mal Faktor, mit höchstens vier gültigen Ziffern, im Stil der Vorlage (Komma bleibt Komma); unlesbar → null
export function skaliereText(wert: unknown, faktor: number): string | null {
  const text = typeof wert === 'number' ? String(wert) : typeof wert === 'string' ? wert.trim() : ''
  if (!text) return null
  if (faktor === 1) return text
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(text)) return null
  const n = parseFloat(text.replace(',', '.')) * faktor
  const aus = String(Number(n.toPrecision(4)))
  return text.includes(',') ? aus.replace('.', ',') : aus
}

export type Uebernahme = {
  ansatz: Roh
  bezug: { stufe: number; name: string; feld: string; alt: string; neu: string }[]
  // nichtBerechenbar: die App rechnet diese Art Menge nicht (Molmasse, Dichte oder Bezug fehlt); abweichend: die Menge
  // der Vorlage passt nicht zu ihren Äquivalenten (z. B. gerundete Äquivalente in übertragenen Einträgen), gerechnet
  // wäre der Wert in gerechnet
  skaliert: { name: string; feld: string; alt: string; neu: string; nichtBerechenbar?: boolean; abweichend?: boolean; gerechnet?: string; unlesbar?: boolean }[]
  nichtSkaliert: string[] // Namen von Zeilen mit einer Menge, die sich nicht lesen ließ
  umgehaengt: { name: string; alt: string; neu: string }[]
  fremdeQuelle: { name: string; quelle: string }[]
  vorlageQuelle: { name: string; quelle: string }[] // Verweis auf einen anderen Ansatz der Vorlage
  produkte: { alt: string; neu: string }[]
  massstab?: { alt: string; neu: string } // Peptid, in µmol
  massstabUnlesbar?: string // Peptid: Maßstab nicht lesbar, unverändert übernommen
}

// Einheit der Mengenfelder gegenüber der Rechnung (die rechnet in mg, µL und mmol)
const EINHEIT: Record<string, number> = { menge_g: 1000, volumen_mL: 1000, stoffmenge_umol: 0.001, stoffmenge_mol: 1000 }

const gesetzt = (x: unknown) => x !== undefined && x !== null && String(x).trim() !== ''

// vorlageAnsaetze: die Buchstaben aller Ansätze der Vorlage (für Verweise auf die Vorlage selbst)
export function uebernommenerAnsatz(
  quelle: Roh,
  o: { altNr: string; neuId: string; produktBasis: string; zielNr: string; faktor: number; datum: string; vorlageAnsaetze?: string[] }
): Uebernahme {
  const altId = String(quelle.id ?? '')
  const gross = (x: unknown) => String(x ?? '').trim().toUpperCase()
  const marke = { von: 'claude', status: 'uebernommen', datum: o.datum }
  const aus: Uebernahme = { ansatz: { id: o.neuId }, bezug: [], skaliert: [], nichtSkaliert: [], umgehaengt: [], fremdeQuelle: [], vorlageQuelle: [], produkte: [] }
  // Produkte: die Nummer der Vorlage (auch mit Ansatz, z. B. ST250-A) wird die neue Nummer; ein Zusatz bleibt, so
  // behalten Zwischenprodukte und Varianten ihre eigene ID (ST250-1 → ST251-1 bzw. ST251-B1, ST250-M1 → ST251-M1 bzw.
  // ST251-B-M1; Prüfung vom 08.11.2026: vorher wurden Zwischen- und Endprodukt gleich benannt)
  const altProdukte = liste(quelle.produkte)
  const vorlageMehrere = (o.vorlageAnsaetze ?? [altId]).length > 1
  const zielMehrere = o.produktBasis.toUpperCase() !== o.zielNr.toUpperCase()
  const neueId = (p: Roh): string => {
    const id = String(p.id ?? '').trim()
    const v = typeof p.variante === 'string' ? p.variante.trim() : ''
    const g = id.toUpperCase()
    const nr = gross(o.altNr)
    const mitAnsatz = `${nr}-${gross(altId)}`
    let rest: string | null = null
    if (nr && vorlageMehrere && altId && g.startsWith(mitAnsatz)) rest = id.slice(mitAnsatz.length)
    else if (nr && g.startsWith(nr) && !/[A-Z0-9]/.test(g.charAt(nr.length))) rest = id.slice(nr.length)
    if (rest === null) return v ? `${o.produktBasis}-${v}` : o.produktBasis
    if (!rest) return o.produktBasis
    if (!rest.startsWith('-') && !/^\d/.test(rest)) return `${o.produktBasis}${rest}` // z. B. „ Stufe 1“
    const zusatz = rest.replace(/^-/, '')
    if (!zielMehrere) return `${o.zielNr}-${zusatz}`
    return /^\d/.test(zusatz) ? `${o.produktBasis}${zusatz}` : `${o.produktBasis}-${zusatz}`
  }
  const produkte = altProdukte.map((p) => {
    const id = neueId(p)
    if (String(p.id ?? '')) aus.produkte.push({ alt: String(p.id), neu: id })
    return { id, ...nimm(p, PRODUKT), von: 'claude', datum: o.datum }
  })
  const zuNeu = new Map<string, string>()
  altProdukte.forEach((p, i) => {
    const id = gross(p.id)
    if (id && !zuNeu.has(id)) zuNeu.set(id, String(produkte[i].id))
  })
  const ansaetzeVorlage = (o.vorlageAnsaetze ?? [altId]).map(gross)
  // die nackte Nummer der Vorlage meint diesen Ansatz nur, wenn die Vorlage keinen anderen hat
  if (!zuNeu.has(gross(o.altNr)) && produkte.length && ansaetzeVorlage.length <= 1) zuNeu.set(gross(o.altNr), String(produkte[0].id))
  if (altId && !zuNeu.has(gross(`${o.altNr}-${altId}`)) && produkte.length) zuNeu.set(gross(`${o.altNr}-${altId}`), String(produkte[0].id))
  // Verweis auf die Vorlage, der kein Produkt trifft (z. B. ST250-A1 für das Zwischenprodukt aus Stufe 1): gehört er
  // zu diesem Ansatz, zeigt er danach ebenso auf den neuen Eintrag (ST251-A1 bzw. ST251-B1), sonst auf einen anderen
  // Ansatz der Vorlage
  const zuVorlage = (q: string): { neu: string } | 'anderer' | null => {
    const g = q.toUpperCase()
    const nr = gross(o.altNr)
    if (!nr || !g.startsWith(nr) || (g.length > nr.length && /[A-Z0-9]/.test(nr.slice(-1)) && /[A-Z0-9]/.test(g.charAt(nr.length)))) return null
    const rest = q.slice(o.altNr.length) // z. B. „-A1“ oder „ Stufe 1“
    const m = /^-([A-Za-z]+)(.*)$/.exec(rest)
    if (m && ansaetzeVorlage.includes(m[1].toUpperCase())) {
      return m[1].toUpperCase() === gross(altId) ? { neu: `${o.zielNr}-${o.neuId}${m[2]}` } : 'anderer'
    }
    // ohne Ansatz-Buchstaben (ST250-1, „ST250 Stufe 1“, die nackte Nummer): unter der Nummer des neuen Ansatzes
    // (ST251-B1 bzw. „ST251-B Stufe 1“, wenn das Ziel mehrere Ansätze hat), sonst zeigte er in einen anderen Ansatz
    if (ansaetzeVorlage.length > 1) return 'anderer'
    if (o.produktBasis.toUpperCase() !== o.zielNr.toUpperCase() && rest.startsWith('-')) return { neu: `${o.produktBasis}${rest.slice(1)}` }
    return { neu: `${o.produktBasis}${rest}` }
  }

  const quellZeilen = liste(quelle.stoffe).filter((s) => s.status !== 'vorschlag')
  // offen: Mengen von Zeilen mit Äquivalenten, die nur bleiben, wenn die App sie nicht selbst rechnet
  const offen: { i: number; f: string }[] = []
  const stoffe = quellZeilen.map((s, i) => {
    const n: Roh = { ...nimm(s, STOFF_UEBERNEHMEN), ...marke }
    const name = String(s.name ?? '') || '(ohne Namen)'
    const mitAequiv = gesetzt(s.aequiv)
    const mitKonz = s.rolle === 'loesungsmittel' && gesetzt(s.konz_M)
    const fest = s.bezug === true || (!mitAequiv && !mitKonz)
    for (const f of MENGEN) {
      if (!gesetzt(s[f])) continue
      if (!fest) {
        offen.push({ i, f })
        continue
      }
      const neu = skaliereText(s[f], o.faktor)
      if (neu === null) {
        aus.nichtSkaliert.push(name)
        continue
      }
      n[f] = neu
      if (o.faktor !== 1) n.herkunft = { ...(n.herkunft as Roh | undefined), [f]: 'claude' }
      const eintrag = { name, feld: f, alt: String(s[f]), neu }
      if (s.bezug === true) aus.bezug.push({ stufe: typeof s.stufe === 'number' ? s.stufe : 1, ...eintrag })
      else aus.skaliert.push(eintrag)
    }
    const q = String(s.quelle ?? '').trim()
    if (q) {
      const ziel = zuNeu.get(q.toUpperCase())
      const vorlage = ziel ? null : zuVorlage(q)
      if (ziel || (vorlage && vorlage !== 'anderer')) {
        const neu = ziel ?? (vorlage as { neu: string }).neu
        n.quelle = neu
        aus.umgehaengt.push({ name, alt: q, neu })
      } else {
        n.quelle = q
        if (vorlage === 'anderer') aus.vorlageQuelle.push({ name, quelle: q })
        else aus.fremdeQuelle.push({ name, quelle: q })
      }
    }
    return n
  })
  // Was die App aus Äquivalenten und Bezug so rechnet, wie es in der Vorlage stand, fällt weg. Verglichen wird im
  // Maßstab der Vorlage (die Vorlage ohne diese Mengen gerechnet), damit gerundete Mengen nicht erst durch das Skalieren
  // abweichen. Rechnet die App diese Art Menge nicht oder käme etwas anderes heraus (z. B. gerundete Äquivalente in
  // übertragenen Einträgen), bleibt die Menge der Vorlage, mal faktor.
  if (offen.length) {
    const ohneMengen = quellZeilen.map((s, i) => {
      const n: Roh = { ...s }
      for (const x of offen) if (x.i === i) delete n[x.f]
      return n
    })
    const r = rechneAnsatz({ stoffe: ohneMengen, produkte: altProdukte })
    for (const { i, f } of offen) {
      const s = quellZeilen[i]
      const name = String(s.name ?? '') || '(ohne Namen)'
      const neu = skaliereText(s[f], o.faktor)
      if (neu === null) {
        aus.nichtSkaliert.push(name)
        continue
      }
      // nicht lesbar (z. B. „ca. 75“), bei Faktor 1: bleibt wörtlich und wird gemeldet, statt still wegzufallen
      if (leseZahl(s[f]) === null) {
        stoffe[i][f] = neu
        aus.skaliert.push({ name, feld: f, alt: String(s[f]), neu, unlesbar: true })
        continue
      }
      const g = r.zeilen[i]?.[ART[f]]
      const gerechnet = g ? g.zahl / (EINHEIT[f] ?? 1) : null
      if (gerechnet !== null && !weichtAb(s[f], gerechnet)) continue
      stoffe[i][f] = neu
      if (o.faktor !== 1) stoffe[i].herkunft = { ...(stoffe[i].herkunft as Roh | undefined), [f]: 'claude' }
      aus.skaliert.push(
        gerechnet === null
          ? { name, feld: f, alt: String(s[f]), neu, nichtBerechenbar: true }
          : { name, feld: f, alt: String(s[f]), neu, abweichend: true, gerechnet: String(Number((gerechnet * o.faktor).toPrecision(3))) }
      )
    }
  }
  aus.ansatz.stoffe = stoffe
  // Peptid: Sequenz und Bedingungen ja, die abgehakte Checkliste (Protokoll der Arbeit) nicht; der Maßstab mal faktor,
  // auch wenn die Vorlage mit dem Vorgabewert rechnete (Feld leer). Alles als von Claude markiert wie bei peptid_aendern
  // (herkunft je Feld, Bausteine mit von), Prüfung vom 08.11.2026
  if (quelle.peptid && typeof quelle.peptid === 'object') {
    const p = structuredClone(quelle.peptid) as Roh
    delete p.checkliste
    delete p.herkunft
    if (o.faktor !== 1) {
      const alt = gesetzt(p.massstab_umol) ? String(p.massstab_umol).trim() : PEPTID_VORGABEN.massstab_umol
      const neu = skaliereText(alt, o.faktor)
      if (neu === null) aus.massstabUnlesbar = alt
      else {
        p.massstab_umol = neu
        aus.massstab = { alt, neu }
      }
    }
    // Einstellungen und Sequenz über herkunft je Feld; Bausteine und Bedingungen je Position tragen von (so zeigt die
    // App das Zeichen an der Position, wie bei peptid_aendern)
    const herkunft: Roh = {}
    for (const [k, v] of Object.entries(p)) if (v !== undefined && v !== null && v !== '' && !['bausteine', 'bedingungen', 'doppelt'].includes(k)) herkunft[k] = 'claude'
    for (const k of ['bausteine', 'bedingungen']) if (Array.isArray(p[k])) p[k] = (p[k] as unknown[]).map((b) => (b && typeof b === 'object' ? { ...(b as Roh), von: 'claude' } : b))
    if (Object.keys(herkunft).length) p.herkunft = herkunft
    aus.ansatz.peptid = p
  }
  aus.ansatz.produkte = produkte.length ? produkte : [{ id: o.produktBasis }]
  if (quelle.stufennamen && typeof quelle.stufennamen === 'object' && !Array.isArray(quelle.stufennamen)) aus.ansatz.stufennamen = structuredClone(quelle.stufennamen)
  if (typeof quelle.schema_marke === 'string' && quelle.schema_marke) aus.ansatz.schema_marke = quelle.schema_marke
  aus.ansatz.von = 'claude'
  return aus
}

// Leerer Ansatz, wie ihn ein neuer Eintrag mitbringt: keine Stoffe außer Platzhaltern, Produkte nur mit der
// vorgegebenen ID (nr bzw. nr-Buchstabe), kein Schema, keine Stufennamen, keine Kurzbeschreibung; ein Peptid nur mit
// leerer Sequenz und den Vorgabewerten (Prüfung vom 08.11.2026: vorher galten eigene Produkt-IDs und Stufennamen als
// leer und wurden überschrieben, ein frischer Peptid-Eintrag dagegen nie als leer)
// andere: die übrigen Ansätze des Eintrags (für die Einstellungen eines Peptid-Ansatzes)
export function istLeererAnsatz(a: Roh, nr?: string, o: { andere?: Roh[] } = {}): boolean {
  const platzhalter = (z: Roh) => !String(z.name ?? '').trim() && Object.keys(z).every((k) => ['name', 'rolle', 'bezug', 'stufe'].includes(k))
  if (liste(a.stoffe).some((z) => !platzhalter(z))) return false
  // eine eigene Nummer des Ansatzes (ST201_1) ist als Produkt-ID ebenso Vorgabe; sie allein füllt den Ansatz nicht
  const vorgabeIds = nr ? [nr, `${nr}-${String(a.id ?? 'A')}`, ...(gesetzt(a.nummer) ? [String(a.nummer).trim()] : [])].map((x) => x.toUpperCase()) : null
  for (const p of liste(a.produkte)) {
    if (Object.keys(p).some((k) => !['id', 'name'].includes(k) || (k === 'name' && String(p.name ?? '').trim()))) return false
    if (vorgabeIds && gesetzt(p.id) && !vorgabeIds.includes(String(p.id).trim().toUpperCase())) return false
  }
  if (a.schema || a.chemdraw || (Array.isArray(a.schemata) && a.schemata.length)) return false
  if (gesetzt(a.titel) || gesetzt(a.name) || gesetzt(a.schema_marke)) return false
  // eigene Beschreibung des Ansatzes (seit 10.11.2026)
  if (gesetzt(a.beschreibung)) return false
  if (a.stufennamen && typeof a.stufennamen === 'object' && Object.values(a.stufennamen as Roh).some(gesetzt)) return false
  // Text der Stufen (Tabelle mit Beschreibung, seit 09.11.2026): ein Ansatz mit Text ist nicht leer
  if (a.stufentexte && typeof a.stufentexte === 'object' && Object.values(a.stufentexte as Roh).some(gesetzt)) return false
  if (a.textfelder && typeof a.textfelder === 'object' && Object.values(a.textfelder as Roh).some(gesetzt)) return false
  if (a.peptid !== undefined && a.peptid !== null) {
    if (typeof a.peptid !== 'object') return false
    // Inhalt eines Peptid-Ansatzes: Sequenz, Bausteine, Doppelkupplungen, Bedingungen je Position, abgehakte Schritte.
    // Die übrigen Felder sind Einstellungen (Harz, Maßstab, Äquivalente): sie zählen nicht, solange sie den Vorgaben
    // entsprechen oder denen eines anderen Ansatzes (so legt „+ Ansatz“ in der App einen neuen an)
    const leer = (v: unknown): boolean => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v as Roh).some((x): boolean => !leer(x)))
    const vorgaben = PEPTID_VORGABEN as Record<string, unknown>
    const andere = (o.andere ?? []).map((x) => (x.peptid && typeof x.peptid === 'object' ? (x.peptid as Roh) : null)).filter((x): x is Roh => !!x)
    for (const [k, v] of Object.entries(a.peptid as Roh)) {
      if (k === 'herkunft') continue
      if (['sequenz', 'bausteine', 'doppelt', 'bedingungen', 'checkliste'].includes(k)) {
        if (!leer(v)) return false
        continue
      }
      if (v === undefined || v === null || v === '') continue
      const gleich = (w: unknown) => JSON.stringify(w) === JSON.stringify(v) || (typeof w !== 'object' && typeof v !== 'object' && String(w) === String(v))
      if (!(k in vorgaben && gleich(vorgaben[k])) && !andere.some((x) => gleich(x[k]))) return false
    }
  }
  return true
}

// Buchstabe für einen neuen Ansatz: frei, wenn es weder einen Ansatz noch eine Produkt-ID nr-Buchstabe gibt (auch
// nicht mit Zusatz wie nr-B2). Screening-Einträge haben Varianten-Produkte nr-A … nr-K in einem Ansatz (Prüfung vom
// 08.11.2026: vorher bekam ein neuer Ansatz B die schon vergebene ID nr-B). null: kein Buchstabe frei
export function freierAnsatzBuchstabe(felder: Roh): string | null {
  const nr = String(felder.nr ?? '').toUpperCase()
  const ansaetze = liste(felder.ansaetze)
  const vergeben = new Set(ansaetze.map((a) => String(a.id ?? '').toUpperCase()))
  const ids = ansaetze.flatMap((a) => liste(a.produkte)).map((p) => String(p.id ?? '').trim().toUpperCase())
  // hat ein Ansatz von Hand die Nummer nr-C bekommen, ist C nicht mehr frei (seit 10.11.2026)
  const nummern = new Set(ansaetze.map((a) => String(a.nummer ?? '').trim().toUpperCase()).filter(Boolean))
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (vergeben.has(c)) continue
    const praefix = `${nr}-${c}`
    if (nr && nummern.has(praefix)) continue
    if (nr && ids.some((id) => id.startsWith(praefix) && !/[A-Z]/.test(id.charAt(praefix.length)))) continue
    return c
  }
  return null
}
