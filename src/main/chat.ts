// Claude im Chatfenster der App. Claude Code läuft unsichtbar im Vault, mit der normalen Anmeldung, CLAUDE.md und
// den Laborbuch-Werkzeugen; die App spricht mit ihm über stdin/stdout in JSON-Zeilen (stream-json, so wie das
// offizielle SDK). Rückfragen zur Erlaubnis kommen über das Steuerprotokoll (--permission-prompt-tool stdio) und
// werden in der Oberfläche mit Knöpfen beantwortet.
// Was der Nutzer schreibt, während Claude noch arbeitet, geht gleich an Claude Code (Wunsch vom 02.11.2026, „so wie
// hier“): Claude Code liest es nach dem nächsten Arbeitsschritt, oder nach dem Ende der Antwort als eigene Runde
// (geprüft mit Claude Code 2.1.302). Bis dahin steht es als „wartet“ im Chat; in die Ablage kommt es an der Stelle, an
// der Claude es gelesen hat (das meldet --replay-user-messages).
// Jeder Eintrag hat sein eigenes Gespräch, dazu gibt es ein allgemeines (Wunsch vom 28.10.2026). Was gesagt
// wurde, steht in der Nextcloud (chatAblage.ts), damit Laptop, Desktop und Handy dasselbe Gespräch sehen. Je Gespräch
// läuft bei Bedarf ein eigener Claude Code; ruhende werden nach den drei zuletzt benutzten beendet und beim nächsten
// Senden fortgesetzt.
import { anmeldungFehlt } from '../shared/chatAnmeldung.ts'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { chatAnleitung, projektHinweis } from './gedaechtnis.ts'
import { appWissen, einrichtungsLeitfaden } from './appWissen.ts'
import { bildPfad, legeChatBildAb } from './chatBilder.ts'
import { ladeEintragMitText, personAus } from './laborbuch.ts'
import { geaenderteTeile, teileVon, type Teile } from './eintragTeile.ts'
import { fuerPerson, istPerson, PERSON } from '../shared/person.ts'
import { sprache, t } from '../shared/sprache.ts'
import type { ChatAnsicht, ChatBild, ChatBlock, ChatErlaubnis, ChatEreignis, ChatGespraech, ChatNachricht, ChatZustand } from '../shared/typen'
import { nbAusSchluessel } from '../shared/chatSchluessel.ts'
import { ABGEBROCHEN, ergebnisText, GESTOPPT, gesehenKennungen, gespraechsOrdner, leseGespraech, letzteModellKennungen, listeGespraeche, schnittVorFrage } from './chatVerlauf.ts'
import {
  ablageDatei,
  abschnitte,
  aktuell,
  ALLGEMEIN,
  alsNachrichten,
  basisVon,
  gueltigerSchluessel,
  haengeAn,
  kuerzeBloecke,
  leseAblage,
  nachholen,
  NEUES_GESPRAECH,
  reiterSchluessel,
  reiterVon,
  titelVon,
  verlaufText,
  type AblageZeile,
  haengeAnSofort
} from './chatAblage.ts'
import { EINRICHTUNG } from '../shared/chatSchluessel.ts'
import { beendeWarten, wartenFuer, wartenKurz } from './warten.ts'
import { neuereKennung } from '../shared/modellVersion.ts'
import { gueltigesModell, KURZNAMEN, modellListe, type ModellListe } from '../shared/modelle.ts'

type Roh = Record<string, unknown>

// Modell und Denken (--effort) stehen immer ausdrücklich fest, Wunsch ("Standard" war unklar). Vorbelegt ist,
// was Claude Code beim Nutzer ohne Angabe nimmt (Opus, geprüft am 23.10.2026); beim Denken "high" als Wahl von Claude.
// Stufen wie in Claude Code 2.1.302.
const DENKEN = ['low', 'medium', 'high', 'xhigh', 'max']
// Berechtigungen (--permission-mode von Claude Code), Wunsch vom 25.10.2026: Auswahl im Modellmenü, vorbelegt
// "auto" (Claude Code prüft riskante Schritte selbst und fragt nur dann). "manual" fragt vor jedem Schritt,
// "acceptEdits" ändert Dateien ohne Rückfrage, "plan" liest und plant nur.
const BERECHTIGUNGEN = ['auto', 'manual', 'acceptEdits', 'plan']
// so viele Claude Code dürfen ruhend offen bleiben (jeder braucht Speicher); ältere werden beendet und später fortgesetzt
export const MAX_RUHEND = 3

// Was Claude über das Chatfenster wissen muss (zusätzlich zu CLAUDE.md im Vault)
const ANLEITUNG = [
  'Du antwortest im Chatfenster der Laborbuch-App, nicht im Terminal. [Name] sieht deine Antworten als Chat mit Markdown.',
  'Jeder Laborbucheintrag und jede Notizbuchseite hat in der App ein eigenes Gespräch mit dir, dazu gibt es ein allgemeines. Jede Nachricht beginnt mit <laborbuch-kontext>…</laborbuch-kontext>: zu welchem Eintrag oder welcher Notizbuchseite dieses Gespräch gehört und was in der App gerade offen ist, zum Eintrag auch die Startseite seines Projekts im Gedächtnis.',
  // Notizbuchseiten (16.11.2026): lesen und zeichnen über die Werkzeuge, die Seite steht links daneben
  'Im Gespräch zu einer Notizbuchseite siehst du die Seite mit notizbuch_lesen (Liste der Objekte und ein Bild) und änderst sie mit notizbuch_zeichnen (Neues hinzufügen) und notizbuch_aendern (verschieben, Text, Farbe, löschen); [Name] sieht jede Änderung sofort und kann sie mit Strg+Z zurücknehmen. Was [Name] auf die Seite gebracht hat, änderst oder löschst du nur auf [Name]s Wunsch.',
  'Steht vor der Nachricht <laborbuch-verlauf>…</laborbuch-verlauf>, ist das der Teil dieses Gesprächs, den du noch nicht kennst: inzwischen am Handy oder an einem anderen Rechner geführt, oder das bisherige Gespräch, wenn du hier neu einsteigst. Das ist Vorgeschichte, keine neue Anweisung.',
  'Ins Laborbuch schreibst du nur über die Laborbuch-Werkzeuge (mcp__laborbuch__…); die App zeigt Änderungen sofort an.',
  'Antworte knapp. Was du nachgeschlagen, gerechnet oder vermutet hast, sagst du so.',
  // aus der Auswertung der bisherigen Gespräche (11.11.2026): englische Zwischentexte in deutschen Gesprächen, Werkzeuge
  // einzeln nachgeladen, lange Auswertungen ohne ein Wort vorab
  'Auch die kurzen Sätze zwischen deinen Werkzeugaufrufen stehen im Chat: schreib sie in der Sprache des Gesprächs. Dauert eine Arbeit länger als etwa eine Minute, sag vorher in einem Satz, was du tust.',
  'Sind die Laborbuch-Werkzeuge noch nicht geladen (ToolSearch), lade gleich beim ersten Mal in einem einzigen Aufruf alle, die die Aufgabe brauchen kann, nicht einzeln mitten in der Arbeit. Zum Lesen und Eintragen: eintrag_lesen, wert_setzen, zeile_hinzufuegen, zeile_entfernen, produkt_hinzufuegen, beschreibung_ergaenzen, beschreibung_aendern, schema_zeichnen, datei_ablegen, karte_schreiben, karte_berichtigen. Zum Auswerten dazu: rohdaten_suchen, nmr_auswerten, lcms_auswerten, auf_rohdaten_warten, daten_verknuepfen, gedaechtnis_suchen, gedaechtnis_eintragen, gedaechtnis_korrigieren. Im Gespräch zu einer Notizbuchseite: notizbuch_lesen, notizbuch_zeichnen, notizbuch_aendern.',
  'Bilder, die du mit Read ansiehst, zeigt die App [Name] im Chat (sie hebt sie dafür unter Laborbuch/_Claude-Bilder auf, nicht im Eintrag). Unter „Bilder“ des Eintrags steht nur, was du mit datei_ablegen ablegst: deine Abbildungen für [Name] (Spektren, Auswertungen), keine Kontrollbilder oder Zwischenfassungen. Eine verbesserte Fassung eines Bilds, das schon unter „Bilder“ steht, legst du mit datei_ablegen und ersetzt (Dateiname des alten Bilds) ab: das alte kommt in den Papierkorb der App, das neue bekommt seinen Namen, Unterschrift und Platz. Bilder im Laborbuch nie mit der Shell verschieben, umbenennen oder überschreiben.'
].join('\n')

// Einstellungen der App aus jedem Gespräch, mit Rückfrage in der App (seit 18.12.2026)
export const EINSTELLEN = 'mcp__laborbuch__einrichtung_setzen'
const EINSTELLEN_ANLEITUNG =
  'Einstellungen der App (Ordner der Rohdaten und ihre Art, Bestandslisten, Name, neues Projekt) änderst du auf Wunsch mit einrichtung_setzen; sieh vorher mit einrichtung_stand und ordner_ansehen nach. Die App zeigt [Name] jede Änderung und fragt mit „Erlauben“; lehnt [Name] ab, bleibt alles, wie es war. Andere Einstellungen (Sprache, LC-MS-Anlage, Updates) stellt [Name] selbst in der Einrichtung ein.'

// Kennzeichen der Gespräche je Eintrag und vom Handy in den Sitzungen von Claude Code: die gehören nicht in die Liste
// der Gespräche aus der Zeit davor
const NEUE_ART = /<laborbuch-kontext>(Gespräch zum Eintrag|Gespräch zur Notizbuchseite|Allgemeines Gespräch|Nachricht vom Handy)/

// Modell, Denken und Berechtigung gelten für alle Gespräche; in chat.json (liest auch handyClaude.ts)
class Einstellungen {
  modell = 'opus'
  denken = 'high'
  berechtigung = 'auto'
  kennungen: Record<string, string> = {} // opus → claude-opus-5-5, wie zuletzt von Claude Code gemeldet
  fable: string[] = [] // Fable-Kennungen, die in Gesprächen von Claude Code vorkamen (für die Modellwahl, seit 19.11.2026)
  private fableGelesen = 0
  private datei: string

  constructor(ordner: string) {
    this.datei = join(ordner, 'chat.json')
    try {
      const s = JSON.parse(readFileSync(this.datei, 'utf8')) as { modell?: string; denken?: string; berechtigung?: string; kennungen?: Record<string, unknown>; fable?: unknown }
      if (Array.isArray(s.fable)) this.fable = s.fable.filter((k): k is string => typeof k === 'string' && /^claude-fable-\d+(-\d{1,2})?$/.test(k)).slice(0, 20)
      for (const [k, v] of Object.entries(s.kennungen ?? {})) if (KURZNAMEN.includes(k) && typeof v === 'string' && /^[\w.-]{1,80}$/.test(v)) this.kennungen[k] = v
      if (gueltigesModell(s.modell)) this.modell = s.modell
      if (typeof s.denken === 'string' && DENKEN.includes(s.denken)) this.denken = s.denken
      if (typeof s.berechtigung === 'string' && BERECHTIGUNGEN.includes(s.berechtigung)) this.berechtigung = s.berechtigung
    } catch {
      /* noch nichts gewählt */
    }
    // dazu die Versionen aus den Gesprächen von Claude Code auf diesem Rechner (auch Terminal); je Wahl gilt die neueste
    // (Rückmeldung vom 09.11.2026: nach dem Herunterstufen auf Opus 5 stand Opus 5.5 nicht mehr zur Auswahl)
    for (const [k, v] of Object.entries(letzteModellKennungen(KURZNAMEN))) this.kennungen[k] = neuereKennung(this.kennungen[k], v)
  }

  merke(): void {
    try {
      writeFileSync(this.datei, JSON.stringify({ modell: this.modell, denken: this.denken, berechtigung: this.berechtigung, kennungen: this.kennungen, fable: this.fable }))
    } catch {
      /* nicht schlimm */
    }
  }

  // Liste für die Modellwahl: die gemerkten und die in den Gesprächen von Claude Code gesehenen Fable-Kennungen
  // (höchstens alle zehn Minuten neu gelesen; Claude-App und Terminal schreiben dort mit)
  modelle(): ModellListe {
    if (Date.now() - this.fableGelesen > 10 * 60_000) {
      this.fableGelesen = Date.now()
      const neu = gesehenKennungen('fable').filter((k) => !this.fable.includes(k))
      if (neu.length) {
        this.fable = [...this.fable, ...neu].slice(-20)
        this.merke()
      }
    }
    return modellListe(this.fable)
  }

  // genaue Kennung des gewählten Modells merken (für die Anzeige „Opus 5.5“), aber nur, wenn sie neuer ist: eine Antwort
  // von Opus 5 nach dem Herunterstufen macht aus „Opus 5.5“ kein „Opus 5“; true, wenn sie neu ist
  notiereKennung(kennung: unknown): boolean {
    // nur für die Kurznamen (opus, sonnet, haiku); eine feste Kennung (claude-opus-5) zeigt ihre Nummer selbst
    if (!KURZNAMEN.includes(this.modell) || typeof kennung !== 'string' || !/^[\w.-]{1,80}$/.test(kennung) || !kennung.includes(this.modell)) return false
    const neu = neuereKennung(this.kennungen[this.modell], kennung)
    if (this.kennungen[this.modell] === neu) return false
    this.kennungen[this.modell] = neu
    this.merke()
    return true
  }
}

// Welche Sitzung von Claude Code auf diesem Rechner zu welchem Gespräch gehört (chat-sitzungen.json im Benutzerordner
// der App): gesehen = letzte Zeile der Ablage, die diese Sitzung kennt; abschnitt = Beginn des Gesprächs in der
// Ablage (nach „Neues Gespräch“ gilt die Sitzung nicht mehr); gabelung: aus einem älteren Gespräch übernommen, beim
// ersten Start als Kopie fortsetzen (--fork-session), damit das alte unverändert bleibt
// bis: beim nächsten Start nur bis zu diesem Eintrag der Sitzung fortsetzen, als Kopie („Neu formulieren“, umformulieren)
type Sitzung = { sitzung: string | null; gesehen: string | null; abschnitt: string; gabelung?: boolean; bis?: string }
class Sitzungen {
  private datei: string
  private daten: { gespraeche: Record<string, Sitzung>; uebernommen: string[] } = { gespraeche: {}, uebernommen: [] }

  constructor(ordner: string) {
    this.datei = join(ordner, 'chat-sitzungen.json')
    try {
      const d = JSON.parse(readFileSync(this.datei, 'utf8')) as Partial<typeof this.daten>
      if (d.gespraeche && typeof d.gespraeche === 'object') this.daten.gespraeche = d.gespraeche
      if (Array.isArray(d.uebernommen)) this.daten.uebernommen = d.uebernommen.filter((x) => typeof x === 'string')
    } catch {
      /* noch keine */
    }
  }

  hole(k: string): Sitzung | null {
    const s = this.daten.gespraeche[k]
    return s && (s.sitzung === null || (typeof s.sitzung === 'string' && /^[\w-]+$/.test(s.sitzung))) ? s : null
  }

  setze(k: string, s: Sitzung | null): void {
    if (s) this.daten.gespraeche[k] = s
    else delete this.daten.gespraeche[k]
    this.schreibe()
  }

  uebernommen(): Set<string> {
    return new Set(this.daten.uebernommen)
  }

  merkeUebernommen(id: string): void {
    if (!this.daten.uebernommen.includes(id)) this.daten.uebernommen.push(id)
    this.schreibe()
  }

  private schreibe(): void {
    try {
      writeFileSync(this.datei, JSON.stringify(this.daten, null, 1))
    } catch {
      /* dann eben neue Sitzung beim nächsten Mal */
    }
  }
}

type Gemeinsam = {
  claude: string | null
  vault: string
  zusatz: string[]
  ordner: string
  rechner: string
  einstellungen: Einstellungen
  sitzungen: Sitzungen
  melde: (e: ChatEreignis) => void
  kontingent?: (info: unknown) => void // rate_limit_event von Claude Code (siehe kontingent.ts)
}
type EreignisOhne = ChatEreignis extends infer E ? (E extends unknown ? Omit<E, 'gespraech'> : never) : never

// Kennung eines früheren Gesprächs in einer Ablage (Schlüssel und Beginn), für „übernommen“: wieder aufgenommene
// stehen nicht mehr unter den früheren
const abschnittKennung = (schluessel: string, start: string) => `a:${schluessel}|${start || 'anfang'}`

// Ein Gespräch (zu einem Eintrag oder das allgemeine) mit seinem eigenen Claude Code
class Gespraech {
  readonly schluessel: string
  private g: Gemeinsam
  private prozess: ChildProcessWithoutNullStreams | null = null
  private puffer = ''
  private fehlerText = ''
  private sitzung: string | null = null
  private gesehen: string | null = null
  private abschnitt = ''
  private gabelung = false
  private bis: string | null = null
  laeuft = false
  private neustarten = false // Modell, Denken oder Berechtigung geändert, während Claude noch arbeitete
  private teil = '' // laufende Antwort; bleibt nach Stopp stehen
  private antwortKennung: string | null = null // Modell der letzten Antwort in diesem Gespräch (zeigt ein Herunterstufen)
  private gestoppt = false
  private ohneAnmeldung = false // Claude Code meldete „Not logged in“ (chatAnmeldung.ts)
  // Stand des Eintrags am Ende von Claudes letzter Antwort: hat [Name] danach etwas geändert, sagt es der Kontext der
  // nächsten Nachricht (Auswertung der Chats vom 19.11.2026, Fund C 4.1: auf kurze Fragen antwortete Claude, ohne den
  // Eintrag neu zu lesen, und ging von einem Stand aus, den [Name] schon geändert hatte)
  private standNachAntwort: Teile | null = null
  private zug: ChatNachricht[] = [] // Antworten von Claude in diesem Zug, für die Ablage
  // an Claude Code geschickt, aber noch nicht gelesen (in der Reihenfolge des Sendens); nachtrag: kam, während Claude
  // arbeitete, steht noch nicht in der Ablage
  private wartend: { zeile: AblageZeile; nachricht: ChatNachricht; nachtrag: boolean }[] = []
  private nachtragUhr: ReturnType<typeof setTimeout> | null = null
  private schreibt: Promise<void> = Promise.resolve() // letzte Zeile, die gerade in die Ablage geht
  private bildDaten = new Map<string, { quelle: string | null; base64: string; typ: string }>() // Bilder dieses Zugs, je Werkzeug
  private nachrichten: ChatNachricht[] = []
  private erlaubnisse = new Map<string, { erlaubnis: ChatErlaubnis; eingabe: unknown; vorschlaege: unknown }>()
  private dateiStand = '' // Größe und Zeit der Ablage beim letzten Lesen
  private offen = 0 // Zeilen, die gerade in die Ablage geschrieben werden; so lange nicht neu lesen
  zuletzt = Date.now()

  constructor(schluessel: string, g: Gemeinsam) {
    this.schluessel = schluessel
    this.g = g
    this.lade()
  }

  private melde(e: EreignisOhne): void {
    this.g.melde({ ...e, gespraech: this.schluessel } as ChatEreignis)
  }

  private stand(): string {
    try {
      const s = statSync(ablageDatei(this.g.vault, this.schluessel))
      return `${s.size}:${s.mtimeMs}`
    } catch {
      return ''
    }
  }

  // Gespräch aus der Ablage lesen; die gemerkte Sitzung gilt nur für das laufende Gespräch dort
  private lade(): AblageZeile[] {
    const zeilen = leseAblage(this.g.vault, this.schluessel)
    this.dateiStand = this.stand()
    const a = aktuell(zeilen)
    this.nachrichten = alsNachrichten(a.zeilen)
    const s = this.g.sitzungen.hole(this.schluessel)
    if (s && s.abschnitt === a.start) {
      this.sitzung = s.sitzung
      this.gesehen = s.gesehen
      this.gabelung = s.gabelung === true
      this.bis = typeof s.bis === 'string' && /^[\w-]+$/.test(s.bis) ? s.bis : null
    } else {
      // anderswo ein neues Gespräch begonnen: die alte Sitzung passt nicht mehr
      if (this.prozess) this.beendeProzess()
      this.sitzung = null
      this.gesehen = null
      this.gabelung = false
      this.bis = null
    }
    this.abschnitt = a.start
    return zeilen
  }

  // eine Zeile in die Ablage; danach gilt die Datei als gelesen. Nacheinander, damit die Reihenfolge stimmt, auch wenn
  // ein Nachtrag und Claudes Antwort kurz hintereinander kommen
  private async lege(z: AblageZeile | (() => Promise<AblageZeile>)): Promise<void> {
    this.offen++
    const davor = this.schreibt
    const jetzt = (async () => {
      await davor.catch(() => undefined)
      try {
        await haengeAn(this.g.vault, this.schluessel, typeof z === 'function' ? await z() : z)
        this.dateiStand = this.stand()
      } finally {
        this.offen--
      }
    })()
    this.schreibt = jetzt
    return jetzt
  }

  private merke(): void {
    this.g.sitzungen.setze(this.schluessel, { sitzung: this.sitzung, gesehen: this.gesehen, abschnitt: this.abschnitt, ...(this.gabelung ? { gabelung: true } : {}), ...(this.bis ? { bis: this.bis } : {}) })
  }

  // von außen geändert (Handy, anderer Rechner)? Dann neu lesen und melden; nicht, während Claude hier arbeitet
  aktualisiere(): void {
    if (this.laeuft || this.offen || this.stand() === this.dateiStand) return
    this.lade()
    this.melde({ art: 'geladen', nachrichten: this.nachrichten })
  }

  private kurz(): Omit<ChatZustand, 'nachrichten' | 'erlaubnisse'> {
    const e = this.g.einstellungen
    return { gespraech: this.schluessel, verfuegbar: !!this.g.claude, sitzung: this.sitzung, laeuft: this.laeuft, teil: this.teil, modell: e.modell, denken: e.denken, berechtigung: e.berechtigung, kennungen: { ...e.kennungen }, modelle: e.modelle(), ...(this.antwortKennung ? { antwort: this.antwortKennung } : {}), ...this.warten() }
  }

  // worauf hier gewartet wird (nur bei Gesprächen zu einem Eintrag)
  private warten(): { warten?: { id: string; text: string }[] } {
    const basis = basisVon(this.schluessel)
    if (basis === ALLGEMEIN || basis === EINRICHTUNG || nbAusSchluessel(basis) !== null) return {}
    try {
      const l = wartenFuer(this.g.vault, basis)
      return l.length ? { warten: l.map((w) => ({ id: w.id, text: wartenKurz(w) })) } : {}
    } catch {
      return {}
    }
  }

  meldeZustand(): void {
    this.melde({ art: 'zustand', zustand: this.kurz() })
  }

  zustand(): ChatZustand {
    if (!this.laeuft && !this.offen && this.stand() !== this.dateiStand) this.lade()
    return { ...this.kurz(), nachrichten: this.nachrichten, erlaubnisse: [...this.erlaubnisse.values()].map((e) => e.erlaubnis) }
  }

  hatProzess(): boolean {
    return !!this.prozess
  }

  // Einstellungsdatei für Claude Code: vor einrichtung_setzen immer fragen (siehe starte)
  private einstellungenFragen(): string {
    const datei = join(this.g.ordner, 'chat-einstellungen-fragen.json')
    writeFileSync(datei, JSON.stringify({ permissions: { ask: [EINSTELLEN] } }, null, 2))
    return datei
  }

  private starte(): void {
    const claude = this.g.claude
    if (this.prozess || !claude) return
    const e = this.g.einstellungen
    // im Gespräch der Einrichtung (P11) dazu der Leitfaden dafür, in einer eigenen Datei
    const einrichtung = basisVon(this.schluessel) === EINRICHTUNG
    const anleitung = join(this.g.ordner, einrichtung ? 'chat-anleitung-einrichtung.txt' : 'chat-anleitung.txt')
    // Die persönlichen Anweisungen und der Einstieg ins Gedächtnis kommen bei jedem Start frisch aus dem Vault; mit englischer
    // Oberfläche eine Zeile dazu, damit Claude englisch antwortet (die Anweisungen selbst bleiben deutsch)
    // Sprache: die der Oberfläche; schreibt die Person selbst in der anderen, gilt ihre (am 30.10.2026 kam auf eine
    // deutsche Frage eine englische Antwort)
    const englisch =
      sprache() === 'en'
        ? '\nDie Person nutzt die App auf Englisch: antworte auf Englisch, auch wenn diese Anweisungen deutsch sind. Schreibt sie selbst deutsch, antworte deutsch.'
        : '\nAntworte auf Deutsch. Schreibt die Person selbst in einer anderen Sprache, antworte in ihrer.'
    // dazu der Abschnitt „Ausführlich“ der mitgelieferten Anleitung; ihr Kern kommt als Anweisung des MCP-Servers
    writeFileSync(anleitung, chatAnleitung(this.g.vault, `${ANLEITUNG}${einrichtung ? '' : `\n${EINSTELLEN_ANLEITUNG}`}${englisch}\n\n${appWissen().ausfuehrlich}${einrichtung ? `\n\n${einrichtungsLeitfaden()}` : ''}`))
    const args = [
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--replay-user-messages',
      '--permission-prompt-tool', 'stdio',
      '--append-system-prompt-file', anleitung,
      // Entscheidung: Claude trägt über die Laborbuch-Werkzeuge direkt ein (markiert), ohne Rückfrage
      '--allowedTools', 'mcp__laborbuch',
      // Einstellungen der App: im Gespräch der Einrichtung ohne Rückfrage (die Person bestätigt dort im Gespräch), in
      // allen anderen Gesprächen seit 18.12.2026 auch, aber nur nach einem Klick auf „Erlauben“ (Wunsch vom 18.12.2026:
      // Claude konnte z. B. den Ordner der NMR-Daten nicht ändern). Bis dahin war das Werkzeug dort gesperrt (Prüfung
      // vom 08.11.2026). Die ask-Regel geht in Claude Code vor --allowedTools und gilt auch im Modus „auto“ (geprüft mit
      // Claude Code 2.1.345: Rückfrage kam, Ablehnen hielt das Werkzeug an).
      ...(einrichtung ? [] : ['--settings', this.einstellungenFragen()]),
      ...this.g.zusatz,
      '--model', e.modell,
      '--effort', e.denken,
      '--permission-mode', e.berechtigung,
      ...(this.sitzung ? ['--resume', this.sitzung, ...(this.bis ? ['--resume-session-at', this.bis] : []), ...(this.gabelung || this.bis ? ['--fork-session'] : [])] : [])
    ]
    // Ein API-Schlüssel in der Umgebung würde die normale Anmeldung von Claude Code überstimmen
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ANTHROPIC_API_KEY') env[k] = v
    const cmd = claude.toLowerCase().endsWith('.cmd')
    const p = spawn(cmd ? 'cmd.exe' : claude, cmd ? ['/c', claude, ...args] : args, { cwd: this.g.vault, env, windowsHide: true })
    this.prozess = p
    this.puffer = ''
    this.fehlerText = ''
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => this.lies(d))
    p.stderr.setEncoding('utf8')
    p.stderr.on('data', (d: string) => (this.fehlerText = (this.fehlerText + d).slice(-2000)))
    p.on('exit', (code) => {
      if (this.prozess !== p) return
      this.prozess = null
      for (const a of this.erlaubnisse.keys()) this.melde({ art: 'erlaubnisErledigt', anfrage: a })
      this.erlaubnisse.clear()
      this.nachtraegeAblegen()
      if (this.laeuft) {
        this.laeuft = false
        this.legeZugAb()
        this.melde({ art: 'fertig', fehler: `${t('Claude Code wurde beendet (Code {code}).', { code: String(code) })} ${this.fehlerText.trim().split('\n').pop() ?? ''}`.trim() })
      }
      this.melde({ art: 'zustand', zustand: this.kurz() })
    })
    p.on('error', (err) => {
      this.prozess = null
      this.laeuft = false
      this.melde({ art: 'fertig', fehler: t('Claude Code ließ sich nicht starten: {fehler}', { fehler: err.message }) })
      this.melde({ art: 'zustand', zustand: this.kurz() })
    })
  }

  private schreibe(m: unknown): void {
    this.prozess?.stdin.write(JSON.stringify(m) + '\n')
  }

  private lies(d: string): void {
    this.puffer += d
    let i: number
    while ((i = this.puffer.indexOf('\n')) >= 0) {
      const zeile = this.puffer.slice(0, i).trim()
      this.puffer = this.puffer.slice(i + 1)
      if (!zeile) continue
      try {
        this.verarbeite(JSON.parse(zeile) as Roh)
      } catch {
        /* keine JSON-Zeile */
      }
    }
  }

  private verarbeite(m: Roh): void {
    if (m.type === 'system' && m.subtype === 'init' && typeof m.session_id === 'string') {
      this.sitzung = m.session_id
      this.gabelung = false // die Kopie hat jetzt ihre eigene Kennung
      this.bis = null
      this.merke()
      this.g.einstellungen.notiereKennung(m.model)
      this.melde({ art: 'zustand', zustand: this.kurz() })
      return
    }
    if (m.type === 'rate_limit_event') {
      this.g.kontingent?.(m.rate_limit_info)
      return
    }
    if (m.type === 'stream_event') {
      const ev = m.event as Roh
      const delta = ev?.delta as Roh | undefined
      if (ev?.type === 'content_block_delta' && delta?.type === 'text_delta' && typeof delta.text === 'string' && !m.parent_tool_use_id) {
        this.teil += delta.text
        this.melde({ art: 'teiltext', text: delta.text })
      }
      return
    }
    if (m.type === 'assistant' && !m.parent_tool_use_id) {
      this.teil = ''
      const kennung = (m.message as Roh)?.model
      const andere = typeof kennung === 'string' && /^[\w.-]{1,80}$/.test(kennung) && kennung !== this.antwortKennung
      if (andere) this.antwortKennung = kennung as string
      if (this.g.einstellungen.notiereKennung(kennung) || andere) this.melde({ art: 'zustand', zustand: this.kurz() })
      const inhalt = ((m.message as Roh)?.content ?? []) as Roh[]
      // nicht angemeldet: statt der rohen Zeile von Claude Code eine Karte „Anmelden“ im Chat (chatAnmeldung.ts)
      if (anmeldungFehlt(kennung, inhalt.map((b) => (b?.type === 'text' && typeof b.text === 'string' ? b.text : '')).join(' '))) {
        this.ohneAnmeldung = true
        return
      }
      const bloecke: ChatBlock[] = []
      for (const b of inhalt) {
        if (b?.type === 'text' && typeof b.text === 'string' && b.text.trim()) bloecke.push({ art: 'text', text: b.text })
        if (b?.type === 'tool_use') bloecke.push({ art: 'werkzeug', id: String(b.id), name: String(b.name), eingabe: b.input })
      }
      if (!bloecke.length) return
      const n: ChatNachricht = { id: String(m.uuid ?? randomUUID()), rolle: 'claude', bloecke }
      this.nachrichten.push(n)
      this.zug.push(n)
      this.melde({ art: 'nachricht', nachricht: n })
      return
    }
    if (m.type === 'user' && m.isReplay === true) {
      this.gelesen()
      return
    }
    if (m.type === 'user' && !m.parent_tool_use_id) {
      const inhalt = ((m.message as Roh)?.content ?? []) as Roh[]
      if (!Array.isArray(inhalt)) return
      for (const b of inhalt) {
        if (b?.type !== 'tool_result') continue
        const id = String(b.tool_use_id)
        const text = ergebnisText(b.content)
        const fehler = b.is_error === true
        // ein Bild im Ergebnis (Read auf eine Bilddatei): gleich zeigen, nach der Antwort ablegen
        const bildTeil = Array.isArray(b.content) ? (b.content as Roh[]).find((x) => x?.type === 'image' && (x.source as Roh)?.type === 'base64') : undefined
        const quelle = bildTeil?.source as Roh | undefined
        const bild = quelle && typeof quelle.data === 'string' && typeof quelle.media_type === 'string' ? `data:${quelle.media_type};base64,${quelle.data}` : undefined
        for (const n of this.nachrichten)
          for (const w of n.bloecke)
            if (w.art === 'werkzeug' && w.id === id) {
              Object.assign(w, { ergebnis: text, fehler, ...(bild ? { bild } : {}) })
              if (bild) this.bildDaten.set(id, { quelle: w.name === 'Read' ? bildPfad(w.eingabe) : null, base64: String(quelle!.data), typ: String(quelle!.media_type) })
            }
        this.melde({ art: 'ergebnis', werkzeugId: id, text, fehler, ...(bild ? { bild } : {}) })
      }
      return
    }
    if (m.type === 'control_request') {
      const r = m.request as Roh
      if (r?.subtype !== 'can_use_tool') return
      const anfrage = String(m.request_id)
      const vorschlaege = r.permission_suggestions
      const erlaubnis: ChatErlaubnis = {
        anfrage,
        werkzeug: String(r.tool_name),
        anzeige: String(r.description ?? r.display_name ?? r.tool_name),
        eingabe: r.input,
        immerMoeglich: Array.isArray(vorschlaege) && vorschlaege.length > 0
      }
      this.erlaubnisse.set(anfrage, { erlaubnis, eingabe: r.input, vorschlaege })
      this.melde({ art: 'erlaubnis', erlaubnis })
      return
    }
    if (m.type === 'result' && Array.isArray(m.errors) && /No conversation found with session ID/i.test(m.errors.map(String).join(' '))) {
      // Das frühere Gespräch gibt es bei Claude Code auf diesem Rechner nicht mehr (Claude Code räumt alte Gespräche
      // nach einiger Zeit auf, oder der Einstellungsordner ist ein anderer). Bis 16.11.2026 endete der Zug dann ohne
      // jede Meldung: der Chat antwortete einfach nicht (beim Test der Anmelde-Karte bemerkt). Jetzt: die Sitzung
      // vergessen, damit die nächste Nachricht ein neues Gespräch bei Claude Code beginnt, und das sagen. Der Verlauf
      // im Laborbuch bleibt.
      this.sitzung = null
      this.gesehen = null
      this.gabelung = false
      this.bis = null
      this.merke()
      this.nachtraegeAblegen()
      this.teil = ''
      this.gestoppt = false
      this.laeuft = false
      this.legeZugAb()
      this.melde({ art: 'fertig', fehler: t('Claude Code kennt das frühere Gespräch auf diesem Rechner nicht mehr. Schick deine Nachricht noch einmal, dann geht es mit einem neuen Gespräch weiter; der Verlauf hier bleibt.') })
      this.beendeProzess()
      this.melde({ art: 'zustand', zustand: this.kurz() })
      return
    }
    if (m.type === 'result' && this.ohneAnmeldung) {
      // nicht angemeldet: nichts wird beantwortet, auch kein Nachtrag. Der Zug endet mit der Karte „Anmelden“; nach der
      // Anmeldung braucht es einen neuen Prozess (der alte kennt sie nicht).
      this.ohneAnmeldung = false
      // die Sitzung dieses Versuchs gibt es bei Claude Code nicht: nicht merken, sonst scheitert der nächste Versuch
      // an „No conversation found“
      this.sitzung = null
      this.gesehen = null
      this.gabelung = false
      this.bis = null
      this.merke()
      this.nachtraegeAblegen()
      this.teil = ''
      this.gestoppt = false
      this.laeuft = false
      this.legeZugAb()
      this.melde({ art: 'fertig', anmelden: true })
      this.beendeProzess()
      this.melde({ art: 'zustand', zustand: this.kurz() })
      return
    }
    if (m.type === 'result') {
      this.standNachAntwort = this.eintragsStand()
      // die erste Nachricht dieses Zugs ist sicher gelesen; ein Nachtrag, der noch wartet, kommt als nächste Runde
      this.wartend = this.wartend.filter((w) => w.nachtrag)
      const weiter = this.wartend.length > 0
      this.laeuft = weiter
      // nach Stopp: was schon geschrieben war, bleibt stehen, dazu ein Vermerk
      if (this.teil.trim() || this.gestoppt) {
        const n: ChatNachricht = { id: randomUUID(), rolle: 'claude', bloecke: [{ art: 'text', text: this.teil.trim() ? `${this.teil}\n\n${GESTOPPT}` : GESTOPPT }] }
        this.nachrichten.push(n)
        this.zug.push(n)
        this.melde({ art: 'nachricht', nachricht: n })
      }
      this.teil = ''
      this.gestoppt = false
      this.legeZugAb()
      // nach "Stopp" endet der Zug mit error_during_execution; das ist kein Fehler für den Nutzer
      const fehler = m.subtype === 'success' || m.subtype === 'error_during_execution' ? undefined : String(m.result ?? m.subtype)
      if (weiter) {
        // Claude Code beginnt die Runde sofort; kommt nichts, nicht für immer „arbeitet“ zeigen
        this.nachtragUhr = setTimeout(() => {
          if (!this.laeuft || !this.wartend.length) return
          this.nachtraegeAblegen()
          this.laeuft = false
          this.melde({ art: 'fertig' })
          this.melde({ art: 'zustand', zustand: this.kurz() })
        }, 30_000)
      } else this.melde({ art: 'fertig', fehler })
      if (this.neustarten && !weiter) this.beendeProzess()
      this.melde({ art: 'zustand', zustand: this.kurz() })
    }
  }

  // die Antworten dieses Zugs als eine Zeile in die Ablage (mit den Werkzeugen und ihren Ergebnissen)
  private legeZugAb(): void {
    const bloecke = this.zug.flatMap((n) => n.bloecke)
    this.zug = []
    if (!bloecke.length) return
    const text = bloecke.flatMap((b) => (b.art === 'text' ? [b.text] : [])).join('\n\n')
    const zeit = new Date().toISOString()
    const sitzung = this.sitzung
    // erst die Bilder ablegen, dann steht ihr Pfad im Vault in der Zeile (keine Bilddaten in der Ablage)
    const zeile = async (): Promise<AblageZeile> => {
      await this.bilderAblegen(bloecke)
      return { id: randomUUID(), von: 'claude', zeit, text, quelle: 'desktop', rechner: this.g.rechner, ...(sitzung ? { sitzung } : {}), bloecke: kuerzeBloecke(bloecke) }
    }
    void this.lege(zeile).catch((err: Error) => this.melde({ art: 'fertig', fehler: t('Die Antwort ließ sich nicht im Gespräch ablegen: {fehler}', { fehler: err.message }) }))
  }

  // Bilder, die der Nutzer mitschickt (Wunsch vom 03.11.2026: „sehe ich mein eigenes Bild im Chat nicht“): wie
  // Claudes Bilder für den Chat aufheben (chatBilder.ts), in der Ablage steht nur der Pfad
  private async legeEigeneBilder(bilder: ChatBild[]): Promise<string[]> {
    const d = new Date()
    const name = `Eingefuegt_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const aus: string[] = []
    for (const b of bilder) {
      const p = await legeChatBildAb(this.g.vault, basisVon(this.schluessel), null, b, name).catch(() => null)
      if (p) aus.push(p)
    }
    return aus
  }

  // Bilder aus den Werkzeugen dieses Zugs für den Chat aufheben (siehe chatBilder.ts); im Chat steht danach der Pfad statt
  // der Bilddaten
  private async bilderAblegen(bloecke: ChatBlock[]): Promise<void> {
    let neu = false
    for (const b of bloecke) {
      if (b.art !== 'werkzeug' || !b.bild?.startsWith('data:')) continue
      const d = this.bildDaten.get(b.id)
      this.bildDaten.delete(b.id)
      const pfad = d ? await legeChatBildAb(this.g.vault, basisVon(this.schluessel), d.quelle, d).catch(() => null) : null
      if (pfad) b.bild = pfad
      else delete b.bild
      neu = true
    }
    if (neu) this.melde({ art: 'geladen', nachrichten: this.nachrichten })
  }

  // Claude Code hat die nächste gesendete Nachricht gelesen. Ein Nachtrag kommt jetzt in die Ablage, nach dem, was
  // Claude bis hierher geantwortet hat, und rückt im Chat an diese Stelle
  private gelesen(): void {
    if (this.nachtragUhr) clearTimeout(this.nachtragUhr)
    this.nachtragUhr = null
    const w = this.wartend.shift()
    if (!w) return
    if (!this.laeuft) {
      this.laeuft = true
      this.melde({ art: 'zustand', zustand: this.kurz() })
    }
    if (!w.nachtrag) return
    this.legeZugAb()
    this.legeNachtrag(w.zeile)
    delete w.nachricht.wartet
    this.nachrichten = [...this.nachrichten.filter((n) => n !== w.nachricht), w.nachricht]
    this.melde({ art: 'geladen', nachrichten: this.nachrichten })
  }

  private legeNachtrag(z: AblageZeile): void {
    this.gesehen = z.id
    this.merke()
    void this.lege(z).catch((err: Error) => this.melde({ art: 'fertig', fehler: t('Das Gespräch ließ sich nicht im Laborbuch speichern: {fehler}', { fehler: err.message }) }))
  }

  // Claude Code beendet, bevor es die Nachträge gelesen hat: trotzdem in die Ablage, damit nichts verloren geht
  private nachtraegeAblegen(): void {
    if (this.nachtragUhr) clearTimeout(this.nachtragUhr)
    this.nachtragUhr = null
    const offen = this.wartend.filter((w) => w.nachtrag)
    this.wartend = []
    if (!offen.length) return
    this.legeZugAb()
    for (const w of offen) {
      this.legeNachtrag(w.zeile)
      delete w.nachricht.wartet
    }
    this.melde({ art: 'geladen', nachrichten: this.nachrichten })
  }

  // app: die App selbst schreibt (z. B. neue Messdaten, warten.ts); im Chat steht nur dieser Hinweis, als Zeile der App,
  // text geht an Claude
  // Teile des Eintrags zu diesem Gespräch (nur bei Gesprächen zu einem Eintrag)
  private eintragsStand(): Teile | null {
    const basis = basisVon(this.schluessel)
    if (basis === ALLGEMEIN || basis === EINRICHTUNG || nbAusSchluessel(basis) !== null) return null
    try {
      const r = ladeEintragMitText(this.g.vault, basis)
      return r ? teileVon(r.eintrag.felder, r.eintrag.text) : null
    } catch {
      return null
    }
  }

  // ersetzen: neu formulierte Frage (umformulieren); ersetzt = ID der alten Frage, verlauf = deren Vorgeschichte
  async sende(text: string, kontext: string, bilder: ChatBild[], ordner?: string, app?: string, ersetzen?: { ersetzt: string; verlauf: string }): Promise<{ fehler: string } | null> {
    if (!this.g.claude) return { fehler: t('Claude Code ist auf diesem Rechner nicht installiert.') }
    if (!text.trim() && !bilder.length) return { fehler: t('Die Nachricht ist leer.') }
    if (app && this.laeuft) return { fehler: 'Claude arbeitet noch.' }
    if (this.laeuft && this.prozess && !ersetzen) return await this.nachtrag(text, kontext, bilder)
    if (this.laeuft) return { fehler: t('Claude arbeitet noch. Erst warten oder stoppen.') }
    this.zuletzt = Date.now()
    // was inzwischen am Handy oder an einem anderen Rechner dazukam (oder alles, wenn diese Sitzung neu ist); bei einer
    // neu formulierten Frage nur, was vor der alten Frage stand
    const zeilen = this.lade()
    let vorher = this.sitzung ? nachholen(zeilen, this.gesehen, this.sitzung) : aktuell(zeilen).zeilen
    const bisAlte = ersetzen ? vorher.findIndex((z) => z.id === ersetzen.ersetzt) : -1
    if (bisAlte >= 0) vorher = vorher.slice(0, bisAlte)
    const person = personAus(this.g.vault)
    const verlauf = vorher.length
      ? `<laborbuch-verlauf>${this.sitzung ? 'Inzwischen in diesem Gespräch:' : 'Bisheriges Gespräch:'}\n${verlaufText(vorher, 20000, person ?? undefined)}\n</laborbuch-verlauf>\n\n`
      : ersetzen?.verlauf
        ? `${ersetzen.verlauf}\n\n`
        : ''
    // zum Eintrag das Projekt und die Startseite seines Gedächtnisses
    let hinweis = ''
    try {
      hinweis = ordner ? projektHinweis(this.g.vault, ordner) : ''
    } catch {
      hinweis = ''
    }
    const basis = basisVon(this.schluessel)
    const seite = nbAusSchluessel(basis)
    const kopf =
      basis === EINRICHTUNG
        ? 'Einrichtung der Laborbuch-App mit der Person (Leitfaden in den Anweisungen).'
        : basis === ALLGEMEIN
          ? 'Allgemeines Gespräch, an keinen Eintrag gebunden.'
          : seite !== null
            ? `Gespräch zur Notizbuchseite „${seite}“ (Laborbuch/_Notizbuch/${seite}.canvas).`
            : `Gespräch zum Eintrag ${basis}.`
    const vonApp = app ? fuerPerson(' Diese Nachricht schreibt die App selbst, nicht [Name]; [Name] ist vielleicht nicht am Rechner.', person) : ''
    // seit Claudes letzter Antwort geändert (nur innerhalb einer Sitzung der App; nach einem Neustart weiß sie es nicht)
    const jetztStand = this.standNachAntwort ? this.eintragsStand() : null
    const anders = this.standNachAntwort && jetztStand ? geaenderteTeile(this.standNachAntwort, jetztStand) : []
    const geaendertHinweis = anders.length ? fuerPerson(` Seit deiner letzten Antwort hat [Name] im Eintrag geändert: ${anders.join('; ')}. Lies diese Teile neu (eintrag_lesen), bevor du antwortest.`, person) : ''
    const inhalt: Roh[] = [{ type: 'text', text: `<laborbuch-kontext>${kopf}${vonApp}${geaendertHinweis} ${fuerPerson(kontext, person)}${hinweis}</laborbuch-kontext>\n\n${verlauf}${text}` }]
    const gueltig = bilder.slice(0, 10).filter((b) => /^image\/(png|jpeg|gif|webp)$/.test(b.typ) && b.base64.length <= 15_000_000)
    for (const b of gueltig) inhalt.push({ type: 'image', source: { type: 'base64', media_type: b.typ, data: b.base64 } })
    const dateien = await this.legeEigeneBilder(gueltig)
    const zeile: AblageZeile = app
      ? { id: randomUUID(), von: 'app', zeit: new Date().toISOString(), text: app, quelle: 'desktop', rechner: this.g.rechner, ...(this.sitzung ? { sitzung: this.sitzung } : {}) }
      : { id: randomUUID(), von: PERSON, zeit: new Date().toISOString(), text, quelle: 'desktop', rechner: this.g.rechner, ...(this.sitzung ? { sitzung: this.sitzung } : {}), ...(inhalt.length > 1 ? { bilder: inhalt.length - 1 } : {}), ...(dateien.length ? { bildDateien: dateien } : {}), ...(ersetzen ? { ersetzt: ersetzen.ersetzt } : {}) }
    try {
      await this.lege(zeile)
    } catch (err) {
      return { fehler: t('Das Gespräch ließ sich nicht im Laborbuch speichern: {fehler}', { fehler: (err as Error).message }) }
    }
    this.gesehen = zeile.id
    this.merke()
    this.starte()
    const n: ChatNachricht = app ? alsNachrichten([zeile])[0] : { id: zeile.id, rolle: 'du', bloecke: text.trim() ? [{ art: 'text', text }] : [], bilder: inhalt.length - 1, ...(dateien.length ? { bildDateien: dateien } : {}) }
    if (ersetzen) {
      // die alte Frage und was danach kam (die Sperre) verschwinden aus dem Chat, wie beim nächsten Lesen der Ablage
      const j = this.nachrichten.findIndex((x) => x.id === ersetzen.ersetzt)
      if (j >= 0) this.nachrichten = this.nachrichten.slice(0, j)
      this.nachrichten.push(n)
      this.melde({ art: 'geladen', nachrichten: this.nachrichten })
    } else {
      this.nachrichten.push(n)
      this.melde({ art: 'nachricht', nachricht: n })
    }
    this.teil = ''
    this.zug = []
    this.gestoppt = false
    this.laeuft = true
    this.melde({ art: 'zustand', zustand: this.kurz() })
    this.wartend.push({ zeile, nachricht: n, nachtrag: false })
    this.schreibe({ type: 'user', message: { role: 'user', content: inhalt } })
    return null
  }

  // „Neu formulieren“ nach einer Sperre der Schutzfilter (Wunsch vom 07.12.2026: die Frage oben anpassen statt eines
  // neuen Gesprächs). Claude Code macht mit einer Kopie der Sitzung bis vor der alten Frage weiter (--resume-session-at
  // mit --fork-session); die bisherige Sitzung bleibt unverändert. In der Ablage bleibt alles stehen, die neue Frage trägt
  // ersetzt, im Chat stehen die alte Frage und die Sperre danach nicht mehr. Bilder der alten Frage gehen nicht mit.
  async umformulieren(alteId: string, text: string, kontext: string, ordner?: string): Promise<{ fehler: string } | null> {
    if (this.laeuft) return { fehler: t('Claude arbeitet noch. Erst warten oder stoppen.') }
    if (!text.trim()) return { fehler: t('Die Nachricht ist leer.') }
    const a = aktuell(this.lade()).zeilen
    const i = a.findIndex((z) => z.id === alteId && istPerson(z.von))
    if (i < 0) return { fehler: t('Die Frage steht nicht mehr im Gespräch.') }
    let verlauf = ''
    if (this.sitzung) {
      let roh: string | null = null
      try {
        roh = readFileSync(join(gespraechsOrdner(this.g.vault), `${this.sitzung}.jsonl`), 'utf8')
      } catch {
        roh = null
      }
      const schnitt = roh === null ? null : schnittVorFrage(roh, a[i].text)
      if (roh === null || (schnitt && !schnitt.eltern)) {
        // Sitzung hier nicht zu finden, oder die alte Frage war ihre erste: neu, mit dem Gespräch davor als Vorgeschichte
        this.sitzung = null
        this.gabelung = false
        this.bis = null
        this.gesehen = null
        this.beendeProzess()
      } else if (schnitt?.eltern) {
        this.bis = schnitt.eltern
        verlauf = schnitt.verlauf
        this.gesehen = a[i - 1]?.id ?? null
        this.beendeProzess() // ein ruhender Prozess hat die ganze Sitzung geladen
      }
      // sonst kennt die Sitzung die alte Frage nicht (z. B. am Handy gestellt) und bleibt, wie sie ist
      this.merke()
    }
    return this.sende(text, kontext, [], ordner, undefined, { ersetzt: alteId, verlauf })
  }

  // Nachricht, während Claude arbeitet: gleich an Claude Code, mit dem Stand der App, ohne Vorgeschichte (die kennt
  // Claude in diesem Zug schon)
  private async nachtrag(text: string, kontext: string, bilder: ChatBild[]): Promise<{ fehler: string } | null> {
    this.zuletzt = Date.now()
    const person = personAus(this.g.vault)
    const inhalt: Roh[] = [{ type: 'text', text: `<laborbuch-kontext>Nachtrag, während du arbeitest. ${fuerPerson(kontext, person)}</laborbuch-kontext>\n\n${text}` }]
    const gueltig = bilder.slice(0, 10).filter((b) => /^image\/(png|jpeg|gif|webp)$/.test(b.typ) && b.base64.length <= 15_000_000)
    for (const b of gueltig) inhalt.push({ type: 'image', source: { type: 'base64', media_type: b.typ, data: b.base64 } })
    const dateien = await this.legeEigeneBilder(gueltig)
    const zeile: AblageZeile = { id: randomUUID(), von: PERSON, zeit: new Date().toISOString(), text, quelle: 'desktop', rechner: this.g.rechner, ...(this.sitzung ? { sitzung: this.sitzung } : {}), ...(inhalt.length > 1 ? { bilder: inhalt.length - 1 } : {}), ...(dateien.length ? { bildDateien: dateien } : {}) }
    const n: ChatNachricht = { id: zeile.id, rolle: 'du', bloecke: text.trim() ? [{ art: 'text', text }] : [], bilder: inhalt.length - 1, ...(dateien.length ? { bildDateien: dateien } : {}), wartet: true }
    this.nachrichten.push(n)
    this.melde({ art: 'nachricht', nachricht: n })
    this.wartend.push({ zeile, nachricht: n, nachtrag: true })
    this.schreibe({ type: 'user', message: { role: 'user', content: inhalt } })
    return null
  }

  async vermerke(hinweis: string): Promise<void> {
    const zeile: AblageZeile = { id: randomUUID(), von: 'app', zeit: new Date().toISOString(), text: hinweis, quelle: 'desktop', rechner: this.g.rechner }
    await this.lege(zeile)
    const n = alsNachrichten([zeile])[0]
    this.nachrichten.push(n)
    this.melde({ art: 'nachricht', nachricht: n })
    this.meldeZustand()
  }

  hatAnfrage(anfrage: string): boolean {
    return this.erlaubnisse.has(anfrage)
  }

  erlaube(anfrage: string, erlauben: boolean, immer: boolean): void {
    const e = this.erlaubnisse.get(anfrage)
    if (!e) return
    this.erlaubnisse.delete(anfrage)
    const antwort = erlauben
      ? { behavior: 'allow', updatedInput: e.eingabe, ...(immer && Array.isArray(e.vorschlaege) ? { updatedPermissions: e.vorschlaege } : {}) }
      : { behavior: 'deny', message: fuerPerson('[Name] hat das in der App abgelehnt.', personAus(this.g.vault)) }
    this.schreibe({ type: 'control_response', response: { subtype: 'success', request_id: anfrage, response: antwort } })
    this.melde({ art: 'erlaubnisErledigt', anfrage })
  }

  stopp(): void {
    if (!this.prozess || !this.laeuft) return
    this.gestoppt = true
    this.schreibe({ type: 'control_request', request_id: randomUUID(), request: { subtype: 'interrupt' } })
  }

  // Lief gerade ein Zug, als die App Claude Code beendet (App geschlossen oder Update, neues Gespräch mitten in der
  // Arbeit): was bis hierher da ist, bleibt mit Vermerk im Gespräch. Vorher ging der ganze Zug spurlos verloren
  // (Auswertung der Gespräche vom 09.11.2026: Frage blieb 28 min ohne jede Zeile, bis er „?“ schrieb).
  // Sofort geschrieben, weil die App gleich danach enden kann.
  private legeAbbruchAb(): void {
    const n: ChatNachricht = { id: randomUUID(), rolle: 'claude', bloecke: [{ art: 'text', text: this.teil.trim() ? `${this.teil}\n\n${ABGEBROCHEN}` : ABGEBROCHEN }] }
    this.nachrichten.push(n)
    this.zug.push(n)
    this.melde({ art: 'nachricht', nachricht: n })
    this.teil = ''
    const bloecke = this.zug.flatMap((x) => x.bloecke)
    this.zug = []
    // Bilddaten gehören nicht in die Ablage; zum Aufheben für den Chat ist keine Zeit mehr
    for (const b of bloecke) if (b.art === 'werkzeug' && b.bild?.startsWith('data:')) delete b.bild
    const text = bloecke.flatMap((b) => (b.art === 'text' ? [b.text] : [])).join('\n\n')
    try {
      haengeAnSofort(this.g.vault, this.schluessel, { id: randomUUID(), von: 'claude', zeit: new Date().toISOString(), text, quelle: 'desktop', rechner: this.g.rechner, ...(this.sitzung ? { sitzung: this.sitzung } : {}), bloecke: kuerzeBloecke(bloecke) })
      this.dateiStand = this.stand()
    } catch {
      /* dann fehlt die Zeile wie früher */
    }
  }

  beendeProzess(): void {
    const p = this.prozess
    this.prozess = null
    if (p && this.laeuft) this.legeAbbruchAb()
    this.nachtraegeAblegen()
    this.laeuft = false
    this.neustarten = false
    this.erlaubnisse.clear()
    if (!p) return
    p.stdin.end()
    // Unter Windows ganzen Prozessbaum beenden; bei claude.cmd träfe kill() nur cmd.exe
    if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () => p.kill())
    else p.kill()
  }

  // neues Gespräch: in der Ablage eine Zeile „Neues Gespräch“ (das bisherige bleibt als früheres lesbar)
  async neu(): Promise<void> {
    this.beendeProzess()
    const zeilen = leseAblage(this.g.vault, this.schluessel)
    let start = aktuell(zeilen).start
    if (aktuell(zeilen).zeilen.length) {
      const z: AblageZeile = { id: randomUUID(), von: 'app', zeit: new Date().toISOString(), text: NEUES_GESPRAECH, neu: true, quelle: 'desktop', rechner: this.g.rechner }
      await this.lege(z)
      start = z.id
    }
    this.sitzung = null
    this.gesehen = null
    this.gabelung = false
    this.bis = null
    this.abschnitt = start
    this.nachrichten = []
    this.teil = ''
    this.antwortKennung = null
    this.g.sitzungen.setze(this.schluessel, null)
    this.melde({ art: 'zustand', zustand: this.kurz() })
  }

  // frühere Gespräche dieses Eintrags (neueste zuerst), auch die geschlossener Reiter, dann Gespräche aus der Zeit
  // davor, die bei Claude Code auf diesem Rechner liegen (beim Eintrag nur die, in denen er offen war)
  verlauf(): ChatGespraech[] {
    const basis = basisVon(this.schluessel)
    const schon = this.g.sitzungen.uebernommen()
    const teile = reiterVon(this.g.vault, basis).flatMap((nr) =>
      abschnitte(leseAblage(this.g.vault, reiterSchluessel(basis, nr)))
        .slice(0, -1)
        .filter((a) => a.zeilen.length && !schon.has(abschnittKennung(reiterSchluessel(basis, nr), a.start)))
        .map((a) => ({ nr, a }))
    )
    teile.sort((x, y) => (x.a.zeilen[x.a.zeilen.length - 1].zeit < y.a.zeilen[y.a.zeilen.length - 1].zeit ? 1 : -1))
    const frueher: ChatGespraech[] = teile.map(({ nr, a }) => ({
      id: `a:${nr}_${a.start || 'anfang'}`,
      titel: titelVon(a.zeilen) || t('Gespräch ohne Frage'),
      zeit: a.zeilen[a.zeilen.length - 1].zeit,
      eintraege: [], // gehört zu diesem Gespräch, die Nummer stünde nur doppelt da
      art: 'frueher'
    }))
    const alt = listeGespraeche(this.g.vault, 50, undefined, NEUE_ART)
      .filter((x) => !schon.has(x.id) && basis !== EINRICHTUNG && (basis === ALLGEMEIN || x.eintraege.some((nr) => nr.toUpperCase() === basis.toUpperCase())))
      .map((x): ChatGespraech => ({ ...x, id: `s:${x.id}`, art: 'claude-code' }))
    return [...frueher, ...alt]
  }

  // früheres Gespräch hier fortsetzen (Wunsch vom 05.11.2026: früher nur zum Lesen, das war „ein Rätsel“; die
  // Oberfläche öffnet es in einem eigenen Reiter). Aus der Ablage: die Zeilen kommen als laufendes Gespräch in die
  // Ablage dieses Gesprächs; liegt die Sitzung von Claude Code noch auf diesem Rechner, setzt Claude Code eine Kopie
  // davon fort, sonst bekommt Claude das bisherige Gespräch mit der nächsten Nachricht als Vorgeschichte. Das alte
  // steht danach nicht mehr unter den früheren (sonst doppelt). Aus Claude Code (ältere Gespräche): genauso, aus
  // dessen Sitzung
  async oeffne(id: unknown): Promise<ChatZustand | ChatAnsicht | { fehler: string }> {
    if (typeof id !== 'string' || !/^[as]:[\w-]+$/.test(id)) return { fehler: t('Ungültige Anfrage.') }
    if (this.laeuft) return { fehler: t('Claude arbeitet noch. Erst warten oder stoppen.') }
    if (id.startsWith('a:')) {
      const m = /^a:(\d{1,3})_([\w-]+)$/.exec(id)
      if (!m) return { fehler: t('Ungültige Anfrage.') }
      const start = m[2] === 'anfang' ? '' : m[2]
      const quelle = reiterSchluessel(basisVon(this.schluessel), Number(m[1]))
      const a = abschnitte(leseAblage(this.g.vault, quelle)).find((x) => x.start === start)
      if (!a || !a.zeilen.length) return { fehler: t('Dieses Gespräch gibt es nicht mehr.') }
      await this.neu()
      let letzte: string | null = null
      for (const z of a.zeilen) {
        const kopie: AblageZeile = { ...z, id: randomUUID() }
        await this.lege(kopie)
        letzte = kopie.id
      }
      this.g.sitzungen.merkeUebernommen(abschnittKennung(quelle, start))
      this.lade()
      const sitzung = [...a.zeilen].reverse().find((z) => typeof z.sitzung === 'string' && /^[\w-]+$/.test(z.sitzung))?.sitzung
      if (sitzung && existsSync(join(gespraechsOrdner(this.g.vault), `${sitzung}.jsonl`))) {
        this.sitzung = sitzung
        this.gesehen = letzte
        this.gabelung = true
        this.bis = null
        this.merke()
      }
      return this.zustand()
    }
    const sitzung = id.slice(2)
    const datei = join(gespraechsOrdner(this.g.vault), `${sitzung}.jsonl`)
    if (!existsSync(datei)) return { fehler: t('Dieses Gespräch gibt es nicht mehr.') }
    const alte = leseGespraech(datei)
    await this.neu()
    let letzte: string | null = null
    for (const n of alte) {
      const text = n.bloecke.flatMap((b) => (b.art === 'text' ? [b.text] : [])).join('\n\n')
      const z: AblageZeile =
        n.rolle === 'du'
          ? { id: randomUUID(), von: PERSON, zeit: new Date().toISOString(), text, quelle: 'desktop', rechner: this.g.rechner, sitzung, ...(n.bilder ? { bilder: n.bilder } : {}), ...(n.bildDateien?.length ? { bildDateien: n.bildDateien } : {}) }
          : { id: randomUUID(), von: 'claude', zeit: new Date().toISOString(), text, quelle: 'desktop', rechner: this.g.rechner, sitzung, bloecke: kuerzeBloecke(n.bloecke) }
      await this.lege(z)
      letzte = z.id
    }
    this.g.sitzungen.merkeUebernommen(sitzung)
    this.lade()
    this.sitzung = sitzung
    this.gesehen = letzte
    this.gabelung = true
    this.bis = null
    this.merke()
    return this.zustand()
  }

  // Modell, Denken oder Berechtigung gewechselt: beim nächsten Senden startet Claude Code neu und setzt fort
  neuEinstellen(): void {
    if (this.laeuft) this.neustarten = true
    else this.beendeProzess()
    this.melde({ art: 'zustand', zustand: this.kurz() })
  }
}

// Alle Gespräche der App: je Eintrag eins (Schlüssel = Ordner des Eintrags) und das allgemeine
export class ClaudeChat {
  private g: Gemeinsam
  private gespraeche = new Map<string, Gespraech>()

  // zusatz: weitere Argumente (z. B. --mcp-config mit den Laborbuch-Werkzeugen); ordner: Benutzerordner der App
  constructor(claude: string | null, vault: string, zusatz: string[], ordner: string, melde: (e: ChatEreignis) => void, rechner = hostname()) {
    this.g = { claude, vault, zusatz, ordner, rechner, einstellungen: new Einstellungen(ordner), sitzungen: new Sitzungen(ordner), melde }
  }

  // Stand des Kontingents, den Claude Code in den Gesprächen meldet
  beiKontingent(fn: (info: unknown) => void): void {
    this.g.kontingent = fn
  }

  private hole(schluessel: unknown): Gespraech {
    const k = gueltigerSchluessel(schluessel) ? schluessel : ALLGEMEIN
    let g = this.gespraeche.get(k)
    if (!g) {
      g = new Gespraech(k, this.g)
      this.gespraeche.set(k, g)
    }
    return g
  }

  zustand(schluessel: unknown): ChatZustand {
    return this.hole(schluessel).zustand()
  }

  // wie viele Claude Code gerade offen sind (für die Tests)
  prozesse(): number {
    return [...this.gespraeche.values()].filter((g) => g.hatProzess()).length
  }

  async sende(schluessel: unknown, text: string, kontext: string, bilder: ChatBild[], ordner?: string): Promise<{ fehler: string } | null> {
    const g = this.hole(schluessel)
    const r = await g.sende(text, kontext, bilder, ordner)
    this.raeumeAuf()
    return r
  }

  // „Neu formulieren“ nach einer Sperre: die Frage alteId durch text ersetzen
  async umformulieren(schluessel: unknown, alteId: string, text: string, kontext: string, ordner?: string): Promise<{ fehler: string } | null> {
    const r = await this.hole(schluessel).umformulieren(alteId, text, kontext, ordner)
    this.raeumeAuf()
    return r
  }

  // ein Warten beenden (Knopf im Chat)
  wartenBeenden(schluessel: unknown, id: unknown): void {
    if (typeof id === 'string') beendeWarten([id])
    this.hole(schluessel).meldeZustand()
  }

  // Warten geändert (Werkzeug, Wächter): Zustand neu melden
  wartenGeaendert(ordner: string): void {
    this.gespraeche.get(ordner)?.meldeZustand()
  }

  // nur ein Hinweis der App im Gespräch, ohne Claude zu starten (Claude liest ihn beim nächsten Mal mit)
  async vermerkeApp(ordner: string, hinweis: string): Promise<void> {
    await this.hole(ordner).vermerke(hinweis)
  }

  // die App schreibt selbst ins Gespräch eines Eintrags (hinweis steht im Chat, text bekommt Claude)
  async sendeApp(ordner: string, hinweis: string, text: string): Promise<{ fehler: string } | null> {
    const g = this.hole(ordner)
    const r = await g.sende(text, '', [], ordner, hinweis)
    this.raeumeAuf()
    return r
  }

  // höchstens MAX_RUHEND ruhende Claude Code offen lassen, die zuletzt benutzten
  private raeumeAuf(): void {
    const ruhend = [...this.gespraeche.values()].filter((g) => g.hatProzess() && !g.laeuft).sort((a, b) => b.zuletzt - a.zuletzt)
    const arbeitend = [...this.gespraeche.values()].filter((g) => g.laeuft).length
    for (const g of ruhend.slice(Math.max(0, MAX_RUHEND - arbeitend))) g.beendeProzess()
  }

  erlaube(anfrage: string, erlauben: boolean, immer: boolean): void {
    for (const g of this.gespraeche.values()) if (g.hatAnfrage(anfrage)) g.erlaube(anfrage, erlauben, immer)
  }

  stopp(schluessel: unknown): void {
    this.hole(schluessel).stopp()
  }

  async neu(schluessel: unknown): Promise<void> {
    await this.hole(schluessel).neu()
  }

  verlauf(schluessel: unknown): ChatGespraech[] {
    return this.hole(schluessel).verlauf()
  }

  oeffne(schluessel: unknown, id: unknown): Promise<ChatZustand | ChatAnsicht | { fehler: string }> {
    return this.hole(schluessel).oeffne(id)
  }

  laufende(): string[] {
    return [...this.gespraeche.values()].filter((g) => g.laeuft).map((g) => g.schluessel)
  }

  // Ablage von außen geändert (Nextcloud, Antwort fürs Handy): offene Gespräche neu lesen
  aktualisiere(schluessel?: string): void {
    for (const g of this.gespraeche.values()) if (!schluessel || g.schluessel === schluessel) g.aktualisiere()
  }

  waehleModell(modell: unknown): void {
    if (!gueltigesModell(modell)) return
    this.g.einstellungen.modell = modell
    this.neuEinstellen()
  }

  waehleDenken(denken: unknown): void {
    if (typeof denken !== 'string' || !DENKEN.includes(denken)) return
    this.g.einstellungen.denken = denken
    this.neuEinstellen()
  }

  waehleBerechtigung(stufe: unknown): void {
    if (typeof stufe !== 'string' || !BERECHTIGUNGEN.includes(stufe)) return
    this.g.einstellungen.berechtigung = stufe
    this.neuEinstellen()
  }

  private neuEinstellen(): void {
    this.g.einstellungen.merke()
    for (const g of this.gespraeche.values()) g.neuEinstellen()
  }

  beenden(): void {
    for (const g of this.gespraeche.values()) g.beendeProzess()
  }
}
