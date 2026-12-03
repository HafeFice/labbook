// Größe der ganzen Oberfläche (Rückmeldung vom 09.11.2026: „Und die Proportionen bitte anpassen. Wie im Bild zuvor gezeigt,
// scheint das Scaling etwas zu klein zu sein.“ Sein großer Bildschirm läuft mit 100 % Skalierung von Windows, der
// Laptop mit 125 %; dort wirkte alles klein). Zoom der Seite je Rechner, vorgegeben 110 %, Strg+Plus/Minus/0 wie im
// Browser; die Kopfleiste wächst mit, deshalb auch die Höhe der Fensterknöpfe von Windows (titleBarOverlay).
import type { BrowserWindow } from 'electron'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen.ts'

import { ZOOM_STUFEN, ZOOM_VORGABE } from './zoomTasten.ts'

export { ZOOM_STUFEN, ZOOM_VORGABE, zoomTaste } from './zoomTasten.ts'
const KOPF_HOEHE = 38 // wie .kopfleiste in styles.css

export function aktuellerZoom(): number {
  return leseEinstellungen().zoom ?? ZOOM_VORGABE
}

export function wendeZoomAn(win: BrowserWindow, f = aktuellerZoom()): void {
  if (win.isDestroyed()) return
  win.webContents.setZoomFactor(f)
  try {
    win.setTitleBarOverlay({ color: '#f3f4f6', symbolColor: '#4f5761', height: Math.round(KOPF_HOEHE * f) })
  } catch {
    /* ohne eigene Kopfleiste (anderes System) */
  }
}

export function setzeZoom(win: BrowserWindow, f: number): number {
  const z = Math.min(ZOOM_STUFEN[ZOOM_STUFEN.length - 1], Math.max(ZOOM_STUFEN[0], Math.round(f * 100) / 100))
  schreibeEinstellungen({ zoom: z })
  wendeZoomAn(win, z)
  win.webContents.send('fenster:zoom', z)
  return z
}

// eine Stufe größer (+1) oder kleiner (-1), 0: zurück auf die Vorgabe
export function zoomSchritt(win: BrowserWindow, richtung: -1 | 0 | 1): number {
  if (richtung === 0) return setzeZoom(win, ZOOM_VORGABE)
  const jetzt = aktuellerZoom()
  const naechste = richtung > 0 ? ZOOM_STUFEN.find((s) => s > jetzt + 0.001) : [...ZOOM_STUFEN].reverse().find((s) => s < jetzt - 0.001)
  return setzeZoom(win, naechste ?? jetzt)
}
