// Absender jedes Aufrufs an den Hauptprozess prüfen (W3 der Prüfung vom 16.11.2026; Regeln in absenderPruefung.ts).
// Wird als erstes Modul geladen und legt sich um ipcMain.handle und ipcMain.on, bevor irgendein Kanal eingerichtet ist;
// so gilt die Prüfung für alle Kanäle, auch künftige. Abgewiesen wird mit einer Meldung im Protokoll; ein synchroner
// Aufruf bekommt null, damit die aufrufende Seite nicht hängt.
import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { vertrauteHerkunft } from './absenderPruefung.ts'

function geprueft(e: IpcMainEvent | IpcMainInvokeEvent, kanal: string): boolean {
  const rahmen = e.senderFrame
  const ok = vertrauteHerkunft(rahmen?.url, !!rahmen && rahmen === e.sender.mainFrame, kanal, process.env['ELECTRON_RENDERER_URL'])
  if (!ok) console.warn(`Aufruf ${kanal} abgewiesen: unbekannter Absender ${rahmen?.url ?? '(ohne Rahmen)'}`)
  return ok
}

const echtHandle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (kanal: string, fn: (e: IpcMainInvokeEvent, ...args: any[]) => unknown) =>
  echtHandle(kanal, (e, ...args) => {
    if (!geprueft(e, kanal)) throw new Error('Unbekannter Absender.')
    return fn(e, ...args)
  })

const echtOn = ipcMain.on.bind(ipcMain)
ipcMain.on = ((kanal: string, fn: (e: IpcMainEvent, ...args: any[]) => void) =>
  echtOn(kanal, (e: IpcMainEvent, ...args: any[]) => {
    if (!geprueft(e, kanal)) {
      e.returnValue = null
      return
    }
    fn(e, ...args)
  })) as typeof ipcMain.on
