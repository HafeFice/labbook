// Bilder, die Claude im Chat ansieht (Wunsch vom 02.11.2026: „im Chat-Fenster anzeigen“). Liegt ein Bild schon
// im Laborbuch, bleibt es dort und wird nur gezeigt. Sonst hebt die App es für den Chat auf, im Gespräch zu einem
// Eintrag unter Laborbuch\_Claude-Bilder\<Eintrag>, im allgemeinen Gespräch unter Laborbuch\_Claude-Bilder. Unter
// „Bilder“ des Eintrags steht nur, was Claude mit datei_ablegen ablegt. (Bis 02.11.2026 kam jedes angesehene Bild in
// den Eintrag, auch Kontrollbilder und jede Zwischenfassung.) Nichts wird überschrieben; ein gleiches Bild liegt nur
// einmal da, und hat Claude es schon in den Eintrag gelegt, zeigt der Chat dieses.
import { createHash } from 'node:crypto'
import { existsSync, promises as fsp } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { DateiExistiertFehler, schreibeSicher } from './sicherSchreiben.ts'
import { gueltigerOrdner } from './laborbuch.ts'

const ENDUNG: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp' }
const BILD = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp'])
const MAX = 50 * 1024 * 1024
export const ALLGEMEINE_BILDER = 'Laborbuch/_Claude-Bilder'

// Pfad, wie Claude Code ihn nennt (C:\… oder /c/… aus der Git-Bash), als Pfad dieses Rechners
export function bildPfad(eingabe: unknown): string | null {
  const p = eingabe && typeof eingabe === 'object' ? (eingabe as Record<string, unknown>).file_path : null
  if (typeof p !== 'string' || !p.trim()) return null
  const git = /^\/([a-zA-Z])\/(.*)$/.exec(p)
  return git ? `${git[1].toUpperCase()}:\\${git[2].replace(/\//g, '\\')}` : p
}

// Pfad im Vault mit /, oder null, wenn außerhalb
function imVault(vault: string, pfad: string): string | null {
  const r = relative(resolve(vault), resolve(pfad))
  return !r || r.startsWith('..') || isAbsolute(r) ? null : r.split(/[\\/]/).join('/')
}

const pruefsumme = (d: Uint8Array) => createHash('sha1').update(d).digest('hex')

// legt das Bild ab und gibt seinen Pfad im Vault zurück (oder null, wenn es nicht geht). quelle: Datei, die Claude
// gelesen hat (ihr Inhalt jetzt zählt, damit eine zwischendurch neu gezeichnete Abbildung nur einmal, in der letzten
// Fassung, abgelegt wird); ersatz: das Bild aus dem Ergebnis, falls die Datei fehlt; name: Dateiname ohne Endung, wenn
// es keine Datei gibt (Vorgabe Claude_Bild)
export async function legeChatBildAb(vault: string, gespraech: string, quelle: string | null, ersatz: { base64: string; typ: string } | null, name = 'Claude_Bild'): Promise<string | null> {
  if (quelle) {
    const rel = imVault(vault, quelle)
    if (rel?.startsWith('Laborbuch/') && BILD.has(extname(rel).toLowerCase()) && existsSync(quelle)) return rel
  }
  let daten: Uint8Array | null = null
  let endung = ''
  try {
    if (quelle && BILD.has(extname(quelle).toLowerCase())) {
      const st = await fsp.stat(quelle)
      if (st.isFile() && st.size <= MAX) {
        daten = await fsp.readFile(quelle)
        endung = extname(quelle).toLowerCase()
      }
    }
  } catch {
    daten = null
  }
  if (!daten && ersatz && ENDUNG[ersatz.typ]) {
    daten = Buffer.from(ersatz.base64, 'base64')
    endung = ENDUNG[ersatz.typ]
  }
  if (!daten || !daten.byteLength) return null
  const zuEintrag = gueltigerOrdner(gespraech) && !gespraech.startsWith('_') && existsSync(join(vault, 'Laborbuch', gespraech))
  const ablage = zuEintrag ? `${ALLGEMEINE_BILDER}/${gespraech}` : ALLGEMEINE_BILDER
  // schon da (gleicher Inhalt), zuerst unter Dateien des Eintrags?
  const summe = pruefsumme(daten)
  const daIn = async (rel: string) => {
    const o = join(vault, ...rel.split('/'))
    for (const n of existsSync(o) ? await fsp.readdir(o) : []) {
      if (!BILD.has(extname(n).toLowerCase())) continue
      try {
        const st = await fsp.stat(join(o, n))
        if (st.isFile() && st.size === daten!.byteLength && pruefsumme(await fsp.readFile(join(o, n))) === summe) return `${rel}/${n}`
      } catch {
        /* inzwischen weg */
      }
    }
    return null
  }
  const da = (zuEintrag ? await daIn(`Laborbuch/${gespraech}/Dateien`) : null) ?? (await daIn(ablage))
  if (da) return da
  const ordner = join(vault, ...ablage.split('/'))
  await fsp.mkdir(ordner, { recursive: true })
  const stamm = (quelle ? basename(quelle, extname(quelle)) : name).replace(/[^\p{L}\p{N} ._-]/gu, '_').trim().slice(0, 80) || 'Claude_Bild'
  for (let i = 1; i < 100; i++) {
    const name = i === 1 ? `${stamm}${endung}` : `${stamm}_${i}${endung}`
    if (existsSync(join(ordner, name))) continue
    try {
      await schreibeSicher(join(ordner, name), daten, null)
      return `${ablage}/${name}`
    } catch (e) {
      if (!(e instanceof DateiExistiertFehler)) return null
    }
  }
  return null
}
