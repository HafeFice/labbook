// Tägliche Sicherung des Laborbuchs und des Gedächtnisses (Entscheidung vom 08.11.2026: „Backup passt so,
// externe Platte als Option ja“). Beim Start der App ein Stand am Tag unter
// %LOCALAPPDATA%\Laborbuch\Sicherungen\<Laborbuch>\<JJJJ-MM-TT>, also außerhalb der Nextcloud: was dort schiefgeht
// (Löschen, Überschreiben, Konflikte), kommt nicht in die Sicherung nach. Unveränderte Dateien sind feste
// Verknüpfungen (Hardlinks) auf den vorigen Stand; jeder weitere Tag kostet nur die geänderten Dateien. Gesicherte
// Dateien sind schreibgeschützt, damit niemand über eine Verknüpfung alle Stände zugleich ändert. Aufbewahrt werden
// die letzten 14 Tage, je Woche der neueste Stand für 8 Wochen und je Monat der neueste für 12 Monate. Wahlweise
// derselbe Stand zusätzlich auf einer externen Platte (in der Einrichtung gewählt).
//
// Gesichert wird, was nur hier liegt: das Laborbuch ohne _Werkzeuge (Installer und Sprachmodelle kommen mit der App
// neu), aus dem übrigen Laborbuch-Ordner jede Notiz (.md) und jede Datei bis 20 MB (Skripte, Tabellen, Bilder der
// Notizen), ohne Laborbuch-Updates (Installer) und ohne die Rohdaten von ORCA-Rechnungen (Ordner mit „ORCA“ im Namen,
// dort nur die Notizen); dazu die Einstellungen des Laborbuchs. Rohdaten (NMR, MS) liegen außerhalb des
// Laborbuch-Ordners und sind nicht dabei.
//
// Prüfung vom 08.11.2026: eine Sperre je Sicherungsordner (zwei App-Fenster zerschossen sonst den Stand des Tages),
// Lese- und Kopierfehler im Protokoll und in der Einrichtung, ein zweiter Stand am selben Tag auf Wunsch, nichts
// aufräumen, solange ein Stand ein Datum in der Zukunft hat, Zurückholen über Bytes und mit Teilergebnis.
//
// Ohne Electron, damit die Tests es direkt ausführen können.
import { chmod, copyFile, link, mkdir, open, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { constants as fsConstants, existsSync, realpathSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { hostname } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { gueltigerOrdner } from './laborbuch.ts'
import { schreibeSicher, stempelAus } from './sicherSchreiben.ts'
import type { Fassung, SicherungsOrt } from '../shared/typen'
import { t } from '../shared/sprache.ts'

// je Laborbuch ein eigener Ordner (Name des Ordners und ein kurzer Schlüssel aus dem Pfad), damit sich zwei
// Laborbücher nie mischen; klein geschrieben, weil Windows bei Ordnern nicht nach Groß und Klein unterscheidet
export function laborbuchSchluessel(vault: string): string {
  const v = vault.replace(/[\\/]+$/, '').toLowerCase()
  const name = basename(v).replace(/[^\p{L}\p{N}_-]/gu, '_').slice(0, 30) || 'laborbuch'
  return `${name}_${createHash('sha256').update(v).digest('hex').slice(0, 8)}`
}

const echt = (p: string) => {
  try {
    return realpathSync.native(p)
  } catch {
    return resolve(p)
  }
}
const innen = (wurzel: string, p: string) => {
  const r = relative(echt(wurzel), echt(p))
  return !r || (r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r))
}

// Die externe Sicherung soll außerhalb von Laborbuch, lokaler Sicherung und Cloud liegen, sonst hilft sie gegen
// Löschen und Konflikte nicht. lokal: Wurzel der lokalen Sicherung (z. B. %LOCALAPPDATA%\Laborbuch)
export function externerOrtFehler(ordner: string, vault: string | null, lokal?: string): string | null {
  if (!isAbsolute(ordner)) return t('Bitte einen ganzen Pfad wählen.')
  if (/^[\\/]{2}/.test(ordner)) return t('Bitte einen Ordner auf einem Laufwerk wählen, keinen Netzwerkpfad.')
  if (vault && innen(vault, ordner)) return t('Der Ordner liegt im Laborbuch-Ordner; die Sicherung muss außerhalb liegen.')
  if (lokal && innen(lokal, ordner)) return t('Der Ordner liegt bei der lokalen Sicherung; bitte eine andere Platte wählen.')
  if (/[\\/](Nextcloud|OneDrive[^\\/]*|Dropbox|iCloudDrive|Google Drive|Meine Ablage|My Drive)([\\/]|$)/i.test(echt(ordner)))
    return t('Der Ordner liegt in einem Cloud-Ordner; die Sicherung soll außerhalb liegen (z. B. auf einer externen Platte).')
  return null
}

// Name eines Stands: der Tag, ein weiterer Stand am selben Tag mit Zähler (2026-11-08_02)
export const STAND_NAME = /^\d{4}-\d{2}-\d{2}(_\d{2})?$/
const TAG_NAME = /^\d{4}-\d{2}-\d{2}$/
const PROTOKOLL = 'sicherung.json'
const SPERRE = '.sperre'
const MARKE = 'platte.json'
const EINSTELLUNGEN = '.obsidian/plugins/laborbuch/data.json'
const GROESSE_MAX = 20 * 1024 * 1024

export type Protokoll = {
  tag: string
  fertig: string // Zeitpunkt (ISO)
  vault: string
  // Größe und Änderungszeit jeder Datei im Laborbuch-Ordner beim Sichern; daran erkennt der nächste Stand, was gleich
  // geblieben ist (unabhängig vom Dateisystem der Sicherung, z. B. exFAT mit grober Zeitauflösung)
  dateien: Record<string, [number, number]>
  verknuepft: number
  kopiert: number
  bytesKopiert: number
  ohneVerknuepfung: boolean // das Dateisystem kann keine festen Verknüpfungen: jeder Stand ist eine volle Kopie
  fehler: string[]
}

export type Stand = { tag: string; pfad: string }

// Was zur Sicherung gehört (Pfad ab dem Laborbuch-Ordner, mit /); groesse in Bytes für Dateien außerhalb des Laborbuchs
export function gehoertDazu(rel: string, groesse?: number): boolean {
  if (rel === EINSTELLUNGEN) return true
  const teile = rel.split('/')
  if (teile.some((x) => x.startsWith('.'))) return false
  if (rel.startsWith('Laborbuch/')) return !rel.startsWith('Laborbuch/_Werkzeuge/')
  if (rel.startsWith('Laborbuch-Updates/')) return false
  if (/\.md$/i.test(rel)) return true
  if (teile.slice(0, -1).some((x) => /orca/i.test(x))) return false
  return groesse !== undefined && groesse <= GROESSE_MAX
}

// Ordner, in die gar nicht erst hineingeschaut wird
function ordnerUeberspringen(rel: string): boolean {
  if (rel === '.obsidian' || rel === '.obsidian/plugins' || rel === '.obsidian/plugins/laborbuch') return false
  const name = rel.slice(rel.lastIndexOf('/') + 1)
  return rel === 'Laborbuch/_Werkzeuge' || rel === 'Laborbuch-Updates' || name.startsWith('.') || name === 'node_modules'
}

// fehler: Ordner, die sich nicht lesen ließen, und übersprungene Verknüpfungen (Junctions); nichts fällt still weg
export async function dateienZumSichern(vault: string, fehler: string[] = []): Promise<string[]> {
  const aus: string[] = []
  const gehe = async (rel: string): Promise<void> => {
    let eintraege
    try {
      eintraege = await readdir(rel ? join(vault, ...rel.split('/')) : vault, { withFileTypes: true })
    } catch (e) {
      // ein eben verschwundener Unterordner (z. B. umbenannt) ist kein Fehler, alles andere schon
      if (!rel || (e as NodeJS.ErrnoException).code !== 'ENOENT') fehler.push(`${rel || '.'}/: ${(e as Error).message}`)
      return
    }
    for (const e of eintraege) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isSymbolicLink()) {
        if (!ordnerUeberspringen(r) && !r.split('/').some((x) => x.startsWith('.'))) fehler.push(`${r}: ${t('Verknüpfung (Junction) übersprungen')}`)
      } else if (e.isDirectory()) {
        if (!ordnerUeberspringen(r)) await gehe(r)
      } else if (e.isFile()) {
        const innerhalb = r.startsWith('Laborbuch/') || r === EINSTELLUNGEN || /\.md$/i.test(r)
        if (innerhalb ? gehoertDazu(r) : gehoertDazu(r, await stat(join(vault, ...r.split('/'))).then((s) => s.size, () => undefined))) aus.push(r)
      }
    }
  }
  await gehe('')
  return aus.sort()
}

// Fertige Stände, älteste zuerst (nur Ordner mit Protokoll; halbe Stände zählen nicht)
export async function staende(basis: string): Promise<Stand[]> {
  let namen: string[] = []
  try {
    namen = await readdir(basis)
  } catch {
    return []
  }
  return namen
    .filter((n) => STAND_NAME.test(n) && existsSync(join(basis, n, PROTOKOLL)))
    .sort()
    .map((tag) => ({ tag, pfad: join(basis, tag) }))
}

async function leseProtokoll(stand: Stand): Promise<Protokoll | null> {
  try {
    return JSON.parse(await readFile(join(stand.pfad, PROTOKOLL), 'utf8')) as Protokoll
  } catch {
    return null
  }
}

// Sperre je Sicherungsordner, auch zwischen zwei Prozessen (zwei App-Fenster, Entwicklungsstand neben der
// installierten App). In der Sperre stehen Rechner, Prozess, ein Kennzeichen des Laufs und die Zeit; freigegeben wird
// nur die eigene. Verwaist ist eine Sperre, wenn ihr Prozess auf diesem Rechner nicht mehr läuft, wenn sie von diesem
// Prozess, aber einem früheren Lauf stammt (z. B. Platte während des Laufs abgezogen), oder wenn sie älter als 6
// Stunden ist. Eine Sperre, die sich (noch) nicht lesen lässt, gilt eine Minute lang als belegt (eben angelegt).
// in diesem Prozess gerade gehaltene Sperren (eine eigene Sperre auf der Platte, die hier nicht gehalten wird, stammt
// aus einem früheren Lauf)
const gehalten = new Set<string>()

async function sperre(basis: string): Promise<(() => Promise<void>) | null> {
  const p = join(basis, SPERRE)
  const schluessel = resolve(p).toLowerCase()
  if (gehalten.has(schluessel)) return null
  gehalten.add(schluessel)
  const kennung = randomBytes(8).toString('hex')
  const ergebnis = await (async () => {
    for (let versuch = 0; versuch < 2; versuch++) {
      const r = await versuche(p, kennung)
      if (r !== 'verwaist') return r
    }
    return null
  })().catch((e) => {
    gehalten.delete(schluessel)
    throw e
  })
  if (!ergebnis) {
    gehalten.delete(schluessel)
    return null
  }
  return async () => {
    try {
      const jetzt = JSON.parse(await readFile(p, 'utf8')) as { kennung?: string }
      if (jetzt.kennung === kennung) await rm(p, { force: true })
    } catch {
      /* Platte weg oder Sperre schon entfernt */
    } finally {
      gehalten.delete(schluessel)
    }
  }
}

// ein Versuch: true = angelegt, null = belegt, 'verwaist' = alte Sperre entfernt, noch einmal versuchen
async function versuche(p: string, kennung: string): Promise<true | null | 'verwaist'> {
  {
    try {
      const h = await open(p, 'wx')
      await h.writeFile(JSON.stringify({ rechner: hostname(), pid: process.pid, kennung, seit: Date.now() }))
      await h.close()
      return true
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      let alt: { rechner?: string; pid?: number; kennung?: string; seit?: number } | null = null
      try {
        alt = JSON.parse(await readFile(p, 'utf8'))
      } catch {
        const st = await stat(p).catch(() => null)
        if (st && Date.now() - st.mtimeMs < 60_000) return null
      }
      const lebt = (pid: number) => {
        try {
          process.kill(pid, 0)
          return true
        } catch (x) {
          return (x as NodeJS.ErrnoException).code === 'EPERM'
        }
      }
      const hier = alt?.rechner === hostname()
      const gueltig =
        !!alt?.pid && Date.now() - (alt.seit ?? 0) < 6 * 3600_000 && (!hier || (alt.pid !== process.pid && lebt(alt.pid)))
      if (gueltig) return null
      // verwaist: atomar beiseite nehmen und prüfen, dass es noch die gelesene Sperre ist; hat ein anderer Prozess sie
      // inzwischen übernommen und eine frische angelegt, kommt die frische zurück (Prüfung vom 08.11.2026)
      const beiseite = `${p}-alt-${randomBytes(4).toString('hex')}`
      try {
        await rename(p, beiseite)
      } catch {
        return 'verwaist'
      }
      let genommen: { kennung?: string } | null = null
      try {
        genommen = JSON.parse(await readFile(beiseite, 'utf8'))
      } catch {
        /* leer oder unlesbar: wie gelesen */
      }
      if (genommen?.kennung && genommen.kennung !== alt?.kennung) {
        await rename(beiseite, p).catch(() => undefined)
        return null
      }
      await rm(beiseite, { force: true }).catch(() => undefined)
      return 'verwaist'
    }
  }
}

export type SicherungsErgebnis = { tag: string; neu: boolean; protokoll: Protokoll | null; fehler?: string; belegt?: boolean; weg?: string[]; aufraeumFehler?: string[]; hinweise?: string[] }

// Tag eines Stands (2026-11-08 oder 2026-11-08_02 → 2026-11-08)
export const tagVon = (stand: string) => stand.slice(0, 10)

// Einen Stand anlegen. tag: Datum JJJJ-MM-TT (Ortszeit). Gibt es heute schon einen, passiert nichts, außer mit
// erneut (Knopf „Jetzt sichern“): dann kommt ein weiterer Stand dazu (2026-11-08_02); der von heute früh bleibt
// (Prüfung vom 08.11.2026: Ersetzen hätte die Fassung vom Morgen verlieren können). aufraeumen: danach alte Stände
// entfernen (unter derselben Sperre).
export async function sichere(vault: string, basis: string, tag: string, o: { erneut?: boolean; aufraeumen?: boolean; jetzt?: Date } = {}): Promise<SicherungsErgebnis> {
  if (!TAG_NAME.test(tag)) return { tag, neu: false, protokoll: null, fehler: t('Ungültiges Datum.') }
  if (!existsSync(join(vault, 'Laborbuch'))) return { tag, neu: false, protokoll: null, fehler: t('Im Laborbuch-Ordner gibt es keinen Ordner Laborbuch.') }
  await mkdir(basis, { recursive: true })
  const frei = await sperre(basis)
  if (!frei) return { tag, neu: false, protokoll: null, belegt: true }
  try {
    const alle = await staende(basis)
    const heute = alle.filter((s) => tagVon(s.tag) === tag)
    let ergebnis: SicherungsErgebnis
    if (heute.length && !o.erneut) ergebnis = { tag, neu: false, protokoll: await leseProtokoll(heute[heute.length - 1]) }
    else {
      // der nächste freie Name aus allen Ordnern des Tages (auch solchen ohne Protokoll oder im Explorer gelöschten
      // Lücken), nicht aus der Zahl der Stände
      const ordner = (await readdir(basis).catch(() => [] as string[])).filter((n) => n === tag || new RegExp(`^${tag}_\\d{2}$`).test(n))
      const hoechster = Math.max(0, ...ordner.map((n) => (n === tag ? 1 : Number(n.slice(11)))))
      if (hoechster >= 99) return { tag, neu: false, protokoll: null, fehler: t('Heute gibt es schon 99 Stände.') }
      const name = hoechster ? `${tag}_${String(hoechster + 1).padStart(2, '0')}` : tag
      // verknüpft wird mit dem neuesten Stand bis heute (ein Stand mit Datum nach heute zählt nicht)
      ergebnis = await baueStand(vault, basis, name, alle.filter((s) => tagVon(s.tag) <= tag).at(-1), o.jetzt ?? new Date())
    }
    if (o.aufraeumen) {
      const r = await raeume(basis, tag)
      ergebnis.weg = r.weg
      if (r.fehler.length) ergebnis.aufraeumFehler = r.fehler
      if (r.hinweise.length) ergebnis.hinweise = r.hinweise
    }
    return ergebnis
  } finally {
    await frei()
  }
}

async function baueStand(vault: string, basis: string, name: string, vorig: Stand | undefined, jetzt: Date): Promise<SicherungsErgebnis> {
  const vorigesProtokoll = vorig ? await leseProtokoll(vorig) : null
  const arbeit = join(basis, `${name}.unfertig-${process.pid}`)
  await rm(arbeit, { recursive: true, force: true })
  await mkdir(arbeit, { recursive: true })
  const p: Protokoll = { tag: tagVon(name), fertig: '', vault, dateien: {}, verknuepft: 0, kopiert: 0, bytesKopiert: 0, ohneVerknuepfung: false, fehler: [] }
  for (const rel of await dateienZumSichern(vault, p.fehler)) {
    const teile = rel.split('/')
    const q = join(vault, ...teile)
    const z = join(arbeit, ...teile)
    try {
      const st = await stat(q)
      await mkdir(dirname(z), { recursive: true })
      const alt = vorigesProtokoll?.dateien[rel]
      let fertig = false
      if (vorig && alt && alt[0] === st.size && alt[1] === st.mtimeMs && !p.ohneVerknuepfung) {
        try {
          await link(join(vorig.pfad, ...teile), z)
          p.verknuepft++
          fertig = true
        } catch (e) {
          // kann das Dateisystem keine festen Verknüpfungen (z. B. exFAT), wird ab hier kopiert; fehlt die Datei im
          // vorigen Stand, wird nur sie kopiert
          const code = (e as NodeJS.ErrnoException).code
          if (code !== 'ENOENT') p.ohneVerknuepfung = true
        }
      }
      if (!fertig) {
        // nie durch eine Verknüpfung schreiben: das Ziel gibt es im neuen Arbeitsordner noch nicht
        await copyFile(q, z, fsConstants.COPYFILE_EXCL)
        await utimes(z, st.atime, st.mtime)
        await chmod(z, 0o444)
        p.kopiert++
        p.bytesKopiert += st.size
      }
      p.dateien[rel] = [st.size, st.mtimeMs]
    } catch (e) {
      p.fehler.push(`${rel}: ${(e as Error).message}`)
    }
  }
  p.fertig = jetzt.toISOString()
  await writeFile(join(arbeit, PROTOKOLL), JSON.stringify(p))
  // scheitert das Umbenennen (z. B. ein Virenscanner hält eine Datei), bleibt der halbe Stand liegen, die früheren
  // bleiben unberührt, und der nächste Lauf räumt den halben weg
  await rename(arbeit, join(basis, name))
  return { tag: p.tag, neu: true, protokoll: p }
}

const TAG_MS = 86_400_000
const tagZahl = (tag: string) => Math.round(Date.UTC(+tag.slice(0, 4), +tag.slice(5, 7) - 1, +tag.slice(8, 10)) / TAG_MS)

// Welche Stände wegkommen (Namen wie 2026-11-08 oder 2026-11-08_02). Gezählt wird über die vorhandenen Stände, nicht
// vom heutigen Datum aus (Prüfung vom 08.11.2026: eine falsch gestellte Uhr hätte sonst die ganze Geschichte gelöscht,
// und eine selten angesteckte Platte wäre nie aufgeräumt worden). Behalten werden: alle von heute, von den 14 neuesten
// Tagen mit einem Stand je der neueste, von den 8 neuesten Wochen je der neueste, von den 12 neuesten Monaten je der
// neueste, und immer der neueste überhaupt.
export function zuEntfernen(staendeNamen: string[], heute: string): string[] {
  const sortiert = [...staendeNamen].filter((x) => STAND_NAME.test(x)).sort()
  const behalten = new Set<string>()
  if (sortiert.length) behalten.add(sortiert[sortiert.length - 1])
  for (const x of sortiert) if (tagVon(x) === heute) behalten.add(x)
  const neuesteJe = (gruppe: (x: string) => string, anzahl: number) => {
    const je = new Map<string, string>()
    for (const x of sortiert) je.set(gruppe(x), x) // aufsteigend sortiert: der letzte je Gruppe ist der neueste
    for (const x of [...je.values()].sort().reverse().slice(0, anzahl)) behalten.add(x)
  }
  neuesteJe((x) => tagVon(x), 14)
  // Wochen ab Montag (1970-01-01 war ein Donnerstag)
  neuesteJe((x) => `w${Math.floor((tagZahl(tagVon(x)) + 3) / 7)}`, 8)
  neuesteJe((x) => tagVon(x).slice(0, 7), 12)
  return sortiert.filter((x) => !behalten.has(x))
}

const lebt = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (x) {
    return (x as NodeJS.ErrnoException).code === 'EPERM'
  }
}

// Alte Stände und liegengebliebene halbe Stände entfernen; nur Ordner, die nach einem Stand aussehen. Nur unter der
// Sperre aufrufen. Stände mit einem Datum nach heute werden genannt (Uhr falsch gestellt).
async function raeume(basis: string, heute: string): Promise<{ weg: string[]; fehler: string[]; hinweise: string[] }> {
  const weg: string[] = []
  const fehler: string[] = []
  const hinweise: string[] = []
  const namen = (await staende(basis)).map((s) => s.tag)
  const zukunft = namen.filter((x) => tagVon(x) > heute)
  if (zukunft.length) hinweise.push(t('Es gibt einen Stand mit einem Datum nach heute ({tag}); bitte die Uhr des Rechners prüfen.', { tag: zukunft[zukunft.length - 1] }))
  for (const x of zuEntfernen(namen, heute)) {
    try {
      await rm(join(basis, x), { recursive: true, force: true })
      weg.push(x)
    } catch (e) {
      fehler.push(`${x}: ${(e as Error).message}`)
    }
  }
  let alleNamen: string[] = []
  try {
    alleNamen = await readdir(basis)
  } catch {
    return { weg, fehler, hinweise }
  }
  // Reste abgebrochener Läufe: nur von diesem Prozess oder von Prozessen, die es nicht mehr gibt (ein anderer Prozess
  // könnte nach einer übernommenen Sperre noch bauen)
  for (const n of alleNamen) {
    const m = /^\d{4}-\d{2}-\d{2}(_\d+)?\.(unfertig|alt)(?:-(\d+))?$/.exec(n)
    if (!m) continue
    const pid = Number(m[3])
    if (pid && pid !== process.pid && lebt(pid)) continue
    await rm(join(basis, n), { recursive: true, force: true }).catch((e) => fehler.push(`${n}: ${(e as Error).message}`))
  }
  return { weg, fehler, hinweise }
}

// für Tests und von Hand: aufräumen unter der Sperre
export async function raeumeAuf(basis: string, heute: string): Promise<{ weg: string[]; fehler: string[]; hinweise: string[] } | null> {
  const frei = await sperre(basis)
  if (!frei) return null
  try {
    return await raeume(basis, heute)
  } finally {
    await frei()
  }
}

// für die Einrichtung: die Stände und die Zahlen des neuesten Stands bis heute (ein Stand mit Datum nach heute zählt
// nicht), ohne die Dateiliste (die braucht nur der nächste Stand)
export async function sicherungsStand(basis: string, heute = heuteText()): Promise<SicherungsOrt> {
  const s = await staende(basis)
  const bisHeute = s.filter((x) => tagVon(x.tag) <= heute)
  const p = bisHeute.length ? await leseProtokoll(bisHeute[bisHeute.length - 1]) : null
  return {
    ordner: basis,
    staende: s.map((x) => x.tag),
    letzter: p ? { tag: p.tag, fertig: p.fertig, verknuepft: p.verknuepft, kopiert: p.kopiert, bytesKopiert: p.bytesKopiert, ohneVerknuepfung: p.ohneVerknuepfung, fehler: p.fehler } : null
  }
}

/* ---------- Externe Platte: Marke, damit nicht eine fremde Platte unter demselben Buchstaben beschrieben wird ---------- */

export async function setzePlattenMarke(platte: string): Promise<string> {
  const ordner = join(platte, 'Laborbuch-Sicherungen')
  await mkdir(ordner, { recursive: true })
  const datei = join(ordner, MARKE)
  try {
    const alt = JSON.parse(await readFile(datei, 'utf8')) as { id?: string }
    if (alt.id) return alt.id
  } catch {
    /* noch keine Marke */
  }
  const id = randomBytes(12).toString('hex')
  await writeFile(datei, JSON.stringify({ id, angelegt: new Date().toISOString() }))
  return id
}

export async function plattenMarke(platte: string): Promise<string | null> {
  try {
    return (JSON.parse(await readFile(join(platte, 'Laborbuch-Sicherungen', MARKE), 'utf8')) as { id?: string }).id ?? null
  } catch {
    return null
  }
}

/* ---------- Einen Eintrag wiederherstellen ---------- */

// Titel und Datum aus dem Kopf einer Notiz (für die Liste der Fassungen; so fällt eine Fassung eines anderen Versuchs
// unter derselben Nummer auf)
function kopfFeld(text: string, feld: string): string {
  const kopf = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const m = new RegExp(`^${feld}:\\s*(.*)$`, 'm').exec(kopf)
  return (m?.[1] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')
}

// Fassungen eines Eintrags in den Ständen, neueste zuerst; aufeinanderfolgende Stände mit gleicher Notiz sind eine
// Fassung (tage: neuester zuerst)
export async function fassungenVon(vault: string, basis: string, ordner: string): Promise<Fassung[]> {
  if (!gueltigerOrdner(ordner)) return []
  let jetzt: Buffer | null = null
  try {
    jetzt = await readFile(join(vault, 'Laborbuch', ordner, ordner + '.md'))
  } catch {
    /* Eintrag gibt es nicht mehr */
  }
  const titelJetzt = jetzt ? kopfFeld(jetzt.toString('utf8'), 'titel') : ''
  const aus: (Fassung & { inhalt: Buffer })[] = []
  for (const s of (await staende(basis)).reverse()) {
    let inhalt: Buffer
    try {
      inhalt = await readFile(join(s.pfad, 'Laborbuch', ordner, ordner + '.md'))
    } catch {
      continue
    }
    const letzte = aus[aus.length - 1]
    if (letzte && letzte.inhalt.equals(inhalt)) {
      letzte.tage.push(s.tag)
      continue
    }
    const text = inhalt.toString('utf8')
    const titel = kopfFeld(text, 'titel')
    aus.push({
      inhalt,
      tage: [s.tag],
      gleichWieJetzt: !!jetzt && jetzt.equals(inhalt),
      zeichen: text.length,
      dateien: (await dateienIn(join(s.pfad, 'Laborbuch', ordner, 'Dateien'))).length,
      titel,
      datum: kopfFeld(text, 'datum'),
      andererTitel: !!titelJetzt && !!titel && titel !== titelJetzt,
      sha: createHash('sha256').update(inhalt).digest('hex')
    })
  }
  return aus.map(({ inhalt: _i, ...f }) => f)
}

async function dateienIn(ordner: string, rel = ''): Promise<string[]> {
  let eintraege
  try {
    eintraege = await readdir(rel ? join(ordner, ...rel.split('/')) : ordner, { withFileTypes: true })
  } catch {
    return []
  }
  const aus: string[] = []
  for (const e of eintraege) {
    const r = rel ? `${rel}/${e.name}` : e.name
    if (e.isDirectory()) aus.push(...(await dateienIn(ordner, r)))
    else if (e.isFile()) aus.push(r)
  }
  return aus
}

export type Wiederhergestellt = { papierkorb: string; zurueck: string[]; nichtZurueck: string[] }

// Die Notiz des Eintrags aus dem Stand tag zurückholen, Byte für Byte. Die jetzige Notiz kommt vorher in den Papierkorb
// (Laborbuch/_Papierkorb/<Nummer>_Fassung_<Zeit>/); Dateien des Stands, die jetzt fehlen, kommen zurück (wieder
// beschreibbar). Vorhandene Dateien bleiben, wie sie sind (auch neuere Bilder). Hat sich die Notiz während des
// Wiederherstellens geändert, bricht es ab (sicheres Schreiben mit Stempel). Lässt sich eine Datei nicht zurückholen,
// gilt die Notiz trotzdem als zurückgeholt, und nichtZurueck nennt die Datei. erwartet: Prüfsumme der Fassung, wie sie
// in der Liste stand; passt der Stand nicht mehr dazu, bricht es ab, statt eine andere Fassung zurückzuholen.
export async function stelleWiederHer(vault: string, basis: string, tag: string, ordner: string, jetzt = new Date(), erwartet?: string): Promise<Wiederhergestellt | { fehler: string }> {
  if (!gueltigerOrdner(ordner) || !STAND_NAME.test(tag)) return { fehler: t('Ungültige Anfrage.') }
  const stand = join(basis, tag)
  if (!existsSync(join(stand, PROTOKOLL))) return { fehler: t('Den Stand vom {tag} gibt es nicht.', { tag }) }
  const quelle = join(stand, 'Laborbuch', ordner, ordner + '.md')
  const datei = join(vault, 'Laborbuch', ordner, ordner + '.md')
  let alt: Buffer
  try {
    alt = await readFile(quelle)
  } catch {
    return { fehler: t('Im Stand vom {tag} gibt es {ordner} nicht.', { tag, ordner }) }
  }
  if (erwartet && createHash('sha256').update(alt).digest('hex') !== erwartet) return { fehler: t('Die Fassung in der Sicherung passt nicht mehr zur Liste; bitte „Ältere Fassung …“ neu öffnen.') }
  if (!existsSync(datei)) return { fehler: t('Den Eintrag {ordner} gibt es nicht mehr; gelöschte Einträge liegen im Papierkorb.', { ordner }) }
  // Ortszeit, wie sie der Nutzer auf der Uhr sieht
  const zwei = (n: number) => String(n).padStart(2, '0')
  const zeit = `${jetzt.getFullYear()}${zwei(jetzt.getMonth() + 1)}${zwei(jetzt.getDate())}-${zwei(jetzt.getHours())}${zwei(jetzt.getMinutes())}${zwei(jetzt.getSeconds())}`
  let korbRel = `Laborbuch/_Papierkorb/${ordner}_Fassung_${zeit}`
  for (let i = 2; existsSync(join(vault, ...korbRel.split('/'))) && i < 100; i++) korbRel = `Laborbuch/_Papierkorb/${ordner}_Fassung_${zeit}-${i}`
  try {
    const inhalt = await readFile(datei)
    const stempel = stempelAus(inhalt, await stat(datei))
    await mkdir(join(vault, ...korbRel.split('/')), { recursive: true })
    await schreibeSicher(join(vault, ...korbRel.split('/'), ordner + '.md'), inhalt, null)
    if (!inhalt.equals(alt)) await schreibeSicher(datei, alt, stempel)
  } catch (e) {
    return { fehler: (e as Error).message }
  }
  const zurueck: string[] = []
  const nichtZurueck: string[] = []
  const dateienOrdner = join(stand, 'Laborbuch', ordner, 'Dateien')
  for (const rel of await dateienIn(dateienOrdner)) {
    const ziel = join(vault, 'Laborbuch', ordner, 'Dateien', ...rel.split('/'))
    if (existsSync(ziel)) continue
    try {
      await mkdir(dirname(ziel), { recursive: true })
      await copyFile(join(dateienOrdner, ...rel.split('/')), ziel, fsConstants.COPYFILE_EXCL)
      await chmod(ziel, 0o666)
      zurueck.push(rel)
    } catch (e) {
      nichtZurueck.push(`${rel} (${(e as Error).message})`)
    }
  }
  return { papierkorb: korbRel, zurueck, nichtZurueck }
}

// Ortsdatum JJJJ-MM-TT
export function heuteText(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
