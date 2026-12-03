// Sicheres Schreiben in die Nextcloud (Schreibregeln 1 und 2 im Datenformat): nur schreiben, wenn die Datei
// seit dem Lesen unverändert ist, und zwar erst in eine Zwischendatei, die dann umbenannt wird. Am Laptop
// geprüft (Nextcloud\Claude\Laborbuch\_Werkzeuge\Test_Ergebnis\2026-10-22_schreibtest_nextcloud): die
// Nextcloud lädt die Zwischendatei nicht hoch (Muster *.~*) und überträgt das Umbenennen als normale Änderung.
import type { Dirent, Stats } from 'node:fs'
import { promises as fsp } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import type { Stempel } from '../shared/typen'
import { t } from '../shared/sprache.ts'

export class DateiGeaendertFehler extends Error {
  aktuell: Stempel | null
  constructor(pfad: string, aktuell: Stempel | null) {
    super(
      aktuell
        ? t('{name} wurde seit dem Laden geändert (anderer Rechner oder ein anderes Programm).', { name: basename(pfad) })
        : t('{name} gibt es nicht mehr.', { name: basename(pfad) })
    )
    this.name = 'DateiGeaendertFehler'
    this.aktuell = aktuell
  }
}

export class DateiExistiertFehler extends Error {
  constructor(pfad: string) {
    super(t('{name} gibt es schon.', { name: basename(pfad) }))
    this.name = 'DateiExistiertFehler'
  }
}

export class DateiBesetztFehler extends Error {
  constructor(pfad: string) {
    super(t('{name} ist gerade in einem anderen Programm offen. Nichts geändert, bitte gleich noch einmal speichern.', { name: basename(pfad) }))
    this.name = 'DateiBesetztFehler'
  }
}

export function stempelAus(inhalt: Buffer | string, stat: Stats): Stempel {
  return { sha256: createHash('sha256').update(inhalt).digest('hex'), groesse: stat.size, mtimeMs: stat.mtimeMs }
}

export async function leseMitStempel(pfad: string): Promise<{ text: string; stempel: Stempel }> {
  const inhalt = await fsp.readFile(pfad)
  return { text: inhalt.toString('utf8'), stempel: stempelAus(inhalt, await fsp.stat(pfad)) }
}

// null, wenn es die Datei nicht gibt
export async function aktuellerStempel(pfad: string): Promise<Stempel | null> {
  try {
    return (await leseMitStempel(pfad)).stempel
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}

// Entscheidend ist der Inhalt; die Nextcloud kann die Änderungszeit setzen, ohne dass sich etwas ändert
export function gleicherInhalt(a: Stempel | null, b: Stempel | null): boolean {
  if (!a || !b) return a === b
  return a.sha256 === b.sha256
}

// Punkt am Anfang: Obsidian blendet die Datei aus. Endung .~lb-xxxxxxxx: steht unter *.~* in der
// Ignorierliste der Nextcloud und unterscheidet sich von deren eigenen Zwischendateien (.name.~xxxx).
export function zwischendateiName(pfad: string): string {
  return join(dirname(pfad), `.${basename(pfad)}.~lb-${randomBytes(4).toString('hex')}`)
}

function istBesetzt(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException).code
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
}

async function pruefeStand(pfad: string, erwartet: Stempel | null): Promise<void> {
  const aktuell = await aktuellerStempel(pfad)
  if (erwartet === null) {
    if (aktuell !== null) throw new DateiExistiertFehler(pfad)
  } else if (!gleicherInhalt(aktuell, erwartet)) {
    throw new DateiGeaendertFehler(pfad, aktuell)
  }
}

export type SchreibOptionen = { versuche?: number; pauseMs?: number }

// erwartet: Stempel der geladenen Fassung, oder null für eine neue Datei. Zwischen der letzten Prüfung und
// dem Umbenennen bleiben Millisekunden, in denen eine neue Fassung ankommen könnte; dann legt die Nextcloud
// selbst eine Konfliktkopie an.
export async function schreibeSicher(pfad: string, text: string | Uint8Array, erwartet: Stempel | null, optionen: SchreibOptionen = {}): Promise<Stempel> {
  const versuche = optionen.versuche ?? 6
  const pauseMs = optionen.pauseMs ?? 100
  await pruefeStand(pfad, erwartet)
  const inhalt = typeof text === 'string' ? Buffer.from(text, 'utf8') : Buffer.from(text)
  const tmp = zwischendateiName(pfad)
  const fd = await fsp.open(tmp, 'wx')
  try {
    await fd.writeFile(inhalt)
    await fd.sync()
  } finally {
    await fd.close()
  }
  try {
    for (let i = 0; ; i++) {
      await pruefeStand(pfad, erwartet)
      try {
        // link scheitert, wenn es das Ziel schon gibt; rename würde es überschreiben
        if (erwartet === null) await fsp.link(tmp, pfad)
        else await fsp.rename(tmp, pfad)
        break
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new DateiExistiertFehler(pfad)
        if (!istBesetzt(e)) throw e
        if (i + 1 >= versuche) throw new DateiBesetztFehler(pfad)
        await new Promise((r) => setTimeout(r, Math.min(pauseMs * 2 ** i, 1000)))
      }
    }
  } finally {
    await fsp.rm(tmp, { force: true })
  }
  return stempelAus(inhalt, await fsp.stat(pfad))
}

// Konfliktkopien heißen z. B. "name (conflicted copy 2026-10-06 232002).txt". Gesucht wird großzügig nach
// "conflict" im Namen; ein falscher Treffer führt nur zu einem Hinweis.
export function istKonfliktkopie(name: string): boolean {
  return /conflict/i.test(name)
}

// Alle Konfliktkopien in einem Eintragsordner, Pfade relativ zum Ordner mit /
export async function findeKonfliktkopien(ordner: string): Promise<string[]> {
  const treffer: string[] = []
  async function durchsuche(rel: string): Promise<void> {
    let eintraege: Dirent[]
    try {
      eintraege = await fsp.readdir(join(ordner, rel), { withFileTypes: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
      throw e
    }
    for (const e of eintraege) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (istKonfliktkopie(e.name)) treffer.push(r)
      if (e.isDirectory()) await durchsuche(r)
    }
  }
  await durchsuche('')
  return treffer.sort()
}
