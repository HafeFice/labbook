// Einrichtung: zeigt, was die App auf diesem Rechner findet (Laborbuch, Rohdaten, Claude Code, Chemikalienkataster,
// LC-MS-Programm, mitgeliefert oder neuer aus der Nextcloud), und lässt die Ordner wählen. Gewählte Orte stehen in den Einstellungen dieses Rechners
// (einstellungen.ts). Ein anderer Laborbuch-Ordner gilt erst nach einem Neustart der App.
import { artVon } from '../shared/rohdaten'
import { MESSFORMATE, artAusFunden, formatVonDatei, formatVonOrdner, messformat } from '../shared/messformate'
import { app, dialog, shell, type BrowserWindow, type IpcMain } from 'electron'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import * as pty from 'node-pty'
import type { EinrichtungStand, GedaechtnisAnlegen } from '../shared/typen'
import { CLAUDE_APP_LADEN, claudeMdBlock, claudeMdMitGedaechtnis, claudeMdVerbunden, coworkZeile, EINRICHTUNG_STUFE, projekteAusText, PROJEKT_FARBEN, WINGET_CLAUDE_CODE } from '../shared/einrichtung.ts'
import { leseMitStempel, schreibeSicher } from './sicherSchreiben.ts'
import { gueltigerName } from '../shared/person.ts'
import { anschlussMitOrdner, claudeAppDa, laborbuchAnschluss } from './claudeApp.ts'
import { gedaechtnisStand, legeGedaechtnisAn } from './gedaechtnisAnlegen.ts'
import { ANWEISUNG_NAMEN } from './gedaechtnis.ts'
import { Schreibzugriff } from './schreibzugriff.ts'
import { zipLies, zipVerzeichnis } from './zip.ts'
import { ladeLcmsVerzoegerung, ladeListeRoh, ladeLetzteNummer, ladeProjekteRoh, personAus, vaultAusOrdner, type VaultQuelle } from './laborbuch.ts'
import { kuerzelAus, naechsteNummer } from './neuerEintrag.ts'
import { rohdatenOrte, setzeRohdatenOrte } from './rohdaten.ts'
import { findeClaude } from './terminal.ts'
import { findeChemDraw } from './chemdraw.ts'
import { findeMestReNova } from './mestrenova.ts'
import { findeMsconvert } from './msconvert.ts'
import { findePython, vergissPython } from './auswertung.ts'
import { fehlendePakete, PYTHON_PAKETE, rechnerStand, richtePaketeEin, wingetDa, wingetInstalliere } from './rechner.ts'
import { bestandsDateien } from './kataster.ts'
import { registriereBestandsliste } from './bestandsliste.ts'
import { findeChrompotato, type ChrompotatoFund } from './chrompotato.ts'
import { leseEinstellungen, schreibeEinstellungen, type Einstellungen } from './einstellungen.ts'
import { zustaendigerRechner } from './handyClaude.ts'
import { sprache, t } from '../shared/sprache.ts'

const STANDARD_ORDNER = ['NMR', 'MS Data']

// beim Start: in der Einrichtung gewählte Rohdatenorte gelten vor denen des Obsidian-Moduls
export function wendeRohdatenAn(e: Einstellungen): void {
  setzeRohdatenOrte(e.rohdatenWurzel ? { wurzel: e.rohdatenWurzel, ordner: e.rohdatenOrdner?.length ? e.rohdatenOrdner : STANDARD_ORDNER } : null, e.rohdatenArten)
}

// der mit der App gelieferte Anschluss für die Claude-App (scripts/anschluss.mjs, im Installer unter resources)
function mitgelieferterAnschluss(): string | null {
  const p = app.isPackaged ? join(process.resourcesPath, 'anschluss', 'Laborbuch.mcpb') : join(app.getAppPath(), 'resources', 'anschluss', 'Laborbuch.mcpb')
  return existsSync(p) ? p : null
}
// ob ein Programm .mcpb-Dateien öffnet (unter Windows: Eintrag .mcpb in den Dateitypen); macOS: die Claude-App
function mcpbZugeordnet(): boolean {
  if (process.platform !== 'win32') return true
  try {
    execFileSync('reg.exe', ['query', 'HKCR\\.mcpb'], { stdio: 'ignore', windowsHide: true })
    return true
  } catch {
    return false
  }
}
function anschlussFassung(p: string | null): string | null {
  if (!p) return null
  try {
    const buf = readFileSync(p)
    const m = zipVerzeichnis(buf).find((e) => e.name === 'manifest.json')
    return m ? String(JSON.parse(zipLies(buf, m).toString('utf8')).version ?? '') || null : null
  } catch {
    return null
  }
}

function istOrdner(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

// Ordner im Rohdaten-Ordner zum Ankreuzen (Namen beliebig, z. B. „Spektren“ statt NMR); versteckte nicht
function unterordner(wurzel: string): string[] {
  try {
    return readdirSync(wurzel, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('$'))
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, 'de'))
      .slice(0, 80)
  } catch {
    return []
  }
}

// zum Testen umlenkbar (LABORBUCH_CLAUDE_MD), damit eine Testinstanz nie die echte CLAUDE.md der Person ändert
const CLAUDE_MD = () => process.env.LABORBUCH_CLAUDE_MD || join(homedir(), '.claude', 'CLAUDE.md')
function claudeMdText(): string {
  try {
    return readFileSync(CLAUDE_MD(), 'utf8')
  } catch {
    return ''
  }
}

// Verknüpfung auf dem Desktop (Wunsch vom 28.10.2026: in der Einrichtung anbieten, vorab angehakt). Der
// Installer legt sie unter dem Namen Laborbuch an; nur die installierte App kann sie anlegen (nicht der Entwicklungsstand)
const VERKNUEPFUNG = () => join(app.getPath('desktop'), 'Laborbuch.lnk')
const verknuepfungMoeglich = () => process.platform === 'win32' && app.isPackaged

export function einrichtungsStand(vault: string | null, quelle: VaultQuelle | null): EinrichtungStand {
  const e = leseEinstellungen()
  let nummern: string[] = []
  if (vault) {
    try {
      nummern = ladeListeRoh(vault).map((x) => x.nr)
    } catch {
      nummern = []
    }
  }
  const eintraege = nummern.length
  const orte = vault ? rohdatenOrte(vault) : e.rohdatenWurzel ? { wurzel: e.rohdatenWurzel, ordner: e.rohdatenOrdner ?? STANDARD_ORDNER } : null
  const wurzelDa = !!orte && istOrdner(orte.wurzel)
  let chrompotato: ChrompotatoFund | null = null
  let imOrdner: ChrompotatoFund | null = null
  try {
    chrompotato = findeChrompotato(e.lcmsAusRohdaten && wurzelDa && orte ? orte.wurzel : null)
    // die neueste Fassung im Rohdaten-Ordner, damit die Einrichtung sie zur Wahl stellen kann
    imOrdner = wurzelDa && orte ? findeChrompotato(orte.wurzel, null) : null
  } catch {
    chrompotato = null
  }
  const eingang = vault ? join(vault, 'Laborbuch', 'Eingang') : null
  let fotos = 0
  try {
    fotos = eingang ? readdirSync(eingang).filter((n) => /\.(png|jpe?g|gif|webp)$/i.test(n) && !n.startsWith('.')).length : 0
  } catch {
    fotos = 0
  }
  return {
    version: app.getVersion(),
    laborbuch: { pfad: vault, quelle, eintraege, gewaehlt: e.vault ?? null, vorschlag: standardOrdner() },
    rohdaten: {
      wurzel: orte?.wurzel ?? null,
      quelle: e.rohdatenWurzel ? 'einstellung' : 'laborbuch',
      ordner: (orte?.ordner ?? STANDARD_ORDNER).map((name) => {
        const da = wurzelDa && !!orte && istOrdner(join(orte.wurzel, name))
        if (!da || !orte) return { name, da }
        const ids = messdatenFunde(join(orte.wurzel, name))
        // fremd: darunter Formate, die die App findet und verknüpft, aber nicht selbst zeigt
        return { name, da, funde: ids.map((id) => messformat(id)!.text), fremd: ids.filter((id) => !messformat(id)!.lesbar).map((id) => messformat(id)!.text) }
      }),
      unterordner: wurzelDa && orte ? unterordner(orte.wurzel) : []
    },
    claude: { pfad: PROBE_LEER() ? null : findeClaude(), gedaechtnis: vault ? claudeMdVerbunden(claudeMdText(), join(vault, 'INDEX.md'), homedir()) : null },
    // alle Bestandslisten (seit 08.11.2026 auch Listen ohne Kopfzeile, z. B. die HU-Liste)
    kataster: (() => {
      const d = wurzelDa && orte ? bestandsDateien(orte.wurzel).map((x) => x.datei) : []
      // dazu Listen mit fester Spaltenzuordnung aus der Einrichtung mit Claude (P11), auch wenn sie woanders liegen
      const zugeordnet = (e.kataster ?? []).map((z) => z.datei)
      const gefunden = [...d]
      for (const z of zugeordnet) if (!d.some((x) => x.toLowerCase() === z.toLowerCase())) d.push(z)
      return { datei: d[0] ?? null, dateien: d, zugeordnet, gefunden }
    })(),
    chrompotato: {
      ...(chrompotato ? { datei: chrompotato.datei, version: chrompotato.version, eingebaut: chrompotato.eingebaut } : { datei: null }),
      ...(imOrdner ? { imOrdner: imOrdner.version } : {}),
      ausOrdner: e.lcmsAusRohdaten === true
    },
    eingang: { da: !!eingang && istOrdner(eingang), fotos, claude: e.handyClaude !== false, zustaendig: eingang ? zustaendigerRechner(eingang) : null },
    eingerichtet: e.eingerichtet === true,
    updatesGithub: e.updatesGithub !== false,
    nummer: {
      // ohne Einträge und ohne eingestelltes Kürzel leer: die Person muss eins wählen (Wahl vom 19.11.2026: „Kürzel machen wir verpflichtend“)
      kuerzel: kuerzelAus(nummern, e.kuerzel ?? ''),
      ausEintraegen: nummern.length > 0,
      naechste: naechsteNummer(nummern, vault ? ladeLetzteNummer(vault) : 0, e.kuerzel ?? '')
    },
    zeigen: e.eingerichtet !== true || (e.einrichtungStufe ?? 1) < EINRICHTUNG_STUFE,
    person: vault ? personAus(vault) : null,
    lcms: { verzoegerung: vault ? ladeLcmsVerzoegerung(vault) : null },
    // im Probelauf des Onboardings wie bei einem neuen Nutzer: noch kein Anschluss
    claudeApp: { da: claudeAppDa(), anschluss: PROBE() ? null : laborbuchAnschluss(), mitgeliefert: anschlussFassung(mitgelieferterAnschluss()) },
    gedaechtnis: vault ? gedaechtnisStand(vault) : null,
    coworkZeile: coworkZeile((vault && gedaechtnisStand(vault).anweisung) || ANWEISUNG_NAMEN[0], sprache() === 'en'),
    verknuepfung: { da: existsSync(VERKNUEPFUNG()), moeglich: verknuepfungMoeglich() }
  }
}

// Probelauf des Onboardings (Onboarding_ausprobieren.bat, Wunsch vom 16.11.2026)
const PROBE = () => process.env.LABORBUCH_PROBE === '1'
// Probelauf „leerer Rechner“ (Onboarding_ausprobieren_leerer_Rechner.bat): die App tut so, als fehlten Claude Code,
// Python, ChemDraw, MestReNova und ProteoWizard, damit der Entwickler sieht, was andere auf einem neuen Rechner sehen
const PROBE_LEER = () => PROBE() && process.env.LABORBUCH_PROBE_LEER === '1'

// Ordner, den „Hier anlegen“ im Willkommensfenster vorschlägt: Dokumente\Laborbuch; im Probelauf der leere Ordner
// neben dem Profil
export function standardOrdner(): string {
  return PROBE() ? join(app.getPath('userData'), '..', 'Probe-Laborbuch') : join(app.getPath('documents'), 'Laborbuch')
}

// Welche Messdaten liegen in einem Ordner? Erkannt an den Dateien, nicht am Namen des Ordners (Rückmeldung vom 16.11.2026: er
// wählte den Ordner mit den MS-Daten, die App meldete „MS Data (fehlt)“). Sieht höchstens drei Ebenen tief und 4000
// Einträge an, damit es auch auf einem großen Ordner schnell bleibt. Die Formate stehen in shared/messformate.ts.
export function messdatenFunde(ordner: string): string[] {
  const ids = new Set<string>()
  let rest = 4000
  const namen = (pfad: string): string[] => {
    try {
      return readdirSync(pfad)
    } catch {
      return []
    }
  }
  const geh = (pfad: string, tiefe: number): void => {
    let eintraege: import('node:fs').Dirent[]
    try {
      eintraege = readdirSync(pfad, { withFileTypes: true })
    } catch {
      return
    }
    for (const x of eintraege) {
      if (rest-- <= 0) return
      if (x.isDirectory()) {
        const f = formatVonOrdner(x.name, () => namen(join(pfad, x.name)))
        if (f) ids.add(f)
        else if (tiefe < 3) geh(join(pfad, x.name), tiefe + 1)
      } else {
        const f = formatVonDatei(x.name)
        if (f) ids.add(f)
      }
    }
  }
  geh(ordner, 0)
  return MESSFORMATE.filter((f) => ids.has(f.id)).map((f) => f.id)
}
export function messdatenIn(ordner: string): string[] {
  return messdatenFunde(ordner).map((id) => messformat(id)!.text)
}

// Gerüst des Gedächtnisses: nur was fehlt; neue Projekte kommen auch in die Projektliste des Laborbuchs (aus der
// Einrichtung und aus dem Werkzeug einrichtung_setzen, einrichtungClaude.ts)
export async function gedaechtnisAnlegen(vault: string, schreiben: Schreibzugriff, roh: unknown): Promise<{ angelegt: string[]; neueProjekte: string[]; hinweis?: string } | { fehler: string }> {
  const a = (roh ?? {}) as Partial<GedaechtnisAnlegen> & { farben?: Record<string, unknown> }
  const name = gueltigerName(a.name) ?? personAus(vault)
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  // Farbe je Projekt aus dem Willkommensfenster (16.11.2026), sonst die nächste freie
  const gewaehlt = (p: string): string | null => {
    const f = a.farben && typeof a.farben === 'object' ? a.farben[p] : null
    return typeof f === 'string' && /^#[0-9a-f]{6}$/i.test(f) ? f : null
  }
  // ohne Namen (Schritt übersprungen) nur die Projekte anlegen, die Notizen für Claude kommen später in der
  // Einrichtung (bis 16.11.2026 brach hier alles mit „Bitte zuerst oben den Namen eintragen“ ab, so bei Probelauf)
  if (!name) {
    const da = ladeProjekteRoh(vault).map((p) => p.name.toLowerCase())
    const neue = projekteAusText(text(a.projekte, 2000)).filter((p) => !da.includes(p.toLowerCase()))
    const vergeben0 = ladeProjekteRoh(vault).map((p) => p.farbe.toLowerCase())
    const frei0 = PROJEKT_FARBEN.filter((f) => !vergeben0.includes(f.toLowerCase()))
    const fehler0: string[] = []
    for (const [i, p] of neue.entries()) {
      const r = await schreiben.neuesProjekt({ name: p, farbe: gewaehlt(p) ?? frei0[i % Math.max(1, frei0.length)] ?? PROJEKT_FARBEN[i % PROJEKT_FARBEN.length] })
      if ('fehler' in r) fehler0.push(r.fehler)
    }
    return { angelegt: [], neueProjekte: neue, ...(fehler0.length ? { hinweis: fehler0.join(' ') } : {}) }
  }
  const antworten = {
    name,
    gebiet: text(a.gebiet, 200),
    projekte: projekteAusText(text(a.projekte, 2000)),
    sprache: a.sprache === 'Englisch' ? ('Englisch' as const) : ('Deutsch' as const),
    wuensche: text(a.wuensche, 2000)
  }
  let ergebnis: { angelegt: string[]; neueProjekte: string[] }
  try {
    ergebnis = legeGedaechtnisAn(vault, antworten, leseEinstellungen().kuerzel ?? 'ST')
  } catch (x) {
    return { fehler: t('Anlegen ging nicht: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
  }
  const vergeben = ladeProjekteRoh(vault).map((p) => p.farbe.toLowerCase())
  const frei = PROJEKT_FARBEN.filter((f) => !vergeben.includes(f.toLowerCase()))
  const fehler: string[] = []
  for (const [i, p] of ergebnis.neueProjekte.entries()) {
    const r = await schreiben.neuesProjekt({ name: p, farbe: gewaehlt(p) ?? frei[i % Math.max(1, frei.length)] ?? PROJEKT_FARBEN[i % PROJEKT_FARBEN.length] })
    if ('fehler' in r) fehler.push(r.fehler)
  }
  return { angelegt: ergebnis.angelegt, neueProjekte: ergebnis.neueProjekte, ...(fehler.length ? { hinweis: fehler.join(' ') } : {}) }
}

// Gibt zurück, welcher Laborbuch-Ordner jetzt gilt: Wird in der Einrichtung ein anderer gewählt, arbeiten Name,
// Gedächtnis und Anschluss gleich in diesem (das Willkommensfenster braucht das, Wunsch vom 28.10.2026); die
// übrige App liest ihn erst nach dem Neustart.
export function registriereEinrichtung(ipcMain: IpcMain, fenster: () => BrowserWindow | null, vault: string | null, quelle: VaultQuelle | null): () => string | null {
  const vaultBeimStart = vault
  const wechsle = (v: string) => {
    vault = v
    quelle = 'einstellung'
    schreiben = new Schreibzugriff(v, () => leseEinstellungen().kuerzel, (kuerzel) => schreibeEinstellungen({ kuerzel }))
  }
  ipcMain.handle('einrichtung:stand', () => einrichtungsStand(vault, quelle))
  registriereBestandsliste(ipcMain, fenster, () => einrichtungsStand(vault, quelle))

  // Laborbuch-Ordner wählen: der Ordner, in dem "Laborbuch" liegt, oder der Laborbuch-Ordner selbst
  ipcMain.handle('einrichtung:laborbuchWaehlen', async () => {
    const w = fenster()
    const r = w
      ? await dialog.showOpenDialog(w, { title: t('Ordner mit dem Laborbuch wählen'), properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ title: t('Ordner mit dem Laborbuch wählen'), properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return { abgebrochen: true }
    const gewaehlt = r.filePaths[0]
    const v = vaultAusOrdner(gewaehlt)
    if (!v) return { leer: gewaehlt }
    schreibeEinstellungen({ vault: v })
    wechsle(v)
    return { vault: v, neustart: v !== vaultBeimStart }
  })

  // neues, leeres Laborbuch in einem Ordner, den die Person eben gewählt hat (nur der Ordner Laborbuch wird angelegt)
  ipcMain.handle('einrichtung:laborbuchAnlegen', (_e, ordner: unknown) => {
    if (typeof ordner !== 'string' || !istOrdner(ordner)) return { fehler: t('Den Ordner gibt es nicht.') }
    if (existsSync(join(ordner, 'Laborbuch'))) return { fehler: t('Dort gibt es schon einen Ordner Laborbuch.') }
    try {
      mkdirSync(join(ordner, 'Laborbuch'))
    } catch (x) {
      return { fehler: String(x) }
    }
    schreibeEinstellungen({ vault: ordner })
    wechsle(ordner)
    return { vault: ordner, neustart: ordner !== vaultBeimStart }
  })

  // Laborbuch mit einem Klick am vorgeschlagenen Ort (Dokumente\Laborbuch): anlegen oder, wenn dort schon eins liegt,
  // dieses nehmen (16.11.2026; vorher gab es nur den Ordnerdialog, und wer ohne Wahl weiterklickte, kam nicht voran)
  ipcMain.handle('einrichtung:laborbuchStandard', () => {
    const ordner = standardOrdner()
    try {
      mkdirSync(join(ordner, 'Laborbuch'), { recursive: true })
    } catch (x) {
      return { fehler: t('Der Ordner ließ sich nicht anlegen: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
    }
    schreibeEinstellungen({ vault: ordner })
    wechsle(ordner)
    return { vault: ordner, neustart: ordner !== vaultBeimStart }
  })

  // Einen Ordner mit Messdaten dazunehmen (16.11.2026, Rückmeldung: „am besten sollte man auch 2 verschiedene Ordner angeben
  // können“). Gespeichert wird wie bisher ein gemeinsamer Oberordner und die Ordner darin; liegt der neue Ordner
  // woanders, wandert der Oberordner so weit nach oben, dass alle darin liegen.
  ipcMain.handle('einrichtung:messordnerDazu', async () => {
    const w = fenster()
    const r = w
      ? await dialog.showOpenDialog(w, { title: t('Ordner mit Messdaten wählen'), properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ title: t('Ordner mit Messdaten wählen'), properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return { abgebrochen: true }
    const neu = resolve(r.filePaths[0])
    const e0 = leseEinstellungen()
    const orte = e0.rohdatenWurzel ? { wurzel: e0.rohdatenWurzel, ordner: e0.rohdatenOrdner ?? [] } : vault ? rohdatenOrte(vault) : null
    // nur, was es wirklich gibt (die Vorgabe NMR und MS Data über dem Laborbuch fällt weg, wenn sie fehlt)
    const bisher = orte ? orte.ordner.map((o) => resolve(orte.wurzel, o)).filter((p) => istOrdner(p)) : []
    const alle = [...bisher.filter((p) => p.toLowerCase() !== neu.toLowerCase()), neu]
    // gemeinsamer Oberordner: der Ordner über dem ersten, so weit nach oben, bis alle darin liegen
    let wurzel = dirname(alle[0])
    const drin = (p: string) => {
      const rel = relative(wurzel, p)
      return !!rel && !rel.startsWith('..') && !isAbsolute(rel)
    }
    while (!alle.every(drin)) {
      const hoch = dirname(wurzel)
      if (hoch === wurzel) return { fehler: t('Die Ordner liegen auf verschiedenen Laufwerken. Bitte Ordner auf demselben Laufwerk wählen.') }
      wurzel = hoch
    }
    const ordner = alle.map((p) => relative(wurzel, p).split(sep).join('/'))
    // Sagt der Name des Ordners nicht, was darin liegt („Spektren“, „Daten“), entscheiden die Funde, solange sie
    // eindeutig sind (nur NMR oder nur MS). Die Zuordnung gilt für den obersten Ordner unter dem Oberordner; teilen
    // sich zwei gewählte Ordner denselben, bleibt sie weg. Was schon zugeordnet ist, bleibt.
    const arten: Record<string, string> = { ...(e0.rohdatenArten ?? {}) }
    alle.forEach((voll, i) => {
      const erster = ordner[i].split('/')[0]
      if (artVon(ordner[i]) !== 'sonstiges' || Object.keys(arten).some((k) => k.toLowerCase() === erster.toLowerCase())) return
      if (ordner.filter((o) => o.split('/')[0].toLowerCase() === erster.toLowerCase()).length > 1) return
      const art = artAusFunden(messdatenFunde(voll))
      if (art === 'NMR' || art === 'LCMS' || art === 'IR') arten[erster] = art
    })
    const e = schreibeEinstellungen({ rohdatenWurzel: wurzel, rohdatenOrdner: ordner, ...(Object.keys(arten).length ? { rohdatenArten: arten } : {}) })
    wendeRohdatenAn(e)
    return einrichtungsStand(vault, quelle)
  })
  ipcMain.handle('einrichtung:messordnerWeg', (_e, name: unknown) => {
    const e0 = leseEinstellungen()
    const orte = e0.rohdatenWurzel ? { wurzel: e0.rohdatenWurzel, ordner: e0.rohdatenOrdner ?? [] } : vault ? rohdatenOrte(vault) : null
    if (!orte || typeof name !== 'string') return { fehler: t('Ungültige Auswahl der Rohdaten-Ordner.') }
    const e = schreibeEinstellungen({ rohdatenWurzel: orte.wurzel, rohdatenOrdner: orte.ordner.filter((o) => o !== name) })
    wendeRohdatenAn(e)
    return einrichtungsStand(vault, quelle)
  })

  // Hauptordner der Rohdaten (z. B. die Nextcloud) wählen; gefundene Ordner NMR und MS Data werden übernommen
  ipcMain.handle('einrichtung:rohdatenWaehlen', async () => {
    const w = fenster()
    const r = w
      ? await dialog.showOpenDialog(w, { title: t('Ordner wählen, in dem deine Messdaten liegen'), properties: ['openDirectory'] })
      : await dialog.showOpenDialog({ title: t('Ordner wählen, in dem deine Messdaten liegen'), properties: ['openDirectory'] })
    if (r.canceled || !r.filePaths[0]) return { abgebrochen: true }
    const wurzel = r.filePaths[0]
    let unter: string[] = []
    try {
      unter = readdirSync(wurzel).filter((n) => istOrdner(join(wurzel, n)))
    } catch {
      unter = []
    }
    const gefunden = unter.filter((n) => /^(nmr|ms[ _-]?data|lc-?ms|hrms)$/i.test(n))
    const e = schreibeEinstellungen({ rohdatenWurzel: wurzel, rohdatenOrdner: gefunden.length ? gefunden : STANDARD_ORDNER })
    wendeRohdatenAn(e)
    return { wurzel, ordner: e.rohdatenOrdner }
  })

  // Unterordner mit Rohdaten ankreuzen (beliebige Namen, nur echte Ordner im gewählten Rohdaten-Ordner)
  ipcMain.handle('einrichtung:rohdatenOrdner', (_e, namen: unknown) => {
    const wurzel = leseEinstellungen().rohdatenWurzel ?? (vault ? rohdatenOrte(vault).wurzel : null)
    const gueltig = Array.isArray(namen) && namen.length > 0 && namen.length <= 80 &&
      namen.every((n) => typeof n === 'string' && n.length > 0 && !/[\\/]/.test(n) && n !== '.' && n !== '..' && !!wurzel && istOrdner(join(wurzel, n)))
    if (!wurzel || !gueltig) return { fehler: t('Ungültige Auswahl der Rohdaten-Ordner.') }
    const e = schreibeEinstellungen({ rohdatenWurzel: wurzel, rohdatenOrdner: namen as string[] })
    wendeRohdatenAn(e)
    return einrichtungsStand(vault, quelle)
  })

  // Claude Code außerhalb der App mit dem Gedächtnis verbinden: markierter Block mit Verweisen auf die Anweisungen
  // und INDEX.md am Ende von ~/.claude/CLAUDE.md; Vorhandenes bleibt, die alte Fassung wird vorher gesichert
  ipcMain.handle('einrichtung:claudeCodeGedaechtnis', async () => {
    if (!vault) return { fehler: t('Erst ein Laborbuch wählen.') }
    const index = join(vault, 'INDEX.md')
    if (!existsSync(index)) return { fehler: t('Im Laborbuch-Ordner fehlt noch INDEX.md; erst „Gedächtnis für Claude“ anlegen.') }
    const datei = CLAUDE_MD()
    try {
      const geladen = existsSync(datei) ? await leseMitStempel(datei) : null
      const alt = geladen?.text ?? ''
      if (claudeMdVerbunden(alt, index, homedir())) return einrichtungsStand(vault, quelle)
      mkdirSync(dirname(datei), { recursive: true })
      if (alt) writeFileSync(`${datei}.vor-laborbuch-${Date.now()}`, alt, { flag: 'wx' })
      const anweisung = gedaechtnisStand(vault).anweisung
      await schreibeSicher(datei, claudeMdMitGedaechtnis(alt, claudeMdBlock(anweisung ? join(vault, anweisung) : null, index, homedir())), geladen?.stempel ?? null)
      return einrichtungsStand(vault, quelle)
    } catch (x) {
      return { fehler: t('CLAUDE.md ließ sich nicht schreiben: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
    }
  })

  ipcMain.handle('einrichtung:rohdatenZuruecksetzen', () => {
    const e = schreibeEinstellungen({ rohdatenWurzel: undefined, rohdatenOrdner: undefined })
    wendeRohdatenAn(e)
    return true
  })

  ipcMain.handle('einrichtung:kuerzel', (_e, k: unknown) => {
    if (typeof k !== 'string' || !/^[A-Z]{1,4}$/.test(k)) return { fehler: t('Ein bis vier Großbuchstaben, z. B. ST.') }
    schreibeEinstellungen({ kuerzel: k })
    return einrichtungsStand(vault, quelle)
  })

  // Fragen vom Handy an Claude auf diesem Rechner beantworten (siehe handyClaude.ts)
  ipcMain.handle('einrichtung:updatesGithub', (_e, an: unknown) => {
    schreibeEinstellungen({ updatesGithub: an === false ? false : undefined })
    return einrichtungsStand(vault, quelle)
  })
  ipcMain.handle('einrichtung:lcmsAusRohdaten', (_e, an: unknown) => {
    schreibeEinstellungen({ lcmsAusRohdaten: an === true ? true : undefined })
    return einrichtungsStand(vault, quelle)
  })
  ipcMain.handle('einrichtung:handyClaude', (_e, an: unknown) => {
    schreibeEinstellungen({ handyClaude: an === true })
    return einrichtungsStand(vault, quelle)
  })

  // Ordner Laborbuch\Eingang für Fotos vom Handy, nur auf Knopfdruck
  ipcMain.handle('einrichtung:eingangAnlegen', () => {
    if (!vault) return { fehler: t('Erst ein Laborbuch wählen.') }
    try {
      mkdirSync(join(vault, 'Laborbuch', 'Eingang'), { recursive: true })
    } catch (x) {
      return { fehler: String(x) }
    }
    return einrichtungsStand(vault, quelle)
  })

  ipcMain.handle('einrichtung:fertig', () => {
    schreibeEinstellungen({ eingerichtet: true, einrichtungStufe: EINRICHTUNG_STUFE })
    return true
  })
  // geschlossen ohne "Fertig": die neuen Schritte gelten als gesehen, sonst käme die Einrichtung bei jedem Start
  // wieder (Rückmeldung vom 28.10.2026); wer noch nie eingerichtet hat, bekommt sie weiter beim Start
  ipcMain.handle('einrichtung:gesehen', () => {
    schreibeEinstellungen({ einrichtungStufe: EINRICHTUNG_STUFE })
    return true
  })

  let schreiben = vault ? new Schreibzugriff(vault, () => leseEinstellungen().kuerzel, (kuerzel) => schreibeEinstellungen({ kuerzel })) : null

  // Name der Person (so nennt Claude sie; steht im Laborbuch und gilt auf jedem Rechner damit)
  ipcMain.handle('einrichtung:person', async (_e, name: unknown) => {
    if (!schreiben) return { fehler: t('Erst ein Laborbuch wählen.') }
    const r = await schreiben.setzePerson(name)
    return 'fehler' in r ? r : einrichtungsStand(vault, quelle)
  })

  // LC-MS-Anlage: Verzögerung zwischen UV und MS in Minuten (steht im Laborbuch, gilt auf jedem Rechner damit)
  ipcMain.handle('einrichtung:lcmsVerzoegerung', async (_e, v: unknown) => {
    if (!schreiben) return { fehler: t('Erst ein Laborbuch wählen.') }
    const r = await schreiben.setzeLcmsVerzoegerung(v)
    return 'fehler' in r ? r : einrichtungsStand(vault, quelle)
  })

  // Gerüst des Gedächtnisses: nur was fehlt; neue Projekte kommen auch in die Projektliste des Laborbuchs
  ipcMain.handle('einrichtung:gedaechtnis', async (_e, roh: unknown) => {
    if (!vault || !schreiben) return { fehler: t('Erst ein Laborbuch wählen.') }
    const r = await gedaechtnisAnlegen(vault, schreiben, roh)
    return 'fehler' in r ? r : { ...r, stand: einrichtungsStand(vault, quelle) }
  })

  // Anschluss für die Claude-App: mit dem eigenen Laborbuch-Ordner als Vorgabe in den Benutzerordner der App legen und
  // öffnen; die Claude-App zeigt dann ihren Dialog zum Installieren. Kennt Windows kein Programm für .mcpb oder geht
  // das Öffnen nicht, zeigt der Explorer die Datei (dann in der Claude-App unter Einstellungen > Erweiterungen
  // hineinziehen). Die Claude-App für Windows meldet sich nur für claude:// an, nicht für .mcpb (Claude 4.4212 am
  // 30.10.2026); Öffnen hieße dort, dass Windows nach einem Programm fragt (zweiter Rechner des Nutzers).
  ipcMain.handle('einrichtung:anschluss', async () => {
    const q = mitgelieferterAnschluss()
    if (!q) return { fehler: t('Der Anschluss fehlt in dieser Installation.') }
    // im Probelauf bleibt der Anschluss der echten Claude-App, wie er ist
    if (PROBE()) return { datei: '', geoeffnet: false, probe: true }
    if (!vault) return { fehler: t('Erst ein Laborbuch wählen.') }
    const ziel = join(app.getPath('userData'), 'anschluss', 'Laborbuch.mcpb')
    try {
      mkdirSync(join(ziel, '..'), { recursive: true })
      writeFileSync(ziel, anschlussMitOrdner(readFileSync(q), vault))
    } catch (x) {
      return { fehler: t('Die Datei für die Claude-App ließ sich nicht anlegen: {fehler}', { fehler: x instanceof Error ? x.message : String(x) }) }
    }
    const fehler = mcpbZugeordnet() ? await shell.openPath(ziel) : 'kein Programm für .mcpb'
    if (fehler) {
      shell.showItemInFolder(ziel)
      return { datei: ziel, geoeffnet: false }
    }
    return { datei: ziel, geoeffnet: true }
  })

  // Ein sichtbares PowerShell-Fenster mit einem Befehl, über „start“ wie ChemDraw (chemdraw.ts). Direkt abgekoppelt
  // gestartet hat PowerShell keine Konsole und beendet sich sofort, ohne den Befehl auszuführen: So tat „Anmelden“ bei
  // einer zweiten Nutzerin nichts (03.11.2026), und beim Nachstellen lief auch „Installieren“ so nie. Der Befehl darf keine
  // doppelten Anführungszeichen und kein % enthalten (cmd.exe liest die Zeile).
  const konsole = (titel: string, befehl: string): boolean => {
    if (/["%]/.test(befehl) || /["%]/.test(titel)) return false
    try {
      spawn('cmd.exe', ['/d', '/s', '/c', `start "${titel}" powershell.exe -NoExit -NoProfile -Command "${befehl}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
      return true
    } catch {
      return false
    }
  }

  // Claude Code installieren: in einem eigenen, sichtbaren Fenster (winget zeigt dort, was es tut, und fragt selbst
  // nach den Bedingungen); danach "Erneut prüfen"
  ipcMain.handle('einrichtung:claudeCode', () => konsole('Claude Code installieren', WINGET_CLAUDE_CODE))

  // Was auf diesem Rechner da ist (rechner.ts), und das Fehlende ohne Fenster nachholen: Claude Code und Python über
  // winget, die Python-Pakete der Auswertung über pip. Im Probelauf des Onboardings wird nichts installiert.
  const finde = { python: findePython, chemdraw: findeChemDraw, mestrenova: findeMestReNova, msconvert: () => findeMsconvert(), claude: findeClaude }
  ipcMain.handle('einrichtung:rechner', () => {
    if (PROBE_LEER()) return rechnerStand({ python: () => null, chemdraw: () => null, mestrenova: () => null, msconvert: () => null, claude: () => null })
    vergissPython()
    return rechnerStand(finde)
  })
  let installiert = false
  ipcMain.handle('einrichtung:installiere', async (_e, was: unknown) => {
    if (was !== 'claude' && was !== 'python' && was !== 'pakete') return { fehler: t('Ungültige Auswahl.') }
    if (PROBE()) return { probe: true }
    if (installiert) return { fehler: t('Es läuft schon eine Installation.') }
    installiert = true
    try {
      if (was === 'pakete') {
        vergissPython()
        const py = findePython()
        if (!py) return { fehler: t('Python wurde auf diesem Rechner nicht gefunden.') }
        const fehlt = await fehlendePakete(py)
        return await richtePaketeEin(py, fehlt ?? PYTHON_PAKETE.map((x) => x.pip))
      }
      if (!wingetDa()) return { fehler: t('winget (die Paketverwaltung von Windows) fehlt auf diesem Rechner.') }
      const r = await wingetInstalliere(was)
      vergissPython()
      return r
    } finally {
      installiert = false
    }
  })
  ipcMain.handle('einrichtung:proteowizardSeite', () => shell.openExternal('https://proteowizard.sourceforge.io/download.html'))

  // Ist Claude Code angemeldet? Ohne Anmeldung antwortet der Chat nicht, und das sah man bisher nirgends (zweite Nutzerin,
  // 03.11.2026). „claude auth status“ gibt JSON mit loggedIn aus, auch wenn es nicht angemeldet ist; null, wenn sich das
  // nicht feststellen lässt (dann zeigt die Einrichtung nichts dazu)
  ipcMain.handle('einrichtung:claudeAngemeldet', () => {
    const p = findeClaude()
    if (!p) return Promise.resolve(null)
    const cmd = /\.cmd$/i.test(p)
    return new Promise<boolean | null>((fertig) => {
      execFile(cmd ? `"${p}"` : p, ['auth', 'status', '--json'], { timeout: 20000, windowsHide: true, shell: cmd }, (_fehler, ausgabe) => {
        try {
          const j = JSON.parse(String(ausgabe)) as { loggedIn?: unknown }
          fertig(typeof j.loggedIn === 'boolean' ? j.loggedIn : null)
        } catch {
          fertig(null)
        }
      })
    })
  })

  // Anmelden: „claude auth login“ läuft unsichtbar in der App und öffnet die Anmeldung im Browser (Claude-Abo, auch
  // Team). Bis 16.11.2026 in einem sichtbaren PowerShell-Fenster (Rückmeldung: „verstört vermutlich die meisten User“). Die
  // Adresse der Anmeldung und ein Feld für den Code, falls die Seite einen zeigt, stehen im Willkommensfenster.
  let anmeldung: { prozess: pty.IPty; text: string; laeuft: boolean } | null = null
  const anmeldeStand = () => {
    const klar = (anmeldung?.text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1b\][^\x07]*\x07/g, '')
    const m = /https:\/\/[^\s]+/.exec(klar)
    return { laeuft: !!anmeldung?.laeuft, url: m ? m[0] : null, code: /paste code/i.test(klar) }
  }
  ipcMain.handle('einrichtung:claudeAnmelden', () => {
    const p = findeClaude()
    if (!p) return false
    try {
      anmeldung?.prozess.kill()
    } catch {
      /* schon beendet */
    }
    try {
      const cmd = p.toLowerCase().endsWith('.cmd')
      const prozess = pty.spawn(cmd ? 'cmd.exe' : p, [...(cmd ? ['/c', p] : []), 'auth', 'login', '--claudeai'], { name: 'xterm-256color', cols: 2000, rows: 30, cwd: app.getPath('userData'), env: process.env as Record<string, string> })
      const a = { prozess, text: '', laeuft: true }
      anmeldung = a
      prozess.onData((x) => (a.text = (a.text + x).slice(-20000)))
      prozess.onExit(() => (a.laeuft = false))
      // nach zehn Minuten ohne Abschluss beenden
      setTimeout(() => {
        if (a.laeuft) {
          try {
            prozess.kill()
          } catch {
            /* schon beendet */
          }
        }
      }, 600000).unref()
      return true
    } catch {
      return false
    }
  })
  ipcMain.handle('einrichtung:claudeAnmeldeStand', () => anmeldeStand())
  // die Adresse noch einmal im Browser öffnen (falls er nicht von selbst aufging)
  ipcMain.handle('einrichtung:claudeAnmeldeOeffnen', () => {
    const u = anmeldeStand().url
    if (u && /^https:\/\/(claude\.ai|claude\.com|[a-z.]*anthropic\.com)\//.test(u)) void shell.openExternal(u)
    return !!u
  })
  // Code von der Anmeldeseite an Claude Code weitergeben
  ipcMain.handle('einrichtung:claudeAnmeldeCode', (_e, code: unknown) => {
    if (!anmeldung?.laeuft || typeof code !== 'string' || !/^[\w#.~-]{4,400}$/.test(code.trim())) return false
    anmeldung.prozess.write(code.trim() + '\r')
    return true
  })

  ipcMain.handle('einrichtung:claudeAppLaden', () => shell.openExternal(CLAUDE_APP_LADEN))

  // Verknüpfung auf dem Desktop anlegen (eine vorhandene bleibt, wie sie ist)
  ipcMain.handle('einrichtung:verknuepfung', () => {
    if (!verknuepfungMoeglich()) return { fehler: t('Das geht nur in der installierten App.') }
    const ziel = VERKNUEPFUNG()
    if (!existsSync(ziel)) {
      const ok = shell.writeShortcutLink(ziel, 'create', { target: process.execPath, icon: process.execPath, iconIndex: 0, description: 'Laborbuch' })
      if (!ok) return { fehler: t('Die Verknüpfung ließ sich nicht anlegen.') }
    }
    return einrichtungsStand(vault, quelle)
  })

  ipcMain.handle('einrichtung:neuStarten', () => {
    app.relaunch()
    app.exit(0)
  })
  return () => vault
}
