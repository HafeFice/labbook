// Knopf „Rückmeldung“ unten links (Wunsch vom 03.11.2026, nur für die Testphase): ein Bild vom Fenster, wie es
// gerade aussieht (mit NMR oder LC-MS unten), eigene Bildschirmfotos (Strg+V oder hineingezogen), dazu ein paar Sätze
// und was offen war; abgelegt im geteilten Ordner Rückmeldungen neben den Updates (rueckmeldungDaten.ts). Den Knopf
// gibt es nur, wenn dieser Ordner da ist und die Updates nicht aus dem eigenen Laborbuch kommen (aktualisierungDaten.ts).
import { app, desktopCapturer, screen, type BrowserWindow, type IpcMain, type NativeImage } from 'electron'
import { existsSync } from 'node:fs'
import { release } from 'node:os'
import { alleUpdateOrte, rueckmeldungOrdner } from './aktualisierungDaten.ts'
import { andockStand } from './andock.ts'
import { personAus } from './laborbuch.ts'
import { legeRueckmeldungAb, RUECKMELDUNG_BILDER_MAX, RUECKMELDUNG_MAX } from './rueckmeldungDaten.ts'
import { sprache, t } from '../shared/sprache.ts'

// so, wie das Fenster auf dem Bildschirm aussieht, also mit den angedockten Ansichten; sonst nur die Oberfläche
async function fensterBild(w: BrowserWindow): Promise<NativeImage | null> {
  try {
    const b = w.getBounds()
    const f = screen.getDisplayMatching(b).scaleFactor
    const id = w.getMediaSourceId()
    const quellen = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: Math.round(b.width * f), height: Math.round(b.height * f) }, fetchWindowIcons: false })
    const q = quellen.find((x) => x.id === id)
    if (q && !q.thumbnail.isEmpty()) return q.thumbnail
  } catch {
    /* dann eben nur die Oberfläche */
  }
  try {
    return await w.webContents.capturePage()
  } catch {
    return null
  }
}

export function registriereRueckmeldung(ipcMain: IpcMain, vault: string | null, fenster: () => BrowserWindow | null): void {
  const ordner = () => rueckmeldungOrdner(vault, alleUpdateOrte(vault), existsSync)
  const vomFenster = (sender: Electron.WebContents) => {
    const w = fenster()
    return w && !w.isDestroyed() && sender === w.webContents ? w : null
  }
  let bild: NativeImage | null = null

  ipcMain.handle('rueckmeldung:moeglich', () => !!ordner())

  // Bild aufnehmen, bevor das Fenster für die Rückmeldung aufgeht; zurück geht nur eine kleine Vorschau
  ipcMain.handle('rueckmeldung:bild', async (e) => {
    const w = vomFenster(e.sender)
    if (!w) return null
    bild = await fensterBild(w)
    if (!bild || bild.isEmpty()) return null
    return bild.resize({ width: Math.min(560, bild.getSize().width) }).toDataURL()
  })

  ipcMain.handle('rueckmeldung:senden', (e, x: unknown) => {
    const w = vomFenster(e.sender)
    if (!w) return { fehler: t('Nicht erlaubt.') }
    const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const text = typeof r.text === 'string' ? r.text : ''
    const mitBild = r.mitBild === true && !!bild && !bild.isEmpty()
    const eintrag = typeof r.eintrag === 'string' && r.eintrag.length <= 80 ? r.eintrag : null
    // eigene Bilder kommen als Bytes; ob es Bilder sind, prüft legeRueckmeldungAb am Dateianfang
    const roh = Array.isArray(r.bilder) ? r.bilder : []
    if (roh.length > RUECKMELDUNG_BILDER_MAX) return { fehler: t('Höchstens {n} Bilder.', { n: RUECKMELDUNG_BILDER_MAX }) }
    const bilder = roh.filter((b): b is Uint8Array => b instanceof Uint8Array)
    if (bilder.length !== roh.length) return { fehler: t('Nicht erlaubt.') }
    if (!text.trim() && !mitBild && !bilder.length) return { fehler: t('Schreib kurz, was dir aufgefallen ist, oder schick das Bild mit.') }
    if (text.length > RUECKMELDUNG_MAX) return { fehler: t('Der Text ist zu lang.') }
    const ziel = ordner()
    if (!ziel) return { fehler: t('Den Ordner für Rückmeldungen gibt es nicht mehr.') }
    const s = andockStand()
    const [breite, hoehe] = w.getContentSize()
    try {
      const name = legeRueckmeldungAb(ziel, text, mitBild ? bild!.toPNG() : null, {
        version: app.getVersion(),
        person: vault ? personAus(vault) : null,
        eintrag,
        ansicht: s.teile.map((x) => `${x.art === 'lcms' ? 'LC-MS' : 'NMR'} ${x.titel}${x.id === s.aktiv ? (s.gross ? ' (sichtbar, ganze App)' : ' (sichtbar)') : ''}`),
        fenster: `${breite} × ${hoehe}, Zoom ${Math.round(w.webContents.getZoomFactor() * 100)} %`,
        sprache: sprache(),
        system: `Windows ${release()}`
      }, new Date(), bilder)
      bild = null
      return { name }
    } catch (err) {
      return { fehler: t('Die Rückmeldung ließ sich nicht ablegen: {fehler}', { fehler: err instanceof Error ? err.message : String(err) }) }
    }
  })
}
