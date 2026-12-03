// Werkzeuge für Claude (über den MCP-Server der App). Schreibregel 5 im Datenformat, Stand 25.10.2026: Claude
// schreibt nur hierüber, und zwar direkt (der Nutzer entscheidet im Gespräch mit Claude, nicht mit Knöpfen in der App), und
// kann alles bearbeiten, was der Nutzer in der App bearbeiten kann (Wunsch: auch die Zahl der Produkte).
// Was Claude einträgt, ist markiert: Zeilen mit von: claude, einzelne Werte mit herkunft: { feld: claude },
// Kopffelder mit herkunft oben im Kopf, Verknüpfungen mit verknuepft: claude. Die App zeigt dafür ein kleines
// Symbol; ändert der Nutzer einen solchen Wert von Hand, fällt die Markierung weg.
import { geaenderteTeile, teileVon, type Teile } from './eintragTeile.ts'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import type { Aenderung, Eintrag } from '../shared/typen'
import { holeWert } from '../shared/aenderungen.ts'
import { pruefeEintrag, istFormat2, istPlatzhalter } from '../shared/pruefeEintrag.ts'
import { leseZahl, rechneAnsatz, stufenMitText, stufenName, stufenText, stufeVon, trageEin } from '../shared/stoechiometrie.ts'
import { karteText, KARTEN_ARTEN, pruefeKarte } from '../shared/karten.ts'
import { beschreibungAus } from '../shared/beschreibung.ts'
import { bildZuAnsatz } from '../shared/ansatzInhalt.ts'
import { freierAnsatzBuchstabe, idsFuerZweitenAnsatz, istLeererAnsatz, kopiereAnsatz, naechsteProduktId, produktIdAendern, uebernommenerAnsatz } from '../shared/kopie.ts'
import { gleicherPfad, normPfad } from '../shared/rohdaten.ts'
import { anzeigeTitel, baueLiteratur, gleicheQuelle, type LiteraturZeile } from '../shared/literatur.ts'
import { ADDITIVE, AKTIVATOREN, BASEN, HARZE, LOESUNGSMITTEL, STANDARD, bekannterBaustein, einheiten, leseSequenz, mitNeuerSequenz } from '../shared/peptid.ts'
import { fuerPerson } from '../shared/person.ts'
import { fuerLaborbuch, ladeLcmsVerzoegerung, ladeListe, ladeProjekteRoh, personAus } from './laborbuch.ts'
import { innerhalb, lcmsRohdatei, nmrRohpaket, rohdatenOrte, sucheRohdaten } from './rohdaten.ts'
import { aktuelleZuordnung, ladeKataster, sucheImBestand } from './kataster.ts'
import { brauchtUmwandlung, nachMzml } from './msconvert.ts'
import { ausgabeOrdner, bildAus, ionen, nmrAnalyse, rufeAuswertung } from './auswertung.ts'
import { loesungsmittelText } from '../shared/nmr/analyse.ts'
import { beendeWarten, trageWartenEin, wartenFuer, wartenText } from './warten.ts'
import { aendereImGedaechtnis, konfliktkopieErledigt, leseNotiz, sucheGedaechtnis, trageInsGedaechtnis, trefferText } from './gedaechtnis.ts'
import type { Schreibzugriff } from './schreibzugriff.ts'
import type { Werkzeug, WerkzeugAntwort } from './mcp.ts'
import { chemdrawAlsSvg } from './chemdraw.ts'
import { mwText, zeichneSchema, zeilenAus, type SchemaStoff } from './schemaZeichnen.ts'
import { inchiSchluessel } from './strukturIndex.ts'
import { geltungVon } from '../shared/geltung.ts'
import { bereinigt, PLATTEN } from '../shared/bausteine.ts'
import { MIT_ZEITZONE } from '../shared/stoppuhr.ts'
import { appWissen } from './appWissen.ts'
import { vorbilderSuchen } from './vorbilder.ts'
import { notizbuchWerkzeuge } from './notizbuchWerkzeuge.ts'

const ROLLEN = ['edukt', 'reagenz', 'katalysator', 'base', 'additiv', 'loesungsmittel']
const MENGEN = ['menge_mg', 'menge_g', 'volumen_uL', 'volumen_mL', 'stoffmenge_umol', 'stoffmenge_mmol', 'stoffmenge_mol']
const ZAHLEN_STOFF = ['mw', 'dichte', 'gehalt_prozent', 'konz_M', 'aequiv', ...MENGEN]
const TEXT_STOFF = ['name', 'rolle', 'cas', 'smiles', 'quelle', 'variante']
const ZAHLEN_PRODUKT = ['mw', 'ausbeute_mg', 'ausbeute_g', 'ausbeute_prozent', 'tfa']
const TEXT_PRODUKT = ['name', 'smiles', 'reinheit', 'hinweis', 'variante']

// Steht derselbe Stoff schon im Ansatz? (Rückmeldung vom 27.11.2026: Claude trug Edukte und Produkte ein, die schon
// dastanden.) Gleich heißt: gleiche Variante, bei Stoffen auch gleiche Stufe, und gleicher Name (ohne Groß- und
// Kleinschreibung und Leerzeichen) oder gleiches SMILES; bei Produkten auch gleiche Molmasse (±0,05), denn aus einem
// Schema kommen Produkte mit der Summenformel als Namen. Die leere Zeile eines neuen Eintrags zählt nicht.
function schonDa(zeilen: Roh[], neu: Roh, produkt: boolean): { index: number; grund: string } | null {
  const nameVon = (z: Roh) => text(z.name).toLowerCase().replace(/\s+/g, '')
  const masse = (z: Roh) => leseZahl(z.mw)
  const variante = (z: Roh) => text(z.variante).trim().toUpperCase()
  for (const [i, z] of zeilen.entries()) {
    if (istPlatzhalter(z) || (produkt && Object.keys(z).every((k) => k === 'id'))) continue
    if (variante(z) !== variante(neu) || (!produkt && stufeVon(z) !== stufeVon(neu))) continue
    if (nameVon(neu) && nameVon(z) === nameVon(neu)) return { index: i, grund: 'gleicher Name' }
    if (text(neu.smiles) && text(z.smiles) === text(neu.smiles)) return { index: i, grund: 'gleiche Struktur' }
    const m1 = masse(z)
    const m2 = masse(neu)
    if (produkt && m1 !== null && m2 !== null && Math.abs(m1 - m2) <= 0.05) return { index: i, grund: `gleiche Molmasse ${text(z.mw)}` }
  }
  return null
}
const TROTZDEM = {
  type: 'boolean',
  description: 'nur wenn derselbe Stoff wirklich ein zweites Mal hinein soll (z. B. nachgelegt); sonst lehnt das Werkzeug eine Zeile ab, die schon dasteht, und nennt sie'
}
const schonDaText = (was: string, ansatz: string, nr: number, zeile: Roh, grund: string) =>
  `${was} steht schon in Ansatz ${ansatz}, Zeile ${nr}: ${text(zeile.name) || text(zeile.id)} (${grund}). Nicht noch einmal eintragen; fehlt dort ein Wert, mit wert_setzen ergänzen. Soll derselbe Stoff wirklich ein zweites Mal hinein (z. B. nachgelegt), mit trotzdem: true.`
const KOPF = ['titel', 'datum', 'projekt', 'bedingungen']
const ANSATZ_FELDER = ['name', 'titel'] // Name des Reiters, Kurztext, was diesen Ansatz unterscheidet
const DATENARTEN = ['NMR', 'LCMS', 'HRMS', 'IR', 'DC', 'Rechnung', 'sonstiges']
// Peptid-Ansatz: Felder im Feld peptid, die Claude mit peptid_aendern setzt; Auswahllisten wie in der App
const PEPTID_ZAHLEN = ['massstab_umol', 'beladung_mmol_g', 'aequiv_as', 'aequiv_aktivator', 'aequiv_additiv', 'aequiv_base', 'konz_M', 'feststoff_dichte', 'stamm_ueberschuss']
const PEPTID_LISTEN: Record<string, string[]> = {
  harz: HARZE.map((h) => h.name),
  aktivator: AKTIVATOREN.map((x) => x.name),
  additiv: ADDITIVE.map((x) => x.name),
  base: BASEN.map((x) => x.name),
  loesungsmittel: LOESUNGSMITTEL,
  n_terminus: ['frei', 'Ac'],
  c_terminus: ['amid', 'saeure', 'hydrazid'],
  vorlage: ['einzeln', 'stamm'],
  stellen: ['0', '1', '2']
}
const PEPTID_STAMM = ['stamm_as_M', 'stamm_aktivator_M', 'stamm_additiv_M', 'stamm_base_M']
const PEPTID_FELDER = ['sequenz', 'feststoffvolumen', ...PEPTID_ZAHLEN, ...Object.keys(PEPTID_LISTEN), ...PEPTID_STAMM]
const POSITION_ZAHLEN = ['aequiv_as', 'konz_M', 'aequiv_aktivator', 'aequiv_additiv', 'aequiv_base']
const POSITION_LISTEN = ['aktivator', 'additiv', 'base', 'loesungsmittel']

type Roh = Record<string, unknown>

function heute(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : ''
}

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

const ORDNER = { type: 'string', description: 'Ordner des Eintrags, z. B. ST201' }
const ANSATZ = { type: 'string', description: 'Buchstabe des Ansatzes, Standard A' }
const ZEILE = { type: 'string', description: 'Nummer der Zeile ab 1 oder ihr Name' }
const STOFF_SMILES = {
  type: 'object',
  properties: { smiles: { type: 'string', description: 'SMILES, aromatisch oder mit Doppelbindungen' }, beschriftung: { type: 'string', description: 'Text unter der Struktur (optional)' } },
  required: ['smiles']
}

// Werkzeuge mit dem Namen der Person aus der Einrichtung statt des Platzhalters [Name] (Beschreibungen und Antworten) und dem Ort ihres
// Laborbuchs (Beschreibungen)
// Wer eine entfernte Zeile eingetragen hatte, für die Antwort: Claude, die Übernahme eines Schemas (herkunft ketcher,
// ohne von), ein leerer Platzhalter oder [Name] (bis 0.98 hieß alles ohne von: claude „von [Name] eingetragen“, auch
// Zeilen aus der Schema-Übernahme; Auswertung der Chats vom 19.11.2026)
function herkunftText(z: Roh): string {
  if (z.von === 'claude') return ''
  if (Object.keys(z).every((k) => k === 'id' || k === 'rolle' || k === 'bezug')) return ' (leerer Platzhalter)'
  const h = z.herkunft && typeof z.herkunft === 'object' ? (z.herkunft as Roh) : {}
  if (h.mw === 'ketcher' && !String(z.name ?? '').trim().match(/[a-zäöü]{3,}/i)) return ' (aus der Übernahme eines Schemas, nicht von [Name])'
  return ' (von [Name] eingetragen)'
}

export function laborbuchWerkzeuge(vault: string, s: Schreibzugriff, geaendert: (ordner: string) => void): Werkzeug[] {
  const person = personAus(vault)
  // Stand jedes Eintrags nach Claudes letztem Werkzeugaufruf dazu (Auswertung der Chats vom 19.11.2026, Fund A 1): ändert [Name] inzwischen etwas,
  // nennt der nächste Aufruf die geänderten Teile, damit Claude nicht mit dem alten Stand weiterarbeitet
  const gelesen = new Map<string, Teile>()
  const standVon = async (ordner: string): Promise<Teile | null> => {
    try {
      const e = await s.lade(ordner)
      return e ? teileVon(e.felder, e.text) : null
    } catch {
      return null
    }
  }
  // auch in den Beschreibungen der Parameter (alle Texte im Schema; die Namen der Parameter bleiben)
  const mitPerson = (v: unknown): unknown =>
    typeof v === 'string' ? fuerPerson(v, person) : Array.isArray(v) ? v.map(mitPerson) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mitPerson(x)])) : v
  return werkzeugListe(vault, s, geaendert).map((w) => ({
    ...w,
    beschreibung: fuerLaborbuch(w.beschreibung, vault, person),
    schema: mitPerson(w.schema) as typeof w.schema,
    // in Antworten nur der Name: der Ort würde sonst auch im Text gelesener Notizen ersetzt
    ausfuehren: async (args) => {
      let a: Awaited<ReturnType<typeof w.ausfuehren>>
      const ordner = typeof args.ordner === 'string' && args.ordner ? args.ordner : null
      let vorab = ''
      if (ordner && w.name !== 'eintrag_lesen' && gelesen.has(ordner)) {
        const jetzt = await standVon(ordner)
        const anders = jetzt ? geaenderteTeile(gelesen.get(ordner)!, jetzt) : []
        if (anders.length) vorab = `Hinweis: Seit deinem letzten Zugriff hat sich ${ordner} geändert (vermutlich durch [Name]): ${anders.join('; ')}. Lies diese Teile neu (eintrag_lesen), bevor du dich darauf beziehst.\n`
      }
      try {
        a = await w.ausfuehren(args)
      } catch (x) {
        // auch in Fehlermeldungen der Name statt „[Name]“ (bis 0.98 stand der Platzhalter wörtlich da)
        if (x instanceof Error) x.message = fuerPerson(x.message, person)
        throw x
      }
      if (ordner) {
        const nachher = await standVon(ordner)
        if (nachher) gelesen.set(ordner, nachher)
      }
      return typeof a === 'string' ? fuerPerson(vorab + a, person) : { ...a, text: fuerPerson(vorab + a.text, person) }
    }
  }))
}

// Text einer Antwort (für Tests und Stellen, die nur den Text brauchen)
export const antwortText = (a: WerkzeugAntwort): string => (typeof a === 'string' ? a : a.text)

// Aufgaben, die je Schlüssel (z. B. Eintrag) nacheinander laufen müssen
const reihen = new Map<string, Promise<unknown>>()
function nacheinander<T>(schluessel: string, f: () => Promise<T>): Promise<T> {
  const jetzt = (reihen.get(schluessel) ?? Promise.resolve()).catch(() => undefined).then(f)
  reihen.set(schluessel, jetzt)
  void jetzt.then(
    () => reihen.get(schluessel) === jetzt && reihen.delete(schluessel),
    () => reihen.get(schluessel) === jetzt && reihen.delete(schluessel)
  )
  return jetzt
}

function werkzeugListe(vault: string, s: Schreibzugriff, geaendert: (ordner: string) => void): Werkzeug[] {
  const lade = async (ordner: unknown): Promise<Eintrag> => {
    const e = await s.lade(ordner)
    if (!e) throw new Error(`Den Eintrag ${String(ordner)} gibt es nicht.`)
    return e
  }
  const ladeFormat2 = async (ordner: unknown, was: string): Promise<Eintrag> => {
    const e = await lade(ordner)
    if (!istFormat2(e.felder)) throw new Error(`Der Eintrag ist im alten Format. ${was} geht erst nach der Umstellung auf Format 2 (in der App); bis dahin eine Karte schreiben.`)
    return e
  }
  const speichere = async (e: Eintrag, aenderungen: Aenderung[]) => {
    const r = await s.speichere(e.ordner, e.stempel, aenderungen)
    if (!r.ok) throw new Error('fehler' in r ? r.fehler : 'Nicht gespeichert: Der Eintrag wurde gleichzeitig an derselben Stelle geändert. Bitte noch einmal.')
    geaendert(e.ordner)
  }
  const ansatzIndex = (e: Eintrag, id: unknown): number => {
    const ansaetze = liste(e.felder.ansaetze)
    const gesucht = text(id) || 'A'
    const i = ansaetze.findIndex((x) => x.id === gesucht)
    if (i < 0) throw new Error(`Ansatz ${gesucht} gibt es nicht (vorhanden: ${ansaetze.map((x) => String(x.id)).join(', ')}).`)
    return i
  }
  // Zeile über Nummer, Name oder ID. Seit 07.11.2026 dürfen mehrere Produkte dieselbe ID haben (Wunsch); eine
  // ID, die mehrere Zeilen haben, ist dann mehrdeutig: lieber nachfragen als die falsche Zeile ändern
  const zeilenIndex = (zeilen: Roh[], z: unknown): number => {
    const t = text(z)
    const n = Number(t)
    const klein = t.toLowerCase()
    const perName = zeilen.findIndex((x) => text(x.name).toLowerCase() === klein)
    const perId = zeilen.flatMap((x, j) => (text(x.id).toLowerCase() === klein ? [j] : []))
    if (!(Number.isInteger(n) && n >= 1) && perName < 0 && perId.length > 1)
      throw new Error(`Die ID ${t} haben mehrere Zeilen (${perId.map((j) => `${j + 1} ${text(zeilen[j].name) || 'ohne Namen'}`).join(', ')}). Bitte die Nummer der Zeile oder den Namen angeben.`)
    const i = Number.isInteger(n) && n >= 1 ? n - 1 : perName >= 0 ? perName : (perId[0] ?? -1)
    if (i < 0 || i >= zeilen.length) throw new Error(`Zeile ${t} gibt es nicht (vorhanden: ${zeilen.map((x, j) => `${j + 1} ${text(x.name) || text(x.id)}`).join(', ')}).`)
    return i
  }
  // Bild einer abgelegten ChemDraw-Datei (pfad: Laborbuch/<ordner>/Dateien/…), gezeichnet von ChemDraw, daneben als
  // .svg; null, wenn ChemDraw fehlt oder kein Bild liefert (dann zeigt die App die Datei erst nach einmal Öffnen)
  const schemaBild = async (ordner: string, pfad: string): Promise<string | null> => {
    const tmp = await mkdtemp(join(tmpdir(), 'laborbuch-bild-'))
    try {
      const svg = await chemdrawAlsSvg(join(vault, ...pfad.split('/')))
      const stamm = pfad.split('/').pop()!.replace(/\.[^.]+$/, '')
      await writeFile(join(tmp, `${stamm}.svg`), svg)
      const r = await s.legeDateiAusPfadAb(ordner, join(tmp, `${stamm}.svg`), stamm)
      return 'fehler' in r ? null : r.pfad.replace(/^Laborbuch\/[^/]+\//, '')
    } catch {
      return null
    } finally {
      await rm(tmp, { recursive: true, force: true })
    }
  }
  const zahl = (feld: string, w: string) => {
    if (leseZahl(w) === null) throw new Error(`${feld}: "${w}" ist keine Zahl. Zahlen so, wie sie dastehen, z. B. "1.2" oder "2,4".`)
  }

  return [
    {
      name: 'eintraege_liste',
      beschreibung: 'Alle Einträge des Laborbuchs: Ordner, Nummer, Datum, Projekt, Titel, in der Reihenfolge der Liste in der App; am Ende die Projekte des Laborbuchs.',
      schema: { type: 'object', properties: {} },
      ausfuehren: async () => {
        const zeilen = ladeListe(vault).map((e) => `${e.ordner}\t${e.datum}\t${e.projekt}\t${e.titel}`)
        const projekte = ladeProjekteRoh(vault).map((p) => p.name)
        return `${zeilen.join('\n') || 'Keine Einträge.'}\n\nProjekte: ${projekte.join(', ') || 'keine'}`
      }
    },
    {
      // Zweite Nutzerin, 03.11.2026: ihr Laborbuch war leer, Claude sollte alte Einträge aus einem PDF übertragen und konnte
      // keinen anlegen. Gleiche Prüfung wie „Neuer Eintrag“ in der App; Kopf markiert als von Claude
      name: 'eintrag_anlegen',
      beschreibung:
        'Legt einen neuen, leeren Eintrag an (Datenformat 2), wenn [Name] das im Gespräch will, z. B. um Einträge aus alten Unterlagen zu übertragen. nr: die Nummer aus den Unterlagen (z. B. ST281); ohne nr nimmt die App die nächste freie. projekt: ein vorhandenes Projekt (eintraege_liste nennt sie; neue Projekte legt [Name] in der App an). datum: JJJJ-MM-TT, wie es in den Unterlagen steht; steht dort keins, frag nach, statt eins einzusetzen. titel: Kurzbezeichnung. synthese "peptid" für eine Peptidsynthese. Danach mit zeile_hinzufuegen, wert_setzen, beschreibung_ergaenzen usw. füllen.',
      schema: {
        type: 'object',
        properties: {
          nr: { type: 'string', description: 'Nummer des Eintrags, z. B. ST281; leer = nächste freie' },
          projekt: { type: 'string' },
          datum: { type: 'string', description: 'JJJJ-MM-TT' },
          titel: { type: 'string' },
          synthese: { type: 'string', enum: ['organisch', 'peptid'] }
        },
        required: ['projekt', 'datum']
      },
      ausfuehren: async (a) => {
        const projekt = text(a.projekt)
        const projekte = ladeProjekteRoh(vault).map((p) => p.name)
        if (!projekte.includes(projekt)) throw new Error(`Das Projekt "${projekt}" gibt es nicht (vorhanden: ${projekte.join(', ') || 'keine'}). Neue Projekte legt [Name] in der App an.`)
        const nr = text(a.nr) || s.naechsteNummer(projekt)
        if (!nr) throw new Error('Das Laborbuch hat noch kein Kürzel für die Nummern. Frag [Name], welches Kürzel (1 bis 4 Buchstaben, oft die Initialen) die Einträge bekommen sollen, und gib die erste Nummer mit nr an, z. B. AB001.')
        const r = await s.neu({ nr, datum: text(a.datum), projekt, titel: text(a.titel), synthese: a.synthese === 'peptid' ? 'peptid' : undefined })
        if ('fehler' in r) throw new Error(r.fehler)
        const e = await lade(r.ordner)
        await speichere(e, [
          { art: 'setze', pfad: ['herkunft', 'datum'], wert: 'claude' },
          ...(text(a.titel) ? [{ art: 'setze' as const, pfad: ['herkunft', 'titel'], wert: 'claude' }] : [])
        ])
        return `Eintrag ${r.ordner} angelegt (${projekt}, ${text(a.datum)}${text(a.titel) ? `, „${text(a.titel)}“` : ''}).`
      }
    },
    {
      name: 'eintrag_lesen',
      beschreibung:
        'Liest einen Eintrag. teil wählt einen Ausschnitt (tabelle, beschreibung, karten, dateien), ohne teil kommt alles. gerechnet: je Ansatz die Zeilen mit Stoffmenge, Masse, Volumen und die Produkte mit Ausbeute so, wie die App sie zeigt (berechnet; in felder stehen nur die eingetragenen Werte, ein Lösungsmittel z. B. nur als konz_M, das ist kein Fehler). dateien: was unter Dateien liegt (Bilder mit Unterschrift, Schemata, andere), dafür nicht mit der Shell nachsehen. Ein Eintrag mit allen Feldern (Datenformat 2: ansaetze mit stoffe und produkte, daten; seit 10.11.2026 hat jeder weitere Ansatz (zweiter, dritter …) seine eigene beschreibung und gegebenenfalls eine eigene nummer, z. B. ST201_1, und jedes Bild unter bilder[] kann mit ansatz zu einem Ansatz gehören; der Text unten ist die Beschreibung des ersten Ansatzes), der Formatprüfung, dem Text und den Rohdaten, die zur Nummer in NMR und MS Data liegen (rohdaten_gefunden; die App zeigt sie alle unter Daten, auch ohne Zeile in daten). Werte stehen so, wie sie eingetragen sind; Berechnetes steht nicht in der Datei.',
      schema: {
        type: 'object',
        properties: { ordner: ORDNER, teil: { type: 'string', enum: ['alles', 'tabelle', 'beschreibung', 'karten', 'dateien'], description: 'Standard alles; bei langen Einträgen nur den Ausschnitt holen, den die Frage braucht' } },
        required: ['ordner']
      },
      ausfuehren: async (a) => {
        const e = await lade(a.ordner)
        const teil = text(a.teil) || 'alles'
        if (!['alles', 'tabelle', 'beschreibung', 'karten', 'dateien'].includes(teil)) throw new Error('teil ist alles, tabelle, beschreibung, karten oder dateien.')
        // gerechnete Mengen wie in der App (seit 11.11.2026; vorher las Claude die Notiz als Datei und hielt ein
        // Lösungsmittel mit konz_M für einen Fehler)
        const zahl = (g: { zahl: number } | null | undefined) => (g ? Number(g.zahl.toPrecision(5)) : null)
        const gerechnet = istFormat2(e.felder)
          ? liste(e.felder.ansaetze).map((an) => {
              const r = rechneAnsatz(an)
              return {
                ansatz: text(an.id) || 'A',
                zeilen: r.zeilen.map((z, i) => ({ zeile: i + 1, name: z.name, aequiv: zahl(z.aequiv), n_mmol: zahl(z.mmol), m_mg: zahl(z.mg), V_uL: zahl(z.uL), ...(z.konz_M ? { konz_M: zahl(z.konz_M) } : {}) })),
                produkte: r.produkte.map((p) => ({ id: p.id, theoretisch_mg: zahl(p.theoretisch_mg), ausbeute_mg: zahl(p.ausbeute_mg), ausbeute_mmol: zahl(p.ausbeute_mmol), ausbeute_prozent: zahl(p.ausbeute_prozent) })),
                ...(r.hinweise.length ? { hinweise: r.hinweise } : {})
              }
            })
          : []
        // was unter Dateien liegt (seit 11.11.2026; vorher sah Claude mit ls nach)
        const dateien: { name: string; art: string; unterschrift?: string }[] = []
        if (teil === 'alles' || teil === 'dateien') {
          const unterschriften = new Map(liste(e.felder.bilder).map((b) => [text(b.datei), text(b.unterschrift)]))
          let namen: string[] = []
          try {
            namen = await readdir(join(vault, 'Laborbuch', e.ordner, 'Dateien'))
          } catch {
            /* noch kein Ordner Dateien */
          }
          for (const n of namen.sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))) {
            if (n.startsWith('.')) continue
            const art = /_Schema(_\d+)?\.[a-z]+$/i.test(n) ? 'Schema' : /\.(png|jpe?g|gif|webp|svg)$/i.test(n) ? 'Bild' : /\.(cdx|cdxml|ket|mol|rxn|sdf)$/i.test(n) ? 'Struktur' : 'andere'
            const u = unterschriften.get(`Dateien/${n}`)
            dateien.push({ name: n, art, ...(u ? { unterschrift: u } : {}) })
          }
        }
        if (teil === 'tabelle') return JSON.stringify({ ordner: e.ordner, ansaetze: e.felder.ansaetze, gerechnet, pruefung: pruefeEintrag(e.felder) }, null, 1)
        if (teil === 'beschreibung') {
          // gilt die Beschreibung für alle Ansätze (geltung im Kopf), zählt nur der Text der Notiz
          const je = geltungVon(e.felder, 'beschreibung') === 'je'
          const weitere = je ? liste(e.felder.ansaetze).flatMap((an, i) => (i > 0 && text(an.beschreibung) ? [{ ansatz: text(an.id), beschreibung: text(an.beschreibung) }] : [])) : []
          return JSON.stringify({ ordner: e.ordner, beschreibung: beschreibungAus(e.text), ...(je ? {} : { gilt_fuer: 'alle Ansätze' }), ...(weitere.length ? { weitere_ansaetze: weitere } : {}) }, null, 1)
        }
        if (teil === 'karten') {
          const m = /^##[ \t]+Claude[ \t]*\r?\n([\s\S]*?)(?=^##[ \t]|(?![\s\S]))/im.exec(e.text)
          return JSON.stringify({ ordner: e.ordner, karten: m ? m[1].trim() : '' }, null, 1)
        }
        let rohdaten: string[] = []
        try {
          const frueher = Array.isArray(e.felder.nr_frueher) ? e.felder.nr_frueher.map(text) : []
          rohdaten = sucheRohdaten(rohdatenOrte(vault), [text(e.felder.nr), ...frueher]).funde.map((f) => f.pfad)
        } catch {
          /* ohne Rohdatenordner */
        }
        if (teil === 'dateien') return JSON.stringify({ ordner: e.ordner, dateien, bilder: e.felder.bilder ?? [], daten: e.felder.daten ?? [], rohdaten_gefunden: rohdaten }, null, 1)
        return JSON.stringify({ ordner: e.ordner, format2: istFormat2(e.felder), felder: e.felder, gerechnet, pruefung: pruefeEintrag(e.felder), text: e.text, dateien, rohdaten_gefunden: rohdaten }, null, 1)
      }
    },
    {
      name: 'zeile_hinzufuegen',
      beschreibung:
        'Trägt eine Zeile in die Stöchiometrie ein (gilt sofort, markiert als von Claude). Zahlen als Text, so wie sie dastehen ("1.2", "2,4"). Bei Stoffen außer der Bezugssubstanz sind die Äquivalente die Referenz: gibst du sie an, speichert die App keine Menge daneben, sie rechnet sie aus der Bezugsmenge. Eine Menge ohne Äquivalente wird gespeichert und in Äquivalente umgerechnet, sobald die Bezugssubstanz eine Menge hat. Einheiten frei wählbar (menge_mg oder menge_g, volumen_uL oder volumen_mL, stoffmenge_umol, stoffmenge_mmol oder stoffmenge_mol). stufe: 2, 3 … für spätere Stufen im selben Ansatz (z. B. Entschützen, dann Acetylieren); Äquivalente gelten zur Bezugssubstanz der Stufe, hat sie keine eigene, zu der des Ansatzes. Die erste Zeile einer neuen Stufe ist meist ihr Edukt (das Produkt der Stufe davor, mit quelle) und mit bezug: true ihre Bezugssubstanz; dann rechnen auch die Ausbeuten der Produkte dieser Stufe dazu. gehalt_prozent bei Ware mit Gehalt (z. B. "60" für NaH 60 % in Mineralöl, "37" für konz. HCl): Masse und Volumen gelten dann für die Ware, Stoffmenge und Äquivalente für den reinen Stoff, die Dichte ist die der Ware. bezug: true nur, wenn die Stufe der Zeile noch keine Bezugssubstanz hat. variante: Buchstabe bei einem Screening (Grundmischung ohne variante, je Variante eine Zeile mit ihrem Buchstaben, Äquivalente zur Bezugssubstanz der Grundmischung). Vorher im Eintrag nachsehen, ob der Stoff schon dasteht (auch mit der Summenformel als Name, etwa aus dem Schema): dann nur fehlende Werte mit wert_setzen ergänzen. Eine Zeile mit demselben Namen oder SMILES in derselben Stufe und Variante lehnt das Werkzeug ab; trotzdem: true nur, wenn derselbe Stoff wirklich ein zweites Mal hinein soll (z. B. nachgelegt).',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          ansatz: ANSATZ,
          name: { type: 'string' },
          rolle: { type: 'string', enum: ROLLEN },
          bezug: { type: 'boolean' },
          stufe: { type: 'integer', minimum: 1 },
          cas: { type: 'string' },
          smiles: { type: 'string' },
          quelle: { type: 'string', description: 'Produkt-ID eines früheren Ansatzes, aus dem der Stoff stammt, z. B. ST289-A' },
          variante: { type: 'string', description: 'Buchstabe der Variante bei einem Screening (gleiche Grundmischung, je Variante ein anderer Stoff), z. B. B' },
          trotzdem: TROTZDEM,
          ...Object.fromEntries(ZAHLEN_STOFF.map((f) => [f, { type: 'string' }]))
        },
        required: ['ordner', 'name', 'rolle']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Eintragen')
        const ai = ansatzIndex(e, a.ansatz)
        const stoffe = liste((liste(e.felder.ansaetze)[ai] ?? {}).stoffe)
        const name = text(a.name)
        if (!name) throw new Error('Der Name fehlt.')
        if (!ROLLEN.includes(text(a.rolle))) throw new Error(`Rolle muss eine von ${ROLLEN.join(', ')} sein.`)
        const zeile: Roh = { name, rolle: text(a.rolle) }
        // die leere erste Zeile eines neuen Eintrags (Platzhalter) füllt die erste Zeile der ersten Stufe, statt dahinter
        // zu stehen; ein Edukt übernimmt dabei ihren Bezug, wenn sonst keine Zeile der Stufe Bezugssubstanz ist
        const ersteStufe = !(Number.isInteger(a.stufe) && (a.stufe as number) > 1)
        const platz = ersteStufe ? stoffe.findIndex((x) => istPlatzhalter(x) && stufeVon(x) === 1) : -1
        if (a.bezug === true) {
          // eine Bezugssubstanz je Stufe und je Variante (eine Variante darf eine eigene haben, Datenformat seit 0.71.0)
          const stufe = Number.isInteger(a.stufe) && (a.stufe as number) > 1 ? (a.stufe as number) : 1
          const variante = text(a.variante).trim()
          if (stoffe.some((x, i) => i !== platz && x.bezug === true && stufeVon(x) === stufe && String(x.variante ?? '').trim() === variante)) throw new Error(stufe > 1 ? `Stufe ${stufe} hat schon eine Bezugssubstanz. Bezug ändert [Name] in der App.` : 'Der Ansatz hat schon eine Bezugssubstanz. Bezug ändert [Name] in der App.')
          zeile.bezug = true
        } else if (platz >= 0 && a.bezug === undefined && zeile.rolle === 'edukt' && !stoffe.some((x, i) => i !== platz && x.bezug === true && stufeVon(x) === 1)) zeile.bezug = true
        for (const f of ['cas', 'smiles', 'quelle', 'variante', ...ZAHLEN_STOFF]) {
          const w = text(a[f])
          if (!w) continue
          if (ZAHLEN_STOFF.includes(f)) zahl(f, w)
          zeile[f] = w
        }
        // Äquivalente (beim Lösungsmittel die Konzentration) sind die Referenz: eine Menge daneben rechnet die App
        const referenz = zeile.rolle === 'loesungsmittel' ? 'konz_M' : 'aequiv'
        const weg = zeile.bezug === true || !zeile[referenz] ? [] : MENGEN.filter((f) => zeile[f] !== undefined)
        for (const f of weg) delete zeile[f]
        if (a.stufe !== undefined) {
          if (!Number.isInteger(a.stufe) || (a.stufe as number) < 1) throw new Error('stufe muss eine ganze Zahl ab 1 sein.')
          if ((a.stufe as number) > 1) zeile.stufe = a.stufe
        }
        const da = a.trotzdem === true ? null : schonDa(stoffe, zeile, false)
        if (da) throw new Error(schonDaText(name, text(liste(e.felder.ansaetze)[ai]?.id) || 'A', da.index + 1, stoffe[da.index], da.grund))
        Object.assign(zeile, { von: 'claude', status: 'uebernommen', datum: heute() })
        if (platz >= 0) {
          await speichere(e, [{ art: 'setze', pfad: ['ansaetze', ai, 'stoffe', platz], wert: zeile }])
          return `${name} in ${e.ordner}, Ansatz ${text(a.ansatz) || 'A'} eingetragen (Zeile ${platz + 1}, in die leere Zeile).${weg.length ? ` Die Menge (${weg.join(', ')}) rechnet die App aus ${referenz === 'aequiv' ? 'den Äquivalenten' : 'der Konzentration'}, gespeichert ist nur ${referenz}.` : ''}`
        }
        await speichere(e, [{ art: 'haengeAn', pfad: ['ansaetze', ai, 'stoffe'], wert: zeile }])
        return `${name} in ${e.ordner}, Ansatz ${text(a.ansatz) || 'A'} eingetragen (Zeile ${stoffe.length + 1}).${weg.length ? ` Die Menge (${weg.join(', ')}) rechnet die App aus ${referenz === 'aequiv' ? 'den Äquivalenten' : 'der Konzentration'}, gespeichert ist nur ${referenz}.` : ''}`
      }
    },
    {
      name: 'wert_setzen',
      beschreibung: `Setzt einen einzelnen Wert (leer = Feld entfernen) und markiert ihn als von Claude. bereich "kopf": Felder ${KOPF.join(', ')} (Datum als JJJJ-MM-TT). bereich "ansatz": Felder ${ANSATZ_FELDER.join(', ')} (name: eigener Name des Reiters, titel: Kurztext, was diesen Ansatz unterscheidet) und stufenname mit stufe (Nummer der Stufe): die Überschrift der Stufe in der Tabelle, in eintrag_lesen unter ansaetze[].stufennamen (Schlüssel ist die Nummer). [Name] benennt Stufen selbst, z. B. „Stufe 2 - Test B“; nenne Stufen in Antworten und Texten so, nicht nach der Nummer. Legst du eine neue Stufe an, gib ihr gleich einen Namen im Stil der anderen ([Name] zählt die Schritte, nicht die Versuche: drei Versuche desselben zweiten Schritts heißen alle „Stufe 2 - …“, der nächste Schritt ist „Stufe 3 - …“). Namen, die [Name] vergeben hat, änderst du nur, wenn [Name] es will. Ebenso stufentext mit stufe: der Text dieser Stufe in den Bausteinen „Tabelle mit Beschreibung“ und „Stufenkarte“ (Markdown wie die Beschreibung, in eintrag_lesen unter ansaetze[].stufentexte); ersetzt den ganzen Text der Stufe, also erst lesen und [Name]s Text behalten, ändern nur auf Wunsch. Ebenso textfeld mit stufe als Nummer des Textfelds (1, 2 …; in der App „Textfeld 1“, in eintrag_lesen unter ansaetze[].textfelder): ein freies Textfeld ohne Stufe, z. B. für die Aufarbeitung; eine neue Nummer legt ein neues Feld an, leerer Wert entfernt das Feld; ersetzt den ganzen Text, also erst lesen. bereich "stoff": Felder ${[...TEXT_STOFF, ...ZAHLEN_STOFF, 'stufe'].join(', ')}, dazu bezug mit Wert "ja" (diese Zeile wird die Bezugssubstanz ihrer Stufe, die bisherige dieser Stufe nicht mehr). bereich "produkt": Felder ${[...TEXT_PRODUKT, ...ZAHLEN_PRODUKT, 'id', 'stufe'].join(', ')} (stufe: aus welchem Schritt des Ansatzes das Produkt stammt, 2, 3 …; leer oder 1 = erster). Die Tabelle rechnet mit: Was zuletzt eingetragen wird, zählt (eine Menge macht die Äquivalente zum Rechenwert und umgekehrt); passt nach einer neuen Menge der Bezugssubstanz die Menge anderer Zeilen zu ihren Äquivalenten, folgt sie den Äquivalenten.`,
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          bereich: { type: 'string', enum: ['kopf', 'ansatz', 'stoff', 'produkt'] },
          ansatz: ANSATZ,
          zeile: ZEILE,
          stufe: { type: 'integer', minimum: 1, description: 'nur bei feld stufenname und stufentext: Nummer der Stufe; bei feld textfeld: Nummer des Textfelds' },
          feld: { type: 'string' },
          wert: { type: 'string' },
          ueberschreiben: { type: 'boolean', description: 'nur wenn [Name] es will: einen Wert ersetzen, den [Name] eingetragen hat (sonst lehnt das Werkzeug ab und nennt den Wert)' }
        },
        required: ['ordner', 'bereich', 'feld', 'wert']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Ändern')
        const feld = text(a.feld)
        const w = typeof a.wert === 'string' ? a.wert.trim() : text(a.wert)
        const setze = (pfad: (string | number)[], wert: unknown): Aenderung => (wert === '' ? { art: 'entferne', pfad } : { art: 'setze', pfad, wert })
        // Werte von [Name] ersetzt Claude nur mit ueberschreiben: true (Auswertung der Chats vom 19.11.2026, Fund A 1: in TEST011 überschrieb wert_setzen
        // einen Stoff, den [Name] gerade eingetragen hatte). Von [Name] heißt: nicht leer, Zeile nicht von Claude,
        // für das Feld keine Herkunft (Claude, Übernahme eines Schemas). Ändert [Name] einen Wert, den Claude gesetzt
        // hat, sieht das Werkzeug das nicht (die Herkunft bleibt).
        const schuetze = (wo: string, alt: string, neu: string, vonClaude: boolean) => {
          if (a.ueberschreiben === true || vonClaude || !alt.trim() || alt.trim() === neu.trim()) return
          throw new Error(`${wo}: ${feld} ist "${alt.length > 200 ? alt.slice(0, 200) + ' …' : alt}" (von [Name]). Ersetzen nur, wenn [Name] es will, mit ueberschreiben: true; danach sagen, was vorher dastand.`)
        }
        // freie Texte (Text einer Stufe, Textfeld): von Claude geschrieben steht in der Herkunft des Ansatzes
        // (stufentext_2, textfeld_1); sonst ersetzen ohne ueberschreiben nur, wenn der alte Text im neuen enthalten bleibt
        const schuetzeText = (wo: string, alt: string, neu: string, vonClaude: boolean) => {
          const k = (x: string) => x.replace(/\s+/g, ' ').trim()
          if (a.ueberschreiben === true || vonClaude || !k(alt) || k(neu).includes(k(alt))) return
          throw new Error(`${wo}: der bisherige Text fiele ganz oder zum Teil weg ("${alt.length > 200 ? alt.slice(0, 200) + ' …' : alt}"). Nur ergänzen, oder mit ueberschreiben: true, wenn [Name] es will.`)
        }
        const herkunftVon = (o: unknown) => (o && typeof o === 'object' && (o as Roh).herkunft && typeof (o as Roh).herkunft === 'object' ? ((o as Roh).herkunft as Roh) : {})
        const mitHerkunft = (zeilenPfad: (string | number)[]): Aenderung[] => {
          if (w === '') {
            const h = holeWert(e.felder, [...zeilenPfad, 'herkunft'])
            return h && typeof h === 'object' && feld in h ? [{ art: 'entferne', pfad: [...zeilenPfad, 'herkunft', feld] }] : []
          }
          return [{ art: 'setze', pfad: [...zeilenPfad, 'herkunft', feld], wert: 'claude' }]
        }
        if (a.bereich === 'kopf') {
          if (!KOPF.includes(feld)) throw new Error(`Im Kopf geht nur ${KOPF.join(', ')}.`)
          if (feld === 'datum' && w && !/^\d{4}-\d{2}-\d{2}$/.test(w)) throw new Error('Datum als JJJJ-MM-TT.')
          const alt = text(e.felder[feld])
          schuetze('Kopf', alt, w, feld in herkunftVon(e.felder))
          await speichere(e, [setze([feld], w), ...mitHerkunft([])])
          return `Kopf ${feld} in ${e.ordner}: "${alt}" → "${w}".`
        }
        const ai = ansatzIndex(e, a.ansatz)
        // Überschrift einer Stufe (Frage vom 03.11.2026: Claude passte die Namen nicht an, weil kein Werkzeug sie
        // schreiben durfte); gespeichert wie in der App unter stufennamen, ohne Herkunft (die App zeigt dort keine)
        if (a.bereich === 'ansatz' && feld === 'stufenname') {
          const n = Number(a.stufe)
          if (!Number.isInteger(n) || n < 1) throw new Error('Für stufenname die Nummer der Stufe als stufe angeben (1, 2 …).')
          const ansatz = liste(e.felder.ansaetze)[ai]
          if (n > 1 && ![...liste(ansatz.stoffe), ...liste(ansatz.produkte)].some((x) => stufeVon(x) === n)) throw new Error(`Stufe ${n} gibt es in diesem Ansatz nicht.`)
          const vorher = ansatz.stufennamen && typeof ansatz.stufennamen === 'object' && !Array.isArray(ansatz.stufennamen) ? (ansatz.stufennamen as Record<string, unknown>) : {}
          const namen: Record<string, unknown> = { ...vorher }
          if (w) namen[String(n)] = w
          else delete namen[String(n)]
          await speichere(e, [setze(['ansaetze', ai, 'stufennamen'], Object.keys(namen).length ? namen : '')])
          return `Ansatz ${text(ansatz.id)} Stufe ${n} in ${e.ordner}: "${stufenName(ansatz, n) ?? ''}" → "${w}".`
        }
        // Text einer Stufe (Baustein „Tabelle mit Beschreibung“, seit 09.11.2026), gespeichert unter stufentexte wie
        // in der App; ersetzt den ganzen Text der Stufe
        if (a.bereich === 'ansatz' && feld === 'stufentext') {
          const n = Number(a.stufe)
          if (!Number.isInteger(n) || n < 1) throw new Error('Für stufentext die Nummer der Stufe als stufe angeben (1, 2 …).')
          const ansatz = liste(e.felder.ansaetze)[ai]
          if (n > 1 && ![...liste(ansatz.stoffe), ...liste(ansatz.produkte)].some((x) => stufeVon(x) === n) && !stufenText(ansatz, n)) throw new Error(`Stufe ${n} gibt es in diesem Ansatz nicht.`)
          const alt = stufenText(ansatz, n)
          const andere = stufenMitText(ansatz).filter((k) => k !== n)
          const wert = typeof a.wert === 'string' ? a.wert.replace(/\r\n/g, '\n').replace(/\s+$/, '') : w
          const hk = `stufentext_${n}`
          schuetzeText(`Ansatz ${text(ansatz.id)}, Text zu Stufe ${n}`, alt, wert, herkunftVon(ansatz)[hk] === 'claude')
          await speichere(e, [
            wert.trim()
              ? { art: 'setze', pfad: ['ansaetze', ai, 'stufentexte', String(n)], wert }
              : { art: 'entferne', pfad: andere.length ? ['ansaetze', ai, 'stufentexte', String(n)] : ['ansaetze', ai, 'stufentexte'] },
            // von Claude nur, wenn der Text leer war oder schon von Claude stammte: ergänzt Claude einen Text von [Name],
            // bleibt er geschützt (sonst ließe er sich danach ohne ueberschreiben kürzen)
            ...(wert.trim()
              ? !alt.trim() || herkunftVon(ansatz)[hk] === 'claude'
                ? [{ art: 'setze' as const, pfad: ['ansaetze', ai, 'herkunft', hk], wert: 'claude' }]
                : []
              : hk in herkunftVon(ansatz)
                ? [{ art: 'entferne' as const, pfad: ['ansaetze', ai, 'herkunft', hk] }]
                : [])
          ])
          return `Ansatz ${text(ansatz.id)}, Text zu ${stufenName(ansatz, n) ?? `Stufe ${n}`} in ${e.ordner} ${wert.trim() ? (alt.trim() ? 'ersetzt' : 'eingetragen') : 'entfernt'}${alt.trim() ? ` (vorher: "${alt.length > 300 ? alt.slice(0, 300) + ' …' : alt}")` : ''}.`
        }
        // freies Textfeld (seit 10.11.2026; vorher konnte Claude Textfelder nur lesen), gespeichert unter textfelder mit
        // der Nummer als Schlüssel wie in der App
        if (a.bereich === 'ansatz' && feld === 'textfeld') {
          const n = Number(a.stufe)
          if (!Number.isInteger(n) || n < 1) throw new Error('Für textfeld die Nummer des Textfelds als stufe angeben (1, 2 …).')
          const ansatz = liste(e.felder.ansaetze)[ai]
          const felder = ansatz.textfelder && typeof ansatz.textfelder === 'object' && !Array.isArray(ansatz.textfelder) ? (ansatz.textfelder as Record<string, unknown>) : {}
          const alt = typeof felder[String(n)] === 'string' ? (felder[String(n)] as string) : ''
          const da = String(n) in felder
          const wert = typeof a.wert === 'string' ? a.wert.replace(/\r\n/g, '\n').replace(/\s+$/, '') : w
          const hk = `textfeld_${n}`
          schuetzeText(`Ansatz ${text(ansatz.id)}, Textfeld ${n}`, alt, wert, herkunftVon(ansatz)[hk] === 'claude')
          if (!wert.trim() && !da) return `Textfeld ${n} gibt es in Ansatz ${text(ansatz.id)} nicht; nichts zu entfernen.`
          const andere = Object.keys(felder).filter((k) => k !== String(n))
          await speichere(e, [
            wert.trim()
              ? { art: 'setze', pfad: ['ansaetze', ai, 'textfelder', String(n)], wert }
              : { art: 'entferne', pfad: andere.length ? ['ansaetze', ai, 'textfelder', String(n)] : ['ansaetze', ai, 'textfelder'] },
            // von Claude nur, wenn der Text leer war oder schon von Claude stammte: ergänzt Claude einen Text von [Name],
            // bleibt er geschützt (sonst ließe er sich danach ohne ueberschreiben kürzen)
            ...(wert.trim()
              ? !alt.trim() || herkunftVon(ansatz)[hk] === 'claude'
                ? [{ art: 'setze' as const, pfad: ['ansaetze', ai, 'herkunft', hk], wert: 'claude' }]
                : []
              : hk in herkunftVon(ansatz)
                ? [{ art: 'entferne' as const, pfad: ['ansaetze', ai, 'herkunft', hk] }]
                : [])
          ])
          return `Ansatz ${text(ansatz.id)}, Textfeld ${n} in ${e.ordner} ${wert.trim() ? (da ? 'ersetzt' : 'angelegt') : 'entfernt'}${alt.trim() ? ` (vorher: "${alt.length > 300 ? alt.slice(0, 300) + ' …' : alt}")` : ''}.`
        }
        if (a.bereich === 'ansatz') {
          if (!ANSATZ_FELDER.includes(feld)) throw new Error(`Im Ansatz geht nur ${ANSATZ_FELDER.join(', ')}, stufenname, stufentext und textfeld.`)
          const alt = text(liste(e.felder.ansaetze)[ai][feld])
          schuetze(`Ansatz ${text(liste(e.felder.ansaetze)[ai].id)}`, alt, w, feld in herkunftVon(liste(e.felder.ansaetze)[ai]))
          await speichere(e, [setze(['ansaetze', ai, feld], w), ...mitHerkunft(['ansaetze', ai])])
          return `Ansatz ${text(liste(e.felder.ansaetze)[ai].id)} ${feld} in ${e.ordner}: "${alt}" → "${w}".`
        }
        const art = a.bereich === 'produkt' ? 'produkte' : 'stoffe'
        const zeilen = liste((liste(e.felder.ansaetze)[ai] ?? {})[art])
        const zi = zeilenIndex(zeilen, a.zeile)
        const r = zeilen[zi]
        const zahlen = art === 'stoffe' ? ZAHLEN_STOFF : ZAHLEN_PRODUKT
        const texte = art === 'stoffe' ? [...TEXT_STOFF, 'stufe', 'bezug'] : [...TEXT_PRODUKT, 'id', 'stufe']
        // Bezugssubstanz wechseln wie in der App: genau eine je Ansatz, dazu höchstens eine je weiterer Stufe
        if (art === 'stoffe' && feld === 'bezug') {
          if (!/^(ja|true|1)$/i.test(w)) throw new Error('bezug nur mit "ja": eine andere Zeile wird die Bezugssubstanz. Jeder Ansatz hat genau eine, jede weitere Stufe höchstens eine.')
          if (r.bezug === true) return `${text(r.name)} ist schon die Bezugssubstanz.`
          const andere: Aenderung[] = zeilen.flatMap((x, j) => (j !== zi && x.bezug === true && stufeVon(x) === stufeVon(r) && String(x.variante ?? '').trim() === String(r.variante ?? '').trim() ? [{ art: 'entferne' as const, pfad: ['ansaetze', ai, 'stoffe', j, 'bezug'] }] : []))
          await speichere(e, [...andere, { art: 'setze', pfad: ['ansaetze', ai, 'stoffe', zi, 'bezug'], wert: true }, ...(r.von === 'claude' ? [] : [{ art: 'setze' as const, pfad: ['ansaetze', ai, 'stoffe', zi, 'herkunft', 'bezug'], wert: 'claude' }])])
          return `${text(r.name)} ist jetzt die Bezugssubstanz in ${e.ordner}, Ansatz ${text(a.ansatz) || 'A'}.`
        }
        if (art === 'produkte' && feld === 'id') {
          if (!w) throw new Error('Ein Produkt braucht eine ID.')
          // dieselbe ID wie ein anderes Produkt desselben Ansatzes ist erlaubt (wie „+ Produkt“), in einem anderen Ansatz nicht
          const anderswo = liste(e.felder.ansaetze).flatMap((x, j) => (j === ai ? [] : liste(x.produkte).map((q) => text(q.id).toUpperCase())))
          if (anderswo.includes(w.toUpperCase())) throw new Error(`Die Produkt-ID ${w} hat schon ein Produkt in einem anderen Ansatz.`)
          // wie in der App: verknüpfte Daten ziehen mit
          await speichere(e, [...produktIdAendern(e.felder, ai, zi, w), ...(r.von === 'claude' ? [] : mitHerkunft(['ansaetze', ai, art, zi]))])
          return `${text(r.id) || text(r.name)} id in ${e.ordner}: "${text(r.id)}" → "${w}".`
        }
        if (![...zahlen, ...texte].includes(feld)) throw new Error(`Feld ${feld} geht hier nicht. Möglich: ${[...texte, ...zahlen].join(', ')}.`)
        if (w && zahlen.includes(feld)) zahl(feld, w)
        if (feld === 'rolle' && !ROLLEN.includes(w)) throw new Error(`Rolle muss eine von ${ROLLEN.join(', ')} sein.`)
        let wert: unknown = w
        if (feld === 'stufe') {
          const n = Number(w)
          if (w && (!Number.isInteger(n) || n < 1)) throw new Error('stufe muss eine ganze Zahl ab 1 sein.')
          wert = !w || n === 1 ? '' : n
        }
        const zp = ['ansaetze', ai, art, zi]
        const alt = text(r[feld])
        schuetze(`Zeile ${zi + 1} (${text(r.name) || text(r.id) || 'ohne Namen'})`, alt, w, r.von === 'claude' || feld in herkunftVon(r))
        if (art !== 'stoffe') {
          await speichere(e, [setze([...zp, feld], wert), ...(r.von === 'claude' ? [] : mitHerkunft(zp))])
          return `${text(r.id) || text(r.name)} ${feld} in ${e.ordner}: "${alt}" → "${w}".`
        }
        // Stoffe wie beim Eintippen in der App: die Äquivalente sind die Referenz, die Tabelle rechnet mit
        const t = trageEin(liste(e.felder.ansaetze)[ai], ['ansaetze', ai], zi, feld, wert)
        const herkunft: Aenderung[] =
          r.von === 'claude' ? [] : w === '' ? mitHerkunft(zp) : t.gesetzt.map((f) => ({ art: 'setze', pfad: [...zp, 'herkunft', f], wert: 'claude' }))
        await speichere(e, [...t.aenderungen, ...herkunft])
        return `${text(r.name)} ${feld} in ${e.ordner}: "${alt}" → "${w}"${t.hinweis ? ` (${t.hinweis})` : ''}.`
      }
    },
    {
      name: 'zeile_entfernen',
      beschreibung: 'Entfernt eine Zeile der Stöchiometrie. Eine Zeile, die [Name] eingetragen hat, nur, wenn [Name] das im Gespräch will; danach sagen, was entfernt wurde.',
      schema: { type: 'object', properties: { ordner: ORDNER, ansatz: ANSATZ, zeile: ZEILE }, required: ['ordner', 'zeile'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Entfernen')
        const ai = ansatzIndex(e, a.ansatz)
        const stoffe = liste((liste(e.felder.ansaetze)[ai] ?? {}).stoffe)
        const zi = zeilenIndex(stoffe, a.zeile)
        await speichere(e, [{ art: 'entferne', pfad: ['ansaetze', ai, 'stoffe', zi] }])
        return `${text(stoffe[zi].name)} aus ${e.ordner} entfernt${herkunftText(stoffe[zi])}.`
      }
    },
    {
      name: 'produkt_hinzufuegen',
      beschreibung: `Legt in einem Ansatz ein weiteres Produkt an (gilt sofort, markiert als von Claude), z. B. ein zweites Produkt einer Folie. id: Produkt-ID so, wie sie in [Name]s Notizen steht; ohne id nimmt die App die Nummer des Eintrags (bei mehreren Ansätzen z. B. ST201-A), auch wenn ein anderes Produkt sie schon hat; unterscheide die Produkte dann im Namen. Weitere Felder wie bei wert_setzen im bereich produkt (${[...TEXT_PRODUKT, ...ZAHLEN_PRODUKT].join(', ')}), Zahlen als Text, so wie sie dastehen. Vorher im Eintrag nachsehen, ob das Produkt schon dasteht (auch mit der Summenformel als Name, etwa aus dem Schema): dann nur fehlende Werte mit wert_setzen ergänzen. Ein Produkt mit demselben Namen, SMILES oder derselben Molmasse (±0,05) lehnt das Werkzeug ab; trotzdem: true nur, wenn es wirklich ein zweites Mal hinein soll.`,
      schema: {
        type: 'object',
        properties: { ordner: ORDNER, ansatz: ANSATZ, id: { type: 'string' }, trotzdem: TROTZDEM, ...Object.fromEntries([...TEXT_PRODUKT, ...ZAHLEN_PRODUKT].map((f) => [f, { type: 'string' }])) },
        required: ['ordner']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Ein Produkt anlegen')
        const ai = ansatzIndex(e, a.ansatz)
        const ansaetze = liste(e.felder.ansaetze)
        const produkte = liste(ansaetze[ai].produkte)
        const nr = text(e.felder.nr) || e.ordner
        const vergeben = new Set(ansaetze.flatMap((x) => liste(x.produkte).map((q) => text(q.id).toUpperCase())).filter(Boolean))
        // ohne id die Nummer des Eintrags bzw. Nummer-Ansatz; dieselbe ID wie ein anderes Produkt ist erlaubt (seit
        // 07.11.2026, Wunsch: keine -2, -3), unterschieden wird im Namen
        let id = text(a.id)
        if (!id) id = naechsteProduktId(e.felder, ai, nr)
        const zeile: Roh = { id }
        for (const f of [...TEXT_PRODUKT, ...ZAHLEN_PRODUKT]) {
          const w = text(a[f])
          if (!w) continue
          if (ZAHLEN_PRODUKT.includes(f)) zahl(f, w)
          zeile[f] = w
        }
        const da = a.trotzdem === true ? null : schonDa(produkte, zeile, true)
        if (da) throw new Error(schonDaText(`Produkt ${text(zeile.name) || id}`, text(ansaetze[ai].id) || 'A', da.index + 1, produkte[da.index], da.grund))
        Object.assign(zeile, { von: 'claude', datum: heute() })
        // eine leere Produktzeile (nur id, z. B. aus eintrag_anlegen oder ansatz_hinzufuegen) wird gefüllt statt ein
        // zweites Produkt anzuhängen (Auswertung der Chats vom 19.11.2026: leeres zweites Produkt in einem neuen Eintrag)
        const platz = produkte.findIndex((p) => Object.keys(p).every((k) => k === 'id'))
        if (platz >= 0) {
          if (!text(a.id)) zeile.id = text(produkte[platz].id) || id
          await speichere(e, [{ art: 'setze', pfad: ['ansaetze', ai, 'produkte', platz], wert: zeile }])
          return `Produkt ${text(zeile.id)} in ${e.ordner}, Ansatz ${text(ansaetze[ai].id)} in die leere Produktzeile eingetragen.`
        }
        await speichere(e, [{ art: 'haengeAn', pfad: ['ansaetze', ai, 'produkte'], wert: zeile }])
        return `Produkt ${id} in ${e.ordner}, Ansatz ${text(ansaetze[ai].id)} angelegt (${produkte.length + 1}. Produkt).`
      }
    },
    {
      name: 'produkt_entfernen',
      beschreibung: 'Entfernt ein Produkt aus einem Ansatz. zeile: Nummer ab 1 oder Produkt-ID. Ein Produkt, das [Name] eingetragen hat, nur, wenn [Name] das im Gespräch will. Verknüpfte Daten (daten mit zu) bleiben verknüpft; die Antwort nennt sie.',
      schema: { type: 'object', properties: { ordner: ORDNER, ansatz: ANSATZ, zeile: ZEILE }, required: ['ordner', 'zeile'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Ein Produkt entfernen')
        const ai = ansatzIndex(e, a.ansatz)
        const produkte = liste(liste(e.felder.ansaetze)[ai].produkte)
        const zi = zeilenIndex(produkte, a.zeile)
        const id = text(produkte[zi].id)
        const verweise = liste(e.felder.daten).filter((d) => (Array.isArray(d.zu) ? d.zu : [d.zu]).some((z) => text(z).toUpperCase() === id.toUpperCase()))
        await speichere(e, [{ art: 'entferne', pfad: ['ansaetze', ai, 'produkte', zi] }])
        return `Produkt ${id} aus ${e.ordner} entfernt${herkunftText(produkte[zi])}.${verweise.length ? ` Noch damit verknüpft: ${verweise.map((d) => text(d.pfad) || text(d.datei)).join(', ')}.` : ''}`
      }
    },
    {
      name: 'ansatz_hinzufuegen',
      beschreibung:
        'Legt einen weiteren Ansatz an (neuer Reiter, nächster Buchstabe), leer oder als Kopie eines vorhandenen (kopie_von: Buchstabe; Stoffe mit Äquivalenten, Schema, Produkte ohne Ergebnisse, wie "Ansatz kopieren" in der App). Hat der Eintrag bisher nur einen Ansatz, heißt dessen Produkt danach STxxx-A statt STxxx, wie in der App. titel: Kurztext, was diesen Ansatz unterscheidet (optional).',
      schema: { type: 'object', properties: { ordner: ORDNER, kopie_von: { type: 'string' }, titel: { type: 'string' } }, required: ['ordner'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Einen Ansatz anlegen')
        const ansaetze = liste(e.felder.ansaetze)
        const nr = text(e.felder.nr) || e.ordner
        // frei heißt auch: keine Produkt-ID nr-Buchstabe (Varianten eines Screenings), Prüfung vom 08.11.2026
        const id = freierAnsatzBuchstabe(e.felder)
        if (!id) throw new Error(`In ${e.ordner} ist kein Buchstabe für einen neuen Ansatz frei (Ansätze oder Produkt-IDs A bis Z vergeben).`)
        const quelle = text(a.kopie_von) ? ansaetze[ansatzIndex(e, a.kopie_von)] : null
        const neu: Roh = quelle ? kopiereAnsatz(quelle, nr, id) : { id, stoffe: [], produkte: [{ id: `${nr}-${id}` }] }
        if (text(a.titel)) neu.titel = text(a.titel)
        neu.von = 'claude'
        const ids = idsFuerZweitenAnsatz(e.felder)
        await speichere(e, [...(ids?.aenderungen ?? []), { art: 'haengeAn', pfad: ['ansaetze'], wert: JSON.parse(JSON.stringify(neu)) }])
        return `Ansatz ${id} in ${e.ordner} angelegt${quelle ? ` als Kopie von ${text(quelle.id)}` : ''}${ids ? ` (Produkt ${ids.alt} heißt jetzt ${ids.neu})` : ''}.`
      }
    },
    {
      // Rückmeldung vom 08.11.2026 (Nebengespräch): „Lass uns [Eintrag] wiederholen, aber mit doppelter Ansatzgröße“ … „Claude
      // sollte hier verstehen, dass er die Eintragung in dem neuen Laborbucheintrag machen sollte“ … „was ich schon
      // häufiger gesehen habe war, dass alles übertragen wird, aber das Reaktionsschema in ChemDraw immer wieder
      // vergessen wird“. Vorher tippte Claude jede Zeile mit zeile_hinzufuegen ab und vergaß das Schema.
      name: 'ansatz_uebernehmen',
      beschreibung:
        'Übernimmt einen Ansatz aus einem ANDEREN Eintrag (Vorlage) in diesen Eintrag (Ziel), z. B. „ST250 wiederholen, doppelte Ansatzgröße“: ordner = der Eintrag, in dem gearbeitet wird, aus = ST250, faktor = 2. Kommt mit: Stoffe mit Rolle, Äquivalenten, Struktur, Molmasse, Dichte, Konzentration und Gehalt, Stufen samt Namen, Produkte (Nummer des Ziels, ohne Ergebnisse) und das Reaktionsschema (Bild, ChemDraw- und Ketcher-Datei, unter dem Namen des Ziels kopiert). faktor (Standard 1) multipliziert die Menge der Bezugssubstanz jeder Stufe und feste Mengen; eine Menge bei Äquivalenten fällt nur weg, wenn die App sie daraus wieder rechnet (sonst bleibt sie, mal faktor, und die Antwort nennt sie). Ein Verweis (quelle) auf ein Produkt der Vorlage zeigt danach auf das neue Produkt, ein Verweis auf einen anderen Eintrag bleibt. Nicht übernommen: Ergebnisse (Ausbeute, Reinheit), Beschreibung, verknüpfte Daten, Karten. Ziel ist ziel_ansatz, sonst der erste leere Ansatz des Ziels (z. B. der eines neuen Eintrags), sonst ein neuer Ansatz. Hat der Ziel-Ansatz schon Einträge, lehnt das Werkzeug ab und nennt sie; ersetzen: true überschreibt sie, nur wenn [Name] das ausdrücklich will. ansatz: Ansatz der Vorlage (Buchstabe), Standard der erste. Eine Kopie im selben Eintrag macht ansatz_hinzufuegen mit kopie_von.',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          aus: { type: 'string', description: 'Eintrag der Vorlage, z. B. ST250' },
          ansatz: { type: 'string', description: 'Ansatz der Vorlage (Buchstabe), Standard: der erste' },
          faktor: { type: 'number', description: 'Maßstab, z. B. 2 für die doppelte Ansatzgröße; Standard 1' },
          ziel_ansatz: { type: 'string', description: 'Ansatz im Ziel (Buchstabe); Standard: der erste leere, sonst ein neuer' },
          ersetzen: { type: 'boolean', description: 'true: Einträge im Ziel-Ansatz überschreiben (nur auf ausdrücklichen Wunsch)' }
        },
        required: ['ordner', 'aus']
      },
      // je Zieleintrag nacheinander (Prüfung vom 08.11.2026: zwei gleichzeitige Aufrufe, z. B. aus dem Chat und aus
      // Cowork, hätten sich gegenseitig Schema-Dateien weggeräumt)
      ausfuehren: (a) =>
        nacheinander(text(a.ordner).toLowerCase(), async () => {
        const e = await ladeFormat2(a.ordner, 'Einen Ansatz übernehmen')
        const q = await ladeFormat2(text(a.aus), 'Einen Ansatz übernehmen')
        const nr = text(e.felder.nr) || e.ordner
        const qNr = text(q.felder.nr) || q.ordner
        // Windows unterscheidet bei Ordnern nicht nach Groß- und Kleinschreibung (Prüfung vom 08.11.2026: „st250“ als
        // Vorlage für ST250 hätte die Vorlage selbst geändert)
        if (q.ordner.toLowerCase() === e.ordner.toLowerCase() || qNr.toLowerCase() === nr.toLowerCase())
          throw new Error('Vorlage und Ziel sind derselbe Eintrag; eine Kopie im selben Eintrag macht ansatz_hinzufuegen mit kopie_von.')
        const qAnsaetze = liste(q.felder.ansaetze)
        if (!qAnsaetze.length) throw new Error(`${q.ordner} hat keinen Ansatz.`)
        const qa = text(a.ansatz) ? qAnsaetze[ansatzIndex(q, a.ansatz)] : qAnsaetze[0]
        const faktor = a.faktor === undefined || a.faktor === null || a.faktor === '' ? 1 : Number(a.faktor)
        if (!(faktor > 0 && faktor <= 1000)) throw new Error('faktor: eine Zahl größer als 0 (z. B. 2 für die doppelte Ansatzgröße).')
        if ((q.felder.synthese === 'peptid') !== (e.felder.synthese === 'peptid'))
          throw new Error('Peptid-Ansatz und Stöchiometrie passen nicht zusammen: Vorlage und Ziel müssen beide Peptid-Einträge sein oder beide nicht.')
        const ansaetze = liste(e.felder.ansaetze)
        // leer: wie ein neuer Eintrag oder „+ Ansatz“ in der App ihn anlegt (Einstellungen eines Peptids dürfen denen
        // eines anderen Ansatzes gleichen)
        const leerer = (i: number) => istLeererAnsatz(ansaetze[i], nr, { andere: ansaetze.filter((_, j) => j !== i) })
        // Ziel: genannter Ansatz, sonst der erste leere (Rückmeldung vom 08.11.2026: „Ja“ zu „Ansatz A füllen, solange A leer
        // ist, sonst einen neuen“), sonst ein neuer
        let zi = -1
        if (text(a.ziel_ansatz)) zi = ansatzIndex(e, a.ziel_ansatz)
        else zi = ansaetze.findIndex((_, i) => leerer(i))
        const ersetzt = zi >= 0 && !leerer(zi)
        // Daten (Messungen), die an Produkt-IDs des Ziel-Ansatzes hängen
        const zielIds = zi >= 0 ? liste(ansaetze[zi].produkte).map((p) => text(p.id)).filter(Boolean) : []
        const datenZu = (ids: string[]) => {
          const g = new Set(ids.map((x) => x.toUpperCase()))
          return liste(e.felder.daten).filter((d) => (Array.isArray(d.zu) ? d.zu : [d.zu]).some((z) => g.has(text(z).toUpperCase())))
        }
        const datenName = (d: Roh) => text(d.pfad) || text(d.datei) || text(d.name) || JSON.stringify(d)
        if (ersetzt && a.ersetzen !== true) {
          const z = ansaetze[zi]
          const stoffe = liste(z.stoffe).filter((x) => !istPlatzhalter(x))
          const vonPerson = stoffe.filter((x) => x.von !== 'claude').length
          const mitErgebnis = liste(z.produkte).filter((p) => ['ausbeute_mg', 'ausbeute_g', 'ausbeute_prozent', 'reinheit', 'nachgewogen', 'tfa'].some((k) => text(p[k])))
          const zid = text(z.id) || 'A'
          const eigeneIds = zielIds.filter((x) => ![nr, `${nr}-${zid}`].map((y) => y.toUpperCase()).includes(x.toUpperCase()))
          const produktFelder = [...new Set(liste(z.produkte).flatMap((p) => Object.keys(p).filter((k) => !['id', 'von', 'datum', 'status', 'herkunft'].includes(k) && text(p[k]))))]
          const namen = z.stufennamen && typeof z.stufennamen === 'object' ? Object.values(z.stufennamen as Roh).filter((v) => text(v)) : []
          const daten = datenZu(zielIds)
          const da = [
            stoffe.length ? `${stoffe.length} ${stoffe.length === 1 ? 'Stoff' : 'Stoffe'}${vonPerson ? `, davon ${vonPerson} von [Name]` : ''}` : '',
            mitErgebnis.length ? `${mitErgebnis.length} ${mitErgebnis.length === 1 ? 'Produkt' : 'Produkte'} mit Ergebnis` : '',
            produktFelder.length ? `Angaben bei den Produkten (${produktFelder.join(', ')})` : '',
            eigeneIds.length ? `Produkt-ID ${eigeneIds.join(', ')}` : '',
            daten.length ? `${daten.length} verknüpfte ${daten.length === 1 ? 'Messung' : 'Messungen'} (${daten.map(datenName).join(', ')})` : '',
            namen.length ? `Stufennamen ${namen.map((v) => `„${text(v)}“`).join(', ')}` : '',
            stufenMitText(z).length ? `Text zu ${stufenMitText(z).length === 1 ? 'einer Stufe' : `${stufenMitText(z).length} Stufen`}` : '',
            z.textfelder && typeof z.textfelder === 'object' && Object.values(z.textfelder as Roh).some((v) => text(v)) ? 'freie Textfelder' : '',
            text(z.titel) || text(z.name) ? 'eine Kurzbeschreibung' : '',
            text(z.schema_marke) ? `eine Marke am Schema („${text(z.schema_marke)}“)` : '',
            z.schema || z.chemdraw || (Array.isArray(z.schemata) && z.schemata.length) ? 'ein Reaktionsschema' : '',
            // das Peptid nur, wenn es selbst nicht leer ist (dieselbe Prüfung wie für den ganzen Ansatz)
            z.peptid && !istLeererAnsatz({ id: z.id, peptid: z.peptid }, nr, { andere: ansaetze.filter((_, j) => j !== zi) }) ? 'ein Peptid mit eigenen Angaben' : '',
            liste(z.produkte).some((p) => p.von === 'claude') ? 'ein von Claude angelegtes Produkt' : ''
          ].filter(Boolean)
          if (!da.length) da.push('Angaben, die ein neuer Ansatz nicht hat')
          const leerIdx = ansaetze.findIndex((_, i) => i !== zi && leerer(i))
          throw new Error(
            `Ansatz ${zid} in ${e.ordner} hat schon Einträge (${da.join(', ')}). Nichts geändert. Ohne ziel_ansatz ${leerIdx >= 0 ? `füllt das Werkzeug den leeren Ansatz ${text(ansaetze[leerIdx].id)}` : 'kommt ein neuer Ansatz dazu'}; ersetzen: true überschreibt, nur wenn [Name] das ausdrücklich will.`
          )
        }
        let neuId: string
        if (zi >= 0) neuId = text(ansaetze[zi].id) || 'A'
        else {
          const frei = freierAnsatzBuchstabe(e.felder)
          if (!frei) throw new Error(`In ${e.ordner} ist kein Buchstabe für einen neuen Ansatz frei (Ansätze oder Produkt-IDs A bis Z vergeben).`)
          neuId = frei
        }
        const mehrere = zi >= 0 ? ansaetze.length > 1 : ansaetze.length >= 1
        let produktBasis = mehrere ? `${nr}-${neuId}` : nr
        // ein leerer Ansatz behält seine Produkt-ID (daran können schon Messungen hängen)
        if (zi >= 0 && !ersetzt && zielIds[0]) produktBasis = zielIds[0]
        const u = uebernommenerAnsatz(qa, { altNr: qNr, neuId, produktBasis, zielNr: nr, faktor, datum: heute(), vorlageAnsaetze: qAnsaetze.map((x) => text(x.id)) })
        const andereIds = new Set(ansaetze.filter((_, i) => i !== zi).flatMap((x) => liste(x.produkte)).map((p) => text(p.id).toUpperCase()))
        const doppelt = [...new Set(liste(u.ansatz.produkte).map((p) => text(p.id)))].filter((x) => andereIds.has(x.toUpperCase()))

        // Reaktionsschema: Dateien unter dem Namen kopieren, den der Zeichner der App für das Feld benutzt (ohne Zusatz).
        // Vorher alle Feldplätze freiräumen, die der neue Ansatz bekommt, und im Fall ersetzen auch die wegfallenden:
        // was dort liegt, kommt in den Papierkorb, wenn es nur zum ersetzten Feld gehört oder liegen geblieben ist.
        const rel = (x: unknown) => (typeof x === 'string' && /^Dateien\/[^/\\]+\.(svg|png|jpe?g|gif|webp|cdx|cdxml|mol|rxn|ket|sdf)$/i.test(x) && !x.includes('..') ? x : undefined)
        const geschrieben: string[] = []
        const verschoben: { von: string; nach: string }[] = []
        const fehlt: string[] = []
        const bildFehlt: string[] = []
        const nichtKopierbar: string[] = []
        const schemaText: string[] = []
        const qFelder = liste(qa.schemata)
        const plaetze = Math.max(1 + qFelder.length, zi >= 0 ? 1 + liste(ansaetze[zi].schemata).length : 1)
        const kopiereFeld = async (f: Roh, feld: number): Promise<Roh> => {
          for (const x of [f.schema, f.chemdraw]) if (text(x) && !rel(x)) nichtKopierbar.push(text(x))
          const sch = rel(f.schema)
          const cd = rel(f.chemdraw)
          if (!sch && !cd) return {}
          const r = await s.uebernehmeSchema(q.ordner, e.ordner, neuId, feld, sch, cd)
          if ('fehler' in r) throw new Error(`Reaktionsschema${feld > 1 ? `, Feld ${feld}` : ''}: ${r.fehler}`)
          geschrieben.push(...r.geschrieben)
          // fehlt nur das Bild, die ChemDraw-Datei ist da: das Schema zeigt auf die .cdx, die App zeichnet das Bild beim
          // Öffnen daraus (wie datei_ablegen mit als_schema)
          const nurBild = !r.schema && !!r.chemdraw && r.fehlt.length === 1 && r.fehlt[0] === sch
          if (nurBild) bildFehlt.push(sch!)
          else fehlt.push(...r.fehlt)
          if (r.schema || r.chemdraw)
            schemaText.push(`${((r.chemdraw ? cd : sch) ?? '').replace(/^Dateien\//, '')} → ${(r.chemdraw ?? r.schema ?? '').replace(/^Dateien\//, '')}${r.chemdraw && r.schema ? ' (mit Bild)' : ''}`)
          const schemaFeld = r.schema ?? (r.chemdraw && (nurBild || !sch) ? r.chemdraw : undefined)
          return { ...(schemaFeld ? { schema: schemaFeld } : {}), ...(r.chemdraw ? { chemdraw: r.chemdraw } : {}) }
        }
        const aenderungen: Aenderung[] = []
        let umbenannt: { alt: string; neu: string } | null = null
        try {
          for (let feld = 1; feld <= plaetze; feld++) {
            const frei = await s.schemaStammFreimachen(e.ordner, neuId, feld, zi >= 0 ? { ai: zi } : null)
            if ('fehler' in frei) throw new Error(`Reaktionsschema: ${frei.fehler}`)
            verschoben.push(...frei.verschoben)
          }
          Object.assign(u.ansatz, await kopiereFeld(qa, 1))
          // die Kopie eines von Claude gezeichneten Schemas bleibt als solche vermerkt (schema_zeichnen sucht Vorbilder zuerst in
          // den Zeichnungen des Nutzers, strukturIndex.ts)
          const vonClaude = (Array.isArray(qa.claude_gezeichnet) ? qa.claude_gezeichnet : []).map((x) => text(x).toLowerCase())
          if (typeof u.ansatz.chemdraw === 'string' && vonClaude.includes(text(qa.chemdraw).toLowerCase())) u.ansatz.claude_gezeichnet = [u.ansatz.chemdraw]
          // weitere Zeichenfelder an derselben Stelle wie in der Vorlage, auch leere (sonst passte die Nummer im
          // Dateinamen nicht mehr zur Stelle, und ein später angelegtes Feld überschriebe das Bild eines anderen)
          if (qFelder.length) {
            const weitere: Roh[] = []
            for (const [i, f] of qFelder.entries()) weitere.push({ ...(await kopiereFeld(f, i + 2)), ...(text(f.marke) ? { marke: text(f.marke) } : {}) })
            u.ansatz.schemata = weitere
            const mitBild = weitere.filter((w) => w.schema || w.chemdraw).length
            if (mitBild) schemaText.push(`${mitBild} ${mitBild === 1 ? 'weiteres Zeichenfeld' : 'weitere Zeichenfelder'}`)
          }
          if (zi >= 0) {
            const ap: (string | number)[] = ['ansaetze', zi]
            delete u.ansatz.von
            for (const [k, v] of Object.entries(u.ansatz)) if (k !== 'id') aenderungen.push({ art: 'setze', pfad: [...ap, k], wert: JSON.parse(JSON.stringify(v)) })
            for (const k of ['schema', 'chemdraw', 'schemata', 'stufennamen', 'stufentexte', 'textfelder', 'aufbau', 'schema_marke', 'peptid', 'titel', 'name', 'herkunft', 'claude_gezeichnet']) if (!(k in u.ansatz) && ansaetze[zi][k] !== undefined) aenderungen.push({ art: 'entferne', pfad: [...ap, k] })
          } else {
            const ids = idsFuerZweitenAnsatz(e.felder)
            if (ids) umbenannt = { alt: ids.alt, neu: ids.neu }
            aenderungen.push(...(ids?.aenderungen ?? []), { art: 'haengeAn', pfad: ['ansaetze'], wert: JSON.parse(JSON.stringify(u.ansatz)) })
          }
        } catch (x) {
          // vor dem Speichern gescheitert: die Notiz ist unberührt, alles zurücknehmen und sagen, was dabei nicht ging
          const nicht = await s.schemaZuruecknehmen(e.ordner, geschrieben, verschoben)
          throw new Error(`${(x as Error).message}${nicht.length ? ` Beim Zurücknehmen: ${nicht.join(' ')}` : ''}`)
        }
        // Speichern: zurückgenommen wird nur, wenn sicher nichts geschrieben ist (Schreibzugriff meldet es, oder die Notiz
        // ist noch genau die alte). Ist sie geschrieben oder ist es unklar, bleiben die Dateien, und die Antwort nennt sie
        // (Prüfung vom 08.11.2026: vorher wurde aus Feldvergleichen geraten)
        let hinweis = ''
        const gespeichert = await s.speichere(e.ordner, e.stempel, aenderungen)
        if (!gespeichert.ok) {
          const fehler = 'fehler' in gespeichert ? gespeichert.fehler : 'Nicht gespeichert: Der Eintrag wurde gleichzeitig an derselben Stelle geändert. Bitte noch einmal.'
          const geschriebenFlag = 'fehler' in gespeichert ? gespeichert.geschrieben : false
          if (geschriebenFlag === false || (geschriebenFlag === undefined && (await s.unveraendert(e.ordner, e.stempel)))) {
            const nicht = await s.schemaZuruecknehmen(e.ordner, geschrieben, verschoben)
            throw new Error(`${fehler}${nicht.length ? ` Beim Zurücknehmen: ${nicht.join(' ')}` : ''}`)
          }
          const dateiListe = [geschrieben.length ? `kopiert: ${geschrieben.join(', ')}` : '', verschoben.length ? `in den Papierkorb: ${verschoben.map((v) => v.nach).join(', ')}` : ''].filter(Boolean).join('; ')
          if (geschriebenFlag === undefined) throw new Error(`${fehler} Ob der Ansatz gespeichert ist, ist unklar; nichts zurückgenommen${dateiListe ? ` (${dateiListe})` : ''}. Bitte mit eintrag_lesen prüfen und [Name] sagen.`)
          hinweis = `Gespeichert, aber danach: ${fehler} Bitte mit eintrag_lesen prüfen.`
        }
        s.schemaKopienFertig(e.ordner, geschrieben)
        geaendert(e.ordner)
        // Antwort: alles aufzählen, das Schema ausdrücklich
        const stoffe = liste(u.ansatz.stoffe)
        const stufen = [...new Set(stoffe.map((x) => (typeof x.stufe === 'number' ? x.stufe : 1)))].sort((x, y) => x - y)
        const namen = u.ansatz.stufennamen && typeof u.ansatz.stufennamen === 'object' ? (u.ansatz.stufennamen as Roh) : {}
        const festeMengen = u.skaliert.filter((x) => !x.nichtBerechenbar && !x.abweichend && !x.unlesbar)
        const unlesbar = u.skaliert.filter((x) => x.unlesbar)
        const ohneRechnung = u.skaliert.filter((x) => x.nichtBerechenbar)
        const abweichend = u.skaliert.filter((x) => x.abweichend)
        // Messungen an Produkt-IDs des Ziel-Ansatzes: bleibt die ID, hängen sie am neuen Produkt; fällt sie weg, an nichts
        const neueIds = liste(u.ansatz.produkte).map((p) => text(p.id).toUpperCase())
        const anNeuen = ersetzt ? datenZu(zielIds.filter((x) => neueIds.includes(x.toUpperCase()))) : []
        const verwaist = datenZu(zielIds.filter((x) => !neueIds.includes(x.toUpperCase())))
        const hatteSchema = !!(text(qa.schema) || text(qa.chemdraw) || qFelder.some((f) => text(f.schema) || text(f.chemdraw)))
        const teile = [
          `Ansatz ${text(qa.id) || 'A'} aus ${q.ordner} in ${e.ordner} übernommen${zi >= 0 ? ` (Ansatz ${neuId}${ersetzt ? ', ersetzt' : ''})` : ` als neuer Ansatz ${neuId}`}${faktor !== 1 ? `, Faktor ${faktor}` : ''}.`,
          u.ansatz.peptid
            ? `Peptid mit Sequenz und Bedingungen (ohne die abgehakte Checkliste)${u.massstab ? `; Maßstab ${u.massstab.alt} → ${u.massstab.neu} µmol` : ''}.`
            : `${stoffe.length} ${stoffe.length === 1 ? 'Stoff' : 'Stoffe'} in ${stufen.length} ${stufen.length === 1 ? 'Stufe' : 'Stufen'}${Object.keys(namen).length ? ` (Stufennamen: ${Object.entries(namen).map(([k, v]) => `${k} „${text(v)}“`).join(', ')})` : ''}.`,
          u.massstabUnlesbar ? `Maßstab des Peptids „${u.massstabUnlesbar}“ nicht lesbar: unverändert übernommen, nicht skaliert.` : '',
          ...u.bezug.map((b) => `Bezug ${stufenName({ stufennamen: namen }, b.stufe) ?? `Stufe ${b.stufe}`}: ${b.name} ${b.alt} → ${b.neu} (${b.feld}).`),
          festeMengen.length ? `Feste Mengen mit übernommen${faktor !== 1 ? ' und skaliert' : ''}: ${festeMengen.map((x) => `${x.name} ${x.alt} → ${x.neu}`).join('; ')}.` : '',
          ohneRechnung.length
            ? `Mengen, die die App aus den Äquivalenten nicht rechnen kann (Molmasse, Dichte oder Bezug fehlt), mit übernommen${faktor !== 1 ? ' und skaliert' : ''}: ${ohneRechnung.map((x) => `${x.name} ${x.alt} → ${x.neu} (${x.feld})`).join('; ')}.`
            : '',
          abweichend.length
            ? `Mengen, die in der Vorlage nicht zu den Äquivalenten passen, wie eingetragen übernommen${faktor !== 1 ? ' und skaliert' : ''}: ${abweichend.map((x) => `${x.name} ${x.alt} → ${x.neu} (${x.feld}; aus den Äquivalenten wären es ${x.gerechnet})`).join('; ')}.`
            : '',
          u.nichtSkaliert.length ? `Menge nicht lesbar, weggelassen: ${[...new Set(u.nichtSkaliert)].join(', ')}.` : '',
          unlesbar.length ? 'Menge nicht lesbar, wörtlich übernommen (die App rechnet nicht damit): ' + unlesbar.map((x) => x.name + ' „' + x.alt + '“ (' + x.feld + ')').join('; ') + '.' : '',
          u.produkte.length ? `Produkte: ${[...new Map(u.produkte.map((p) => [`${p.alt}→${p.neu}`, p])).values()].map((p) => `${p.alt} → ${p.neu}`).join(', ')}.` : '',
          doppelt.length ? `Die Produkt-ID ${doppelt.join(', ')} gibt es auch in einem anderen Ansatz dieses Eintrags; bitte mit [Name] klären.` : '',
          umbenannt ? `Das Produkt des bisherigen Ansatzes heißt jetzt ${umbenannt.neu} statt ${umbenannt.alt}.` : '',
          u.umgehaengt.length ? `Verweise umgehängt: ${u.umgehaengt.map((x) => `${x.name} ${x.alt} → ${x.neu}`).join('; ')}.` : '',
          u.fremdeQuelle.length ? `Verweise auf andere Einträge bleiben: ${u.fremdeQuelle.map((x) => `${x.name} aus ${x.quelle}`).join('; ')}.` : '',
          u.vorlageQuelle.length ? `Verweise auf einen anderen Ansatz der Vorlage bleiben, bitte mit [Name] prüfen: ${u.vorlageQuelle.map((x) => `${x.name} aus ${x.quelle}`).join('; ')}.` : '',
          schemaText.length ? `Reaktionsschema kopiert: ${schemaText.join('; ')}.` : '',
          verschoben.length ? `Vorhandene Dateien unter diesen Namen in den Papierkorb: ${verschoben.map((v) => v.nach).join(', ')}.` : '',
          bildFehlt.length ? `Das Bild des Schemas fehlt in der Vorlage auf diesem Rechner (${bildFehlt.join(', ')}); die ChemDraw-Datei ist kopiert, die App zeichnet das Bild daraus beim Öffnen.` : '',
          fehlt.length ? `Schema-Dateien der Vorlage fehlen auf diesem Rechner (vielleicht noch nicht synchronisiert), nicht kopiert: ${fehlt.join(', ')}. Nicht neu zeichnen; [Name] fragen.` : '',
          nichtKopierbar.length ? `Schema nicht kopiert (Pfad nicht unter Dateien oder unbekannte Endung): ${nichtKopierbar.join(', ')}. Nicht neu zeichnen; [Name] fragen.` : '',
          !hatteSchema ? 'Die Vorlage hat kein Reaktionsschema; lege es mit schema_zeichnen an.' : '',
          anNeuen.length ? `Verknüpfte Messungen des ersetzten Ansatzes hängen jetzt am neuen Produkt: ${anNeuen.map(datenName).join(', ')}.` : '',
          verwaist.length ? `Verknüpfte Messungen zeigen auf eine Produkt-ID, die es nicht mehr gibt: ${verwaist.map((d) => `${datenName(d)} (zu ${[d.zu].flat().map(text).join(', ')})`).join(', ')}; bitte mit [Name] klären.` : '',
          'Nicht übernommen: Ergebnisse, Beschreibung, verknüpfte Daten und Karten.',
          hinweis
        ]
        return teile.filter(Boolean).join(' ')
        })
    },
    {
      name: 'ansatz_entfernen',
      beschreibung: 'Entfernt einen ganzen Ansatz (Reiter) mit seinen Stoffen, Produkten, seiner Beschreibung und seinen Bildern, wie das Löschen in der App: alles geht in Laborbuch\\_Papierkorb (Sicherung als Markdown, Bilder verschoben; Bilder, die anderswo im Eintrag genannt sind, bleiben). Nur, wenn [Name] das im Gespräch ausdrücklich will; der letzte Ansatz eines Eintrags bleibt. Bleibt nur ein Ansatz übrig, heißt er wieder wie der Eintrag. Danach sagen, was entfernt wurde und wo die Sicherung liegt.',
      schema: { type: 'object', properties: { ordner: ORDNER, ansatz: { type: 'string', description: 'Buchstabe des Ansatzes' } }, required: ['ordner', 'ansatz'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Einen Ansatz entfernen')
        const ansaetze = liste(e.felder.ansaetze)
        if (ansaetze.length < 2) throw new Error('Das ist der einzige Ansatz; ein Eintrag braucht mindestens einen.')
        const ai = ansatzIndex(e, a.ansatz)
        const r = await s.ansatzEntfernen(e.ordner, e.stempel, text(ansaetze[ai].id))
        if (!r.ok) throw new Error(r.fehler)
        geaendert(e.ordner)
        const teile = [
          `${r.stoffe} Stoffe`,
          `${r.produkte} Produkte`,
          r.beschreibung ? 'Beschreibung' : '',
          r.bilderWeg.length ? `Bilder im Papierkorb: ${r.bilderWeg.join(', ')}` : '',
          r.bilderBleiben.length ? `Bilder, die bleiben, weil sie anderswo genannt sind: ${r.bilderBleiben.join(', ')}` : '',
          r.verwaist.length ? `verknüpfte Daten, die an einem Produkt hingen und im Eintrag bleiben: ${r.verwaist.join(', ')}` : ''
        ].filter(Boolean)
        return `Ansatz ${r.name} aus ${e.ordner} entfernt (${teile.join('; ')}). Sicherung: Laborbuch/_Papierkorb/${r.sicherung}.${r.hinweis ? ' ' + r.hinweis : ''}`
      }
    },
    {
      name: 'peptid_aendern',
      beschreibung: `Ändert einen Peptid-Ansatz (synthese: peptid) direkt wie [Name] in der App; was du setzt, trägt in der App das Claude-Zeichen. felder: Werte des Ansatzes als Text, leer = Vorgabe der App: sequenz (Einbuchstabencode N → C; Bausteine, Doppelkupplungen und Haken der Checkliste bleiben, wo dieselben Buchstaben an derselben Stelle stehen), n_terminus (frei, Ac), c_terminus (amid, saeure, hydrazid), massstab_umol, harz, beladung_mmol_g, aequiv_as, aktivator, aequiv_aktivator, additiv, aequiv_additiv, base, aequiv_base, konz_M (Endkonzentration der Aminosäure), loesungsmittel, feststoffvolumen (ja, nein), feststoff_dichte, stellen (0, 1, 2: Nachkommastellen der Einwaage), vorlage (einzeln: je Kupplung einwiegen; stamm: aus Stammlösungen), stamm_as_M, stamm_aktivator_M, stamm_additiv_M, stamm_base_M (mol/L oder "pur" bei Flüssigkeiten), stamm_ueberschuss (%). Mit position (ab 1, N → C wie geschrieben; ein Pseudoprolin ist eine Position) für diese Position: baustein (Name wie in der App, z. B. Fmoc-Asp(OMpe)-OH, Fmoc-D-Leu-OH, Fmoc-(Dmb)Gly-OH, Fmoc-Aib-OH, oder "standard"; ein Baustein, den die App nicht kennt, braucht mw vom Analysenzertifikat), doppelt (ja, nein), bedingungen (eigene Kupplungsbedingungen dieser Position mit ${[...POSITION_ZAHLEN, ...POSITION_LISTEN].join(', ')}; "standard" entfernt sie). Auswahl: aktivator ${PEPTID_LISTEN.aktivator.join(', ')}; additiv ${PEPTID_LISTEN.additiv.join(', ')}; base ${PEPTID_LISTEN.base.join(', ')}; harz ${PEPTID_LISTEN.harz.join(', ')}; loesungsmittel ${LOESUNGSMITTEL.join(', ')}. Pseudoproline setzt [Name] in der App. Was [Name] eingetragen hat, nur auf [Name]s Wunsch ändern; die Antwort nennt, was vorher dastand.`,
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          ansatz: ANSATZ,
          felder: { type: 'object', additionalProperties: { type: 'string' }, description: 'z. B. {"aequiv_as": "5", "aktivator": "HATU"}' },
          position: { type: 'integer', minimum: 1 },
          baustein: { type: 'string' },
          mw: { type: 'string' },
          doppelt: { type: 'string', enum: ['ja', 'nein'] },
          bedingungen: { description: 'Objekt mit Feldern oder "standard"' }
        },
        required: ['ordner']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Ändern')
        if (e.felder.synthese !== 'peptid') throw new Error('Das ist kein Peptid-Eintrag (synthese: peptid). Stoffe ändert wert_setzen.')
        const ai = ansatzIndex(e, a.ansatz)
        const ansatz = liste(e.felder.ansaetze)[ai]
        const pp = ['ansaetze', ai, 'peptid']
        // Arbeitskopie: Änderungen nacheinander, damit eine Position nach einer neuen Sequenz richtig gezählt wird
        const q: Roh = ansatz.peptid && typeof ansatz.peptid === 'object' ? structuredClone(ansatz.peptid as Roh) : {}
        const aenderungen: Aenderung[] = []
        const bericht: string[] = []
        const setzeQ = (feld: string, wert: unknown) => {
          if (wert === undefined || wert === '') {
            delete q[feld]
            aenderungen.push({ art: 'entferne', pfad: [...pp, feld] })
          } else {
            q[feld] = wert
            aenderungen.push({ art: 'setze', pfad: [...pp, feld], wert })
          }
        }
        const marke = (feld: string, an: boolean) => {
          const h = q.herkunft && typeof q.herkunft === 'object' ? (q.herkunft as Roh) : null
          if (an) {
            q.herkunft = { ...(h ?? {}), [feld]: 'claude' }
            aenderungen.push({ art: 'setze', pfad: [...pp, 'herkunft', feld], wert: 'claude' })
          } else if (h && feld in h) {
            delete h[feld]
            aenderungen.push({ art: 'entferne', pfad: [...pp, 'herkunft', feld] })
          }
        }
        const felder = a.felder && typeof a.felder === 'object' && !Array.isArray(a.felder) ? (a.felder as Roh) : {}
        for (const [feld, roh] of Object.entries(felder)) {
          if (!PEPTID_FELDER.includes(feld)) throw new Error(`Feld ${feld} gibt es im Peptid-Ansatz nicht. Möglich: ${PEPTID_FELDER.join(', ')}.`)
          const w = typeof roh === 'boolean' ? (roh ? 'ja' : 'nein') : text(roh)
          const vorher = text(q[feld])
          if (feld === 'sequenz') {
            const l = leseSequenz(w)
            if (l.unbekannt.length) throw new Error(`Unbekannte Buchstaben in der Sequenz: ${l.unbekannt.join(', ')}. Erlaubt ist der Einbuchstabencode der 20 proteinogenen Aminosäuren; Sonderbausteine kommen danach mit position und baustein.`)
            const neu = mitNeuerSequenz(q, w)
            if (!neu) continue
            for (const [k, v] of Object.entries(neu)) setzeQ(k, v)
          } else if (feld === 'feststoffvolumen') {
            if (!/^(ja|nein|true|false)$/i.test(w)) throw new Error('feststoffvolumen: ja oder nein.')
            setzeQ(feld, /^(ja|true)$/i.test(w))
          } else if (w === '') setzeQ(feld, undefined)
          else if (PEPTID_ZAHLEN.includes(feld)) {
            zahl(feld, w)
            setzeQ(feld, w)
          } else if (PEPTID_STAMM.includes(feld)) {
            if (!/^pur$/i.test(w)) zahl(feld, w)
            setzeQ(feld, /^pur$/i.test(w) ? 'pur' : w)
          } else {
            const erlaubt = PEPTID_LISTEN[feld]
            if (!erlaubt.includes(w)) throw new Error(`${feld}: "${w}" gibt es nicht. Möglich: ${erlaubt.join(', ')}.`)
            const standard = (feld === 'n_terminus' && w === 'frei') || (feld === 'vorlage' && w === 'einzeln') || (feld === 'stellen' && w === '0')
            setzeQ(feld, standard ? undefined : w)
          }
          marke(feld, w !== '')
          bericht.push(`${feld}: "${vorher}" → "${feld === 'sequenz' ? leseSequenz(w).sequenz : w}"`)
        }
        if (a.position !== undefined) {
          const pos = Number(a.position)
          const einheit = einheiten(q).find((x) => x.pos === pos)
          if (!einheit) throw new Error(`Position ${String(a.position)} gibt es nicht (Positionen: ${einheiten(q).map((x) => x.pos).join(', ')}).`)
          const code = einheit.codes[0]
          if (text(a.baustein)) {
            if (einheit.art === 'psi') throw new Error(`An Position ${pos} steht ein Pseudoprolin (${einheit.name}); das löst [Name] in der App auf.`)
            const name = text(a.baustein)
            const bausteine = liste(q.bausteine).filter((b) => Number(b.pos) !== pos)
            let neu: Roh | null
            if (/^standard$/i.test(name)) neu = null
            else {
              const b = bekannterBaustein(name, code)
              if (b) neu = b.art === 'std' ? null : { pos, name: b.name, mw: String(b.mw), art: b.art, von: 'claude' }
              else {
                const mw = text(a.mw)
                if (!mw) throw new Error(`${name} kennt die App nicht. Für einen eigenen Baustein mw vom Analysenzertifikat angeben (g/mol).`)
                zahl('mw', mw)
                neu = { pos, name, mw, art: 'eigen', von: 'claude' }
              }
            }
            const neueListe = neu ? [...bausteine, neu].sort((x, y) => Number(x.pos) - Number(y.pos)) : bausteine
            setzeQ('bausteine', neueListe.length ? neueListe : undefined)
            bericht.push(`Position ${pos}: ${einheit.name} → ${neu ? text(neu.name) : (STANDARD[code]?.name ?? 'Standard')}`)
          }
          if (text(a.doppelt)) {
            const an = text(a.doppelt) === 'ja'
            const d = new Set((Array.isArray(q.doppelt) ? q.doppelt : []).map((x) => Number(x)))
            const vorher = d.has(pos)
            if (an) d.add(pos)
            else d.delete(pos)
            const neu = [...d].sort((x, y) => x - y)
            setzeQ('doppelt', neu.length ? neu : undefined)
            bericht.push(`Position ${pos} Doppelkupplung: ${vorher ? 'ja' : 'nein'} → ${an ? 'ja' : 'nein'}`)
          }
          if (a.bedingungen !== undefined) {
            const rest = liste(q.bedingungen).filter((b) => Number(b.pos) !== pos)
            const vorher = liste(q.bedingungen).find((b) => Number(b.pos) === pos)
            const objekt = a.bedingungen && typeof a.bedingungen === 'object' && !Array.isArray(a.bedingungen) ? (a.bedingungen as Roh) : null
            if (!objekt && !(a.bedingungen === null || /^standard$/i.test(text(a.bedingungen)))) throw new Error('bedingungen: ein Objekt mit Feldern oder "standard".')
            let neu: Roh | null = null
            if (objekt && Object.keys(objekt).length) {
              neu = { pos }
              for (const [k, roh] of Object.entries(objekt)) {
                const w = text(roh)
                if (POSITION_ZAHLEN.includes(k)) {
                  if (w) zahl(k, w)
                } else if (POSITION_LISTEN.includes(k)) {
                  if (w && !PEPTID_LISTEN[k].includes(w)) throw new Error(`${k}: "${w}" gibt es nicht. Möglich: ${PEPTID_LISTEN[k].join(', ')}.`)
                } else throw new Error(`Eigene Bedingungen kennen ${[...POSITION_ZAHLEN, ...POSITION_LISTEN].join(', ')}, nicht ${k}.`)
                if (w) neu[k] = w
              }
              neu.von = 'claude'
            }
            const neueListe = neu ? [...rest, neu].sort((x, y) => Number(x.pos) - Number(y.pos)) : rest
            setzeQ('bedingungen', neueListe.length ? neueListe : undefined)
            const kurz = (b: Roh | null | undefined) =>
              b
                ? Object.entries(b)
                    .filter(([k]) => k !== 'pos' && k !== 'von')
                    .map(([k, v]) => `${k} ${text(v)}`)
                    .join(', ') || 'eigene, ohne Werte'
                : 'Standard'
            bericht.push(`Position ${pos} Bedingungen: ${kurz(vorher)} → ${kurz(neu)}`)
          }
        }
        if (!aenderungen.length) return 'Nichts zu ändern (gleiche Werte oder nichts angegeben).'
        await speichere(e, aenderungen)
        return `${e.ordner}, Ansatz ${text(ansatz.id) || 'A'} geändert: ${bericht.join('; ')}.`
      }
    },
    {
      name: 'beschreibung_ergaenzen',
      beschreibung:
        'Hängt Text an die Beschreibung des Eintrags an (freie Stichpunkte in Markdown, z. B. die Durchführung von einer Folie). Formatierung wie in der App: **fett**, *kursiv*, ~~durchgestrichen~~, <sup>hoch</sup>, <sub>tief</sub>. Vorhandener Text bleibt unverändert.',
      schema: { type: 'object', properties: { ordner: ORDNER, text: { type: 'string' }, ansatz: { type: 'string', description: 'Buchstabe des Ansatzes, wenn die Beschreibung je Ansatz gilt (Standard: jeder Ansatz hat seine eigene, sonst der erste, A). Gilt sie für alle Ansätze (geltung im Kopf), zählt der Buchstabe nicht.' } }, required: ['ordner', 'text'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Die Beschreibung ergänzen')
        const neuTeil = typeof a.text === 'string' ? a.text.replace(/\r\n/g, '\n').trim() : ''
        if (!neuTeil) throw new Error('Der Text fehlt.')
        if (neuTeil.length > 50000) throw new Error('Der Text ist länger als 50000 Zeichen.')
        if (/^##\s+(ansatz|analytik|daten|claude|dateien)\s*$/im.test(neuTeil)) throw new Error('Die Überschriften Ansatz, Analytik, Daten, Claude und Dateien sind feste Bereiche und gehören nicht in die Beschreibung.')
        const ai = a.ansatz && geltungVon(e.felder, 'beschreibung') === 'je' ? ansatzIndex(e, a.ansatz) : 0
        if (ai > 0) {
          const bisher = text(liste(e.felder.ansaetze)[ai].beschreibung)
          await speichere(e, [{ art: 'setze', pfad: ['ansaetze', ai, 'beschreibung'], wert: bisher.trim() ? `${bisher.trimEnd()}\n\n${neuTeil}` : neuTeil }])
          return `Beschreibung von Ansatz ${text(a.ansatz)} in ${e.ordner} ergänzt.`
        }
        const alt = beschreibungAus(e.text)
        const r = await s.speichereBeschreibung(e.ordner, e.stempel, alt, alt.trim() ? `${alt.trimEnd()}\n\n${neuTeil}` : neuTeil)
        if (!r.ok) throw new Error('fehler' in r ? r.fehler : 'Die Beschreibung wurde gerade anderswo geändert. Bitte noch einmal lesen und ergänzen.')
        geaendert(e.ordner)
        return `Beschreibung von ${e.ordner} ergänzt.`
      }
    },
    {
      name: 'beschreibung_aendern',
      beschreibung:
        'Ändert eine Stelle der Beschreibung: alt ist ein Stück Text, das genau einmal in der Beschreibung steht (wörtlich, wie es eintrag_lesen zeigt), neu der Ersatz (leer = Stelle löschen). Der Rest bleibt Zeichen für Zeichen. Formatierung wie in der App. [Name]s Text nur ändern, wenn [Name] das im Gespräch will.',
      schema: { type: 'object', properties: { ordner: ORDNER, alt: { type: 'string' }, neu: { type: 'string' }, ansatz: { type: 'string', description: 'Buchstabe des Ansatzes, wenn die Beschreibung je Ansatz gilt (Standard: jeder Ansatz hat seine eigene, sonst der erste, A). Gilt sie für alle Ansätze (geltung im Kopf), zählt der Buchstabe nicht.' } }, required: ['ordner', 'alt', 'neu'] },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Die Beschreibung ändern')
        const altStueck = typeof a.alt === 'string' ? a.alt.replace(/\r\n/g, '\n') : ''
        const neuStueck = typeof a.neu === 'string' ? a.neu.replace(/\r\n/g, '\n') : ''
        if (!altStueck.trim()) throw new Error('alt fehlt: das Stück Text, das ersetzt werden soll.')
        if (/^##\s+(ansatz|analytik|daten|claude|dateien)\s*$/im.test(neuStueck)) throw new Error('Die Überschriften Ansatz, Analytik, Daten, Claude und Dateien sind feste Bereiche und gehören nicht in die Beschreibung.')
        const ai = a.ansatz && geltungVon(e.felder, 'beschreibung') === 'je' ? ansatzIndex(e, a.ansatz) : 0
        if (ai > 0) {
          const bisher = text(liste(e.felder.ansaetze)[ai].beschreibung).replace(/\r\n/g, '\n')
          const m = bisher.split(altStueck).length - 1
          if (m !== 1) throw new Error(m ? `Das Stück steht ${m}-mal in der Beschreibung von Ansatz ${text(a.ansatz)}; bitte ein längeres, eindeutiges nehmen.` : `Das Stück steht nicht in der Beschreibung von Ansatz ${text(a.ansatz)}. Bitte mit eintrag_lesen neu lesen und das Stück wörtlich nehmen.`)
          const geaendertText = bisher.replace(altStueck, () => neuStueck).replace(/\n{3,}/g, '\n\n')
          await speichere(e, [geaendertText.trim() ? { art: 'setze', pfad: ['ansaetze', ai, 'beschreibung'], wert: geaendertText } : { art: 'entferne', pfad: ['ansaetze', ai, 'beschreibung'] }])
          return neuStueck ? `Beschreibung von Ansatz ${text(a.ansatz)} in ${e.ordner} geändert.` : `Stelle aus der Beschreibung von Ansatz ${text(a.ansatz)} in ${e.ordner} gelöscht.`
        }
        const alt = beschreibungAus(e.text)
        const n = alt.split(altStueck).length - 1
        // häufiger Fehler in der Praxis (Auswertung der Gespräche vom 07.11.2026): das Stück stand in einer Karte unter
        // ## Claude, nicht in der Beschreibung, oder der Nutzer hatte den Satz inzwischen weitergeschrieben
        if (!n && e.text.replace(/\r\n/g, '\n').includes(altStueck)) throw new Error('Das Stück steht nicht in der Beschreibung, sondern weiter unten (z. B. in einer Karte unter ## Claude). Karten ändert dieses Werkzeug nicht; eine Berichtigung als neue Karte schreiben und die alte mit karte_berichtigen als überholt kennzeichnen.')
        if (!n) {
          const anfang = altStueck.trim().slice(0, 40)
          const fast = anfang.length >= 12 && alt.includes(anfang)
          throw new Error(fast ? `Das Stück steht so nicht in der Beschreibung, sein Anfang („${anfang}“) aber schon: der Text dort ist inzwischen anders. Bitte mit eintrag_lesen neu lesen und das Stück wörtlich nehmen.` : 'Das Stück steht so nicht in der Beschreibung (wörtlich, mit denselben Zeichen).')
        }
        if (n !== 1) throw new Error(`Das Stück steht ${n}-mal in der Beschreibung; bitte ein längeres, eindeutiges nehmen.`)
        const neu = alt.replace(altStueck, () => neuStueck).replace(/\n{3,}/g, '\n\n')
        const r = await s.speichereBeschreibung(e.ordner, e.stempel, alt, neu)
        if (!r.ok) throw new Error('fehler' in r ? r.fehler : 'Die Beschreibung wurde gerade anderswo geändert. Bitte noch einmal lesen.')
        geaendert(e.ordner)
        return neuStueck ? `Beschreibung von ${e.ordner} geändert.` : `Stelle aus der Beschreibung von ${e.ordner} gelöscht.`
      }
    },
    {
      name: 'datei_ablegen',
      beschreibung:
        'Kopiert eine Datei (Bild: png, jpg, svg, gif, webp; PDF; Struktur: cdx, cdxml, mol, rxn, ket, sdf) nach Laborbuch\\<ordner>\\Dateien, ohne Vorhandenes zu überschreiben. quelle: absoluter Pfad auf diesem Rechner (z. B. aus einer PowerPoint ausgepackt). name: Dateiname ohne Endung (optional). als_schema: Buchstabe des Ansatzes, wenn die Datei sein Reaktionsschema ist. Für ChemDraw am besten die .cdx als Schema ablegen; die App zeichnet daraus beim ersten Öffnen das Bild. ersetzt: Dateiname eines Bilds unter Dateien (mit Endung), das diese Datei als neue Fassung ersetzt; das alte kommt in den Papierkorb der App, das neue bekommt seinen Namen und behält so Unterschrift, Beschriftungen und Platz unter „Bilder“ (gleiche Endung nötig).',
      schema: {
        type: 'object',
        properties: { ordner: ORDNER, quelle: { type: 'string' }, name: { type: 'string' }, als_schema: ANSATZ, ersetzt: { type: 'string' }, ansatz: { type: 'string', description: 'Buchstabe des Ansatzes, zu dem das Bild gehört (jeder Ansatz zeigt seine eigenen Bilder); ohne Angabe gehört es zum ersten Ansatz' } },
        required: ['ordner', 'quelle']
      },
      ausfuehren: async (a) => {
        const e = await lade(a.ordner)
        // relative Pfade (in der Praxis z. B. „Nextcloud\Claude\…“): vom Laborbuch-Ordner, seinem Oberordner und dem
        // Benutzerordner aus suchen
        const roh = text(a.quelle)
        const quelle = !roh || isAbsolute(roh) ? roh : ([join(vault, roh), join(dirname(vault), roh), join(homedir(), roh)].find((p) => existsSync(p)) ?? roh)
        if (!quelle || !existsSync(quelle)) throw new Error(`${roh} gibt es nicht${roh && !isAbsolute(roh) ? ' (bitte den vollen Pfad angeben, z. B. C:\\…)' : ''}.`)
        if (text(a.ersetzt) && /\.(cdx|cdxml|mol|rxn|ket|sdf)$/i.test(text(a.ersetzt))) {
          throw new Error('ersetzt geht nur für Bilder. Ein Reaktionsschema ersetzt man mit als_schema (neue Datei, die alte bleibt liegen) oder zeichnet es neu mit schema_zeichnen und ersetzen: true.')
        }
        if (text(a.ersetzt)) {
          const r = await s.ersetzeBild(e.ordner, quelle, text(a.ersetzt))
          if ('fehler' in r) throw new Error(r.fehler)
          geaendert(e.ordner)
          return `Ersetzt: ${r.pfad}. Die alte Fassung liegt im Papierkorb: ${r.alt}`
        }
        const r = await s.legeDateiAusPfadAb(e.ordner, quelle, text(a.name) || undefined)
        if ('fehler' in r) throw new Error(r.fehler)
        geaendert(e.ordner)
        if (!text(a.als_schema)) {
          if (text(a.ansatz) && istFormat2(e.felder) && /\.(png|jpe?g|svg|gif|webp)$/i.test(r.pfad)) {
            const neu = await lade(a.ordner)
            const ai = ansatzIndex(neu, a.ansatz)
            const ae = bildZuAnsatz(neu.felder, r.pfad.replace(/^Laborbuch\/[^/]+\//, ''), ai)
            if (ae.length) await speichere(neu, ae)
            return `Abgelegt: ${r.pfad}${ai > 0 ? `, dem Ansatz ${text(a.ansatz)} zugeordnet` : ''}`
          }
          return `Abgelegt: ${r.pfad}`
        }
        if (!istFormat2(e.felder)) return `Abgelegt: ${r.pfad}. Als Schema eintragen geht erst nach der Umstellung auf Format 2.`
        const neu = await lade(a.ordner)
        const ai = ansatzIndex(neu, a.als_schema)
        const rel = r.pfad.replace(/^Laborbuch\/[^/]+\//, '')
        // ChemDraw-Datei (gefunden am 05.11.2026): auch als Feld chemdraw, sonst öffnete „In ChemDraw öffnen“
        // weiter die alte Datei, und ihr Speichern setzte das Schema zurück; dazu das Bild, wie ChemDraw es zeichnet
        if (/\.cdx(ml)?$/i.test(rel)) {
          const bild = await schemaBild(e.ordner, r.pfad)
          await speichere(neu, [
            { art: 'setze', pfad: ['ansaetze', ai, 'schema'], wert: bild ?? rel },
            { art: 'setze', pfad: ['ansaetze', ai, 'chemdraw'], wert: rel }
          ])
          return `Abgelegt: ${r.pfad}, als Reaktionsschema von Ansatz ${text(a.als_schema)} eingetragen${bild ? ` (Bild von ChemDraw: ${bild})` : ''}; „In ChemDraw öffnen“ öffnet diese Datei.`
        }
        await speichere(neu, [{ art: 'setze', pfad: ['ansaetze', ai, 'schema'], wert: rel }])
        return `Abgelegt: ${r.pfad}, als Reaktionsschema von Ansatz ${text(a.als_schema)} eingetragen.`
      }
    },
    {
      name: 'schema_zeichnen',
      beschreibung:
        'Zeichnet ein Reaktionsschema mit ChemDraw im Stil von [Name]s Schemata und trägt es als Schema des Ansatzes ein (ChemDraw-Datei und Bild unter Dateien, „In ChemDraw öffnen“ öffnet es). Statt eine ChemDraw-Datei selbst zu schreiben: Stoffe als SMILES angeben, die App ordnet an. edukte und produkte: Liste von { smiles, beschriftung? } (beschriftung erscheint unter der Struktur, z. B. die Produkt-ID); reagenzien: Strukturen über dem Pfeil (optional, sonst als Text); ueber und unter: Bedingungen über und unter dem Pfeil, je Zeile ein Eintrag; Ziffern hinter Buchstaben werden tiefgestellt (K2CO3, Pd(PPh3)4). Mehrere Stufen in einem Schema: weitere_schritte, je Schritt { reagenzien?, ueber?, unter?, produkte }, jeder geht vom ersten Produkt des vorigen aus; passt alles in eine Zeile, stehen sie nebeneinander, sonst ab dem zweiten untereinander mit senkrechtem Pfeil wie in [Name]s Schemata (anordnung legt es fest); bei mehr als einem Schritt Schrittkreise A, B, … (kreise: false ohne, oder eigene Beschriftungen). anhaengen: true hängt an das vorhandene Schema des Ansatzes an, statt es zu ersetzen: [Name]s Zeichnung bleibt unverändert, edukte ist dann genau der Stoff darin, an den es weitergeht (wird über den InChIKey gefunden), die neuen Schritte kommen senkrecht darunter; ergibt eine neue Datei, die alte bleibt liegen. nur_bild: true zeichnet nur (z. B. für eine Abbildung) und ändert den Eintrag nicht; die Antwort nennt die Dateien. Die Antwort enthält ein Bild des Schemas zum Prüfen. Unter jeder Struktur steht „Molecular Weight“ von ChemDraw (molmasse: false lässt es weg). Aromaten werden mit allen Doppelbindungen gezeichnet. Ein Molekül, das schon in einer früheren ChemDraw-Zeichnung im Laborbuch steht (gleicher InChIKey, also auch gleiche Stereochemie: SMILES mit Stereo angeben, wo es eins gibt), kommt aus [Name]s neuester Zeichnung, so ausgerichtet und abgekürzt wie dort; die Antwort nennt je Stoff die Datei. Vorlage: Laborbuch\\_Vorlagen (die der Angewandten). Hat der Ansatz schon ein Schema, ein neues nur mit ersetzen: true, wenn [Name] eins will; eine weitere Stufe besser mit anhaengen. Die alten Dateien bleiben liegen. Gibt Molmasse, exakte Masse und Summenformel je Stoff zurück (von ChemDraw berechnet). Läuft nur auf einem Rechner mit ChemDraw.',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          ansatz: ANSATZ,
          edukte: { type: 'array', items: STOFF_SMILES },
          reagenzien: { type: 'array', items: STOFF_SMILES },
          produkte: { type: 'array', items: STOFF_SMILES },
          ueber: { type: 'array', items: { type: 'string' }, description: 'Bedingungen über dem Pfeil, je Zeile ein Eintrag, z. B. ["HATU, DIPEA", "DMF"]' },
          unter: { type: 'array', items: { type: 'string' }, description: 'unter dem Pfeil, z. B. ["r.t., 16 h"]' },
          weitere_schritte: {
            type: 'array',
            description: 'weitere Stufen nach der ersten, je { reagenzien?, ueber?, unter?, produkte }; Ausgangsstoff ist das erste Produkt des vorigen Schritts',
            items: {
              type: 'object',
              properties: { reagenzien: { type: 'array', items: STOFF_SMILES }, ueber: { type: 'array', items: { type: 'string' } }, unter: { type: 'array', items: { type: 'string' } }, produkte: { type: 'array', items: STOFF_SMILES } },
              required: ['produkte']
            }
          },
          anordnung: { type: 'string', enum: ['automatisch', 'waagerecht', 'untereinander'], description: 'ab dem zweiten Schritt; Standard automatisch' },
          kreise: { description: 'Schrittkreise: false ohne, true immer, oder eigene Beschriftungen je Schritt wie ["B", "C"]' },
          anhaengen: { type: 'boolean', description: 'an das vorhandene Schema anhängen, [Name]s Zeichnung bleibt' },
          nur_bild: { type: 'boolean', description: 'nur zeichnen, nichts im Eintrag ändern' },
          molmasse: { type: 'boolean', description: 'Molecular Weight unter den Strukturen (Standard ja)' },
          ersetzen: { type: 'boolean', description: 'ein vorhandenes Schema durch das neue ersetzen (nur auf [Name]s Wunsch)' }
        },
        required: ['ordner', 'edukte', 'produkte']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Ein Schema zeichnen')
        const ai = ansatzIndex(e, a.ansatz)
        const ansatz = liste(e.felder.ansaetze)[ai]
        const id = text(ansatz.id) || 'A'
        const vorhanden = text(ansatz.schema)
        const nurBild = a.nur_bild === true
        const anhaengen = a.anhaengen === true && !nurBild
        if (vorhanden && !nurBild && !anhaengen && a.ersetzen !== true)
          throw new Error(`Ansatz ${id} hat schon ein Schema (${vorhanden}). Eine weitere Stufe mit anhaengen: true ([Name]s Zeichnung bleibt); ein ganz neues nur, wenn [Name] das will: dann mit ersetzen: true (die alten Dateien bleiben liegen).`)
        // beim Anhängen: das vorhandene Schema als ChemDraw-Datei
        let anhang: { datei: string } | undefined
        if (anhaengen) {
          const cd = text(ansatz.chemdraw) || (/\.cdxm?l?$/i.test(vorhanden) ? vorhanden : '')
          if (!vorhanden && !cd) throw new Error(`Ansatz ${id} hat noch kein Schema zum Anhängen; ohne anhaengen zeichnen.`)
          if (!/\.cdx$/i.test(cd)) throw new Error(`Das Schema von Ansatz ${id} (${vorhanden || cd}) ist keine ChemDraw-Datei (.cdx), daran lässt sich nicht anhängen. Dann ganz neu zeichnen, mit ersetzen: true, wenn [Name] das will.`)
          const datei = join(vault, 'Laborbuch', e.ordner, ...cd.split('/'))
          if (!existsSync(datei)) throw new Error(`Die ChemDraw-Datei des Schemas fehlt: ${cd}`)
          anhang = { datei }
        }
        const stoffe = (v: unknown, was: string, muss: boolean): SchemaStoff[] => {
          const l = liste(v).map((x) => ({ smiles: text(x.smiles), ...(text(x.beschriftung) ? { beschriftung: text(x.beschriftung) } : {}) }))
          if (l.some((x) => !x.smiles || x.smiles.length > 2000 || /\s/.test(x.smiles))) throw new Error(`${was}: jede Struktur braucht eine SMILES ohne Leerzeichen.`)
          if (muss && !l.length) throw new Error(`${was}: mindestens eine Struktur.`)
          if (l.length > 6) throw new Error(`${was}: höchstens 6 Strukturen.`)
          return l
        }
        const zeilen = (v: unknown) => zeilenAus(v as string | string[] | undefined).slice(0, 8).map((z) => z.slice(0, 120))
        const weitere = liste(a.weitere_schritte)
        if (weitere.length > 7) throw new Error('weitere_schritte: höchstens 7 (acht Stufen in einem Schema).')
        const kreise = a.kreise === true || a.kreise === false ? a.kreise : Array.isArray(a.kreise) ? (a.kreise as unknown[]).map((x) => text(x)) : undefined
        const anordnung: 'automatisch' | 'waagerecht' | 'untereinander' = text(a.anordnung) === 'waagerecht' || text(a.anordnung) === 'untereinander' ? (text(a.anordnung) as 'waagerecht' | 'untereinander') : 'automatisch'
        if (anhaengen && stoffe(a.edukte, 'edukte', true).length !== 1) throw new Error('Beim Anhängen genau einen Stoff als edukte: den im vorhandenen Schema, an den die neue Stufe kommt.')
        const eingabe = {
          edukte: stoffe(a.edukte, 'edukte', true),
          produkte: stoffe(a.produkte, 'produkte', true),
          reagenzien: stoffe(a.reagenzien, 'reagenzien', false),
          ueber: zeilen(a.ueber),
          unter: zeilen(a.unter),
          weitere: weitere.map((w, k) => ({ reagenzien: stoffe(w.reagenzien, `weitere_schritte ${k + 1}, reagenzien`, false), ueber: zeilen(w.ueber), unter: zeilen(w.unter), produkte: stoffe(w.produkte, `weitere_schritte ${k + 1}, produkte`, true) })),
          anordnung,
          ...(kreise !== undefined ? { kreise } : {}),
          molmasse: a.molmasse !== false
        }
        // Moleküle, die schon in einer früheren ChemDraw-Zeichnung stehen (gleicher InChIKey), kommen so ausgerichtet
        // wie dort (Rückmeldung vom 08.11.2026: „Erst das genau gleiche Molekül.“); gesucht höchstens 25 s, der Rest der Suche
        // läuft danach weiter und ist beim nächsten Schema fertig. Beim Anhängen steht der erste Stoff schon im Schema.
        const stoffeAlle: SchemaStoff[] = [...(anhaengen ? [] : eingabe.edukte), ...eingabe.reagenzien, ...eingabe.produkte, ...eingabe.weitere.flatMap((w) => [...w.reagenzien, ...w.produkte])]
        const hinweiseVorbild = await vorbilderSuchen(vault, stoffeAlle)
        const r = await zeichneSchema(eingabe, s.chemdrawVorlage(), { schluessel: (x) => inchiSchluessel(x), festerSchluessel: (x) => inchiSchluessel(x, true) }, anhang)
        const imLaborbuch = (p: string) => p.replace(/\\/g, '/').replace(/^.*\/Laborbuch\//, '')
        const mehrere = eingabe.weitere.length > 0
        const zeilenStoffe = r.stoffe.map(
          (x) =>
            `- ${mehrere ? `Schritt ${x.schritt}, ` : ''}${x.rolle}: ${x.smiles} · ${x.formel} · ${mwText(x.mw).replace('Molecular Weight: ', 'M = ')} g/mol · exakte Masse ${x.exakt.toFixed(4)}` +
            (x.imSchema
              ? ' · stand schon im Schema, dort angehängt'
              : x.vorbild
                ? ` · ausgerichtet wie in ${imLaborbuch(x.vorbild)}${x.tautomer ? ' (dort als anderes Tautomer oder mit anderer Bindung zum Metall gezeichnet; so übernommen)' : ''}`
                : x.wieVorstufe
                  ? ` · ausgerichtet wie sein Ausgangsstoff im Schema (${x.wieVorstufe} gemeinsame Atome)`
                  : x.ohneVorbild ? ` · neu angeordnet (frühere Zeichnung nicht übernommen: ${x.ohneVorbild})` : ' · neu angeordnet (in keiner früheren Zeichnung gefunden)')
        )
        const bild = r.png ? { base64: r.png.toString('base64'), typ: 'image/png' } : undefined
        if (nurBild) {
          // für Abbildungen: Dateien in einen eigenen Ordner unter Temp, der bleibt; am Eintrag ändert sich nichts
          const aus = join(tmpdir(), 'laborbuch-schema-bild', `${e.ordner}-${id}-${Date.now().toString(36)}`)
          await mkdir(aus, { recursive: true })
          await writeFile(join(aus, 'Schema.cdx'), r.cdx)
          await writeFile(join(aus, 'Schema.svg'), r.svg)
          if (r.png) await writeFile(join(aus, 'Schema.png'), r.png)
          const antwort = [`Nur gezeichnet, der Eintrag ist unverändert. Dateien: ${join(aus, 'Schema.cdx')}, ${join(aus, 'Schema.svg')}${r.png ? `, ${join(aus, 'Schema.png')}` : ''}.`, 'Von ChemDraw berechnet:', ...zeilenStoffe, ...hinweiseVorbild].join('\n')
          return bild ? { text: antwort, bild } : antwort
        }
        const tmp = await mkdtemp(join(tmpdir(), 'laborbuch-schema-'))
        try {
          const stamm = `${e.ordner}-${id}_Schema`
          await writeFile(join(tmp, `${stamm}.cdx`), r.cdx)
          const cdx = await s.legeDateiAusPfadAb(e.ordner, join(tmp, `${stamm}.cdx`), stamm)
          if ('fehler' in cdx) throw new Error(cdx.fehler)
          const name = cdx.pfad.split('/').pop()!.replace(/\.cdx$/i, '')
          await writeFile(join(tmp, `${name}.svg`), r.svg)
          const svg = await s.legeDateiAusPfadAb(e.ordner, join(tmp, `${name}.svg`), name)
          if ('fehler' in svg) throw new Error(svg.fehler)
          const rel = (p: string) => p.replace(/^Laborbuch\/[^/]+\//, '')
          const neu = await lade(a.ordner)
          // markiert: von Claude eingetragen (herkunft) und die Datei in claude_gezeichnet (die Liste nennt die Datei, so
          // nimmt die Suche nach Vorbildern Zeichnungen des Nutzers zuerst, auch wenn das Feld später eine andere Datei bekommt)
          const bisher = (Array.isArray(liste(neu.felder.ansaetze)[ai]?.claude_gezeichnet) ? (liste(neu.felder.ansaetze)[ai].claude_gezeichnet as unknown[]) : []).map((x) => text(x)).filter(Boolean)
          await speichere(neu, [
            { art: 'setze', pfad: ['ansaetze', ai, 'schema'], wert: rel(svg.pfad) },
            { art: 'setze', pfad: ['ansaetze', ai, 'chemdraw'], wert: rel(cdx.pfad) },
            { art: 'setze', pfad: ['ansaetze', ai, 'herkunft', 'schema'], wert: 'claude' },
            { art: 'setze', pfad: ['ansaetze', ai, 'herkunft', 'chemdraw'], wert: 'claude' },
            { art: 'setze', pfad: ['ansaetze', ai, 'claude_gezeichnet'], wert: [...new Set([...bisher, rel(cdx.pfad)])] }
          ])
          const antwort = [
            `Schema von Ansatz ${id} ${anhaengen ? 'um ' + (eingabe.weitere.length + 1) + ' Schritt(e) ergänzt' : 'gezeichnet'}: ${cdx.pfad} (Bild ${svg.pfad})${vorhanden ? `; vorher ${vorhanden}, die alten Dateien bleiben liegen${anhaengen ? ', die Zeichnung daraus steht unverändert im neuen Schema' : ''}` : ''}. Das Bild unten ist das Schema, wie es im Eintrag steht.`,
            'Von ChemDraw berechnet:',
            ...zeilenStoffe,
            ...hinweiseVorbild
          ].join('\n')
          return bild ? { text: antwort, bild } : antwort
        } finally {
          await rm(tmp, { recursive: true, force: true })
        }
      }
    },
    {
      name: 'baustein_setzen',
      beschreibung:
        'Setzt einen ganzen Baustein eines Eintrags (Einträge aus Bausteinen, z. B. Biologie). feld und wert: material = Liste { name, wert }; ablauf = Liste { zeit, schritt } (Zeit wie „08:30“ oder „+24 h“); loesungen = Liste { name, c1, c2, v_mL } (c1 Stammlösung, c2 Ziel, gleiche Einheit; die App rechnet V₁); verduennung = { start, einheit, faktor, stufen, volumen_uL, stamm } oder null (volumen_uL je Stufe, stamm = Konzentration der Stammlösung; nicht genannt → bleiben wie im Eintrag); platte = { format: 96|384, proben: Liste { name }, wells: { "A1": Index der Probe, … }, info: { "A1": { c, einheit, rep, notiz }, … } } (info = Angaben je Well; nicht mitgeschickt → die vorhandenen bleiben; herkunft: "reihe" heißt, c ist aus der Verdünnungsreihe gerechnet); stoppuhr = { start, ende, marken: Liste { zeit, text } } oder null (vorher bei einer Marke, startVorher, endeVorher: die aufgezeichnete Uhrzeit einer von Hand geänderten Zeit; beim Ändern unverändert mitschicken; Uhrzeiten als ISO mit Zeitzone wie 2026-11-08T10:15:03+01:00; ende nur, wenn angehalten, ende: null lässt sie weiterlaufen; beendet: true markiert ende als Reaktionsende; nicht genannte Teile bleiben wie im Eintrag, marken: [] löscht alle Zeitstempel; die Zeit seit dem Start rechnet die App); bausteine = Liste der Bausteine in ihrer Reihenfolge (schema, stoffe oder stufen oder stufenkarte, material, ablauf, stoppuhr, platte, beschreibung, bilder, daten, literatur; stoffe ist die Stofftabelle mit den Produkten, „produkte“ gibt es seit 07.11.2026 nicht mehr als eigenen Baustein; stufen ist die Tabelle mit Beschreibung: dieselben Stoffe und Produkte je Stufe, der Text jeder Stufe als eigene Karte; stufenkarte ebenso, aber Tabelle, Text und Produkte einer Stufe in einer Karte; beide statt stoffe). Ersetzt den ganzen Baustein; vorher mit eintrag_lesen lesen, [Name]s Werte nur auf Wunsch ändern.',
      schema: {
        type: 'object',
        properties: { ordner: ORDNER, feld: { type: 'string', enum: ['material', 'ablauf', 'loesungen', 'verduennung', 'platte', 'stoppuhr', 'bausteine'] }, wert: {} },
        required: ['ordner', 'feld', 'wert']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Bausteine setzen')
        const feld = text(a.feld)
        const kurz = (v: unknown, n = 200) => text(v).slice(0, n)
        let wert: unknown
        if (feld === 'material') wert = liste(a.wert).slice(0, 60).map((z) => ({ name: kurz(z.name, 60), wert: kurz(z.wert) }))
        else if (feld === 'ablauf') wert = liste(a.wert).slice(0, 200).map((z) => ({ zeit: kurz(z.zeit, 40), schritt: kurz(z.schritt, 400) }))
        else if (feld === 'loesungen') wert = liste(a.wert).slice(0, 60).map((z) => ({ name: kurz(z.name, 80), c1: kurz(z.c1, 20), c2: kurz(z.c2, 20), v_mL: kurz(z.v_mL, 20) }))
        else if (feld === 'verduennung') {
          const v = a.wert && typeof a.wert === 'object' ? (a.wert as Roh) : null
          // Volumen und Stammlösung: nicht genannt → wie bisher im Eintrag (nichts still verwerfen)
          const alt = e.felder.verduennung && typeof e.felder.verduennung === 'object' ? (e.felder.verduennung as Roh) : {}
          const dazu = (k: string, n: number) => {
            const x = v && k in v ? v[k] : alt[k]
            return text(x) ? { [k]: kurz(x, n) } : {}
          }
          wert = v ? { start: kurz(v.start, 20), einheit: kurz(v.einheit, 12), faktor: kurz(v.faktor, 12), stufen: kurz(v.stufen, 4), ...dazu('volumen_uL', 12), ...dazu('stamm', 20) } : null
        } else if (feld === 'platte') {
          const p = a.wert && typeof a.wert === 'object' ? (a.wert as Roh) : {}
          const format = p.format === 384 || p.format === '384' ? 384 : 96
          const proben = liste(p.proben).slice(0, 48).map((x) => ({ name: kurz(x.name, 60) }))
          const { zeilen, spalten } = PLATTEN[format]
          const wellName = (k: string): string | null => {
            const m = /^([A-Z])(\d{1,2})$/.exec(k.trim().toUpperCase())
            return m && m[1].charCodeAt(0) - 65 < zeilen && Number(m[2]) >= 1 && Number(m[2]) <= spalten ? `${m[1]}${Number(m[2])}` : null
          }
          const wells: Record<string, number> = {}
          for (const [k, v] of Object.entries(p.wells && typeof p.wells === 'object' ? (p.wells as Roh) : {})) {
            const w = wellName(k)
            const i = Number(v)
            if (w && Number.isInteger(i) && i >= 0 && i < proben.length) wells[w] = i
          }
          // Angaben je Well (Konzentration, Einheit, Replikat, Notiz); nicht mitgeschickt → die vorhandenen bleiben
          const altePlatte = e.felder.platte && typeof e.felder.platte === 'object' ? (e.felder.platte as Roh) : {}
          const infoRoh = p.info && typeof p.info === 'object' ? (p.info as Roh) : altePlatte.info && typeof altePlatte.info === 'object' ? (altePlatte.info as Roh) : {}
          const info: Record<string, Roh> = {}
          for (const [k, v] of Object.entries(infoRoh)) {
            const w = wellName(k)
            if (!w || !v || typeof v !== 'object') continue
            const x = v as Roh
            const rep = Number(x.rep)
            const eintrag: Roh = {
              ...(text(x.c) ? { c: kurz(x.c, 20) } : {}),
              ...(text(x.einheit) ? { einheit: kurz(x.einheit, 12) } : {}),
              ...(Number.isInteger(rep) && rep >= 1 && rep <= 99 ? { rep } : {}),
              ...(text(x.notiz) ? { notiz: kurz(x.notiz, 200) } : {}),
              ...(x.herkunft === 'reihe' && text(x.c) ? { herkunft: 'reihe' } : {})
            }
            if (Object.keys(eintrag).length) info[w] = eintrag
          }
          wert = { format, proben, wells, ...(Object.keys(info).length ? { info } : {}) }
        } else if (feld === 'stoppuhr') {
          // nicht genannte Teile bleiben wie im Eintrag (wie bei verduennung und platte.info); ende: null hebt das
          // Anhalten auf, marken: [] löscht alle Zeitstempel (Prüfung vom 08.11.2026)
          if (a.wert === null) wert = null
          else {
            const roh = a.wert && typeof a.wert === 'object' && !Array.isArray(a.wert) ? (a.wert as Roh) : {}
            const alt = e.felder.stoppuhr && typeof e.felder.stoppuhr === 'object' && !Array.isArray(e.felder.stoppuhr) ? (e.felder.stoppuhr as Roh) : {}
            const zeitOk = (x: unknown) => typeof x === 'string' && MIT_ZEITZONE.test(x) && Number.isFinite(Date.parse(x))
            const start = 'start' in roh ? roh.start : alt.start
            if (!zeitOk(start)) throw new Error('stoppuhr: start als Uhrzeit mit Zeitzone, z. B. 2026-11-08T10:15:03+01:00.')
            const ende = 'ende' in roh ? roh.ende : alt.ende
            if (ende !== undefined && ende !== null && !zeitOk(ende)) throw new Error('stoppuhr: ende als Uhrzeit mit Zeitzone, null (läuft wieder) oder weglassen (bleibt).')
            let marken: unknown = alt.marken ?? []
            if ('marken' in roh) {
              if (!Array.isArray(roh.marken)) throw new Error('stoppuhr: marken als Liste { zeit, text }.')
              if (roh.marken.length > 500) throw new Error('stoppuhr: höchstens 500 Zeitstempel.')
              marken = roh.marken.map((m) => {
                const x = m && typeof m === 'object' ? (m as Roh) : {}
                if (!zeitOk(x.zeit)) throw new Error('stoppuhr: jede Marke braucht zeit als Uhrzeit mit Zeitzone.')
                const tx = text(x.text)
                if (tx.length > 500) throw new Error('stoppuhr: Text eines Zeitstempels höchstens 500 Zeichen.')
                // vorher: aufgezeichnete Uhrzeit eines von Hand geänderten Zeitstempels (seit 13.11.2026), bleibt mit
                return { zeit: x.zeit, text: tx, ...(zeitOk(x.vorher) ? { vorher: x.vorher } : {}) }
              })
            }
            // beendet (Reaktionsende, seit 13.11.2026) und name bleiben, beendet nur mit ende; startVorher und endeVorher
            // (aufgezeichnete Uhrzeit bei von Hand geändertem Start oder Ende) bleiben, solange es Start und Ende gibt
            const beendet = 'beendet' in roh ? roh.beendet === true : alt.beendet === true
            const vorher = (f: 'startVorher' | 'endeVorher') => {
              const w = f in roh ? roh[f] : alt[f]
              return zeitOk(w) ? { [f]: w } : {}
            }
            const mitEnde = ende !== undefined && ende !== null
            wert = { ...(typeof alt.name === 'string' && alt.name ? { name: alt.name } : {}), start, ...vorher('startVorher'), ...(mitEnde ? { ende, ...vorher('endeVorher'), ...(beendet ? { beendet: true } : {}) } : {}), marken }
          }
        } else if (feld === 'bausteine') {
          wert = bereinigt(a.wert, e.felder.synthese === 'peptid')
          if (!(wert as unknown[]).length) throw new Error('bausteine: mindestens ein bekannter Baustein.')
        } else throw new Error('feld: material, ablauf, loesungen, verduennung, platte, stoppuhr oder bausteine.')
        await speichere(e, [wert === null ? { art: 'entferne', pfad: [feld] } : { art: 'setze', pfad: [feld], wert }])
        return `${feld} von ${e.ordner} gesetzt.`
      }
    },
    {
      name: 'karte_schreiben',
      beschreibung: `Schreibt eine Karte unter ## Claude in den Eintrag: Überschrift, darunter Art, Datum und Herkunft, dann der Text (Markdown ohne Überschriften). Arten: ${KARTEN_ARTEN.join(', ')}. Herkunft kurz, z. B. "berechnet aus der Einwaage" oder "aus dem NMR vom 15.10.". Geht auch bei Einträgen im alten Format.`,
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          titel: { type: 'string' },
          art: { type: 'string', enum: KARTEN_ARTEN },
          herkunft: { type: 'string' },
          text: { type: 'string' }
        },
        required: ['ordner', 'titel', 'art', 'herkunft', 'text']
      },
      ausfuehren: async (a) => {
        const e = await lade(a.ordner)
        const karte = { titel: text(a.titel), art: text(a.art), datum: heute(), herkunft: text(a.herkunft), text: typeof a.text === 'string' ? a.text : '' }
        const f = pruefeKarte(karte)
        if (f) throw new Error(f)
        const r = await s.karteSchreiben(e.ordner, karteText(karte))
        if ('fehler' in r) throw new Error(r.fehler)
        geaendert(e.ordner)
        return `Karte "${karte.titel}" unter ## Claude in ${e.ordner} geschrieben.`
      }
    },
    {
      name: 'karte_berichtigen',
      beschreibung:
        'Kennzeichnet eine Karte unter ## Claude als überholt: unter ihrer Überschrift steht danach fett „Überholt (Datum): Grund“, der alte Wortlaut bleibt stehen. Dafür, wenn eine Aussage einer deiner Karten nicht mehr stimmt (eigener Fehler, neue Messung, [Name]s Einwand). Die richtige Aussage schreibst du als neue Karte mit karte_schreiben und nennst deren Titel im grund, z. B. „Pool ist Bis-Boc, siehe Karte Korrektur: Pool F19–F50“. titel wörtlich wie in eintrag_lesen (teil karten); gibt es mehrere Karten mit demselben Titel, ist die letzte gemeint. Karten löschen kann nur [Name] in der App.',
      schema: { type: 'object', properties: { ordner: ORDNER, titel: { type: 'string' }, grund: { type: 'string', description: 'ein Satz: was nicht stimmt und wo das Richtige steht' } }, required: ['ordner', 'titel', 'grund'] },
      ausfuehren: async (a) => {
        const e = await lade(a.ordner)
        const titel = text(a.titel).trim()
        const grund = text(a.grund).replace(/\s+/g, ' ').trim()
        if (!titel) throw new Error('Der Titel der Karte fehlt.')
        if (!grund || grund.length > 400) throw new Error('grund fehlt oder ist länger als 400 Zeichen: ein Satz, was nicht stimmt und wo das Richtige steht.')
        const [j, m, t2] = heute().split('-')
        const r = await s.karteBerichtigen(e.ordner, titel, `**Überholt (${t2}.${m}.${j}):** ${grund}`)
        if ('fehler' in r) throw new Error(r.fehler)
        geaendert(e.ordner)
        return `Karte "${titel}" in ${e.ordner} als überholt gekennzeichnet; der alte Wortlaut steht weiter da.`
      }
    },
    {
      name: 'gedaechtnis_suchen',
      beschreibung:
        'Sucht im ganzen Gedächtnis: in allen Einträgen des Laborbuchs (Kopf, Stoffe, Produkte, Text) und in den Notizen unter Nextcloud\\Claude (Projektseiten, Fachdateien, Regeln, Gemeinsam). begriffe sind Alternativen: gib jeden Stoff mit allen Namen an (Trivialname, IUPAC, englisch, Abkürzung, z. B. ["Hünig-Base", "DIPEA", "N,N-Diisopropylethylamin"]); innerhalb eines Begriffs müssen alle Wörter vorkommen. Liefert Fundstellen mit einer Zeile Text; ganze Notizen danach nur lesen, wenn nötig.',
      schema: {
        type: 'object',
        properties: {
          begriffe: { type: 'array', items: { type: 'string' }, description: 'Alternativen, höchstens 12' },
          bereich: { type: 'string', enum: ['alles', 'laborbuch', 'notizen'], description: 'Standard alles' },
          hoechstens: { type: 'number', description: 'Treffer je Bereich, Standard 20' }
        },
        required: ['begriffe']
      },
      ausfuehren: async (a) => {
        const begriffe = Array.isArray(a.begriffe) ? a.begriffe.map(text).filter(Boolean) : text(a.begriffe) ? [text(a.begriffe)] : []
        if (!begriffe.length) throw new Error('begriffe fehlt.')
        const bereich = a.bereich === 'laborbuch' || a.bereich === 'notizen' ? a.bereich : 'alles'
        return trefferText(sucheGedaechtnis(vault, begriffe, { bereich, hoechstens: Number(a.hoechstens) || undefined }))
      }
    },
    {
      name: 'notiz_lesen',
      beschreibung:
        'Liest eine Notiz aus dem Gedächtnis (Pfad ab Nextcloud\\Claude, z. B. INDEX.md oder eine Fundstelle aus gedaechtnis_suchen), ganz oder ab Zeile von bis Zeile bis. Lange Notizen abschnittsweise lesen.',
      schema: {
        type: 'object',
        properties: { datei: { type: 'string' }, von: { type: 'number', description: 'erste Zeile, ab 1' }, bis: { type: 'number', description: 'letzte Zeile' } },
        required: ['datei']
      },
      ausfuehren: async (a) => leseNotiz(vault, text(a.datei), Number(a.von) || undefined, Number(a.bis) || undefined)
    },
    {
      name: 'anleitung_lesen',
      beschreibung:
        'Liest den Abschnitt „Ausführlich“ der Anleitung, die mit der Laborbuch-App kommt (Oberflächen, Tabelle und Ansätze, Beschreibung, Schema, Bilder und Daten, Übertragen alter Unterlagen, Gedächtnis, Peptide). Der Kern der Anleitung steht schon in deinen Anweisungen. Lies den Abschnitt, bevor du zum ersten Mal mehr als eine Kleinigkeit einträgst.',
      schema: { type: 'object', properties: {} },
      ausfuehren: async () => {
        const w = appWissen()
        return w.datei ? `Anleitung_fuer_Claude.md, Abschnitt „Ausführlich“:\n\n${w.ausfuehrlich}` : w.ausfuehrlich
      }
    },
    {
      name: 'gedaechtnis_eintragen',
      beschreibung:
        'Schreibt, was du gelernt hast (Ergebnis, Lehre, Entscheidung, offene Frage), in eine Notiz unter Nextcloud\\Claude, mit Datum und Herkunft darunter. datei: Pfad ab Nextcloud\\Claude, z. B. "Gemeinsam/Methoden.md" oder "Projekt/AKTUELL.md"; eine neue Notiz nur, wenn es für das Thema keine gibt, und nur in einem vorhandenen Ordner. abschnitt: Überschrift, an deren Ende der Text kommt (sonst ans Ende der Notiz). herkunft: gemessen, berechnet, vermutet oder entschieden, und woher (z. B. "gemessen, aus ST201"). eintrag: Ordner des Laborbucheintrags, um den es geht; dann steht der Verweis in beide Richtungen. Zahlen aus dem Laborbuch nicht abschreiben, sondern mit [[STxxx]] verweisen. Ins Laborbuch selbst nicht hiermit, sondern mit den Laborbuch-Werkzeugen.',
      schema: {
        type: 'object',
        properties: {
          datei: { type: 'string' },
          text: { type: 'string', description: 'Markdown, kurz, ganze Sätze' },
          herkunft: { type: 'string' },
          abschnitt: { type: 'string' },
          eintrag: ORDNER
        },
        required: ['datei', 'text', 'herkunft']
      },
      ausfuehren: async (a) =>
        trageInsGedaechtnis(vault, { datei: text(a.datei), text: typeof a.text === 'string' ? a.text : '', herkunft: text(a.herkunft), abschnitt: text(a.abschnitt) || undefined, eintrag: text(a.eintrag) || undefined }, geaendert)
    },
    {
      name: 'gedaechtnis_korrigieren',
      beschreibung:
        'Korrigiert eine Stelle in einer Notiz unter Nextcloud\\Claude, die nicht mehr stimmt oder zu fest formuliert ist. alt: die Stelle wörtlich, genau einmal in der Notiz; neu: der Ersatz (leer = streichen); grund: warum (z. B. "Hypothese, nicht belegt" oder "widerlegt durch ST205"). Der alte Wortlaut bleibt mit Datum und Grund unter dem Absatz sichtbar.',
      schema: {
        type: 'object',
        properties: { datei: { type: 'string' }, alt: { type: 'string' }, neu: { type: 'string' }, grund: { type: 'string' } },
        required: ['datei', 'alt', 'neu', 'grund']
      },
      ausfuehren: async (a) =>
        aendereImGedaechtnis(vault, { datei: text(a.datei), alt: typeof a.alt === 'string' ? a.alt : '', neu: typeof a.neu === 'string' ? a.neu : '', grund: text(a.grund) })
    },
    {
      name: 'konfliktkopie_erledigt',
      beschreibung:
        'Legt eine Konfliktkopie der Nextcloud beiseite (verschiebt sie nach _Werkzeuge/Konfliktkopien_erledigt, nichts wird gelöscht), nachdem du ihren Inhalt in die eigentliche Notiz übernommen hast. Konfliktkopien entstehen, wenn zwei Geräte dieselbe Notiz geändert haben; gedaechtnis_suchen und gedaechtnis_eintragen melden sie. datei: Pfad der Konfliktkopie ab Nextcloud\\Claude.',
      schema: { type: 'object', properties: { datei: { type: 'string' } }, required: ['datei'] },
      ausfuehren: async (a) => konfliktkopieErledigt(vault, text(a.datei))
    },
    {
      name: 'rohdaten_suchen',
      beschreibung: 'Sucht Rohdaten zur Nummer in den Ordnern NMR und MS Data der Nextcloud (gleiche Regel wie die App). Gibt Pfade ab dem Nextcloud-Hauptordner zurück, die neuesten zuerst, mit Datum und Uhrzeit der letzten Änderung (Ortszeit). Damit siehst du ohne ls, ob eine angekündigte Messung schon da ist.',
      schema: {
        type: 'object',
        properties: {
          nr: { type: 'string', description: 'z. B. ST201' },
          weitere: { type: 'array', items: { type: 'string' }, description: 'weitere Nummern desselben Stoffs, unter denen Messungen liegen können, z. B. ["VB301"] (Verbindungsnummer, Produkt-ID)' }
        },
        required: ['nr']
      },
      ausfuehren: async (a) => {
        // weitere: auch unter anderen Nummern des Stoffs suchen (Auswertung der Chats vom 19.11.2026, Fund D 1 und 3: das HRMS lag unter der SET-Nummer)
        const weitere = (Array.isArray(a.weitere) ? a.weitere : []).map((x) => text(x).trim()).filter(Boolean).slice(0, 10)
        const r = sucheRohdaten(rohdatenOrte(vault), weitere.length ? [text(a.nr), ...weitere] : text(a.nr))
        const ortszeit = (iso: string) => {
          const d = new Date(iso)
          if (!iso || Number.isNaN(d.getTime())) return ''
          const z = (n: number) => String(n).padStart(2, '0')
          return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`
        }
        const zeilen = [...r.funde].sort((x, y) => y.geaendert.localeCompare(x.geaendert)).map((f) => `${f.pfad}${f.istOrdner ? '/' : ''}\t${ortszeit(f.geaendert)}`)
        return [...zeilen, ...r.hinweise].join('\n') || 'Nichts gefunden.'
      }
    },
    {
      // seit 0.99.0 (Auswertung der Chats vom 19.11.2026: der Bestand ließ sich nur mit eigenen Skripten auf den
      // Excel-Listen prüfen, ein Zug dauerte deshalb über 8 min)
      name: 'bestand_suchen',
      beschreibung:
        'Sucht im Chemikalienbestand (die Bestandslisten aus der Einrichtung, Excel oder CSV; nur lesen): je Begriff die passenden Flaschen mit Name, CAS, Summenformel, Lagerort, Menge, Reinheit und Hersteller. Begriffe: alle Namen eines Stoffs (Trivialname, IUPAC-Name, englisch, Abkürzung) und die CAS-Nummer; verglichen wird ohne Groß- und Kleinschreibung, Teilwörter zählen. Vor einem Vorschlag für Reagenzien nachsehen, was da ist. Ob eine Flasche noch voll ist, steht nicht in den Listen.',
      schema: {
        type: 'object',
        properties: { begriffe: { type: 'array', items: { type: 'string' }, description: 'z. B. ["Natriumhydrid", "sodium hydride", "NaH", "7646-69-7"]' } },
        required: ['begriffe']
      },
      ausfuehren: async (a) => {
        const begriffe = (Array.isArray(a.begriffe) ? a.begriffe : [a.begriffe])
          .map((x) => text(x).trim())
          .filter((x) => x.length >= 2)
          .slice(0, 20)
        if (!begriffe.length) return 'Bitte mindestens einen Begriff angeben (Name oder CAS-Nummer, mindestens zwei Zeichen).'
        const k = ladeKataster(rohdatenOrte(vault).wurzel, aktuelleZuordnung())
        if (!k) return 'Keine Bestandsliste gefunden. [Name] kann in der Einrichtung unter „Bestandslisten“ eine Excel- oder CSV-Liste hinzufügen.'
        const zeilen: string[] = []
        for (const b of begriffe) {
          const treffer = sucheImBestand(k.stoffe, b)
          zeilen.push(`${b}: ${treffer.length ? (treffer.length === 1 ? '1 Treffer' : `${treffer.length} Treffer`) : 'nicht in den Listen'}`)
          for (const s of treffer.slice(0, 15))
            zeilen.push(`- ${s.name}${s.cas ? ` (CAS ${s.cas})` : ''}${s.formel ? `, ${s.formel}` : ''} · ${s.ort}${s.menge ? ` · ${s.menge}` : ''}${s.reinheit ? ` · ${s.reinheit}` : ''}${s.hersteller ? ` · ${s.hersteller}` : ''}`)
          if (treffer.length > 15) zeilen.push(`  … und ${treffer.length - 15} weitere; genauer suchen.`)
        }
        if (k.fehler.length) zeilen.push(`Nicht lesbar (gerade geöffnet?): ${k.fehler.join('; ')}`)
        zeilen.push(`Gelesen: ${k.dateien.length === 1 ? '1 Liste' : `${k.dateien.length} Listen`}, ${k.stoffe.length} Flaschen.`)
        return zeilen.join('\n')
      }
    },
    {
      name: 'auf_rohdaten_warten',
      beschreibung:
        'Wartet auf eine angekündigte Messung, statt in der Shell zu warten: Die Laborbuch-App sieht alle Minute in den Rohdatenordnern nach, und sobald etwas Neues zu diesem Eintrag fertig da liegt (zwei Minuten unverändert), schreibt sie in den Chat des Eintrags in der App und gibt dir den auftrag zurück; das übersteht Neustart und Update, gilt nur auf diesem Rechner und nur, solange die App dort läuft. Aus Cowork oder Claude Code heraus läuft die Auswertung dann im Chat der App, nicht im Gespräch, aus dem du wartest; sag das. muster: Name der erwarteten Rohdaten (Teil des Namens, oder mit * wie ST201*LCMS*), ohne muster alles Neue zur Nummer des Eintrags. auftrag: was du dann tun sollst, in einem Satz (z. B. „LC-MS auswerten: Umsatz zu ST201-2, UV 254 und 214 nm“). stunden: wie lange gewartet wird (Standard 24, höchstens 168); danach meldet die App, dass nichts kam. Ein Warten endet mit der ersten Meldung; für eine weitere Messung neu eintragen. abbrechen: true beendet alles Warten zu diesem Eintrag. Die Antwort nennt, was schon da ist (zählt nicht als neu) und alles Warten zum Eintrag.',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          auftrag: { type: 'string', description: 'was du tun sollst, wenn die Daten da sind' },
          muster: { type: 'string', description: 'Name der erwarteten Rohdaten (Teil oder mit *); ohne: alles Neue zur Nummer' },
          weitere: { type: 'array', items: { type: 'string' }, description: 'weitere Nummern desselben Stoffs, z. B. ["VB301"]: auch Rohdaten mit diesen Namen zählen' },
          alles_neue: { type: 'boolean', description: 'jede neue Datei in den Rohdatenordnern meldet sich, gleich welcher Name (wenn unklar ist, wie die Proben am Gerät heißen); prüfe dann Name und Inhalt' },
          stunden: { type: 'number', description: 'wie lange warten, Standard 24' },
          abbrechen: { type: 'boolean', description: 'alles Warten zu diesem Eintrag beenden' }
        },
        required: ['ordner']
      },
      ausfuehren: async (a) => {
        const e = await lade(a.ordner)
        const alle = () => wartenFuer(vault, e.ordner)
        if (a.abbrechen === true) {
          const weg = alle()
          beendeWarten(weg.map((w) => w.id))
          return weg.length ? `Warten beendet: ${weg.map(wartenText).join('; ')}.` : `Zu ${e.ordner} wurde auf nichts gewartet.`
        }
        const auftrag = text(a.auftrag).trim()
        if (!auftrag) throw new Error('auftrag fehlt: was du tun sollst, wenn die Daten da sind.')
        if (auftrag.length > 1500) throw new Error('auftrag ist zu lang (höchstens 1500 Zeichen).')
        const muster = text(a.muster).trim().slice(0, 120) || null
        const nr = text(e.felder.nr) || e.ordner
        const frueher = Array.isArray(e.felder.nr_frueher) ? (e.felder.nr_frueher as unknown[]).map((x) => text(x)).filter(Boolean) : []
        const stunden = typeof a.stunden === 'number' && Number.isFinite(a.stunden) ? a.stunden : 24
        const orte = rohdatenOrte(vault)
        const weitere = (Array.isArray(a.weitere) ? a.weitere : []).map((x) => text(x).trim()).filter(Boolean).slice(0, 10)
        const w = trageWartenEin({ vault, orte, ordner: e.ordner, nummern: [nr, ...frueher, ...weitere], muster, alles: a.alles_neue === true, auftrag, stunden })
        const inDerApp = !!process.versions.electron
        return [
          `Eingetragen: Warten auf ${wartenText(w)}, auf diesem Rechner (${w.rechner}).`,
          inDerApp
            ? 'Die App schreibt in diesen Chat, sobald die Daten fertig da liegen, auch nach einem Neustart. Du musst nicht selbst warten oder nachsehen; beende deine Antwort jetzt.'
            : 'Die Laborbuch-App meldet sich dann im Chat dieses Eintrags in der App (nicht in diesem Gespräch) und wertet dort aus; sie muss dafür auf diesem Rechner laufen. Sag das der Person.',
          w.alles
            ? `Es meldet sich jede neue Datei (${w.bekannt.length} schon da, zählen nicht). Prüfe dann Name und Inhalt, bevor du auswertest.`
            : w.bekannt.length
              ? `Schon da (zählt nicht als neu): ${w.bekannt.join(', ')}`
              : 'Bisher liegt dazu nichts in den Rohdatenordnern.',
          alle().length > 1 ? `Alles Warten zu ${e.ordner}: ${alle().map(wartenText).join('; ')}` : ''
        ]
          .filter(Boolean)
          .join('\n')
      }
    },
    {
      name: 'nmr_auswerten',
      beschreibung:
        'Wertet ein 1D-NMR aus den Rohdaten aus und zeichnet das Bild nach der Vorlage der Arbeitsgruppe (Querformat, Arial, blaue Spur, Integralklammern unter der Basislinie, Integralkurven und Peakliste oben nur für Signale der Verbindung, Lösungsmittel und Wasser nur mit Namen, im 1H zwei Ausschnitte). Statt eigener Skripte in der Shell. Verarbeitet wie das NMR-Fenster der App (FID, Phase passend zu TopSpins Spektrum oder automatisch, Basislinie), referenziert auf das Restsignal des Lösungsmittels (im 13C auf das ganze Muster) und nennt die Verschiebung. pfad: aus rohdaten_suchen (Ordner oder ZIP, Pfad ab dem Nextcloud-Hauptordner); experiment: Nummer, wenn darin mehrere sind. Erst ohne integrale aufrufen: Die Antwort ist ein Vorschlag mit nummerierten Bereichen (Werte in Prozent, Lösungsmittel und Wasser markiert), ohne Bericht. Dann mit integrale nur die Signale der Verbindung angeben, je { von, bis } in ppm, bei einem Signal mit bekannter Kernzahl h (z. B. 3 für eine Methylgruppe); daraus kommen Werte, Multiplizitäten, J und der Bericht im Stil der Zeitschriften. 13C: signale (ppm der Verbindung) statt integrale, sonst alle Peaks ab 8 · Rauschen. ausschnitte (1H): höchstens zwei Bereiche { von, bis }, sonst wählt die App, [] für keine. referenz: Zahl in ppm verschiebt von Hand, "keine" lässt die Achse. Gibt Text und das Bild zurück; das Bild liegt in einem Ordner unter Temp, ins Laborbuch kommt es mit datei_ablegen. Braucht Python mit numpy und matplotlib.',
      schema: {
        type: 'object',
        properties: {
          pfad: { type: 'string', description: 'z. B. NMR/ST201_1H.zip' },
          experiment: { type: 'string' },
          integrale: { type: 'array', items: { type: 'object', properties: { von: { type: 'number' }, bis: { type: 'number' }, h: { type: 'number' } }, required: ['von', 'bis'] } },
          signale: { type: 'array', items: { type: 'number' }, description: '13C: Signale der Verbindung in ppm' },
          ausschnitte: { type: 'array', items: { type: 'object', properties: { von: { type: 'number' }, bis: { type: 'number' } }, required: ['von', 'bis'] } },
          bereich: { type: 'array', items: { type: 'number' }, description: '[links, rechts] in ppm' },
          referenz: { description: '"loesungsmittel" (Standard), "keine" oder Verschiebung in ppm' },
          loesungsmittel: { type: 'string', description: 'Lösungsmittel von Hand, wenn die Messparameter nicht stimmen (z. B. CDCl3-Probe mit dem Parametersatz für CD3CN): CDCl3, DMSO, CD3OD, CD3CN, Aceton (ACETONE), C6D6, CD2Cl2, D2O. Gilt für Referenz, Beschriftung und Bericht.' },
          spiegeln: { type: 'boolean', description: 'nur bei Messungen anderer Hersteller (JCAMP-DX, Varian, JEOL), wenn die Signale spiegelverkehrt liegen (das Lösungsmittel an der falschen Stelle): Spektrum um die Sendefrequenz spiegeln. Vorher fragen oder begründen.' },
          titel: { type: 'string', description: 'oben links im Bild, z. B. ST201-2, 1H, DMSO-d6' },
          name: { type: 'string', description: 'Dateiname des Bilds ohne Endung' }
        },
        required: ['pfad']
      },
      ausfuehren: async (a) => {
        const p = nmrRohpaket(rohdatenOrte(vault), normPfad(text(a.pfad)), text(a.experiment) || undefined)
        if ('fehler' in p) throw new Error(p.fehler)
        const zahlen = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : undefined)
        const paare = (v: unknown) => liste(v).map((x) => ({ von: Number(x.von), bis: Number(x.bis), ...(Number(x.h) > 0 ? { h: Number(x.h) } : {}) })).filter((x) => Number.isFinite(x.von) && Number.isFinite(x.bis) && x.von !== x.bis)
        const bereich = zahlen(a.bereich)
        const r = nmrAnalyse(p, {
          referenz: typeof a.referenz === 'number' ? a.referenz : text(a.referenz) === 'keine' ? 'keine' : 'loesungsmittel',
          ...(a.spiegeln === true ? { spiegeln: true } : {}),
          ...(text(a.loesungsmittel) ? { loesungsmittel: text(a.loesungsmittel) } : {}),
          integrale: paare(a.integrale).slice(0, 60),
          signale: zahlen(a.signale)?.slice(0, 120),
          ...(Array.isArray(a.ausschnitte) ? { ausschnitte: paare(a.ausschnitte).slice(0, 2) } : {}),
          ...(bereich && bereich.length === 2 ? { bereich: [bereich[0], bereich[1]] as [number, number] } : {})
        })
        const stamm = (text(a.name) || `${p.pfad.split('/').pop()!.replace(/\.zip$/i, '')}${p.experiment ? `_${p.experiment}` : ''}_${r.kern}`).replace(/[^\w.-]+/g, '_')
        const zeilen = [
          `${r.kern}, ${r.mhz} MHz, ${loesungsmittelText(r.loesungsmittel)}${p.experimente.length > 1 ? `; Experiment ${p.experiment} von ${p.experimente.join(', ')}` : ''}`,
          `Verarbeitung (berechnet): ${r.verarbeitung}`,
          `Referenz: ${r.referenz}`,
          ...(r.warnung ? [`ACHTUNG Referenz: ${r.warnung}`] : []),
          ...(r.kern === '13C'
            ? [`Peaks${a.signale ? ' (vorgegeben)' : ' ab 8 · Rauschen, ohne Lösungsmittel'}: ${r.peaks13c.join(', ')}`]
            : [
                r.vorschlag ? 'VORSCHLAG (automatisch): wähle die Signale der Verbindung und rufe mit integrale wieder auf.' : '',
                r.normiert,
                'Nr | von–bis ppm | δ | Art | J (Hz) | Wert',
                ...r.bereiche.map((x) => `${x.nr} | ${x.von.toFixed(3)}–${x.bis.toFixed(3)} | ${x.zentrum.toFixed(3)} | ${x.art} | ${x.j.join(', ') || '–'} | ${x.wert}${x.fremd ? ` | ${x.fremd}` : ''}`)
              ]),
          r.bericht ? `Bericht (berechnet, vor dem Übernehmen am Bild prüfen): ${r.bericht}` : ''
        ].filter(Boolean)
        const aus = ausgabeOrdner(stamm)
        let bild: { base64: string; typ: string } | null = null
        try {
          const e = await rufeAuswertung({ ...r.bild, datei: join(aus, `${stamm}.png`), ...(text(a.titel) ? { titel: text(a.titel).slice(0, 120) } : {}) }, aus)
          bild = bildAus(join(aus, `${stamm}.png`))
          zeilen.push(`Bild: ${join(aus, `${stamm}.png`)}`, ...((e.hinweise as string[] | undefined) ?? []).map((h) => `Hinweis: ${h}`))
        } catch (err) {
          zeilen.push(`Kein Bild: ${(err as Error).message}`)
        }
        return bild ? { text: zeilen.join('\n'), bild } : zeilen.join('\n')
      }
    },
    {
      name: 'lcms_auswerten',
      beschreibung:
        'Wertet eine LC-MS-Messung aus (Agilent .D, auch in einer ZIP; Thermo .raw nur MS; mzML und mzXML; Waters, SCIEX, Bruker, Shimadzu und Agilent MassHunter, wenn ProteoWizard installiert ist: die App wandelt dann selbst nach mzML um) und zeichnet die Bilder nach den Regeln der Gruppe (Gemeinsam/Methoden.md), statt eigener Skripte in der Shell: UV je Wellenlänge mit lokaler Basislinie von Tal zu Tal, Peakgrenzen und Flächenprozent (Zwei-Augen-Prinzip), Ionenspuren (EIC) der erwarteten Massen neben dem TIC, Massenspektren an den vier größten UV-Peaks (Untergrund abgezogen, erwartete Ionen orange); prüft die Referenzwellenlänge und warnt über 2000 mAU. pfad: aus rohdaten_suchen. massen: je { name, masse } (neutral, monoisotopisch: die App rechnet [M+H]⁺, [M+Na]⁺ und ab 500 [M+2H]²⁺; negativ [M−H]⁻) oder { name, mz }. wellenlaengen: Standard alle gemessenen (höchstens vier); für eine Reinheit mindestens zwei zeigen. zeit: [von, bis] in min (Standard ab 0,6 min). leer: Leerlauf derselben Methode (pfad), wird von den UV-Spuren abgezogen (empfohlen bei 210 nm). grenzen: Peakgrenzen von Hand [[von, bis], …]. schwelle: kleinste Peakprominenz relativ zum größten (Standard 0,005). verzoegerung: MS nach UV in min (Standard: der Wert aus der Einrichtung, Zeile „LC-MS-Anlage“; ohne ihn 0,045 bei Agilent .D und 0 bei mzML). Die Antwort nennt dazu eine Schätzung aus der Messung (Ionenspuren an den größten UV-Peaks, Median); sie streut um etwa 0,01 min und ist nur ein Anhaltspunkt. Gibt Text und die Bilder zurück; sie liegen in einem Ordner unter Temp, ins Laborbuch kommen sie mit datei_ablegen. Flächenprozent sind berechnet, keine Reinheit in Gewichtsprozent. Braucht Python mit numpy, scipy, matplotlib und rainbow-api (Thermo: fisher-py).',
      schema: {
        type: 'object',
        properties: {
          pfad: { type: 'string', description: 'z. B. MS Data/ST201_LCMS.zip' },
          massen: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, masse: { type: 'number' }, mz: { type: 'number' } } } },
          wellenlaengen: { type: 'array', items: { type: 'number' } },
          zeit: { type: 'array', items: { type: 'number' } },
          leer: { type: 'string', description: 'Leerlauf derselben Methode (Pfad wie pfad)' },
          grenzen: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
          schwelle: { type: 'number' },
          verzoegerung: { type: 'number' },
          polaritaet: { type: 'string', enum: ['+', '-'] },
          toleranz: { type: 'number', description: 'm/z-Fenster der Ionenspuren (Standard 0,5; Thermo 0,01)' },
          titel: { type: 'string' },
          name: { type: 'string', description: 'Anfang der Dateinamen der Bilder' }
        },
        required: ['pfad']
      },
      ausfuehren: async (a) => {
        const orte = rohdatenOrte(vault)
        // Formate, die die App nicht selbst liest, zuerst mit ProteoWizard nach mzML (msconvert.ts)
        const lesbar = async (rel: string): Promise<{ datei: string } | { fehler: string }> => {
          const r = lcmsRohdatei(orte, rel)
          return 'fehler' in r || !brauchtUmwandlung(r.datei) ? r : nachMzml(r.datei)
        }
        const roh = await lesbar(normPfad(text(a.pfad)))
        if ('fehler' in roh) throw new Error(roh.fehler)
        let leer: string | undefined
        if (text(a.leer)) {
          const l = await lesbar(normPfad(text(a.leer)))
          if ('fehler' in l) throw new Error(`Leerlauf: ${l.fehler}`)
          leer = l.datei
        }
        const pol = text(a.polaritaet) === '-' ? '-' : '+'
        const massen = ionen(liste(a.massen), pol)
        const zahlen = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : undefined)
        const zeit = zahlen(a.zeit)
        const grenzen = Array.isArray(a.grenzen) ? (a.grenzen as unknown[]).map((g) => zahlen(g)).filter((g): g is number[] => !!g && g.length === 2) : undefined
        const stamm = (text(a.name) || normPfad(text(a.pfad)).split('/').pop()!.replace(/(\.zip)+$/i, '').replace(/\.(d|raw|mzml|mzxml|wiff2?|lcd)$/i, '')).replace(/[^\w.-]+/g, '_')
        // Verzögerung MS nach UV: angegeben, sonst aus der Einrichtung (gehört zur Anlage), sonst die Vorgabe des Skripts
        const verzEinrichtung = ladeLcmsVerzoegerung(vault)
        const verz = typeof a.verzoegerung === 'number' ? a.verzoegerung : verzEinrichtung
        const verzQuelle = typeof a.verzoegerung === 'number' ? 'angegeben' : verzEinrichtung !== null ? 'aus der Einrichtung' : 'Vorgabe, in der Einrichtung unter „LC-MS-Anlage“ einstellbar'
        const aus = ausgabeOrdner(stamm)
        const e = await rufeAuswertung(
          {
            art: 'lcms',
            datei: roh.datei,
            name: stamm,
            massen,
            polaritaet: pol,
            ...(zahlen(a.wellenlaengen)?.length ? { wellenlaengen: zahlen(a.wellenlaengen) } : {}),
            ...(zeit && zeit.length === 2 ? { zeit } : {}),
            ...(grenzen?.length ? { grenzen } : {}),
            ...(leer ? { leer } : {}),
            ...(typeof a.schwelle === 'number' ? { schwelle: a.schwelle } : {}),
            ...(verz !== null ? { verzoegerung: verz } : {}),
            ...(typeof a.toleranz === 'number' ? { toleranz: a.toleranz } : {}),
            ...(text(a.titel) ? { titel: text(a.titel).slice(0, 120) } : {})
          },
          aus
        )
        type Peak = { rt: number; von: number; bis: number; prozent: number; roh_max: number }
        const uv = (e.uv as { nm: number; peaks: Peak[] }[] | undefined) ?? []
        const ion = (e.ionen as { name: string; mz: number; rt_max: number | null; intensitaet_max: number; mz_gemessen?: number; ppm?: number; ausserhalb?: [number, number] }[] | undefined) ?? []
        const mzBereich = Array.isArray(e.mz_bereich) ? (e.mz_bereich as number[]) : null
        const sp = (e.spektren as { bei_min: number; titel: string; ionen: { mz: number; rel: number }[] }[] | undefined) ?? []
        const bilder = ((e.bilder as string[] | undefined) ?? []).map((d) => ({ d, b: bildAus(d) })).filter((x) => x.b)
        const zeilen = [
          `${String(e.datei)}: Wellenlängen gemessen ${((e.wellenlaengen_da as number[]) ?? []).join(', ') || 'keine'} nm; Fenster ${((e.zeit as number[]) ?? []).map((z) => z.toFixed(2)).join('–')} min; MS ${Number(e.verzoegerung_min)} min nach UV (${verzQuelle}), Ionenspuren ± ${Number(e.toleranz_mz)}`,
          ...(typeof e.verzoegerung_geschaetzt === 'number'
            ? (() => {
                const aus = (e.verzoegerung_geschaetzt_aus as number[] | undefined) ?? []
                const weicht = aus.length >= 3 && Math.abs(e.verzoegerung_geschaetzt - Number(e.verzoegerung_min)) > 0.03
                return [
                  `Verzögerung aus dieser Messung geschätzt (berechnet, nur ein Anhaltspunkt): ${e.verzoegerung_geschaetzt} min (Median aus ${aus.length} UV-Peak${aus.length === 1 ? '' : 's'}, Ionenspur des dort stärksten Ions${aus.length > 1 ? `; einzeln ${aus.join(', ')}` : ''})` +
                    (weicht ? '. Das weicht vom verwendeten Wert ab: prüfen, ob die Massenspektren zu den UV-Peaks passen, und den Wert sonst mit verzoegerung angeben oder in der Einrichtung ändern lassen' : '')
                ]
              })()
            : []),
          ...uv.flatMap((w) => [`UV ${w.nm} nm (Flächenprozent, berechnet): ` + (w.peaks.map((p) => `${p.rt.toFixed(2)} min ${p.prozent.toFixed(1)} %`).join(' · ') || 'keine Peaks')]),
          ...(mzBereich ? [`MS gemessen von m/z ${mzBereich[0]} bis ${mzBereich[1]} (kleinstes und größtes m/z in den Spektren)`] : []),
          // außerhalb des gemessenen Bereichs: keine Intensität nennen, die wie „nicht vorhanden“ aussieht (Auswertung der
          // Chats vom 19.11.2026, Fund B 4.6)
          ...ion.map((i) =>
            i.ausserhalb
              ? `Ion ${i.name} m/z ${i.mz}: außerhalb des gemessenen Bereichs (m/z ${i.ausserhalb[0]} bis ${i.ausserhalb[1]}); mit dieser Methode nicht zu sehen, also keine Aussage, ob es da ist`
              : `Ion ${i.name} m/z ${i.mz}: max. ${i.intensitaet_max.toExponential(2)} bei ${i.rt_max ?? '–'} min${i.mz_gemessen ? `, gemessen ${i.mz_gemessen} (${i.ppm} ppm)` : ''}`
          ),
          ...sp.map((s) => `MS bei ${s.bei_min} min (${s.titel}): ${s.ionen.slice(0, 8).map((x) => `${x.mz} (${x.rel})`).join(', ') || 'kein Spektrum'}`),
          ...((e.hinweise as string[] | undefined) ?? []).map((h) => `Hinweis: ${h}`),
          `Bilder: ${bilder.map((x) => x.d).join(', ')}`,
          'Zuordnungen aus Masse und Zeit sind Vermutungen, bis NMR oder ein Vergleich sie stützt.'
        ]
        return bilder.length ? { text: zeilen.join('\n'), bild: bilder[0].b!, bilder: bilder.slice(1).map((x) => x.b!) } : zeilen.join('\n')
      }
    },
    {
      name: 'daten_verknuepfen',
      beschreibung:
        'Verknüpft Rohdaten mit dem Eintrag (Feld daten, verknuepft: claude). pfad ab dem Nextcloud-Hauptordner mit /, z. B. "NMR/ST201-A_1H/10" (aus rohdaten_suchen). Nur für Einträge im Datenformat 2. Mit loesen: true wird die Verknüpfung mit diesem Pfad wieder entfernt (die Datei bleibt, wo sie ist): nur für Verknüpfungen, deren Datei es nicht mehr gibt, für eigene falsche oder auf [Name]s Wunsch; danach sagen, was gelöst wurde.',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          pfad: { type: 'string' },
          art: { type: 'string', enum: DATENARTEN },
          zu: { type: 'string', description: 'Produkt-ID, mehrere mit Komma' },
          notiz: { type: 'string', description: 'kurz, z. B. 1H, CDCl3' },
          loesen: { type: 'boolean', description: 'true: die Verknüpfung mit diesem Pfad entfernen statt anlegen' }
        },
        required: ['ordner', 'pfad']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Verknüpfen')
        const pfad = normPfad(text(a.pfad))
        // Verknüpfung lösen (seit 11.11.2026; vorher musste der Nutzer tote Verknüpfungen selbst in der App entfernen)
        if (a.loesen === true) {
          const alle = liste(e.felder.daten)
          const i = alle.findIndex((d) => gleicherPfad(text(d.pfad), pfad))
          if (i < 0) return `${pfad} ist in ${e.ordner} nicht verknüpft.`
          const d = alle[i]
          await speichere(e, [{ art: 'entferne', pfad: ['daten', i] }])
          const war = [text(d.art), d.zu ? `zu ${Array.isArray(d.zu) ? d.zu.join(', ') : text(d.zu)}` : '', text(d.notiz), d.verknuepft ? `verknüpft von ${text(d.verknuepft)}` : ''].filter(Boolean).join(', ')
          return `Verknüpfung mit ${pfad} in ${e.ordner} gelöst (war: ${war || 'ohne Angaben'}). Die Datei selbst ist unberührt.`
        }
        if (!innerhalb(rohdatenOrte(vault).wurzel, pfad)) throw new Error(`${pfad} gibt es in der Nextcloud nicht.`)
        if (!DATENARTEN.includes(text(a.art))) throw new Error(`Art muss eine von ${DATENARTEN.join(', ')} sein.`)
        const daten = liste(e.felder.daten)
        if (daten.some((d) => gleicherPfad(text(d.pfad), pfad))) return `${pfad} ist schon verknüpft.`
        const zeile: Roh = { art: text(a.art), pfad }
        const zu = text(a.zu)
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
        if (zu.length) zeile.zu = zu.length > 1 ? zu : zu[0]
        if (text(a.notiz)) zeile.notiz = text(a.notiz)
        Object.assign(zeile, { verknuepft: 'claude', datum: heute() })
        await speichere(e, [{ art: 'haengeAn', pfad: ['daten'], wert: zeile }])
        return `${pfad} mit ${e.ordner} verknüpft.`
      }
    },
    {
      name: 'literatur_verknuepfen',
      beschreibung:
        'Verknüpft ein Paper mit dem Eintrag (Feld literatur, verknuepft: claude), wenn etwas daraus stammt (Vorschrift, Werte, Bedingungen). Nur echte Quellen: doi so, wie sie im Paper steht, nie geraten; datei ist ein PDF in der Nextcloud, Pfad ab dem Nextcloud-Hauptordner mit /, z. B. "Literatur/Smith_2019.pdf"; url nur ohne DOI. notiz sagt kurz, was übernommen wurde. Mindestens doi, url oder datei. Nur für Einträge im Datenformat 2.',
      schema: {
        type: 'object',
        properties: {
          ordner: ORDNER,
          titel: { type: 'string', description: 'z. B. "Smith et al., J. Org. Chem. 2019, 84, 1234"' },
          doi: { type: 'string', description: 'z. B. 10.1021/acs.joc.9b00001' },
          url: { type: 'string' },
          datei: { type: 'string', description: 'PDF ab dem Nextcloud-Hauptordner mit /' },
          notiz: { type: 'string', description: 'was daraus übernommen ist' }
        },
        required: ['ordner']
      },
      ausfuehren: async (a) => {
        const e = await ladeFormat2(a.ordner, 'Verknüpfen')
        const r = baueLiteratur(a)
        if ('fehler' in r) throw new Error(r.fehler)
        if (r.zeile.datei && !innerhalb(rohdatenOrte(vault).wurzel, r.zeile.datei)) throw new Error(`${r.zeile.datei} gibt es in der Nextcloud nicht.`)
        if (liste(e.felder.literatur).some((z) => gleicheQuelle(z as LiteraturZeile, r.zeile))) return 'Diese Quelle ist schon verknüpft.'
        await speichere(e, [{ art: 'haengeAn', pfad: ['literatur'], wert: { ...r.zeile, verknuepft: 'claude', datum: heute() } }])
        return `${anzeigeTitel(r.zeile)} mit ${e.ordner} verknüpft.`
      }
    },
    // Notizbuch (16.11.2026): Seite lesen, darauf zeichnen, Objekte ändern (notizbuchWerkzeuge.ts)
    ...notizbuchWerkzeuge(vault, () => s.chemdrawVorlage?.() ?? null)
  ]
}
