// Sicherung in der App: Ort, täglicher Lauf beim Start, IPC für Einrichtung und Seitenleiste (sicherung.ts macht die
// Arbeit). Entscheidung vom 08.11.2026: täglich beim Start, lokal außerhalb der Nextcloud, externe Platte als
// Option, Wiederherstellen je Eintrag mit Rückfrage, Stand in der Einrichtung.
import { app, dialog, shell, type BrowserWindow, type IpcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { SicherungStand } from '../shared/typen'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen'
import { t } from '../shared/sprache'
import { externerOrtFehler, fassungenVon, heuteText, laborbuchSchluessel, plattenMarke, sichere, sicherungsStand, setzePlattenMarke, stelleWiederHer, type SicherungsErgebnis } from './sicherung'

// Testläufe (LABORBUCH_VAULT) sichern ins Profil der App, nie in den Ordner des echten Laborbuchs, und nie auf die
// externe Platte; der tägliche Lauf startet dort nur mit LABORBUCH_SICHERUNG=1
export const testlauf = () => !!process.env.LABORBUCH_VAULT || process.env.LABORBUCH_PROBE === '1'
const lokalWurzel = () => (testlauf() ? join(app.getPath('userData'), 'Sicherungen') : join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Laborbuch'))
const basisLokal = (vault: string) => (testlauf() ? join(lokalWurzel(), laborbuchSchluessel(vault)) : join(lokalWurzel(), 'Sicherungen', laborbuchSchluessel(vault)))
const basisExtern = (vault: string, platte: string) => join(platte, 'Laborbuch-Sicherungen', laborbuchSchluessel(vault))
export const automatischErlaubt = () => !testlauf() || process.env.LABORBUCH_SICHERUNG === '1'

let lauf: Promise<void> | null = null
let fehler: string[] = []
let hinweise: string[] = []
let hinweiseBis = 0 // Hinweise gelten 15 Minuten nach dem Lauf (z. B. „eine andere Sicherung läuft gerade“)

function fehlerAus(wo: string, r: SicherungsErgebnis): string[] {
  const aus: string[] = []
  if (r.fehler) aus.push(`${wo}${r.fehler}`)
  const p = r.protokoll?.fehler ?? []
  if (p.length) aus.push(`${wo}${t('{n} Dateien oder Ordner nicht gesichert, z. B. {erste}', { n: p.length, erste: p[0] })}`)
  for (const f of r.aufraeumFehler ?? []) aus.push(`${wo}${f}`)
  return aus
}

// erneut: ein weiterer Stand, auch wenn es heute schon einen gibt (Knopf „Jetzt sichern“). Läuft schon ein Lauf, wird
// auf ihn gewartet; mit erneut kommt danach noch ein eigener Lauf (sonst ginge der Wunsch nach einem neuen Stand verloren)
export function sichereJetzt(vault: string, erneut = false): Promise<void> {
  if (lauf) return erneut ? lauf.then(() => sichereJetzt(vault, true)) : lauf
  lauf = (async () => {
    fehler = []
    hinweise = []
    const tag = heuteText()
    // lokal und extern getrennt: scheitert das eine, läuft das andere trotzdem
    try {
      const r = await sichere(vault, basisLokal(vault), tag, { erneut, aufraeumen: true })
      if (r.belegt) hinweise.push(t('Eine andere Sicherung läuft gerade (zweites App-Fenster?).'))
      hinweise.push(...(r.hinweise ?? []))
      fehler.push(...fehlerAus('', r))
    } catch (e) {
      fehler.push((e as Error).message)
    }
    const { sicherungExtern: platte, sicherungExternId: id } = leseEinstellungen()
    if (platte && !testlauf() && existsSync(platte)) {
      const ortFehler = externerOrtFehler(platte, vault, lokalWurzel())
      const marke = await plattenMarke(platte)
      if (ortFehler) fehler.push(t('Externe Platte: {fehler}', { fehler: ortFehler }))
      else if (!id || marke !== id) fehler.push(t('Unter {platte} steckt eine andere Platte oder der Sicherungsordner fehlt; die zweite Sicherung wurde übersprungen. Bitte die Platte in der Einrichtung neu wählen.', { platte }))
      else
        try {
          const r = await sichere(vault, basisExtern(vault, platte), tag, { erneut, aufraeumen: true })
          const vorn = t('Externe Platte: {fehler}', { fehler: '' })
          if (r.belegt) fehler.push(vorn + t('Eine andere Sicherung läuft gerade (zweites App-Fenster?).'))
          hinweise.push(...(r.hinweise ?? []).map((h) => vorn + h))
          fehler.push(...fehlerAus(vorn, r))
        } catch (e) {
          fehler.push(t('Externe Platte: {fehler}', { fehler: (e as Error).message }))
        }
    }
  })().finally(() => {
    lauf = null
    hinweiseBis = Date.now() + 15 * 60_000
  })
  return lauf
}

export async function sicherungStand(vault: string | null, vaultJetzt: () => string | null): Promise<SicherungStand> {
  const neustart = vaultJetzt() !== vault
  const meldung = fehler.join(' ') || null
  const hinweis = (Date.now() < hinweiseBis ? hinweise.join(' ') : '') || null
  if (!vault) return { lokal: null, extern: null, laeuft: !!lauf, fehler: meldung, hinweise: hinweis, neustart }
  const platte = leseEinstellungen().sicherungExtern ?? null
  const da = !!platte && existsSync(platte)
  return {
    lokal: await sicherungsStand(basisLokal(vault)),
    extern: platte ? { platte, da, ...(da ? await sicherungsStand(basisExtern(vault, platte)) : { ordner: basisExtern(vault, platte), staende: [], letzter: null }) } : null,
    laeuft: !!lauf,
    fehler: meldung,
    hinweise: hinweis,
    neustart
  }
}

export function registriereSicherung(ipcMain: IpcMain, vault: string | null, vaultJetzt: () => string | null, fenster: () => BrowserWindow | null, geaendert: (ordner: string) => void): void {
  const stand = () => sicherungStand(vault, vaultJetzt)
  ipcMain.handle('sicherung:stand', stand)
  ipcMain.handle('sicherung:fassungen', (_e, ordner: unknown) => (vault && typeof ordner === 'string' ? fassungenVon(vault, basisLokal(vault), ordner) : []))
  ipcMain.handle('sicherung:wiederherstellen', async (_e, ordner: unknown, tag: unknown, sha: unknown) => {
    if (!vault || typeof ordner !== 'string' || typeof tag !== 'string') return { fehler: t('Ungültige Anfrage.') }
    const r = await stelleWiederHer(vault, basisLokal(vault), tag, ordner, new Date(), typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha) ? sha : undefined)
    if (!('fehler' in r)) geaendert(ordner)
    return r
  })
  ipcMain.handle('sicherung:jetzt', async () => {
    if (!vault) return { ...(await stand()), fehler: t('Ohne Laborbuch gibt es nichts zu sichern.') }
    if (vaultJetzt() !== vault) return { ...(await stand()), fehler: t('Das Laborbuch wurde gewechselt; die Sicherung gilt nach dem Neustart.') }
    await sichereJetzt(vault, true)
    return stand()
  })
  ipcMain.handle('sicherung:oeffnen', async () => {
    if (vault && existsSync(basisLokal(vault))) await shell.openPath(basisLokal(vault))
  })
  ipcMain.handle('sicherung:externWaehlen', async () => {
    // Testläufe schreiben weder eine Marke auf eine Platte noch die Einstellungen der echten App
    if (testlauf()) return { stand: await stand(), fehler: t('Im Testlauf (LABORBUCH_VAULT) gibt es keine externe Platte.') }
    const w = fenster()
    const optionen = { properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[], title: t('Ordner für die zweite Sicherung (externe Platte)') }
    const r = w ? await dialog.showOpenDialog(w, optionen) : await dialog.showOpenDialog(optionen)
    if (r.canceled || !r.filePaths[0]) return { stand: await stand() }
    const ordner = r.filePaths[0]
    const ortFehler = externerOrtFehler(ordner, vaultJetzt() ?? vault, lokalWurzel())
    if (ortFehler) return { stand: await stand(), fehler: ortFehler }
    try {
      // eine Marke auf der Platte: gesichert wird nur dorthin, wo diese Marke liegt (nicht auf eine fremde Platte, die
      // später denselben Laufwerksbuchstaben bekommt)
      const id = await setzePlattenMarke(ordner)
      schreibeEinstellungen({ sicherungExtern: ordner, sicherungExternId: id })
    } catch (e) {
      return { stand: await stand(), fehler: (e as Error).message }
    }
    if (vault && vaultJetzt() === vault && !testlauf()) void sichereJetzt(vault)
    return { stand: await stand() }
  })
  ipcMain.handle('sicherung:externEntfernen', async () => {
    if (testlauf()) return stand()
    schreibeEinstellungen({ sicherungExtern: undefined, sicherungExternId: undefined })
    return stand()
  })
}
