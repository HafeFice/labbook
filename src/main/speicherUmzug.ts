// Umzug des Browserspeichers (localStorage) von file:// nach lbapp://app, einmal beim ersten Start nach dem Wechsel
// auf die eigene Adresse (oberflaecheAdresse.ts). Der Speicher hängt an der Herkunft der Seite; ohne Umzug wären
// gemerkte Ansichten, Spaltenbreiten, laufende Stoppuhren, Entwürfe im Chat und die Einstellungen des Zeichners weg.
// Gelesen wird in einem unsichtbaren Fenster mit einer leeren Seite unter file://, geschrieben in einem unter
// lbapp://app/umzug.html; Schlüssel, die es unter der neuen Adresse schon gibt, bleiben, wie sie sind.
// Das unsichtbare Fenster schließt erst, wenn das eigentliche Fenster offen ist (fertig()): ginge es vorher zu, wäre es
// das letzte Fenster und die App beendete sich (window-all-closed), so geschehen beim ersten Versuch in der Testinstanz.
import { app, BrowserWindow } from 'electron'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { OBERFLAECHE_HERKUNFT, UMZUG_SEITE } from './oberflaecheAdresse.ts'

const MARKE = 'speicher-umgezogen.txt'

function mitFrist<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_r, nein) => setTimeout(() => nein(new Error(`keine Antwort nach ${ms} ms`)), ms))])
}

export type Umzug = { meldung: string; fertig: () => void }

export async function zieheSpeicherUm(): Promise<Umzug> {
  const ordner = app.getPath('userData')
  const marke = join(ordner, MARKE)
  if (existsSync(marke)) return { meldung: 'schon erledigt', fertig: () => undefined }
  const leer = join(ordner, 'umzug-leer.html')
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
  const fertig = () => {
    if (!w.isDestroyed()) w.destroy()
  }
  try {
    writeFileSync(leer, '<!doctype html><meta charset="utf-8"><title></title>', 'utf8')
    await mitFrist(w.loadFile(leer), 5000)
    const alt: unknown = JSON.parse(await mitFrist(w.webContents.executeJavaScript('JSON.stringify(Object.entries(localStorage))'), 5000))
    const eintraege = Array.isArray(alt) ? alt.filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'string') : []
    let neu = 0
    if (eintraege.length) {
      await mitFrist(w.loadURL(OBERFLAECHE_HERKUNFT + UMZUG_SEITE), 5000)
      neu = await mitFrist(
        w.webContents.executeJavaScript(
          `(() => { let n = 0; for (const [k, v] of ${JSON.stringify(eintraege)}) if (localStorage.getItem(k) === null) { localStorage.setItem(k, v); n++ } return n })()`
        ),
        5000
      )
    }
    writeFileSync(marke, `${new Date().toISOString()}: ${eintraege.length} Schlüssel gefunden, ${neu} übernommen\n`, 'utf8')
    return { meldung: `${eintraege.length} Schlüssel gefunden, ${neu} übernommen`, fertig }
  } catch (x) {
    // beim nächsten Start noch einmal; die App startet trotzdem
    return { meldung: `FEHLER ${x instanceof Error ? x.message : String(x)}`, fertig }
  } finally {
    rmSync(leer, { force: true })
  }
}
