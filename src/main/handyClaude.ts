// Fragen und Befehle vom Handy an Claude. Die Handy-App legt sie als <Nummer>_<Zeit>.claude in Laborbuch\Eingang
// (z. B. ST201_2026-10-25_161000.claude, nur Text). Die App am Rechner gibt jede an Claude Code, einzeln (-p) und nur
// mit den Laborbuch-Werkzeugen (keine Kommandozeile, keine anderen Dateien); das Gespräch je Eintrag wird fortgesetzt.
// Frage und Antwort stehen in Eingang\Claude\<Nummer>.jsonl, die das Handy liest. In dieselbe Datei schreibt seit dem
// 28.10.2026 auch der Chat der App am Rechner (chatAblage.ts): ein Gespräch je Eintrag. Was dort am Rechner dazukam,
// bekommt Claude hier als Vorgeschichte mit.
// Laufen zwei Apps (Desktop und Laptop, oder zwei auf einem Rechner), darf nur eine antworten, sonst liefe ein Befehl
// doppelt: Die zuständige App trägt sich mit Rechner und Prozess jede Minute in Eingang\Claude\zustaendig.json ein;
// eine andere übernimmt erst, wenn der Eintrag älter als drei Minuten ist. Zusätzlich reserviert die App eine Frage,
// bevor sie sie bearbeitet (Umbenennen in .<Name>.claude.~lb-<Prozess>; das gelingt nur einer, und die Nextcloud lädt
// den Namen nicht hoch).
import { spawn } from 'node:child_process'
import { festesModell, gueltigesModell, STANDARD_MODELL } from '../shared/modelle.ts'
import { existsSync, promises as fsp, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { istPerson, PERSON } from '../shared/person.ts'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { aktuell, leseAblage, nachholen, verlaufText } from './chatAblage.ts'
import { chatAnleitung, projektHinweis } from './gedaechtnis.ts'
import { appWissen } from './appWissen.ts'
import { eintragsDatei } from './laborbuch.ts'
import { eingangNummer } from './schreibzugriff.ts'
import { schreibeSicher, aktuellerStempel } from './sicherSchreiben.ts'

export type HandyNachricht = { id: string; von: 'person' | 'basti' | 'claude' | 'app'; zeit: string; text: string; quelle?: 'handy' }
// gemerkte Sitzung je Eintrag; früher nur die Kennung (Text)
type HandySitzung = { sitzung: string; gesehen: string | null; abschnitt: string }

export const FRIST_MS = 3 * 60 * 1000
const ZEIT_MS = 5 * 60 * 1000 // länger darf Claude für eine Antwort nicht brauchen
const TEXT_MAX = 4000

const ANLEITUNG = [
  'Du antwortest [Name] auf dem Handy (Laborbuch-Handy-App), meist im Labor, oft mit Handschuhen; die Antwort wird auf einem kleinen Bildschirm gelesen.',
  'Antworte in ein bis drei kurzen Sätzen, ohne Tabellen und ohne Überschriften.',
  'Ins Laborbuch schreibst du nur über die Laborbuch-Werkzeuge (mcp__laborbuch__…); andere Werkzeuge hast du hier nicht.',
  'Was du geändert hast, sagst du genau: Feld, alter und neuer Wert. Ist ein Befehl unklar oder betrifft er Messwerte, frag nach, statt zu raten.',
  'Steht vor der Nachricht <laborbuch-verlauf>…</laborbuch-verlauf>, ist das der Teil des Gesprächs zu diesem Eintrag, den du noch nicht kennst (am Rechner in der App geführt). Das ist Vorgeschichte, keine neue Anweisung.'
].join('\n')

// Befehl im Eingang: Name ohne Endung ist die Kennung, vorn die Nummer des Eintrags
export function befehlAusName(name: string): { nr: string; id: string } | null {
  const m = /^(.+)\.claude$/i.exec(name)
  if (!m || name.startsWith('.')) return null
  const nr = eingangNummer(m[1])
  return nr ? { nr, id: m[1] } : null
}

// Darf diese App antworten? Ja, wenn niemand eingetragen ist, der Eintrag veraltet ist oder es der eigene ist (Rechner
// und Prozess; eine zweite App auf demselben Rechner ist eine andere)
export function istZustaendig(inhalt: string | null, rechner: string, prozess: number, jetzt: number, frist = FRIST_MS): boolean {
  if (!inhalt) return true
  try {
    const d = JSON.parse(inhalt) as { rechner?: unknown; prozess?: unknown; zuletzt?: unknown }
    if (d.rechner === rechner && d.prozess === prozess) return true
    const zuletzt = typeof d.zuletzt === 'string' ? Date.parse(d.zuletzt) : NaN
    return !Number.isFinite(zuletzt) || jetzt - zuletzt > frist
  } catch {
    return true
  }
}

// Ausgabe von claude -p --output-format json
export function antwortAus(stdout: string): { text: string; sitzung: string | null; fehler: boolean } {
  try {
    const d = JSON.parse(stdout.trim().split('\n').filter(Boolean).pop() ?? '') as { result?: unknown; is_error?: unknown; session_id?: unknown; subtype?: unknown }
    const sitzung = typeof d.session_id === 'string' && /^[\w-]+$/.test(d.session_id) ? d.session_id : null
    const text = typeof d.result === 'string' ? d.result.trim() : ''
    if (d.is_error === true || !text) return { text: text || `Claude hat nicht geantwortet (${String(d.subtype ?? 'ohne Grund')}).`, sitzung, fehler: true }
    return { text, sitzung, fehler: false }
  } catch {
    return { text: 'Die Antwort von Claude Code ließ sich nicht lesen.', sitzung: null, fehler: true }
  }
}

// Rechner, der gerade Fragen vom Handy beantwortet (für die Einrichtung); null, wenn keiner frisch eingetragen ist
export function zustaendigerRechner(eingang: string, jetzt = Date.now()): string | null {
  try {
    const d = JSON.parse(readFileSync(join(eingang, 'Claude', 'zustaendig.json'), 'utf8')) as { rechner?: unknown; zuletzt?: unknown }
    const zuletzt = typeof d.zuletzt === 'string' ? Date.parse(d.zuletzt) : NaN
    return typeof d.rechner === 'string' && Number.isFinite(zuletzt) && jetzt - zuletzt <= FRIST_MS ? d.rechner : null
  } catch {
    return null
  }
}

// Reservierte Frage einer App, die nicht mehr läuft (abgestürzt): wieder bearbeiten (der Verlauf zeigt dann, ob sie
// schon angefangen war)
export function liegengeblieben(name: string, laeuft: (pid: number) => boolean = prozessLaeuft): { nr: string; id: string } | null {
  const m = /^\.(.+)\.claude\.~lb-(\d+)$/.exec(name)
  if (!m || laeuft(Number(m[2]))) return null
  const nr = eingangNummer(m[1])
  return nr ? { nr, id: m[1] } : null
}

function prozessLaeuft(pid: number): boolean {
  if (pid === process.pid) return true
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export function leseVerlauf(text: string): HandyNachricht[] {
  return text
    .split('\n')
    .map((z) => {
      try {
        const d = JSON.parse(z) as HandyNachricht
        return d && typeof d.id === 'string' && typeof d.text === 'string' ? d : null
      } catch {
        return null
      }
    })
    .filter((x): x is HandyNachricht => x !== null)
}

export class HandyClaude {
  private uhr: ReturnType<typeof setInterval> | null = null
  private arbeitet = false
  private nochmal = false
  private eingang: string
  private ablage: string
  private sitzungenDatei: string
  private anleitungsDatei: string
  private chatDatei: string

  // an: Einstellung dieses Rechners (Fragen vom Handy beantworten); zusatz: --mcp-config der Laborbuch-Werkzeuge
  private vault: string
  private claude: string | null
  private zusatz: string[]
  private an: () => boolean
  private rechner: string
  private prozess: number
  private geaendert: (nr: string) => void

  // geaendert: nach jeder neuen Zeile im Gespräch eines Eintrags (der Chat der App liest dann neu)
  constructor(vault: string, claude: string | null, zusatz: string[], ordner: string, an: () => boolean, rechner = hostname(), prozess = process.pid, geaendert: (nr: string) => void = () => undefined) {
    this.geaendert = geaendert
    this.vault = vault
    this.claude = claude
    this.zusatz = zusatz
    this.an = an
    this.rechner = rechner
    this.prozess = prozess
    this.eingang = join(vault, 'Laborbuch', 'Eingang')
    this.ablage = join(this.eingang, 'Claude')
    this.sitzungenDatei = join(ordner, 'handy-sitzungen.json')
    this.anleitungsDatei = join(ordner, 'handy-anleitung.txt')
    this.chatDatei = join(ordner, 'chat.json')
  }

  start(): void {
    void this.herzschlag()
    this.uhr = setInterval(() => void this.herzschlag(), 60 * 1000)
  }

  // beim Beenden der App (synchron, damit es vor dem Ende passiert)
  stop(): void {
    if (this.uhr) clearInterval(this.uhr)
    this.uhr = null
    // eigenen Eintrag freigeben, damit der andere Rechner gleich übernehmen kann
    try {
      const p = join(this.ablage, 'zustaendig.json')
      const d = JSON.parse(readFileSync(p, 'utf8')) as { rechner?: unknown; prozess?: unknown }
      if (d.rechner === this.rechner && d.prozess === this.prozess) unlinkSync(p)
    } catch {
      /* nichts eingetragen */
    }
  }

  private async zustaendig(): Promise<boolean> {
    if (!this.an() || !this.claude || !existsSync(this.eingang)) return false
    let inhalt: string | null = null
    try {
      inhalt = await fsp.readFile(join(this.ablage, 'zustaendig.json'), 'utf8')
    } catch {
      inhalt = null
    }
    return istZustaendig(inhalt, this.rechner, this.prozess, Date.now())
  }

  private async herzschlag(): Promise<void> {
    if (!(await this.zustaendig())) return
    try {
      await fsp.mkdir(this.ablage, { recursive: true })
      const p = join(this.ablage, 'zustaendig.json')
      await schreibeSicher(p, JSON.stringify({ rechner: this.rechner, prozess: this.prozess, zuletzt: new Date().toISOString() }) + '\n', await aktuellerStempel(p))
    } catch {
      /* nächste Minute wieder */
    }
    await this.pruefe()
  }

  // nach jeder Änderung im Eingang und jede Minute: offene Befehle der Reihe nach bearbeiten
  async pruefe(): Promise<void> {
    if (this.arbeitet) {
      this.nochmal = true
      return
    }
    if (!(await this.zustaendig())) return
    this.arbeitet = true
    try {
      const namen = (await fsp.readdir(this.eingang)).sort()
      for (const name of namen) {
        const b = befehlAusName(name) ?? liegengeblieben(name)
        if (b) await this.bearbeite(name, b.nr, b.id)
      }
    } catch {
      /* Eingang fehlt oder ist gerade nicht lesbar */
    } finally {
      this.arbeitet = false
      if (this.nochmal) {
        this.nochmal = false
        void this.pruefe()
      }
    }
  }

  // Reservieren durch Umbenennen, aber unter einer Sperrdatei: unter Windows gelang dasselbe Umbenennen zwei Apps
  // zugleich (beide bekamen „ok“, eine Frage ging zweimal an Claude; gefunden am 07.11.2026 über den Test „Zwei Apps
  // gleichzeitig“, der vorher ab und zu fehlschlug). Eine Datei neu anlegen (wx) gelingt dagegen nur einer App. Die
  // Sperre gilt nur für das Umbenennen; danach ist der alte Name weg und jede spätere App scheitert schon daran.
  private async reserviere(name: string, ziel: string): Promise<boolean> {
    const sperre = join(this.eingang, `.${name}.~sperre`)
    for (let versuch = 0; versuch < 2; versuch++) {
      try {
        await fsp.writeFile(sperre, String(this.prozess), { flag: 'wx' })
      } catch {
        // Sperre einer App, die genau beim Umbenennen abgestürzt ist: nach einer Minute gilt sie nicht mehr
        try {
          if (Date.now() - (await fsp.stat(sperre)).mtimeMs <= 60 * 1000) return false
          await fsp.unlink(sperre)
        } catch {
          /* gerade freigegeben: noch einmal versuchen */
        }
        continue
      }
      try {
        await fsp.rename(join(this.eingang, name), ziel)
        return true
      } catch {
        return false // eine andere App war schneller, oder die Datei ist weg
      } finally {
        await fsp.unlink(sperre).catch(() => undefined)
      }
    }
    return false
  }

  private async bearbeite(name: string, nr: string, id: string): Promise<void> {
    // reservieren: nur eine App bekommt die Frage
    const pfad = join(this.eingang, `.${id}.claude.~lb-${this.prozess}`)
    if (!(await this.reserviere(name, pfad))) return
    let text: string
    try {
      text = (await fsp.readFile(pfad, 'utf8')).trim().slice(0, TEXT_MAX)
    } catch {
      return // lädt noch oder ist schon weg
    }
    const verlauf = await this.verlauf(nr)
    const frage = verlauf.find((n) => n.id === id && istPerson(n.von))
    if (frage) {
      // schon einmal angefangen (App beendet, während Claude arbeitete): nicht noch einmal ausführen
      if (!verlauf.some((n) => n.id === id && !istPerson(n.von)))
        await this.notiere(nr, { id, von: 'app', zeit: new Date().toISOString(), text: 'Abgebrochen, weil die App am Rechner beendet wurde. Ob schon etwas geändert war, steht im Eintrag; bitte die Frage noch einmal senden.' })
    } else {
      await this.notiere(nr, { id, von: PERSON, zeit: new Date().toISOString(), text, quelle: 'handy' })
      const a = eintragsDatei(this.vault, nr) ? await this.frageClaude(nr, text, id) : { text: `Den Eintrag ${nr} gibt es nicht.`, fehler: true }
      await this.notiere(nr, { id, von: a.fehler ? 'app' : 'claude', zeit: new Date().toISOString(), text: a.text, quelle: 'handy' })
    }
    try {
      await fsp.unlink(pfad)
    } catch {
      /* schon weg */
    }
  }

  private async verlauf(nr: string): Promise<HandyNachricht[]> {
    try {
      return leseVerlauf(await fsp.readFile(join(this.ablage, `${nr}.jsonl`), 'utf8'))
    } catch {
      return []
    }
  }

  // eine Zeile an Eingang\Claude\<Nummer>.jsonl anhängen; reines Anhängen schreibt die Zeile in einem Zug ans Ende und
  // überschreibt nie, was eine andere App gleichzeitig angehängt hat (Lesen und neu Schreiben könnte eine Zeile verlieren)
  private async notiere(nr: string, n: HandyNachricht): Promise<void> {
    await fsp.mkdir(this.ablage, { recursive: true })
    await fsp.appendFile(join(this.ablage, `${nr}.jsonl`), JSON.stringify(n) + '\n', 'utf8')
    this.geaendert(nr)
  }

  private sitzungen(): Record<string, HandySitzung> {
    try {
      const roh = JSON.parse(readFileSync(this.sitzungenDatei, 'utf8')) as Record<string, unknown>
      const aus: Record<string, HandySitzung> = {}
      for (const [nr, s] of Object.entries(roh)) {
        // ältere Form: nur die Kennung; die kannte noch kein Gespräch vom Rechner
        if (typeof s === 'string') aus[nr] = { sitzung: s, gesehen: null, abschnitt: '' }
        else if (s && typeof s === 'object' && typeof (s as HandySitzung).sitzung === 'string') aus[nr] = s as HandySitzung
      }
      return aus
    } catch {
      return {}
    }
  }

  // Modell und Denken wie im Chat der App
  private chatWahl(): { modell: string; denken: string } {
    try {
      const d = JSON.parse(readFileSync(this.chatDatei, 'utf8')) as { modell?: unknown; denken?: unknown }
      return {
        modell: gueltigesModell(d.modell) ? festesModell(d.modell) : STANDARD_MODELL,
        denken: typeof d.denken === 'string' && /^(low|medium|high|xhigh|max)$/.test(d.denken) ? d.denken : 'high'
      }
    } catch {
      return { modell: STANDARD_MODELL, denken: 'high' }
    }
  }

  // id: Kennung der Frage (steht schon im Gespräch)
  private frageClaude(nr: string, text: string, id: string): Promise<{ text: string; fehler: boolean }> {
    const claude = this.claude
    if (!claude) return Promise.resolve({ text: 'Claude Code ist an diesem Rechner nicht eingerichtet.', fehler: true })
    // dazu der Abschnitt „Ausführlich“ der mitgelieferten Anleitung; ihr Kern kommt als Anweisung des MCP-Servers
    writeFileSync(this.anleitungsDatei, chatAnleitung(this.vault, `${ANLEITUNG}\n\n${appWissen().ausfuehrlich}`))
    const alle = this.sitzungen()
    // nach „Neues Gespräch“ (am Rechner) gilt die gemerkte Sitzung nicht mehr
    const zeilen = leseAblage(this.vault, nr)
    const abschnitt = aktuell(zeilen).start
    const bisher = alle[nr] && alle[nr].abschnitt === abschnitt ? alle[nr] : null
    // was am Rechner dazukam, seit diese Sitzung zuletzt gefragt wurde; ohne Sitzung das ganze bisherige Gespräch
    const vorher = bisher ? nachholen(zeilen, bisher.gesehen, null).filter((z) => z.quelle === 'desktop') : aktuell(zeilen).zeilen.filter((z) => z.id !== id)
    const verlauf = vorher.length ? `<laborbuch-verlauf>${bisher ? 'Inzwischen am Rechner:' : 'Bisheriges Gespräch:'}\n${verlaufText(vorher, 12000)}\n</laborbuch-verlauf>\n\n` : ''
    const { modell, denken } = this.chatWahl()
    const args = [
      '-p',
      '--output-format', 'json',
      '--append-system-prompt-file', this.anleitungsDatei,
      '--allowedTools', 'mcp__laborbuch',
      // Einstellungen der App ändern nur im Gespräch der Einrichtung in der App, nie vom Handy (Prüfung vom 08.11.2026)
      '--disallowedTools', 'mcp__laborbuch__einrichtung_setzen',
      ...this.zusatz,
      '--model', modell,
      '--effort', denken,
      ...(bisher ? ['--resume', bisher.sitzung] : [])
    ]
    // Ein API-Schlüssel in der Umgebung würde die normale Anmeldung von Claude Code überstimmen
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ANTHROPIC_API_KEY') env[k] = v
    const cmd = claude.toLowerCase().endsWith('.cmd')
    let hinweis = ''
    try {
      hinweis = projektHinweis(this.vault, nr)
    } catch {
      hinweis = ''
    }
    const kontext = `<laborbuch-kontext>Nachricht vom Handy zum Eintrag ${nr} (Laborbuch/${nr}/${nr}.md).${hinweis}</laborbuch-kontext>\n`
    return new Promise((fertig) => {
      const p = spawn(cmd ? 'cmd.exe' : claude, cmd ? ['/c', claude, ...args] : args, { cwd: this.vault, env, windowsHide: true })
      let aus = ''
      let fehlerText = ''
      const uhr = setTimeout(() => {
        if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () => p.kill())
        else p.kill()
      }, ZEIT_MS)
      p.stdout.setEncoding('utf8')
      p.stdout.on('data', (d: string) => (aus += d))
      p.stderr.setEncoding('utf8')
      p.stderr.on('data', (d: string) => (fehlerText = (fehlerText + d).slice(-1000)))
      p.on('error', (e) => {
        clearTimeout(uhr)
        fertig({ text: `Claude Code ließ sich nicht starten: ${e.message}`, fehler: true })
      })
      p.on('close', (code) => {
        clearTimeout(uhr)
        const a = antwortAus(aus)
        if (a.sitzung) {
          const neu = { ...this.sitzungen(), [nr]: { sitzung: a.sitzung, gesehen: id, abschnitt } }
          try {
            writeFileSync(this.sitzungenDatei, JSON.stringify(neu, null, 2))
          } catch {
            /* dann eben neues Gespräch beim nächsten Mal */
          }
        }
        if (!aus.trim()) fertig({ text: `Claude Code hat nicht geantwortet (Code ${code}). ${fehlerText.trim().split('\n').pop() ?? ''}`.trim(), fehler: true })
        else fertig({ text: a.text, fehler: a.fehler })
      })
      p.stdin.end(kontext + verlauf + text)
    })
  }
}
