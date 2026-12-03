// Laborbuch-Anschluss für die Claude-App (Wunsch vom 25.10.2026: Cowork und Laborbuch sollen verbunden sein,
// in beide Richtungen). Dieselben Werkzeuge wie im Chat der Laborbuch-App, als lokaler MCP-Server über stdio; die
// Claude-App startet ihn als Desktop-Erweiterung (Laborbuch.mcpb, gebaut von scripts/anschluss.mjs), auch wenn die
// Laborbuch-App zu ist. Geschrieben wird mit denselben Schutzregeln (Zeitstempel, Markierung, Nachlesen); läuft die
// App gleichzeitig, sieht sie die Änderung über ihre Dateibeobachtung.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { anweisungsDatei, chatAnleitung } from '../main/gedaechtnis.ts'
import { mcpAntwort, mcpBeantworte, type Nachricht } from '../main/mcp.ts'
import { Schreibzugriff } from '../main/schreibzugriff.ts'
import { laborbuchWerkzeuge } from '../main/werkzeuge.ts'
import { fuerLaborbuch, personAus } from '../main/laborbuch.ts'
import { anweisungsMarke } from '../shared/person.ts'
import { APP_WISSEN_DATEI, appWissen, setzeAppWissenOrte } from '../main/appWissen.ts'
import { setzeAuswertungOrte } from '../main/auswertung.ts'

// Oberfläche: steht vor dem Kern der Anleitung, damit beides in die ersten 4096 Zeichen passt (so weit liest Claude
// Code die Anweisung eines MCP-Servers). Die persönlichen Anweisungen und INDEX.md folgen danach; wo gekürzt wird, liest Claude
// sie selbst mit notiz_lesen.
const hinweis = (anw: string | null, marke: string) =>
  [
    'Du arbeitest über den Laborbuch-Anschluss in der Claude-App (Cowork, Claude Code), nicht im Chat der Laborbuch-App. Es gibt keinen laborbuch-kontext: welcher Eintrag gemeint ist, sagt [Name]; das Projekt steht im Eintrag (eintrag_lesen), seine Startseite in INDEX.md.',
    `Stehen am Ende dieser Anweisung nicht [Name]s Anweisungen (<${marke}>) und INDEX.md (<gedaechtnis-einstieg>), liest du ${anw ? `${anw} und INDEX.md` : 'INDEX.md'} zu Beginn mit notiz_lesen. Notizen liest du mit notiz_lesen, wenn der Ordner hier nicht freigegeben ist.`
  ].join(' ')

function version(): string {
  try {
    return String(JSON.parse(readFileSync(join(__dirname, '..', 'manifest.json'), 'utf8')).version ?? '0')
  } catch {
    return '0'
  }
}

const vault = process.env.LABORBUCH_VAULT?.trim() || join(homedir(), 'Nextcloud', 'Claude')
if (!existsSync(join(vault, 'Laborbuch'))) process.stderr.write(`Laborbuch-Anschluss: In ${vault} gibt es keinen Ordner Laborbuch. Bitte in den Einstellungen der Erweiterung den Laborbuch-Ordner wählen (z. B. Nextcloud\\Claude oder OneDrive\\Claude).\n`)

// Die Anleitung liegt im Bundle neben server/index.js; LABORBUCH_ANLEITUNG nur für den Test, der server.ts ungebündelt
// startet (dort gibt es kein __dirname)
setzeAppWissenOrte([process.env.LABORBUCH_ANLEITUNG?.trim(), typeof __dirname === 'string' ? join(__dirname, '..', APP_WISSEN_DATEI) : null])
// Auswerteskript (nmr_auswerten, lcms_auswerten) wie die Anleitung neben server/
setzeAuswertungOrte([process.env.LABORBUCH_AUSWERTUNG?.trim(), typeof __dirname === 'string' ? join(__dirname, '..', 'auswertung.py') : null])
const wissen = appWissen()
if (!wissen.datei) process.stderr.write(`Laborbuch-Anschluss: ${APP_WISSEN_DATEI} fehlt im Anschluss; bitte in der Laborbuch-App unter Einrichtung den Anschluss erneuern.\n`)

const werkzeuge = laborbuchWerkzeuge(vault, new Schreibzugriff(vault), () => undefined)
let anw: string | null = null
try {
  anw = anweisungsDatei(vault)
} catch {
  /* ohne Anweisungsdatei */
}
const vorn = `${hinweis(anw, anweisungsMarke(personAus(vault)))}\n\n${wissen.kern}`
let anleitung = fuerLaborbuch(vorn, vault)
try {
  anleitung = chatAnleitung(vault, `${vorn}\n\n${wissen.ausfuehrlich}`)
} catch {
  /* ohne Anweisungen und INDEX.md: dann nur die festen Texte */
}
const antworte = mcpAntwort(werkzeuge, anleitung, version())

// eine Nachricht je Zeile, Antworten ebenso; Meldungen nur nach stderr, stdout gehört dem Protokoll
const zeilen = createInterface({ input: process.stdin })
zeilen.on('line', (zeile) => {
  if (!zeile.trim()) return
  let n: Nachricht | Nachricht[]
  try {
    n = JSON.parse(zeile)
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Kein gültiges JSON.' } }) + '\n')
    return
  }
  const liste = Array.isArray(n) ? n : [n]
  void Promise.all(liste.map((x) => mcpBeantworte(antworte, x))).then((antworten) => {
    const da = antworten.filter((a) => a !== null)
    if (!da.length) return
    process.stdout.write(JSON.stringify(Array.isArray(n) ? da : da[0]) + '\n')
  })
})
zeilen.on('close', () => process.exit(0))
