// Farben für den Kopf eines Eintrags aus der Projektfarbe: dunkler Anfang, Projektfarbe, etwas heller am Ende, dazu
// ein heller Schimmer oben links. Weiße Schrift muss gut lesbar bleiben: eine helle Projektfarbe (z. B. Orange)
// wird so weit abgedunkelt, bis der Kontrast zu Weiß mindestens 4,5 : 1 ist. Eine sehr dunkle Projektfarbe wird
// wie im PowerPoint-Laborbuch aufgehellt: dort trägt der Kopf die Designfarbe mit Helligkeit · 0,9 + 0,1 (aus
// Dunkelblau #0E2841 wird #163E64); sonst wirkt sie fast schwarz.
import type { CSSProperties } from 'react'

type RGB = [number, number, number]

const STANDARD: RGB = [0x4a, 0x53, 0x61] // neutrales Schiefergrau, wenn das Projekt keine Farbe hat (früher Lila)

function lies(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null
}

function mische(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB
}

// relative Leuchtdichte nach WCAG
function leuchtdichte(c: RGB): number {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function kontrastZuWeiss(c: RGB): number {
  return 1.05 / (leuchtdichte(c) + 0.05)
}

const css = (c: RGB) => `rgb(${c[0]} ${c[1]} ${c[2]})`

// HSL-Helligkeit 0 … 1
function helligkeit(c: RGB): number {
  return (Math.max(...c) + Math.min(...c)) / 2 / 255
}

// Farbe mit neuer HSL-Helligkeit, Farbton und Sättigung bleiben
function mitHelligkeit(c: RGB, l: number): RGB {
  const [r, g, b] = c.map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l0 = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1))
  let h = 0
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  const k = (1 - Math.abs(2 * l - 1)) * s
  const x = k * (1 - Math.abs((((h % 6) + 6) % 2) - 1))
  const m = l - k / 2
  const teile: [number, number, number][] = [[k, x, 0], [x, k, 0], [0, k, x], [0, x, k], [x, 0, k], [k, 0, x]]
  const [r1, g1, b1] = teile[Math.floor(((h % 6) + 6) % 6)]
  return [r1, g1, b1].map((v) => Math.round((v + m) * 255)) as RGB
}

// Grundfarbe des Kopfs (auch für den PowerPoint-Export): zu dunkle Farben wie im PowerPoint-Laborbuch aufgehellt,
// zu helle abgedunkelt, bis weiße Schrift gut lesbar ist
export function kopfGrundfarbe(projektFarbe: string): RGB {
  let c = lies(projektFarbe) ?? STANDARD
  if (helligkeit(c) < 0.22) c = mitHelligkeit(c, helligkeit(c) * 0.9 + 0.1)
  for (let i = 0; i < 20 && kontrastZuWeiss(c) < 4.5; i++) c = mische(c, [0, 0, 0], 0.08)
  return c
}

// Farbpunkt eines Projekts in Liste und Filter: dunkle Farben heller, damit man sie klein noch auseinanderhält
// (Dunkelblau wird ein klares Blau, dunkles Lila ein helleres Lila); Farbton und Sättigung bleiben
export function punktFarbe(projektFarbe: string): string {
  const c = lies(projektFarbe) ?? STANDARD
  const l = helligkeit(c)
  return alsHex(l < 0.45 ? mitHelligkeit(c, 0.45 + 0.25 * l) : c)
}

export function alsHex(c: RGB): string {
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
}

// dunklere Fassung einer Farbe (#RRGGBB), z. B. für Rückwand und Schatten des Ordnersymbols
export function dunkler(hex: string, t: number): string {
  return alsHex(mische(lies(hex) ?? STANDARD, [0, 0, 0], t))
}

// Hintergrund des Kopfs als CSS, wie in der App (.kopf in styles.css), für den PDF-Export
export function kopfVerlauf(projektFarbe: string): string {
  const s = kopfStil(projektFarbe) as Record<string, string>
  return `radial-gradient(90% 160% at 0% 0%, rgb(${s['--kopf-glanz']} / 0.38) 0%, transparent 55%), radial-gradient(70% 120% at 100% 100%, rgba(255, 160, 120, 0.12) 0%, rgba(255, 160, 120, 0) 60%), linear-gradient(118deg, ${s['--kopf-dunkel']} 0%, ${s['--kopf-mitte']} 62%, ${s['--kopf-hell']} 100%)`
}

// Marke für das, was abgewogen oder abgemessen wird (Stöchiometrie, Entwurf B vom 11.11.2026): Fläche in heller Tönung
// der Projektfarbe, Schrift in dunkler Abstufung (bei Oliv etwa #f3f1df und #4f4b1d, bei Lila #efe9f8 und #4b2f80)
export function markenStil(projektFarbe: string): CSSProperties {
  const c = lies(projektFarbe) ?? STANDARD
  // --marke-zelle: Fläche einer ganzen Zelle (Auswaage in der Stofftabelle), blasser als --marke-flaeche
  // --marke-streifen: Seitenstreifen der Module je Ansatz (seit 18.11.2026)
  return { '--marke-flaeche': css(mitHelligkeit(c, 0.92)), '--marke-zelle': css(mitHelligkeit(c, 0.955)), '--marke-schrift': css(mitHelligkeit(c, 0.26)), '--marke-streifen': css(mitHelligkeit(c, 0.46)) } as CSSProperties
}

// helle Marke in der Projektfarbe (Nummern in der Stoffliste, Entwurf C vom 11.11.2026): Fläche und Schrift
export function markeFarben(farbe: string): { background: string; color: string } {
  const c = lies(farbe) ?? STANDARD
  return { background: css(mitHelligkeit(c, 0.9)), color: css(mitHelligkeit(c, 0.27)) }
}

export function kopfStil(projektFarbe: string): CSSProperties {
  const mitte = kopfGrundfarbe(projektFarbe)
  // dunkler Anfang: kräftig bei mittleren Farben, schwächer bei dunklen, damit Blau nicht schwarz wird
  const abdunkeln = 0.45 * Math.min(1, Math.max(0.35, (helligkeit(mitte) - 0.15) / 0.2))
  return {
    '--kopf-dunkel': css(mische(mitte, [0, 0, 0], abdunkeln)),
    '--kopf-mitte': css(mitte),
    '--kopf-hell': css(mische(mitte, [255, 255, 255], 0.16)),
    '--kopf-glanz': mische(mitte, [255, 255, 255], 0.5).join(' ')
  } as CSSProperties
}
