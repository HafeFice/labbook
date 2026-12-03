// Die Anleitung der App für Claude (resources/anleitung/Anleitung_fuer_Claude.md). Sie kommt mit dem Installer und mit
// dem Anschluss für die Claude-App und wächst mit der App; persönliche Regeln und das Gedächtnis liegen im
// Laborbuch-Ordner und werden nur verknüpft (Wunsch vom 08.11.2026).
//
// Der Kern (bis <!-- SCHNITT -->) geht als Anweisung des MCP-Servers an Claude. Claude Code kürzt diese Anweisung auf
// 4096 Zeichen, deshalb ist der Kern höchstens KERN_MAX lang. Der Abschnitt „Ausführlich“ steht im Chat der App und am
// Handy mit in der Anweisung (dort wird nicht gekürzt), sonst liefert ihn das Werkzeug anleitung_lesen.
//
// Ohne Electron, weil der Anschluss (src/anschluss/server.ts) es ebenso braucht.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const APP_WISSEN_DATEI = 'Anleitung_fuer_Claude.md'
export const KERN_MAX = 3400
const SCHNITT = '<!-- SCHNITT -->'

export type AppWissen = { kern: string; ausfuehrlich: string; datei: string | null }

// Wenn die Datei fehlt (beschädigte Installation): das Nötigste, und Claude sieht, dass etwas fehlt
const NOTFALL: AppWissen = {
  kern: [
    'Die Anleitung der Laborbuch-App (Anleitung_fuer_Claude.md) fehlt in dieser Installation; sag das [Name].',
    'Bis dahin: Ins Laborbuch und ins Gedächtnis nur über diese Werkzeuge schreiben. Was [Name] eingetragen hat, nur auf [Name]s Wunsch ändern. Zahlen wörtlich, Berechnetes nicht als Wert eintragen. Strukturen, Sequenzen und Messdaten gehen an keinen externen Dienst.'
  ].join(' '),
  ausfuehrlich: 'Die ausführliche Anleitung fehlt in dieser Installation (Anleitung_fuer_Claude.md).',
  datei: null
}

// Kern und „Ausführlich“ aus dem Text der Datei; HTML-Kommentare (Hinweise für Entwickler) sieht Claude nicht
export function teileAppWissen(md: string): { kern: string; ausfuehrlich: string } {
  const i = md.indexOf(SCHNITT)
  const ohneKommentar = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n/g, '\n').trim()
  if (i < 0) return { kern: ohneKommentar(md), ausfuehrlich: '' }
  return { kern: ohneKommentar(md.slice(0, i)), ausfuehrlich: ohneKommentar(md.slice(i + SCHNITT.length)) }
}

let orte: string[] = []

// Wo die Datei liegt: im Hauptprozess der App unter resources/anleitung, im Anschluss neben server/index.js
export function setzeAppWissenOrte(dateien: (string | null | undefined)[]): void {
  orte = dateien.filter((d): d is string => !!d)
}

// Bei jedem Aufruf neu gelesen (klein), damit eine neue Fassung ohne Neustart gilt
export function appWissen(): AppWissen {
  for (const datei of orte) {
    try {
      const t = teileAppWissen(readFileSync(datei, 'utf8'))
      if (t.kern) return { ...t, datei }
    } catch {
      /* nächster Ort */
    }
  }
  return NOTFALL
}

// Leitfaden für die Einrichtung mit Claude (P11): liegt neben der Anleitung (Einrichtung_fuer_Claude.md) und kommt nur
// im Gespräch „Einrichtung“ des Chats mit
export const EINRICHTUNG_DATEI = 'Einrichtung_fuer_Claude.md'
export function einrichtungsLeitfaden(): string {
  for (const datei of orte) {
    try {
      const t = readFileSync(join(dirname(datei), EINRICHTUNG_DATEI), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\r\n/g, '\n').trim()
      if (t) return t
    } catch {
      /* nächster Ort */
    }
  }
  return 'Der Leitfaden für die Einrichtung (Einrichtung_fuer_Claude.md) fehlt in dieser Installation; sag das der Person und führe sie mit einrichtung_lesen Schritt für Schritt durch die acht Schritte.'
}
