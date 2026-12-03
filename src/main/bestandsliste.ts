// Bestandsliste in der Einrichtung zuordnen (seit 0.98.0; Prüfung vom 16.11.2026: „nur noch eine Excel-Liste wählen und
// Spalten zuordnen“): Datei wählen (.xlsx oder .csv), die ersten Zeilen und einen Vorschlag für Kopfzeile und Spalten
// ansehen, an einer Probe prüfen, als feste Zuordnung speichern (Einstellung kataster, dieselbe wie aus der Einrichtung
// mit Claude). Gelesen werden nur Dateien, die hier gewählt wurden oder die die Einrichtung schon als Bestandsliste
// zeigt; die App schreibt nie in eine Liste.
import { BrowserWindow, dialog, type IpcMain } from 'electron'
import { resolve } from 'node:path'
import type { BestandsAnsicht, BestandsProbe, EinrichtungStand } from '../shared/typen'
import { katasterNachZuordnung, leseTabelle, pruefeKatasterZuordnung, quelleVon, zuordnungVorschlag, type KatasterZuordnung } from './kataster.ts'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen.ts'
import { t } from '../shared/sprache.ts'

const VORSCHAU_ZEILEN = 40
const VORSCHAU_SPALTEN = 40
const norm = (p: string) => resolve(p).replace(/\\/g, '/').toLowerCase()

export function registriereBestandsliste(ipcMain: IpcMain, fenster: () => BrowserWindow | null, stand: () => EinrichtungStand): void {
  const gewaehlt = new Set<string>()
  const erlaubt = (datei: unknown): datei is string => {
    if (typeof datei !== 'string' || !/\.(xlsx|csv)$/i.test(datei)) return false
    const k = norm(datei)
    return gewaehlt.has(k) || (stand().kataster.dateien ?? []).some((d) => norm(d) === k)
  }
  // neue Zuordnung gilt sofort: Stoffvorschläge laden beim nächsten Öffnen einer Tabelle neu (stoffe.ts)
  const geaendert = () => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('einrichtung:geaendert')
  }

  ipcMain.handle('einrichtung:bestandWaehlen', async () => {
    const w = fenster()
    const optionen = {
      title: t('Bestandsliste wählen'),
      properties: ['openFile' as const],
      filters: [{ name: t('Excel- oder CSV-Liste'), extensions: ['xlsx', 'csv'] }]
    }
    const r = w ? await dialog.showOpenDialog(w, optionen) : await dialog.showOpenDialog(optionen)
    if (r.canceled || !r.filePaths[0]) return { abgebrochen: true }
    const datei = resolve(r.filePaths[0])
    if (!/\.(xlsx|csv)$/i.test(datei)) return { fehler: t('Bitte eine .xlsx- oder .csv-Datei wählen; ältere .xls-Dateien in Excel als .xlsx speichern.') }
    gewaehlt.add(norm(datei))
    return { datei }
  })

  ipcMain.handle('einrichtung:bestandAnsehen', (_e, datei: unknown): BestandsAnsicht | { fehler: string } => {
    if (!erlaubt(datei)) return { fehler: t('Diese Datei wurde hier nicht gewählt.') }
    try {
      const blaetter = leseTabelle(datei)
      const fest = (leseEinstellungen().kataster ?? []).find((z) => norm(z.datei) === norm(datei))
      return {
        datei,
        blaetter: blaetter.map((b) => ({
          blatt: b.blatt,
          anzahl: b.zeilen.length,
          zeilen: b.zeilen.slice(0, VORSCHAU_ZEILEN).map((z) => z.slice(0, VORSCHAU_SPALTEN).map((x) => (x.length > 80 ? x.slice(0, 79) + '…' : x)))
        })),
        vorschlag: fest ? { ...fest, datei } : zuordnungVorschlag(blaetter, datei),
        gespeichert: !!fest,
        quelle: fest?.quelle ?? quelleVon(datei) ?? ''
      }
    } catch (x) {
      return { fehler: t('Die Liste ließ sich nicht lesen ({grund}).', { grund: x instanceof Error ? x.message : String(x) }) }
    }
  })

  const pruefe = (roh: unknown): { z: KatasterZuordnung } | { fehler: string } => {
    const z = pruefeKatasterZuordnung([roh])[0]
    if (!z) return { fehler: t('Bitte die Spalte mit dem Namen der Stoffe wählen.') }
    if (!erlaubt(z.datei)) return { fehler: t('Diese Datei wurde hier nicht gewählt.') }
    return { z }
  }

  ipcMain.handle('einrichtung:bestandProbe', (_e, roh: unknown): BestandsProbe | { fehler: string } => {
    const p = pruefe(roh)
    if ('fehler' in p) return p
    try {
      const stoffe = katasterNachZuordnung(leseTabelle(p.z.datei), p.z)
      return { anzahl: stoffe.length, beispiele: stoffe.slice(0, 6) }
    } catch (x) {
      return { fehler: t('Die Liste ließ sich nicht lesen ({grund}).', { grund: x instanceof Error ? x.message : String(x) }) }
    }
  })

  ipcMain.handle('einrichtung:bestandSpeichern', (_e, roh: unknown): EinrichtungStand | { fehler: string } => {
    const p = pruefe(roh)
    if ('fehler' in p) return p
    const bisher = (leseEinstellungen().kataster ?? []).filter((x) => norm(x.datei) !== norm(p.z.datei))
    if (bisher.length >= 20) return { fehler: t('Es sind schon 20 Listen zugeordnet; bitte erst eine entfernen.') }
    schreibeEinstellungen({ kataster: [...bisher, p.z] })
    geaendert()
    return stand()
  })

  ipcMain.handle('einrichtung:bestandEntfernen', (_e, datei: unknown): EinrichtungStand => {
    if (typeof datei === 'string') {
      const rest = (leseEinstellungen().kataster ?? []).filter((x) => norm(x.datei) !== norm(datei))
      schreibeEinstellungen({ kataster: rest.length ? rest : undefined })
      geaendert()
    }
    return stand()
  })
}
