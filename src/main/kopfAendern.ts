// Gezielte Änderungen im Kopfbereich (YAML zwischen den ---) einer Notiz. Schreibregel 3 im Datenformat:
// nur geänderte Felder schreiben, unbekannte Felder und den Text unverändert lassen. Deshalb wird nie der
// ganze Kopf neu ausgegeben (die YAML-Bibliothek machte dabei z. B. aus [A, B] ein [ A, B ]), sondern nur
// das Textstück ersetzt, das zur Änderung gehört: ein Wert, ein Feld, eine Listenzeile oder eine
// Inline-Klammer. Am Ende wird geprüft, ob genau die erwarteten Werte herauskommen; sonst kein Ergebnis.
import { isDeepStrictEqual } from 'node:util'
import { Document, Pair, Scalar, YAMLMap, YAMLSeq, isCollection, isMap, isScalar, isSeq, parseDocument } from 'yaml'
import type { Node as YamlKnoten } from 'yaml'
import { wendeAufWerteAn } from '../shared/aenderungen.ts'
import type { Aenderung, Pfad } from '../shared/typen'
// Übersetzung als sprache.t, weil t in den Funktionen unten der Text des Kopfs ist
import * as sprache from '../shared/sprache.ts'

export class KopfFehler extends Error {
  constructor(meldung: string) {
    super(meldung)
    this.name = 'KopfFehler'
  }
}

/* ---------- Notiz in Kopf und Rest zerlegen ---------- */

export type Notiz = {
  vorspann: string // ggf. BOM und die erste Zeile ---
  kopf: string // YAML, Zeilenenden als \n
  rest: string // ab der schließenden ---, unverändert
  crlf: boolean
}

export function zerlegeNotiz(text: string): Notiz {
  const anfang = /^(﻿?---[ \t]*(\r?\n))/.exec(text)
  if (!anfang) throw new KopfFehler(sprache.t('Die Notiz hat keinen Kopfbereich (--- in der ersten Zeile).'))
  const danach = text.slice(anfang[1].length)
  const schluss = /^---[ \t]*(?:\r?\n|$)/m.exec(danach)
  if (!schluss) throw new KopfFehler(sprache.t('Der Kopfbereich ist nicht mit --- abgeschlossen.'))
  const crlf = anfang[2] === '\r\n'
  const roh = danach.slice(0, schluss.index)
  return { vorspann: anfang[1], kopf: crlf ? roh.replace(/\r\n/g, '\n') : roh, rest: danach.slice(schluss.index), crlf }
}

export function setzeNotiz(notiz: Notiz, kopf: string): string {
  return notiz.vorspann + (notiz.crlf ? kopf.replace(/\n/g, '\r\n') : kopf) + notiz.rest
}

export function leseKopf(kopf: string): Document {
  const doc = parseDocument(kopf, { uniqueKeys: true })
  if (doc.errors.length) throw new KopfFehler(sprache.t('Der Kopfbereich ist kein gültiges YAML: {fehler}', { fehler: doc.errors[0].message }))
  if (doc.contents !== null && !isMap(doc.contents)) throw new KopfFehler(sprache.t('Der Kopfbereich enthält keine Felder.'))
  return doc
}

export function kopfWerte(kopf: string): Record<string, unknown> {
  return (leseKopf(kopf).toJS() as Record<string, unknown> | null) ?? {}
}

/* ---------- Schreibweise neuer Werte ---------- */

// Namen, Kennungen und Verweise ohne Anführungszeichen wie im Beispiel des Datenformats; die Bibliothek
// setzt sie trotzdem, wenn ein Wert sonst falsch gelesen würde (z. B. "true"). Alle anderen Texte, vor allem
// Messwerte, in doppelten Anführungszeichen, damit "13.50" oder "25,8" so bleiben.
// In herkunft stehen nur Kennungen (etikett, kataster, rdkit, literatur, claude).
// nummer: eigene Nummer eines Ansatzes (ST201_1), ansatz: Buchstabe des Ansatzes, zu dem ein Bild gehört (seit 10.11.2026)
const KENNUNGEN = new Set(['typ', 'nr', 'datum', 'projekt', 'name', 'id', 'nummer', 'ansatz', 'rolle', 'art', 'verknuepft', 'von', 'status', 'quelle', 'bild', 'schema', 'zu', 'herkunft'])
// Kleine Felder, die im Datenformat inline stehen: herkunft: { mw: rdkit }
const INLINE = new Set(['herkunft', 'nachgewogen', 'zu'])
// Werte, deren Text man direkt austauschen kann; Blöcke mit | oder > werden als ganzes Feld ersetzt
const EINZEILIG = new Set<string>([Scalar.PLAIN, Scalar.QUOTE_DOUBLE, Scalar.QUOTE_SINGLE])

// Feldname, nach dem sich die Schreibweise eines Werts richtet
function stilFeld(pfad: Pfad): string {
  const namen = pfad.filter((p): p is string => typeof p === 'string')
  if (namen.length >= 2 && namen[namen.length - 2] === 'herkunft' && typeof pfad[pfad.length - 1] === 'string') return 'herkunft'
  return namen[namen.length - 1] ?? ''
}

function forme(knoten: unknown, feld: string): void {
  if (isScalar(knoten)) {
    // mehrzeiliger Text (z. B. der Text einer Stufe, stufentexte) als Block mit |, damit er im Kopf lesbar bleibt
    if (typeof knoten.value === 'string') knoten.type = knoten.value.includes('\n') && !INLINE.has(feld) ? Scalar.BLOCK_LITERAL : KENNUNGEN.has(feld) ? Scalar.PLAIN : Scalar.QUOTE_DOUBLE
  } else if (isMap(knoten)) {
    if (INLINE.has(feld)) knoten.flow = true
    for (const p of knoten.items) forme(p.value, feld === 'herkunft' ? 'herkunft' : isScalar(p.key) ? String(p.key.value) : String(p.key))
  } else if (isSeq(knoten)) {
    if (INLINE.has(feld)) knoten.flow = true
    for (const k of knoten.items) forme(k, feld)
  }
}

function neuerKnoten(doc: Document, wert: unknown, feld: string): YamlKnoten {
  const knoten = doc.createNode(wert) as YamlKnoten
  forme(knoten, feld)
  return knoten
}

function istSkalar(wert: unknown): boolean {
  return wert === null || ['string', 'number', 'boolean'].includes(typeof wert)
}

/* ---------- Text ausgeben ---------- */

function alsText(inhalt: unknown, klammerAbstand = true): string {
  const d = new Document()
  d.contents = inhalt as YamlKnoten
  return d.toString({ lineWidth: 0, minContentWidth: 0, flowCollectionPadding: klammerAbstand })
}

function ohneSchlussumbruch(t: string): string {
  return t.endsWith('\n') ? t.slice(0, -1) : t
}

// Erste Zeile ohne Einrückung (sie beginnt an der alten Stelle), alle weiteren um spalte eingerückt
function einruecken(t: string, spalte: number, ersteAuch: boolean): string {
  const vor = ' '.repeat(spalte)
  return (
    ohneSchlussumbruch(t)
      .split('\n')
      .map((z, i) => (i === 0 && !ersteAuch ? z : vor + z))
      .join('\n') + '\n'
  )
}

/* ---------- Positionen im Text ---------- */

function zeilenAnfang(t: string, pos: number): number {
  return t.lastIndexOf('\n', pos - 1) + 1
}

// Position hinter dem Zeilenende der Zeile, in der ein Knoten bei ende aufhört
function zeilenEndeNach(t: string, ende: number): number {
  if (ende > 0 && t[ende - 1] === '\n') return ende
  const i = t.indexOf('\n', ende)
  return i < 0 ? t.length : i + 1
}

function spalte(t: string, pos: number): number {
  return pos - zeilenAnfang(t, pos)
}

function nurEinrueckung(t: string, pos: number): boolean {
  return /^[ \t]*$/.test(t.slice(zeilenAnfang(t, pos), pos))
}

function bereich(knoten: unknown): [number, number, number] | null {
  return (knoten as { range?: [number, number, number] } | null)?.range ?? null
}

function paarEnde(paar: Pair): number {
  return Math.max(bereich(paar.key)![1], bereich(paar.value)?.[1] ?? 0)
}

// Position des Strichs vor einem Listeneintrag
function strichVor(t: string, eintragAnfang: number): number {
  const s = t.lastIndexOf('-', eintragAnfang - 1)
  if (s < zeilenAnfang(t, eintragAnfang) || !nurEinrueckung(t, s)) throw new KopfFehler(sprache.t('Diese Listenschreibweise wird beim Ändern nicht unterstützt.'))
  return s
}

function ersetze(t: string, von: number, bis: number, neu: string): string {
  return t.slice(0, von) + neu + t.slice(bis)
}

/* ---------- Knoten zu einem Pfad finden ---------- */

type Fund = {
  kette: unknown[] // Knoten von der Wurzel bis zum Elternknoten
  eltern: unknown
  paar: Pair | null // bei Feldern
  index: number // Position im Elternknoten, -1 wenn es den Schlüssel noch nicht gibt
  knoten: unknown // undefined, wenn es ihn nicht gibt
}

function schluesselName(paar: Pair): string {
  return isScalar(paar.key) ? String(paar.key.value) : String(paar.key)
}

function kind(knoten: unknown, teil: string | number): unknown {
  if (isMap(knoten)) return knoten.items.find((p) => schluesselName(p) === String(teil))?.value
  if (isSeq(knoten) && typeof teil === 'number') return knoten.items[teil]
  return undefined
}

function finde(doc: Document, pfad: Pfad): Fund | null {
  if (pfad.length === 0) throw new KopfFehler(sprache.t('Leerer Pfad.'))
  if (doc.contents === null) doc.contents = new YAMLMap()
  const kette: unknown[] = [doc.contents]
  let k: unknown = doc.contents
  for (const teil of pfad.slice(0, -1)) {
    k = kind(k, teil)
    if (!isCollection(k)) return null
    kette.push(k)
  }
  const letzt = pfad[pfad.length - 1]
  if (isMap(k)) {
    const index = k.items.findIndex((p) => schluesselName(p) === String(letzt))
    const paar = index >= 0 ? k.items[index] : null
    return { kette, eltern: k, paar, index, knoten: paar ? paar.value : undefined }
  }
  if (isSeq(k)) {
    if (typeof letzt !== 'number') throw new KopfFehler(sprache.t('In einer Liste braucht der Pfad eine Zahl, nicht "{teil}".', { teil: letzt }))
    return { kette, eltern: k, paar: null, index: letzt < k.items.length ? letzt : -1, knoten: k.items[letzt] }
  }
  return null
}

// Äußerste Inline-Klammer ({ } oder [ ]) unter den Elternknoten; Änderungen darin ersetzen die ganze Klammer
function aeussereInline(kette: unknown[]): YAMLMap | YAMLSeq | null {
  for (const k of kette) if ((isMap(k) || isSeq(k)) && k.flow) return k
  return null
}

// Abstand innerhalb der Klammern so wie vorher: { mw: rdkit } bleibt mit, [A, B] ohne
function inlineNeu(t: string, klammer: YAMLMap | YAMLSeq): string {
  const r = bereich(klammer)!
  const vorher = t.slice(r[0], r[1])
  const abstand = vorher.length <= 2 || /^[[{]\s/.test(vorher)
  return ersetze(t, r[0], r[1], ohneSchlussumbruch(alsText(klammer, abstand)))
}

/* ---------- Einzelne Änderungen ---------- */

function setze(t: string, doc: Document, pfad: Pfad, wert: unknown): string {
  if (wert === undefined) return entferne(t, doc, pfad)
  const fund = finde(doc, pfad)
  const letzt = pfad[pfad.length - 1]
  if (!fund) {
    // Elternfeld fehlt oder ist leer: dort ein Feld mit dem verschachtelten Wert anlegen
    if (typeof letzt === 'number') throw new KopfFehler(sprache.t('Die Liste {liste} gibt es nicht.', { liste: pfad.slice(0, -1).join('.') }))
    return setze(t, doc, pfad.slice(0, -1), { [letzt]: wert })
  }
  const neu = neuerKnoten(doc, wert, stilFeld(pfad))
  const inline = aeussereInline(fund.kette)
  if (inline) {
    doc.setIn(pfad, neu)
    return inlineNeu(t, inline)
  }
  const alt = bereich(fund.knoten)
  // Wert ersetzt Wert in einer Zeile: nur die Zeichen des alten Werts austauschen
  // (mehrzeiliger Text wird ein Block mit | und braucht das ganze Feld)
  if (isScalar(fund.knoten) && alt && alt[0] < alt[1] && EINZEILIG.has(String(fund.knoten.type)) && istSkalar(wert) && !(typeof wert === 'string' && wert.includes('\n'))) {
    return ersetze(t, alt[0], alt[1], ohneSchlussumbruch(alsText(neu)))
  }
  if (isMap(fund.eltern)) {
    if (fund.paar) {
      const von = bereich(fund.paar.key)![0]
      const bis = zeilenEndeNach(t, paarEnde(fund.paar))
      fund.paar.value = neu
      const m = new YAMLMap()
      m.items.push(fund.paar)
      return ersetze(t, von, bis, einruecken(alsText(m), spalte(t, von), false))
    }
    const m = new YAMLMap()
    m.items.push(new Pair(doc.createNode(String(letzt)), neu))
    // nur bei leerem Kopf
    if (fund.eltern.items.length === 0) return (t && !t.endsWith('\n') ? t + '\n' : t) + alsText(m)
    const erstes = fund.eltern.items[0]
    const bei = zeilenEndeNach(t, paarEnde(fund.eltern.items[fund.eltern.items.length - 1]))
    return ersetze(t, bei, bei, einruecken(alsText(m), spalte(t, bereich(erstes.key)![0]), true))
  }
  if (isSeq(fund.eltern)) {
    if (fund.index < 0) {
      if (letzt === fund.eltern.items.length) return haengeAn(t, doc, pfad.slice(0, -1), wert)
      throw new KopfFehler(sprache.t('Zeile {zeile} gibt es in {liste} nicht.', { zeile: letzt, liste: pfad.slice(0, -1).join('.') }))
    }
    const r = bereich(fund.knoten)!
    const s = new YAMLSeq()
    s.items.push(neu)
    // "- " bleibt stehen, ersetzt wird ab dem Inhalt; Folgezeilen sind relativ zum Strich eingerückt
    const text = alsText(s).replace(/^- /, '')
    return ersetze(t, r[0], zeilenEndeNach(t, r[1]), einruecken(text, spalte(t, strichVor(t, r[0])), false))
  }
  throw new KopfFehler(sprache.t('{pfad} lässt sich nicht setzen.', { pfad: pfad.join('.') }))
}

function entferne(t: string, doc: Document, pfad: Pfad): string {
  const fund = finde(doc, pfad)
  if (!fund || fund.index < 0) return t
  const inline = aeussereInline(fund.kette)
  if (inline) {
    doc.deleteIn(pfad)
    return inlineNeu(t, inline)
  }
  if (isMap(fund.eltern) && fund.paar) {
    // letztes Feld einer Zuordnung (z. B. der letzte Haken der Peptid-Checkliste): sie bleibt als {} stehen, sonst wäre
    // sie ein leeres Feld (null) und die Prüfung unten verwürfe die Änderung (Rückmeldung vom 11.11.2026: ein Haken
    // ließ sich nicht wieder entfernen)
    if (fund.eltern.items.length === 1 && pfad.length > 1 && nurEinrueckung(t, bereich(fund.paar.key)![0])) return setze(t, doc, pfad.slice(0, -1), {})
    const von = bereich(fund.paar.key)![0]
    const bis = zeilenEndeNach(t, paarEnde(fund.paar))
    if (nurEinrueckung(t, von)) return ersetze(t, zeilenAnfang(t, von), bis, '')
    // erstes Feld eines Listeneintrags ("- id: A"): der Strich bleibt, das nächste Feld rückt nach
    const naechstes = fund.eltern.items[fund.index + 1]
    if (naechstes) return ersetze(t, von, bereich(naechstes.key)![0], '')
    return ersetze(t, von, bis, '{}\n')
  }
  if (isSeq(fund.eltern)) {
    // letzte Zeile: die Liste bleibt als [] stehen, statt zu einem leeren Feld zu werden
    if (fund.eltern.items.length === 1) return setze(t, doc, pfad.slice(0, -1), [])
    const r = bereich(fund.knoten)!
    return ersetze(t, zeilenAnfang(t, strichVor(t, r[0])), zeilenEndeNach(t, r[1]), '')
  }
  throw new KopfFehler(sprache.t('{pfad} lässt sich nicht entfernen.', { pfad: pfad.join('.') }))
}

function haengeAn(t: string, doc: Document, pfad: Pfad, wert: unknown): string {
  const fund = finde(doc, pfad)
  const liste = fund?.knoten
  if (!fund || liste === undefined || liste === null || (isScalar(liste) && liste.value === null)) return setze(t, doc, pfad, [wert])
  if (!isSeq(liste)) throw new KopfFehler(sprache.t('{pfad} ist keine Liste.', { pfad: pfad.join('.') }))
  const neu = neuerKnoten(doc, wert, stilFeld(pfad))
  const inline = aeussereInline([...fund.kette, liste])
  if (inline) {
    // leere [] mit einer Zeile aus Feldern wird zur Liste untereinander
    if (inline === liste && liste.items.length === 0 && !istSkalar(wert)) return setze(t, doc, pfad, [wert])
    liste.items.push(neu)
    return inlineNeu(t, inline)
  }
  const r = bereich(liste.items[liste.items.length - 1])!
  const s = new YAMLSeq()
  s.items.push(neu)
  const bei = zeilenEndeNach(t, r[1])
  return ersetze(t, bei, bei, einruecken(alsText(s), spalte(t, strichVor(t, r[0])), true))
}

/* ---------- Öffentlich ---------- */

// nrAendern: nur beim Umbenennen eines Eintrags (umbenennen.ts), sonst bleibt die Nummer gesperrt
export function aendereKopf(kopf: string, aenderungen: Aenderung[], nrAendern = false): string {
  let t = kopf
  for (const a of aenderungen) {
    if ((a.pfad[0] === 'nr' && !nrAendern) || a.pfad[0] === 'format') throw new KopfFehler(sprache.t('Das Feld {feld} wird hier nicht geändert.', { feld: a.pfad[0] }))
    const doc = leseKopf(t)
    if (a.art === 'setze') t = setze(t, doc, a.pfad, a.wert)
    else if (a.art === 'entferne') t = entferne(t, doc, a.pfad)
    else t = haengeAn(t, doc, a.pfad, a.wert)
  }
  if (!isDeepStrictEqual(kopfWerte(t), wendeAufWerteAn(kopfWerte(kopf), aenderungen))) {
    throw new KopfFehler(sprache.t('Die Änderung ergab nicht die erwarteten Werte. Es wurde nichts geschrieben.'))
  }
  return t
}

// Ganzer neuer Kopf, z. B. für einen neuen Eintrag, in derselben Schreibweise wie bei Änderungen
export function kopfAusWerten(werte: Record<string, unknown>): string {
  const d = new Document()
  d.contents = neuerKnoten(d, werte, '')
  return d.toString({ lineWidth: 0, minContentWidth: 0 })
}
