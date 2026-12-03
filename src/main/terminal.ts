// Ein eingebettetes Terminal je App. Darin läuft Claude Code im Vault, sonst eine PowerShell.
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import * as pty from 'node-pty'
import type { TerminalInfo } from '../shared/typen'
import { t } from '../shared/sprache.ts'

const PUFFER_MAX = 200_000

// Das unveränderte Claude-Code-Programm suchen: eigener Pfad, Standardinstallation, dann PATH
export function findeClaude(): string | null {
  const kandidaten: string[] = []
  if (process.env.LABORBUCH_CLAUDE) kandidaten.push(process.env.LABORBUCH_CLAUDE)
  kandidaten.push(join(homedir(), '.local', 'bin', 'claude.exe'))
  // Installation über winget: der PATH einer schon laufenden Sitzung kennt den Paketordner oft noch nicht
  if (process.env.LOCALAPPDATA) {
    const winget = join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet')
    kandidaten.push(join(winget, 'Links', 'claude.exe'))
    try {
      for (const paket of readdirSync(join(winget, 'Packages'))) {
        if (paket.startsWith('Anthropic.ClaudeCode_')) kandidaten.push(join(winget, 'Packages', paket, 'claude.exe'))
      }
    } catch {
      /* kein winget-Paketordner */
    }
  }
  for (const ordner of (process.env.PATH ?? '').split(delimiter)) {
    if (!ordner) continue
    kandidaten.push(join(ordner, 'claude.exe'), join(ordner, 'claude.cmd'))
  }
  return kandidaten.find((k) => existsSync(k)) ?? null
}

type Empfaenger = { ausgabe: (d: string) => void; ende: (code: number) => void }

export class EingebettetesTerminal {
  private prozess: pty.IPty | null = null
  private puffer = ''
  private info: TerminalInfo | null = null

  // claudeZusatz: weitere Argumente für Claude Code, z. B. --mcp-config mit den Werkzeugen der App
  constructor(
    private arbeitsordner: string,
    private empfaenger: Empfaenger,
    private claudeZusatz: string[] = []
  ) {}

  start(cols: number, rows: number): TerminalInfo {
    if (this.prozess && this.info) {
      this.groesse(cols, rows)
      // Nach einem Neuladen der Oberfläche das bisher Gezeigte noch einmal schicken
      if (this.puffer) this.empfaenger.ausgabe(this.puffer)
      return this.info
    }
    // Ein API-Schlüssel in der Umgebung würde die normale Anmeldung von Claude Code überstimmen
    const env: Record<string, string> = {}
    for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== 'ANTHROPIC_API_KEY') env[k] = v
    env.TERM = 'xterm-256color'

    const claude = findeClaude()
    let datei: string
    let argumente: string[]
    if (claude) {
      datei = claude.toLowerCase().endsWith('.cmd') ? 'cmd.exe' : claude
      argumente = [...(claude.toLowerCase().endsWith('.cmd') ? ['/c', claude] : []), ...this.claudeZusatz]
      this.info = { laeuft: true, programm: 'claude', arbeitsordner: this.arbeitsordner }
    } else {
      datei = 'powershell.exe'
      // in PowerShell zwischen '…': ein ' wird verdoppelt
      const hinweis = t('Claude Code ist auf diesem Rechner nicht installiert. Hier läuft vorerst eine PowerShell im Laborbuch-Ordner.').replace(/'/g, "''")
      argumente = ['-NoLogo', '-NoExit', '-Command', `Write-Host '${hinweis}' -ForegroundColor Yellow`]
      this.info = { laeuft: true, programm: 'powershell', arbeitsordner: this.arbeitsordner }
    }

    this.puffer = ''
    this.prozess = pty.spawn(datei, argumente, {
      name: 'xterm-256color',
      cols: Math.max(20, cols),
      rows: Math.max(5, rows),
      cwd: this.arbeitsordner,
      env
    })
    this.prozess.onData((d) => {
      this.puffer = (this.puffer + d).slice(-PUFFER_MAX)
      this.empfaenger.ausgabe(d)
    })
    this.prozess.onExit(({ exitCode }) => {
      this.prozess = null
      if (this.info) this.info = { ...this.info, laeuft: false }
      this.empfaenger.ende(exitCode)
    })
    return this.info
  }

  eingabe(daten: string): void {
    this.prozess?.write(daten)
  }

  groesse(cols: number, rows: number): void {
    if (this.prozess && cols > 0 && rows > 0) this.prozess.resize(Math.max(20, cols), Math.max(5, rows))
  }

  beenden(): void {
    this.prozess?.kill()
    this.prozess = null
  }

  neustart(cols: number, rows: number): TerminalInfo {
    this.beenden()
    this.info = null
    return this.start(cols, rows)
  }
}
