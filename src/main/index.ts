// zuerst: Prüfung der Absender aller Aufrufe (absender.ts), bevor ein Kanal eingerichtet wird
import './absender.ts'
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, nativeImage, net, protocol, session, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findeVaultMitQuelle, fuerLaborbuch, gueltigerOrdner, ladeListe, ladeProjekte, ladeWegNamen, sichererPfad, stoffeAusEintraegen, type VaultQuelle } from './laborbuch'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen'
import { aktuellerZoom, setzeZoom, wendeZoomAn, zoomSchritt, zoomTaste } from './fenstergroesse'
import { STANDARD_MODELL } from '../shared/modelle'
import { appName, setzeSprache, sprache, spracheAus, t } from '../shared/sprache'
import { spracheVomInstaller } from './installerSprache'
import { registriereEinrichtung, wendeRohdatenAn } from './einrichtung'
import { EINRICHTUNG_STUFE } from '../shared/einrichtung'
import { Schreibzugriff } from './schreibzugriff'
import { EingebettetesTerminal, findeClaude } from './terminal'
import { ClaudeChat } from './chat'
import { HandyClaude } from './handyClaude'
import { KontingentWaechter } from './kontingent'
import { gespeichertesNmrDokument, inDerNextcloud, innerhalb, lcmsRohdatei, leseMsVorschau, leseNmr, nmrRohdatei, rohdatenOrte, sucheRohdaten } from './rohdaten'
import { ladeKataster, setzeZuordnungQuelle } from './kataster'
import { ladeLagerorte } from './lagerorte'
import { leseNamen } from '../shared/namen'
import { oeffneInChrompotato } from './chrompotato'
import { starteMcp, type McpServer } from './mcp'
import { laborbuchWerkzeuge } from './werkzeuge'
import { APP_WISSEN_DATEI, appWissen, einrichtungsLeitfaden, setzeAppWissenOrte } from './appWissen'
import { sucheImLaborbuch } from './volltext'
import { gedaechtnisNetz, notizLesen, stammbaumQuellen } from './uebersicht'
import { beobachteLaborbuch } from './beobachter'
import { cdxAlsSmiles, chemdrawAlsSvg, leereZeichnung, oeffneMitProgramm, smilesAlsCdx } from './chemdraw'
import { chemdrawProgramm, registriereApps, verbundeneApp } from './apps'
import { registriereAktualisierung } from './aktualisierung'
import { registriereRueckmeldung } from './rueckmeldung'
import { automatischErlaubt, registriereSicherung, sichereJetzt } from './sicherungApp'
import { setzeStrukturSpeicher, strukturIndex, strukturSpeicherDa } from './strukturIndex'
import { einrichtungsWerkzeuge } from './einrichtungClaude'
import { oeffneNmr, registriereNmr } from './nmrFenster'
import { registriereAndock, setzeWirt } from './andock'
import { lcmsFormate, messformat } from './appsDaten'
import { artVonDatei, mitProgrammOeffenbar, normPfad } from '../shared/rohdaten'
import { chatDateiFinden, chatDateiOeffenbar } from './chatDatei'
import { neuInDerWartezeit, Waechter } from './warten'
import { setzeAuswertungOrte } from './auswertung'
import { NotizbuchAblage } from './notizbuchAblage'
import { beantworteNbBild, frageNbBild, setzeNbBild } from './notizbuchWerkzeuge'
import { istLink, normDoi } from '../shared/literatur'
import type { ChatBild, Info } from '../shared/typen'
import { OBERFLAECHE_SCHEMA, UMZUG_SEITE, eigeneHerkunft, oberflaechenAdresse, oberflaechenDatei } from './oberflaecheAdresse'
import { zieheSpeicherUm } from './speicherUmzug'

const selbsttest = process.argv.includes('--selbsttest')

// Testinstanzen der Entwicklung (LABORBUCH_VAULT zeigt auf eine Kopie oder ein Testlaborbuch) dürfen nie mit dem
// eigenen Laborbuch verwechselt werden (Rückmeldung vom 23.11.2026: ein Testfenster auf einer Kopie sah aus wie die
// App, nur ohne verbundene Programme und ohne Schema-Bilder; es wurde darin gearbeitet). Deshalb:
// LABORBUCH_FENSTER=versteckt stellt das Fenster weit außerhalb des Bildschirms auf, ohne Taskleiste, ohne Alt+Tab und
// ohne Eingabefokus (ein ganz verstecktes Fenster zeichnet nicht, dann gäbe es keine Fotos); gesteuert und
// fotografiert wird über das Entwicklerprotokoll. Und jedes Fenster auf einem solchen Laborbuch trägt eine rote Marke.
const WEIT_WEG = -30000
const fensterVersteckt = process.env.LABORBUCH_FENSTER === 'versteckt'
const testLaborbuch = !!process.env.LABORBUCH_VAULT
// html[data-ohne-marke] nimmt die Marke für ein Foto weg (nur über das Entwicklerprotokoll zu setzen)
const TEST_MARKE = `
html:not([data-ohne-marke])::after { content: 'Testinstanz · nicht dein Laborbuch'; position: fixed; left: 50%; bottom: 8px;
  transform: translateX(-50%); z-index: 2147483647; pointer-events: none; background: #b42318; color: #fff;
  font: 600 12px/1.2 system-ui, sans-serif; padding: 4px 12px; border-radius: 999px; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
html:not([data-ohne-marke])::before { content: ''; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;
  border: 3px solid #b42318; }
`
if (testLaborbuch && !selbsttest) {
  // jedes Fenster (auch Willkommen, Einrichtung, NMR im eigenen Fenster): Marke im Bild und im Titel
  app.on('browser-window-created', (_e, w) => {
    w.webContents.on('did-finish-load', () => void w.webContents.insertCSS(TEST_MARKE).catch(() => undefined))
    w.on('page-title-updated', (e, titel) => {
      e.preventDefault()
      w.setTitle(`${titel} · Testinstanz`)
    })
  })
}
if (fensterVersteckt) {
  // auch weitere Fenster: nie auf dem Bildschirm, nie in der Taskleiste
  app.on('browser-window-created', (_e, w) => {
    const weg = (): void => {
      if (w.isDestroyed()) return
      w.setSkipTaskbar(true)
      w.setFocusable(false)
      if (w.getPosition()[0] > WEIT_WEG + 5000) w.setPosition(WEIT_WEG, WEIT_WEG)
    }
    weg()
    w.on('show', weg)
    w.on('move', weg)
    w.on('maximize', () => w.unmaximize())
  })
}

// Benutzerordner der App: derselbe für den Entwicklungsstand und den Installer (dort hieße er nach dem Produktnamen
// "Laborbuch"), damit Einstellungen, Chat und gemerkte Ansichten bleiben; --user-data-dir (Tests) geht vor
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', join(app.getPath('appData'), 'laborbuch-app'))
let terminal: EingebettetesTerminal | null = null
let chat: ClaudeChat | null = null
let wartenWaechter: Waechter | null = null
let handyClaude: HandyClaude | null = null // Fragen vom Handy an Claude (Eingang)

// Bilder und Dateien aus dem Vault kommen über ein eigenes Schema, nie über file://; die Seiten der App selbst über
// lbapp://app (oberflaecheAdresse.ts, seit 0.97.0, vorher file://)
protocol.registerSchemesAsPrivileged([
  { scheme: 'lbdatei', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  { scheme: OBERFLAECHE_SCHEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }
])
const rendererOrdner = join(__dirname, '../renderer')
const devUrl = process.env['ELECTRON_RENDERER_URL']

// Probe-Eintrag und -Projekt des Selbsttests entfernen; nur im als Testordner markierten Vault
async function raeumeSelbsttestAuf(win: BrowserWindow, vault: string, nummer: string): Promise<string> {
  if (!existsSync(join(vault, '.laborbuch-testvault')) || !/^[A-Z]{1,4}\d{3,}$/.test(nummer)) return 'nein (kein Testordner)'
  const ordner = join(vault, 'Laborbuch', nummer)
  const notiz = join(ordner, `${nummer}.md`)
  try {
    if (!/^titel: "?Selbsttest"?\s*$/m.test(readFileSync(notiz, 'utf8'))) return 'nein (Eintrag ist kein Selbsttest)'
    rmSync(ordner, { recursive: true, force: true })
    const r = await win.webContents.executeJavaScript(`window.laborbuch.entferneProjekt(${JSON.stringify('Selbsttest ' + nummer)})`)
    return r && r.fehler ? `Eintrag ${nummer} entfernt, Projekt nicht: ${r.fehler}` : `Eintrag ${nummer} und Projekt entfernt`
  } catch (x) {
    return `FEHLER ${x instanceof Error ? x.message : String(x)}`
  }
}

// Unsichtbarer Test: Einträge über die Brücke holen, die Schreibkanäle mit Ungültigem prüfen (wird ohne
// Schreiben abgelehnt) und das Terminal einmal starten. Echt geschrieben wird nur mit schreiben = true.
const selbsttestSkript = (schreiben: boolean) => `(async function () {
  var lb = window.laborbuch
  if (!lb) return { eintraege: -1, terminal: 'keine Brücke' }
  var anzahl = (await lb.liste()).length
  var nummer = await lb.naechsteNummer()
  var r1 = await lb.speichern('..', { sha256: 'kaputt' }, [])
  var r2 = await lb.neuerEintrag({ nr: 'ungültig', datum: '', projekt: '', titel: '' })
  var r3 = await lb.rohdatenSuchen('ST301')
  var r4 = await lb.nmrLesen('../ausserhalb')
  var bruecke = /^ST\\d{3,}$/.test(nummer) && !r1.ok && !!r1.fehler && !!r2.fehler && Array.isArray(r3.funde) && !!r4.fehler
  var geschrieben = 'nicht geprüft'
  if (${schreiben}) {
    var n = await lb.neuerEintrag({ nr: nummer, datum: '2026-10-22', projekt: 'Projekt A', titel: 'Selbsttest' })
    var e = n.ordner ? await lb.eintrag(n.ordner) : null
    var s = e ? await lb.speichern(n.ordner, e.stempel, [{ art: 'setze', pfad: ['ansaetze', 0, 'stoffe', 0], wert: { name: 'Benzoesäure', rolle: 'edukt', bezug: true, mw: '122.12', menge_mg: '122.1' } }]) : null
    var b = s && s.ok ? await lb.speichernBeschreibung(n.ordner, s.eintrag.stempel, '', '- Selbsttest') : null
    var d = await lb.dateiAblegen(n.ordner, 'Selbsttest.png', new Uint8Array([137, 80, 78, 71]))
    var p = await lb.neuesProjekt({ name: 'Selbsttest ' + nummer, farbe: '#123456' })
    var alles = s && s.ok && s.eintrag.felder.ansaetze[0].stoffe.length === 1 && b && b.ok && b.eintrag.text.indexOf('- Selbsttest') >= 0 && d.pfad && p.projekte
    geschrieben = alles ? 'ok (' + n.ordner + ', Beschreibung, Datei, Projekt)' : 'FEHLER ' + JSON.stringify(n.fehler || (s && s.fehler) || (b && b.fehler) || d.fehler || p.fehler || s)
  }
  var t = await new Promise(function (fertig) {
    var aus = lb.terminal.beiAusgabe(function (d) { aus(); fertig('Ausgabe erhalten (' + d.length + ' Zeichen)') })
    lb.terminal.start(80, 24).then(function (i) { if (!i || !i.laeuft) fertig('nicht gestartet') ; else window.__programm = i.programm })
    setTimeout(function () { fertig('keine Ausgabe nach 15 s') }, 15000)
  })
  // läuft das Terminal schon, gibt start() nur seine Angaben zurück
  var programm = window.__programm || ((await lb.terminal.start(80, 24)) || {}).programm || '?'
  // Chat: antwortet und lehnt eine leere Nachricht ab, ohne Claude zu starten
  var cz = lb.chat ? await lb.chat.zustand('_allgemein') : null
  var cl = lb.chat ? await lb.chat.sende('_allgemein', '  ', '', []) : null
  var chat = cz && cl && cl.fehler ? 'antwortet, Claude Code ' + (cz.verfuegbar ? 'gefunden' : 'fehlt') + ', ' + cz.nachrichten.length + ' Nachrichten im letzten Gespräch' : 'FEHLER'
  return { eintraege: anzahl, nummer: nummer, bruecke: bruecke, geschrieben: geschrieben, terminal: t, programm: programm, chat: chat }
})()`

// ChemDraw legt die vollständige Struktur als Windows-Format "ChemDraw Interchange Format" (CDX) ab (geprüft am
// 14.10.2026). Electron 44 liest eigene Formate nur noch über diesen besonderen MIME-Typ.
const CHEMDRAW_FORMAT = 'electron application/osclipboard;format="ChemDraw Interchange Format"'

export async function leseChemDraw(): Promise<{ base64: string } | { fehler: string }> {
  const fehlt = { fehler: t('In der Zwischenablage ist keine Struktur aus ChemDraw. In ChemDraw markieren und kopieren (Strg+C).') }
  try {
    if (!(await clipboard.has(CHEMDRAW_FORMAT))) return fehlt
    for (const eintrag of await clipboard.read()) {
      const daten = await eintrag.getType(CHEMDRAW_FORMAT).catch(() => null)
      if (daten instanceof Blob && daten.size) return { base64: Buffer.from(await daten.arrayBuffer()).toString('base64') }
    }
    return fehlt
  } catch (e) {
    return { fehler: t('Die Zwischenablage ließ sich nicht lesen: {grund}', { grund: e instanceof Error ? e.message : String(e) }) }
  }
}

// Werkzeuge für Claude: MCP-Server der App und die Datei, mit der Claude Code ihn findet (--mcp-config). Die Datei
// liegt im Benutzerordner der App, nicht in der Nextcloud, weil sie den Schlüssel enthält; je laufender App eine
// eigene (Prozessnummer im Namen), gelöscht beim Beenden.
let mcp: McpServer | null = null
let mcpDatei: string | null = null
let fenster: BrowserWindow | null = null

async function starteWerkzeuge(vault: string, schreiben: Schreibzugriff, quelle: VaultQuelle | null): Promise<string[]> {
  try {
    mcp = await starteMcp(
      [
        ...laborbuchWerkzeuge(vault, schreiben, (ordner) => {
          if (fenster && !fenster.isDestroyed()) fenster.webContents.send('laborbuch:geaendert', ordner)
        }),
        // Einrichtung mit Claude (P11): nur hier, nicht im Anschluss für die Claude-App (Einstellungen je Rechner)
        ...einrichtungsWerkzeuge(vault, schreiben, quelle, () => {
          if (fenster && !fenster.isDestroyed()) fenster.webContents.send('einrichtung:geaendert')
        })
      ],
      fuerLaborbuch(appWissen().kern, vault),
      app.getVersion()
    )
    // Dateien von Apps, die nicht mehr laufen (z. B. abgestürzt), wegräumen; ihr Schlüssel gilt ohnehin nicht mehr
    for (const name of readdirSync(app.getPath('userData'))) {
      const pid = Number(/^laborbuch-mcp-(\d+)\.json$/.exec(name)?.[1])
      if (!pid || pid === process.pid) continue
      try {
        process.kill(pid, 0)
      } catch {
        rmSync(join(app.getPath('userData'), name), { force: true })
      }
    }
    mcpDatei = join(app.getPath('userData'), `laborbuch-mcp-${process.pid}.json`)
    const inhalt = { mcpServers: { laborbuch: { type: 'http', url: mcp.url, headers: { Authorization: `Bearer ${mcp.schluessel}` } } } }
    writeFileSync(mcpDatei, JSON.stringify(inhalt, null, 2), { mode: 0o600 })
    return ['--mcp-config', mcpDatei]
  } catch (e) {
    console.error('Werkzeuge für Claude nicht gestartet:', e)
    return []
  }
}

// Selbsttest der Werkzeuge über HTTP wie Claude Code; geschrieben wird nur mit ordner (im Testordner)
async function pruefeWerkzeuge(ordner: string | null): Promise<string> {
  if (!mcp) return 'nicht gestartet'
  const rufe = async (method: string, params: Record<string, unknown>) => {
    const r = await fetch(mcp!.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${mcp!.schluessel}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    })
    return ((await r.json()) as { result?: Record<string, unknown> }).result ?? {}
  }
  const init = await rufe('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'selbsttest', version: '0' } })
  const anzahl = ((await rufe('tools/list', {})).tools as unknown[] | undefined)?.length ?? 0
  const ohneSchluessel = (await fetch(mcp.url, { method: 'POST', body: '{}' })).status
  let karte = 'nicht geprüft'
  if (ordner) {
    const r = await rufe('tools/call', { name: 'karte_schreiben', arguments: { ordner, titel: 'Selbsttest', art: 'Frage', herkunft: 'Selbsttest der App', text: 'Erreicht dich diese Karte?' } })
    karte = r.isError ? `FEHLER ${JSON.stringify(r.content)}` : 'ok'
  }
  // die mitgelieferte Anleitung (resources/anleitung) ist im Installer und wird gelesen
  const anleitung = appWissen().datei && /^# Laborbuch-App/.test(String(init.instructions ?? '')) ? 'mitgeliefert' : 'FEHLER fehlt'
  // ebenso der Leitfaden für die Einrichtung mit Claude (P11; fehlte im ersten Bau von 0.61.0 in der Packliste)
  const leitfaden = /^# Einrichtung der Laborbuch-App/.test(einrichtungsLeitfaden()) ? 'mitgeliefert' : 'FEHLER fehlt'
  return `${init.serverInfo ? 'antwortet' : 'keine Antwort'}, ${anzahl} Werkzeuge, ohne Schlüssel ${ohneSchluessel}, Karte ${karte}, Anleitung ${anleitung}, Leitfaden Einrichtung ${leitfaden}`
}

function oeffneFenster(vault: string | null, claudeZusatz: string[] = []): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: appName() + (testLaborbuch ? ' · Testinstanz' : ''),
    backgroundColor: '#F4F7FA',
    autoHideMenuBar: true,
    // eigene Kopfleiste statt der Titelleiste von Windows, die Fensterknöpfe rechts darin (Rückmeldung vom 09.11.2026: „eine
    // Kopfleiste … bei der nur Laborbuch und Übersicht steht, als auch die Einklappsymbole“, wie in der Claude-App).
    // Höhe und Farbe wie .kopfleiste in styles.css; der Titel bleibt für Taskleiste und Alt+Tab
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f3f4f6', symbolColor: '#4f5761', height: Math.round(38 * aktuellerZoom()) },
    show: !selbsttest,
    ...(fensterVersteckt ? { x: WEIT_WEG, y: WEIT_WEG, skipTaskbar: true, focusable: false, type: 'toolbar' } : {}),
    // im Entwicklungsstand das eigene Symbol; im Installer steckt es in der .exe
    ...(existsSync(join(__dirname, '../../build/icon.png')) ? { icon: join(__dirname, '../../build/icon.png') } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Testinstanz außerhalb des Bildschirms: weiter zeichnen und Zeitgeber nicht drosseln, sonst gäbe es keine Fotos
      ...(fensterVersteckt ? { backgroundThrottling: false } : {})
    }
  })

  // Zeichner offen (füllt das ganze Fenster): das X des Fensters schließt dann den Zeichner, nicht das Programm
  // (Rückmeldung vom 17.11.2026: „passiert gerne mal aus Versehen“). Zweimal kurz hintereinander schließt wirklich,
  // damit das Fenster auch zugeht, wenn die Oberfläche nicht antwortet.
  let zeichnerOffen = false
  let zeichnerGebeten = 0
  ipcMain.on('fenster:zeichner', (e, offen: unknown) => {
    if (!win.isDestroyed() && e.sender === win.webContents) zeichnerOffen = offen === true
  })
  win.webContents.on('did-finish-load', () => (zeichnerOffen = false))
  win.on('close', (e) => {
    if (!zeichnerOffen || win.webContents.isDestroyed() || win.webContents.isCrashed() || Date.now() - zeichnerGebeten < 3000) return
    zeichnerGebeten = Date.now()
    e.preventDefault()
    win.webContents.send('fenster:zeichnerSchliessen')
  })

  // Laborbuch NMR und LC-MS öffnen unten in diesem Fenster (andock.ts)
  setzeWirt(win)

  // Links öffnen nie im App-Fenster; https geht in den Standardbrowser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (ereignis, url) => {
    if (url === win.webContents.getURL()) return
    ereignis.preventDefault()
    if (url.startsWith('https://')) shell.openExternal(url)
  })

  terminal?.beenden()
  terminal = new EingebettetesTerminal(
    vault ?? homedir(),
    {
      ausgabe: (d) => {
        if (!win.isDestroyed()) win.webContents.send('terminal:ausgabe', d)
      },
      ende: (code) => {
        if (!win.isDestroyed()) win.webContents.send('terminal:ende', code)
      }
    },
    claudeZusatz
  )

  // Größe der Oberfläche (fenstergroesse.ts): nach jedem Laden, und Strg+Plus/Minus/0 statt des Zooms von Chromium
  win.webContents.on('did-finish-load', () => wendeZoomAn(win))
  let imText = false
  ipcMain.on('fenster:textfeld', (ev, an: unknown) => {
    if (!win.isDestroyed() && ev.sender === win.webContents) imText = an === true
  })
  win.webContents.on('did-finish-load', () => (imText = false))
  win.webContents.on('before-input-event', (e, input) => {
    const r = zoomTaste(input, imText)
    if (r === null) return
    e.preventDefault()
    zoomSchritt(win, r)
  })

  if (devUrl) win.loadURL(devUrl)
  else win.loadURL(oberflaechenAdresse('index.html'))

  if (selbsttest) {
    // Echt geschrieben wird nur in einem ausdrücklich angegebenen und als Testordner markierten Vault
    const schreiben = !!vault && !!process.env.LABORBUCH_VAULT && existsSync(join(vault, '.laborbuch-testvault'))
    win.webContents.once('did-finish-load', async () => {
      try {
        const e = await win.webContents.executeJavaScript(selbsttestSkript(schreiben))
        console.log(`[selbsttest] Vault: ${vault ?? 'nicht gefunden'}`)
        console.log(`[selbsttest] Einträge über die Brücke: ${e.eintraege}`)
        console.log(`[selbsttest] Schreibkanäle antworten und lehnen Ungültiges ab: ${e.bruecke} (Nummernvorschlag ${e.nummer})`)
        console.log(`[selbsttest] Anlegen und Speichern im Testordner: ${e.geschrieben}`)
        console.log(`[selbsttest] Terminal (${e.programm}): ${e.terminal}`)
        console.log(`[selbsttest] Chat: ${e.chat}`)
        const werkzeuge = await pruefeWerkzeuge(schreiben && String(e.geschrieben).startsWith('ok') ? String(e.nummer) : null)
        console.log(`[selbsttest] Werkzeuge für Claude (MCP): ${werkzeuge}`)
        // aufräumen: den eben angelegten Probe-Eintrag und sein Projekt wieder weg (nur im Testordner, nur ein Eintrag
        // mit dem Titel Selbsttest), sonst sammelt sich bei jedem Lauf einer an
        if (schreiben && vault && String(e.geschrieben).startsWith('ok')) console.log(`[selbsttest] Aufgeräumt: ${await raeumeSelbsttestAuf(win, vault, String(e.nummer))}`)
        terminal?.beenden()
        // node-pty räumt unter Windows noch in einem Hilfsprozess auf; sofortiges Beenden ergab manchmal Exitcode 127
        await new Promise((r) => setTimeout(r, 1000))
        const geschriebenOk = !schreiben || String(e.geschrieben).startsWith('ok')
        const werkzeugeOk = !vault || (werkzeuge.startsWith('antwortet') && werkzeuge.includes('ohne Schlüssel 401') && !werkzeuge.includes('FEHLER'))
        const chatOk = !vault || String(e.chat).startsWith('antwortet')
        app.exit(e.eintraege >= 0 && e.bruecke && geschriebenOk && werkzeugeOk && chatOk && String(e.terminal).startsWith('Ausgabe') ? 0 : 1)
      } catch (fehler) {
        console.error('[selbsttest] Fehler:', fehler)
        app.exit(1)
      }
    })
  }
  return win
}

app.whenReady().then(async () => {
  // ohne das Standardmenü von Electron (W3 der Prüfung vom 16.11.2026): es war verborgen, aber mit Alt erreichbar und
  // öffnete mit Strg+Umschalt+I die Entwicklerwerkzeuge oder lud mit Strg+R die Seite neu. Kopieren, Einfügen und
  // Rückgängig in Textfeldern brauchen es unter Windows nicht. Im Entwicklungsstand bleibt es.
  if (app.isPackaged) Menu.setApplicationMenu(null)
  // die mitgelieferte Anleitung für Claude (Werkzeuge, Chat, Handy)
  setzeAppWissenOrte([app.isPackaged ? join(process.resourcesPath, 'anleitung', APP_WISSEN_DATEI) : join(app.getAppPath(), 'resources', 'anleitung', APP_WISSEN_DATEI)])
  // Auswerteskript für NMR-Bilder und LC-MS (auswertung.ts)
  setzeAuswertungOrte([app.isPackaged ? join(process.resourcesPath, 'auswertung', 'auswertung.py') : join(app.getAppPath(), 'resources', 'auswertung', 'auswertung.py')])
  // feste Zuordnungen der Bestandslisten für das Werkzeug bestand_suchen (kataster.ts)
  setzeZuordnungQuelle(() => leseEinstellungen().kataster ?? [])
  // Ort des aktuellen Anschluss-Kerns für den Anschluss in der Claude-App (src/anschluss/laden.ts, seit 0.73.0): so
  // holt er sich nach jedem Update den neuen Kern, ohne neu installiert zu werden. Nur die installierte App trägt ein.
  if (app.isPackaged) {
    const kern = join(process.resourcesPath, 'anschluss', 'aktuell')
    try {
      if (existsSync(join(kern, 'server', 'kern.js'))) {
        mkdirSync(join(homedir(), '.laborbuch'), { recursive: true })
        writeFileSync(join(homedir(), '.laborbuch', 'anschluss.json'), JSON.stringify({ ordner: kern }, null, 1) + '\n')
      }
    } catch {
      /* ohne Eintrag sucht der Anschluss am üblichen Ort der Installation */
    }
  }
  // Laborbuch: Umgebungsvariable (Tests), in der Einrichtung gewählter Ordner, sonst Nextcloud\Claude
  const einstellungen = leseEinstellungen()
  // Sprache der Oberfläche: gewählt, sonst die des Systems; die Fenster holen sie sich beim Laden (sendSync)
  // beim ersten Start die beim Installieren gewählte Sprache übernehmen (sprache.txt neben der exe)
  const vomInstaller = einstellungen.sprache ? null : spracheVomInstaller(app.getPath('exe'))
  if (vomInstaller) schreibeEinstellungen({ sprache: vomInstaller })
  // wer schon vorher eingerichtet hatte, hat die App bisher deutsch benutzt; ein Update schaltet nicht um
  setzeSprache(einstellungen.sprache ?? vomInstaller ?? (einstellungen.eingerichtet ? 'de' : spracheAus(app.getLocale())))
  ipcMain.on('app:sprache', (e) => (e.returnValue = sprache()))
  // Timer abgelaufen: Taskleistensymbol blinkt, bis das Fenster wieder vorn ist
  ipcMain.on('fenster:aufmerksam', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w || w.isFocused()) return
    w.flashFrame(true)
    w.once('focus', () => w.flashFrame(false))
  })
  ipcMain.handle('fenster:zoom', (e, f: unknown) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w) return aktuellerZoom()
    return typeof f === 'number' && Number.isFinite(f) ? setzeZoom(w, f) : aktuellerZoom()
  })
  ipcMain.handle('app:spracheSetzen', (_e, s: unknown) => {
    if (s !== 'de' && s !== 'en') return
    schreibeEinstellungen({ sprache: s })
    setzeSprache(s)
    for (const w of BrowserWindow.getAllWindows()) w.webContents.reload()
  })
  const gefunden = findeVaultMitQuelle(homedir(), einstellungen.vault)
  const vault = gefunden?.vault ?? null
  wendeRohdatenAn(einstellungen)
  const vaultJetzt = registriereEinrichtung(ipcMain, () => fenster ?? willkommen, vault, gefunden?.quelle ?? null)
  registriereApps(ipcMain)
  registriereAktualisierung(ipcMain, vault)
  registriereRueckmeldung(ipcMain, vault, () => fenster)
  registriereSicherung(ipcMain, vault, vaultJetzt, () => fenster, (ordner) => {
    if (fenster && !fenster.isDestroyed()) fenster.webContents.send('laborbuch:geaendert', ordner)
  })
  // tägliche Sicherung (Entscheidung vom 08.11.2026), eine Minute nach dem Start, damit der Start nicht wartet;
  // nicht im Selbsttest
  // läuft die App über Mitternacht, kommt der nächste Stand bei der Prüfung alle drei Stunden
  if (vault && !selbsttest && automatischErlaubt()) {
    setTimeout(() => void sichereJetzt(vault), 60_000)
    setInterval(() => void sichereJetzt(vault), 3 * 3600_000)
  }
  // Moleküle der früheren ChemDraw-Zeichnungen für schema_zeichnen (strukturIndex.ts): Testläufe merken sie sich im
  // Profil; wurde auf diesem Rechner schon einmal gesucht, liest die App neue Zeichnungen drei Minuten nach dem Start
  // im Hintergrund nach, damit das nächste Schema nicht warten muss
  if (process.env.LABORBUCH_VAULT) setzeStrukturSpeicher(join(app.getPath('userData'), 'strukturen'))
  if (vault && !selbsttest && strukturSpeicherDa(vault)) setTimeout(() => void strukturIndex(vault).aufwaermen().catch(() => undefined), 180_000)

  // die Seiten der App: nur Dateien aus out/renderer, dazu die leere Seite für den Umzug des Speichers
  protocol.handle(OBERFLAECHE_SCHEMA, async (anfrage) => {
    if (new URL(anfrage.url).pathname === UMZUG_SEITE)
      return new Response('<!doctype html><meta charset="utf-8"><title></title>', {
        headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'" }
      })
    const datei = oberflaechenDatei(anfrage.url, rendererOrdner)
    if (!datei) return new Response('nicht erlaubt', { status: 403 })
    try {
      return await net.fetch(pathToFileURL(datei).toString())
    } catch {
      return new Response('nicht gefunden', { status: 404 })
    }
  })

  protocol.handle('lbdatei', async (anfrage) => {
    if (!vault) return new Response('kein Vault', { status: 404 })
    const rel = decodeURIComponent(new URL(anfrage.url).pathname).replace(/^\/+/, '')
    const pfad = sichererPfad(vault, rel)
    if (!pfad) return new Response('nicht erlaubt', { status: 403 })
    // auch für fetch aus der Seite (das Sprachmodell lädt so, siehe sprache.worker.ts), nicht nur für Bilder: die Seite
    // hat eine andere Herkunft (lbapp://app), ein fetch auf lbdatei: braucht deshalb die Freigabe, aber nur für sie
    const r = await net.fetch(pathToFileURL(pfad).toString())
    const kopf = new Headers(r.headers)
    const herkunft = anfrage.headers.get('origin')
    if (herkunft && eigeneHerkunft(herkunft, devUrl)) {
      kopf.set('Access-Control-Allow-Origin', herkunft)
      kopf.set('Vary', 'Origin')
    }
    return new Response(r.body, { status: r.status, headers: kopf })
  })

  // Berechtigungen (Mikrofon für die Spracheingabe, Zwischenablage) nur für die eigenen Seiten; Electron erlaubt sonst
  // jeder Seite alles. Das LC-MS-Programm hat seine eigene Sitzung und dort keine Berechtigung (chrompotato.ts).
  session.defaultSession.setPermissionRequestHandler((_wc, _recht, antwort, details) => antwort(eigeneHerkunft(details.requestingUrl, devUrl)))
  session.defaultSession.setPermissionCheckHandler((_wc, _recht, herkunft) => eigeneHerkunft(herkunft, devUrl))

  const schreiben = vault ? new Schreibzugriff(vault, () => leseEinstellungen().kuerzel, (kuerzel) => schreibeEinstellungen({ kuerzel })) : null
  // Laborbuch NMR im eigenen Fenster (statt der Ansicht im Eintrag)
  registriereNmr(ipcMain, { vault: () => vault, schreiben: () => schreiben })
  registriereAndock()
  ipcMain.handle('laborbuch:nmrFenster', (_e, pfad: unknown, ordner: unknown, experiment: unknown) => {
    if (typeof pfad !== 'string' || !pfad) return { fehler: t('Ungültige Anfrage.') }
    return oeffneNmr(pfad, typeof ordner === 'string' && gueltigerOrdner(ordner) ? ordner : null, typeof experiment === 'string' ? experiment : '')
  })

  ipcMain.handle('laborbuch:info', (): Info =>
    vault
      ? { vault, nurLesen: false, ...(existsSync(join(vault, '.laborbuch-testvault')) ? { testordner: true } : {}) }
      : { vault: null, nurLesen: true, fehler: t('Der Laborbuch-Ordner wurde nicht gefunden.') }
  )
  ipcMain.handle('laborbuch:liste', () => (vault ? ladeListe(vault) : []))
  ipcMain.handle('uebersicht:stammbaum', () => (vault ? stammbaumQuellen(vault) : []))
  ipcMain.handle('uebersicht:gedaechtnis', () => (vault ? gedaechtnisNetz(vault) : { knoten: [], kanten: [], start: null }))
  ipcMain.handle('uebersicht:notiz', (_e, pfad: unknown) => (vault ? notizLesen(vault, pfad) : null))
  ipcMain.handle('laborbuch:volltext', (_e, frage: unknown) => (vault && typeof frage === 'string' && frage.length <= 200 ? sucheImLaborbuch(vault, frage) : []))
  ipcMain.handle('laborbuch:eintrag', (_e, ordner: unknown) => schreiben?.lade(ordner) ?? null)
  ipcMain.handle('laborbuch:projekte', () => (vault ? ladeProjekte(vault) : []))
  ipcMain.handle('laborbuch:speichern', (_e, ordner: unknown, stempel: unknown, aenderungen: unknown) =>
    schreiben ? schreiben.speichere(ordner, stempel, aenderungen) : { ok: false, fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:speichernBeschreibung', (_e, ordner: unknown, stempel: unknown, alt: unknown, neu: unknown) =>
    schreiben ? schreiben.speichereBeschreibung(ordner, stempel, alt, neu) : { ok: false, fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:bilder', (_e, ordner: unknown) => (schreiben ? schreiben.bilder(ordner) : []))
  ipcMain.handle('laborbuch:bildInPapierkorb', (_e, ordner: unknown, pfad: unknown) =>
    schreiben ? schreiben.bildInPapierkorb(ordner, pfad) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:ansatzEntfernen', (_e, ordner: unknown, stempel: unknown, ansatz: unknown) =>
    schreiben ? schreiben.ansatzEntfernen(ordner, stempel, ansatz) : { ok: false, fehler: t('Kein Laborbuch gefunden.') }
  )
  // Bild (mit Beschriftung, als PNG aus der Oberfläche) in die Zwischenablage; Bild aus der Zwischenablage als PNG
  // (Electron 44: Zwischenablage nach Web-Art mit ClipboardItem)
  ipcMain.handle('laborbuch:bildKopieren', async (_e, daten: unknown) => {
    if (!(daten instanceof Uint8Array) || daten.length > 60 * 1024 * 1024) return { fehler: t('Ungültige Daten.') }
    if (nativeImage.createFromBuffer(Buffer.from(daten)).isEmpty()) return { fehler: t('Das Bild ließ sich nicht lesen.') }
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(daten)], { type: 'image/png' }) })])
      return null
    } catch (e) {
      return { fehler: t('Kopieren ging nicht: {grund}', { grund: e instanceof Error ? e.message : String(e) }) }
    }
  })
  // Bilder im Chat (Wunsch vom 02.11.2026: weder Strg+C noch Rechtsklick ging): Adresse lbdatei://vault/… oder
  // ein data:-Bild, das gerade erst ankam
  type ChatBildQuelle = { pfad: string; name: string } | { daten: Buffer; name: string }
  const chatBild = (src: unknown): ChatBildQuelle | null => {
    if (typeof src !== 'string') return null
    const d = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/=]+)$/.exec(src)
    if (d) return { daten: Buffer.from(d[2], 'base64'), name: `Claude_Bild.${d[1] === 'jpeg' ? 'jpg' : d[1]}` }
    if (!vault || !src.startsWith('lbdatei://vault/')) return null
    const pfad = sichererPfad(vault, decodeURIComponent(new URL(src).pathname).replace(/^\/+/, ''))
    return pfad && existsSync(pfad) ? { pfad, name: basename(pfad) } : null
  }
  const chatBildKopieren = async (b: ChatBildQuelle): Promise<{ fehler: string } | null> => {
    const bild = 'pfad' in b ? nativeImage.createFromPath(b.pfad) : nativeImage.createFromBuffer(b.daten)
    if (bild.isEmpty()) return { fehler: t('Das Bild ließ sich nicht lesen.') }
    try {
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(bild.toPNG())], { type: 'image/png' }) })])
      return null
    } catch (e) {
      return { fehler: t('Kopieren ging nicht: {grund}', { grund: e instanceof Error ? e.message : String(e) }) }
    }
  }
  const chatBildSpeichern = async (fenster: BrowserWindow | null, b: ChatBildQuelle): Promise<{ gespeichert: string } | null> => {
    const optionen = { defaultPath: join(app.getPath('downloads'), b.name), filters: [{ name: t('Bild'), extensions: [extname(b.name).slice(1).toLowerCase()] }] }
    const r = fenster ? await dialog.showSaveDialog(fenster, optionen) : await dialog.showSaveDialog(optionen)
    if (r.canceled || !r.filePath) return null
    if ('pfad' in b) copyFileSync(b.pfad, r.filePath)
    else writeFileSync(r.filePath, b.daten)
    return { gespeichert: r.filePath }
  }
  ipcMain.handle('laborbuch:chatBildKopieren', (_e, src: unknown) => {
    const b = chatBild(src)
    return b ? chatBildKopieren(b) : { fehler: t('Das Bild ließ sich nicht lesen.') }
  })
  ipcMain.handle('laborbuch:chatBildMenue', (e, src: unknown) =>
    new Promise((fertig) => {
      const b = chatBild(src)
      if (!b) return fertig(null)
      const fenster = BrowserWindow.fromWebContents(e.sender)
      let gewaehlt = false
      const fehler = (x: unknown) => fertig({ fehler: x instanceof Error ? x.message : String(x) })
      Menu.buildFromTemplate([
        { label: t('Bild kopieren'), click: () => ((gewaehlt = true), void chatBildKopieren(b).then((f) => fertig(f ?? { kopiert: true }), fehler)) },
        { label: t('Bild speichern unter …'), click: () => ((gewaehlt = true), void chatBildSpeichern(fenster, b).then(fertig, fehler)) }
      ]).popup({ ...(fenster ? { window: fenster } : {}), callback: () => setTimeout(() => !gewaehlt && fertig(null), 300) })
    })
  )
  // Bilder im Eintrag, Rechtsklick auf Kachel oder großes Bild (Wunsch vom 04.12.2026): das Menü meldet nur die Wahl,
  // Zeichnen (wie angezeigt) und Lesen macht die Oberfläche. mitOriginal: das Bild hat Beschriftung, Ausschnitt oder
  // Drehung, dann gibt es zusätzlich die unveränderte Datei. Zum Testen ohne Menü und Dialog: nur mit markiertem
  // Testordner, LABORBUCH_TEST_MENUE (die Wahl) und LABORBUCH_PPT_ZIEL (ein Ordner) wie beim PowerPoint-Export
  const imTestordner = () => !!(vault && process.env.LABORBUCH_VAULT && existsSync(join(vault, '.laborbuch-testvault')))
  ipcMain.handle('laborbuch:bildMenue', (e, mitOriginal: unknown) =>
    new Promise((fertig) => {
      const test = process.env.LABORBUCH_TEST_MENUE
      if (test && imTestordner()) return fertig(['kopieren', 'speichern', 'original'].includes(test) ? test : null)
      const fenster = BrowserWindow.fromWebContents(e.sender)
      let gewaehlt = false
      const nimm = (wahl: string) => () => ((gewaehlt = true), fertig(wahl))
      Menu.buildFromTemplate([
        { label: t('Bild kopieren'), click: nimm('kopieren') },
        { label: t('Bild speichern unter …'), click: nimm('speichern') },
        ...(mitOriginal === true ? [{ label: t('Originaldatei speichern unter …'), click: nimm('original') }] : [])
      ]).popup({ ...(fenster ? { window: fenster } : {}), callback: () => setTimeout(() => !gewaehlt && fertig(null), 300) })
    })
  )
  ipcMain.handle('laborbuch:bildSpeichernUnter', async (e, name: unknown, daten: unknown) => {
    if (typeof name !== 'string' || !(daten instanceof Uint8Array) || daten.length > 200 * 1024 * 1024) return { fehler: t('Ungültige Daten.') }
    const sauber = basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'Bild.png'
    let ziel: string
    if (process.env.LABORBUCH_PPT_ZIEL && imTestordner()) ziel = join(process.env.LABORBUCH_PPT_ZIEL, sauber)
    else {
      const fenster = BrowserWindow.fromWebContents(e.sender)
      const optionen = { defaultPath: join(app.getPath('downloads'), sauber), filters: [{ name: t('Bild'), extensions: [extname(sauber).slice(1).toLowerCase() || 'png'] }] }
      const r = fenster ? await dialog.showSaveDialog(fenster, optionen) : await dialog.showSaveDialog(optionen)
      if (r.canceled || !r.filePath) return null
      ziel = r.filePath
    }
    try {
      writeFileSync(ziel, daten)
      return { gespeichert: ziel }
    } catch (x) {
      return { fehler: t('Speichern ging nicht: {grund}', { grund: x instanceof Error ? x.message : String(x) }) }
    }
  })
  ipcMain.handle('laborbuch:bildAusZwischenablage', async () => {
    try {
      for (const eintrag of await clipboard.read()) {
        if (!eintrag.types.includes('image/png')) continue
        const b = await eintrag.getType('image/png')
        if (b instanceof Blob && b.size) return { daten: new Uint8Array(await b.arrayBuffer()) }
      }
      return { fehler: t('In der Zwischenablage ist kein Bild.') }
    } catch (e) {
      return { fehler: t('Die Zwischenablage ließ sich nicht lesen: {grund}', { grund: e instanceof Error ? e.message : String(e) }) }
    }
  })
  ipcMain.handle('laborbuch:dateiAblegen', (_e, ordner: unknown, name: unknown, daten: unknown) =>
    schreiben ? schreiben.legeDateiAb(ordner, name, daten) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:eingang', (_e, fuer: unknown) => schreiben?.eingang(fuer) ?? [])
  ipcMain.handle('laborbuch:ausEingang', (_e, ordner: unknown, name: unknown) =>
    schreiben ? schreiben.ausEingang(ordner, name) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:neu', (_e, daten: unknown) => (schreiben ? schreiben.neu(daten) : { fehler: t('Kein Laborbuch gefunden.') }))
  // Beispieleintrag für ein leeres Laborbuch, mit dem mitgelieferten Reaktionsschema (resources/beispiel)
  ipcMain.handle('laborbuch:beispiel', () => {
    if (!schreiben) return { fehler: t('Kein Laborbuch gefunden.') }
    const ordner = app.isPackaged ? join(process.resourcesPath, 'beispiel') : join(app.getAppPath(), 'resources', 'beispiel')
    let schema: { svg: Uint8Array; cdx: Uint8Array } | null = null
    try {
      schema = { svg: readFileSync(join(ordner, 'Schema.svg')), cdx: readFileSync(join(ordner, 'Schema.cdx')) }
    } catch {
      /* ohne die Dateien entsteht der Eintrag ohne Schema */
    }
    return schreiben.beispiel(sprache(), schema)
  })
  ipcMain.handle('laborbuch:eintragsVorlagen', () => (schreiben ? schreiben.eintragsVorlagen() : []))
  ipcMain.handle('laborbuch:eintragsVorlageSpeichern', (_e, v: unknown) => (schreiben ? schreiben.speichereEintragsVorlage(v) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:kopieren', (_e, vorlage: unknown, daten: unknown) => (schreiben ? schreiben.kopiere(vorlage, daten) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:verschieben', (_e, ordner: unknown, vor: unknown) => (schreiben ? schreiben.verschiebe(ordner, vor) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:anpinnen', (_e, ordner: unknown, an: unknown) => (schreiben ? schreiben.pinne(ordner, an) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:inPapierkorb', (_e, ordner: unknown) => (schreiben ? schreiben.inPapierkorb(ordner) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:ausPapierkorb', (_e, ziel: unknown) => (schreiben ? schreiben.ausPapierkorb(ziel) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:ordneProjekte', (_e, namen: unknown) => (schreiben ? schreiben.ordneProjekte(namen) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:umstellenVorschau', (_e, ordner: unknown) => (schreiben ? schreiben.umstellenVorschau(ordner) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:umbenennen', (_e, ordner: unknown, stempel: unknown, nr: unknown) => (schreiben ? schreiben.umbenennen(ordner, stempel, nr) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:umstellen', (_e, ordner: unknown, stempel: unknown) => (schreiben ? schreiben.umstellen(ordner, stempel) : { ok: false, fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:naechsteNummer', (_e, projekt: unknown) => schreiben?.naechsteNummer(projekt) ?? '')
  ipcMain.handle('laborbuch:neuesProjekt', (_e, projekt: unknown) => (schreiben ? schreiben.neuesProjekt(projekt) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:entferneProjekt', (_e, name: unknown) => (schreiben ? schreiben.entferneProjekt(name) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:projektFarbe', (_e, name: unknown, farbe: unknown) => (schreiben ? schreiben.aendereProjektFarbe(name, farbe) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:wegNamen', () => (vault ? ladeWegNamen(vault) : {}))
  ipcMain.handle('laborbuch:lagerorte', () => (vault ? ladeLagerorte(vault) : {}))
  // Namen von Claude (Laborbuch\_Namen.json), nur lesen; fehlt die Datei oder ist sie kaputt, gibt es keine
  ipcMain.handle('laborbuch:claudeNamen', () => {
    if (!vault) return {}
    try {
      return leseNamen(JSON.parse(readFileSync(join(vault, 'Laborbuch', '_Namen.json'), 'utf8')))
    } catch {
      return {}
    }
  })
  ipcMain.handle('laborbuch:lagerorteSetzen', (_e, schluessel: unknown, eintrag: unknown) => (schreiben ? schreiben.setzeLagerorte(schluessel, eintrag) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:wegBenennen', (_e, schluessel: unknown, name: unknown) => (schreiben ? schreiben.benenneWeg(schluessel, name) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:dateiLesen', (_e, pfad: unknown) => (schreiben ? schreiben.leseDatei(pfad) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:bildLesen', (_e, pfad: unknown) => (schreiben ? schreiben.leseBild(pfad) : { fehler: t('Kein Laborbuch gefunden.') }))
  ipcMain.handle('laborbuch:schemaSpeichern', (_e, ordner: unknown, ansatz: unknown, ket: unknown, svg: unknown, stempelKet: unknown, feld: unknown) =>
    schreiben ? schreiben.speichereSchema(ordner, ansatz, ket, svg, stempelKet, feld ?? 1) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:schemaFeldKopieren', (_e, ordner: unknown, ansatz: unknown, feld: unknown, schema: unknown, chemdraw: unknown) =>
    schreiben ? schreiben.kopiereSchemaFeld(ordner, ansatz, feld, schema ?? undefined, chemdraw ?? undefined) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  ipcMain.handle('laborbuch:chemdrawLesen', () => leseChemDraw())
  // Literatur: PDF aus der Nextcloud wählen (Pfad ab dem Hauptordner, stimmt so auf beiden Rechnern) und ein Paper
  // öffnen (DOI oder Link im Browser, PDF mit dem PDF-Programm)
  ipcMain.handle('laborbuch:literaturWaehlen', async (e) => {
    if (!vault) return { fehler: t('Kein Laborbuch gefunden.') }
    const wurzel = rohdatenOrte(vault).wurzel
    const start = existsSync(join(wurzel, 'Literatur')) ? join(wurzel, 'Literatur') : wurzel
    const w = BrowserWindow.fromWebContents(e.sender)
    const opt = { title: t('Paper (PDF) wählen'), defaultPath: start, properties: ['openFile' as const], filters: [{ name: 'PDF', extensions: ['pdf'] }] }
    const r = w ? await dialog.showOpenDialog(w, opt) : await dialog.showOpenDialog(opt)
    if (r.canceled || !r.filePaths[0]) return { abgebrochen: true as const }
    const rel = relative(wurzel, r.filePaths[0])
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) return { fehler: t('Bitte ein PDF aus dem Rohdaten-Ordner wählen, sonst stimmt der Pfad auf einem anderen Rechner nicht.') }
    return { pfad: normPfad(rel) }
  })
  ipcMain.handle('laborbuch:literaturOeffnen', async (_e, z: unknown) => {
    if (!z || typeof z !== 'object') return { fehler: t('Ungültige Anfrage.') }
    const { doi, url, datei } = z as Record<string, unknown>
    if (typeof datei === 'string' && datei) {
      const voll = vault ? innerhalb(rohdatenOrte(vault).wurzel, datei) : null
      if (!voll || !/\.pdf$/i.test(voll)) return { fehler: t('Das PDF ist im Rohdaten-Ordner nicht zu finden.') }
      const f = await shell.openPath(voll)
      return f ? { fehler: f } : null
    }
    const d = typeof doi === 'string' ? normDoi(doi) : null
    const ziel = d ? `https://doi.org/${d}` : typeof url === 'string' && istLink(url) ? url.trim() : null
    if (!ziel) return { fehler: t('Kein Link.') }
    await shell.openExternal(ziel)
    return null
  })
  // Schema in einem verbundenen Zeichenprogramm öffnen (ChemDraw oder ein anderes, siehe apps.ts)
  ipcMain.handle('apps:strukturBearbeiten', async (_e, appId: unknown, ordner: unknown, id: unknown, inhalt: unknown, feld: unknown) => {
    const a = verbundeneApp(appId, 'struktur')
    if ('fehler' in a) return a
    if (!schreiben) return { fehler: t('Kein Laborbuch gefunden.') }
    const r = await schreiben.strukturDatei(ordner, id, inhalt, a.chemdraw ? 'chemdraw' : (a.format ?? 'rxn'), feld ?? 1)
    if ('fehler' in r) return r
    if (!oeffneMitProgramm(a.exe, r.voll)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: a.name }) }
    return { datei: r.datei, neu: r.neu, chemdraw: !!a.chemdraw }
  })
  // Bild einer ChemDraw-Datei des Eintrags, von ChemDraw selbst gezeichnet (für das Schema im Eintrag)
  ipcMain.handle('laborbuch:chemdrawBild', async (_e, ordner: unknown, rel: unknown) => {
    if (!vault) return { fehler: t('Kein Laborbuch gefunden.') }
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof rel !== 'string' || !/\.cdx(ml)?$/i.test(rel)) return { fehler: t('Ungültige Anfrage.') }
    const datei = sichererPfad(vault, `Laborbuch/${ordner}/${rel}`)
    if (!datei) return { fehler: t('Die ChemDraw-Datei gibt es nicht.') }
    try {
      return { svg: await chemdrawAlsSvg(datei) }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })

  // Peptid und Struktur (Wunsch vom 26.10.2026): aus der SMILES der Sequenz eine neue ChemDraw-Datei des Schemas
  // (eine vorhandene Zeichnung bleibt liegen) und in ChemDraw öffnen; umgekehrt die SMILES einer gespeicherten Datei
  ipcMain.handle('apps:peptidZeichnen', async (_e, appId: unknown, ordner: unknown, id: unknown, smiles: unknown) => {
    const a = verbundeneApp(appId, 'struktur')
    if ('fehler' in a) return a
    if (!a.chemdraw) return { fehler: t('Als Struktur zeichnen geht nur mit ChemDraw, nicht mit {app}.', { app: a.name }) }
    if (!schreiben) return { fehler: t('Kein Laborbuch gefunden.') }
    if (typeof smiles !== 'string' || !smiles || smiles.length > 20000 || /\s/.test(smiles)) return { fehler: t('Ungültige Anfrage.') }
    try {
      const r = await schreiben.neueSchemaCdx(ordner, id, await smilesAlsCdx(smiles, schreiben.chemdrawVorlage()))
      if ('fehler' in r) return r
      if (!oeffneMitProgramm(a.exe, r.voll)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: a.name }) }
      return { datei: r.datei }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('laborbuch:peptidLesen', async (_e, ordner: unknown, rel: unknown) => {
    if (!vault) return { fehler: t('Kein Laborbuch gefunden.') }
    if (typeof ordner !== 'string' || !gueltigerOrdner(ordner) || typeof rel !== 'string' || !/\.cdx(ml)?$/i.test(rel)) return { fehler: t('Ungültige Anfrage.') }
    const datei = sichererPfad(vault, `Laborbuch/${ordner}/${rel}`)
    if (!datei) return { fehler: t('Die ChemDraw-Datei gibt es nicht.') }
    try {
      return { smiles: await cdxAlsSmiles(datei) }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })

  // Struktur aus ChemDraw in der Beschreibung (Strg+V): .cdx und Bild von ChemDraw nach Dateien\; keine: true, wenn
  // in der Zwischenablage nichts aus ChemDraw liegt
  // Notizbuch (shared/notizbuch.ts, notizbuchAblage.ts; Wunsch vom 12.11.2026)
  const notizbuecher = vault ? new NotizbuchAblage(vault) : null
  const ohneNb = () => ({ fehler: t('Kein Laborbuch gefunden.') })
  ipcMain.handle('notizbuch:liste', () => notizbuecher?.liste() ?? [])
  ipcMain.handle('notizbuch:lies', (_e, name: unknown) => notizbuecher?.lies(name) ?? ohneNb())
  ipcMain.handle('notizbuch:schreibe', (_e, name: unknown, nb: unknown, stand: unknown) => notizbuecher?.schreibe(name, nb as never, stand) ?? ohneNb())
  // Bild der offenen Seite für Claude (notizbuch_lesen): die Oberfläche zeichnet es wie beim Export
  ipcMain.handle('notizbuch:bildAntwort', (_e, id: unknown, daten: unknown) => {
    if (typeof id === 'string') beantworteNbBild(id, daten instanceof Uint8Array ? daten : null)
  })
  setzeNbBild((name) => frageNbBild(fenster, name))
  ipcMain.handle('notizbuch:neu', (_e, name: unknown, projekt: unknown) => notizbuecher?.neu(name, projekt) ?? ohneNb())
  ipcMain.handle('notizbuch:umbenennen', (_e, alt: unknown, neu: unknown) => notizbuecher?.umbenennen(alt, neu) ?? ohneNb())
  ipcMain.handle('notizbuch:loeschen', (_e, name: unknown) => notizbuecher?.loeschen(name) ?? ohneNb())
  ipcMain.handle('notizbuch:ablegen', (_e, name: unknown, dateiname: unknown, daten: unknown) =>
    notizbuecher && daten instanceof Uint8Array ? notizbuecher.legeAb(name, dateiname, daten) : ohneNb()
  )
  // Strg+V auf der Fläche (Wunsch: „Reinkopieren von ChemDraw/Bildern/Text aus der Zwischenablage“): zuerst eine
  // Struktur aus ChemDraw (.cdx und Bild von ChemDraw in den Ordner des Notizbuchs), dann ein Bild, dann Text
  ipcMain.handle('notizbuch:einfuegen', async (_e, name: unknown) => {
    if (!notizbuecher) return ohneNb()
    try {
      if (await clipboard.has(CHEMDRAW_FORMAT).catch(() => false)) {
        const r = await leseChemDraw()
        if ('fehler' in r) return r
        const cdx = await notizbuecher.legeAb(name, 'Struktur.cdx', Buffer.from(r.base64, 'base64'))
        if ('fehler' in cdx) return cdx
        const svg = await chemdrawAlsSvg(cdx.voll)
        const bild = await notizbuecher.legeAb(name, cdx.pfad.split('/').pop()!.replace(/\.cdx$/i, '.svg'), Buffer.from(svg, 'utf8'))
        if ('fehler' in bild) return bild
        return { art: 'struktur', datei: bild.pfad, cdx: cdx.pfad }
      }
      for (const eintrag of await clipboard.read()) {
        if (!eintrag.types.includes('image/png')) continue
        const b = await eintrag.getType('image/png')
        if (!(b instanceof Blob) || !b.size) continue
        const png = Buffer.from(await b.arrayBuffer())
        const groesse = nativeImage.createFromBuffer(png).getSize()
        const r = await notizbuecher.legeAb(name, 'Bild.png', png)
        return 'fehler' in r ? r : { art: 'bild', datei: r.pfad, b: groesse.width, h: groesse.height }
      }
      const text = await clipboard.readText()
      if (text.trim()) return { art: 'text', text: text.slice(0, 20000) }
      return { keine: true }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })
  // Struktur aus SMILES (Werkzeug Struktur, Ketcher oder Stoffliste): mit ChemDraw und der Vorlage, sonst ohne Bild
  ipcMain.handle('notizbuch:struktur', async (_e, name: unknown, smiles: unknown) => {
    if (!notizbuecher || typeof smiles !== 'string' || !smiles.trim()) return ohneNb()
    try {
      const cdx = await notizbuecher.legeAb(name, 'Struktur.cdx', await smilesAlsCdx(smiles.trim(), schreiben?.chemdrawVorlage() ?? null))
      if ('fehler' in cdx) return cdx
      const svg = await chemdrawAlsSvg(cdx.voll)
      const bild = await notizbuecher.legeAb(name, cdx.pfad.split('/').pop()!.replace(/\.cdx$/i, '.svg'), Buffer.from(svg, 'utf8'))
      return 'fehler' in bild ? bild : { art: 'struktur', datei: bild.pfad, cdx: cdx.pfad, smiles: smiles.trim() }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })
  // Neue Struktur in ChemDraw zeichnen: leere Zeichnung mit der Vorlage im Ordner der Seite, ChemDraw öffnet sie. Das
  // Bild entsteht nach dem Speichern (laborbuch:strukturBild), dann kommt die Struktur auf die Seite.
  ipcMain.handle('notizbuch:strukturNeu', async (_e, name: unknown) => {
    if (!notizbuecher) return ohneNb()
    const exe = chemdrawProgramm()
    if (!exe) return { fehler: t('ChemDraw ist auf diesem Rechner nicht zu finden. Bitte unter „Apps verbinden“ verbinden.') }
    try {
      const cdx = await notizbuecher.legeAb(name, 'Struktur.cdx', await leereZeichnung(schreiben?.chemdrawVorlage() ?? null))
      if ('fehler' in cdx) return cdx
      if (!oeffneMitProgramm(exe, cdx.voll)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: 'ChemDraw' }) }
      return { bild: cdx.pfad.replace(/\.cdx$/i, '.svg'), cdx: cdx.pfad, seit: statSync(cdx.voll).mtimeMs }
    } catch (e) {
      return { fehler: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('laborbuch:strukturEinfuegen', async (_e, ordner: unknown) => {
    if (!schreiben) return { fehler: t('Kein Laborbuch gefunden.') }
    if (!(await clipboard.has(CHEMDRAW_FORMAT).catch(() => false))) return { keine: true }
    const r = await leseChemDraw()
    if ('fehler' in r) return r
    return schreiben.legeStrukturAb(ordner, Buffer.from(r.base64, 'base64'), chemdrawAlsSvg)
  })
  // Doppelklick auf ein Bild der Beschreibung: gehört eine ChemDraw-Datei dazu, öffnet sie ChemDraw (das verbundene,
  // sonst das gefundene); seit ist die Zeit der Datei jetzt, für das Neuzeichnen nach dem Speichern
  ipcMain.handle('laborbuch:strukturOeffnen', (_e, bild: unknown) => {
    const s = schreiben?.strukturZuBild(bild)
    if (!s) return { keine: true }
    const exe = chemdrawProgramm()
    if (!exe) return { fehler: t('ChemDraw ist auf diesem Rechner nicht zu finden. Bitte unter „Apps verbinden“ verbinden.'), ohneChemDraw: true as const }
    if (!oeffneMitProgramm(exe, s.cdx)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: 'ChemDraw' }) }
    return { seit: statSync(s.cdx).mtimeMs }
  })
  ipcMain.handle('laborbuch:strukturBild', (_e, bild: unknown, seit: unknown) =>
    schreiben ? schreiben.strukturBildAuffrischen(bild, seit, chemdrawAlsSvg) : { fehler: t('Kein Laborbuch gefunden.') }
  )
  // Struktur in der Beschreibung kopiert und eingefügt: eigene .cdx und eigenes Bild für die Kopie
  ipcMain.handle('laborbuch:strukturKopieren', (_e, bild: unknown, ordner: unknown) =>
    schreiben ? schreiben.kopiereStruktur(bild, ordner) : { fehler: t('Kein Laborbuch gefunden.') }
  )

  // Rohdaten: Ordner und Lage der Nextcloud bei jedem Aufruf frisch aus den Einstellungen des Obsidian-Moduls
  const keinVault = () => ({ fehler: t('Kein Laborbuch gefunden.') })
  const nichtDa = () => ({ fehler: t('Die Daten liegen nicht (mehr) an diesem Ort im Rohdaten-Ordner.') })
  ipcMain.handle('laborbuch:rohdatenSuchen', (_e, nr: unknown) => (vault ? sucheRohdaten(rohdatenOrte(vault), nr) : { funde: [], hinweise: [keinVault().fehler] }))
  ipcMain.handle('laborbuch:stoffeAusEintraegen', () => {
    if (!vault) return []
    try {
      return stoffeAusEintraegen(vault)
    } catch {
      return []
    }
  })
  ipcMain.handle('laborbuch:kataster', () => {
    if (!vault) return null
    try {
      return ladeKataster(rohdatenOrte(vault).wurzel, leseEinstellungen().kataster)
    } catch {
      return null
    }
  })
  ipcMain.handle('laborbuch:msVorschau', (_e, pfad: unknown) => (vault ? leseMsVorschau(rohdatenOrte(vault), pfad) : keinVault()))
  ipcMain.handle('laborbuch:nmrLesen', (_e, pfad: unknown, experiment: unknown) => (vault ? leseNmr(rohdatenOrte(vault), pfad, experiment) : keinVault()))
  // die gezeigte NMR-Messung (fid bzw. ser) oder eine LC-MS-Messung (Datei oder Ordner) in einem verbundenen Programm
  ipcMain.handle('apps:nmrOeffnen', (_e, appId: unknown, pfad: unknown, experiment: unknown) => {
    const a = verbundeneApp(appId, 'nmr')
    if ('fehler' in a) return a
    if (!vault) return keinVault()
    // eine ZIP in einen festen Ordner der App auspacken (bis 02.11.2026 unter %TEMP%, den Windows aufräumen kann): dort
    // schlägt MestReNova das Speichern vor, und ein gespeichertes Dokument öffnet es beim nächsten Mal statt der fid
    const zwischen = [join(app.getPath('userData'), 'nmr-ausgepackt'), join(tmpdir(), 'laborbuch-nmr')]
    const r = nmrRohdatei(rohdatenOrte(vault), pfad, experiment, zwischen[0])
    if ('fehler' in r) return r
    const dokument = /mestre/i.test(a.exe) ? gespeichertesNmrDokument(rohdatenOrte(vault), pfad, experiment, zwischen) : null
    if (!oeffneMitProgramm(a.exe, dokument ?? r.datei)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: a.name }) }
    return dokument ? { dokument: basename(dokument) } : null
  })
  ipcMain.handle('apps:datenOeffnen', (_e, appId: unknown, pfad: unknown) => {
    const a = verbundeneApp(appId, 'lcms')
    if ('fehler' in a) return a
    if (!vault) return keinVault()
    // aus einer ZIP wird die Messung erst ausgepackt
    const r = lcmsRohdatei(rohdatenOrte(vault), pfad)
    if ('fehler' in r) return r
    // ein Programm, das dieses Format nicht liest (FreeStyle und eine Agilent-Messung): dann das eingebaute Fenster
    const formate = lcmsFormate(a.name, a.exe)
    const format = messformat(r.datei)
    if (formate && !formate.includes(format)) return { eingebaut: format === '.d' ? t('{app} liest keine Agilent-Messungen (.D)', { app: a.name }) : t('{app} liest keine {format}-Dateien', { app: a.name, format }) }
    if (!oeffneMitProgramm(a.exe, r.datei)) return { fehler: t('Der Pfad enthält " oder %, so lässt er sich nicht an {app} geben.', { app: a.name }) }
    return null
  })
  // Daten aus anderen Programmen (z. B. Avogadro-Datei einer Rechnung): Datei in der Nextcloud wählen und mit dem
  // Programm öffnen, das Windows dafür kennt; nur Daten und Dokumente, nichts Ausführbares
  // Dateien zum Eintrag verknüpfen: auch mehrere auf einmal (Wunsch vom 02.11.2026), nur aus der Nextcloud
  const datenPfade = (pfade: unknown[]) => {
    const orte = rohdatenOrte(vault!)
    const wurzel = orte.wurzel
    const gut: { pfad: string; ordner: boolean; art?: string }[] = []
    const ausserhalb: string[] = []
    for (const p of pfade.slice(0, 200)) {
      const r = inDerNextcloud(wurzel, p)
      // die Art nach der Zuordnung der Einrichtung (z. B. ein Ordner „Spektren“ mit NMR), sonst nach Name und Endung
      if (r) gut.push({ ...r, art: artVonDatei(r.pfad, orte.arten) })
      else if (typeof p === 'string') ausserhalb.push(basename(p))
    }
    return { pfade: gut, ausserhalb }
  }
  ipcMain.handle('laborbuch:datenWaehlen', async (e) => {
    if (!vault) return keinVault()
    const wurzel = rohdatenOrte(vault).wurzel
    const w = BrowserWindow.fromWebContents(e.sender)
    const opt = { title: t('Dateien zum Eintrag verknüpfen'), defaultPath: wurzel, properties: ['openFile' as const, 'multiSelections' as const] }
    const r = w ? await dialog.showOpenDialog(w, opt) : await dialog.showOpenDialog(opt)
    if (r.canceled || !r.filePaths.length) return { abgebrochen: true as const }
    return datenPfade(r.filePaths)
  })
  // hineingezogene Dateien und Ordner (Pfade aus dem Explorer)
  ipcMain.handle('laborbuch:datenPfade', (_e, pfade: unknown) => (vault && Array.isArray(pfade) ? datenPfade(pfade) : keinVault()))
  ipcMain.handle('laborbuch:datenMitProgramm', async (_e, pfad: unknown) => {
    const voll = vault ? innerhalb(rohdatenOrte(vault).wurzel, pfad) : null
    if (!voll || !statSync(voll).isFile()) return nichtDa()
    if (!mitProgrammOeffenbar(voll)) return { fehler: t('Diese Dateiart öffnet die App nicht selbst; bitte im Explorer öffnen.') }
    const f = await shell.openPath(voll)
    return f ? { fehler: f } : null
  })
  ipcMain.handle('laborbuch:rohdatenZeigen', async (_e, pfad: unknown) => {
    const voll = vault ? innerhalb(rohdatenOrte(vault).wurzel, pfad) : null
    if (!voll) return nichtDa()
    // Ordner öffnen, Dateien nur markieren: so wird nie etwas ausgeführt
    if (!statSync(voll).isDirectory()) {
      shell.showItemInFolder(voll)
      return null
    }
    const fehler = await shell.openPath(voll)
    return fehler ? { fehler } : null
  })
  // Export als PowerPoint oder PDF: Ort wählt der Nutzer im Dialog; geöffnet wird nur, was hier gerade gespeichert wurde
  const exportiert = new Set<string>()
  const fehlerText = (err: unknown) => (err instanceof Error ? err.message : String(err))
  const exportZiel = async (sender: Electron.WebContents, name: string, endung: 'pptx' | 'pdf' | 'csv' | 'png'): Promise<string | null> => {
    const vorschlag = basename(name).replace(/[^\w.\- ]/g, '_').replace(/\.(pptx|pdf|csv|png)$/i, '') + '.' + endung
    // Zum Testen ohne Dialog: nur mit markiertem Testordner und LABORBUCH_PPT_ZIEL (ein Ordner)
    const testZiel = process.env.LABORBUCH_PPT_ZIEL && vault && process.env.LABORBUCH_VAULT && existsSync(join(vault, '.laborbuch-testvault')) ? process.env.LABORBUCH_PPT_ZIEL : null
    if (testZiel) return join(testZiel, vorschlag)
    const fenster = BrowserWindow.fromWebContents(sender)
    const optionen = {
      defaultPath: join(vault ? dirname(vault) : app.getPath('documents'), vorschlag),
      filters: [endung === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : endung === 'png' ? { name: t('Bild (PNG)'), extensions: ['png'] } : endung === 'csv' ? { name: t('Tabelle (CSV)'), extensions: ['csv'] } : { name: 'PowerPoint', extensions: ['pptx'] }]
    }
    const wahl = fenster ? await dialog.showSaveDialog(fenster, optionen) : await dialog.showSaveDialog(optionen)
    return wahl.canceled || !wahl.filePath ? null : wahl.filePath
  }
  ipcMain.handle('laborbuch:pptSpeichern', async (e, daten: unknown, name: unknown) => {
    if (!(daten instanceof Uint8Array) || typeof name !== 'string') return { fehler: t('Ungültige Daten.') }
    const ziel = await exportZiel(e.sender, name, 'pptx')
    if (!ziel) return { abgebrochen: true as const }
    try {
      writeFileSync(ziel, daten)
      exportiert.add(ziel)
      return { pfad: ziel }
    } catch (err) {
      return { fehler: fehlerText(err) }
    }
  })
  // Stoffdatenbank als CSV (07.11.2026): mit BOM, damit Excel die Umlaute richtig liest
  ipcMain.handle('laborbuch:csvSpeichern', async (e, text: unknown, name: unknown) => {
    if (typeof text !== 'string' || typeof name !== 'string' || text.length > 20_000_000) return { fehler: t('Ungültige Daten.') }
    const ziel = await exportZiel(e.sender, name, 'csv')
    if (!ziel) return { abgebrochen: true as const }
    try {
      writeFileSync(ziel, '\ufeff' + text, 'utf8')
      exportiert.add(ziel)
      return { pfad: ziel }
    } catch (err) {
      return { fehler: fehlerText(err) }
    }
  })
  // PDF: die Seiten kommen als HTML (Bilder über lbdatei:), ein unsichtbares Fenster ohne JavaScript druckt sie
  ipcMain.handle('laborbuch:pdfSpeichern', async (e, html: unknown, name: unknown) => {
    if (typeof html !== 'string' || typeof name !== 'string') return { fehler: t('Ungültige Daten.') }
    const ziel = await exportZiel(e.sender, name, 'pdf')
    if (!ziel) return { abgebrochen: true as const }
    const seiten = join(app.getPath('temp'), `laborbuch-export-${process.pid}-${Date.now()}.html`)
    const druck = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    druck.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    druck.webContents.on('will-navigate', (ereignis) => ereignis.preventDefault())
    try {
      writeFileSync(seiten, html, 'utf8')
      // ohne die Vergrößerung der Oberfläche (sie gilt sonst für jedes Fenster der App)
      druck.webContents.setZoomFactor(1)
      await druck.loadFile(seiten)
      const pdf = await druck.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
      writeFileSync(ziel, pdf)
      exportiert.add(ziel)
      return { pfad: ziel }
    } catch (err) {
      return { fehler: fehlerText(err) }
    } finally {
      druck.destroy()
      rmSync(seiten, { force: true })
    }
  })
  // Notizbuch als Bild (Export PNG, Als Bild kopieren, Bild der Auswahl für Claude): die Fläche kommt als HTML (Bilder
  // über lbdatei:) in Bildpunkten, ein unsichtbares Fenster ohne JavaScript zeichnet sie
  ipcMain.handle('notizbuch:bild', async (_e, html: unknown, b: unknown, h: unknown) => {
    if (typeof html !== 'string' || html.length > 40_000_000 || typeof b !== 'number' || typeof h !== 'number') return { fehler: t('Ungültige Daten.') }
    const breite = Math.max(40, Math.min(8000, Math.round(b)))
    const hoehe = Math.max(40, Math.min(8000, Math.round(h)))
    const datei = join(app.getPath('temp'), `laborbuch-notizbuch-${process.pid}-${Date.now()}.html`)
    // Das Fenster selbst bleibt klein: unter Windows wird ein Fenster nicht größer als der Bildschirm, und capturePage
    // lieferte bis 0.91.0 nur diesen Ausschnitt (17.11.2026: Export abgeschnitten). Die Größe der Seite setzt das
    // Entwicklerprotokoll, aufgenommen wird die ganze Fläche.
    const w = new BrowserWindow({ show: false, width: Math.min(breite, 1200), height: Math.min(hoehe, 800), useContentSize: true, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } })
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    w.webContents.on('will-navigate', (x) => x.preventDefault())
    try {
      w.webContents.setZoomFactor(1)
      writeFileSync(datei, html, 'utf8')
      await w.loadFile(datei)
      const protokoll = w.webContents.debugger
      protokoll.attach('1.3')
      await protokoll.sendCommand('Emulation.setDeviceMetricsOverride', { width: breite, height: hoehe, deviceScaleFactor: 1, mobile: false })
      await new Promise((r) => setTimeout(r, 300))
      const aufnahme = (await protokoll.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: breite, height: hoehe, scale: 1 } })) as { data?: string }
      const png = aufnahme.data ? Buffer.from(aufnahme.data, 'base64') : null
      if (!png?.length) return { fehler: t('Das Bild ist leer geblieben.') }
      const groesse = nativeImage.createFromBuffer(png).getSize()
      if (groesse.width < breite - 1 || groesse.height < hoehe - 1) return { fehler: t('Das Bild ist kleiner als die Seite ({b} × {h} statt {B} × {H}).', { b: groesse.width, h: groesse.height, B: breite, H: hoehe }) }
      return { daten: new Uint8Array(png) }
    } catch (err) {
      return { fehler: fehlerText(err) }
    } finally {
      w.destroy()
      rmSync(datei, { force: true })
    }
  })
  ipcMain.handle('notizbuch:pngSpeichern', async (e, daten: unknown, name: unknown) => {
    if (!(daten instanceof Uint8Array) || typeof name !== 'string') return { fehler: t('Ungültige Daten.') }
    const ziel = await exportZiel(e.sender, name, 'png')
    if (!ziel) return { abgebrochen: true as const }
    try {
      writeFileSync(ziel, daten)
      exportiert.add(ziel)
      return { pfad: ziel }
    } catch (err) {
      return { fehler: fehlerText(err) }
    }
  })
  ipcMain.handle('laborbuch:exportOeffnen', async (_e, pfad: unknown) => {
    if (typeof pfad !== 'string' || !exportiert.has(pfad)) return { fehler: t('Unbekannte Datei.') }
    const fehler = await shell.openPath(pfad)
    return fehler ? { fehler } : null
  })
  ipcMain.handle('laborbuch:chrompotatoOeffnen', (_e, pfad: unknown, ionen: unknown) => {
    const orte = vault ? rohdatenOrte(vault) : null
    const voll = orte ? innerhalb(orte.wurzel, pfad) : null
    // erwartete Ionen (P4): nur Zahlen in einem sinnvollen Bereich und kurze Namen, höchstens acht
    const geprueft = Array.isArray(ionen)
      ? ionen
          .filter((x): x is { label: string; mz: number } => !!x && typeof x === 'object' && typeof (x as { label?: unknown }).label === 'string' && typeof (x as { mz?: unknown }).mz === 'number')
          .filter((x) => Number.isFinite(x.mz) && x.mz > 20 && x.mz < 20000)
          .slice(0, 8)
          .map((x) => ({ label: x.label.slice(0, 40), mz: x.mz }))
      : []
    return orte && voll ? oeffneInChrompotato(orte.wurzel, voll, normPfad(String(pfad)), geprueft) : nichtDa()
  })

  const zahl = (v: unknown, standard: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : standard)
  ipcMain.handle('terminal:start', (_e, cols: unknown, rows: unknown) => terminal?.start(zahl(cols, 80), zahl(rows, 24)) ?? null)
  ipcMain.handle('terminal:neustart', (_e, cols: unknown, rows: unknown) => terminal?.neustart(zahl(cols, 80), zahl(rows, 24)) ?? null)
  ipcMain.on('terminal:eingabe', (_e, daten: unknown) => {
    if (typeof daten === 'string') terminal?.eingabe(daten)
  })
  ipcMain.on('terminal:groesse', (_e, cols: unknown, rows: unknown) => terminal?.groesse(zahl(cols, 80), zahl(rows, 24)))

  const claudeZusatz = vault && schreiben ? await starteWerkzeuge(vault, schreiben, gefunden?.quelle ?? null) : []

  // Chat mit Claude (Claude Code unsichtbar im Hintergrund, siehe chat.ts); ohne Vault kein Chat
  chat = vault
    ? new ClaudeChat(findeClaude(), vault, claudeZusatz, app.getPath('userData'), (e) => {
        if (fenster && !fenster.isDestroyed()) fenster.webContents.send('chat:ereignis', e)
      })
    : null
  // Kontingent von Claude (5 Stunden und Woche) für die Anzeige unten im Chat; die Gespräche melden ihren Stand mit
  const kontingent = new KontingentWaechter(findeClaude(), app.getPath('userData'), (k) => {
    if (fenster && !fenster.isDestroyed()) fenster.webContents.send('chat:ereignis', { gespraech: '_allgemein', art: 'kontingent', kontingent: k })
  })
  chat?.beiKontingent((info) => kontingent.ereignis(info))
  // Fragen vom Handy an Claude: einzeln, nur mit den Laborbuch-Werkzeugen; nur eine laufende App antwortet
  // eine Antwort fürs Handy steht im selben Gespräch wie der Chat der App: der liest dann neu
  handyClaude = vault && claudeZusatz.length
    ? new HandyClaude(vault, findeClaude(), claudeZusatz, app.getPath('userData'), () => leseEinstellungen().handyClaude !== false, undefined, undefined, (nr) => chat?.aktualisiere(nr))
    : null
  handyClaude?.start()
  // Warten auf Messdaten (warten.ts, seit 11.11.2026): liegt Neues fertig da, schreibt die App in den Chat des Eintrags
  // und gibt Claude seinen Auftrag zurück; abgelaufen steht nur ein Hinweis im Chat
  if (vault && chat) {
    const c = chat
    wartenWaechter = new Waechter(
      vault,
      () => rohdatenOrte(vault),
      (o) => c.laufende().includes(o),
      async (w, neu) => {
        // neue Dateien der Wartezeit, die nicht passten (Auswertung der Chats vom 19.11.2026, Fund D 1)
        const andere = neuInDerWartezeit(rohdatenOrte(vault), w.seit, neu ?? [])
        if (!neu) {
          await c.vermerkeApp(
            w.ordner,
            t('Gewartet bis {bis}, aber es kamen keine neuen Messdaten ({was}).', { bis: new Date(w.bis).toLocaleString(), was: w.muster ?? w.nummern.join(', ') }) +
              (andere.length ? ' ' + t('Neu in der Wartezeit, aber unter anderem Namen: {liste}', { liste: andere.join(', ') }) : '')
          )
          setTimeout(() => c.wartenGeaendert(w.ordner), 500)
          return true
        }
        const text =
          `Die Messdaten, auf die du mit auf_rohdaten_warten gewartet hast, sind da: ${neu.join(', ')} (Pfade ab dem Nextcloud-Hauptordner). Dein Auftrag: ${w.auftrag}\nLies zuerst den Eintrag neu (eintrag_lesen).` +
          (andere.length ? `\nAußerdem neu in der Wartezeit (passte nicht zum Muster, prüfen, ob es dazugehört): ${andere.join(', ')}` : '')
        return !(await c.sendeApp(w.ordner, t('Neue Messdaten: {pfade}. Claude wertet sie aus.', { pfade: neu.join(', ') }), text))
      }
    )
    wartenWaechter.starte()
  }
  const keinChat = () => ({ fehler: t('Kein Laborbuch gefunden.') })
  // Gespräch: Ordner des Eintrags oder '_allgemein' (chat.ts prüft den Schlüssel)
  ipcMain.handle('chat:zustand', (_e, gespraech: unknown) =>
    chat?.zustand(gespraech) ?? { gespraech: '_allgemein', verfuegbar: false, ohneLaborbuch: !vault, sitzung: null, laeuft: false, modell: STANDARD_MODELL, denken: 'high', berechtigung: 'auto', kennungen: {}, nachrichten: [], erlaubnisse: [] }
  )
  ipcMain.handle('chat:sende', (_e, gespraech: unknown, text: unknown, kontext: unknown, bilder: unknown, ordner: unknown) => {
    if (!chat) return keinChat()
    const b = Array.isArray(bilder) ? bilder.filter((x): x is ChatBild => !!x && typeof x.typ === 'string' && typeof x.base64 === 'string') : []
    return chat.sende(gespraech, typeof text === 'string' ? text : '', typeof kontext === 'string' ? kontext.slice(0, 2000) : '', b, typeof ordner === 'string' ? ordner : undefined)
  })
  ipcMain.handle('chat:umformulieren', (_e, gespraech: unknown, alteId: unknown, text: unknown, kontext: unknown, ordner: unknown) => {
    if (!chat) return keinChat()
    if (typeof alteId !== 'string') return { fehler: 'Ungültige Frage.' }
    return chat.umformulieren(gespraech, alteId, typeof text === 'string' ? text : '', typeof kontext === 'string' ? kontext.slice(0, 2000) : '', typeof ordner === 'string' ? ordner : undefined)
  })
  ipcMain.on('chat:erlaube', (_e, anfrage: unknown, erlauben: unknown, immer: unknown) => {
    if (typeof anfrage === 'string') chat?.erlaube(anfrage, erlauben === true, immer === true)
  })
  ipcMain.on('chat:stopp', (_e, gespraech: unknown) => chat?.stopp(gespraech))
  ipcMain.handle('chat:neu', (_e, gespraech: unknown) => chat?.neu(gespraech))
  ipcMain.handle('chat:verlauf', (_e, gespraech: unknown) => chat?.verlauf(gespraech) ?? [])
  ipcMain.handle('chat:oeffne', (_e, gespraech: unknown, id: unknown) => chat?.oeffne(gespraech, id) ?? keinChat())
  ipcMain.handle('chat:laufende', () => chat?.laufende() ?? [])
  // Dateinamen in Claudes Antworten: welche es gibt (nur im Nextcloud-Hauptordner und im Laborbuch), öffnen oder im
  // Explorer zeigen (Wunsch vom 18.11.2026). Der Pfad wird beim Öffnen neu gesucht, nie vom Fenster übernommen.
  ipcMain.handle('chat:dateienFinden', (_e, texte: unknown, eintrag: unknown) => {
    const aus: Record<string, { ordner: boolean }> = {}
    if (!vault || !Array.isArray(texte)) return aus
    const nc = rohdatenOrte(vault).wurzel
    for (const x of texte.slice(0, 200)) {
      if (typeof x !== 'string') continue
      const p = chatDateiFinden(x, eintrag, vault, nc)
      if (p) aus[x] = { ordner: statSync(p).isDirectory() }
    }
    return aus
  })
  ipcMain.handle('chat:dateiOeffnen', async (_e, text: unknown, eintrag: unknown, wie: unknown) => {
    const p = vault ? chatDateiFinden(text, eintrag, vault, rohdatenOrte(vault).wurzel) : null
    if (!p) return { fehler: t('Die Datei ist nicht (mehr) zu finden.') }
    // im Explorer zeigen führt nie etwas aus; öffnen nur Ordner und Dateiarten ohne ausführbaren Inhalt
    if (wie === 'explorer' || !chatDateiOeffenbar(p)) {
      shell.showItemInFolder(p)
      return wie === 'explorer' ? null : { fehler: t('Diese Dateiart öffnet die App nicht selbst; sie ist im Explorer markiert.') }
    }
    const fehler = await shell.openPath(p)
    return fehler ? { fehler } : null
  })
  ipcMain.handle('chat:wartenBeenden', (_e, gespraech: unknown, id: unknown) => chat?.wartenBeenden(gespraech, id))
  ipcMain.handle('chat:modell', (_e, modell: unknown) => chat?.waehleModell(modell))
  ipcMain.handle('chat:denken', (_e, stufe: unknown) => chat?.waehleDenken(stufe))
  ipcMain.handle('chat:berechtigung', (_e, stufe: unknown) => chat?.waehleBerechtigung(stufe))
  // jetziger Stand gleich, ein neuer kommt als Ereignis (ohne Laborbuch kein Chat, dann auch keine Anzeige)
  ipcMain.handle('chat:kontingent', (_e, immer: unknown) => {
    if (!chat) return null
    void kontingent.frage(immer === true)
    return kontingent.aktuell()
  })

  const hauptfenster = () => {
    fenster = oeffneFenster(vault, claudeZusatz)
    // Änderungen von außen (Nextcloud, Claude Code im Terminal, Obsidian) gleich zeigen
    if (vault)
      beobachterStopp = beobachteLaborbuch(
        vault,
        (ordner) => {
          if (fenster && !fenster.isDestroyed()) fenster.webContents.send('laborbuch:geaendert', ordner)
          if (ordner === 'Eingang') {
            void handyClaude?.pruefe()
            // Gespräche je Eintrag liegen in Eingang\Claude: am anderen Rechner oder am Handy weitergeführt
            chat?.aktualisiere()
          }
        },
        400,
        // Notizbuchseiten (Claude zeichnet, anderer Rechner): die offene Seite lädt nach und führt zusammen
        (name) => fenster && !fenster.isDestroyed() && fenster.webContents.send('notizbuch:geaendert', name)
      )
  }

  // Beim ersten Start ein eigenes Willkommensfenster (Wunsch vom 28.10.2026: wie beim Einrichten eines neuen
  // Handys, noch ohne Laborbuch dahinter). Fertig oder Schließen führt ins Laborbuch; wurde dabei ein anderer
  // Laborbuch-Ordner gewählt, startet die App neu, damit alles mit ihm arbeitet.
  let willkommenErledigt = false
  const willkommenEnde = () => {
    if (willkommenErledigt) return
    willkommenErledigt = true
    schreibeEinstellungen({ eingerichtet: true, einrichtungStufe: EINRICHTUNG_STUFE })
    if (vaultJetzt() !== vault) {
      app.relaunch()
      app.exit(0)
      return
    }
    hauptfenster()
    const w = willkommen
    willkommen = null
    if (w && !w.isDestroyed()) w.close()
  }
  ipcMain.handle('einrichtung:willkommenFertig', () => willkommenEnde())
  // Einrichtung mit Claude (P11): aus dem Willkommensfenster weiter in die App, dort einmal die Einrichtung mit Claude
  // (über die Einstellungen, damit es auch nach einem Neustart für einen neu gewählten Laborbuch-Ordner gilt)
  ipcMain.handle('einrichtung:mitClaudeWeiter', () => {
    schreibeEinstellungen({ mitClaudeStart: true })
    willkommenEnde()
  })
  ipcMain.handle('einrichtung:mitClaudeAbholen', () => {
    const da = leseEinstellungen().mitClaudeStart === true
    if (da) schreibeEinstellungen({ mitClaudeStart: undefined })
    return da
  })
  // gemerkte Ansichten und Stoppuhren aus der Zeit unter file:// mitnehmen (einmal, speicherUmzug.ts)
  const umzug = devUrl ? null : await zieheSpeicherUm()
  if (umzug && umzug.meldung !== 'schon erledigt') console.log(`[speicher] Umzug nach lbapp://app: ${umzug.meldung}`)
  if (!einstellungen.eingerichtet && !selbsttest) {
    willkommen = oeffneWillkommen()
    // Schließen heißt: später einrichten; das Laborbuch geht trotzdem auf
    willkommen.on('close', () => willkommenEnde())
  } else hauptfenster()
  umzug?.fertig()
})

// Willkommensfenster: kleiner als das Laborbuch, mittig, dieselbe Oberfläche mit ?ansicht=willkommen
let willkommen: BrowserWindow | null = null
function oeffneWillkommen(): BrowserWindow {
  const w = new BrowserWindow({
    width: 980,
    height: 700,
    minWidth: 760,
    minHeight: 560,
    center: true,
    title: t('Laborbuch einrichten'),
    backgroundColor: '#F8F8F7',
    autoHideMenuBar: true,
    ...(existsSync(join(__dirname, '../../build/icon.png')) ? { icon: join(__dirname, '../../build/icon.png') } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (devUrl) w.loadURL(`${devUrl}?ansicht=willkommen`)
  else w.loadURL(oberflaechenAdresse('index.html', { ansicht: 'willkommen' }))
  return w
}

let beobachterStopp: (() => void) | null = null
app.on('before-quit', () => {
  wartenWaechter?.beende()
  beobachterStopp?.()
  terminal?.beenden()
  chat?.beenden()
  handyClaude?.stop()
  void mcp?.beenden()
})
// auch bei app.exit (Selbsttest) die Datei mit dem Schlüssel wegräumen
process.on('exit', () => {
  if (mcpDatei) rmSync(mcpDatei, { force: true })
})
app.on('window-all-closed', () => {
  terminal?.beenden()
  app.quit()
})
