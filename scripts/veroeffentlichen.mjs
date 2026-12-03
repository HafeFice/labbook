// Legt den gebauten Installer als Update in die Nextcloud (Laborbuch\_Werkzeuge\Desktop-App), damit die App ihn
// anbietet (src/main/aktualisierung.ts), und seit 03.11.2026 auch in den OneDrive-Ordner Laborbuch-Updates, wenn es
// ihn gibt (für jemanden ohne Nextcloud, der diesen Ordner geteilt bekommt), und seit 05.11.2026 in den Nextcloud-
// Ordner Claude\Laborbuch-Updates, wenn es ihn gibt (in der Cloud geteilt, z. B. mit einem Kollegen). Je Ordner erst der Installer, zuletzt
// die Ankündigung aktualisierung.json mit Version, Größe und SHA-512; die App prüft beides, bevor sie etwas startet.
// Ältere Installer im Ordner bleiben nur mit der letzten Fassung davor, ältere werden entfernt (nur Dateien
// Laborbuch-Setup-<Version>.exe).
// Dazu die Verknüpfung Laborbuch.lnk zum Starten (wie sie der Installer neben sich anlegt), wenn sie noch fehlt,
// und Laborbuch.mcpb, der Anschluss für die Claude-App (Cowork), aus scripts/anschluss.mjs.
// Läuft nach "npm run installer" mit:
//   npm run veroeffentlichen
// Ziel anders (nur dorthin): Umgebungsvariable LB_UPDATE_ORDNER.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const wurzel = join(dirname(fileURLToPath(import.meta.url)), '..')
const version = JSON.parse(readFileSync(join(wurzel, 'package.json'), 'utf8')).version
const datei = `Laborbuch-Setup-${version}.exe`
const quelle = join(wurzel, 'dist', datei)
const nextcloud = join(homedir(), 'Nextcloud', 'Claude', 'Laborbuch', '_Werkzeuge', 'Desktop-App')
const geteilt = join(homedir(), 'Nextcloud', 'Claude', 'Laborbuch-Updates')
const onedrive = join(process.env.OneDrive || join(homedir(), 'OneDrive'), 'Laborbuch-Updates')

if (!existsSync(quelle)) {
  console.error(`${datei} fehlt in dist. Erst "npm run installer".`)
  process.exit(1)
}

let ziele
if (process.env.LB_UPDATE_ORDNER) {
  ziele = [process.env.LB_UPDATE_ORDNER]
  if (!existsSync(join(ziele[0], '..'))) {
    console.error(`Den Ordner ${join(ziele[0], '..')} gibt es nicht.`)
    process.exit(1)
  }
} else {
  ziele = []
  if (existsSync(join(nextcloud, '..'))) ziele.push(nextcloud)
  else console.log(`Nextcloud übersprungen: ${join(nextcloud, '..')} gibt es auf diesem Rechner nicht.`)
  // den OneDrive-Ordner nur, wenn er schon angelegt (und geteilt) ist
  if (existsSync(onedrive)) ziele.push(onedrive)
  else console.log(`OneDrive übersprungen: ${onedrive} gibt es auf diesem Rechner nicht.`)
  if (existsSync(geteilt)) ziele.push(geteilt)
  else console.log(`Geteilter Nextcloud-Ordner übersprungen: ${geteilt} gibt es auf diesem Rechner nicht.`)
  if (!ziele.length) {
    console.error('Kein Ziel gefunden. Ziel mit LB_UPDATE_ORDNER angeben.')
    process.exit(1)
  }
}

const sha512 = createHash('sha512').update(readFileSync(quelle)).digest('hex')
const groesse = statSync(quelle).size
const nummer = (n) => n.match(/^Laborbuch-Setup-(\d+)\.(\d+)\.(\d+)\.exe$/)?.slice(1).map(Number)

for (const ziel of ziele) {
  mkdirSync(ziel, { recursive: true })

  // Installer über eine Zwischendatei, damit Nextcloud oder OneDrive nie eine halbe Datei sieht
  const zwischen = join(ziel, `.${datei}.neu`)
  copyFileSync(quelle, zwischen)
  renameSync(zwischen, join(ziel, datei))

  const ankuendigung = { version, datei, groesse, sha512, veroeffentlicht: new Date().toISOString() }
  writeFileSync(join(ziel, 'aktualisierung.json.neu'), JSON.stringify(ankuendigung, null, 2) + '\n')
  renameSync(join(ziel, 'aktualisierung.json.neu'), join(ziel, 'aktualisierung.json'))

  // nur die neue und die Fassung davor behalten
  const alle = readdirSync(ziel)
    .filter((n) => nummer(n))
    .sort((a, b) => {
      const x = nummer(a)
      const y = nummer(b)
      return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
    })
  for (const alt of alle.slice(2)) {
    rmSync(join(ziel, alt))
    console.log(`entfernt: ${alt}`)
  }
  // Verknüpfung zum Starten mit dem Symbol der App; Pfade mit %LOCALAPPDATA%, damit sie auf jedem Rechner stimmt.
  // Der Installer legt die App unter Programs\laborbuch-app ab (Name des Pakets, nicht productName); bis 08.11.2026
  // stand hier Programs\Laborbuch, und eine vorhandene Verknüpfung wurde nie erneuert (Rückmeldung: „Wo ist denn die
  // Laborbuch.exe?“). Deshalb jedes Mal neu schreiben.
  const verknuepfung = join(ziel, 'Laborbuch.lnk')
  {
    const app = '%LOCALAPPDATA%\\Programs\\laborbuch-app'
    const skript = [
      '$v = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LB_LNK)',
      `$v.TargetPath = '${app}\\Laborbuch.exe'`,
      `$v.WorkingDirectory = '${app}'`,
      `$v.IconLocation = '${app}\\Laborbuch.exe,0'`,
      "$v.Description = 'Laborbuch'",
      '$v.Save()'
    ].join('; ')
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', skript], { env: { ...process.env, LB_LNK: verknuepfung }, windowsHide: true })
    console.log('Verknüpfung Laborbuch.lnk geschrieben')
  }
  const anschluss = join(wurzel, 'resources', 'anschluss', 'Laborbuch.mcpb')
  if (existsSync(anschluss)) {
    copyFileSync(anschluss, join(ziel, 'Laborbuch.mcpb'))
    console.log('Laborbuch.mcpb (Anschluss für die Claude-App) dazugelegt')
  }
  console.log(`veröffentlicht: ${datei} (${(groesse / 1e6).toFixed(1)} MB) nach ${ziel}`)
}
