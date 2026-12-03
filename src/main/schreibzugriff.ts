// Schreiben auf Anfrage der Oberfläche: Eingaben prüfen, die beim Laden gelesene Fassung jedes Eintrags merken
// (sie ist beim Speichern die Ausgangsfassung für das Zusammenführen) und Fehler als Text zurückgeben.
import { beispielEintrag } from '../shared/beispielEintrag.ts'
import { existsSync, promises as fsp, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { Aenderung, AnsatzWegAntwort, DateiInhalt, LagerEintrag, StrukturFormat, EingangDatei, Eintrag, EintragKurz, NeuerEintragDaten, Projekt, SpeicherAntwort, Stempel, UmstellungsVorschau } from '../shared/typen'
import { umgestellt } from './umstellen.ts'
import { LEERES_CDXML } from './chemdraw.ts'
import { kopieFelder, neuerSchemaName } from '../shared/kopie.ts'
import { leseAngepinnt, leseReihenfolge, ordne, reihenfolgeText, verschiebe } from '../shared/reihenfolge.ts'
import { haengeKarteAn, speichereAenderungen, speichereBeschreibung, vermerkeKarte } from './eintragSpeichern.ts'
import {
  eintragsDatei,
  gueltigeNummer,
  gueltigeVerzoegerung,
  gueltigerOrdner,
  ladeEintragMitText,
  ladeLetzteNummer,
  ladeListe,
  ladeListeRoh,
  ladeProjekte, ladeWegNamen,
  modulDatenPfad,
  reihenfolgePfad,
  sichererPfad
} from './laborbuch.ts'
import { legeEintragAn, naechsteNummer, pruefeNeuenEintrag } from './neuerEintrag.ts'
import { benenneEintragUm, umbenannteId, umbenannterText, UmbenennenFehler } from './umbenennen.ts'
import { kopfWerte, zerlegeNotiz } from './kopfAendern.ts'
import { ohneAnsatz } from './ansatzEntfernen.ts'
import { istFormat2 } from '../shared/pruefeEintrag.ts'
import { bereinigt, leseVorlagen, VORLAGEN_FEST, type EintragsVorlage } from '../shared/bausteine.ts'
import { gueltigerName } from '../shared/person.ts'
import { aktuellerStempel, DateiExistiertFehler, DateiGeaendertFehler, findeKonfliktkopien, leseMitStempel, schreibeSicher, stempelAus } from './sicherSchreiben.ts'
import { t } from '../shared/sprache.ts'
import { gueltigerName as gueltigerNbName } from '../shared/notizbuch.ts'
import { gueltigerLagerSchluessel, lagerDatei, ladeLagerorte, pruefeLagerEintrag } from './lagerorte.ts'

// gelesene Fassungen für das Zusammenführen; die Stoffdatenbank liest alle Einträge des Stammbaums (über 100), damit
// verdrängt sie die Fassung des offenen Eintrags nicht (Prüfung vom 08.11.2026; vorher 50)
const GEMERKT_MAX = 600
const VERBOTEN = new Set(['__proto__', 'prototype', 'constructor'])
const DATEI_MAX = 50 * 1024 * 1024
const DATEI_ENDUNGEN = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.heic', '.pdf'])
const EINGANG_ENDUNGEN = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']) // Fotos im Eingang (zeigt die Oberfläche als kleine Bilder)
const NOTIZ_MAX = 64 * 1024 // Notizen vom Handy (.txt im Eingang): Text zum Einsetzen in die Beschreibung
const istNotiz = (name: string) => extname(name).toLowerCase() === '.txt'
// Dateien, die der Molekülzeichner lesen kann; .cdx ist binär und kommt als base64
const STRUKTUR_ENDUNGEN = new Set(['.ket', '.mol', '.rxn', '.sdf', '.cdxml', '.cdx', '.smi', '.svg'])
const STRUKTUR_MAX = 20 * 1024 * 1024
// leere Dokumente für Zeichenprogramme, die RXN oder MOL bekommen (MDL V2000)
const LEERES_RXN = '$RXN\n\n  Laborbuch\n\n  0  0\n'
const LEERES_MOL = '\n  Laborbuch\n\n  0  0  0  0  0  0  0  0  0  0999 V2000\nM  END\n'
const BILD_ENDUNGEN = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'])
// Dateien eines Reaktionsschemas (Bild oder Strukturdatei, wie datei_ablegen mit als_schema sie ablegt)
const SCHEMA_DATEI = /^Dateien\/[^/\\]+\.(svg|png|jpe?g|gif|webp|cdx|cdxml|mol|rxn|ket|sdf)$/i

// Nummer am Anfang eines Fotos im Eingang: ST201 aus ST201_2026-10-25_143012.jpg (so benennt die Handy-App ihre
// Fotos). Nur der Teil vor dem ersten _; ob es den Eintrag gibt, prüft eingang().
export function eingangNummer(name: string): string | null {
  const i = name.indexOf('_')
  if (i <= 0) return null
  const nr = name.slice(0, i)
  return gueltigerOrdner(nr) && /\d/.test(nr) ? nr : null
}

function zeitstempel(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

// Name für eine abgelegte Datei: der eigene, wenn er etwas sagt, sonst Foto mit Zeitstempel
export function dateiname(name: string, jetzt = new Date()): string | null {
  const endung = extname(name).toLowerCase()
  if (!DATEI_ENDUNGEN.has(endung)) return null
  const stamm = name
    .slice(0, name.length - endung.length)
    .replace(/[^\p{L}\p{N} ._-]/gu, '_')
    .trim()
    .slice(0, 80)
  return !stamm || /^(image|bild|unbenannt|clipboard)$/i.test(stamm) ? `Foto_${zeitstempel(jetzt)}${endung}` : `${stamm}${endung}`
}

// Neues Projekt als eigene Zeile in die Liste der data.json einfügen, damit deren Formatierung bleibt
export function fuegeProjektEin(text: string, projekt: Projekt): string {
  const daten = JSON.parse(text) as Record<string, unknown>
  const liste = Array.isArray(daten.projekte) ? (daten.projekte as Projekt[]) : []
  const erwartet = { ...daten, projekte: [...liste, projekt] }
  const zeile = `{ "name": ${JSON.stringify(projekt.name)}, "farbe": ${JSON.stringify(projekt.farbe)} }`
  const m = /("projekte"\s*:\s*\[)([\s\S]*?)(\n?)([ \t]*)\]/.exec(text)
  if (m && liste.length) {
    const vorher = m[2].replace(/\s+$/, '')
    const einzug = /\n([ \t]+)\{/.exec(m[2])?.[1] ?? '    '
    const neu = text.slice(0, m.index) + m[1] + vorher + ',\n' + einzug + zeile + '\n' + m[4] + ']' + text.slice(m.index + m[0].length)
    try {
      if (isDeepStrictEqual(JSON.parse(neu), erwartet)) return neu
    } catch {
      /* dann neu ausgeben */
    }
  }
  return JSON.stringify(erwartet, null, 2) + '\n'
}

// Ein Textfeld oben in der data.json setzen (z. B. person), ohne den Rest umzuformatieren; geht das nicht sauber,
// wird sie neu ausgegeben
export function setzeFeld(text: string, feld: string, wert: string | number): string {
  const daten = JSON.parse(text) as Record<string, unknown>
  const erwartet = { ...daten, [feld]: wert }
  const k = JSON.stringify(feld).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const da = new RegExp(`(${k}\\s*:\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|-?\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?)`)
  const neu =
    typeof daten[feld] === 'string' || typeof daten[feld] === 'number'
      ? text.replace(da, (_, vor: string) => vor + JSON.stringify(wert))
      : text.replace(/^(\s*\{)([ \t]*\r?\n?)([ \t]*)/, (_, auf: string, umbruch: string, einzug: string) => {
          const e = einzug || '  '
          const z = umbruch || '\n'
          return `${auf}${z}${e}${JSON.stringify(feld)}: ${JSON.stringify(wert)}${Object.keys(daten).length ? ',' : ''}${z}${einzug}`
        })
  try {
    if (isDeepStrictEqual(JSON.parse(neu), erwartet)) return neu
  } catch {
    /* dann neu ausgeben */
  }
  return JSON.stringify(erwartet, null, 2) + '\n'
}

// Gegenstück zu fuegeProjektEin: nimmt nur die Zeile des Projekts heraus. Stand es im Filter des Obsidian-Moduls,
// zeigt der wieder "Alle".
export function entferneProjektAus(text: string, name: string): string {
  const daten = JSON.parse(text) as Record<string, unknown>
  const liste = Array.isArray(daten.projekte) ? (daten.projekte as Projekt[]) : []
  const erwartet = { ...daten, projekte: liste.filter((p) => p?.name !== name), ...(daten.filter === name ? { filter: 'Alle' } : {}) }
  const n = JSON.stringify(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let neu = text.replace(new RegExp(`,?\\s*\\{[^{}]*"name"\\s*:\\s*${n}[^{}]*\\}`), '')
  // war es das erste Projekt, steht das Komma jetzt vorn
  neu = neu.replace(/("projekte"\s*:\s*\[\s*),/, '$1')
  if (daten.filter === name) neu = neu.replace(new RegExp(`("filter"\\s*:\\s*)${n}`), '$1"Alle"')
  try {
    if (isDeepStrictEqual(JSON.parse(neu), erwartet)) return neu
  } catch {
    /* dann neu ausgeben */
  }
  return JSON.stringify(erwartet, null, 2) + '\n'
}

// Projekte in die Reihenfolge von namen bringen (nicht genannte bleiben in ihrer Folge dahinter); die Zeilen der
// Projekte selbst bleiben Zeichen für Zeichen, nur ihre Reihenfolge ändert sich
export function ordneProjekteIn(text: string, namen: string[]): string {
  const daten = JSON.parse(text) as Record<string, unknown>
  const liste = Array.isArray(daten.projekte) ? (daten.projekte as Projekt[]) : []
  const rang = (p: Projekt) => (namen.includes(p?.name) ? namen.indexOf(p.name) : namen.length + liste.indexOf(p))
  const geordnet = [...liste].sort((a, b) => rang(a) - rang(b))
  const erwartet = { ...daten, projekte: geordnet }
  const m = /("projekte"\s*:\s*\[)([\s\S]*?)(\n?[ \t]*\])/.exec(text)
  if (m) {
    const stuecke = [...m[2].matchAll(/\{[^{}]*\}/g)]
    if (stuecke.length === liste.length && stuecke.length) {
      const zeile = new Map(stuecke.map((s, i) => [liste[i], s[0]]))
      // Trennzeichen zwischen den Projekten wie bisher (erstes Stück vor dem ersten, dann die zwischen ihnen)
      const vor = m[2].slice(0, stuecke[0].index)
      const zwischen = stuecke.length > 1 ? m[2].slice(stuecke[0].index! + stuecke[0][0].length, stuecke[1].index) : ',\n'
      const nach = m[2].slice(stuecke[stuecke.length - 1].index! + stuecke[stuecke.length - 1][0].length)
      const block = vor + geordnet.map((p) => zeile.get(p)).join(zwischen) + nach
      const neu = text.slice(0, m.index) + m[1] + block + m[3] + text.slice(m.index + m[0].length)
      try {
        if (isDeepStrictEqual(JSON.parse(neu), erwartet)) return neu
      } catch {
        /* dann neu ausgeben */
      }
    }
  }
  return JSON.stringify(erwartet, null, 2) + '\n'
}

// Farbe eines Projekts ändern; nur der Farbwert in seiner Zeile wird ersetzt
export function setzeProjektFarbe(text: string, name: string, farbe: string): string {
  const daten = JSON.parse(text) as Record<string, unknown>
  const liste = Array.isArray(daten.projekte) ? (daten.projekte as Projekt[]) : []
  const erwartet = { ...daten, projekte: liste.map((p) => (p?.name === name ? { ...p, farbe } : p)) }
  const n = JSON.stringify(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const neu = text.replace(new RegExp(`(\\{[^{}]*"name"\\s*:\\s*${n}[^{}]*"farbe"\\s*:\\s*)"[^"]*"`), `$1${JSON.stringify(farbe)}`)
  try {
    if (isDeepStrictEqual(JSON.parse(neu), erwartet)) return neu
  } catch {
    /* dann neu ausgeben */
  }
  return JSON.stringify(erwartet, null, 2) + '\n'
}

const istSvg = (t: string) => t.length < STRUKTUR_MAX && /^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/.test(t)

function meldung(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function istStempel(x: unknown): x is Stempel {
  const s = x as Stempel | null
  return !!s && typeof s === 'object' && typeof s.sha256 === 'string' && /^[0-9a-f]{64}$/.test(s.sha256)
}

// Änderungen kommen über die Brücke; nur die bekannten Arten und einfache Pfade durchlassen
export function alsAenderungen(x: unknown): Aenderung[] | null {
  if (!Array.isArray(x) || x.length > 1000) return null
  const aus: Aenderung[] = []
  for (const a of x) {
    if (!a || typeof a !== 'object') return null
    const { art, pfad, wert } = a as Record<string, unknown>
    if (!Array.isArray(pfad) || pfad.length === 0 || pfad.length > 12) return null
    const gueltig = pfad.every((p) => (typeof p === 'string' && p.length > 0 && p.length < 100 && !VERBOTEN.has(p)) || (Number.isInteger(p) && (p as number) >= 0))
    if (!gueltig) return null
    if (art === 'entferne') aus.push({ art, pfad })
    else if (art === 'setze' || art === 'haengeAn') aus.push({ art, pfad, wert })
    else return null
  }
  return aus
}

export class Schreibzugriff {
  private gemerkt = new Map<string, string>() // sha256 → Dateiinhalt beim Laden
  private kopien = new Map<string, string>() // Pfad (klein) → sha256 der Schema-Kopien von uebernehmeSchema, fürs Zurücknehmen
  private vault: string
  private kuerzel: () => string | undefined
  private merkeKuerzel: (k: string) => void

  // ohne Parameter-Eigenschaft, damit Node die Datei in den Tests direkt ausführen kann
  // kuerzel: Kürzel für die erste Nummer eines leeren Laborbuchs (aus der Einrichtung dieses Rechners)
  // merkeKuerzel: speichert das Kürzel, wenn der erste Eintrag eines leeren Laborbuchs angelegt wird (Wahl vom 19.11.2026: „Kürzel machen wir verpflichtend“)
  constructor(vault: string, kuerzel: () => string | undefined = () => undefined, merkeKuerzel: (k: string) => void = () => {}) {
    this.vault = vault
    this.kuerzel = kuerzel
    this.merkeKuerzel = merkeKuerzel
  }

  // Kürzel aus der ersten Nummer übernehmen, wenn noch keins eingestellt ist (AB001 → AB)
  private kuerzelAusErsterNummer(nr: string): void {
    if (this.kuerzel()) return
    const m = /^([A-Z]{1,4})\d/.exec(nr)
    if (m) this.merkeKuerzel(m[1])
  }

  private merke(sha256: string, text: string): void {
    this.gemerkt.delete(sha256)
    this.gemerkt.set(sha256, text)
    if (this.gemerkt.size > GEMERKT_MAX) this.gemerkt.delete(this.gemerkt.keys().next().value!)
  }

  async lade(ordner: unknown): Promise<Eintrag | null> {
    if (typeof ordner !== 'string') return null
    const r = ladeEintragMitText(this.vault, ordner)
    if (!r) return null
    this.merke(r.eintrag.stempel.sha256, r.roh)
    r.eintrag.konfliktkopien = await findeKonfliktkopien(join(this.vault, 'Laborbuch', ordner))
    return r.eintrag
  }

  async speichere(ordner: unknown, stempel: unknown, aenderungen: unknown): Promise<SpeicherAntwort> {
    const liste = alsAenderungen(aenderungen)
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || !istStempel(stempel) || !liste) return { ok: false, fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { ok: false, fehler: t('Den Eintrag gibt es nicht mehr.'), geschrieben: false }
    // geschrieben: ob die Notiz schon geschrieben war, als etwas scheiterte (für ansatz_uebernehmen, das danach seine
    // kopierten Dateien nur zurücknehmen darf, wenn sicher nichts gespeichert ist; Prüfung vom 08.11.2026)
    let geschrieben: boolean | undefined = false
    try {
      let text = this.gemerkt.get(stempel.sha256)
      if (text === undefined) {
        // Ausgangsfassung nicht gemerkt (z. B. nach einem Neustart): nur weiter, wenn die Datei noch genau so ist
        const jetzt = await leseMitStempel(datei)
        if (jetzt.stempel.sha256 !== stempel.sha256) {
          return { ok: false, fehler: t('Der Eintrag wurde inzwischen geändert. Bitte neu laden und die Änderungen noch einmal eintragen.'), geschrieben: false }
        }
        text = jetzt.text
      }
      geschrieben = undefined
      const r = await speichereAenderungen(datei, { text, stempel }, liste)
      geschrieben = r.ok
      const eintrag = await this.lade(ordner)
      if (!eintrag) return { ok: false, fehler: t('Der Eintrag ließ sich nach dem Speichern nicht lesen.'), geschrieben }
      return r.ok ? { ok: true, eintrag, zusammengefuehrt: r.zusammengefuehrt } : { ok: false, konflikte: r.konflikte, eintrag }
    } catch (e) {
      return { ok: false, fehler: meldung(e), ...(geschrieben === undefined ? {} : { geschrieben }) }
    }
  }

  // Ist die Notiz noch genau die Fassung mit diesem Stempel? (dann wurde sicher nichts geschrieben)
  async unveraendert(ordner: string, stempel: Stempel): Promise<boolean> {
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return false
    try {
      return (await aktuellerStempel(datei))?.sha256 === stempel.sha256
    } catch {
      return false
    }
  }

  // Angaben für einen neuen Eintrag prüfen; gibt die bereinigten Angaben oder eine Fehlermeldung zurück
  private neueAngaben(daten: unknown): NeuerEintragDaten | { fehler: string } {
    if (!daten || typeof daten !== 'object') return { fehler: t('Ungültige Anfrage.') }
    const d = daten as Record<string, unknown>
    const e: NeuerEintragDaten = {
      nr: String(d.nr ?? '').trim(),
      datum: String(d.datum ?? '').trim(),
      projekt: String(d.projekt ?? '').trim(),
      titel: String(d.titel ?? '').trim(),
      ...(d.synthese === 'peptid' ? { synthese: 'peptid' as const } : {}),
      ...(Array.isArray(d.bausteine) ? { bausteine: bereinigt(d.bausteine, d.synthese === 'peptid') } : {}),
      ...(Array.isArray(d.material)
        ? { material: d.material.flatMap((m) => (m && typeof m === 'object' && typeof (m as { name?: unknown }).name === 'string' && (m as { name: string }).name.trim() ? [{ name: (m as { name: string }).name.trim().slice(0, 60) }] : [])).slice(0, 40) }
        : {})
    }
    const fehler = pruefeNeuenEintrag(e)
    if (fehler.length) return { fehler: fehler.join(' ') }
    // Windows unterscheidet bei Ordnern nicht nach Groß- und Kleinschreibung, deshalb auch hier nicht
    const gleich = (a: string) => a.toLowerCase() === e.nr.toLowerCase()
    if (ladeListe(this.vault).some((x) => gleich(x.nr) || gleich(x.ordner)) || existsSync(join(this.vault, 'Laborbuch', e.nr))) return { fehler: t('{name} gibt es schon.', { name: e.nr }) }
    return e
  }

  async neu(daten: unknown): Promise<{ ordner: string } | { fehler: string }> {
    const e = this.neueAngaben(daten)
    if ('fehler' in e) return e
    try {
      await legeEintragAn(join(this.vault, 'Laborbuch'), e)
      this.kuerzelAusErsterNummer(e.nr)
      return { ordner: e.nr }
    } catch (err) {
      return { fehler: meldung(err) }
    }
  }

  // Beispieleintrag für ein leeres Laborbuch (shared/beispielEintrag.ts): eigenes Projekt, Nummer ohne Ziffer, damit
  // er die Zählung der eigenen Einträge nicht berührt. Gibt es ihn schon, wird er nur geöffnet. schema: die
  // mitgelieferten Dateien des Reaktionsschemas (null: ohne Schema).
  async beispiel(sprache: unknown, schema: { svg: Uint8Array; cdx: Uint8Array } | null): Promise<{ ordner: string } | { fehler: string }> {
    const b = beispielEintrag(sprache === 'en' ? 'en' : 'de', !!schema)
    const lb = join(this.vault, 'Laborbuch')
    if (ladeListe(this.vault).some((e) => e.nr.toLowerCase() === b.nr.toLowerCase())) return { ordner: b.nr }
    try {
      if (!ladeProjekte(this.vault).some((p) => p.name === b.projekt)) {
        const r = await this.neuesProjekt({ name: b.projekt, farbe: b.farbe })
        if ('fehler' in r) return r
      }
      const jetzt = new Date()
      const datum = `${jetzt.getFullYear()}-${String(jetzt.getMonth() + 1).padStart(2, '0')}-${String(jetzt.getDate()).padStart(2, '0')}`
      const marke = 'BEISPIELTEXT'
      const neu = await legeEintragAn(lb, { nr: b.nr, datum, projekt: b.projekt, titel: b.titel }, { felder: b.felder(datum), von: marke })
      // die Zeile „Nach Vorlage …“ durch die Beschreibung ersetzen
      const zeile = neu.geladen.text.split('\n').find((z) => z.includes(marke))
      if (zeile) await schreibeSicher(neu.datei, neu.geladen.text.replace(zeile, b.beschreibung), neu.geladen.stempel)
      if (schema) {
        await schreibeSicher(join(lb, b.nr, 'Dateien', `${b.nr}-A_Schema.svg`), schema.svg, null)
        await schreibeSicher(join(lb, b.nr, 'Dateien', `${b.nr}-A_Schema.cdx`), schema.cdx, null)
      }
      return { ordner: b.nr }
    } catch (err) {
      return { fehler: meldung(err) }
    }
  }

  // Neuer Eintrag nach Vorlage (nur Format 2): Felder nach kopieFelder, das Reaktionsschema als Datei mit
  // neuem Namen. Text, Fotos und Daten der Vorlage bleiben, wo sie sind.
  async kopiere(vorlage: unknown, daten: unknown): Promise<{ ordner: string } | { fehler: string }> {
    if (typeof vorlage !== 'string' || !gueltigerOrdner(vorlage)) return { fehler: t('Ungültige Anfrage.') }
    const alt = ladeEintragMitText(this.vault, vorlage)?.eintrag
    if (!alt) return { fehler: t('Die Vorlage gibt es nicht mehr.') }
    if (alt.felder.format !== 2) return { fehler: t('Nur Einträge im Datenformat 2 lassen sich als Vorlage nehmen.') }
    const e = this.neueAngaben(daten)
    if ('fehler' in e) return e
    const titel = e.titel || 'ohne Titel'
    const felder = kopieFelder(alt.felder, { ...e, titel })
    const lb = join(this.vault, 'Laborbuch')
    try {
      await legeEintragAn(lb, e, { felder, von: alt.nr })
      this.kuerzelAusErsterNummer(e.nr)
      // Schema und die Strukturdatei gleichen Namens mitnehmen, ohne Vorhandenes zu überschreiben
      const altAnsaetze = Array.isArray(alt.felder.ansaetze) ? (alt.felder.ansaetze as Record<string, unknown>[]) : []
      for (const a of altAnsaetze) {
        const schema = typeof a?.schema === 'string' ? a.schema : ''
        if (!schema.startsWith('Dateien/')) continue
        const stamm = schema.slice(0, schema.length - extname(schema).length)
        const neuStamm = neuerSchemaName(stamm, alt.nr, e.nr)
        for (const endung of new Set([extname(schema), '.ket', '.cdx', '.cdxml', '.rxn', '.mol'])) {
          const quelle = sichererPfad(this.vault, `Laborbuch/${vorlage}/${stamm}${endung}`)
          if (!quelle) continue
          await fsp.mkdir(join(lb, e.nr, 'Dateien'), { recursive: true })
          await schreibeSicher(join(lb, e.nr, ...`${neuStamm}${endung}`.split('/')), await fsp.readFile(quelle), null)
        }
      }
      return { ordner: e.nr }
    } catch (err) {
      return { fehler: meldung(err) }
    }
  }

  // Karte unter ## Claude als überholt kennzeichnen; der alte Wortlaut bleibt (shared/karten.ts markiereKarte)
  async karteBerichtigen(ordner: unknown, titel: string, vermerk: string): Promise<{ ok: true } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { fehler: t('Den Eintrag gibt es nicht.') }
    try {
      const r = await vermerkeKarte(datei, titel, vermerk)
      if (r === 'fehlt') return { fehler: `Unter ## Claude gibt es keine Karte mit dem Titel "${titel}" (wörtlich wie in eintrag_lesen).` }
      if (r === 'schon') return { fehler: `Die Karte "${titel}" ist schon als überholt gekennzeichnet.` }
      return { ok: true }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Karte von Claude unter ## Claude (Text siehe shared/karten.ts)
  async karteSchreiben(ordner: unknown, karte: string): Promise<{ ok: true } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { fehler: t('Den Eintrag gibt es nicht.') }
    try {
      await haengeKarteAn(datei, karte)
      return { ok: true }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Bilder eines Eintrags für den Kasten "Daten" (Wunsch vom 25.10.2026: alle Bilder an einem Ort, auch die
  // von Claude): Bilddateien direkt in Dateien\, ohne die Reaktionsschemata (die zeigt der Kasten oben) und ohne die
  // Strukturen aus ChemDraw (…_ChemDraw1.png/.svg; die stehen in der Beschreibung, Entscheidung). Reihenfolge wie
  // aufgenommen, das erste links, das letzte rechts (bis 30.10.2026 neueste zuerst, Wunsch)
  async bilder(ordner: unknown): Promise<{ pfad: string; name: string; groesse: number; zeit: number }[] | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    const dateien = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    let namen: string[] = []
    try {
      namen = await fsp.readdir(dateien)
    } catch {
      return []
    }
    const aus: { pfad: string; name: string; groesse: number; zeit: number }[] = []
    for (const name of namen) {
      if (name.startsWith('.') || !BILD_ENDUNGEN.has(extname(name).toLowerCase()) || /_(Schema(_\d+)?|ChemDraw\d+)\.(svg|png)$/i.test(name)) continue
      try {
        const st = await fsp.stat(join(dateien, name))
        if (st.isFile()) aus.push({ pfad: `Dateien/${name}`, name, groesse: st.size, zeit: st.mtimeMs })
      } catch {
        /* inzwischen weg */
      }
    }
    return aus.sort((a, b) => a.zeit - b.zeit || a.name.localeCompare(b.name, undefined, { numeric: true }))
  }

  // Bild entfernen (Wunsch vom 28.10.2026): die Datei kommt nach Laborbuch\_Papierkorb\<Nummer>_Bilder, wie
  // ganze Einträge; nichts wird gelöscht. Steht das Bild in der Beschreibung, bleibt es, sonst fehlte es dort.
  async bildInPapierkorb(ordner: unknown, pfad: unknown): Promise<{ ziel: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || ordner.startsWith('_')) return { fehler: t('Ungültige Anfrage.') }
    if (typeof pfad !== 'string' || !/^Dateien\/[^/\\]+$/.test(pfad) || pfad.includes('..') || !BILD_ENDUNGEN.has(extname(pfad).toLowerCase())) return { fehler: t('Ungültige Anfrage.') }
    const notiz = eintragsDatei(this.vault, ordner)
    if (!notiz) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const name = pfad.slice('Dateien/'.length)
    const quelle = join(this.vault, 'Laborbuch', ordner, 'Dateien', name)
    if (!existsSync(quelle)) return { fehler: t('Das Bild gibt es nicht mehr.') }
    try {
      // Verweise in der Beschreibung (auch der eines weiteren Ansatzes, sie steht im Kopf) oder unter daten; die Angaben
      // unter bilder (Text, Ausschnitt) zählen nicht
      const n = zerlegeNotiz(await fsp.readFile(notiz, 'utf8'))
      const { daten, ansaetze } = kopfWerte(n.kopf)
      const inAnsatz = Array.isArray(ansaetze) && ansaetze.some((a) => typeof a?.beschreibung === 'string' && a.beschreibung.includes(name))
      if (n.rest.includes(name) || inAnsatz || (Array.isArray(daten) && JSON.stringify(daten).includes(name))) return { fehler: t('{name} steht in der Beschreibung oder unter Daten; dort zuerst herausnehmen.', { name }) }
      const korb = join(this.vault, 'Laborbuch', '_Papierkorb', `${ordner}_Bilder`)
      await fsp.mkdir(korb, { recursive: true })
      const ziel = `${zeitstempel()}_${name}`
      if (existsSync(join(korb, ziel))) return { fehler: t('Im Papierkorb liegt schon ein Ordner mit diesem Namen. Bitte gleich noch einmal.') }
      await fsp.rename(quelle, join(korb, ziel))
      return { ziel: `Laborbuch/_Papierkorb/${ordner}_Bilder/${ziel}` }
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { fehler: t('Ein Programm hat das Bild noch offen. Bitte schließen und noch einmal.') }
      return { fehler: meldung(e) }
    }
  }

  // Ansatz mit seiner Beschreibung und seinen Bildern entfernen (seit 10.11.2026; die Rechnung steht in
  // ansatzEntfernen.ts). Nichts wird gelöscht. Reihenfolge: erst die Sicherung in den Papierkorb, dann die Notiz,
  // zuletzt die Bilder. Scheitert ein Schritt, fehlt nichts: Ohne Sicherung wird die Notiz nicht geschrieben, und ein
  // Bild, das sich nicht verschieben lässt, bleibt unter Dateien (es gehört dann zum ersten Ansatz).
  // stempel: Fassung, die der Aufrufer gesehen hat; ist die Notiz inzwischen anders, wird nichts getan.
  async ansatzEntfernen(ordner: unknown, stempel: unknown, ansatz: unknown): Promise<AnsatzWegAntwort> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || ordner.startsWith('_') || !istStempel(stempel) || typeof ansatz !== 'string') return { ok: false, fehler: t('Ungültige Anfrage.') }
    const pfad = eintragsDatei(this.vault, ordner)
    if (!pfad) return { ok: false, fehler: t('Den Eintrag gibt es nicht mehr.'), geschrieben: false }
    let geschrieben = false
    try {
      const bilder = await this.bilder(ordner)
      if (!Array.isArray(bilder)) return { ok: false, fehler: bilder.fehler, geschrieben }
      const jetzt = await leseMitStempel(pfad)
      if (jetzt.stempel.sha256 !== stempel.sha256) return { ok: false, fehler: t('Der Eintrag wurde inzwischen geändert. Bitte noch einmal versuchen.'), geschrieben }
      const wann = zeitstempel()
      const r = ohneAnsatz(jetzt.text, ansatz, bilder, wann, ordner)
      if ('fehler' in r) return { ok: false, fehler: r.fehler, geschrieben }
      const korb = join(this.vault, 'Laborbuch', '_Papierkorb')
      const sicherung = `${ordner}_Ansaetze/${wann}_${r.name.replace(/[^\w.-]+/g, '_')}.md`
      await fsp.mkdir(join(korb, `${ordner}_Ansaetze`), { recursive: true })
      await schreibeSicher(join(korb, sicherung), r.sicherung, null)
      try {
        await schreibeSicher(pfad, r.text, jetzt.stempel)
      } catch (e) {
        // die Notiz ist unverändert: die eben geschriebene Sicherung wäre irreführend
        await fsp.rm(join(korb, sicherung), { force: true })
        throw e
      }
      geschrieben = true
      const offen: string[] = []
      const weg: string[] = []
      if (r.bilderWeg.length) await fsp.mkdir(join(korb, `${ordner}_Bilder`), { recursive: true })
      for (const b of r.bilderWeg) {
        try {
          await fsp.rename(join(this.vault, 'Laborbuch', ordner, 'Dateien', b.name), join(korb, `${ordner}_Bilder`, b.ziel))
          weg.push(b.name)
        } catch {
          offen.push(b.name)
        }
      }
      const eintrag = await this.lade(ordner)
      if (!eintrag) return { ok: false, fehler: t('Der Eintrag ließ sich nach dem Speichern nicht lesen.'), geschrieben }
      return {
        ok: true,
        eintrag,
        liste: ladeListe(this.vault),
        id: r.id,
        name: r.name,
        stoffe: r.stoffe,
        produkte: r.produkte,
        beschreibung: r.beschreibung,
        bilderWeg: weg,
        bilderBleiben: r.bilderBleiben,
        verwaist: r.verwaist,
        sicherung: `Laborbuch/_Papierkorb/${sicherung}`,
        ...(offen.length
          ? { hinweis: t('{n} Bilder ließen sich nicht in den Papierkorb verschieben (in einem anderen Programm offen?): {namen}. Sie liegen weiter unter Dateien und gehören jetzt zum ersten Ansatz.', { n: offen.length, namen: offen.join(', ') }) }
          : {})
      }
    } catch (e) {
      return { ok: false, fehler: meldung(e), geschrieben }
    }
  }

  // Bild durch eine neue Fassung ersetzen (Werkzeug datei_ablegen mit ersetzt, seit 02.11.2026): die alte kommt wie beim
  // Entfernen nach Laborbuch\_Papierkorb\<Nummer>_Bilder, die neue bekommt ihren Namen. So bleiben Unterschrift,
  // Beschriftungen, Platz in der Reihenfolge und Verweise in der Beschreibung.
  async ersetzeBild(ordner: unknown, quelle: string, alt: string): Promise<{ pfad: string; alt: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || ordner.startsWith('_')) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht.') }
    const name = alt.replace(/^.*[\\/]/, '')
    if (!name || name.startsWith('.') || !BILD_ENDUNGEN.has(extname(name).toLowerCase())) return { fehler: t('{name} ist kein Bild unter Dateien.', { name: alt }) }
    if (extname(quelle).toLowerCase() !== extname(name).toLowerCase()) return { fehler: t('Die neue Fassung braucht dieselbe Endung wie {name}.', { name }) }
    const altPfad = join(this.vault, 'Laborbuch', ordner, 'Dateien', name)
    if (!existsSync(altPfad)) return { fehler: t('{name} gibt es unter Dateien nicht.', { name }) }
    if (resolve(quelle).toLowerCase() === resolve(altPfad).toLowerCase()) return { fehler: t('Das ist schon {name} selbst.', { name }) }
    try {
      const st = await fsp.stat(quelle)
      if (!st.isFile()) return { fehler: t('Das ist keine Datei.') }
      if (st.size > DATEI_MAX) return { fehler: t('Die Datei ist größer als 50 MB.') }
      const daten = await fsp.readFile(quelle)
      const vorher = (await fsp.stat(altPfad)).mtimeMs
      const korb = join(this.vault, 'Laborbuch', '_Papierkorb', `${ordner}_Bilder`)
      await fsp.mkdir(korb, { recursive: true })
      const ziel = `${zeitstempel()}_${name}`
      if (existsSync(join(korb, ziel))) return { fehler: t('Im Papierkorb liegt schon ein Ordner mit diesem Namen. Bitte gleich noch einmal.') }
      await fsp.rename(altPfad, join(korb, ziel))
      try {
        await schreibeSicher(altPfad, daten, null)
        // ohne eigene Reihenfolge stehen die Bilder nach ihrer Zeit: die neue Fassung bekommt die der alten und bleibt an
        // ihrem Platz; +1 s, damit die Nextcloud (rechnet in Sekunden) die Änderung sieht und die Kachel neu lädt
        await fsp.utimes(altPfad, new Date(), (vorher + 1000) / 1000).catch(() => undefined)
      } catch (e) {
        await fsp.rename(join(korb, ziel), altPfad).catch(() => undefined) // ging nicht: die alte Fassung zurück
        throw e
      }
      return { pfad: `Laborbuch/${ordner}/Dateien/${name}`, alt: `Laborbuch/_Papierkorb/${ordner}_Bilder/${ziel}` }
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { fehler: t('Ein Programm hat das Bild noch offen. Bitte schließen und noch einmal.') }
      return { fehler: meldung(e) }
    }
  }

  // Vorschau der Umstellung auf Format 2; geschrieben wird erst mit umstellen und dem Stempel dieser Vorschau
  async umstellenVorschau(ordner: unknown): Promise<UmstellungsVorschau | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    try {
      const jetzt = await leseMitStempel(datei)
      const { text: _neu, ...vorschau } = umgestellt(jetzt.text)
      return { ...vorschau, stempel: jetzt.stempel }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Umstellen, aber nur, wenn die Datei noch genau die aus der Vorschau ist (sonst neue Vorschau nötig)
  async umstellen(ordner: unknown, stempel: unknown): Promise<SpeicherAntwort> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || !istStempel(stempel)) return { ok: false, fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { ok: false, fehler: t('Den Eintrag gibt es nicht mehr.') }
    try {
      const jetzt = await leseMitStempel(datei)
      if (jetzt.stempel.sha256 !== stempel.sha256) return { ok: false, fehler: t('Der Eintrag wurde seit der Vorschau geändert. Bitte die Vorschau neu öffnen.') }
      await schreibeSicher(datei, umgestellt(jetzt.text).text, jetzt.stempel)
      const eintrag = await this.lade(ordner)
      if (!eintrag) return { ok: false, fehler: t('Der Eintrag ließ sich nach dem Umstellen nicht lesen.') }
      return { ok: true, eintrag, zusammengefuehrt: false }
    } catch (e) {
      return { ok: false, fehler: meldung(e) }
    }
  }

  // Eintrag in der Liste verschieben: vor einen anderen oder (vor = null) ans Ende. Gespeichert wird die ganze
  // Reihenfolge; hat der andere Rechner sie inzwischen geändert, wird die Verschiebung auf dessen Fassung angewandt.
  async verschiebe(ordner: unknown, vor: unknown): Promise<{ liste: EintragKurz[] } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || (vor !== null && (typeof vor !== 'string' || !gueltigerOrdner(vor)))) {
      return { fehler: t('Ungültige Anfrage.') }
    }
    const pfad = reihenfolgePfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel } | null = null
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        const jetzt = ordne(ladeListeRoh(this.vault), geladen ? leseReihenfolge(geladen.text) : []).map((x) => x.ordner)
        if (!jetzt.includes(ordner) || (vor !== null && !jetzt.includes(vor))) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
        try {
          await schreibeSicher(pfad, reihenfolgeText(verschiebe(jetzt, ordner, vor), geladen ? leseAngepinnt(geladen.text) : []), geladen?.stempel ?? null)
          return { liste: ladeListe(this.vault) }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Eintrag oben in der Seitenleiste anheften oder lösen (angepinnt in reihenfolge.json, für beide Rechner)
  async pinne(ordner: unknown, an: unknown): Promise<{ liste: EintragKurz[] } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof an !== 'boolean') return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const pfad = reihenfolgePfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel } | null = null
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        const reihe = geladen ? leseReihenfolge(geladen.text) : []
        const pins = (geladen ? leseAngepinnt(geladen.text) : []).filter((x) => x !== ordner)
        // neu Angeheftetes kommt oben dazu
        const neu = an ? [ordner, ...pins] : pins
        try {
          await schreibeSicher(pfad, reihenfolgeText(reihe.length ? reihe : ordne(ladeListeRoh(this.vault), []).map((x) => x.ordner), neu), geladen?.stempel ?? null)
          return { liste: ladeListe(this.vault) }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Eintrag löschen heißt: der ganze Ordner kommt nach Laborbuch\_Papierkorb\<Nummer>_<Zeit> (Wunsch vom
  // 25.10.2026, Rechtsklick in der Seitenleiste). Nichts wird gelöscht; zurück geht es durch Zurückschieben.
  async inPapierkorb(ordner: unknown): Promise<{ liste: EintragKurz[]; ziel: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || ordner.startsWith('_') || ordner === 'Eingang') return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const korb = join(this.vault, 'Laborbuch', '_Papierkorb')
    const name = `${ordner}_${zeitstempel()}`
    try {
      await fsp.mkdir(korb, { recursive: true })
      if (existsSync(join(korb, name))) return { fehler: t('Im Papierkorb liegt schon ein Ordner mit diesem Namen. Bitte gleich noch einmal.') }
      await fsp.rename(join(this.vault, 'Laborbuch', ordner), join(korb, name))
      return { liste: ladeListe(this.vault), ziel: `Laborbuch/_Papierkorb/${name}` }
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return { fehler: t('Ein Programm hat noch eine Datei aus dem Eintrag offen (z. B. ChemDraw). Bitte schließen und noch einmal.') }
      return { fehler: meldung(e) }
    }
  }

  // Eintrag aus dem Papierkorb zurück (Rückgängig nach dem Löschen): ziel wie von inPapierkorb geliefert; nur, wenn es
  // den Eintrag unter seinem Namen nicht inzwischen wieder gibt
  async ausPapierkorb(ziel: unknown): Promise<{ liste: EintragKurz[]; ordner: string } | { fehler: string }> {
    const m = typeof ziel === 'string' ? /^Laborbuch\/_Papierkorb\/(.+)_\d{4}-\d{2}-\d{2}_\d{6}$/.exec(ziel) : null
    const ordner = m?.[1]
    if (!m || !ordner || !gueltigerOrdner(ordner) || ordner.startsWith('_')) return { fehler: t('Ungültige Anfrage.') }
    const von = join(this.vault, ...String(ziel).split('/'))
    const nach = join(this.vault, 'Laborbuch', ordner)
    if (!existsSync(von)) return { fehler: t('Der Eintrag liegt nicht mehr im Papierkorb.') }
    if (existsSync(nach)) return { fehler: t('Es gibt schon wieder einen Eintrag {nr}; der alte bleibt im Papierkorb.', { nr: ordner }) }
    try {
      await fsp.rename(von, nach)
      return { liste: ladeListe(this.vault), ordner }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Reihenfolge der Projekte in der Projektliste (Ziehen in der Seitenleiste); Namen, die fehlen, bleiben hinten
  async ordneProjekte(namen: unknown): Promise<{ projekte: Projekt[] } | { fehler: string }> {
    if (!Array.isArray(namen) || !namen.every((n) => typeof n === 'string')) return { fehler: t('Ungültige Anfrage.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        const geladen = await leseMitStempel(pfad)
        try {
          await schreibeSicher(pfad, ordneProjekteIn(geladen.text, namen as string[]), geladen.stempel)
          return { projekte: ladeProjekte(this.vault) }
        } catch (e) {
          if (e instanceof DateiGeaendertFehler && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Laborbuchnummer ändern (siehe umbenennen.ts), nur wenn die Notiz noch der Stand mit diesem Stempel ist.
  // Danach steht der Eintrag in reihenfolge.json an derselben Stelle.
  async umbenennen(ordner: unknown, stempel: unknown, neu: unknown): Promise<{ ordner: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || !istStempel(stempel) || typeof neu !== 'string') return { fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const nr = neu.trim()
    if (!gueltigeNummer(nr)) return { fehler: t('Die Nummer darf Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. ST201.') }
    try {
      const jetzt = await leseMitStempel(datei)
      if (jetzt.stempel.sha256 !== stempel.sha256) return { fehler: t('Der Eintrag wurde inzwischen geändert. Bitte noch einmal versuchen.') }
      const werte = kopfWerte(zerlegeNotiz(jetzt.text).kopf)
      if (!istFormat2(werte)) return { fehler: t('Nur Einträge im Datenformat 2 lassen sich umbenennen.') }
      const alt = String(werte.nr ?? '') || ordner
      if (nr === alt && nr === ordner) return { fehler: t('{nr} ist schon die Nummer.', { nr }) }
      const gleich = (a: string) => a.toLowerCase() === nr.toLowerCase()
      const nurSchreibweise = gleich(ordner)
      if (ladeListeRoh(this.vault).some((x) => x.ordner !== ordner && (gleich(x.nr) || gleich(x.ordner))) || (!nurSchreibweise && existsSync(join(this.vault, 'Laborbuch', nr)))) {
        return { fehler: t('{name} gibt es schon.', { name: nr }) }
      }
      await benenneEintragUm(join(this.vault, 'Laborbuch'), ordner, nr, umbenannterText(jetzt.text, alt, nr), jetzt.stempel)
      await this.ersetzeInReihenfolge(ordner, nr)
      await this.ersetzeQuellen(nr, alt, nr)
      return { ordner: nr }
    } catch (e) {
      return { fehler: e instanceof UmbenennenFehler ? e.message : meldung(e) }
    }
  }

  // Verweise anderer Einträge (quelle: ST240-A) auf die neue Nummer umschreiben (seit 10.11.2026, vorher löste nur der
  // Stammbaum sie über nr_frueher auf). Klappt es bei einem Eintrag nicht (gerade anderswo gespeichert), bleibt sein
  // Verweis alt; der Stammbaum findet ihn weiter.
  private async ersetzeQuellen(selbst: string, alt: string, neu: string): Promise<number> {
    let n = 0
    for (const x of ladeListeRoh(this.vault)) {
      if (x.ordner === selbst) continue
      try {
        const e = await this.lade(x.ordner)
        if (!e || !istFormat2(e.felder)) continue
        const aenderungen: Aenderung[] = []
        const ansaetze = Array.isArray(e.felder.ansaetze) ? e.felder.ansaetze : []
        ansaetze.forEach((a: unknown, i: number) => {
          const stoffe = a && typeof a === 'object' && Array.isArray((a as Record<string, unknown>).stoffe) ? ((a as Record<string, unknown>).stoffe as unknown[]) : []
          stoffe.forEach((z, j) => {
            const q = z && typeof z === 'object' ? (z as Record<string, unknown>).quelle : undefined
            if (typeof q !== 'string') return
            const um = umbenannteId(q, alt, neu)
            if (um !== q) aenderungen.push({ art: 'setze', pfad: ['ansaetze', i, 'stoffe', j, 'quelle'], wert: um })
          })
        })
        if (!aenderungen.length) continue
        const r = await this.speichere(x.ordner, e.stempel, aenderungen)
        if (r.ok) n += aenderungen.length
      } catch {
        /* dieser Eintrag behält den alten Verweis */
      }
    }
    return n
  }

  // alten Ordnernamen in reihenfolge.json durch den neuen ersetzen; klappt das nicht, steht der Eintrag nur woanders
  private async ersetzeInReihenfolge(alt: string, neu: string): Promise<void> {
    const pfad = reihenfolgePfad(this.vault)
    for (let versuch = 1; versuch <= 3; versuch++) {
      let geladen: { text: string; stempel: Stempel }
      try {
        geladen = await leseMitStempel(pfad)
      } catch {
        return
      }
      const reihe = leseReihenfolge(geladen.text)
      const pins = leseAngepinnt(geladen.text)
      if (!reihe.includes(alt) && !pins.includes(alt)) return
      const um = (x: string) => (x === alt ? neu : x)
      try {
        await schreibeSicher(pfad, reihenfolgeText(reihe.map(um), pins.map(um)), geladen.stempel)
        return
      } catch (e) {
        if (!(e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler)) return
      }
    }
  }

  // projekt: Kürzel wie im gewählten Projekt (Testreaktionen bekommen TRxxx)
  naechsteNummer(projekt?: unknown): string {
    const liste = ladeListe(this.vault)
    return naechsteNummer(
      liste.map((e) => e.nr),
      ladeLetzteNummer(this.vault),
      this.kuerzel() || '',
      typeof projekt === 'string' && projekt ? liste.filter((e) => e.projekt === projekt).map((e) => e.nr) : []
    )
  }

  async speichereBeschreibung(ordner: unknown, stempel: unknown, alt: unknown, neu: unknown): Promise<SpeicherAntwort> {
    const gueltig = typeof ordner === 'string' && gueltigerOrdner(ordner) && istStempel(stempel) && typeof alt === 'string' && typeof neu === 'string'
    if (!gueltig || neu.length > 2_000_000) return { ok: false, fehler: t('Ungültige Anfrage.') }
    const datei = eintragsDatei(this.vault, ordner)
    if (!datei) return { ok: false, fehler: t('Den Eintrag gibt es nicht mehr.') }
    try {
      const r = await speichereBeschreibung(datei, stempel, alt, neu)
      const eintrag = await this.lade(ordner)
      if (!eintrag) return { ok: false, fehler: t('Der Eintrag ließ sich nach dem Speichern nicht lesen.') }
      return r.ok ? { ok: true, eintrag, zusammengefuehrt: r.zusammengefuehrt } : { ok: false, textKonflikt: r.jetztText, eintrag }
    } catch (e) {
      return { ok: false, fehler: meldung(e) }
    }
  }

  // Legt eine Datei (Foto, PDF) in Laborbuch\<ordner>\Dateien ab, ohne Vorhandenes zu überschreiben
  async legeDateiAb(ordner: unknown, name: unknown, daten: unknown): Promise<{ pfad: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof name !== 'string' || !(daten instanceof Uint8Array)) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    if (daten.byteLength > DATEI_MAX) return { fehler: t('Die Datei ist größer als 50 MB.') }
    const basis = dateiname(name)
    if (!basis) return { fehler: t('Nur Bilder und PDF lassen sich hier ablegen.') }
    const ziel = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    try {
      await fsp.mkdir(ziel, { recursive: true })
      const endung = extname(basis)
      const stamm = basis.slice(0, basis.length - endung.length)
      for (let i = 1; i < 100; i++) {
        const datei = i === 1 ? basis : `${stamm}_${i}${endung}`
        if (existsSync(join(ziel, datei))) continue
        try {
          await schreibeSicher(join(ziel, datei), daten, null)
          return { pfad: `Laborbuch/${ordner}/Dateien/${datei}` }
        } catch (e) {
          if (!(e instanceof DateiExistiertFehler)) throw e
        }
      }
      return { fehler: t('Kein freier Dateiname gefunden.') }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Struktur aus ChemDraw, in die Beschreibung eingefügt: die Originaldatei (.cdx) und ihr Bild (.svg, gezeichnet von
  // zeichne, also von ChemDraw selbst) mit gleichem Namen in Dateien\, z. B. ST201_ChemDraw1.cdx und .svg. Belegte
  // Namen werden übersprungen. Gibt es kein Bild, wird die eben angelegte .cdx wieder entfernt.
  async legeStrukturAb(ordner: unknown, cdx: Uint8Array, zeichne: (datei: string) => Promise<string>): Promise<{ pfad: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || !cdx.byteLength) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    if (cdx.byteLength > STRUKTUR_MAX) return { fehler: t('Die Struktur ist größer als 20 MB.') }
    const ziel = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    let angelegt: string | null = null
    try {
      await fsp.mkdir(ziel, { recursive: true })
      const belegt = new Set((await fsp.readdir(ziel)).map((n) => n.slice(0, n.length - extname(n).length).toLowerCase()))
      for (let i = 1; i < 1000 && !angelegt; i++) {
        const stamm = `${ordner}_ChemDraw${i}`
        if (belegt.has(stamm.toLowerCase())) continue
        try {
          await schreibeSicher(join(ziel, `${stamm}.cdx`), cdx, null)
          angelegt = stamm
        } catch (e) {
          if (!(e instanceof DateiExistiertFehler)) throw e
        }
      }
      if (!angelegt) return { fehler: t('Kein freier Dateiname gefunden.') }
      const svg = await zeichne(join(ziel, `${angelegt}.cdx`))
      if (!istSvg(svg)) throw new Error(t('ChemDraw hat kein gültiges Bild geliefert.'))
      await schreibeSicher(join(ziel, `${angelegt}.svg`), svg, null)
      return { pfad: `Laborbuch/${ordner}/Dateien/${angelegt}.svg` }
    } catch (e) {
      if (angelegt) await fsp.rm(join(ziel, `${angelegt}.cdx`), { force: true }).catch(() => undefined)
      return { fehler: t('Die Struktur ließ sich nicht einfügen: {grund}', { grund: meldung(e) }) }
    }
  }

  // Struktur in der Beschreibung kopiert und eingefügt (Wunsch vom 04.11.2026: „verändert sich auch die obere
  // Struktur“): die Kopie bekommt eine eigene ChemDraw-Datei. .cdx (oder .cdxml) und Bild (das .svg, sonst das .png
  // aus der Übertragung) kommen unter dem nächsten freien Namen in Dateien\ des Eintrags, in den eingefügt wird, auch
  // aus einem anderen Eintrag. keine: true, wenn das Bild keine ChemDraw-Datei hat (dann einfach einfügen).
  async kopiereStruktur(bild: unknown, ordner: unknown): Promise<{ pfad: string } | { fehler: string } | { keine: true }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    const s = this.strukturZuBild(bild)
    if (!s) return { keine: true }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const quelleBild = existsSync(s.svg) ? s.svg : join(this.vault, ...String(bild).split('/'))
    const ziel = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    const cdxEndung = extname(s.cdx).toLowerCase()
    const bildEndung = extname(quelleBild).toLowerCase()
    let angelegt: string | null = null
    try {
      const cdx = await fsp.readFile(s.cdx)
      const inhalt = await fsp.readFile(quelleBild)
      if (cdx.byteLength > STRUKTUR_MAX) return { fehler: t('Die Struktur ist größer als 20 MB.') }
      await fsp.mkdir(ziel, { recursive: true })
      const belegt = new Set((await fsp.readdir(ziel)).map((n) => n.slice(0, n.length - extname(n).length).toLowerCase()))
      for (let i = 1; i < 1000 && !angelegt; i++) {
        const stamm = `${ordner}_ChemDraw${i}`
        if (belegt.has(stamm.toLowerCase())) continue
        try {
          await schreibeSicher(join(ziel, stamm + cdxEndung), cdx, null)
          angelegt = stamm
        } catch (e) {
          if (!(e instanceof DateiExistiertFehler)) throw e
        }
      }
      if (!angelegt) return { fehler: t('Kein freier Dateiname gefunden.') }
      await schreibeSicher(join(ziel, angelegt + bildEndung), inhalt, null)
      return { pfad: `Laborbuch/${ordner}/Dateien/${angelegt}${bildEndung}` }
    } catch (e) {
      if (angelegt) await fsp.rm(join(ziel, angelegt + cdxEndung), { force: true }).catch(() => undefined)
      return { fehler: t('Die Struktur ließ sich nicht kopieren: {grund}', { grund: meldung(e) }) }
    }
  }

  // ChemDraw-Datei zu einem Bild in Dateien\ (gleicher Name mit .cdx oder .cdxml), z. B. zu ST201_ChemDraw1.svg oder
  // zu ST201_F001_ChemDraw1.png aus der Übertragung; bild ist der Pfad ab dem Vault
  strukturZuBild(bild: unknown): { cdx: string; svg: string; svgPfad: string } | null {
    // Notizbuch (12.11.2026): Strukturen liegen mit ihrer .cdx in Laborbuch\_Notizbuch\<Name>\
    const nb = typeof bild === 'string' ? /^Laborbuch\/_Notizbuch\/([^/]+)\/([^/]+)\.(png|svg)$/i.exec(bild) : null
    if (nb) {
      if (gueltigerNbName(nb[1]) !== nb[1] || !/^[\p{L}\p{N} ._-]+$/u.test(nb[2])) return null
      const ziel = join(this.vault, 'Laborbuch', '_Notizbuch', nb[1])
      const cdx = ['.cdx', '.cdxml'].map((e) => join(ziel, nb[2] + e)).find((x) => existsSync(x))
      return cdx ? { cdx, svg: join(ziel, `${nb[2]}.svg`), svgPfad: `Laborbuch/_Notizbuch/${nb[1]}/${nb[2]}.svg` } : null
    }
    const m = typeof bild === 'string' ? /^Laborbuch\/([^/]+)\/Dateien\/([^/]+)\.(png|svg)$/i.exec(bild) : null
    if (!m || !gueltigerOrdner(m[1]) || !/^[\p{L}\p{N} ._-]+$/u.test(m[2])) return null
    const ziel = join(this.vault, 'Laborbuch', m[1], 'Dateien')
    const cdx = ['.cdx', '.cdxml'].map((e) => join(ziel, m[2] + e)).find((p) => existsSync(p))
    if (!cdx) return null
    return { cdx, svg: join(ziel, `${m[2]}.svg`), svgPfad: `Laborbuch/${m[1]}/Dateien/${m[2]}.svg` }
  }

  // Bild einer ChemDraw-Datei neu zeichnen, wenn sie nach dem Bild gespeichert wurde (bei einem Bild aus der
  // Übertragung, das nur als .png da ist: nach seit, der Zeit der Datei beim Öffnen). Neu gezeichnet wird immer das
  // .svg; ein .png aus der Übertragung bleibt, wie es ist.
  async strukturBildAuffrischen(bild: unknown, seit: unknown, zeichne: (datei: string) => Promise<string>): Promise<{ bild: string; neu: boolean } | { fehler: string }> {
    const s = this.strukturZuBild(bild)
    if (!s) return { fehler: t('Zu diesem Bild gibt es keine ChemDraw-Datei.') }
    try {
      const cdxZeit = (await fsp.stat(s.cdx)).mtimeMs
      const svgZeit = existsSync(s.svg) ? (await fsp.stat(s.svg)).mtimeMs : null
      const bezug = svgZeit ?? (typeof seit === 'number' ? seit : null)
      if (bezug === null || cdxZeit <= bezug) return { bild: svgZeit === null ? String(bild) : s.svgPfad, neu: false }
      const svg = await zeichne(s.cdx)
      if (!istSvg(svg)) throw new Error(t('ChemDraw hat kein gültiges Bild geliefert.'))
      await schreibeSicher(s.svg, svg, await aktuellerStempel(s.svg))
      return { bild: s.svgPfad, neu: true }
    } catch (e) {
      return { fehler: t('Das Bild ließ sich nicht neu zeichnen: {grund}', { grund: meldung(e) }) }
    }
  }

  // Auswertung von Laborbuch NMR im Eintrag (Dateien\<Messung>.nmr.json): lesen und schreiben. Die Datei gehört der
  // App; ersetzt wird sie nur, wenn sie seit dem Lesen unverändert ist.
  private nmrDatei(ordner: unknown, name: unknown): string | null {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof name !== 'string' || !/^[\p{L}\p{N} ._()-]{1,140}\.nmr\.json$/u.test(name)) return null
    if (!eintragsDatei(this.vault, ordner)) return null
    return join(this.vault, 'Laborbuch', ordner, 'Dateien', name)
  }
  async leseNmrAuswertung(ordner: unknown, name: unknown): Promise<{ daten: unknown; stempel: Stempel } | null> {
    const pfad = this.nmrDatei(ordner, name)
    if (!pfad || !existsSync(pfad)) return null
    try {
      const g = await leseMitStempel(pfad)
      return { daten: JSON.parse(g.text), stempel: g.stempel }
    } catch {
      return null
    }
  }
  async speichereNmrAuswertung(ordner: unknown, name: unknown, daten: unknown, stempel: unknown): Promise<{ stempel: Stempel } | { fehler: string }> {
    const pfad = this.nmrDatei(ordner, name)
    if (!pfad) return { fehler: t('Ungültige Anfrage.') }
    const text = JSON.stringify(daten, null, 1) + '\n'
    if (text.length > 1024 * 1024) return { fehler: t('Die Auswertung ist größer als 1 MB.') }
    try {
      await fsp.mkdir(join(this.vault, 'Laborbuch', String(ordner), 'Dateien'), { recursive: true })
      return { stempel: await schreibeSicher(pfad, text, istStempel(stempel) ? stempel : null) }
    } catch (e) {
      if (e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) return { fehler: t('Die Auswertung wurde inzwischen anderswo gespeichert (anderer Rechner). Bitte das Fenster schließen und neu öffnen.') }
      return { fehler: meldung(e) }
    }
  }

  // ChemDraw-Datei eines Ansatzes zum Bearbeiten in ChemDraw: die im Ansatz vermerkte (Feld chemdraw), sonst die
  // neueste vorhandene (aus der Übertragung oder schon einmal hier angelegt), wenn sie nicht älter ist als die letzte
  // Zeichnung aus Ketcher (.ket), sonst eine neue aus der jetzigen Zeichnung (cdx als base64 vom Zeichner) oder eine
  // leere. Vorhandenes wird nie überschrieben.
  // Für ein anderes verbundenes Zeichenprogramm (art = sein Format, z. B. rxn) genauso, nur ohne Feld chemdraw und
  // ohne ChemDraw-Vorlage; inhalt ist dann die Zeichnung im Format des Programms (bei CDX base64).
  // feld: weiteres Zeichenfeld des Ansatzes (2, 3 …; Feld im Ansatz unter schemata), Dateien dann …-<id>-<feld>_Schema
  async strukturDatei(ordner: unknown, id: unknown, inhalt: unknown, art: 'chemdraw' | StrukturFormat, feld: unknown = 1): Promise<{ datei: string; voll: string; neu: boolean } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof id !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(id)) return { fehler: t('Ungültige Anfrage.') }
    if (!gueltigesFeld(feld)) return { fehler: t('Ungültige Anfrage.') }
    const e = await this.lade(ordner)
    if (!e) return { fehler: t('Den Eintrag gibt es nicht.') }
    const ansaetze = Array.isArray(e.felder.ansaetze) ? (e.felder.ansaetze as Record<string, unknown>[]) : []
    const imAnsatz = ansaetze.find((a) => a && String(a.id) === id)
    const weitere = Array.isArray(imAnsatz?.schemata) ? (imAnsatz.schemata as Record<string, unknown>[]) : []
    const ansatz = feld === 1 ? imAnsatz : weitere[feld - 2]
    const basis = join(this.vault, 'Laborbuch', ordner)
    const voll = (rel: string) => join(basis, ...rel.split('/'))
    const ergebnis = (rel: string, neu: boolean) => ({ datei: rel, voll: voll(rel), neu })
    const chemdraw = art === 'chemdraw'
    const endungen = chemdraw ? /^(_\d+)?\.cdx(ml)?$/i : new RegExp(`^(_\\d+)?\\.${art}$`, 'i')
    const vermerkt = chemdraw && typeof ansatz?.chemdraw === 'string' ? ansatz.chemdraw : ''
    if (/^Dateien\/[^/\\]+\.cdx(ml)?$/i.test(vermerkt) && existsSync(voll(vermerkt))) return ergebnis(vermerkt, false)
    const stamm = `Dateien/${schemaStammVon(ordner, id, feld)}`
    const schemaStamm = typeof ansatz?.schema === 'string' && /^Dateien\/[^/\\]+$/.test(ansatz.schema) ? ansatz.schema.replace(/\.[^./]+$/, '') : null
    const zeit = (rel: string) => {
      try {
        return statSync(voll(rel)).mtimeMs
      } catch {
        return -1
      }
    }
    const ketZeit = zeit(stamm + '.ket')
    let namen: string[] = []
    try {
      namen = readdirSync(join(basis, 'Dateien'))
    } catch {
      namen = []
    }
    const staemme = [stamm, schemaStamm].filter((x): x is string => !!x).map((x) => x.slice('Dateien/'.length))
    const passend = namen
      .filter((n) => staemme.some((st) => n.toLowerCase().startsWith(st.toLowerCase()) && endungen.test(n.slice(st.length))))
      .map((n) => ({ rel: `Dateien/${n}`, t: zeit(`Dateien/${n}`) }))
      .filter((x) => x.t >= ketZeit)
      .sort((a, b) => b.t - a.t)
    if (passend.length) return ergebnis(passend[0].rel, false)
    // ohne Zeichnung: leeres Dokument aus der ChemDraw-Vorlage in Laborbuch\_Vorlagen (z. B. die der Angewandten,
    // .cds oder .cdx, gilt über die Nextcloud auf beiden Rechnern), sonst ein leeres ChemDraw-Dokument
    const gegeben = typeof inhalt === 'string' && inhalt.length > 0 && inhalt.length < 20_000_000 ? inhalt : null
    const binaer = chemdraw || art === 'cdx'
    let daten: Buffer | string | null = gegeben && binaer ? Buffer.from(gegeben, 'base64') : gegeben
    if (!daten?.length && chemdraw) {
      const v = this.chemdrawVorlage()
      if (v) daten = await fsp.readFile(v)
    }
    // ohne Inhalt ein leeres Dokument (ein leeres CDX gibt es nur als CDXML)
    const leer = art === 'rxn' ? LEERES_RXN : art === 'mol' ? LEERES_MOL : LEERES_CDXML
    const endung = daten?.length ? (binaer ? '.cdx' : '.' + art) : art === 'rxn' || art === 'mol' ? '.' + art : '.cdxml'
    try {
      await fsp.mkdir(join(basis, 'Dateien'), { recursive: true })
      for (let i = 1; i < 100; i++) {
        const rel = `${stamm}${i === 1 ? '' : '_' + i}${endung}`
        if (existsSync(voll(rel))) continue
        try {
          await schreibeSicher(voll(rel), daten?.length ? daten : leer, null)
          return ergebnis(rel, true)
        } catch (x) {
          if (!(x instanceof DateiExistiertFehler)) throw x
        }
      }
      return { fehler: t('Kein freier Dateiname gefunden.') }
    } catch (x) {
      return { fehler: meldung(x) }
    }
  }

  // Neue ChemDraw-Datei für das Schema eines Ansatzes (Peptid aus der Sequenz gezeichnet): immer ein neuer Name
  // (…_Schema.cdx, …_Schema_2.cdx …), eine vorhandene Zeichnung bleibt unverändert liegen
  async neueSchemaCdx(ordner: unknown, id: unknown, daten: Buffer): Promise<{ datei: string; voll: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof id !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(id)) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const basis = join(this.vault, 'Laborbuch', ordner)
    try {
      await fsp.mkdir(join(basis, 'Dateien'), { recursive: true })
      for (let i = 1; i < 100; i++) {
        const rel = `Dateien/${ordner}-${id}_Schema${i === 1 ? '' : '_' + i}.cdx`
        const voll = join(basis, ...rel.split('/'))
        if (existsSync(voll) || existsSync(voll.replace(/\.cdx$/, '.cdxml'))) continue
        try {
          await schreibeSicher(voll, daten, null)
          return { datei: rel, voll }
        } catch (x) {
          if (!(x instanceof DateiExistiertFehler)) throw x
        }
      }
      return { fehler: t('Kein freier Dateiname gefunden.') }
    } catch (x) {
      return { fehler: meldung(x) }
    }
  }

  // Eigene Eintragsarten (Wunsch vom 07.11.2026, P6): Laborbuch\_Vorlagen\Eintragsarten.json, auf beiden
  // Rechnern gleich; die festen (Organische Synthese, Peptid, Biologie) stehen in shared/bausteine.ts
  private vorlagenDatei(): string {
    return join(this.vault, 'Laborbuch', '_Vorlagen', 'Eintragsarten.json')
  }

  async eintragsVorlagen(): Promise<EintragsVorlage[]> {
    try {
      return leseVorlagen(JSON.parse(await fsp.readFile(this.vorlagenDatei(), 'utf8')))
    } catch {
      return []
    }
  }

  // speichern oder (gleicher Name) ersetzen; leere Bausteine entfernen die Vorlage
  async speichereEintragsVorlage(roh: unknown): Promise<{ vorlagen: EintragsVorlage[] } | { fehler: string }> {
    const neu = leseVorlagen([roh])[0]
    const name = roh && typeof roh === 'object' && typeof (roh as { name?: unknown }).name === 'string' ? (roh as { name: string }).name.trim() : ''
    if (!name) return { fehler: t('Bitte einen Namen für die Vorlage eingeben.') }
    if (VORLAGEN_FEST.some((v) => v.name.toLowerCase() === name.toLowerCase())) return { fehler: t('Diesen Namen hat schon eine feste Vorlage.') }
    const datei = this.vorlagenDatei()
    try {
      await fsp.mkdir(dirname(datei), { recursive: true })
      const stempel = await aktuellerStempel(datei)
      let alle: EintragsVorlage[] = []
      try {
        alle = leseVorlagen(JSON.parse(await fsp.readFile(datei, 'utf8')))
      } catch {
        alle = []
      }
      alle = alle.filter((v) => v.name.toLowerCase() !== name.toLowerCase())
      if (neu) alle.push(neu)
      const text = JSON.stringify({ vorlagen: alle.map(({ name: n, bausteine, synthese, material }) => ({ name: n, bausteine, ...(synthese ? { synthese } : {}), ...(material ? { material } : {}) })) }, null, 2) + '\n'
      await schreibeSicher(datei, text, stempel)
      return { vorlagen: alle }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // ChemDraw-Vorlage für neue Dateien: Laborbuch\_Vorlagen\*.cds oder *.cdx (Stilvorlagen von ChemDraw sind CDX);
  // eine mit "Angew" im Namen geht vor
  chemdrawVorlage(): string | null {
    const ordner = join(this.vault, 'Laborbuch', '_Vorlagen')
    let namen: string[] = []
    try {
      namen = readdirSync(ordner).filter((n) => /\.(cds|cdx)$/i.test(n) && !n.startsWith('.'))
    } catch {
      return null
    }
    namen.sort((a, b) => Number(/angew/i.test(b)) - Number(/angew/i.test(a)) || a.localeCompare(b))
    for (const n of namen) {
      try {
        const kopf = readFileSync(join(ordner, n)).subarray(0, 8).toString('latin1')
        if (kopf === 'VjCD0100') return join(ordner, n)
      } catch {
        /* nächste */
      }
    }
    return null
  }

  // Eingang: Laborbuch\Eingang\, z. B. Fotos vom Handy über die Nextcloud. Nur Bilder, neueste zuerst. Mit fuer
  // (Eintragsordner): ein Foto, dessen Name mit der Nummer eines anderen Eintrags beginnt, bleibt weg; die Fotos des
  // Eintrags stehen vorn. Eine Nummer, zu der es keinen Eintrag gibt, zählt wie keine (Foto überall).
  async eingang(fuer?: unknown): Promise<EingangDatei[]> {
    const ordner = join(this.vault, 'Laborbuch', 'Eingang')
    const nur = typeof fuer === 'string' && fuer ? fuer.toLowerCase() : null
    let namen: string[]
    try {
      namen = await fsp.readdir(ordner)
    } catch {
      return [] // kein Eingang angelegt
    }
    const gibtEs = new Map<string, boolean>()
    const aus: EingangDatei[] = []
    for (const name of namen) {
      // Zwischendateien (Nextcloud lädt noch) und PDF bleiben weg; Notizen (.txt) mit ihrem Text
      if (name.startsWith('.') || name.includes('.~') || !(EINGANG_ENDUNGEN.has(extname(name).toLowerCase()) || istNotiz(name))) continue
      const nr = eingangNummer(name)
      let eintrag: string | undefined
      if (nr) {
        const k = nr.toLowerCase()
        if (!gibtEs.has(k)) gibtEs.set(k, eintragsDatei(this.vault, nr) !== null)
        if (gibtEs.get(k)) eintrag = nr
      }
      if (eintrag && nur !== null && eintrag.toLowerCase() !== nur) continue
      if (istNotiz(name) && !eintrag) continue // Notizen nur mit der Nummer eines Eintrags, so schreibt sie die Handy-App
      try {
        const st = await fsp.stat(join(ordner, name))
        if (!st.isFile() || (istNotiz(name) && st.size > NOTIZ_MAX)) continue
        const text = istNotiz(name) ? await fsp.readFile(join(ordner, name), 'utf8') : undefined
        aus.push({ name, pfad: `Laborbuch/Eingang/${name}`, groesse: st.size, zeit: st.mtimeMs, ...(eintrag ? { eintrag } : {}), ...(text !== undefined ? { text } : {}) })
      } catch {
        /* inzwischen weg */
      }
    }
    return aus.sort((a, b) => (nur !== null ? Number(!!b.eintrag) - Number(!!a.eintrag) : 0) || b.zeit - a.zeit)
  }

  // Foto oder Notiz aus dem Eingang in Dateien\ des Eintrags verschieben: erst kopieren (nie überschreiben), dann im
  // Eingang löschen, aber nur, wenn die Kopie gleich groß ist; sonst bleibt es dort. Bei einer Notiz kommt ihr Text
  // mit zurück (die Oberfläche setzt ihn in die Beschreibung; die Datei bleibt in Dateien\ als Beleg).
  async ausEingang(ordner: unknown, name: unknown): Promise<{ pfad: string; text?: string } | { fehler: string }> {
    if (typeof name !== 'string' || name !== basename(name) || name.startsWith('.') || !(EINGANG_ENDUNGEN.has(extname(name).toLowerCase()) || istNotiz(name)))
      return { fehler: t('Ungültige Anfrage.') }
    const quelle = join(this.vault, 'Laborbuch', 'Eingang', name)
    let text: string | undefined
    if (istNotiz(name)) {
      // eine Notiz nur in den Eintrag, dessen Nummer sie trägt
      if (typeof ordner !== 'string' || eingangNummer(name)?.toLowerCase() !== ordner.toLowerCase()) return { fehler: t('Die Notiz gehört zu einem anderen Eintrag.') }
      try {
        if ((await fsp.stat(quelle)).size > NOTIZ_MAX) return { fehler: t('Die Notiz ist zu lang (über 64 KB).') }
        text = await fsp.readFile(quelle, 'utf8')
      } catch (e) {
        return { fehler: meldung(e) }
      }
    }
    const r = await this.legeDateiAusPfadAb(ordner, quelle, undefined, istNotiz(name))
    if ('fehler' in r) return r
    try {
      const [a, b] = await Promise.all([fsp.stat(quelle), fsp.stat(join(this.vault, ...r.pfad.split('/')))])
      if (a.size === b.size) await fsp.unlink(quelle)
    } catch {
      /* die Kopie ist da; das Original bleibt dann eben im Eingang */
    }
    return text !== undefined ? { ...r, text } : r
  }

  // Datei von der Festplatte nach Laborbuch\<ordner>\Dateien kopieren (Werkzeug datei_ablegen für Claude): Bilder,
  // PDF und Strukturdateien, nie überschreiben. name: gewünschter Dateiname ohne Endung. auchNotiz: auch .txt (nur
  // für Notizen aus dem Eingang).
  async legeDateiAusPfadAb(ordner: unknown, quelle: string, name?: string, auchNotiz = false): Promise<{ pfad: string } | { fehler: string }> {
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner)) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht.') }
    const endung = extname(quelle).toLowerCase()
    if (!DATEI_ENDUNGEN.has(endung) && !STRUKTUR_ENDUNGEN.has(endung) && !(auchNotiz && endung === '.txt')) return { fehler: t('Dateien mit {endung} werden hier nicht abgelegt (nur Bilder, PDF und Strukturdateien).', { endung: endung || t('dieser Endung') }) }
    try {
      const st = await fsp.stat(quelle)
      if (!st.isFile()) return { fehler: t('Das ist keine Datei.') }
      if (st.size > DATEI_MAX) return { fehler: t('Die Datei ist größer als 50 MB.') }
      const daten = await fsp.readFile(quelle)
      const stamm = (name ?? basename(quelle, extname(quelle))).replace(/[^\p{L}\p{N} ._-]/gu, '_').trim().slice(0, 80) || 'Datei'
      const ziel = join(this.vault, 'Laborbuch', ordner, 'Dateien')
      await fsp.mkdir(ziel, { recursive: true })
      for (let i = 1; i < 100; i++) {
        const datei = i === 1 ? `${stamm}${endung}` : `${stamm}_${i}${endung}`
        if (existsSync(join(ziel, datei))) continue
        try {
          await schreibeSicher(join(ziel, datei), daten, null)
          return { pfad: `Laborbuch/${ordner}/Dateien/${datei}` }
        } catch (e) {
          if (!(e instanceof DateiExistiertFehler)) throw e
        }
      }
      return { fehler: t('Kein freier Dateiname gefunden.') }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  async leseDatei(pfad: unknown): Promise<DateiInhalt | { fehler: string }> {
    if (typeof pfad !== 'string' || !STRUKTUR_ENDUNGEN.has(extname(pfad).toLowerCase())) return { fehler: t('Dieses Dateiformat wird hier nicht gelesen.') }
    const voll = sichererPfad(this.vault, pfad)
    if (!voll) return { fehler: t('Datei nicht gefunden.') }
    try {
      const daten = await fsp.readFile(voll)
      if (daten.byteLength > STRUKTUR_MAX) return { fehler: t('Die Datei ist zu groß.') }
      const base64 = extname(voll).toLowerCase() === '.cdx'
      return { inhalt: daten.toString(base64 ? 'base64' : 'utf8'), base64, stempel: stempelAus(daten, await fsp.stat(voll)) }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Bild aus dem Laborbuch als Bytes, z. B. zum Zuschneiden (das Original bleibt, wie es ist)
  async leseBild(pfad: unknown): Promise<{ daten: Uint8Array; typ: string } | { fehler: string }> {
    if (typeof pfad !== 'string' || !BILD_ENDUNGEN.has(extname(pfad).toLowerCase())) return { fehler: t('Kein Bild.') }
    const voll = sichererPfad(this.vault, pfad)
    if (!voll) return { fehler: t('Bild nicht gefunden.') }
    try {
      const daten = await fsp.readFile(voll)
      if (daten.byteLength > DATEI_MAX) return { fehler: t('Das Bild ist größer als 50 MB.') }
      const e = extname(voll).toLowerCase().slice(1)
      return { daten: new Uint8Array(daten), typ: `image/${e === 'jpg' ? 'jpeg' : e === 'svg' ? 'svg+xml' : e}` }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Stand wie vor dem 08.11.2026 (Prüfung vom 08.11.2026: ohne Zusatz ging Feld kopieren nach dem Entfernen eines
  // mittleren Felds nicht mehr). Offen: mit Zusatz öffnet der Zeichner Reste unter dem Namen ohne Zusatz, siehe ENTWICKLUNG.md.
  // Kopie eines Zeichenfelds als neues Feld (Wunsch vom 28.10.2026): Bild, ChemDraw-Datei und .ket bekommen
  // eigene Dateien unter dem Namen des neuen Felds (nächster freier), damit Bearbeiten die Vorlage nicht ändert
  async kopiereSchemaFeld(ordner: unknown, id: unknown, feld: unknown, schema: unknown, chemdraw: unknown): Promise<{ schema?: string; chemdraw?: string } | { fehler: string }> {
    const rel = (x: unknown) => typeof x === 'string' && /^Dateien\/[^/\\]+\.(svg|png|cdx|cdxml)$/i.test(x) && !x.includes('..')
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof id !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(id) || !gueltigesFeld(feld) || feld < 2)
      return { fehler: t('Ungültige Anfrage.') }
    if ((schema !== undefined && !rel(schema)) || (chemdraw !== undefined && !rel(chemdraw))) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    // Reste eines früher entfernten Felds unter diesem Namen (…-3_Schema.svg) in den Papierkorb, sofern nichts im Eintrag
    // sie nennt: sonst bekam die Kopie …_Schema_2, der Zeichner öffnete aber die Reste unter …_Schema und überschrieb sie
    // beim Speichern (offen seit 08.11.2026, Lösung 10.11.2026). Nennt sie etwas, bleibt es beim freien Zusatz.
    await this.schemaStammFreimachen(ordner, id, feld, null).catch(() => null)
    const basis = join(this.vault, 'Laborbuch', ordner)
    const stamm = `Dateien/${schemaStammVon(ordner, id, feld)}`
    const quellen = [schema, chemdraw].filter((x): x is string => typeof x === 'string')
    // ein freier Zusatz für alle Dateien zugleich (…_Schema, …_Schema_2 …), damit Bild und ChemDraw-Datei zusammenpassen
    const endung = (x: string) => x.slice(x.lastIndexOf('.'))
    let zusatz = ''
    for (let i = 1; i < 100; i++) {
      zusatz = i === 1 ? '' : `_${i}`
      if (![...quellen.map(endung), '.ket', '.cdx', '.cdxml', '.svg'].some((e) => existsSync(join(basis, ...`${stamm}${zusatz}${e}`.split('/'))))) break
    }
    const aus: { schema?: string; chemdraw?: string } = {}
    try {
      for (const [feldName, q] of [['schema', schema], ['chemdraw', chemdraw]] as const) {
        if (typeof q !== 'string') continue
        const quelle = join(basis, ...q.split('/'))
        if (!existsSync(quelle)) continue
        const ziel = `${stamm}${zusatz}${endung(q)}`
        await schreibeSicher(join(basis, ...ziel.split('/')), await fsp.readFile(quelle), null)
        aus[feldName] = ziel
      }
      // die Zeichnung aus Ketcher zum Bild gehört dazu, sonst öffnete der Zeichner die Vorlage
      if (typeof schema === 'string') {
        const ket = join(basis, ...schema.replace(/\.[^./]+$/, '.ket').split('/'))
        if (existsSync(ket)) await schreibeSicher(join(basis, ...`${stamm}${zusatz}.ket`.split('/')), await fsp.readFile(ket), null)
      }
      return aus
    } catch (x) {
      return { fehler: meldung(x) }
    }
  }

  // Schema eines Ansatzes aus einem (auch anderen) Eintrag in den Zielordner kopieren, genau unter dem Namen, den der
  // Zeichner der App für das Feld benutzt (ST250-A_Schema, ST250-A-2_Schema …); Werkzeug ansatz_uebernehmen.
  // Vorhandene Dateien unter dem Namen räumt vorher schemaStammFreimachen weg; überschrieben wird nie.
  // fehlt: Dateien der Vorlage, die es (noch) nicht gibt, z. B. weil die Nextcloud sie nicht geholt hat;
  // geschrieben: alle neuen Dateien (zum Zurücknehmen, wenn das Speichern danach scheitert).
  async uebernehmeSchema(
    quellOrdner: unknown,
    ordner: unknown,
    id: unknown,
    feld: unknown,
    schema: unknown,
    chemdraw: unknown
  ): Promise<{ schema?: string; chemdraw?: string; fehlt: string[]; geschrieben: string[] } | { fehler: string }> {
    const rel = (x: unknown) => typeof x === 'string' && SCHEMA_DATEI.test(x) && !x.includes('..')
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof quellOrdner !== 'string' || !gueltigerOrdner(quellOrdner) || typeof id !== 'string' || !/^[A-Za-z0-9]{1,8}$/.test(id) || !gueltigesFeld(feld))
      return { fehler: t('Ungültige Anfrage.') }
    if ((schema !== undefined && !rel(schema)) || (chemdraw !== undefined && !rel(chemdraw))) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner) || !eintragsDatei(this.vault, quellOrdner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const basis = join(this.vault, 'Laborbuch', ordner)
    const quellBasis = join(this.vault, 'Laborbuch', quellOrdner)
    const stamm = `Dateien/${schemaStammVon(ordner, id, feld)}`
    const endung = (x: string) => x.slice(x.lastIndexOf('.')).toLowerCase()
    const aus: { schema?: string; chemdraw?: string; fehlt: string[]; geschrieben: string[] } = { fehlt: [], geschrieben: [] }
    // dieselbe Datei nur einmal (schema und chemdraw können auf dieselbe .cdx zeigen)
    const kopiere = async (quelle: string, ziel: string) => {
      if (aus.geschrieben.some((g) => g.toLowerCase() === ziel.toLowerCase())) return
      const st0 = await schreibeSicher(join(basis, ...ziel.split('/')), await fsp.readFile(quelle), null)
      aus.geschrieben.push(ziel)
      this.kopien.set(join(basis, ...ziel.split('/')).toLowerCase(), st0.sha256)
      // Zeiten der Vorlage übernehmen: die App vergleicht Bild, ChemDraw- und Ketcher-Datei nach ihrer Änderungszeit
      // (welches Bild aktuell ist, welche Zeichnung ChemDraw öffnet); so gilt in der Kopie dasselbe wie in der Vorlage
      const st = await fsp.stat(quelle)
      await fsp.utimes(join(basis, ...ziel.split('/')), st.atime, st.mtime)
    }
    try {
      await fsp.mkdir(join(basis, 'Dateien'), { recursive: true })
      for (const [feldName, q] of [['chemdraw', chemdraw], ['schema', schema]] as const) {
        if (typeof q !== 'string') continue
        const quelle = join(quellBasis, ...q.split('/'))
        if (!existsSync(quelle)) {
          aus.fehlt.push(q)
          continue
        }
        const ziel = `${stamm}${endung(q)}`
        await kopiere(quelle, ziel)
        aus[feldName] = ziel
      }
      // die Zeichnung aus Ketcher zum Bild gehört dazu, sonst öffnete der Zeichner die Vorlage
      if (typeof schema === 'string' && endung(schema) !== '.ket') {
        const ket = join(quellBasis, ...schema.replace(/\.[^./]+$/, '.ket').split('/'))
        if (existsSync(ket)) await kopiere(ket, `${stamm}.ket`)
      }
      return aus
    } catch (x) {
      const nicht = await this.schemaZuruecknehmen(ordner, aus.geschrieben, [])
      return { fehler: meldung(x) + (nicht.length ? ` ${nicht.join(' ')}` : '') }
    }
  }

  // Dateien unter dem Namen eines Zeichenfelds (ST250-A_Schema.svg, .ket, .cdx …) in den Papierkorb, bevor dort eine
  // Kopie abgelegt wird. eigenes: das Feld, das gerade ersetzt wird (Ansatz-Index und Feld), dessen Dateien dürfen weg.
  // Benutzt ein anderes Feld des Eintrags Dateien mit diesem Namen (z. B. ein in der App kopierter Ansatz mit derselben
  // Zeichnung) oder stehen sie in der Beschreibung oder unter Daten, bleibt alles, wie es ist, und die Antwort sagt
  // warum. Scheitert das Verschieben mittendrin, kommen die schon verschobenen Dateien zurück.
  async schemaStammFreimachen(ordner: string, id: string, feld: number, eigenes: { ai: number; feld?: number } | null): Promise<{ verschoben: { von: string; nach: string }[] } | { fehler: string }> {
    if (!gueltigerOrdner(ordner) || !/^[A-Za-z0-9]{1,8}$/.test(id) || !gueltigesFeld(feld)) return { fehler: t('Ungültige Anfrage.') }
    const notiz = eintragsDatei(this.vault, ordner)
    if (!notiz) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    const stamm = schemaStammVon(ordner, id, feld)
    const dateien = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    const ohneEndung = (n: string) => (n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : n).toLowerCase()
    // zum Feld gehören auch …_Schema_2, …_Schema_3 (so legen strukturDatei und Feld kopieren weitere Fassungen an)
    const s = stamm.toLowerCase()
    const gleicherStamm = (x: string) => x === s || (x.startsWith(`${s}_`) && /^\d+$/.test(x.slice(s.length + 1)))
    let namen: string[] = []
    try {
      namen = (await fsp.readdir(dateien)).filter((n) => n.includes('.') && gleicherStamm(ohneEndung(n)))
    } catch {
      /* noch kein Ordner Dateien: dann liegt dort nichts, die Verweise werden trotzdem geprüft */
    }
    const verschoben: { von: string; nach: string }[] = []
    try {
      // auch wenn unter dem Namen gerade nichts liegt (z. B. noch nicht synchronisiert): verweist ein anderes Feld
      // darauf, bekäme es sonst still die Kopie (Prüfung vom 08.11.2026)
      const n = zerlegeNotiz(await fsp.readFile(notiz, 'utf8'))
      const kopf = kopfWerte(n.kopf)
      const stammVon = (x: unknown) => (typeof x === 'string' ? ohneEndung(x.split('/').pop() ?? '') : '')
      const ansaetze = Array.isArray(kopf.ansaetze) ? (kopf.ansaetze as Record<string, unknown>[]) : []
      for (const [ai, a] of ansaetze.entries()) {
        if (!a || typeof a !== 'object') continue
        const felder: [number, Record<string, unknown>][] = [[1, a], ...(Array.isArray(a.schemata) ? (a.schemata as Record<string, unknown>[]).map((f, k): [number, Record<string, unknown>] => [k + 2, f ?? {}]) : [])]
        for (const [fn, f] of felder) {
          if (eigenes && eigenes.ai === ai && (eigenes.feld === undefined || eigenes.feld === fn)) continue
          if ([f.schema, f.chemdraw].some((x) => gleicherStamm(stammVon(x))))
            return { fehler: `${stamm} gehört auch zu Ansatz ${String(a.id ?? ai + 1)}${fn > 1 ? `, Feld ${fn}` : ''}; nichts geändert.` }
        }
      }
      if (!namen.length) return { verschoben: [] }
      const daten = JSON.stringify(kopf.daten ?? [])
      const genannt = namen.find((x) => n.rest.includes(x) || daten.includes(x))
      if (genannt) return { fehler: `${genannt} steht in der Beschreibung oder unter Daten; nichts geändert.` }
      const korb = join(this.vault, 'Laborbuch', '_Papierkorb', `${ordner}_Bilder`)
      await fsp.mkdir(korb, { recursive: true })
      const zeit = zeitstempel()
      for (const name of namen) {
        // gleiche Sekunde, gleicher Name (z. B. zweimal hintereinander): mit Zähler, nie über eine Datei im Papierkorb
        let nach = `${zeit}_${name}`
        for (let i = 2; existsSync(join(korb, nach)) && i < 100; i++) nach = `${zeit}-${i}_${name}`
        if (existsSync(join(korb, nach))) throw new Error(t('Im Papierkorb liegt schon ein Ordner mit diesem Namen. Bitte gleich noch einmal.'))
        await fsp.rename(join(dateien, name), join(korb, nach))
        verschoben.push({ von: `Dateien/${name}`, nach: `Laborbuch/_Papierkorb/${ordner}_Bilder/${nach}` })
      }
      return { verschoben }
    } catch (e) {
      const nicht = await this.schemaZuruecknehmen(ordner, [], verschoben)
      const code = (e as NodeJS.ErrnoException).code
      const grund = code === 'EPERM' || code === 'EBUSY' || code === 'EACCES' ? t('Ein Programm hat das Bild noch offen. Bitte schließen und noch einmal.') : meldung(e)
      return { fehler: grund + (nicht.length ? ` ${nicht.join(' ')}` : '') }
    }
  }

  // gespeichert: die Kopien gehören jetzt zum Eintrag, ihre Prüfsummen braucht niemand mehr
  schemaKopienFertig(ordner: string, geschrieben: string[]): void {
    const basis = join(this.vault, 'Laborbuch', ordner)
    for (const g of geschrieben) this.kopien.delete(join(basis, ...g.split('/')).toLowerCase())
  }

  // Zurücknehmen, wenn das Kopieren oder Speichern danach scheitert: eben geschriebene Dateien weg, in den Papierkorb
  // gelegte zurück. Was nicht geht, kommt als Satz zurück (für die Antwort an Claude), nie still: liegt eine Kopie noch
  // am Platz des Originals, weil sie sich nicht löschen ließ, kommt sie beiseite (…_nicht_gespeichert) und das Original zurück.
  async schemaZuruecknehmen(ordner: string, geschrieben: string[], verschoben: { von: string; nach: string }[]): Promise<string[]> {
    const basis = join(this.vault, 'Laborbuch', ordner)
    const nicht: string[] = []
    for (const g of geschrieben) {
      const p = join(basis, ...g.split('/'))
      // nur löschen, was noch genau die eigene Kopie ist (Prüfung vom 08.11.2026: ein zweiter, gleichzeitiger Aufruf
      // könnte an derselben Stelle inzwischen seine Datei abgelegt haben)
      const sha = this.kopien.get(p.toLowerCase())
      this.kopien.delete(p.toLowerCase())
      const jetzt = existsSync(p) ? await aktuellerStempel(p).catch(() => null) : null
      if (!jetzt) continue
      if (!sha || jetzt.sha256 !== sha) {
        nicht.push(`${g} bleibt liegen, weil die Datei nicht mehr die eben kopierte ist.`)
        continue
      }
      try {
        await fsp.rm(p, { force: true })
      } catch {
        const beiseite = p.replace(/(\.[^.\\/]+)$/, `_nicht_gespeichert_${Date.now()}$1`)
        try {
          await fsp.rename(p, beiseite)
          nicht.push(`Die Kopie ${g} ließ sich nicht löschen und liegt jetzt als ${beiseite.slice(basis.length + 1).replace(/\\/g, '/')} daneben.`)
        } catch {
          nicht.push(`Die Kopie ${g} ließ sich nicht löschen (Datei offen?).`)
        }
      }
    }
    for (const v of verschoben) {
      const ziel = join(basis, ...v.von.split('/'))
      if (existsSync(ziel)) {
        nicht.push(`${v.von} liegt noch im Papierkorb (${v.nach}), weil an seinem Platz eine Datei liegt.`)
        continue
      }
      try {
        await fsp.rename(join(this.vault, ...v.nach.split('/')), ziel)
      } catch {
        nicht.push(`${v.von} liegt noch im Papierkorb (${v.nach}).`)
      }
    }
    return nicht
  }

  // Schema eines Ansatzes: .ket zum Weiterbearbeiten, .svg zum Anzeigen, beide in Dateien\ mit gleichem Namen
  async speichereSchema(ordner: unknown, ansatz: unknown, ket: unknown, svg: unknown, stempelKet: unknown, feld: unknown = 1): Promise<{ schema: string } | { fehler: string }> {
    const gueltig =
      gueltigesFeld(feld) &&
      typeof ordner === 'string' &&
      gueltigerOrdner(ordner) &&
      typeof ansatz === 'string' &&
      /^[A-Z0-9]{1,3}$/.test(ansatz) &&
      typeof ket === 'string' &&
      ket.length < STRUKTUR_MAX &&
      typeof svg === 'string' &&
      svg.length < STRUKTUR_MAX &&
      /^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/.test(svg) &&
      (stempelKet === null || istStempel(stempelKet))
    if (!gueltig) return { fehler: t('Ungültige Anfrage.') }
    if (!eintragsDatei(this.vault, ordner)) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
    try {
      JSON.parse(ket)
    } catch {
      return { fehler: t('Das Schema ist kein gültiges KET.') }
    }
    const stamm = schemaStammVon(ordner, ansatz, feld)
    const ziel = join(this.vault, 'Laborbuch', ordner, 'Dateien')
    try {
      await fsp.mkdir(ziel, { recursive: true })
      // die .ket nur ersetzen, wenn sie seit dem Öffnen unverändert ist; das Bild gehört dazu und wird mitersetzt
      await schreibeSicher(join(ziel, `${stamm}.ket`), ket, stempelKet)
      const svgPfad = join(ziel, `${stamm}.svg`)
      await schreibeSicher(svgPfad, svg, await aktuellerStempel(svgPfad))
      return { schema: `Dateien/${stamm}.svg` }
    } catch (e) {
      if (e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) {
        return { fehler: t('Das Schema wurde inzwischen anderswo geändert. Bitte den Zeichner schließen und neu öffnen.') }
      }
      return { fehler: meldung(e) }
    }
  }

  // Name der Person, der das Laborbuch gehört (Einrichtung); steht in der data.json neben den Projekten und gilt damit
  // auf jedem Rechner mit diesem Laborbuch, auch für den Anschluss in der Claude-App
  async setzePerson(name: unknown): Promise<{ person: string } | { fehler: string }> {
    const n = gueltigerName(name)
    if (!n) return { fehler: t('Bitte einen Namen mit höchstens 40 Zeichen angeben, ohne Zeichen wie < > # * oder Klammern.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel } | null = null
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
          await fsp.mkdir(join(pfad, '..'), { recursive: true })
        }
        try {
          await schreibeSicher(pfad, setzeFeld(geladen?.text ?? '{}', 'person', n), geladen?.stempel ?? null)
          return { person: n }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Verzögerung zwischen UV und MS der LC-MS-Anlage (Einrichtung); steht wie der Name beim Laborbuch und gilt damit
  // auf jedem Rechner und für den Anschluss in der Claude-App
  async setzeLcmsVerzoegerung(wert: unknown): Promise<{ lcmsVerzoegerung: number } | { fehler: string }> {
    const v = gueltigeVerzoegerung(wert)
    if (v === null) return { fehler: t('Bitte eine Zahl in Minuten zwischen −1 und 1 angeben, z. B. 0,045.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel } | null = null
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
          await fsp.mkdir(join(pfad, '..'), { recursive: true })
        }
        try {
          await schreibeSicher(pfad, setzeFeld(geladen?.text ?? '{}', 'lcmsVerzoegerung', v), geladen?.stempel ?? null)
          return { lcmsVerzoegerung: v }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Neues Projekt in den gemeinsamen Einstellungen von App und Obsidian-Modul
  async neuesProjekt(projekt: unknown): Promise<{ projekte: Projekt[] } | { fehler: string }> {
    const p = projekt as Projekt | null
    const name = typeof p?.name === 'string' ? p.name.trim() : ''
    const farbe = typeof p?.farbe === 'string' ? p.farbe.trim() : ''
    if (!name || name.length > 40 || /[\p{Cc}]/u.test(name)) return { fehler: t('Bitte einen Namen mit höchstens 40 Zeichen angeben.') }
    if (!/^#[0-9a-fA-F]{6}$/.test(farbe)) return { fehler: t('Die Farbe braucht die Form #RRGGBB.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel } | null = null
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
          await fsp.mkdir(join(pfad, '..'), { recursive: true })
        }
        const text = geladen?.text ?? '{}'
        const liste = (JSON.parse(text) as { projekte?: unknown }).projekte
        const vorhanden = Array.isArray(liste) ? liste.map((x) => String((x as Projekt)?.name ?? '').toLowerCase()) : []
        if (vorhanden.includes(name.toLowerCase())) return { fehler: t('Das Projekt {name} gibt es schon.', { name }) }
        try {
          await schreibeSicher(pfad, fuegeProjektEin(text, { name, farbe }), geladen?.stempel ?? null)
          return { projekte: ladeProjekte(this.vault) }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Name eines Synthesewegs in der Seitenleiste (P2); leer: wieder „Weg zu …“. Steht in den Moduldaten neben den
  // Projekten unter synthesewege; alles andere in der Datei bleibt, wie es ist (geprüft vor dem Schreiben).
  // eigene Lagerorte einer Verbindung setzen (Stoffdatenbank und Stammbaum, 07.11.2026); ohne Orte fällt die Verbindung
  // aus der Datei. Die Datei Laborbuch\_Lagerorte.json entsteht beim ersten Ort.
  async setzeLagerorte(schluessel: unknown, eintrag: unknown): Promise<{ lagerorte: Record<string, LagerEintrag> } | { fehler: string }> {
    const neu = pruefeLagerEintrag(eintrag)
    if (!gueltigerLagerSchluessel(schluessel) || !neu) return { fehler: t('Ungültige Anfrage.') }
    const pfad = lagerDatei(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        let geladen: { text: string; stempel: Stempel | null } = { text: '{}', stempel: null }
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        }
        const roh = JSON.parse(geladen.text || '{}') as { verbindungen?: Record<string, unknown> }
        const verbindungen = { ...(roh.verbindungen && typeof roh.verbindungen === 'object' ? roh.verbindungen : {}) }
        if (neu.orte.length) verbindungen[schluessel] = neu
        else delete verbindungen[schluessel]
        const text = JSON.stringify({ ...roh, verbindungen }, null, 2) + '\n'
        try {
          await schreibeSicher(pfad, text, geladen.stempel)
          return { lagerorte: ladeLagerorte(this.vault) }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  async benenneWeg(schluessel: unknown, name: unknown): Promise<{ namen: Record<string, string> } | { fehler: string }> {
    if (typeof schluessel !== 'string' || !schluessel || schluessel.length > 60 || typeof name !== 'string' || name.length > 120) return { fehler: t('Ungültige Anfrage.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        // ohne Datei (frisches Laborbuch) wie beim ersten Projekt: Ordner anlegen und mit {} anfangen
        let geladen: { text: string; stempel: Stempel | null } = { text: '{}\n', stempel: null }
        try {
          geladen = await leseMitStempel(pfad)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
          await fsp.mkdir(join(pfad, '..'), { recursive: true })
        }
        const daten = JSON.parse(geladen.text) as Record<string, unknown>
        const alt = daten.synthesewege && typeof daten.synthesewege === 'object' ? { ...(daten.synthesewege as Record<string, unknown>) } : {}
        if (name.trim()) alt[schluessel] = name.trim()
        else delete alt[schluessel]
        const einzug = /\n([ \t]+)"/.exec(geladen.text)?.[1] ?? '  '
        // nur den Abschnitt synthesewege einsetzen (der Rest der Datei bleibt Zeichen für Zeichen); geht das nicht
        // sauber (z. B. geschweifte Klammern in einem Namen), die ganze Datei neu schreiben
        const block = `"synthesewege": ${JSON.stringify(alt)}`
        const vorhanden = /"synthesewege"\s*:\s*\{[^{}]*\}/
        let text = vorhanden.test(geladen.text)
          ? geladen.text.replace(vorhanden, () => block)
          : (() => {
              const ende = geladen.text.lastIndexOf('}')
              const davor = geladen.text.slice(0, ende).replace(/\s*$/, '')
              return `${davor}${davor.trim() === '{' ? '' : ','}\n${einzug}${block}\n${geladen.text.slice(ende)}`
            })()
        // nur synthesewege darf sich geändert haben, und dort genau der neue Stand
        const pruefe = (x: string) => {
          try {
            const z = JSON.parse(x) as Record<string, unknown>
            const { synthesewege: w, ...rest } = z
            const { synthesewege: _alt, ...vorher } = daten
            return JSON.stringify(rest) === JSON.stringify(vorher) && JSON.stringify(w) === JSON.stringify(alt)
          } catch {
            return false
          }
        }
        if (!pruefe(text)) text = JSON.stringify({ ...daten, synthesewege: alt }, null, einzug) + (geladen.text.endsWith('\n') ? '\n' : '')
        if (!pruefe(text)) return { fehler: t('Ungültige Anfrage.') }
        try {
          await schreibeSicher(pfad, text, geladen.stempel)
          return { namen: ladeWegNamen(this.vault) }
        } catch (e) {
          if ((e instanceof DateiGeaendertFehler || e instanceof DateiExistiertFehler) && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  async aendereProjektFarbe(name: unknown, farbe: unknown): Promise<{ projekte: Projekt[] } | { fehler: string }> {
    if (typeof name !== 'string' || !name || typeof farbe !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(farbe)) return { fehler: t('Die Farbe braucht die Form #RRGGBB.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      for (let versuch = 1; ; versuch++) {
        const geladen = await leseMitStempel(pfad)
        const liste = (JSON.parse(geladen.text) as { projekte?: unknown }).projekte
        if (!Array.isArray(liste) || !liste.some((p) => (p as Projekt)?.name === name)) return { fehler: t('Das Projekt {name} gibt es nicht (mehr).', { name }) }
        try {
          await schreibeSicher(pfad, setzeProjektFarbe(geladen.text, name, farbe), geladen.stempel)
          return { projekte: ladeProjekte(this.vault) }
        } catch (e) {
          if (e instanceof DateiGeaendertFehler && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }

  // Projekt aus der Liste nehmen. Nur ohne Einträge: die Einträge selbst ändert die App dabei nie.
  async entferneProjekt(name: unknown): Promise<{ projekte: Projekt[] } | { fehler: string }> {
    if (typeof name !== 'string' || !name) return { fehler: t('Ungültige Anfrage.') }
    const pfad = modulDatenPfad(this.vault)
    try {
      const eigene = ladeListeRoh(this.vault).filter((e) => e.projekt === name)
      if (eigene.length) {
        const nummern = eigene.map((e) => e.nr).slice(0, 5).join(', ') + (eigene.length > 5 ? ' …' : '')
        return {
          fehler:
            eigene.length === 1
              ? t('Zu {name} gehört noch ein Eintrag ({nummern}). Erst einem anderen Projekt zuordnen.', { name, nummern })
              : t('Zu {name} gehören noch {anzahl} Einträge ({nummern}). Erst einem anderen Projekt zuordnen.', { name, anzahl: eigene.length, nummern })
        }
      }
      for (let versuch = 1; ; versuch++) {
        const geladen = await leseMitStempel(pfad)
        const liste = (JSON.parse(geladen.text) as { projekte?: unknown }).projekte
        if (!Array.isArray(liste) || !liste.some((p) => (p as Projekt)?.name === name)) return { fehler: t('Das Projekt {name} gibt es nicht (mehr).', { name }) }
        try {
          await schreibeSicher(pfad, entferneProjektAus(geladen.text, name), geladen.stempel)
          return { projekte: ladeProjekte(this.vault) }
        } catch (e) {
          if (e instanceof DateiGeaendertFehler && versuch < 3) continue
          throw e
        }
      }
    } catch (e) {
      return { fehler: meldung(e) }
    }
  }
}

// Zeichenfelder eines Ansatzes: 1 ist das Schema des Ansatzes selbst, 2, 3 … stehen unter schemata
function gueltigesFeld(feld: unknown): feld is number {
  return typeof feld === 'number' && Number.isInteger(feld) && feld >= 1 && feld <= 20
}

// Dateiname (ohne Endung) des Schemas eines Zeichenfelds: ST201-A_Schema, ST201-A-2_Schema …
export function schemaStammVon(ordner: string, id: string, feld: number): string {
  return `${ordner}-${id}${feld > 1 ? `-${feld}` : ''}_Schema`
}
