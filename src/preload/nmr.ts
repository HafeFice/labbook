// Preload für Laborbuch NMR: nur die Funktionen dieses Fensters (Messung laden, Auswertung speichern, in den Eintrag,
// kopieren, exportieren)
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('laborbuchNmr', {
  sprache: ipcRenderer.sendSync('app:sprache') === 'en' ? 'en' : 'de',
  laden: (experiment?: string) => ipcRenderer.invoke('nmr:laden', experiment),
  weitere: () => ipcRenderer.invoke('nmr:weitere'),
  fremd: (pfad: string, experiment?: string) => ipcRenderer.invoke('nmr:fremd', pfad, experiment),
  suche: (text: string) => ipcRenderer.invoke('nmr:suche', text),
  offene: () => ipcRenderer.invoke('nmr:offene'),
  speichern: (daten: unknown, stempel: unknown) => ipcRenderer.invoke('nmr:speichern', daten, stempel),
  inEintrag: (z: { png?: Uint8Array; bericht?: string }) => ipcRenderer.invoke('nmr:inEintrag', z),
  bildKopieren: (png: Uint8Array) => ipcRenderer.invoke('nmr:bildKopieren', png),
  textKopieren: (text: string) => ipcRenderer.invoke('nmr:textKopieren', text),
  speichernUnter: (daten: Uint8Array | string, vorschlag: string) => ipcRenderer.invoke('nmr:speichernUnter', daten, vorschlag),
  // unten im Hauptfenster: Reiter und Fensterknöpfe in der Kopfzeile (main/andock.ts)
  andock: {
    stand: () => ipcRenderer.invoke('andock:stand'),
    bei: (fn: (s: unknown) => void) => {
      const h = (_e: unknown, s: unknown) => fn(s)
      ipcRenderer.on('andock:stand', h)
      return () => void ipcRenderer.removeListener('andock:stand', h)
    },
    waehlen: (id: number) => ipcRenderer.send('andock:waehlen', id),
    schliessen: (id: number) => ipcRenderer.send('andock:schliessen', id),
    loesen: (id: number) => ipcRenderer.send('andock:loesen', id),
    gross: (ja: boolean) => ipcRenderer.send('andock:gross', ja),
    klein: (ja: boolean) => ipcRenderer.send('andock:klein', ja)
  }
})
