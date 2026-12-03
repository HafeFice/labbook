// Auf Messdaten warten (Auswertung der Gespräche vom 11.11.2026, Auftrag „bauen“ am 11.11.2026): Claude wartete
// bisher mit einer Schleife in der Shell; die endete, wenn die App Claude Code beendete (Schließen, Update), und eine
// Überwachung meldete sich nie. Jetzt trägt Claude mit auf_rohdaten_warten ein, worauf es wartet; die App sieht alle
// Minute in den Rohdatenordnern nach und schreibt, sobald etwas Neues fertig da liegt, in den Chat des Eintrags. Das
// Warten steht in einer Datei je Rechner (Benutzerordner, nicht in der Nextcloud: der andere Rechner soll nicht
// doppelt auswerten), so übersteht es Neustart und Update und gilt auch für den Anschluss in Cowork und Claude Code.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { join, resolve } from 'node:path'
import type { RohdatenFund } from '../shared/typen'
import { normPfad, rohdatenMuster } from '../shared/rohdaten.ts'
import { innerhalb, sucheRohdaten, type RohdatenOrte } from './rohdaten.ts'
import { artMitZuordnung } from '../shared/rohdaten.ts'

// muster: Name der Rohdaten (Teil des Namens oder mit * und ?), sonst alles zur Nummer des Eintrags; bekannt: was beim
// Eintragen schon da war; auftrag: was Claude dann tun soll
// alles: auf jede neue Datei in den Rohdatenordnern warten, gleich welcher Name (Auswertung der Chats vom 19.11.2026, Fund D 1 und 3: die Präp-Fraktionen
// hießen anders als erwartet, das Warten lief ins Leere)
export type Warten = { id: string; vault: string; ordner: string; nummern: string[]; muster: string | null; alles?: boolean; auftrag: string; seit: string; bis: string; rechner: string; bekannt: string[] }

export const WARTEN_HOECHSTENS_STUNDEN = 168

export function wartenDatei(): string {
  return process.env.LABORBUCH_WARTEN_DATEI || join(homedir(), '.laborbuch', 'warten.json')
}

export function leseWarten(): Warten[] {
  try {
    const d = JSON.parse(readFileSync(wartenDatei(), 'utf8'))
    return Array.isArray(d) ? d.filter((w): w is Warten => !!w && typeof w.id === 'string' && typeof w.ordner === 'string' && Array.isArray(w.bekannt)) : []
  } catch {
    return []
  }
}

export function schreibeWarten(l: Warten[]): void {
  const datei = wartenDatei()
  mkdirSync(join(datei, '..'), { recursive: true })
  const tmp = `${datei}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(l, null, 1))
  renameSync(tmp, datei)
}

const gleicherVault = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase()

// was auf diesem Rechner für diesen Vault (und Eintrag) gewartet wird
export function wartenFuer(vault: string, ordner?: string, rechner = hostname()): Warten[] {
  return leseWarten().filter((w) => w.rechner === rechner && gleicherVault(w.vault, vault) && (!ordner || w.ordner === ordner))
}

// * und ? wie im Explorer; ohne sie: Teil des Namens. Groß und klein egal
export function musterRegex(muster: string): RegExp {
  const m = muster.trim()
  if (!/[*?]/.test(m)) return new RegExp(m.replace(/[.+^${}()|[\]\\]/g, '\\$&'), 'i')
  return new RegExp(`^${m.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i')
}

// was jetzt zu diesem Warten in den Rohdatenordnern liegt
export function aktuelleTreffer(orte: RohdatenOrte, w: Pick<Warten, 'nummern' | 'muster'>): RohdatenFund[] {
  if (!w.muster) return sucheRohdaten(orte, w.nummern.length > 1 ? w.nummern : w.nummern[0]).funde
  const re = musterRegex(w.muster)
  const funde: RohdatenFund[] = []
  for (const o of orte.ordner) {
    const voll = innerhalb(orte.wurzel, o)
    if (!voll) continue
    let namen: { name: string; ordner: boolean }[] = []
    try {
      namen = readdirSync(voll, { withFileTypes: true }).map((d) => ({ name: d.name, ordner: d.isDirectory() }))
    } catch {
      continue
    }
    for (const d of namen) if (re.test(d.name)) funde.push({ pfad: `${normPfad(o)}/${d.name}`, ordner: o, name: d.name, istOrdner: d.ordner, geaendert: '', art: artMitZuordnung(`${normPfad(o)}/${d.name}`, orte.arten) })
  }
  return funde
}

export function trageWartenEin(o: { vault: string; orte: RohdatenOrte; ordner: string; nummern: string[]; muster: string | null; alles?: boolean; auftrag: string; stunden: number; jetzt?: Date }): Warten {
  if (o.alles) o = { ...o, muster: '*' }
  if (!o.muster && !o.nummern.some((n) => rohdatenMuster(n))) throw new Error('Aus der Nummer des Eintrags lässt sich kein Suchmuster bilden; dann muster angeben (Name der erwarteten Rohdaten).')
  const jetzt = o.jetzt ?? new Date()
  const stunden = Math.min(WARTEN_HOECHSTENS_STUNDEN, Math.max(0.1, o.stunden))
  const w: Warten = {
    id: randomUUID().slice(0, 8),
    vault: resolve(o.vault),
    ordner: o.ordner,
    nummern: o.nummern,
    muster: o.muster,
    ...(o.alles ? { alles: true } : {}),
    auftrag: o.auftrag,
    seit: jetzt.toISOString(),
    bis: new Date(jetzt.getTime() + stunden * 3600_000).toISOString(),
    rechner: hostname(),
    bekannt: aktuelleTreffer(o.orte, o).map((f) => f.pfad)
  }
  schreibeWarten([...leseWarten(), w])
  return w
}

export function beendeWarten(ids: string[]): void {
  if (!ids.length) return
  schreibeWarten(leseWarten().filter((w) => !ids.includes(w.id)))
}

export function wartenText(w: Warten): string {
  const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return `${w.alles ? 'alles Neue in den Rohdatenordnern' : w.muster ? `„${w.muster}“` : `neue Rohdaten zu ${w.nummern.join(', ')}`} (seit ${zeit(w.seit)}, bis ${zeit(w.bis)})`
}

// kurz für die Zeile im Chat
export function wartenKurz(w: Warten): string {
  const bis = new Date(w.bis).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  return `${w.alles ? 'alles Neue' : w.muster ? `„${w.muster}“` : `neue Rohdaten zu ${w.nummern[0]}`}, bis ${bis}`
}

// was in der Wartezeit neu in die Rohdatenordner kam (geändert seit seit), ohne die Treffer selbst: für die
// Schlussmeldung, damit Claude sieht, wenn die Messung anders heißt als erwartet (Auswertung der Chats vom 19.11.2026, Fund D 1 und 3)
export function neuInDerWartezeit(orte: RohdatenOrte, seit: string, ausser: string[], hoechstens = 12): string[] {
  const ab = Date.parse(seit)
  const aus: { pfad: string; zeit: number }[] = []
  for (const o of orte.ordner) {
    const voll = innerhalb(orte.wurzel, o)
    if (!voll) continue
    let namen: string[] = []
    try {
      namen = readdirSync(voll)
    } catch {
      continue
    }
    for (const n of namen) {
      const pfad = `${normPfad(o)}/${n}`
      if (ausser.includes(pfad)) continue
      try {
        const z = statSync(join(voll, n)).mtimeMs
        if (z >= ab) aus.push({ pfad, zeit: z })
      } catch {
        /* gerade weg */
      }
    }
  }
  return aus.sort((x, y) => y.zeit - x.zeit).slice(0, hoechstens).map((x) => x.pfad)
}

// Größe und jüngste Änderung einer Datei oder eines Ordners (höchstens 3000 Dateien), um zu sehen, ob noch geschrieben
// wird
export function stand(voll: string): string {
  let groesse = 0
  let zeit = 0
  let n = 0
  const geh = (p: string) => {
    if (n++ > 3000) return
    const s = statSync(p)
    zeit = Math.max(zeit, s.mtimeMs)
    if (s.isDirectory()) for (const x of readdirSync(p)) geh(join(p, x))
    else groesse += s.size
  }
  try {
    geh(voll)
  } catch {
    return ''
  }
  return `${groesse}:${Math.round(zeit)}`
}

// Wächter in der App: prüft alle Minute; neu und fertig heißt: nicht unter bekannt, seit zwei Prüfungen gleich groß und
// seit zwei Minuten unverändert (Agilent schreibt während der Messung laufend, eine ZIP kommt beim Abholen auf einmal)
export class Waechter {
  private staende = new Map<string, { stand: string; gleich: number }>()
  private uhr: ReturnType<typeof setInterval> | null = null

  private vault: string
  private orte: () => RohdatenOrte
  private laeuft: (ordner: string) => boolean
  private melde: (w: Warten, neu: string[] | null) => Promise<boolean>
  private ruhe: number

  // laeuft: arbeitet Claude gerade im Gespräch dieses Eintrags (dann später); melde: neu null heißt abgelaufen, true
  // heißt erledigt (das Warten endet)
  constructor(vault: string, orte: () => RohdatenOrte, laeuft: (ordner: string) => boolean, melde: (w: Warten, neu: string[] | null) => Promise<boolean>, ruhe = 120_000) {
    this.vault = vault
    this.orte = orte
    this.laeuft = laeuft
    this.melde = melde
    this.ruhe = ruhe
  }

  starte(takt = 60_000): void {
    this.uhr ??= setInterval(() => void this.pruefe().catch(() => undefined), takt)
    setTimeout(() => void this.pruefe().catch(() => undefined), 10_000)
  }

  beende(): void {
    if (this.uhr) clearInterval(this.uhr)
    this.uhr = null
  }

  async pruefe(jetzt = Date.now()): Promise<void> {
    const offen = wartenFuer(this.vault)
    if (!offen.length) return
    const orte = this.orte()
    const fertig: string[] = []
    for (const w of offen) {
      if (this.laeuft(w.ordner)) continue
      const neu: string[] = []
      let unfertig = false
      for (const f of aktuelleTreffer(orte, w)) {
        if (w.bekannt.includes(f.pfad)) continue
        const voll = innerhalb(orte.wurzel, f.pfad)
        if (!voll || !existsSync(voll)) continue
        const s = stand(voll)
        const alt = this.staende.get(voll)
        const gleich = alt && alt.stand === s ? alt.gleich + 1 : 0
        this.staende.set(voll, { stand: s, gleich })
        const juengste = Number(s.split(':')[1] ?? 0)
        if (s && gleich >= 1 && jetzt - juengste >= this.ruhe) neu.push(f.pfad)
        else unfertig = true
      }
      // erst melden, wenn alles Neue fertig ist (mehrere Experimente einer Messung kommen zusammen)
      if (neu.length && !unfertig) {
        if (await this.melde(w, neu)) fertig.push(w.id)
      } else if (!neu.length && !unfertig && Date.parse(w.bis) < jetzt) {
        if (await this.melde(w, null)) fertig.push(w.id)
      }
    }
    beendeWarten(fertig)
  }
}
