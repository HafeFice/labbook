// Dateien, die Claude im Chat nennt, finden und öffnen (Wunsch vom 18.11.2026: Klick öffnet, Rechtsklick bietet
// „Öffnen“ und „Im Explorer zeigen“). Gesucht wird nur im Nextcloud-Hauptordner und im Laborbuch, nie darüber hinaus
// (auch nicht über Verknüpfungen). Geöffnet werden nur Dateiarten, bei denen nichts ausgeführt wird; alles andere wird
// im Explorer markiert.
import { existsSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { mitProgrammOeffenbar } from '../shared/rohdaten.ts'
import { gueltigerOrdner } from './laborbuch.ts'

function drin(wurzel: string, ziel: string): boolean {
  try {
    const r = relative(realpathSync(wurzel), realpathSync(ziel))
    return !!r && !r.startsWith('..') && !isAbsolute(r)
  } catch {
    return false
  }
}

// text: wie im Chat (mit / oder \, auch absolut); eintrag: Ordner des offenen Eintrags unter Laborbuch\, dort und in
// seinen Dateien wird zuerst gesucht; dann im Laborbuch (vault), in Laborbuch\Laborbuch und im Nextcloud-Hauptordner
export function chatDateiFinden(text: unknown, eintrag: unknown, vault: string, nextcloud: string): string | null {
  if (typeof text !== 'string') return null
  let x = text
    .trim()
    .replace(/^["'„“‚‘]+|["'“”‘’.,;:]+$/g, '')
    .replace(/\\/g, '/')
  if (!x || x.length > 300 || /[\0<>|"*?]/.test(x)) return null
  const wurzeln = [nextcloud, vault]
  const erlaubt = (p: string) => existsSync(p) && wurzeln.some((w) => drin(w, p))
  if (/^[A-Za-z]:\//.test(x) || isAbsolute(x)) {
    const p = resolve(x)
    return erlaubt(p) ? p : null
  }
  x = x.replace(/^\.\//, '')
  const basen: string[] = []
  if (typeof eintrag === 'string' && gueltigerOrdner(eintrag)) basen.push(join(vault, 'Laborbuch', eintrag), join(vault, 'Laborbuch', eintrag, 'Dateien'))
  basen.push(vault, join(vault, 'Laborbuch'), nextcloud)
  for (const b of basen) {
    const p = resolve(b, x)
    if (erlaubt(p)) return p
  }
  return null
}

// Öffnen mit dem zugeordneten Programm: Ordner (Explorer) und Dateiarten ohne ausführbaren Inhalt
const AUCH = new Set(['md', 'webp'])
export function chatDateiOeffenbar(pfad: string): boolean {
  try {
    if (statSync(pfad).isDirectory()) return true
  } catch {
    return false
  }
  const m = /\.([a-z0-9]+)$/i.exec(pfad)
  return mitProgrammOeffenbar(pfad) || (!!m && AUCH.has(m[1].toLowerCase()))
}
