// Kontingent von Claude im Chatfenster (Wunsch vom 04.11.2026 aus der Testphase): wie viel vom 5-Stunden-Fenster und
// von der Woche schon verbraucht ist. Zwei Quellen, beide von Claude Code selbst, nichts geht an einen anderen Dienst:
// - get_usage im Steuerprotokoll: ein kurzer Claude Code ohne Nachricht fragt den Stand ab, ohne Modellaufruf und
//   ohne Verbrauch, und legt keine Sitzung an (geprüft mit Claude Code 2.1.302 am 04.11.2026). Claude Code nennt diese
//   Abfrage noch experimentell; ändert sich die Antwort, zeigt die App einfach nichts an.
// - rate_limit_event im Datenstrom der laufenden Gespräche (unifiedWindows, Anteil 0 bis 1): so bleibt die Anzeige
//   aktuell, während Claude arbeitet.
// Das Kontingent gehört zur Anmeldung, nicht zum Gespräch; es gilt auch für die Claude-App und das Terminal. Der
// letzte Stand liegt in kontingent.json im Benutzerordner der App, damit er gleich beim Start dasteht.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Kontingent, KontingentFenster } from '../shared/typen'

type Roh = Record<string, unknown>

// höchstens so oft von selbst nachfragen (beim Zurückkommen ins Fenster, beim Darüberfahren); ein Klick fragt immer
export const ABSTAND_MS = 2 * 60_000

const zeit = (v: unknown): string | null => {
  if (typeof v !== 'string' || !v) return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const ABO = /^[a-z][a-z_]{1,19}$/
const anteil = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1000 ? v : null)

const STUFEN: Record<string, KontingentFenster['stufe']> = { normal: 'normal', ok: 'normal', warning: 'warnung', caution: 'warnung', critical: 'kritisch', error: 'kritisch', exceeded: 'kritisch', limited: 'kritisch', blocked: 'kritisch' }
const NAME = /^[\p{L}\p{N} .+-]{1,30}$/u

// Antwort von get_usage: rate_limits.limits (seit Claude Code 2.1.3xx: kind, percent, resets_at, severity, scope.model),
// sonst rate_limits.five_hour / seven_day mit utilization in Prozent (0 bis 100) und resets_at
export function ausAbfrage(antwort: unknown, jetzt = new Date()): Kontingent | null {
  const a = antwort as Roh | null
  if (!a || typeof a !== 'object' || a.rate_limits_available !== true) return null
  const r = a.rate_limits as Roh | null
  if (!r || typeof r !== 'object') return null
  const fenster = (x: unknown): KontingentFenster | null => {
    const f = x as Roh | null
    const p = anteil(f?.utilization)
    return p === null ? null : { prozent: p, zurueck: zeit(f?.resets_at) }
  }
  const k: Kontingent = { fuenfStunden: fenster(r.five_hour), woche: fenster(r.seven_day), stand: jetzt.toISOString() }
  // die Liste limits: mit der Einordnung durch Claude Code und den Wochenlimits einzelner Modelle
  const modelle: (KontingentFenster & { name: string })[] = []
  for (const x of Array.isArray(r.limits) ? (r.limits as unknown[]) : []) {
    const l = x as Roh | null
    const p = anteil(l?.percent)
    if (!l || typeof l !== 'object' || p === null) continue
    const f: KontingentFenster = { prozent: p, zurueck: zeit(l.resets_at) }
    const s = typeof l.severity === 'string' ? STUFEN[l.severity.toLowerCase()] : undefined
    if (s) f.stufe = s
    const modell = ((l.scope as Roh | null)?.model as Roh | null)?.display_name
    if (l.kind === 'session') k.fuenfStunden = f
    else if (l.kind === 'weekly_all') k.woche = f
    else if (l.kind === 'weekly_scoped' && typeof modell === 'string' && NAME.test(modell.trim())) modelle.push({ ...f, name: modell.trim() })
  }
  if (modelle.length) k.modelle = modelle.slice(0, 4)
  if (typeof a.subscription_type === 'string' && ABO.test(a.subscription_type)) k.abo = a.subscription_type
  return k.fuenfStunden || k.woche ? k : null
}

// rate_limit_event.rate_limit_info: unifiedWindows mit utilization als Anteil (0 bis 1, auch darüber) und resetsAt in
// Sekunden
export function ausEreignis(info: unknown, jetzt = new Date()): Kontingent | null {
  const i = info as Roh | null
  if (!i || typeof i !== 'object') return null
  const w = i.unifiedWindows as Roh | null
  const fenster = (x: unknown): KontingentFenster | null => {
    const f = x as Roh | null
    const p = anteil(f?.utilization)
    if (p === null) return null
    const s = f?.resetsAt
    return { prozent: Math.round(p * 1000) / 10, zurueck: typeof s === 'number' && Number.isFinite(s) && s > 0 ? new Date(s * 1000).toISOString() : null }
  }
  const k: Kontingent = { fuenfStunden: w && typeof w === 'object' ? fenster(w.five_hour) : null, woche: w && typeof w === 'object' ? fenster(w.seven_day) : null, stand: jetzt.toISOString() }
  return k.fuenfStunden || k.woche ? k : null
}

// Neuer Stand über den alten: was im neuen fehlt, bleibt vom alten stehen
export function zusammen(alt: Kontingent | null, neu: Kontingent): Kontingent {
  return {
    fuenfStunden: neu.fuenfStunden ?? alt?.fuenfStunden ?? null,
    woche: neu.woche ?? alt?.woche ?? null,
    ...((neu.modelle ?? alt?.modelle) ? { modelle: neu.modelle ?? alt?.modelle } : {}),
    stand: neu.stand,
    ...((neu.abo ?? alt?.abo) ? { abo: neu.abo ?? alt?.abo } : {})
  }
}

function gueltig(k: unknown): Kontingent | null {
  const x = k as Roh | null
  if (!x || typeof x !== 'object' || !zeit(x.stand)) return null
  const fenster = (f: unknown): KontingentFenster | null => {
    const y = f as Roh | null
    const p = anteil(y?.prozent)
    if (p === null) return null
    const s = y?.stufe
    return { prozent: p, zurueck: zeit(y?.zurueck), ...(s === 'normal' || s === 'warnung' || s === 'kritisch' ? { stufe: s } : {}) }
  }
  const aus: Kontingent = { fuenfStunden: fenster(x.fuenfStunden), woche: fenster(x.woche), stand: zeit(x.stand)! }
  const modelle = (Array.isArray(x.modelle) ? (x.modelle as Roh[]) : []).flatMap((m) => {
    const f = fenster(m)
    return f && typeof m?.name === 'string' && NAME.test(m.name) ? [{ ...f, name: m.name }] : []
  })
  if (modelle.length) aus.modelle = modelle.slice(0, 4)
  if (typeof x.abo === 'string' && ABO.test(x.abo)) aus.abo = x.abo
  return aus.fuenfStunden || aus.woche ? aus : null
}

export class KontingentWaechter {
  private claude: string | null
  private datei: string
  private ordner: string
  private melde: (k: Kontingent) => void
  private stand: Kontingent | null = null
  private zuletzt = 0 // letzte Abfrage begonnen (ms)
  private laeuft: Promise<Kontingent | null> | null = null

  // claude: Pfad zu Claude Code; ordner: Benutzerordner der App (dort läuft auch die Abfrage, nicht im Laborbuch)
  constructor(claude: string | null, ordner: string, melde: (k: Kontingent) => void) {
    this.claude = claude
    this.ordner = ordner
    this.datei = join(ordner, 'kontingent.json')
    this.melde = melde
    try {
      this.stand = gueltig(JSON.parse(readFileSync(this.datei, 'utf8')))
    } catch {
      /* noch keiner */
    }
  }

  aktuell(): Kontingent | null {
    return this.stand
  }

  private setze(k: Kontingent): void {
    this.stand = zusammen(this.stand, k)
    try {
      writeFileSync(this.datei, JSON.stringify(this.stand))
    } catch {
      /* dann nur bis zum Beenden */
    }
    this.melde(this.stand)
  }

  // rate_limit_event aus einem laufenden Gespräch
  ereignis(info: unknown): void {
    const k = ausEreignis(info)
    if (k) this.setze(k)
  }

  // Stand bei Claude Code abfragen; ohne immer nur, wenn die letzte Abfrage länger her ist
  frage(immer = false): Promise<Kontingent | null> {
    if (this.laeuft) return this.laeuft
    if (!this.claude || (!immer && Date.now() - this.zuletzt < ABSTAND_MS)) return Promise.resolve(this.stand)
    this.zuletzt = Date.now()
    this.laeuft = this.abfrage(this.claude)
      .then((k) => {
        if (k) this.setze(k)
        return this.stand
      })
      .finally(() => (this.laeuft = null))
    return this.laeuft
  }

  private abfrage(claude: string): Promise<Kontingent | null> {
    return new Promise((fertig) => {
      // ohne Werkzeuge und ohne MCP-Server: es geht nur um die eine Abfrage
      const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config']
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ANTHROPIC_API_KEY') env[k] = v
      const cmd = claude.toLowerCase().endsWith('.cmd')
      let p: ChildProcessWithoutNullStreams
      try {
        p = spawn(cmd ? 'cmd.exe' : claude, cmd ? ['/c', claude, ...args] : args, { cwd: this.ordner, env, windowsHide: true })
      } catch {
        return fertig(null)
      }
      let puffer = ''
      let erledigt = false
      const ende = (k: Kontingent | null) => {
        if (erledigt) return
        erledigt = true
        clearTimeout(uhr)
        try {
          p.stdin.end()
        } catch {
          /* schon zu */
        }
        // Claude Code beendet sich, wenn die Eingabe zu ist; sonst nach kurzer Zeit nachhelfen
        setTimeout(() => {
          if (p.exitCode !== null) return
          if (process.platform === 'win32' && p.pid) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true }).on('error', () => p.kill())
          else p.kill()
        }, 5000).unref?.()
        fertig(k)
      }
      const uhr = setTimeout(() => ende(null), 30_000)
      p.on('error', () => ende(null))
      p.on('exit', () => ende(null))
      p.stdout.setEncoding('utf8')
      p.stdout.on('data', (d: string) => {
        puffer += d
        let i: number
        while ((i = puffer.indexOf('\n')) >= 0) {
          const zeile = puffer.slice(0, i).trim()
          puffer = puffer.slice(i + 1)
          if (!zeile) continue
          let m: Roh
          try {
            m = JSON.parse(zeile) as Roh
          } catch {
            continue
          }
          const r = m.response as Roh | undefined
          if (m.type === 'control_response' && r?.request_id === 'kontingent') return ende(r.subtype === 'success' ? ausAbfrage(r.response) : null)
        }
      })
      p.stderr.on('data', () => undefined)
      p.stdin.on('error', () => undefined)
      p.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'kontingent', request: { subtype: 'get_usage', skip_behaviors: true } }) + '\n')
    })
  }
}
