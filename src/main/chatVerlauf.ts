// Gespräche, die Claude Code selbst speichert (~/.claude/projects/<Ordner>/<Sitzung>.jsonl): auflisten und als
// Chatverlauf lesen. Dort stehen auch Gespräche aus dem Terminal; sie lassen sich ebenso im Chat fortsetzen.
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { ChatBlock, ChatGespraech, ChatNachricht } from '../shared/typen'
import { neuereKennung } from '../shared/modellVersion.ts'

type Roh = Record<string, unknown>

// Claude Code legt je Arbeitsordner einen Ordner an, jedes Zeichen außer Buchstaben und Ziffern wird zu "-"; der
// Einstellungsordner ist CLAUDE_CONFIG_DIR, wenn gesetzt (wie bei Claude Code selbst), sonst ~/.claude
export function gespraechsOrdner(arbeitsordner: string, heim = homedir(), konfig = process.env.CLAUDE_CONFIG_DIR): string {
  return join(konfig || join(heim, '.claude'), 'projects', arbeitsordner.replace(/[^a-zA-Z0-9]/g, '-'))
}

// Kontext, den die App jeder Nachricht voranstellt; in der Anzeige weglassen
export const KONTEXT = /^<laborbuch-kontext>[\s\S]*?<\/laborbuch-kontext>\s*/

// So steht ein Stopp im Chat; Claude Code speichert ihn als Nachricht "[Request interrupted by user]"
export const GESTOPPT = '*Gestoppt.*'
// Vermerk, wenn ein Zug endet, weil die App Claude Code beendet (App geschlossen, Update, neues Gespräch); seit 11.11.2026
export const ABGEBROCHEN = '*Antwort abgebrochen.*'
const UNTERBROCHEN = /^\[Request interrupted by user/

// Nachrichten, die Claude Code selbst einfügt (Befehle, Hinweise), sind kein Gespräch
function istIntern(text: string): boolean {
  return /^\s*<(command-|local-command|system-reminder|bash-|task-notification)/.test(text) || /^Caveat: /.test(text)
}

function texteVon(inhalt: unknown): string[] {
  if (typeof inhalt === 'string') return [inhalt]
  if (!Array.isArray(inhalt)) return []
  return inhalt.flatMap((b: Roh) => (b && b.type === 'text' && typeof b.text === 'string' ? [b.text] : []))
}

// „Neu formulieren“ nach einer Sperre (chat.ts umformulieren): wo die Sitzung vor ihrer letzten Frage endet. Gesucht wird
// der letzte Prompt (Nachricht des Nutzers, kein Werkzeugergebnis, nichts von Claude Code selbst). Endet er mit dem Text
// der Frage, ist eltern der Eintrag davor (null: es war die erste Frage der Sitzung) und verlauf der Block
// <laborbuch-verlauf>, den die App der Frage mitgegeben hatte; sonst null (die Sitzung kennt die Frage nicht).
export function schnittVorFrage(text: string, frage: string): { eltern: string | null; verlauf: string } | null {
  let letzte: { eltern: string | null; roh: string } | null = null
  for (const zeile of text.split(/\r?\n/)) {
    if (!zeile.trim()) continue
    let m: Roh
    try {
      m = JSON.parse(zeile) as Roh
    } catch {
      continue
    }
    const msg = m.message as Roh | undefined
    if (m.type !== 'user' || !msg || m.isMeta === true || m.isSidechain === true || m.isCompactSummary === true) continue
    const inhalt = msg.content
    if (Array.isArray(inhalt) && (inhalt as Roh[]).some((b) => b?.type === 'tool_result')) continue
    const roh = texteVon(inhalt).join('\n')
    if (!roh.trim() || istIntern(roh) || UNTERBROCHEN.test(roh)) continue
    letzte = { eltern: typeof m.parentUuid === 'string' ? m.parentUuid : null, roh }
  }
  if (!letzte || !frage.trim() || !letzte.roh.trimEnd().endsWith(frage.trim())) return null
  const v = /<laborbuch-verlauf>[\s\S]*?<\/laborbuch-verlauf>/.exec(letzte.roh)
  return { eltern: letzte.eltern, verlauf: v ? v[0] : '' }
}

function kuerze(t: string, n: number): string {
  return t.length > n ? t.slice(0, n) + ' …' : t
}

// Ergebnis eines Werkzeugs als kurzer Text
export function ergebnisText(inhalt: unknown): string {
  const t = typeof inhalt === 'string' ? inhalt : texteVon(inhalt).join('\n')
  return kuerze(t, 4000)
}

// Nummer des Eintrags, der beim Schreiben einer Nachricht offen war (aus dem Kontext, den die App mitschickt)
const OFFEN = /Geöffnet in der Laborbuch-App: ([A-Za-z]{1,4}[-_ ]?\d+)/

export function leseGespraech(datei: string): ChatNachricht[] {
  return leseGespraechMitEintraegen(datei).nachrichten
}

// dazu die Einträge, zu denen in diesem Gespräch geschrieben wurde, der häufigste zuerst
export function leseGespraechMitEintraegen(datei: string, text = readFileSync(datei, 'utf8')): { nachrichten: ChatNachricht[]; eintraege: string[] } {
  const nachrichten: ChatNachricht[] = []
  const zaehler = new Map<string, number>()
  const werkzeuge = new Map<string, Extract<ChatBlock, { art: 'werkzeug' }>>()
  for (const zeile of text.split(/\r?\n/)) {
    if (!zeile.trim()) continue
    let m: Roh
    try {
      m = JSON.parse(zeile) as Roh
    } catch {
      continue
    }
    const msg = m.message as Roh | undefined
    if (!msg || m.isMeta === true || m.isSidechain === true) continue
    if (m.type === 'user') {
      const inhalt = msg.content
      if (Array.isArray(inhalt)) {
        for (const b of inhalt as Roh[]) {
          if (b?.type !== 'tool_result') continue
          const w = werkzeuge.get(String(b.tool_use_id))
          if (w) {
            w.ergebnis = ergebnisText(b.content)
            w.fehler = b.is_error === true
          }
        }
      }
      const roh = texteVon(inhalt).join('\n')
      const offen = KONTEXT.exec(roh) ? OFFEN.exec(roh)?.[1] : undefined
      if (offen) zaehler.set(offen, (zaehler.get(offen) ?? 0) + 1)
      const text = roh.replace(KONTEXT, '').trim()
      const bilder = Array.isArray(inhalt) ? (inhalt as Roh[]).filter((b) => b?.type === 'image').length : 0
      if (UNTERBROCHEN.test(text)) nachrichten.push({ id: String(m.uuid ?? nachrichten.length), rolle: 'claude', bloecke: [{ art: 'text', text: GESTOPPT }] })
      else if ((text && !istIntern(text)) || bilder) nachrichten.push({ id: String(m.uuid ?? nachrichten.length), rolle: 'du', bloecke: text ? [{ art: 'text', text }] : [], bilder })
    } else if (m.type === 'assistant' && Array.isArray(msg.content)) {
      const bloecke: ChatBlock[] = []
      for (const b of msg.content as Roh[]) {
        if (b?.type === 'text' && typeof b.text === 'string' && b.text.trim()) bloecke.push({ art: 'text', text: b.text })
        if (b?.type === 'tool_use') {
          const w: Extract<ChatBlock, { art: 'werkzeug' }> = { art: 'werkzeug', id: String(b.id), name: String(b.name), eingabe: b.input }
          werkzeuge.set(w.id, w)
          bloecke.push(w)
        }
      }
      if (bloecke.length) nachrichten.push({ id: String(m.uuid ?? nachrichten.length), rolle: 'claude', bloecke })
    }
  }
  const eintraege = [...zaehler.entries()].sort((a, b) => b[1] - a[1]).map(([nr]) => nr)
  return { nachrichten, eintraege }
}

// die neuesten Gespräche zuerst, mit der ersten Frage als Titel; auslassen: Gespräche, deren Datei darauf passt
export function listeGespraeche(arbeitsordner: string, anzahl = 50, heim = homedir(), auslassen?: RegExp): ChatGespraech[] {
  const ordner = gespraechsOrdner(arbeitsordner, heim)
  if (!existsSync(ordner)) return []
  const dateien = readdirSync(ordner)
    .filter((n) => n.endsWith('.jsonl'))
    .map((n) => ({ datei: join(ordner, n), zeit: statSync(join(ordner, n)).mtime }))
    .sort((a, b) => b.zeit.getTime() - a.zeit.getTime())
  const aus: ChatGespraech[] = []
  for (const d of dateien) {
    if (aus.length >= anzahl) break
    let erste = ''
    let eintraege: string[] = []
    try {
      const text = readFileSync(d.datei, 'utf8')
      if (auslassen?.test(text)) continue
      const g = leseGespraechMitEintraegen(d.datei, text)
      const n = g.nachrichten.find((x) => x.rolle === 'du' && x.bloecke[0]?.art === 'text')
      erste = n && n.bloecke[0].art === 'text' ? n.bloecke[0].text : ''
      eintraege = g.eintraege
    } catch {
      continue
    }
    if (!erste) continue
    aus.push({ id: basename(d.datei, '.jsonl'), titel: kuerze(erste.replace(/\s+/g, ' '), 80), zeit: d.zeit.toISOString(), eintraege })
  }
  return aus
}

// Welche Version je Wahl (opus, sonnet, haiku) zu haben ist, aus den Gesprächen von Claude Code auf diesem Rechner
// (auch aus dem Terminal): die neueste, die in den jüngsten Dateien vorkommt. Gelesen wird nur das Ende der Dateien.
export function letzteModellKennungen(wahlen: string[], heim = homedir(), dateienMax = 30, endeBytes = 120_000): Record<string, string> {
  const aus: Record<string, string> = {}
  for (const text of jungeEnden(heim, dateienMax, endeBytes))
    // je Wahl die neueste Version, nicht die zuletzt genannte: nach einem Herunterstufen (Opus 5.5 → Opus 5) bleibt die
    // Anzeige bei der neueren (Rückmeldung vom 09.11.2026, shared/modellVersion.ts)
    for (const m of text.matchAll(/"model":"(claude-([a-z]+)-[a-z0-9-]+)"/g)) if (wahlen.includes(m[2])) aus[m[2]] = neuereKennung(aus[m[2]], m[1])
  return aus
}

// alle Kennungen einer Familie (z. B. fable), die in den jüngsten Gesprächen von Claude Code vorkommen, für die
// Modellwahl (shared/modelle.ts modellListe, Wunsch vom 19.11.2026: „Können wir diese Leiste auch so anpassen, dass sie immer updated, wenn Claude ein neues Modell rausbringt?“)
export function gesehenKennungen(familie: string, heim = homedir(), dateienMax = 60, endeBytes = 120_000): string[] {
  const aus = new Set<string>()
  const muster = new RegExp(`"model":"(claude-${familie}-\\d+(?:-\\d{1,2})?)"`, 'g')
  for (const text of jungeEnden(heim, dateienMax, endeBytes)) for (const m of text.matchAll(muster)) aus.add(m[1])
  return [...aus]
}

// das Ende der jüngsten Gesprächsdateien von Claude Code (~/.claude/projects/*/*.jsonl), nur gelesen
function jungeEnden(heim: string, dateienMax: number, endeBytes: number): string[] {
  const wurzel = join(heim, '.claude', 'projects')
  const dateien: { pfad: string; zeit: number }[] = []
  try {
    for (const d of readdirSync(wurzel)) {
      let namen: string[] = []
      try {
        namen = readdirSync(join(wurzel, d))
      } catch {
        continue
      }
      for (const n of namen) {
        if (!n.endsWith('.jsonl')) continue
        try {
          dateien.push({ pfad: join(wurzel, d, n), zeit: statSync(join(wurzel, d, n)).mtimeMs })
        } catch {
          /* gerade weg */
        }
      }
    }
  } catch {
    return []
  }
  dateien.sort((a, b) => b.zeit - a.zeit)
  const texte: string[] = []
  for (const f of dateien.slice(0, dateienMax)) {
    let text = ''
    try {
      const fd = openSync(f.pfad, 'r')
      try {
        const groesse = statSync(f.pfad).size
        const n = Math.min(groesse, endeBytes)
        const puffer = Buffer.alloc(n)
        readSync(fd, puffer, 0, n, groesse - n)
        text = puffer.toString('utf8')
      } finally {
        closeSync(fd)
      }
    } catch {
      continue
    }
    texte.push(text)
  }
  return texte
}
