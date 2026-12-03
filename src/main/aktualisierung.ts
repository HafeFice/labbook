// Updates aus der Nextcloud (Wunsch vom 25.10.2026, wie bei der Handy-App): neue Fassungen legt
// "npm run veroeffentlichen" mit einer Ankündigung (aktualisierung.json: Version, Größe, SHA-512) in
// Laborbuch\_Werkzeuge\Desktop-App ab, seit 03.11.2026 auch in den OneDrive-Ordner Laborbuch-Updates (für jemanden
// ohne Nextcloud, aktualisierungDaten.ts). Die App sieht dort nach und bietet das Update an, sobald der Installer ganz
// angekommen ist und seine Prüfsumme stimmt (OneDrive legt Dateien oft nur als Platzhalter ab, die die volle Größe
// melden; das Lesen für die Prüfsumme holt sie). Beim Installieren: Prüfsumme vergleichen, Installer in den
// Zwischenordner kopieren (die Nextcloud kann ihn dann nicht mehr ändern), Fenster schließen (offene Felder werden
// gespeichert) und nach dem Beenden den Installer starten; mit --updated wartet er, bis die App zu ist, und startet sie
// danach wieder. Nur die installierte App installiert; ein Testordner hat keinen solchen Ordner.
// Seit 02.12.2026 dazu GitHub Releases (aktualisierungDaten.ts, GITHUB_REPO): höchstens einmal je Stunde die Ankündigung
// des neuesten Releases holen; ist es neuer, den Installer im Hintergrund in den Zwischenordner laden und erst nach
// stimmender Größe und Prüfsumme anbieten. Abschaltbar in der Einrichtung (updatesGithub).
import { app, BrowserWindow, net, type IpcMain } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { alleUpdateOrte, githubAdresse, githubErlaubt, istNeuer, neuesteAnkuendigung, pruefeAnkuendigung, type Ankuendigung } from './aktualisierungDaten.ts'
import { leseEinstellungen } from './einstellungen.ts'
import { t } from '../shared/sprache.ts'

export type UpdateStand = { neu: false } | { neu: true; version: string; bereit: boolean }

function lies(ort: string): Ankuendigung | null {
  try {
    return pruefeAnkuendigung(JSON.parse(readFileSync(join(ort, 'aktualisierung.json'), 'utf8')))
  } catch {
    return null
  }
}

function neuestes(vault: string | null): { ort: string; a: Ankuendigung } | null {
  const n = neuesteAnkuendigung(alleUpdateOrte(vault), lies)
  return n && istNeuer(n.a.version, app.getVersion()) ? n : null
}

function sha512(datei: string): Promise<string> {
  return new Promise((fertig, fehler) => {
    const h = createHash('sha512')
    createReadStream(datei)
      .on('data', (d) => h.update(d))
      .on('end', () => fertig(h.digest('hex')))
      .on('error', fehler)
  })
}

// Prüfsumme je Datei, Größe und Änderungszeit nur einmal rechnen; ein Fehler (z. B. OneDrive ohne Netz) gilt nicht
// als Ergebnis, damit es beim nächsten Nachsehen wieder versucht wird
const geprueft = new Map<string, Promise<boolean>>()
function stimmt(datei: string, a: Ankuendigung): Promise<boolean> {
  let s
  try {
    s = statSync(datei)
  } catch {
    return Promise.resolve(false)
  }
  if (s.size !== a.groesse) return Promise.resolve(false)
  const schluessel = `${datei}|${s.size}|${s.mtimeMs}|${a.sha512}`
  let p = geprueft.get(schluessel)
  if (!p) {
    p = sha512(datei).then(
      (h) => h === a.sha512,
      () => {
        geprueft.delete(schluessel)
        return false
      }
    )
    geprueft.set(schluessel, p)
  }
  return p
}

// ---- GitHub
const KOPF = { 'User-Agent': 'Labbook-Update' } // kein Name, keine Kennung, nur wer fragt
let githubStand: { zeit: number; a: Ankuendigung | null } | null = null
async function vonGithub(): Promise<Ankuendigung | null> {
  if (!githubErlaubt(app.isPackaged, process.env, leseEinstellungen().updatesGithub)) return null
  if (githubStand && Date.now() - githubStand.zeit < 60 * 60_000) return githubStand.a
  try {
    const r = await net.fetch(githubAdresse({ ankuendigung: true }, undefined, process.env.LABORBUCH_UPDATE_QUELLE), { headers: KOPF })
    const a = r.ok ? pruefeAnkuendigung(await r.json()) : null
    githubStand = { zeit: Date.now(), a }
    return a
  } catch {
    // ohne Netz: in zehn Minuten wieder versuchen
    githubStand = { zeit: Date.now() - 50 * 60_000, a: null }
    return null
  }
}
const zwischen = () => join(tmpdir(), 'laborbuch-update')
const geladen = new Map<string, Promise<string | null>>()
// Installer des Releases in den Zwischenordner; null, wenn Laden oder Prüfsumme nicht gehen (dann beim nächsten Mal neu)
function ladeVonGithub(a: Ankuendigung): Promise<string | null> {
  let p = geladen.get(a.version)
  if (p) return p
  p = (async () => {
    const ziel = join(zwischen(), a.datei)
    if (await stimmt(ziel, a)) return ziel
    mkdirSync(zwischen(), { recursive: true })
    const teil = ziel + '.teil'
    try {
      const r = await net.fetch(githubAdresse({ version: a.version, datei: a.datei }, undefined, process.env.LABORBUCH_UPDATE_QUELLE), { headers: KOPF })
      if (!r.ok || !r.body) throw new Error(String(r.status))
      await pipeline(Readable.fromWeb(r.body as never), createWriteStream(teil))
      if (statSync(teil).size !== a.groesse || (await sha512(teil)) !== a.sha512) throw new Error('Prüfsumme')
      renameSync(teil, ziel)
      return ziel
    } catch {
      rmSync(teil, { force: true })
      geladen.delete(a.version)
      return null
    }
  })()
  geladen.set(a.version, p)
  return p
}

// das neueste Update aus den Ordnern und von GitHub; bei gleicher Version gilt der Ordner (schon da, kein Laden)
type Kandidat = { art: 'ordner'; ort: string; a: Ankuendigung } | { art: 'github'; a: Ankuendigung }
async function kandidat(vault: string | null): Promise<Kandidat | null> {
  const o = neuestes(vault)
  const g = await vonGithub()
  if (g && istNeuer(g.version, app.getVersion()) && (!o || istNeuer(g.version, o.a.version))) return { art: 'github', a: g }
  return o ? { art: 'ordner', ...o } : null
}

export async function pruefeUpdate(vault: string | null): Promise<UpdateStand> {
  const n = await kandidat(vault)
  if (!n) return { neu: false }
  if (n.art === 'github') {
    // Laden im Hintergrund anstoßen; bereit, sobald der Installer geprüft im Zwischenordner liegt
    const bereit = await stimmt(join(zwischen(), n.a.datei), n.a)
    if (!bereit) void ladeVonGithub(n.a)
    return { neu: true, version: n.a.version, bereit }
  }
  // bereit erst, wenn der Installer ganz da ist (Nextcloud lädt noch, OneDrive hat nur einen Platzhalter)
  return { neu: true, version: n.a.version, bereit: await stimmt(join(n.ort, n.a.datei), n.a) }
}

let installer: string | null = null

export function registriereAktualisierung(ipcMain: IpcMain, vault: string | null): void {
  ipcMain.handle('update:pruefen', () => pruefeUpdate(vault))
  ipcMain.handle('update:installieren', async () => {
    if (!app.isPackaged) return { fehler: t('Updates installiert nur die installierte App, nicht die Entwicklerfassung.') }
    const k = await kandidat(vault)
    if (!k) return { fehler: t('Kein neueres Update gefunden.') }
    if (k.art === 'github') {
      const datei = await ladeVonGithub(k.a)
      if (!datei) return { fehler: t('Das Update von GitHub ist noch nicht geladen oder unvollständig. Bitte später noch einmal.') }
      if ((await sha512(datei)) !== k.a.sha512) return { fehler: t('Die Prüfsumme des Installers stimmt nicht. Nichts installiert.') }
      installer = datei
      setTimeout(() => {
        for (const w of BrowserWindow.getAllWindows()) w.close()
      }, 200)
      return null
    }
    const { ort, a } = k
    const quelle = join(ort, a.datei)
    if (!existsSync(quelle) || statSync(quelle).size !== a.groesse) return { fehler: t('Der Installer ist noch nicht ganz angekommen. Bitte etwas warten.') }
    if ((await sha512(quelle)) !== a.sha512) return { fehler: t('Die Prüfsumme des Installers stimmt nicht. Nichts installiert.') }
    const ordner = join(tmpdir(), 'laborbuch-update')
    mkdirSync(ordner, { recursive: true })
    const ziel = join(ordner, a.datei)
    await copyFile(quelle, ziel)
    if ((await sha512(ziel)) !== a.sha512) return { fehler: t('Die Kopie des Installers ist beschädigt. Nichts installiert.') }
    installer = ziel
    // Fenster schließen wie beim X (offene Felder werden gespeichert); der Installer startet in will-quit
    setTimeout(() => {
      for (const w of BrowserWindow.getAllWindows()) w.close()
    }, 200)
    return null
  })
  app.on('will-quit', () => {
    if (!installer) return
    const p = spawn(installer, ['--updated'], { detached: true, stdio: 'ignore', windowsHide: false })
    p.on('error', () => undefined)
    p.unref()
    installer = null
  })
}
