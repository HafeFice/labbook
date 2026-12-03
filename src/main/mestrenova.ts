// MestReNova (NMR-Programm) finden und eine TopSpin-Messung aus der NMR-Vorschau darin öffnen.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Programm, das Windows für .mnova-Dateien kennt, sonst der übliche Ort
let gefunden: string | null | undefined
export function findeMestReNova(): string | null {
  if (gefunden !== undefined) return gefunden
  gefunden = null
  const kandidaten = [process.env.LABORBUCH_MESTRENOVA ?? '']
  try {
    const art = /REG_SZ\s+(\S+)/.exec(execFileSync('reg', ['query', 'HKCR\\.mnova', '/ve'], { encoding: 'utf8', windowsHide: true }))?.[1]
    if (art) {
      const befehl = execFileSync('reg', ['query', `HKCR\\${art}\\shell\\open\\command`, '/ve'], { encoding: 'utf8', windowsHide: true })
      kandidaten.push(/REG_SZ\s+"([^"]+\.exe)"/i.exec(befehl)?.[1] ?? '')
    }
  } catch {
    /* keine Zuordnung */
  }
  kandidaten.push(join('C:\\Program Files', 'Mestrelab Research S.L', 'MestReNova', 'MestReNova.exe'))
  gefunden = kandidaten.find((p) => p && existsSync(p)) ?? null
  return gefunden
}
