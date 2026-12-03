// Laborbuch NMR im eigenen Fenster (Wunsch vom 25.10.2026: eine eigene NMR-App statt MestReNova, die Ansicht im
// Eintrag fällt weg). Das Fenster bekommt die eine Messung, mit der es geöffnet wurde, und zum Überlagern weitere
// NMR-Messungen: die desselben Eintrags, die in anderen Reitern offenen und, seit 17.11.2026 (Wunsch: „jedes
// beliebige NMR, auch von einem anderen Laborbucheintrag“), jede aus den NMR-Ordnern der Rohdaten, die es über die
// Suche gezeigt bekommen hat. Es liest die Rohdaten, schreibt nie in NMR\. Gespeichert wird
// die Auswertung im Eintrag (Dateien\<Messung>.nmr.json); "In den Eintrag" legt das Bild in den Kasten Bilder und
// hängt den Bericht an die Beschreibung.
import { BrowserWindow, ClipboardItem, clipboard, dialog, nativeImage, type IpcMain } from 'electron'
import { existsSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { beschreibungAus } from '../shared/beschreibung.ts'
import { auswertungsName } from '../shared/nmr/auswertung.ts'
import { normPfad } from '../shared/rohdaten.ts'
import { appName, t } from '../shared/sprache.ts'
import { nmrRohpaket, rohdatenOrte, sucheNmrMessungen, sucheRohdaten } from './rohdaten.ts'
import { ladeProjekte } from './laborbuch.ts'
import type { Schreibzugriff } from './schreibzugriff.ts'
import { andocken, fensterVon, zeigeAngedockt } from './andock.ts'
import { oberflaechenAdresse } from './oberflaecheAdresse.ts'

// erlaubt: Messungen, die das Fenster außer der eigenen lesen darf (über die Suche gezeigt, in einem anderen Reiter
// offen oder in der gespeicherten Auswertung als überlagert gemerkt)
type Kontext = { pfad: string; ordner: string | null; experiment: string; weitere: string[]; erlaubt: Set<string> }
const kontexte = new Map<number, Kontext>()
let quellen: { vault: () => string | null; schreiben: () => Schreibzugriff | null } | null = null

export function oeffneNmr(pfad: string, ordner: string | null, experiment = ''): { fehler: string } | null {
  if (!quellen?.vault()) return { fehler: t('Kein Laborbuch gefunden.') }
  // dieselbe Messung ist schon offen: das Fenster nach vorne holen statt ein zweites zu öffnen
  for (const [id, k] of kontexte) {
    if (k.pfad !== normPfad(pfad) || k.ordner !== ordner) continue
    if (zeigeAngedockt(id)) return null
    const offen = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.id === id)
    if (!offen) continue
    if (offen.isMinimized()) offen.restore()
    offen.focus()
    return null
  }
  // unten im Hauptfenster (andock.ts, seit 03.11.2026); ohne Hauptfenster wie früher ein eigenes Fenster
  const titel = `${appName()} NMR · ${pfad.split('/').pop()}`
  const einstellungen = { preload: join(__dirname, '../preload/nmr.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  let wc = andocken('nmr', titel, (pfad.split('/').pop() ?? pfad).replace(/(\.zip)+$/i, ''), einstellungen, '#F4F6F9')
  if (!wc) {
    const win = new BrowserWindow({
      width: 1500,
      height: 950,
      minWidth: 1000,
      minHeight: 640,
      title: titel,
      autoHideMenuBar: true,
      backgroundColor: '#F4F6F9',
      ...(existsSync(join(__dirname, '../../build/icon.png')) ? { icon: join(__dirname, '../../build/icon.png') } : {}),
      webPreferences: einstellungen
    })
    win.on('page-title-updated', (e) => e.preventDefault())
    wc = win.webContents
  }
  const inhalt = wc
  const id = inhalt.id
  kontexte.set(id, { pfad: normPfad(pfad), ordner, experiment, weitere: [], erlaubt: new Set() })
  inhalt.on('destroyed', () => kontexte.delete(id))
  inhalt.setWindowOpenHandler(() => ({ action: 'deny' }))
  inhalt.on('will-navigate', (e, url) => url !== inhalt.getURL() && e.preventDefault())
  if (process.env['ELECTRON_RENDERER_URL']) void inhalt.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/nmr.html`)
  else void inhalt.loadURL(oberflaechenAdresse('nmr.html'))
  return null
}

export function registriereNmr(ipcMain: IpcMain, q: { vault: () => string | null; schreiben: () => Schreibzugriff | null }): void {
  quellen = q
  const kontext = (id: number) => kontexte.get(id) ?? null
  const orte = () => {
    const v = q.vault()
    return v ? rohdatenOrte(v) : null
  }
  const paketMitAuswertung = async (k: Kontext, pfad: string, experiment: string) => {
    const o = orte()
    if (!o) return { fehler: t('Kein Laborbuch gefunden.') }
    const p = nmrRohpaket(o, pfad, experiment)
    if ('fehler' in p) return p
    const name = auswertungsName(p.pfad, p.experiment)
    const a = k.ordner ? await q.schreiben()?.leseNmrAuswertung(k.ordner, name) : null
    return { paket: p, name, auswertung: a ?? null }
  }

  // Messung des Fensters (oder ein anderes Experiment derselben Messung), dazu der Eintrag und die gespeicherte Auswertung
  ipcMain.handle('nmr:laden', async (e, experiment: unknown) => {
    const k = kontext(e.sender.id)
    if (!k) return { fehler: t('Unbekanntes Fenster.') }
    if (typeof experiment === 'string') k.experiment = experiment
    const r = await paketMitAuswertung(k, k.pfad, k.experiment)
    if ('fehler' in r) return r
    k.experiment = r.paket.experiment
    // gemerkte überlagerte Spektren darf das Fenster wieder lesen (auch die aus anderen Einträgen)
    const gemerkt = (r.auswertung?.daten as { ueberlagert?: unknown } | null)?.ueberlagert
    if (Array.isArray(gemerkt)) for (const u of gemerkt) if (u && typeof u === 'object' && typeof (u as { pfad?: unknown }).pfad === 'string') k.erlaubt.add(normPfad((u as { pfad: string }).pfad))
    const eintrag = k.ordner ? await q.schreiben()?.lade(k.ordner) : null
    // Farbe des Projekts für die Marke mit der Nummer in der Kopfzeile (Wunsch vom 17.11.2026)
    const v = q.vault()
    const projekt = eintrag ? String(eintrag.felder.projekt ?? '') : ''
    const farbe = v && projekt ? (ladeProjekte(v).find((p) => p.name === projekt)?.farbe ?? null) : null
    return { ...r, ordner: k.ordner, nr: eintrag ? String(eintrag.felder.nr ?? eintrag.ordner) : null, titel: eintrag ? String(eintrag.felder.titel ?? '') : '', farbe }
  })

  // weitere NMR-Messungen desselben Eintrags (zum Überlagern), gefunden wie unter Daten
  ipcMain.handle('nmr:weitere', async (e) => {
    const k = kontext(e.sender.id)
    const o = orte()
    if (!k || !o || !k.ordner) return []
    const eintrag = await q.schreiben()?.lade(k.ordner)
    const nr = eintrag ? String(eintrag.felder.nr ?? eintrag.ordner) : k.ordner
    const frueher = eintrag && Array.isArray(eintrag.felder.nr_frueher) ? eintrag.felder.nr_frueher.map(String) : []
    const funde = sucheRohdaten(o, [nr, ...frueher]).funde.filter((f) => /nmr/i.test(f.ordner))
    k.weitere = funde.map((f) => f.pfad).filter((p) => p !== k.pfad)
    return k.weitere.map((p) => ({ pfad: p, name: p.split('/').pop() }))
  })
  ipcMain.handle('nmr:fremd', async (e, pfad: unknown, experiment: unknown) => {
    const k = kontext(e.sender.id)
    if (!k || typeof pfad !== 'string' || (pfad !== k.pfad && !k.weitere.includes(pfad) && !k.erlaubt.has(pfad))) return { fehler: t('Diese Messung wurde dem Fenster nicht gezeigt.') }
    const o = orte()
    if (!o) return { fehler: t('Kein Laborbuch gefunden.') }
    return nmrRohpaket(o, pfad, typeof experiment === 'string' ? experiment : '')
  })

  // Suche über alle NMR-Messungen der Rohdaten (sucheNmrMessungen in rohdaten.ts), ohne die eigene Messung. Was
  // gefunden wurde, darf das Fenster danach lesen.
  ipcMain.handle('nmr:suche', async (e, text: unknown) => {
    const k = kontext(e.sender.id)
    const o = orte()
    if (!k || !o) return []
    const aus = sucheNmrMessungen(o, text).filter((x) => x.pfad !== k.pfad)
    for (const x of aus) k.erlaubt.add(x.pfad)
    return aus
  })
  // Messungen, die gerade in anderen Reitern oder Fenstern von Laborbuch NMR offen sind (Rechtsklick auf einen Reiter:
  // „Hier überlagern“); id ist die Nummer des Reiters wie im Stand des Andockens
  ipcMain.handle('nmr:offene', async (e) => {
    const k = kontext(e.sender.id)
    if (!k) return []
    const aus: { id: number; pfad: string; experiment: string; name: string }[] = []
    for (const [id, x] of kontexte) {
      if (id === e.sender.id || x.pfad === k.pfad) continue
      k.erlaubt.add(x.pfad)
      aus.push({ id, pfad: x.pfad, experiment: x.experiment, name: x.pfad.split('/').pop() ?? x.pfad })
    }
    return aus
  })

  ipcMain.handle('nmr:speichern', async (e, daten: unknown, stempel: unknown) => {
    const k = kontext(e.sender.id)
    const s = q.schreiben()
    if (!k || !s) return { fehler: t('Kein Laborbuch gefunden.') }
    if (!k.ordner) return { fehler: t('Die Messung gehört zu keinem Eintrag; gespeichert wird nur im Eintrag.') }
    return s.speichereNmrAuswertung(k.ordner, auswertungsName(k.pfad, k.experiment), daten, stempel)
  })

  // In den Eintrag: Bild nach Dateien\ (erscheint im Kasten Bilder), Bericht an die Beschreibung
  ipcMain.handle('nmr:inEintrag', async (e, z: unknown) => {
    const k = kontext(e.sender.id)
    const s = q.schreiben()
    if (!k || !s || !k.ordner) return { fehler: t('Die Messung gehört zu keinem Eintrag.') }
    const { png, bericht } = (z ?? {}) as { png?: unknown; bericht?: unknown }
    const teile: string[] = []
    if (png instanceof Uint8Array) {
      const name = auswertungsName(k.pfad, k.experiment).replace(/\.nmr\.json$/, '_NMR.png')
      const r = await s.legeDateiAb(k.ordner, name, png)
      if ('fehler' in r) return r
      teile.push(t('Bild {name} im Kasten Bilder', { name: r.pfad.split('/').pop() ?? '' }))
    }
    if (typeof bericht === 'string' && bericht.trim()) {
      const ein = await s.lade(k.ordner)
      if (!ein) return { fehler: t('Den Eintrag gibt es nicht mehr.') }
      const alt = beschreibungAus(ein.text)
      const r = await s.speichereBeschreibung(k.ordner, ein.stempel, alt, alt.trim() ? `${alt.trimEnd()}\n\n${bericht.trim()}` : bericht.trim())
      if (!r.ok) return { fehler: 'fehler' in r ? r.fehler : t('Die Beschreibung wurde gerade anderswo geändert. Bitte noch einmal.') }
      teile.push(t('Bericht an die Beschreibung angehängt'))
    }
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed() && w.webContents.id !== e.sender.id) w.webContents.send('laborbuch:geaendert', k.ordner)
    return { ok: teile.join(', ') }
  })

  ipcMain.handle('nmr:bildKopieren', async (_e, daten: unknown) => {
    if (!(daten instanceof Uint8Array) || nativeImage.createFromBuffer(Buffer.from(daten)).isEmpty()) return { fehler: t('Das Bild ließ sich nicht lesen.') }
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(daten)], { type: 'image/png' }) })])
      return null
    } catch (x) {
      return { fehler: t('Kopieren ging nicht: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
    }
  })
  ipcMain.handle('nmr:textKopieren', async (_e, text: unknown) => {
    if (typeof text !== 'string' || text.length > 200000) return { fehler: t('Ungültiger Text.') }
    try {
      // Text mit der Funktion für Text (bis 17.11.2026 als ClipboardItem mit text/plain; Rückmeldung: „Bericht kopieren
      // macht zurzeit nichts“. Ob es an dieser Stelle lag, ist nicht geprüft: getestet wird nicht mit der echten
      // Zwischenablage, sie gehört dem, der gerade am Rechner arbeitet)
      await clipboard.writeText(text)
      return null
    } catch (x) {
      return { fehler: t('Kopieren ging nicht: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
    }
  })
  // Export als Datei, Ort wählt der Nutzer
  ipcMain.handle('nmr:speichernUnter', async (e, daten: unknown, vorschlag: unknown) => {
    const win = fensterVon(e.sender)
    if (!win || !(daten instanceof Uint8Array || typeof daten === 'string') || typeof vorschlag !== 'string') return { fehler: t('Ungültige Anfrage.') }
    const endung = (vorschlag.split('.').pop() ?? '').toLowerCase()
    const filter = { png: t('PNG-Bild'), svg: t('SVG-Grafik'), csv: t('Tabelle (CSV)'), txt: t('Text') }[endung]
    if (!filter) return { fehler: t('Unbekanntes Format.') }
    // Zum Testen ohne Dialog wie beim PowerPoint-Export: nur mit markiertem Testordner und LABORBUCH_PPT_ZIEL (ein Ordner)
    const v = quellen?.vault()
    const testZiel = process.env.LABORBUCH_PPT_ZIEL && process.env.LABORBUCH_VAULT && v && existsSync(join(v, '.laborbuch-testvault')) ? process.env.LABORBUCH_PPT_ZIEL : null
    if (testZiel) {
      const pfad = join(testZiel, basename(vorschlag).replace(/[\\/:*?"<>|]/g, '_'))
      writeFileSync(pfad, typeof daten === 'string' ? daten : Buffer.from(daten))
      return { pfad }
    }
    const r = await dialog.showSaveDialog(win, { title: t('Exportieren'), defaultPath: vorschlag.replace(/[\\/:*?"<>|]/g, '_'), filters: [{ name: filter, extensions: [endung] }] })
    if (r.canceled || !r.filePath) return null
    writeFileSync(r.filePath, typeof daten === 'string' ? daten : Buffer.from(daten))
    return { pfad: r.filePath }
  })
}
