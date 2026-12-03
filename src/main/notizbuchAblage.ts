// Ablage der Notizbücher (shared/notizbuch.ts): je Notizbuch Laborbuch\_Notizbuch\<Name>.canvas in der Nextcloud,
// Bilder und Strukturen daneben im Ordner Laborbuch\_Notizbuch\<Name>\. Löschen verschiebt nach Laborbuch\_Papierkorb.
import { t } from '../shared/sprache.ts'
import { existsSync, promises as fsp } from 'node:fs'
import { createHash } from 'node:crypto'
import { extname, join } from 'node:path'
import { alsCanvas, ausCanvas, gueltigerName, type Notizbuch, type NotizbuchKurz } from '../shared/notizbuch.ts'
import { nbSchluessel } from '../shared/chatSchluessel.ts'

// Stand einer Datei (Prüfsumme des Inhalts): die Oberfläche schreibt nur, wenn die Datei noch so ist, wie sie sie
// zuletzt gelesen oder geschrieben hat; sonst führt sie erst zusammen (Claude zeichnet auf der offenen Seite, 16.11.2026)
export const standVon = (text: string): string => createHash('sha1').update(text).digest('hex').slice(0, 16)
export type NbGelesen = Notizbuch & { stand: string }
export type NbGeschrieben = { ok: true; stand: string } | { konflikt: true; nb: Notizbuch; stand: string } | { fehler: string }

const MAX_DATEI = 30 * 1024 * 1024

export class NotizbuchAblage {
  private vault: string
  constructor(vault: string) {
    this.vault = vault
  }

  ordner(): string {
    return join(this.vault, 'Laborbuch', '_Notizbuch')
  }

  private datei(name: string): string {
    return join(this.ordner(), `${name}.canvas`)
  }

  async liste(): Promise<NotizbuchKurz[]> {
    let namen: string[] = []
    try {
      namen = (await fsp.readdir(this.ordner())).filter((n) => n.toLowerCase().endsWith('.canvas'))
    } catch {
      return []
    }
    const aus: NotizbuchKurz[] = []
    for (const n of namen) {
      const voll = join(this.ordner(), n)
      try {
        const st = await fsp.stat(voll)
        const nb = ausCanvas(await fsp.readFile(voll, 'utf8'))
        aus.push({ name: n.slice(0, -'.canvas'.length), datei: `Laborbuch/_Notizbuch/${n}`, geaendert: st.mtime.toISOString(), ...(nb.projekt ? { projekt: nb.projekt } : {}) })
      } catch {
        /* unlesbar: weglassen */
      }
    }
    return aus.sort((a, b) => b.geaendert.localeCompare(a.geaendert))
  }

  async lies(name: unknown): Promise<NbGelesen | { fehler: string }> {
    const n = gueltigerName(name)
    if (!n) return { fehler: t('Ungültiger Name.') }
    try {
      const text = await fsp.readFile(this.datei(n), 'utf8')
      return { ...ausCanvas(text), stand: standVon(text) }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  }

  // schreiben über eine Zwischendatei (eine halb geschriebene Datei sähe die Nextcloud sonst). stand: was der Schreibende
  // zuletzt gelesen hat; ist die Datei inzwischen anders, wird nicht geschrieben, sondern die neue Fassung zurückgegeben
  async schreibe(name: unknown, nb: Notizbuch, stand?: unknown): Promise<NbGeschrieben> {
    const n = gueltigerName(name)
    if (!n || !nb || !Array.isArray(nb.objekte)) return { fehler: t('Ungültige Anfrage.') }
    try {
      if (typeof stand === 'string' && existsSync(this.datei(n))) {
        const jetzt = await fsp.readFile(this.datei(n), 'utf8')
        const s = standVon(jetzt)
        if (s !== stand) return { konflikt: true, nb: ausCanvas(jetzt), stand: s }
      }
      await fsp.mkdir(this.ordner(), { recursive: true })
      const tmp = `${this.datei(n)}.${process.pid}.tmp`
      const text = alsCanvas({ version: 1, objekte: nb.objekte, ...(nb.projekt ? { projekt: nb.projekt } : {}) })
      await fsp.writeFile(tmp, text, 'utf8')
      await fsp.rename(tmp, this.datei(n))
      return { ok: true, stand: standVon(text) }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  }

  // Pfad einer Datei im Ordner des Notizbuchs (für Claudes Werkzeuge)
  vollerPfad(rel: string): string {
    return join(this.vault, ...rel.split('/'))
  }

  async neu(name: unknown, projekt?: unknown): Promise<{ name: string } | { fehler: string }> {
    const n = gueltigerName(name)
    if (!n) return { fehler: t('Bitte einen Namen ohne \\ / : * ? " < > | eingeben.') }
    if (existsSync(this.datei(n))) return { fehler: t('Ein Notizbuch mit diesem Namen gibt es schon.') }
    const r = await this.schreibe(n, { version: 1, objekte: [], ...(typeof projekt === 'string' && projekt.trim() ? { projekt: projekt.trim() } : {}) })
    return 'fehler' in r ? r : { name: n }
  }

  async umbenennen(alt: unknown, neu: unknown): Promise<{ name: string } | { fehler: string }> {
    const a = gueltigerName(alt)
    const n = gueltigerName(neu)
    if (!a || !n) return { fehler: t('Bitte einen Namen ohne \\ / : * ? " < > | eingeben.') }
    if (a === n) return { name: n }
    if (existsSync(this.datei(n))) return { fehler: t('Ein Notizbuch mit diesem Namen gibt es schon.') }
    try {
      // Dateien im Ordner des Notizbuchs: Pfade im Inhalt mitziehen
      const nb = await this.lies(a)
      if ('fehler' in nb) return nb
      const vorher = `Laborbuch/_Notizbuch/${a}/`
      const nachher = `Laborbuch/_Notizbuch/${n}/`
      const objekte = nb.objekte.map((o) => {
        if ((o.art === 'bild' || o.art === 'struktur') && o.datei.startsWith(vorher)) {
          const x = { ...o, datei: nachher + o.datei.slice(vorher.length) }
          if (x.art === 'struktur' && x.cdx?.startsWith(vorher)) x.cdx = nachher + x.cdx.slice(vorher.length)
          return x
        }
        return o
      })
      if (existsSync(join(this.ordner(), a))) await fsp.rename(join(this.ordner(), a), join(this.ordner(), n))
      const { stand: _s, ...ohneStand } = nb
      const r = await this.schreibe(n, { ...ohneStand, objekte })
      if ('fehler' in r) return r
      await fsp.rm(this.datei(a), { force: true })
      // das Gespräch mit Claude zu dieser Seite (auch weitere Reiter) geht mit (16.11.2026)
      await this.gespraecheUmbenennen(a, n)
      return { name: n }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  }

  private async gespraecheUmbenennen(alt: string, neu: string): Promise<void> {
    const ordner = join(this.vault, 'Laborbuch', 'Eingang', 'Claude')
    const a = nbSchluessel(alt)
    const b = nbSchluessel(neu)
    let namen: string[] = []
    try {
      namen = await fsp.readdir(ordner)
    } catch {
      return
    }
    for (const datei of namen) {
      const m = datei.startsWith(a) ? /^(~[1-9]\d{0,2})?\.jsonl$/.exec(datei.slice(a.length)) : null
      if (!m) continue
      const ziel = join(ordner, b + (m[1] ?? '') + '.jsonl')
      if (!existsSync(ziel)) await fsp.rename(join(ordner, datei), ziel).catch(() => undefined)
    }
  }

  // in den Papierkorb des Laborbuchs (Datei und Ordner), mit Datum im Namen
  async loeschen(name: unknown): Promise<{ ok: true; ziel: string } | { fehler: string }> {
    const n = gueltigerName(name)
    if (!n || !existsSync(this.datei(n))) return { fehler: t('Das Notizbuch gibt es nicht.') }
    try {
      const korb = join(this.vault, 'Laborbuch', '_Papierkorb')
      await fsp.mkdir(korb, { recursive: true })
      const stempel = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const ziel = join(korb, `Notizbuch_${n}_${stempel}`)
      await fsp.mkdir(ziel, { recursive: true })
      await fsp.rename(this.datei(n), join(ziel, `${n}.canvas`))
      if (existsSync(join(this.ordner(), n))) await fsp.rename(join(this.ordner(), n), join(ziel, n))
      return { ok: true, ziel: `Laborbuch/_Papierkorb/Notizbuch_${n}_${stempel}` }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  }

  // eine Datei (Bild, Struktur) in den Ordner des Notizbuchs, ohne Vorhandenes zu überschreiben; gibt den Pfad im Vault
  async legeAb(name: unknown, dateiname: unknown, daten: Uint8Array): Promise<{ pfad: string; voll: string } | { fehler: string }> {
    const n = gueltigerName(name)
    if (!n) return { fehler: t('Ungültiger Name.') }
    if (!daten?.byteLength || daten.byteLength > MAX_DATEI) return { fehler: t('Die Datei ist leer oder größer als 30 MB.') }
    const roh = typeof dateiname === 'string' ? dateiname.replace(/[\\/:*?"<>|]/g, '_').trim() : ''
    const endung = extname(roh).toLowerCase() || '.png'
    const stamm = (roh.slice(0, roh.length - extname(roh).length) || 'Datei').slice(0, 60)
    const ziel = join(this.ordner(), n)
    try {
      await fsp.mkdir(ziel, { recursive: true })
      for (let i = 0; i < 1000; i++) {
        const datei = i ? `${stamm}_${i}${endung}` : `${stamm}${endung}`
        try {
          await fsp.writeFile(join(ziel, datei), daten, { flag: 'wx' })
          return { pfad: `Laborbuch/_Notizbuch/${n}/${datei}`, voll: join(ziel, datei) }
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
        }
      }
      return { fehler: t('Kein freier Dateiname gefunden.') }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  }
}
