// Laborbuch NMR und Laborbuch LC-MS im Hauptfenster (Wunsch vom 03.11.2026: „in einem dritten Fenster innerhalb
// der App“, unten unter Eintrag und Claude, die Grenze ziehbar, oben rechts auf die ganze App vergrößern). Jede Messung
// ist eine WebContentsView über dem Hauptfenster; wo sie liegt, meldet die Oberfläche (andock:flaeche, Rechteck in
// CSS-Pixeln, siehe Andock.tsx). Mehrere Messungen stehen als Reiter, sichtbar ist eine. Reiter und Fensterknöpfe
// (eigenes Fenster, vergrößern, schließen) zeichnet jede Ansicht in ihrer eigenen Kopfzeile, gleich hinter „Laborbuch
// NMR“ bzw. „Laborbuch LC-MS“ (Wunsch: eine Zeile statt zwei, ohne grauen Streifen dazwischen); deshalb geht
// der Stand an die Oberfläche und an jede Ansicht. „Eigenes Fenster“ hängt die Ansicht in ein eigenes Fenster, ohne
// sie neu zu laden (Auswertung, Zoom und Peaks bleiben).
// Eine solche Ansicht liegt immer über der Seite des Hauptfensters. Öffnet sich dort etwas Großes (Bildansicht,
// Einrichtung …) oder ein Menü, das in die Fläche ragt, meldet die Oberfläche „verdeckt“: dann steht dort ein
// Standbild der Ansicht, bis das wieder zu ist.
import { BaseWindow, BrowserWindow, WebContentsView, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents, type WebPreferences } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { AndockStand } from '../shared/typen.ts'

export type AndockArt = 'nmr' | 'lcms'
type Teil = { id: number; art: AndockArt; titel: string; kurz: string; view: WebContentsView; eigenes: BaseWindow | null }
type Flaeche = { x: number; y: number; width: number; height: number }

const teile: Teil[] = []
let wirt: BrowserWindow | null = null
let aktiv: number | null = null
let flaeche: Flaeche | null = null
let verdeckt = false
let gross = false // auf die ganze App vergrößert
let klein = false // zu einem Reiter unten verkleinert (nur die Leiste mit den Reitern steht da, die Ansichten sind ausgeblendet)

const angedockt = () => teile.filter((x) => !x.eigenes)

// für die Oberfläche bzw. eine Ansicht (ich: ihre Nummer, angedockt: nicht im eigenen Fenster)
function standFuer(wc?: WebContents): AndockStand {
  const stand: AndockStand = { teile: angedockt().map(({ id, art, titel, kurz }) => ({ id, art, titel, kurz })), aktiv, gross, klein }
  const x = wc ? teile.find((t) => t.id === wc.id) : undefined
  return x ? { ...stand, ich: x.id, angedockt: !x.eigenes } : stand
}

// für die Rückmeldung (rueckmeldung.ts): was gerade angedockt ist
export function andockStand(): AndockStand {
  return standFuer()
}

function melde(): void {
  if (!angedockt().length) gross = klein = false
  if (wirt && !wirt.isDestroyed()) wirt.webContents.send('andock:stand', standFuer())
  for (const x of teile) if (!x.view.webContents.isDestroyed()) x.view.webContents.send('andock:stand', standFuer(x.view.webContents))
}

// Befehle kommen von der Oberfläche oder aus einer Ansicht (ihre Knöpfe in der Kopfzeile)
const erlaubt = (e: IpcMainEvent | IpcMainInvokeEvent) => (!!wirt && e.sender === wirt.webContents) || teile.some((t) => t.id === e.sender.id)

// sichtbar ist nur der gewählte Reiter, und nur, wenn die Oberfläche eine Fläche gemeldet hat und nichts darüber liegt
function anordnen(): void {
  if (!wirt || wirt.isDestroyed()) return
  const z = wirt.webContents.getZoomFactor()
  for (const x of angedockt()) {
    const zeigen = x.id === aktiv && !!flaeche && !verdeckt
    if (zeigen && flaeche) x.view.setBounds({ x: Math.round(flaeche.x * z), y: Math.round(flaeche.y * z), width: Math.max(1, Math.round(flaeche.width * z)), height: Math.max(1, Math.round(flaeche.height * z)) })
    x.view.setVisible(zeigen)
  }
}

function entferne(id: number): void {
  const i = teile.findIndex((x) => x.id === id)
  if (i < 0) return
  const [x] = teile.splice(i, 1)
  if (!x.eigenes && wirt && !wirt.isDestroyed()) wirt.contentView.removeChildView(x.view)
  // herausgelöst: das Fenster geht mit (sonst bliebe ein leeres stehen)
  if (x.eigenes && !x.eigenes.isDestroyed()) x.eigenes.close()
  if (aktiv === id) aktiv = angedockt().at(-1)?.id ?? null
  anordnen()
  melde()
}

// Hauptfenster, in dem angedockt wird (oeffneFenster in index.ts); schließt es, gehen die angedockten Ansichten mit
export function setzeWirt(w: BrowserWindow): void {
  wirt = w
  w.on('closed', () => {
    for (const x of angedockt()) if (!x.view.webContents.isDestroyed()) x.view.webContents.close()
    if (wirt === w) wirt = null
  })
}

// neue Ansicht unten im Hauptfenster; ohne Hauptfenster null (dann öffnet der Aufrufer wie früher ein eigenes)
// kurz: Name der Messung für den Reiter (titel: „Laborbuch NMR · …“ für Fenster und Tooltip)
export function andocken(art: AndockArt, titel: string, kurz: string, webPreferences: WebPreferences, hintergrund: string): WebContents | null {
  if (!wirt || wirt.isDestroyed()) return null
  const view = new WebContentsView({ webPreferences })
  view.setBackgroundColor(hintergrund)
  const teil: Teil = { id: view.webContents.id, art, titel, kurz, view, eigenes: null }
  teile.push(teil)
  view.webContents.on('destroyed', () => entferne(teil.id))
  // abgestürzt: weg damit, sonst bliebe eine leere Fläche ohne Knöpfe
  view.webContents.on('render-process-gone', () => !view.webContents.isDestroyed() && view.webContents.close())
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  view.setVisible(false)
  wirt.contentView.addChildView(view)
  aktiv = teil.id
  klein = false
  anordnen()
  melde()
  return view.webContents
}

// schon offen (angedockt oder im eigenen Fenster): nach vorne holen
export function zeigeAngedockt(id: number): boolean {
  const x = teile.find((t) => t.id === id)
  if (!x) return false
  if (x.eigenes) {
    if (x.eigenes.isMinimized()) x.eigenes.restore()
    x.eigenes.focus()
    return true
  }
  aktiv = id
  klein = false
  anordnen()
  melde()
  x.view.webContents.focus()
  return true
}

// die Ansicht einer Art, in die eine weitere Messung kommt (LC-MS, Wunsch vom 03.11.2026: als weiterer Lauf
// statt als neuer Reiter): die gewählte, sonst die zuletzt geöffnete, auch im eigenen Fenster
export function letzteAnsicht(art: AndockArt): WebContents | null {
  const x = teile.find((t) => t.id === aktiv && t.art === art) ?? [...teile].reverse().find((t) => t.art === art)
  return x && !x.view.webContents.isDestroyed() ? x.view.webContents : null
}

// Reiter und eigenes Fenster neu beschriften (z. B. mehrere Läufe in einer LC-MS-Ansicht)
export function benenne(wc: WebContents, titel: string, kurz: string): void {
  const x = teile.find((t) => t.id === wc.id)
  if (!x || (x.titel === titel && x.kurz === kurz)) return
  x.titel = titel
  x.kurz = kurz
  if (x.eigenes && !x.eigenes.isDestroyed()) x.eigenes.setTitle(titel)
  melde()
}

// Fenster, zu dem eine Ansicht gehört (für Dialoge wie „Speichern unter“): das eigene oder das Hauptfenster
export function fensterVon(wc: WebContents): BaseWindow | null {
  const x = teile.find((t) => t.id === wc.id)
  if (x) return x.eigenes ?? wirt
  return BrowserWindow.fromWebContents(wc)
}

function loese(id: number): void {
  const x = teile.find((t) => t.id === id && !t.eigenes)
  if (!x || !wirt || wirt.isDestroyed()) return
  const [b, h] = wirt.getContentSize()
  const w = new BaseWindow({
    width: Math.min(1500, b),
    height: Math.min(950, h),
    minWidth: 800,
    minHeight: 500,
    title: x.titel,
    autoHideMenuBar: true,
    ...(existsSync(join(__dirname, '../../build/icon.png')) ? { icon: join(__dirname, '../../build/icon.png') } : {})
  })
  wirt.contentView.removeChildView(x.view)
  x.eigenes = w
  w.contentView.addChildView(x.view)
  const fuellen = () => {
    const [cb, ch] = w.getContentSize()
    x.view.setBounds({ x: 0, y: 0, width: cb, height: ch })
  }
  fuellen()
  x.view.setVisible(true)
  w.on('resize', fuellen)
  w.on('closed', () => {
    if (!x.view.webContents.isDestroyed()) x.view.webContents.close()
  })
  if (aktiv === id) aktiv = angedockt().at(-1)?.id ?? null
  anordnen()
  melde()
}

export function registriereAndock(): void {
  ipcMain.handle('andock:stand', (e): AndockStand => standFuer(e.sender))
  ipcMain.on('andock:flaeche', (e, f: unknown) => {
    if (!wirt || e.sender !== wirt.webContents) return
    const r = f as Flaeche | null
    flaeche = r && [r.x, r.y, r.width, r.height].every((v) => typeof v === 'number' && Number.isFinite(v)) && r.width > 0 && r.height > 0 ? r : null
    anordnen()
  })
  // etwas liegt über der Fläche: erst ein Standbild in die Oberfläche, dann die Ansicht ausblenden
  ipcMain.on('andock:verdeckt', async (e, ja: unknown) => {
    if (!wirt || e.sender !== wirt.webContents) return
    const jetzt = ja === true
    if (jetzt === verdeckt) return
    const x = angedockt().find((t) => t.id === aktiv)
    if (jetzt && x && !x.view.webContents.isDestroyed()) {
      try {
        const bild = await x.view.webContents.capturePage()
        if (!bild.isEmpty() && !wirt.isDestroyed()) wirt.webContents.send('andock:bild', `data:image/jpeg;base64,${bild.toJPEG(85).toString('base64')}`)
      } catch {
        /* ohne Standbild: die Fläche bleibt grau */
      }
    }
    verdeckt = jetzt
    anordnen()
  })
  ipcMain.on('andock:waehlen', (e, id: unknown) => {
    if (erlaubt(e) && typeof id === 'number') zeigeAngedockt(id)
  })
  ipcMain.on('andock:schliessen', (e, id: unknown) => {
    const x = teile.find((t) => t.id === id && !t.eigenes)
    if (erlaubt(e) && x && !x.view.webContents.isDestroyed()) x.view.webContents.close()
  })
  ipcMain.on('andock:loesen', (e, id: unknown) => {
    if (erlaubt(e) && typeof id === 'number') loese(id)
  })
  ipcMain.on('andock:gross', (e, ja: unknown) => {
    if (!erlaubt(e) || typeof ja !== 'boolean') return
    gross = ja && angedockt().length > 0
    if (gross) klein = false
    melde()
  })
  // „−“ in der Kopfzeile der Ansicht: zu einem Reiter unten verkleinern; ein Klick auf den Reiter holt sie zurück
  ipcMain.on('andock:klein', (e, ja: unknown) => {
    if (!erlaubt(e) || typeof ja !== 'boolean') return
    klein = ja && angedockt().length > 0
    if (klein) gross = false
    melde()
  })
}
