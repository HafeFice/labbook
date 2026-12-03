// Rückmeldung zur App ablegen (Knopf unten links, Wunsch vom 03.11.2026: wer die App testet, schickt so, was
// ihr auffällt; nur für die Testphase). Je Rückmeldung ein Ordner im geteilten Ordner Rückmeldungen mit dem Text, dem,
// was gerade offen war, auf Wunsch einem Bild vom Fenster und eigenen Bildschirmfotos. Erst unter einem Zwischennamen schreiben, dann
// umbenennen, damit OneDrive nie eine halbe Rückmeldung hochlädt. Ohne Electron, damit es testbar ist.
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type RueckmeldungKontext = {
  version: string
  person: string | null
  eintrag: string | null
  ansicht: string[] // was unten angedockt ist, z. B. „NMR AB012_1H“
  fenster: string // z. B. „1400 × 900, Zoom 100 %“
  sprache: string
  system: string
}

export const RUECKMELDUNG_MAX = 20000

const p2 = (n: number) => String(n).padStart(2, '0')

// Ordnername: Zeit, dann der Name (nur Buchstaben, Ziffern, Bindestrich), z. B. 2026-11-03_14-05-12_Anna
export function rueckmeldungName(jetzt: Date, person: string | null): string {
  const zeit = `${jetzt.getFullYear()}-${p2(jetzt.getMonth() + 1)}-${p2(jetzt.getDate())}_${p2(jetzt.getHours())}-${p2(jetzt.getMinutes())}-${p2(jetzt.getSeconds())}`
  const name = (person ?? '').normalize('NFC').replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 30)
  return name ? `${zeit}_${name}` : zeit
}

// JSON-Zeichenketten sind gültiges YAML; so stören Doppelpunkte oder Anführungszeichen im Namen nicht
const wert = (x: string) => JSON.stringify(x)

// eigene Bildschirmfotos dazu (Strg+V oder hineingezogen, Wunsch vom 03.11.2026): nur Bilder, am Dateianfang
// erkannt, nicht an Name oder Angabe des Browsers
export const RUECKMELDUNG_BILDER_MAX = 10
export const RUECKMELDUNG_BILD_GROESSE = 20_000_000
export function bildEndung(b: Uint8Array): string | null {
  const ist = (...z: number[]) => z.every((x, i) => b[i] === x)
  if (ist(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png'
  if (ist(0xff, 0xd8, 0xff)) return 'jpg'
  if (ist(0x47, 0x49, 0x46, 0x38)) return 'gif'
  if (ist(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  return null
}

export function rueckmeldungText(text: string, k: RueckmeldungKontext, jetzt: Date, mitBild: boolean, bilder: string[] = []): string {
  const zeilen = [
    '---',
    `datum: ${wert(`${jetzt.getFullYear()}-${p2(jetzt.getMonth() + 1)}-${p2(jetzt.getDate())} ${p2(jetzt.getHours())}:${p2(jetzt.getMinutes())}`)}`,
    `person: ${wert(k.person ?? '')}`,
    `version: ${wert(k.version)}`,
    `eintrag: ${wert(k.eintrag ?? '')}`,
    `ansicht: ${wert(k.ansicht.join(', '))}`,
    `fenster: ${wert(k.fenster)}`,
    `sprache: ${wert(k.sprache)}`,
    `system: ${wert(k.system)}`,
    `bild: ${wert(mitBild ? 'Fenster.png' : '')}`,
    `bilder: ${wert(bilder.join(', '))}`,
    '---',
    '',
    text.trim(),
    ''
  ]
  return zeilen.join('\n')
}

// legt die Rückmeldung ab und gibt den Namen ihres Ordners zurück; weitere: eigene Bilder, als Bild_1.png usw.
export function legeRueckmeldungAb(ordner: string, text: string, bild: Buffer | null, k: RueckmeldungKontext, jetzt = new Date(), weitere: Uint8Array[] = []): string {
  const t = text.trim()
  if (!t && !bild && !weitere.length) throw new Error('leer')
  if (t.length > RUECKMELDUNG_MAX) throw new Error('zu lang')
  if (weitere.length > RUECKMELDUNG_BILDER_MAX) throw new Error('zu viele Bilder')
  const namen = weitere.map((b, i) => {
    const endung = bildEndung(b)
    if (!endung) throw new Error(`Bild ${i + 1} ist kein PNG, JPEG, GIF oder WebP`)
    if (b.length > RUECKMELDUNG_BILD_GROESSE) throw new Error(`Bild ${i + 1} ist zu groß`)
    return `Bild_${i + 1}.${endung}`
  })
  if (!existsSync(ordner)) throw new Error('kein Ordner')
  const grund = rueckmeldungName(jetzt, k.person)
  let name = grund
  for (let i = 2; existsSync(join(ordner, name)); i++) name = `${grund}-${i}`
  const zwischen = join(ordner, `.${name}.neu`)
  mkdirSync(zwischen)
  writeFileSync(join(zwischen, 'Rückmeldung.md'), rueckmeldungText(t, k, jetzt, !!bild, namen), 'utf8')
  if (bild) writeFileSync(join(zwischen, 'Fenster.png'), bild)
  weitere.forEach((b, i) => writeFileSync(join(zwischen, namen[i]), b))
  renameSync(zwischen, join(ordner, name))
  return name
}
