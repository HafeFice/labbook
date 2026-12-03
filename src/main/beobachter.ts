// Änderungen im Laborbuch-Ordner von außen bemerken (anderer Rechner über die Nextcloud, Claude Code im Terminal,
// Obsidian), damit die App sie gleich zeigt und nicht erst beim nächsten Öffnen des Eintrags. Gemeldet wird je
// Eintragsordner, gesammelt über eine kurze Pause (die Nextcloud schreibt eine Datei in mehreren Schritten);
// null heißt: nur die Liste (z. B. reihenfolge.json). Eigene Speicherungen der App kommen hier auch an, das stört
// nicht: die Oberfläche lädt dann dieselbe Fassung und lässt sie liegen.
import { watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import { gueltigerOrdner } from './laborbuch.ts'

// Pfad relativ zu Laborbuch\ → Eintragsordner, null (nur Liste) oder undefined (egal)
export function ordnerAusPfad(rel: string): string | null | undefined {
  const teile = rel.split(/[\\/]/).filter(Boolean)
  if (!teile.length) return undefined
  // Zwischendateien beim sicheren Schreiben (.name.~lb-…), der Nextcloud (.name.~…) und von Obsidian
  if (teile.some((t) => t.startsWith('.') || t.includes('.~') || t.startsWith('~$'))) return undefined
  if (teile.length === 1) return teile[0] === 'reihenfolge.json' ? null : undefined
  if (teile[0].startsWith('_') || !gueltigerOrdner(teile[0])) return undefined // _Werkzeuge und Ähnliches
  return teile[0]
}

// Notizbuchseite zu einem Pfad relativ zu Laborbuch\ (_Notizbuch\<Name>.canvas), sonst undefined (16.11.2026: Claude
// zeichnet auf einer offenen Seite, die Oberfläche lädt sie dann nach)
export function notizbuchAusPfad(rel: string): string | undefined {
  const teile = rel.split(/[\\/]/).filter(Boolean)
  if (teile.length !== 2 || teile[0] !== '_Notizbuch') return undefined
  const m = /^(.+)\.canvas$/i.exec(teile[1])
  return m && !m[1].startsWith('.') ? m[1] : undefined
}

export function beobachteLaborbuch(vault: string, melde: (ordner: string | null) => void, pauseMs = 400, nbMelde?: (name: string) => void): () => void {
  let w: FSWatcher
  try {
    w = watch(join(vault, 'Laborbuch'), { recursive: true })
  } catch {
    return () => undefined // Ordner fehlt oder lässt sich nicht beobachten: dann eben ohne
  }
  const offen = new Set<string | null>()
  const seiten = new Set<string>()
  let uhr: ReturnType<typeof setTimeout> | null = null
  w.on('change', (_art, name) => {
    const seite = name && nbMelde ? notizbuchAusPfad(String(name)) : undefined
    const ordner = name ? ordnerAusPfad(String(name)) : undefined
    if (seite !== undefined) seiten.add(seite)
    else if (ordner !== undefined) offen.add(ordner)
    else return
    if (uhr) clearTimeout(uhr)
    uhr = setTimeout(() => {
      uhr = null
      const alle = [...offen]
      const nb = [...seiten]
      offen.clear()
      seiten.clear()
      for (const o of alle) melde(o)
      for (const s of nb) nbMelde?.(s)
    }, pauseMs)
  })
  w.on('error', () => w.close())
  return () => {
    if (uhr) clearTimeout(uhr)
    w.close()
  }
}
