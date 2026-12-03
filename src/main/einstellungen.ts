// Einstellungen dieses Rechners: wo das Laborbuch liegt, wo die Rohdaten liegen, ob die Einrichtung durch ist.
// Liegen im Benutzerordner der App (nicht in der Nextcloud), weil sie je Rechner und Person verschieden sind. Alles
// ist freiwillig; ohne Angaben sucht die App wie bisher (Nextcloud\Claude, Rohdaten daneben).
import { app } from 'electron'
import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppOrt, VerbundeneApp } from '../shared/typen'
import { pruefeApps, pruefeStandard } from './appsDaten.ts'
import { pruefeRohdatenArten } from '../shared/rohdaten.ts'
import { pruefeKatasterZuordnung, type KatasterZuordnung } from './kataster.ts'

export type Einstellungen = {
  vault?: string // Ordner, in dem der Ordner Laborbuch liegt
  rohdatenWurzel?: string // Hauptordner, in dem NMR und MS Data liegen (sonst der Ordner über dem Vault)
  rohdatenOrdner?: string[] // Namen der Rohdatenordner darin
  rohdatenArten?: Record<string, string> // welche Analytik in welchem dieser Ordner liegt (P11), sonst nach dem Namen
  kataster?: KatasterZuordnung[] // Bestandslisten mit fester Spaltenzuordnung (P11), sonst erkennt die App die Spalten
  mitClaudeStart?: boolean // im Willkommensfenster „Den Rest mit Claude einrichten“: beim nächsten Öffnen der App einmal die Einrichtung mit Claude
  eingerichtet?: boolean
  einrichtungStufe?: number // zuletzt durchlaufene Stufe der Einrichtung (EINRICHTUNG_STUFE); fehlt: 1
  kuerzel?: string // Kürzel für die Nummern eines leeren Laborbuchs, z. B. ST
  apps?: VerbundeneApp[] // verbundene Programme (apps.ts)
  standard?: Partial<Record<AppOrt, string>> // je Ort das gewählte Programm; fehlt: das eingebaute Werkzeug
  handyClaude?: boolean // Fragen vom Handy an Claude auf diesem Rechner beantworten (fehlt: ja), siehe handyClaude.ts
  lcmsAusRohdaten?: boolean // eine neuere Chrompotato-Datei im Rohdaten-Ordner statt der mitgelieferten verwenden (fehlt: nein)
  updatesGithub?: boolean // bei GitHub nach neuen Fassungen sehen (aktualisierung.ts), fehlt: ja
  sprache?: 'de' | 'en' // Sprache der Oberfläche auf diesem Rechner (fehlt: die des Systems), siehe shared/sprache.ts
  zoom?: number // Größe der ganzen Oberfläche auf diesem Rechner (fenstergroesse.ts), fehlt: ZOOM_VORGABE
  sicherungExtern?: string // Ordner auf einer externen Platte für eine zweite Sicherung (sicherungApp.ts); fehlt: nur lokal
  sicherungExternId?: string // Kennung der Marke auf dieser Platte (Laborbuch-Sicherungen/platte.json)
}

export function einstellungenPfad(): string {
  return join(app.getPath('userData'), 'einstellungen.json')
}

export function leseEinstellungen(): Einstellungen {
  try {
    const d = JSON.parse(readFileSync(einstellungenPfad(), 'utf8')) as Record<string, unknown>
    const e: Einstellungen = {}
    if (typeof d.vault === 'string' && d.vault.trim()) e.vault = d.vault
    if (typeof d.rohdatenWurzel === 'string' && d.rohdatenWurzel.trim()) e.rohdatenWurzel = d.rohdatenWurzel
    if (Array.isArray(d.rohdatenOrdner)) e.rohdatenOrdner = d.rohdatenOrdner.filter((x): x is string => typeof x === 'string' && !!x.trim())
    const arten = pruefeRohdatenArten(d.rohdatenArten)
    if (Object.keys(arten).length) e.rohdatenArten = arten
    const kataster = pruefeKatasterZuordnung(d.kataster)
    if (kataster.length) e.kataster = kataster
    if (d.mitClaudeStart === true) e.mitClaudeStart = true
    if (d.eingerichtet === true) e.eingerichtet = true
    if (typeof d.einrichtungStufe === 'number' && Number.isInteger(d.einrichtungStufe)) e.einrichtungStufe = d.einrichtungStufe
    if (typeof d.kuerzel === 'string' && /^[A-Z]{1,4}$/.test(d.kuerzel)) e.kuerzel = d.kuerzel
    const apps = pruefeApps(d.apps)
    if (apps.length) e.apps = apps
    const standard = pruefeStandard(d.standard, apps)
    if (Object.keys(standard).length) e.standard = standard
    if (typeof d.handyClaude === 'boolean') e.handyClaude = d.handyClaude
    if (d.lcmsAusRohdaten === true) e.lcmsAusRohdaten = true
    if (d.updatesGithub === false) e.updatesGithub = false
    if (d.sprache === 'de' || d.sprache === 'en') e.sprache = d.sprache
    if (typeof d.zoom === 'number' && d.zoom >= 0.7 && d.zoom <= 2) e.zoom = d.zoom
    if (typeof d.sicherungExtern === 'string' && d.sicherungExtern.trim()) e.sicherungExtern = d.sicherungExtern
    if (typeof d.sicherungExternId === 'string' && /^[0-9a-f]{8,64}$/.test(d.sicherungExternId)) e.sicherungExternId = d.sicherungExternId
    return e
  } catch {
    return {}
  }
}

// über eine Zwischendatei, damit nie eine halbe Datei liegen bleibt
export function schreibeEinstellungen(aenderung: Partial<Einstellungen>): Einstellungen {
  const neu = { ...leseEinstellungen(), ...aenderung }
  const pfad = einstellungenPfad()
  mkdirSync(dirname(pfad), { recursive: true })
  const zwischen = pfad + '.neu'
  writeFileSync(zwischen, JSON.stringify(neu, null, 2) + '\n', 'utf8')
  renameSync(zwischen, pfad)
  return neu
}
