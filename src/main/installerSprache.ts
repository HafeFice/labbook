// Sprache, die beim Installieren gewählt wurde: build/installer.nsh schreibt sie bei der ersten Installation nach
// sprache.txt neben Laborbuch.exe. Sie gilt nur, solange auf diesem Rechner noch keine Sprache gespeichert ist; die
// App übernimmt sie beim ersten Start in die Einstellungen (Updates ersetzen den Programmordner).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Sprache } from '../shared/sprache.ts'

export function spracheVomInstaller(exe: string): Sprache | null {
  try {
    const s = readFileSync(join(dirname(exe), 'sprache.txt'), 'utf8').trim()
    return s === 'de' || s === 'en' ? s : null
  } catch {
    return null
  }
}
