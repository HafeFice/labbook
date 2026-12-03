// Wer darf den Hauptprozess aufrufen (Prüfung vor der Veröffentlichung vom 16.11.2026, W3: „Absender der Aufrufe
// prüfen“)? Nur die eigenen Seiten der App unter lbapp://app (oberflaecheAdresse.ts; im Entwicklungsstand der Server von
// electron-vite) und, für seine wenigen Kanäle, das LC-MS-Programm (Chrompotato) in seinem eigenen Fenster. Alles andere,
// etwa ein eingebetteter Rahmen, eine Datei unter file:// oder eine Seite, auf die ein Fehler umgeleitet hätte, wird
// abgewiesen. Seit der eigenen Adresse kommt keine Seite der App mehr von file://.
// Ohne Electron, damit es sich prüfen lässt; angewandt in absender.ts.
import { fileURLToPath } from 'node:url'
import { OBERFLAECHE_SCHEMA, eigeneHerkunft } from './oberflaecheAdresse.ts'

// Kanäle, die das Fenster des LC-MS-Programms braucht (preload/chrompotato.ts)
const CHROMPOTATO_KANAELE = /^(app:sprache|andock:[\w-]+|chrompotato:[\w-]+)$/

// url: Adresse des aufrufenden Rahmens; hauptrahmen: ob er der oberste Rahmen seines Fensters ist
export function vertrauteHerkunft(url: string | undefined, hauptrahmen: boolean, kanal: string, devUrl?: string): boolean {
  if (!url || !hauptrahmen) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  // die eigenen Seiten (index.html, nmr.html), nicht die leere Seite für den Umzug des Speichers
  if (u.protocol === `${OBERFLAECHE_SCHEMA}:`) return u.host === 'app' && /^\/(index|nmr)\.html$/i.test(u.pathname)
  if (eigeneHerkunft(url, devUrl)) return true
  if (u.protocol !== 'file:') return false
  let datei: string
  try {
    datei = fileURLToPath(u)
  } catch {
    return false
  }
  // das LC-MS-Programm: eine Chrompotato-Datei, wo immer sie liegt (mitgeliefert oder erlaubt aus dem Rohdaten-Ordner)
  return /[\\/]Chrompotato_v\d+(?:\.\d+)*\.html$/i.test(datei) && CHROMPOTATO_KANAELE.test(kanal)
}
