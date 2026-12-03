// Rückweg App → PowerPoint, erster Teil: aus einem Eintrag die Bausteine der Folien machen und auf Folien
// verteilen, ohne PowerPoint selbst (das Schreiben steht in src/renderer/src/pptSchreiben.ts). Auf die Folien kommt,
// was die App zeigt: Kopf, je Ansatz Schema, Stöchiometrie und Produkte, die Abschnitte der Beschreibung und die
// Analytik; „Von Claude“ und die Liste der Dateien kommen in die Notizen. Damit es übersichtlich bleibt, fehlen die
// wörtliche Ansatztabelle (steht schon als Stöchiometrie da) und die Zeile „Im Schema: …“ (steht im Schemabild);
// „Neben der Folie“ kommt in die Notizen bzw. ans Ende, weil es auch im alten Laborbuch nicht auf der Seite stand. Fett heißt wie im alten Laborbuch:
// eingesetzt, also eingetragen; Gerechnetes steht normal. Die Höhe von Text wird geschätzt, PowerPoint bricht
// selbst um.
import { auszuwiegen, leseZahl, rechneAnsatz, reinheitMitProzent, stufenMitText, stufenName, stufenText, type Groesse } from './stoechiometrie.ts'
import { basisVon, bausteineVon, feldVon, nummerVon } from './bausteine.ts'
import { geltungVon } from './geltung.ts'
import { ansatzNummer } from './kopie.ts'
import { ansatzBeschreibung } from './ansatzInhalt.ts'
import { ordneTeile, standardKarten, textfeldSchluessel } from './aufbau.ts'
// Überschriften und Beschriftungen des Exports sind Oberfläche (übersetzt), der Inhalt des Eintrags bleibt, wie er ist
import { sprache, t } from './sprache.ts'
import { zahlAnzeige, zahlenImText } from './zahlformat.ts'
import { formelTeile } from './formel.ts'
import { FARBE_AUF } from './schriftfarbe.ts'

type Roh = Record<string, unknown>

// farbe: Schriftfarbe aus der Beschreibung (#rgb oder #rrggbb, siehe schriftfarbe.ts)
export type Lauf = { text: string; fett?: boolean; kursiv?: boolean; unter?: boolean; durch?: boolean; tief?: boolean; hoch?: boolean; grau?: boolean; farbe?: string }
export type Absatz = { laeufe: Lauf[]; art: 'text' | 'ueberschrift' | 'punkt' | 'nummer'; ebene: number; abstand: boolean }
export type Zelle = Lauf[]
// Zeilen der Stofftabelle: Kopf, Stufe, Lücke vor einer weiteren Stufe, Stoff, Lösungsmittel
export type Zeilenart = 'kopf' | 'stufe' | 'luecke' | 'stoff' | 'lm'
export type Block =
  | { art: 'abschnitt'; text: string; nr?: number } // Überschrift eines Bereichs, z. B. „2 Durchführung“
  | { art: 'text'; absaetze: Absatz[]; klein?: boolean } // klein: Fußnote
  | { art: 'bild'; pfad: string; breitePx: number | null; unter: Lauf[]; flaeche?: boolean } // pfad ab dem Vault oder data:; flaeche: Schema mittig über die ganze Breite
  | { art: 'tabelle'; zeilen: Zelle[][]; kopf: boolean; spalten: number[]; arten?: Zeilenart[]; rechts?: boolean[] } // spalten: Anteile der Breite; rechts: Spalte rechtsbündig

export type FolienInhalt = { nr: string; titel: string; datum: string; projekt: string; bloecke: Block[]; notizen: string }

/* ---------- Text: Markdown in Läufe ---------- */

const ENTITAETEN: Record<string, string> = { '&emsp;': '  ', '&ensp;': ' ', '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"' }
const TAGS: Record<string, keyof Omit<Lauf, 'text' | 'farbe'>> = { u: 'unter', sub: 'tief', sup: 'hoch', b: 'fett', strong: 'fett', i: 'kursiv', em: 'kursiv', s: 'durch', del: 'durch' }

// Ein Zeichen wie * öffnet nur, wenn danach kein Leerraum kommt und es später wieder geschlossen wird
function oeffnet(rest: string, zeichen: string): boolean {
  return /\S/.test(rest[zeichen.length] ?? '') && rest.indexOf(zeichen, zeichen.length + 1) > 0
}

// Inline-Markdown einer Zeile (wie in den Einträgen: **, *, ~~, <u>, <sub>, <sup>, [[Verweis|Text]], Escapes)
export function laeufeAus(md: string): Lauf[] {
  const aus: Lauf[] = []
  const st: Omit<Lauf, 'text'> = {}
  const farben: string[] = [] // offene <span style="color:…">
  let puffer = ''
  const schiebe = () => {
    if (!puffer) return
    const lauf: Lauf = { text: puffer }
    for (const [k, v] of Object.entries(st)) if (v) (lauf as Record<string, unknown>)[k] = v
    aus.push(lauf)
    puffer = ''
  }
  let i = 0
  while (i < md.length) {
    const rest = md.slice(i)
    let m: RegExpExecArray | null
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_{}[\]()#+\-.!|~<>]/.test(rest[1])) {
      puffer += rest[1]
      i += 2
    } else if ((m = /^\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/.exec(rest))) {
      puffer += m[2] ?? m[1].replace(/^#/, '')
      i += m[0].length
    } else if ((m = /^\[([^\]]+)\]\([^)]*\)/.exec(rest))) {
      puffer += m[1]
      i += m[0].length
    } else if ((m = /^`([^`]*)`/.exec(rest))) {
      puffer += m[1]
      i += m[0].length
    } else if ((m = /^<br\s*\/?>/i.exec(rest))) {
      puffer += '\n'
      i += m[0].length
    } else if ((m = /^<(\/?)(u|sub|sup|b|strong|i|em|s|del)>/i.exec(rest))) {
      schiebe()
      st[TAGS[m[2].toLowerCase()]] = !m[1]
      i += m[0].length
    } else if ((m = FARBE_AUF.exec(rest))) {
      schiebe()
      farben.push(m[1])
      st.farbe = m[1]
      i += m[0].length
    } else if (farben.length && /^<\/span>/i.test(rest)) {
      schiebe()
      farben.pop()
      st.farbe = farben[farben.length - 1]
      i += 7
    } else if ((m = /^&[a-z]+;/.exec(rest)) && ENTITAETEN[m[0]]) {
      puffer += ENTITAETEN[m[0]]
      i += m[0].length
    } else if (rest.startsWith('~~') && (st.durch || oeffnet(rest, '~~'))) {
      schiebe()
      st.durch = !st.durch
      i += 2
    } else if (rest.startsWith('**') && (st.fett || oeffnet(rest, '**'))) {
      schiebe()
      st.fett = !st.fett
      i += 2
    } else if (rest[0] === '*' && (st.kursiv || oeffnet(rest, '*'))) {
      schiebe()
      st.kursiv = !st.kursiv
      i += 1
    } else {
      puffer += rest[0]
      i += 1
    }
  }
  schiebe()
  return aus
}

export function reinerText(laeufe: Lauf[]): string {
  return laeufe.map((l) => l.text).join('')
}

/* ---------- Blöcke aus einem Abschnitt ---------- */

// Bild in einer Notiz: ![[foto.png|300]]; ein Name ohne Pfad liegt in Dateien/ des Eintrags (wie in der App)
function bildPfad(name: string, ordner: string): string {
  return name.includes('/') ? name : `Laborbuch/${ordner}/Dateien/${name}`
}

function teileTabellenzeile(z: string): string[] {
  const t = z.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  return t.split(/(?<!\\)\|/).map((x) => x.trim())
}

export function bloeckeAus(md: string, ordner: string): Block[] {
  const zeilen = md.replace(/\r/g, '').split('\n')
  const bloecke: Block[] = []
  let text: Absatz[] = []
  let leer = false
  const textAus = () => {
    if (text.length) bloecke.push({ art: 'text', absaetze: text })
    text = []
  }
  const absatz = (laeufe: Lauf[], art: Absatz['art'], ebene = 0) => {
    text.push({ laeufe, art, ebene, abstand: leer && text.length > 0 })
    leer = false
  }
  for (let i = 0; i < zeilen.length; i++) {
    const z = zeilen[i]
    if (/^\s*```/.test(z)) {
      // Codeblöcke: die der App (laborbuch-rohdaten usw.) zeigen nichts Eigenes, andere als Text
      const art = z.trim().slice(3)
      const inhalt: string[] = []
      while (i + 1 < zeilen.length && !/^\s*```/.test(zeilen[i + 1])) inhalt.push(zeilen[++i])
      i++
      if (!art.startsWith('laborbuch-')) for (const c of inhalt) absatz([{ text: c }], 'text')
      continue
    }
    if (!z.trim()) {
      leer = true
      continue
    }
    const bild = /^\s*!\[\[([^\]|]+)(?:\|\s*(\d+)[^\]]*)?\]\]\s*$/.exec(z)
    if (bild) {
      textAus()
      // Zeilen direkt darunter (ohne Leerzeile) sind die Beschriftung
      const unter: string[] = []
      while (i + 1 < zeilen.length && zeilen[i + 1].trim() && !/^\s*(!\[\[|#|\||[-*+]\s|\d+\.\s|```)/.test(zeilen[i + 1])) unter.push(zeilen[++i].trim())
      bloecke.push({ art: 'bild', pfad: bildPfad(bild[1].trim(), ordner), breitePx: bild[2] ? Number(bild[2]) : null, unter: laeufeAus(unter.join('<br>')) })
      leer = false
      continue
    }
    if (/^\s*\|/.test(z)) {
      textAus()
      const roh: string[] = [z]
      while (i + 1 < zeilen.length && /^\s*\|/.test(zeilen[i + 1])) roh.push(zeilen[++i])
      const trenner = roh.findIndex((t) => /^\s*\|?\s*:?-{3,}/.test(t))
      let zellen = roh.filter((_t, j) => j !== trenner).map(teileTabellenzeile)
      let kopf = trenner === 1
      // eine leere Kopfzeile (wie bei übertragenen Ansatztabellen) fällt weg
      if (kopf && zellen[0].every((c) => !c)) {
        zellen = zellen.slice(1)
        kopf = false
      }
      const breite = Math.max(...zellen.map((r) => r.length))
      bloecke.push({
        art: 'tabelle',
        zeilen: zellen.map((r) => Array.from({ length: breite }, (_x, k) => laeufeAus(r[k] ?? ''))),
        kopf,
        spalten: Array(breite).fill(1 / breite)
      })
      leer = false
      continue
    }
    let m: RegExpExecArray | null
    // leerer Stichpunkt ("-" allein): im Export eine Leerzeile, nicht ein einzelner Strich
    if (/^\s*[-*+]\s*$/.test(z)) {
      leer = true
      continue
    }
    if ((m = /^(#{1,6})\s+(.*)$/.exec(z))) {
      absatz(laeufeAus(m[2]).map((l) => ({ ...l, fett: true })), 'ueberschrift')
    } else if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(z))) {
      absatz(laeufeAus(m[2]), 'punkt', Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2)))
    } else if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(z))) {
      absatz(laeufeAus(m[2]), 'nummer', Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2)))
    } else if ((m = /^>\s?\[!\w+\][+-]?\s*(.*)$/.exec(z))) {
      absatz([{ text: m[1] || t('Hinweis'), fett: true }], 'text')
    } else if ((m = /^>\s?(.*)$/.exec(z))) {
      absatz(laeufeAus(m[1]), 'text')
    } else {
      absatz(laeufeAus(z.trim()), 'text')
    }
  }
  textAus()
  return bloecke
}

/* ---------- Stöchiometrie als Tabelle wie im alten Laborbuch ---------- */

function text(v: unknown): string {
  return v === undefined || v === null ? '' : String(v).trim()
}

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

// Gerechnete Zahl knapp: drei gültige Stellen, ab 100 ganze Zahl
export function knappeZahl(x: number): string {
  if (!Number.isFinite(x)) return ''
  return zahlenImText(String(Math.abs(x) >= 100 ? Math.round(x) : Number(x.toPrecision(3))))
}

// Name als Läufe mit tiefgestellten Ziffern in Formeln (wie Formel.tsx in der App); weitere Merkmale für alle Läufe
function formelLaeufe(name: string, merkmale: Omit<Lauf, 'text'> = {}, bezeichnung = false): Lauf[] {
  return formelTeile(name, bezeichnung).map((x) => ({ ...merkmale, text: x.text, ...(x.tief ? { tief: true } : {}) }))
}

const EINHEIT_VON_FELD: Record<string, string> = {
  menge_mg: 'mg', menge_g: 'g', volumen_uL: 'µL', volumen_mL: 'mL', stoffmenge_umol: 'µmol', stoffmenge_mmol: 'mmol', stoffmenge_mol: 'mol'
}

// Menge als Text: Eingetragenes so, wie es dasteht, mit seiner Einheit; Gerechnetes in einer passenden Einheit
// (intern mg, µL, mmol)
function mengeText(g: Groesse | null, art: 'm' | 'v' | 'n'): { text: string; eingetragen: boolean } | null {
  if (!g) return null
  if (g.quelle === 'eingetragen' && g.feld && EINHEIT_VON_FELD[g.feld]) return { text: `${zahlAnzeige(g.text)} ${EINHEIT_VON_FELD[g.feld]}`, eingetragen: true }
  const x = g.zahl
  if (art === 'm') return { text: x >= 1000 ? `${knappeZahl(x / 1000)} g` : `${knappeZahl(x)} mg`, eingetragen: false }
  if (art === 'v') return { text: x >= 1000 ? `${knappeZahl(x / 1000)} mL` : `${knappeZahl(x)} µL`, eingetragen: false }
  return { text: x < 0.1 ? `${knappeZahl(x * 1000)} µmol` : x >= 1000 ? `${knappeZahl(x / 1000)} mol` : `${knappeZahl(x)} mmol`, eingetragen: false }
}

function zahlText(g: Groesse | null): string {
  if (!g) return ''
  return g.quelle === 'eingetragen' && g.text ? zahlAnzeige(g.text) : knappeZahl(g.zahl)
}

const stufeVon = (s: Roh) => (typeof s.stufe === 'number' && s.stufe >= 1 ? Math.floor(s.stufe) : 1)

// Stofftabelle im Export (Wahl vom 28.10.2026: Tabelle aus Entwurf 4): Kopfzeile, dann je Stoff Substanz | Äq. |
// M | ρ | n | Menge; die Menge, die man auswiegt oder abmisst, fett (seit 30.10.2026; vorher alle eingetragenen
// Werte). Zeilen ohne Namen und ohne Angaben (eben angelegt)
// fallen weg; vor jeder weiteren Stufe eine schmale Lücke.
export const STOFF_SPALTEN = [0.36, 0.1, 0.15, 0.09, 0.14, 0.16]
export const STOFF_RECHTS = [false, true, true, true, true, true]

// nurStufe: nur die Zeilen dieser Stufe (Karte einer Stufe im Export); gerechnet wird trotzdem der ganze Ansatz, damit
// Bezüge zwischen den Stufen erhalten bleiben
export function stoffTabelle(ansatz: Roh, nurStufe?: number): { zeilen: Zelle[][]; arten: Zeilenart[] } {
  const stoffe = liste(ansatz.stoffe)
  const r = rechneAnsatz(ansatz)
  const leer = (i: number) => !text(stoffe[i].name) && !text(stoffe[i].mw) && !r.zeilen[i].aequiv && !r.zeilen[i].mg && !r.zeilen[i].uL && !r.zeilen[i].mmol
  const reihe = stoffe
    .map((_s, i) => i)
    .filter((i) => !leer(i) && (nurStufe === undefined || stufeVon(stoffe[i]) === nurStufe))
    .sort((x, y) => stufeVon(stoffe[x]) - stufeVon(stoffe[y]) || x - y)
  if (!reihe.length) return { zeilen: [], arten: [] }
  const mitStufen = new Set(reihe.map((i) => stufeVon(stoffe[i]))).size > 1
  const zeilen: Zelle[][] = [[t('Substanz'), t('Äq.'), 'M [g/mol]', 'ρ', 'n', t('Menge')].map((x) => [{ text: x }])]
  const arten: Zeilenart[] = ['kopf']
  const leerZeile = (): Zelle[] => [[], [], [], [], [], []]
  reihe.forEach((i, pos) => {
    const s = stoffe[i]
    const z = r.zeilen[i]
    if (mitStufen && (pos === 0 || stufeVon(stoffe[reihe[pos - 1]]) !== stufeVon(s))) {
      if (pos > 0) {
        zeilen.push(leerZeile())
        arten.push('luecke')
      }
      zeilen.push([[{ text: stufenName(ansatz, stufeVon(s)) ?? t('Stufe {n}', { n: stufeVon(s) }) }], [], [], [], [], []])
      arten.push('stufe')
    }
    const name = text(s.name)
    // Variante (Screening) wie auf den Folien mit Buchstaben vorn
    const vor: Lauf[] = text(s.variante) ? [{ text: `(${text(s.variante)}) ` }] : []
    if (z.rolle === 'loesungsmittel') {
      // nur eine eingetragene Konzentration; eine aus dem Volumen gerechnete sähe sonst wie eingetragen aus
      const k = z.konz_M?.quelle === 'eingetragen' ? `${zahlText(z.konz_M)} M` : ''
      const v = mengeText(z.uL, 'v')
      zeilen.push([[...vor, { text: 'in ', grau: true }, ...formelLaeufe(name)], k ? [{ text: k }] : [], [], [], [], v ? [{ text: v.text, fett: true }] : []])
      arten.push('lm')
      return
    }
    // die Menge, die man auswiegt oder abmisst (wie in der App, auszuwiegen), immer fett wie auf den Folien des Nutzers
    const menge = auszuwiegen(s, z) === 'uL' ? mengeText(z.uL, 'v') : mengeText(z.mg, 'm')
    const n = mengeText(z.mmol, 'n')
    const gehalt = text(s.gehalt_prozent)
    zeilen.push([
      [...vor, ...formelLaeufe(name, { fett: true }), ...(gehalt ? [{ text: ` (${zahlAnzeige(gehalt)} %)`, grau: true }] : [])],
      z.aequiv ? [{ text: zahlText(z.aequiv) }] : [],
      text(s.mw) ? [{ text: zahlAnzeige(text(s.mw)) }] : [],
      text(s.dichte) ? [{ text: zahlAnzeige(text(s.dichte)) }] : [],
      n ? [{ text: n.text }] : [],
      menge ? [{ text: menge.text, fett: true }] : []
    ])
    arten.push('stoff')
  })
  return { zeilen, arten }
}

function produktZeilen(ansatz: Roh, nurStufe?: number): Absatz[] {
  const produkte = liste(ansatz.produkte).filter((p) => nurStufe === undefined || stufeVon(p) === nurStufe)
  const mitStufen = new Set(produkte.map(stufeVon)).size > 1
  const zeilen = produkte
    .map((p, i) => ({ p, i }))
    .sort((x, y) => stufeVon(x.p) - stufeVon(y.p) || x.i - y.i)
    .flatMap(({ p }) => {
      // wie in Entwurf 5: PRODUKT  ST201-A  Name  12 mg (45 %)  250.3 g/mol  Reinheit
      const menge = text(p.ausbeute_mg) ? `${zahlAnzeige(text(p.ausbeute_mg))} mg` : text(p.ausbeute_g) ? `${zahlAnzeige(text(p.ausbeute_g))} g` : ''
      if (!menge && !text(p.name) && !text(p.reinheit)) return []
      const teile: Lauf[] = [{ text: `${t('Produkt').toUpperCase()}   `, fett: true, grau: true }, { text: `${text(p.variante) ? `(${text(p.variante)}) ` : ''}${text(p.id)}`, fett: true }]
      if (text(p.name)) teile.push({ text: '   ' }, ...formelLaeufe(text(p.name), {}, true))
      if (menge) teile.push({ text: `   ${menge}`, fett: true }, ...(text(p.ausbeute_prozent) ? [{ text: ` (${zahlAnzeige(text(p.ausbeute_prozent))} %)` }] : []))
      if (text(p.mw)) teile.push({ text: `   ${zahlAnzeige(text(p.mw))} g/mol`, grau: true })
      if (text(p.reinheit)) teile.push({ text: `   ${reinheitMitProzent(text(p.reinheit))}`, grau: true })
      return [{ stufe: stufeVon(p), absatz: { laeufe: teile, art: 'text', ebene: 0, abstand: false } as Absatz }]
    })
  // Produkte aus mehreren Stufen: je Stufe eine Zeile davor, wie in der Tabelle der App
  return zeilen.flatMap((z, pos): Absatz[] =>
    mitStufen && (pos === 0 || zeilen[pos - 1].stufe !== z.stufe)
      ? [{ laeufe: [{ text: stufenName(ansatz, z.stufe) ?? t('Stufe {n}', { n: z.stufe }), fett: true }], art: 'text', ebene: 0, abstand: false }, z.absatz]
      : [z.absatz]
  )
}

/* ---------- Eintrag in Bausteine ---------- */

// Abschnitte an den Überschriften der zweiten Ebene, wie in der App (markdown.ts teileAbschnitte)
function abschnitte(text: string): { vorspann: string; teile: { titel: string; inhalt: string }[] } {
  const teile: { titel: string; inhalt: string }[] = []
  const vor: string[] = []
  let aktuell: { titel: string; zeilen: string[] } | null = null
  let imCode = false
  for (const z of text.replace(/\r/g, '').split('\n')) {
    if (/^```/.test(z)) imCode = !imCode
    const m = !imCode ? /^##\s+(.+?)\s*$/.exec(z) : null
    if (m) {
      if (aktuell) teile.push({ titel: aktuell.titel, inhalt: aktuell.zeilen.join('\n') })
      aktuell = { titel: m[1], zeilen: [] }
    } else if (aktuell) aktuell.zeilen.push(z)
    else vor.push(z)
  }
  if (aktuell) teile.push({ titel: aktuell.titel, inhalt: aktuell.zeilen.join('\n') })
  return { vorspann: vor.join('\n').replace(/^\s*#\s+.*$/m, '').trim(), teile }
}

// Markdown einer Notiz als schlichter Text für die Notizen der Folie
function alsNotiz(md: string): string {
  return md
    .replace(/\r/g, '')
    .split('\n')
    .map((z) => reinerText(laeufeAus(z.replace(/^#{1,6}\s+/, '').replace(/^!\[\[([^\]|]+)[^\]]*\]\]/, (_m, name: string) => t('Bild: {name}', { name })))))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function datumText(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  // in der englischen Oberfläche bleibt das Datum ISO
  if (m && sprache() === 'en') return iso
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso
}

// bilder: Bilder des Eintrags für den PDF-Export (Pfad oder data:-Adresse), etwa vier in einer Reihe
const ansatzListeLaenge = (felder: Roh): number => (Array.isArray(felder.ansaetze) ? felder.ansaetze.length : 0)

export function eintragInhalt(ordner: string, felder: Roh, notiz: string, optionen: { nebenAlsSeite?: boolean; bilder?: { pfad: string; breitePx: number; unterschrift?: string; ansatz?: number }[] } = {}): FolienInhalt {
  const { vorspann, teile } = abschnitte(notiz.replace(/^\*Im Schema:\*.*$/gm, ''))
  const finde = (namen: string[]) => teile.filter((a) => namen.includes(a.titel.toLowerCase()))
  const daten = finde(['analytik', 'daten'])
  const claude = finde(['claude'])
  const dateien = finde(['dateien'])
  const ansatzText = finde(['ansatz'])
  const neben = finde(['neben der folie'])
  const rest = teile.filter((a) => ![...daten, ...claude, ...dateien, ...ansatzText, ...neben].includes(a))

  // Reihenfolge wie im Eintrag (Rückmeldung vom 09.11.2026: Module und Karten frei verschiebbar, die Karten der Reaktion auch
  // zwischen den übrigen Modulen; bis 0.69 stand der Export in fester Folge Reaktion, Beschreibung, Bilder, Literatur,
  // Analytik). Ein Ansatz: Karte für Karte nach aufbau und anordnung, bei der Tabelle mit Beschreibung und der
  // Stufenkarte je Stufe eine eigene Tabelle. Mehrere Ansätze: die Reaktion zusammen, an der Stelle ihrer ersten Karte.
  const ansaetze = liste(felder.ansaetze)
  const bs = bausteineVon(felder)
  const unterschrift = (art: string, n: number, marke = ''): Lauf[] => [{ text: `${art} ${n}${marke ? ` (${marke})` : ''}`, fett: true, grau: true }]
  const ueberschrift = (s: string): Block => ({ art: 'text', absaetze: [{ laeufe: [{ text: s, fett: true }], art: 'text', ebene: 0, abstand: false }] })
  const tabelleBloecke = (a: Roh, nurStufe?: number): Block[] => {
    const tabelle = stoffTabelle(a, nurStufe)
    if (!tabelle.zeilen.length) return []
    return [
      { art: 'tabelle', zeilen: tabelle.zeilen, arten: tabelle.arten, kopf: true, spalten: STOFF_SPALTEN, rechts: STOFF_RECHTS },
      { art: 'text', klein: true, absaetze: [{ laeufe: [{ text: t('Fett: was ausgewogen oder abgemessen wird.') }], art: 'text', ebene: 0, abstand: false }] }
    ]
  }
  const produktBloecke = (a: Roh, nurStufe?: number): Block[] => {
    const produkte = produktZeilen(a, nurStufe)
    return produkte.length ? [{ art: 'text', absaetze: produkte }] : []
  }
  const stufenTitelVon = (a: Roh, n: number) => stufenName(a, n) ?? t('Stufe {n}', { n })
  const stufenTextBloecke = (a: Roh, n: number, mitTitel = true): Block[] =>
    stufenText(a, n).trim() ? [...(mitTitel ? [ueberschrift(t('Text zu {stufe}', { stufe: stufenTitelVon(a, n) }))] : []), ...bloeckeAus(stufenText(a, n), ordner)] : []
  const textfelderVon = (a: Roh): Roh => (a.textfelder && typeof a.textfelder === 'object' && !Array.isArray(a.textfelder) ? (a.textfelder as Roh) : {})
  const textfeldBloecke = (a: Roh, k: string, nr: number, mitTitel = true): Block[] => {
    const inhalt = text(textfelderVon(a)[k])
    return inhalt.trim() ? [...(mitTitel ? [ueberschrift(t('Textfeld {n}', { n: nr }))] : []), ...bloeckeAus(inhalt, ordner)] : []
  }
  const ansatzUeberschrift = (a: Roh, i: number) =>
    [ansaetze.length > 1 || text(a.name) ? text(a.name) || t('Ansatz {id}', { id: text(a.id) || String.fromCharCode(65 + i) }) : t('Reaktion'), text(a.titel)].filter(Boolean).join(' · ')

  // mehrere Ansätze (und Peptidsynthese): je Ansatz ein Abschnitt wie bisher
  const reaktionGesamt: Block[] = []
  let letztesSchema = ''
  let schemaNr = 0
  ansaetze.forEach((a, i) => {
    const teil: Block[] = []
    // Schema und weitere Zeichenfelder, je mit Unterschrift; teilen sich Ansätze ein Schema, steht es nur beim ersten
    const felderA = [{ schema: text(a.schema), marke: text(a.schema_marke) }, ...liste(a.schemata).map((s) => ({ schema: text(s.schema), marke: text(s.marke) }))]
    felderA.forEach((f, k) => {
      if (!f.schema || (k === 0 && f.schema === letztesSchema)) return
      teil.push({ art: 'bild', pfad: `Laborbuch/${ordner}/${f.schema}`, breitePx: null, unter: unterschrift(t('Schema'), ++schemaNr, f.marke), flaeche: true })
    })
    letztesSchema = text(a.schema)
    teil.push(...tabelleBloecke(a), ...produktBloecke(a))
    for (const n of stufenMitText(a)) teil.push(...stufenTextBloecke(a, n))
    textfeldSchluessel(a).forEach((k, nr) => teil.push(...textfeldBloecke(a, k, nr + 1)))
    if (!teil.length) return
    reaktionGesamt.push({ art: 'abschnitt', text: ansatzUeberschrift(a, i) }, ...teil)
  })

  // ein Ansatz: Karte für Karte wie in der App (shared/aufbau.ts)
  const einzeln = ansaetze.length === 1 && felder.synthese !== 'peptid'
  const teilBloecke = new Map<string, Block[]>()
  const laufTitel = new Map<string, string>()
  if (einzeln) {
    const a = ansaetze[0]
    const stufenModus = bs.includes('stufen') || bs.includes('stufenkarte')
    const getrennt = bs.includes('stufen')
    const mitTabelle = bs.includes('stoffe') || stufenModus
    const schemata = [{ schema: text(a.schema), marke: text(a.schema_marke) }, ...liste(a.schemata).map((s) => ({ schema: text(s.schema), marke: text(s.marke) }))]
    const stufen = [...new Set([...liste(a.stoffe).map(stufeVon), ...liste(a.produkte).map(stufeVon), ...stufenMitText(a)])].sort((x, y) => x - y)
    if (!stufen.length) stufen.push(1)
    const tf = textfeldSchluessel(a)
    const standardA = standardKarten(bs.includes('schema') ? schemata.map((_s, k) => k + 1) : [], mitTabelle ? (stufenModus ? stufen : null) : [], tf, getrennt ? stufen : [])
    for (const k of ordneTeile(standardA, a.aufbau)) {
      const [art, nr] = k.split(':')
      const n = Number(nr)
      let bl: Block[] = []
      let titel = ''
      if (art === 'schema') {
        const f = schemata[n - 1]
        if (f?.schema) bl = [{ art: 'bild', pfad: `Laborbuch/${ordner}/${f.schema}`, breitePx: null, unter: unterschrift(t('Schema'), n, f.marke), flaeche: true }]
        titel = schemata.length > 1 ? t('Reaktion {n}', { n }) : t('Reaktion')
      } else if (art === 'tabelle') {
        bl = [...tabelleBloecke(a), ...produktBloecke(a), ...stufenMitText(a).flatMap((st) => stufenTextBloecke(a, st))]
        titel = t('Stöchiometrie')
      } else if (art === 'stoffe') {
        bl = [...(stufen.length > 1 ? [ueberschrift(stufenTitelVon(a, n))] : []), ...tabelleBloecke(a, n), ...(getrennt ? [] : stufenTextBloecke(a, n, false)), ...produktBloecke(a, n)]
        if (bl.length === 1 && stufen.length > 1) bl = []
        titel = stufenTitelVon(a, n)
      } else if (art === 'text') {
        bl = stufenTextBloecke(a, n)
        titel = t('Beschreibung · {stufe}', { stufe: stufenTitelVon(a, n) })
      } else if (art === 'textfeld') {
        bl = textfeldBloecke(a, nr, tf.indexOf(nr) + 1)
        titel = t('Textfeld {n}', { n: tf.indexOf(nr) + 1 })
      }
      if (!bl.length) continue
      teilBloecke.set(`r:${k}`, bl)
      laufTitel.set(`r:${k}`, titel)
    }
  }

  // Module außer der Reaktion
  const modulBloecke = new Map<string, Block[]>()
  // Seit 10.11.2026 hat jeder weitere Ansatz seine eigene Beschreibung (die des ersten ist der Text der Notiz) und seine
  // eigenen Bilder; bei mehreren Ansätzen steht sein Name als Überschrift davor.
  const mehrere = ansatzListeLaenge(felder) > 1
  // gilt die Beschreibung für alle Ansätze (geltung.ts), steht nur der Text der Notiz da
  const weitere = (): Block[] =>
    mehrere && geltungVon(felder, 'beschreibung') === 'je'
      ? ansaetze.flatMap((_a, i): Block[] => {
          const b = i > 0 ? ansatzBeschreibung(felder, i, '') : ''
          return b.trim() ? [{ art: 'abschnitt', text: ansatzNummer(felder, i, ordner) }, ...bloeckeAus(b, ordner)] : []
        })
      : []
  modulBloecke.set('beschreibung', [...(vorspann ? bloeckeAus(vorspann, ordner) : []), ...rest.flatMap((a): Block[] => [{ art: 'abschnitt', text: a.titel }, ...bloeckeAus(a.inhalt, ordner)]), ...weitere()])
  // Bilder des Eintrags (Wunsch vom 28.10.2026: im PDF, etwa vier in einer Reihe)
  if (optionen.bilder?.length)
    modulBloecke.set('bilder', [
      { art: 'abschnitt', text: t('Bilder') },
      ...optionen.bilder.flatMap((b, k): Block[] => {
        const bild: Block = { art: 'bild', pfad: b.pfad, breitePx: b.breitePx, unter: [...unterschrift(t('Abb.'), k + 1), ...(b.unterschrift ? [{ text: `  ${b.unterschrift}`, grau: true }] : [])] }
        // bei mehreren Ansätzen: Überschrift vor dem ersten Bild jedes Ansatzes (die Bilder stehen nach Ansätzen sortiert)
        const jeBild = mehrere && geltungVon(felder, 'bilder') === 'je'
        const wie = (x?: number) => (jeBild ? (x ?? 0) : 0)
        const neuerAnsatz = jeBild && (k === 0 || wie(b.ansatz) !== wie(optionen.bilder![k - 1].ansatz))
        return neuerAnsatz ? [ueberschrift(ansatzNummer(felder, wie(b.ansatz), ordner)), bild] : [bild]
      })
    ])
  // Literatur aus dem Feld literatur (Wunsch vom 28.10.2026: auch im Export)
  const literaturVon = (feld: string, quelle: Roh = felder) =>
    liste(quelle[feld]).flatMap((l): Absatz[] => {
      const titel = text(l.titel) || text(l.datei).split('/').pop() || ''
      const wo = text(l.doi) ? `doi:${text(l.doi)}` : text(l.url)
      if (!titel && !wo) return []
      return [{ laeufe: [{ text: titel }, ...(wo ? [{ text: titel ? `, ${wo}` : wo, kursiv: true }] : [])], art: 'punkt', ebene: 0, abstand: false }]
    })
  // Literatur je Ansatz (geltung.ts): bei mehreren Ansätzen je Ansatz mit dessen Nummer als Überschrift
  const literaturBloecke = (id: string, feld: string, kopf: string): Block[] => {
    if (mehrere && geltungVon(felder, id) === 'je') {
      const teile = ansaetze.flatMap((a, i): Block[] => {
        const l = literaturVon(feld, i > 0 ? a : felder)
        return l.length ? [{ art: 'abschnitt', text: ansatzNummer(felder, i, ordner) }, { art: 'text', absaetze: l }] : []
      })
      return teile.length ? [{ art: 'abschnitt', text: kopf }, ...teile] : []
    }
    const l = literaturVon(feld)
    return l.length ? [{ art: 'abschnitt', text: kopf }, { art: 'text', absaetze: l }] : []
  }
  const literatur = literaturBloecke('literatur', 'literatur', t('Literatur'))
  if (literatur.length) modulBloecke.set('literatur', literatur)
  // weitere Kopien (seit 18.11.2026): Beschreibung 2 … aus beschreibung_2, Literatur 2 … aus literatur_2
  for (const b of bs) {
    const n = nummerVon(b)
    if (n < 2) continue
    const basis = basisVon(b)
    const kopf = `${t(basis === 'beschreibung' ? 'Beschreibung' : 'Literatur')} ${n}`
    if (basis === 'beschreibung') {
      // je Ansatz wie die erste Beschreibung: der erste im Kopf, jeder weitere am Ansatz; bei mehreren mit Überschrift
      const feld = feldVon('beschreibung', n)
      const teile = (mehrere && geltungVon(felder, b) === 'je' ? ansaetze : [felder]).flatMap((a, i): Block[] => {
        const inhalt = text(i > 0 ? a[feld] : felder[feld])
        return inhalt.trim() ? [...(mehrere ? [{ art: 'abschnitt' as const, text: ansatzNummer(felder, i, ordner) }] : []), ...bloeckeAus(inhalt, ordner)] : []
      })
      if (teile.length) modulBloecke.set(b, [{ art: 'abschnitt', text: kopf }, ...teile])
    } else if (basis === 'literatur') {
      const l = literaturBloecke(b, feldVon('literatur', n), kopf)
      if (l.length) modulBloecke.set(b, l)
    }
  }
  const datenListe = liste(felder.daten).map((d) => `- ${[text(d.art), text(d.pfad), text(d.notiz)].filter(Boolean).join(' · ')}`)
  const datenBloecke = [...daten.flatMap((a) => bloeckeAus(a.inhalt, ordner)), ...(datenListe.length ? bloeckeAus(datenListe.join('\n'), ordner) : [])]
  if (datenBloecke.length) modulBloecke.set('daten', [{ art: 'abschnitt', text: t('Analytik') }, ...datenBloecke])

  // Folge: Bausteine des Eintrags, die Reaktion an ihrer Stelle (ein Ansatz: ihre Karten), dann was in anordnung steht
  const REAKTION_BAUSTEINE = ['schema', 'stoffe', 'stufen', 'stufenkarte', 'peptid']
  const gruppen: string[] = []
  for (const b of bs) {
    const g = REAKTION_BAUSTEINE.includes(b) ? 'reaktion' : b
    if (!gruppen.includes(g)) gruppen.push(g)
  }
  const standard = gruppen.flatMap((g) => (g === 'reaktion' && einzeln ? [...teilBloecke.keys()] : [g]))
  const gespeichert = Array.isArray(felder.anordnung) ? (felder.anordnung as unknown[]).filter((x): x is string => typeof x === 'string') : undefined
  const folge = ordneTeile(standard, gespeichert && !einzeln ? [...new Set(gespeichert.map((k) => (k.startsWith('r:') ? 'reaktion' : k)))] : gespeichert)
  // was nicht als Baustein im Eintrag steht, aber Inhalt hat, kommt in der bisherigen Folge dahinter
  for (const k of [...(einzeln ? [...teilBloecke.keys()] : ['reaktion']), 'beschreibung', 'bilder', 'literatur', 'daten']) if (!folge.includes(k)) folge.push(k)

  const bloecke: Block[] = []
  let imLauf = false
  let ersterLauf = true
  for (const k of folge) {
    if (k.startsWith('r:')) {
      const bl = teilBloecke.get(k)
      if (!bl) continue
      // eine Folge von Karten der Reaktion bekommt eine Überschrift: die erste wie bisher, spätere nach ihrer ersten Karte
      if (!imLauf) bloecke.push({ art: 'abschnitt', text: ersterLauf ? ansatzUeberschrift(ansaetze[0], 0) : (laufTitel.get(k) ?? t('Reaktion')) })
      bloecke.push(...bl)
      imLauf = true
      ersterLauf = false
      continue
    }
    const bl = k === 'reaktion' ? reaktionGesamt : (modulBloecke.get(k) ?? [])
    if (!bl.length) continue
    bloecke.push(...bl)
    imLauf = false
  }
  if (optionen.nebenAlsSeite) for (const a of neben) bloecke.push({ art: 'abschnitt', text: a.titel }, ...bloeckeAus(a.inhalt, ordner))
  // Abschnitte durchnummeriert wie in Entwurf 5 (1 Reaktion, 2 Durchführung …)
  let abschnittNr = 0
  for (const b of bloecke) if (b.art === 'abschnitt') b.nr = ++abschnittNr

  const notizen = [
    ...(optionen.nebenAlsSeite ? [] : neben.map((a) => t('Neben der Folie:') + '\n' + alsNotiz(a.inhalt))),
    ...claude.map((a) => alsNotiz(a.inhalt)),
    ...dateien.map((a) => t('Dateien:') + '\n' + alsNotiz(a.inhalt)),
    t('Aus der Laborbuch-App, {pfad}', { pfad: `Laborbuch/${ordner}/${ordner}.md` })
  ].filter(Boolean)
  return {
    nr: text(felder.nr) || ordner,
    titel: text(felder.titel),
    datum: datumText(text(felder.datum)),
    projekt: text(felder.projekt),
    bloecke: bloecke.filter((b) => b.art !== 'text' || b.absaetze.length),
    notizen: notizen.join('\n\n')
  }
}

/* ---------- Auf Folien verteilen ---------- */

// Maße in cm; Folie A4 hoch wie das alte Laborbuch (19,05 × 27,517 cm)
export const FOLIE = { breite: 19.05, hoehe: 27.517, rand: 0.6, oben: 2.3, unten: 0.8 }
export const INHALT_BREITE = FOLIE.breite - 2 * FOLIE.rand
// Schriftgrößen in pt für PDF und PowerPoint gleich (Wahl vom 28.10.2026: Entwurf 5, „in PowerPoint genauso“)
export const SCHRIFT = { text: 10, tabelle: 9.5, abschnitt: 10.5, beschriftung: 7.5, klein: 7.5 }
// Breite der Mitte in der App (CSS-Pixel), damit ein Bild auf der Folie den gleichen Anteil der Breite hat
export const APP_BREITE_PX = 608

const PT = 2.54 / 72 // cm je Punkt

// Zeilen, die ein Text bei gegebener Breite ungefähr braucht (mittlere Zeichenbreite etwa 0,52 der Schriftgröße)
export function zeilenGeschaetzt(t: string, breiteCm: number, schriftPt: number): number {
  const proZeile = Math.max(8, Math.floor(breiteCm / (0.52 * schriftPt * PT)))
  return t.split('\n').reduce((s, z) => s + Math.max(1, Math.ceil(z.length / proZeile)), 0)
}

export function absatzHoehe(a: Absatz, breiteCm: number, schrift = SCHRIFT.text): number {
  const pt = a.art === 'ueberschrift' ? schrift + 1 : schrift
  const einzug = a.art === 'punkt' || a.art === 'nummer' ? 0.6 * (a.ebene + 1) : 0
  return zeilenGeschaetzt(reinerText(a.laeufe), breiteCm - einzug, pt) * pt * 1.2 * PT + (a.abstand ? 0.25 : 0) + (a.art === 'ueberschrift' ? 0.15 : 0)
}

export function zeilenHoehe(zeile: Zelle[], spalten: number[], breiteCm: number, pt = SCHRIFT.tabelle): number {
  const zeilen = Math.max(1, ...zeile.map((c, k) => zeilenGeschaetzt(reinerText(c), spalten[k] * breiteCm - 0.2, pt)))
  return zeilen * pt * 1.2 * PT + 0.12
}

export type BildMasse = { breitePx: number; hoehePx: number }

export type Platziert =
  | { art: 'abschnitt'; text: string; nr?: number; x: number; y: number; b: number; h: number }
  | { art: 'text'; absaetze: Absatz[]; klein?: boolean; x: number; y: number; b: number; h: number }
  | { art: 'bild'; pfad: string; unter: Lauf[]; x: number; y: number; b: number; h: number; unterH: number; flaeche?: { y: number; h: number } }
  | { art: 'tabelle'; zeilen: Zelle[][]; kopf: boolean; spalten: number[]; arten?: Zeilenart[]; rechts?: boolean[]; hoehen: number[]; x: number; y: number; b: number; h: number }

// Höhe einer Zeile der Tabelle; eine Lücke zwischen zwei Stufen ist nur ein schmaler Streifen
export const LUECKE_H = 0.18
const zeilenH = (b: Extract<Block, { art: 'tabelle' }>, k: number, breite: number) => (b.arten?.[k] === 'luecke' ? LUECKE_H : zeilenHoehe(b.zeilen[k], b.spalten, breite))

// Bilder des Eintrags im Export: vier in einer Reihe; hohe Bilder (z. B. DC-Platten) schmaler, damit eine Reihe nicht
// höher als 5,5 cm wird. Breite als Pixel der App-Mitte (wie breitePx der Bilder in der Beschreibung)
export function rasterBreitePx(b: { breite: number; hoehe: number }): number {
  const zelle = (INHALT_BREITE - 3 * 0.3) / 4
  const breite = Math.min(zelle, (5.5 * b.breite) / Math.max(1, b.hoehe)) - 1e-3
  return (breite / INHALT_BREITE) * APP_BREITE_PX
}

// Verteilt die Blöcke von oben nach unten auf Folien; Text und Tabellen werden an Absätzen bzw. Zeilen geteilt,
// Bilder nebeneinander gesetzt, solange sie in die Breite passen. masse liefert die Pixelgröße eines Bildes
// (null: Bild fehlt, dann ein Hinweis als Text).
// optionen.abschnittAbstand: Abstand über einer Überschrift (PDF: mehr Luft zwischen den Abschnitten)
export function verteile(bloecke: Block[], masse: (pfad: string) => BildMasse | null, optionen: { abschnittAbstand?: number } = {}): Platziert[][] {
  const folien: Platziert[][] = [[]]
  const unten = FOLIE.hoehe - FOLIE.unten
  let y = FOLIE.oben
  const neueFolie = () => {
    folien.push([])
    y = FOLIE.oben
  }
  const platz = () => unten - y
  const x0 = FOLIE.rand
  const B = INHALT_BREITE
  let reihe: { bis: number; unten: number } | null = null // Bilder nebeneinander: rechtes Ende und Unterkante der Reihe

  const schliesseReihe = () => {
    if (reihe) y = reihe.unten + 0.3
    reihe = null
  }

  const fliesse = (b: Block) => {
    if (b.art !== 'bild') schliesseReihe()
    if (b.art === 'abschnitt') {
      const h = 0.75
      // eine Überschrift nicht allein unten auf der Folie lassen
      if (platz() < h + 1.5 && folien[folien.length - 1].length) neueFolie()
      const vor = folien[folien.length - 1].length ? (optionen.abschnittAbstand ?? 0.1) : 0.1
      folien[folien.length - 1].push({ art: 'abschnitt', text: b.text, ...(b.nr ? { nr: b.nr } : {}), x: x0, y: y + vor, b: B, h })
      y += h + vor
    } else if (b.art === 'text') {
      let teil: Absatz[] = []
      let h = 0
      const setze = () => {
        if (!teil.length) return
        folien[folien.length - 1].push({ art: 'text', absaetze: teil, ...(b.klein ? { klein: true } : {}), x: x0, y, b: B, h })
        y += h + (b.klein ? 0.12 : 0.2)
        teil = []
        h = 0
      }
      for (const a of b.absaetze) {
        const ah = absatzHoehe(teil.length ? a : { ...a, abstand: false }, B, b.klein ? SCHRIFT.klein : SCHRIFT.text)
        // eine Zwischenüberschrift braucht noch etwas Platz darunter, sonst kommt sie mit auf die nächste Folie
        if (h + ah + (a.art === 'ueberschrift' ? 1.5 : 0) > platz() && (teil.length || folien[folien.length - 1].length)) {
          setze()
          neueFolie()
        }
        teil.push(teil.length ? a : { ...a, abstand: false })
        h += ah
      }
      setze()
    } else if (b.art === 'tabelle') {
      // geteilt an Zeilen; Zeilenarten und Höhen gehen mit, damit beide Ausgaben gleich zeichnen
      let teil: number[] = []
      let h = 0
      const setze = () => {
        if (!teil.length) return
        folien[folien.length - 1].push({
          art: 'tabelle',
          zeilen: teil.map((k) => b.zeilen[k]),
          kopf: b.kopf && teil[0] === 0,
          spalten: b.spalten,
          ...(b.arten ? { arten: teil.map((k) => b.arten![k]) } : {}),
          ...(b.rechts ? { rechts: b.rechts } : {}),
          hoehen: teil.map((k) => zeilenH(b, k, B)),
          x: x0,
          y,
          b: B,
          h
        })
        y += h + 0.2
        teil = []
        h = 0
      }
      b.zeilen.forEach((_z, k) => {
        const zh = zeilenH(b, k, B)
        if (h + zh > platz() && (teil.length || folien[folien.length - 1].length)) {
          setze()
          neueFolie()
        }
        teil.push(k)
        h += zh
      })
      setze()
    } else {
      const m = masse(b.pfad)
      if (!m) {
        schliesseReihe()
        const absaetze: Absatz[] = [{ laeufe: [{ text: t('Bild fehlt: {name}', { name: String(b.pfad.split('/').pop()) }), kursiv: true }], art: 'text', ebene: 0, abstand: false }]
        folien[folien.length - 1].push({ art: 'text', absaetze, x: x0, y, b: B, h: 0.5 })
        y += 0.7
        return
      }
      // Breite wie in der App (Anteil der Mitte), ohne Angabe die volle Breite bzw. die eigene Größe
      let breite = Math.min(B, b.breitePx ? (b.breitePx / APP_BREITE_PX) * B : Math.min(B, (m.breitePx / 96) * 2.54))
      let hoehe = (breite * m.hoehePx) / Math.max(1, m.breitePx)
      const maxH = 13
      if (hoehe > maxH) {
        breite *= maxH / hoehe
        hoehe = maxH
      }
      const unterH = b.unter.length ? zeilenGeschaetzt(reinerText(b.unter), Math.max(breite, 3), SCHRIFT.beschriftung) * SCHRIFT.beschriftung * 1.2 * PT + 0.05 : 0
      if (b.flaeche) {
        // Schema: mittig auf einer grauen Fläche über die ganze Breite, wie oben auf den alten Folien
        schliesseReihe()
        const rand = 0.25
        if (breite > B - 2 * rand) {
          hoehe *= (B - 2 * rand) / breite
          breite = B - 2 * rand
        }
        if (hoehe + 2 * rand + unterH > platz() && folien[folien.length - 1].length) neueFolie()
        folien[folien.length - 1].push({ art: 'bild', pfad: b.pfad, unter: b.unter, x: x0 + (B - breite) / 2, y: y + rand, b: breite, h: hoehe, unterH, flaeche: { y, h: hoehe + 2 * rand + unterH } })
        y += hoehe + 2 * rand + unterH + 0.2
        return
      }
      const gesamt = hoehe + unterH
      const r = reihe as { bis: number; unten: number } | null
      let x = x0
      if (r && r.bis + 0.3 + breite <= x0 + B + 1e-6 && y + gesamt <= unten) {
        x = r.bis + 0.3
      } else {
        schliesseReihe()
        if (gesamt > platz() && folien[folien.length - 1].length) neueFolie()
      }
      folien[folien.length - 1].push({ art: 'bild', pfad: b.pfad, unter: b.unter, x, y, b: breite, h: hoehe, unterH })
      reihe = { bis: x + breite, unten: Math.max(r && x !== x0 ? r.unten : y, y + gesamt) }
    }
  }

  // Abschnitt mit Text und Bildern: Text links, Bilder rechts, wie auf den alten Folien; passt es nicht auf eine
  // Folie, laufen die Blöcke untereinander
  const LINKS = B * 0.6
  const RECHTS = B - LINKS - 0.4
  const zweispaltig = (gruppe: Block[]): boolean => {
    const links = gruppe.filter((b) => b.art === 'text' || b.art === 'tabelle')
    const bilder = gruppe.filter((b): b is Extract<Block, { art: 'bild' }> => b.art === 'bild')
    if (!links.length || !bilder.length || bilder.some((b) => b.flaeche)) return false
    const hoehen = links.map((b) =>
      b.art === 'text'
        ? b.absaetze.reduce((s, a, i) => s + absatzHoehe(i ? a : { ...a, abstand: false }, LINKS), 0)
        : b.art === 'tabelle'
          ? b.zeilen.reduce((s, _z, k) => s + zeilenH(b, k, LINKS), 0)
          : 0
    )
    const hl = hoehen.reduce((s, h) => s + h, 0) + 0.2 * (links.length - 1)
    const groessen = bilder.map((b) => masse(b.pfad))
    if (groessen.some((m) => !m)) return false
    // Bilder rechts in Reihen, so viele nebeneinander, wie in die Spalte passen; maxB: größte Breite eines Bildes
    const baue = (maxB: number) => {
      const masze = bilder.map((b, i) => {
        const m = groessen[i]!
        let breite = Math.min(maxB, b.breitePx ? (b.breitePx / APP_BREITE_PX) * B : (m.breitePx / 96) * 2.54)
        let hoehe = (breite * m.hoehePx) / Math.max(1, m.breitePx)
        if (hoehe > 9) {
          breite *= 9 / hoehe
          hoehe = 9
        }
        const unterH = b.unter.length ? zeilenGeschaetzt(reinerText(b.unter), Math.max(breite, 3), SCHRIFT.beschriftung) * SCHRIFT.beschriftung * 1.2 * PT + 0.05 : 0
        return { b, breite, hoehe, unterH }
      })
      const reihen: (typeof masze)[] = []
      for (const m of masze) {
        const letzte = reihen[reihen.length - 1]
        if (letzte && letzte.reduce((s, x) => s + x.breite + 0.25, 0) + m.breite <= RECHTS + 1e-6) letzte.push(m)
        else reihen.push([m])
      }
      const reihenH = reihen.map((r) => Math.max(...r.map((x) => x.hoehe + x.unterH)))
      return { reihen, reihenH, hr: reihenH.reduce((s, h) => s + h, 0) + 0.25 * (reihen.length - 1) }
    }
    // Ziel: in den freien Platz der Folie (ab 3 cm), sonst eine ganze Folie, und nicht höher als nötig; dafür
    // zuerst zwei Bilder nebeneinander, dann kleiner, aber nicht schmaler als 2,5 cm
    const frei = platz() >= 3 ? platz() : unten - FOLIE.oben
    const ziel = Math.max(hl, frei)
    let maxB = RECHTS
    let aufbau = baue(maxB)
    if (aufbau.hr > ziel && bilder.length > 1) aufbau = baue((maxB = (RECHTS - 0.25) / 2))
    while (aufbau.hr > ziel && maxB * 0.9 >= 2.5) aufbau = baue((maxB *= 0.9))
    const { reihen, reihenH, hr } = aufbau
    const h = Math.max(hl, hr)
    if (h > unten - FOLIE.oben) return false
    if (h > platz() && folien[folien.length - 1].length) {
      // eine Überschrift direkt davor kommt mit auf die neue Folie
      const vorher = folien[folien.length - 1]
      const ueber = vorher[vorher.length - 1]?.art === 'abschnitt' ? vorher.pop() : undefined
      neueFolie()
      if (ueber) {
        folien[folien.length - 1].push({ ...ueber, y: y + 0.1 })
        y += ueber.h + 0.1
      }
    }
    let yl = y
    links.forEach((b, i) => {
      if (b.art === 'text') folien[folien.length - 1].push({ art: 'text', absaetze: b.absaetze.map((a, k) => (k ? a : { ...a, abstand: false })), x: x0, y: yl, b: LINKS, h: hoehen[i] })
      else if (b.art === 'tabelle')
        folien[folien.length - 1].push({ art: 'tabelle', zeilen: b.zeilen, kopf: b.kopf, spalten: b.spalten, ...(b.arten ? { arten: b.arten } : {}), ...(b.rechts ? { rechts: b.rechts } : {}), hoehen: b.zeilen.map((_z, k) => zeilenH(b, k, LINKS)), x: x0, y: yl, b: LINKS, h: hoehen[i] })
      yl += hoehen[i] + 0.2
    })
    let yr = y
    reihen.forEach((r, i) => {
      let x = x0 + LINKS + 0.4
      for (const m of r) {
        folien[folien.length - 1].push({ art: 'bild', pfad: m.b.pfad, unter: m.b.unter, x, y: yr, b: m.breite, h: m.hoehe, unterH: m.unterH })
        x += m.breite + 0.25
      }
      yr += reihenH[i] + 0.25
    })
    y += h + 0.3
    return true
  }

  // je Abschnitt (Überschrift und die Blöcke bis zur nächsten)
  // Höhe des ersten Inhalts unter einer Überschrift (höchstens 6 cm): so viel Platz muss unter ihr noch frei sein
  const ersteHoehe = (b: Block | undefined): number => {
    if (!b) return 0
    if (b.art === 'text') return absatzHoehe({ ...b.absaetze[0], abstand: false }, B)
    if (b.art === 'tabelle') return b.zeilen.slice(0, 2).reduce((s, _z, k) => s + zeilenH(b, k, B), 0)
    if (b.art === 'bild') {
      const m = masse(b.pfad)
      if (!m) return 0.7
      const breite = Math.min(B, b.breitePx ? (b.breitePx / APP_BREITE_PX) * B : (m.breitePx / 96) * 2.54)
      return Math.min(6, (breite * m.hoehePx) / Math.max(1, m.breitePx))
    }
    return 0
  }
  const gruppen: { kopf?: Block; bloecke: Block[] }[] = [{ bloecke: [] }]
  for (const b of bloecke) {
    if (b.art === 'abschnitt') gruppen.push({ kopf: b, bloecke: [] })
    else gruppen[gruppen.length - 1].bloecke.push(b)
  }
  for (const g of gruppen) {
    if (g.kopf) {
      schliesseReihe()
      if (platz() < 0.85 + ersteHoehe(g.bloecke[0]) && folien[folien.length - 1].length) neueFolie()
      fliesse(g.kopf)
    }
    if (g.bloecke.length && !zweispaltig(g.bloecke)) for (const b of g.bloecke) fliesse(b)
  }
  schliesseReihe()
  return folien.filter((f, i) => f.length || i === 0)
}
