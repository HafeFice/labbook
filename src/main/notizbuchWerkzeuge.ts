// Werkzeuge für Claude im Notizbuch (Rückmeldung vom 16.11.2026: „wär schön, wenn wir ein eigenen Claude Fenster für die
// jeweiligen Notizbucheinträge bekommen könnten … Claude sollte in der Lage sein, die Tools im Notizbuch zu nutzen“):
// eine Seite ansehen (Objekte mit Lage und Inhalt, dazu ein Bild, wenn die Seite in der App offen ist), Neues hinzufügen
// (Text, Zettel, Form, Pfeil, Rahmen, Struktur aus SMILES, Reaktionsschema, Reaktionspfeil, Eintragskarte, Bild) und
// Vorhandenes ändern oder löschen. Geschrieben wird die Datei der Seite mit Prüfsumme wie in der Oberfläche; die offene
// Seite lädt sie nach und führt sie mit dem zusammen, was der Nutzer gerade tut (fuehreZusammen in shared/notizbuch.ts), Strg+Z
// nimmt Claudes Änderung zurück. Was Claude hinzufügt, trägt claude: true. Läuft auch im Anschluss für die Claude-App
// (ohne Electron), dort ohne Bild.
import { randomUUID } from 'node:crypto'
import { existsSync, promises as fsp } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve } from 'node:path'
import type { Werkzeug, WerkzeugAntwort } from './mcp.ts'
import { NotizbuchAblage } from './notizbuchAblage.ts'
import { andocken, gesamtKasten, gueltigerName, kasten, NB_FARBEN, NB_FORMEN, NB_PASTELL, neueId, NOTIZ_FARBE, verschoben, type NbForm, type NbObjekt, type Notizbuch } from '../shared/notizbuch.ts'
import { chemdrawAlsSvg, smilesAlsCdx } from './chemdraw.ts'
import { zeichneSchema, zeilenAus, type SchemaStoff } from './schemaZeichnen.ts'
import { inchiSchluessel } from './strukturIndex.ts'
import { vorbilderSuchen } from './vorbilder.ts'

type Roh = Record<string, unknown>
type Pfeil = Extract<NbObjekt, { art: 'pfeil' }>
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const zahl = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined)
const r0 = (v: number) => Math.round(v)
const kurz = (s: string, n = 300) => {
  const x = s.replace(/\s+/g, ' ').trim()
  return x.length > n ? x.slice(0, n - 1) + '…' : x
}
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object' && !Array.isArray(x)) : [])

// ---------------------------------------------------------------------------------------------------------------
// Bild der Seite aus der Oberfläche (nur in der App): der Hauptprozess fragt das Fenster, die offene Seite zeichnet es
// wie beim Export (Notizbuch.tsx); ohne offene Seite oder ohne Antwort nach 12 s gibt es keins.
type FensterArtig = { isDestroyed(): boolean; webContents: { send(kanal: string, ...a: unknown[]): void } }
let nbBild: ((name: string) => Promise<Uint8Array | null>) | null = null
export function setzeNbBild(f: ((name: string) => Promise<Uint8Array | null>) | null): void {
  nbBild = f
}
const offeneBilder = new Map<string, (d: Uint8Array | null) => void>()
export function frageNbBild(fenster: FensterArtig | null, name: string, ms = 12000): Promise<Uint8Array | null> {
  if (!fenster || fenster.isDestroyed()) return Promise.resolve(null)
  const id = randomUUID()
  return new Promise((fertig) => {
    const uhr = setTimeout(() => {
      offeneBilder.delete(id)
      fertig(null)
    }, ms)
    offeneBilder.set(id, (d) => {
      clearTimeout(uhr)
      offeneBilder.delete(id)
      fertig(d)
    })
    fenster.webContents.send('notizbuch:bildAnfrage', { id, name })
  })
}
export function beantworteNbBild(id: string, daten: Uint8Array | null): void {
  offeneBilder.get(id)?.(daten)
}

// ---------------------------------------------------------------------------------------------------------------
// Farben: die fünf Stiftfarben der App; Zettel in den hellen Farben dazu (gelb wie die Vorgabe, grau zu Schwarz)
const STIFT: Record<string, string> = { schwarz: NB_FARBEN[0], blau: NB_FARBEN[1], rot: NB_FARBEN[2], gruen: NB_FARBEN[3], grün: NB_FARBEN[3], gelb: NB_FARBEN[4] }
const ZETTEL: Record<string, string> = {
  gelb: NOTIZ_FARBE,
  grau: NB_PASTELL[NB_FARBEN[0]],
  schwarz: NB_PASTELL[NB_FARBEN[0]],
  blau: NB_PASTELL[NB_FARBEN[1]],
  rot: NB_PASTELL[NB_FARBEN[2]],
  gruen: NB_PASTELL[NB_FARBEN[3]],
  grün: NB_PASTELL[NB_FARBEN[3]]
}
function farbe(v: unknown, tafel: Record<string, string>, vorgabe: string): string {
  const s = text(v).toLowerCase()
  if (!s) return vorgabe
  if (tafel[s]) return tafel[s]
  if (/^#[0-9a-f]{6}$/.test(s)) return s
  throw new Error(`farbe: ${[...new Set(Object.keys(tafel).filter((k) => k !== 'grün'))].join(', ')} oder #rrggbb.`)
}
function farbName(f: string | undefined, zettel = false): string {
  if (!f) return zettel ? 'gelb' : 'schwarz'
  const t = Object.entries(zettel ? ZETTEL : STIFT).find(([k, v]) => v.toLowerCase() === f.toLowerCase() && k !== 'grün' && !(zettel && k === 'schwarz'))
  return t ? t[0] : f
}

// ---------------------------------------------------------------------------------------------------------------
// Lesen: eine Zeile je Objekt, Handschrift zusammengefasst
function lage(o: NbObjekt): string {
  if (o.art === 'strich' || o.art === 'pfeil') {
    const k = kasten(o)
    return `x=${r0(k.x)} y=${r0(k.y)} b=${r0(k.b)} h=${r0(k.h)}`
  }
  return `x=${r0(o.x)} y=${r0(o.y)} b=${r0(o.b)} h=${r0(o.h)}${o.drehung ? ` gedreht ${r0(o.drehung)}°` : ''}`
}
function innen(r: NbObjekt, o: NbObjekt): boolean {
  if (r.id === o.id) return false
  const a = kasten(r)
  const k = kasten(o)
  return k.x >= a.x && k.y >= a.y && k.x + k.b <= a.x + a.b && k.y + k.h <= a.y + a.h
}
export function beschreibe(o: NbObjekt, alle: NbObjekt[]): string {
  const c = 'claude' in o && o.claude ? ' · von Claude' : ''
  switch (o.art) {
    case 'text':
      return `${o.id} text ${lage(o)}${o.groesse ? ` ${o.groesse} px` : ''} ${farbName(o.farbe)}${o.html ? ' (formatiert)' : ''}: „${kurz(o.text)}“${c}`
    case 'notiz':
      return `${o.id} zettel ${lage(o)} ${farbName(o.farbe, true)}: „${kurz(o.text)}“${c}`
    case 'claude':
      return `${o.id} antwortblase ${lage(o)}: „${kurz(o.text, 200)}“`
    case 'bild':
      return `${o.id} bild ${lage(o)} ${o.datei}${o.unterschrift ? ` „${kurz(o.unterschrift, 120)}“` : ''}${o.ausschnitt ? ' (zugeschnitten)' : ''}${c}`
    case 'struktur':
      return `${o.id} struktur ${lage(o)}${o.smiles ? ` SMILES ${o.smiles}` : ''} (${o.datei}${o.cdx ? `, ChemDraw ${o.cdx}` : ''})${c}`
    case 'eintrag':
      return `${o.id} eintragskarte ${lage(o)} ${o.ordner}${c}`
    case 'messung':
      return `${o.id} messung ${lage(o)} ${o.messart ?? ''} „${kurz(o.titel || o.pfad, 120)}“${o.ordner ? ` zu ${o.ordner}` : ''}`
    case 'rahmen': {
      const darin = alle.filter((x) => x.art !== 'strich' && innen(o, x)).map((x) => x.id)
      return `${o.id} rahmen ${lage(o)} „${kurz(o.titel, 120)}“${o.fuellung ? ' gefüllt' : ''}${darin.length ? `, darin ${darin.join(', ')}` : ', leer'}${c}`
    }
    case 'form':
      return `${o.id} form ${o.form} ${lage(o)} ${farbName(o.farbe)}${o.fuellung ? ` gefüllt ${o.fuellung}` : ''}${o.strichart ? ` ${o.strichart}` : ''}${c}`
    case 'reaktion':
      return `${o.id} reaktionspfeil ${lage(o)}${o.ueber ? ` über „${kurz(o.ueber, 120)}“` : ''}${o.unter ? ` unter „${kurz(o.unter, 120)}“` : ''}${c}`
    case 'pfeil': {
      const [x1, y1, x2, y2] = o.punkte.map(r0)
      return `${o.id} pfeil ${o.von ? `von ${o.von}` : `von (${x1}, ${y1})`} ${o.nach ? `nach ${o.nach}` : `nach (${x2}, ${y2})`}${o.text ? ` „${kurz(o.text, 120)}“` : ''}${o.spitze === 'beide' ? ', zwei Spitzen' : o.spitze === 'keine' ? ', ohne Spitze' : ''}${c}`
    }
    case 'strich':
      return `${o.id} strich ${lage(o)}`
  }
}
function seiteText(name: string, nb: Notizbuch): string {
  const alle = nb.objekte
  const k = gesamtKasten(alle)
  const striche = alle.filter((o): o is Extract<NbObjekt, { art: 'strich' }> => o.art === 'strich')
  const rest = alle.filter((o) => o.art !== 'strich')
  const zeilen = rest.slice(0, 400).map((o) => '- ' + beschreibe(o, alle))
  if (rest.length > 400) zeilen.push(`- … und ${rest.length - 400} weitere`)
  if (striche.length) {
    const g = gesamtKasten(striche)!
    zeilen.push(
      `- Handschrift: ${striche.length} Striche (${striche.filter((s) => s.marker).length} mit Marker) im Bereich x=${r0(g.x)} y=${r0(g.y)} b=${r0(g.b)} h=${r0(g.h)}; lesen kannst du sie nur im Bild. Kennungen: ${striche
        .slice(0, 200)
        .map((s) => s.id)
        .join(', ')}${striche.length > 200 ? ' …' : ''}`
    )
  }
  return [
    `Notizbuchseite „${name}“${nb.projekt ? `, Projekt ${nb.projekt}` : ''}: ${alle.length} Objekte${k ? `, Fläche x ${r0(k.x)} bis ${r0(k.x + k.b)}, y ${r0(k.y)} bis ${r0(k.y + k.h)}` : ', leer'}.`,
    'Koordinaten in Bildpunkten der Seite: x nach rechts, y nach unten; x, y ist die linke obere Ecke, b und h Breite und Höhe.',
    ...zeilen
  ].join('\n')
}

// ---------------------------------------------------------------------------------------------------------------
// Größe von Bildern aus den Dateien (SVG von ChemDraw: width/height in px; PNG, JPEG, GIF aus dem Kopf)
export function svgGroesse(svg: string): { b: number; h: number } | null {
  const kopf = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? ''
  const w = /\bwidth="([\d.]+)(?:px)?"/.exec(kopf)
  const h = /\bheight="([\d.]+)(?:px)?"/.exec(kopf)
  if (w && h) return { b: Number(w[1]), h: Number(h[1]) }
  const v = /\bviewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/.exec(kopf)
  return v ? { b: Number(v[1]), h: Number(v[2]) } : null
}
export function bildGroesse(d: Uint8Array): { b: number; h: number } | null {
  const u = (i: number) => d[i]
  if (d.length >= 24 && u(0) === 0x89 && u(1) === 0x50) return { b: (u(16) << 24) | (u(17) << 16) | (u(18) << 8) | u(19), h: (u(20) << 24) | (u(21) << 16) | (u(22) << 8) | u(23) }
  if (d.length > 10 && u(0) === 0x47 && u(1) === 0x49) return { b: u(6) | (u(7) << 8), h: u(8) | (u(9) << 8) }
  if (d.length > 4 && u(0) === 0xff && u(1) === 0xd8) {
    let i = 2
    while (i + 9 < d.length) {
      if (u(i) !== 0xff) return null
      const m = u(i + 1)
      const l = (u(i + 2) << 8) | u(i + 3)
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (u(i + 5) << 8) | u(i + 6), b: (u(i + 7) << 8) | u(i + 8) }
      i += 2 + l
    }
  }
  return null
}
const passend = (g: { b: number; h: number } | null, maxB: number, maxH: number, vorgabe: { b: number; h: number }) => {
  if (!g || !(g.b > 0) || !(g.h > 0)) return vorgabe
  const f = Math.min(1, maxB / g.b, maxH / g.h)
  return { b: Math.max(8, r0(g.b * f)), h: Math.max(8, r0(g.h * f)) }
}

// Größe eines Bilds im eigenen Seitenverhältnis: ohne Wunsch wie es ist, sonst so groß, dass es in die gewünschte
// Breite und Höhe passt (nur eine angegeben: die andere folgt)
export function imVerhaeltnis(g: { b: number; h: number }, b?: number, h?: number): { b: number; h: number } {
  if (!(g.b > 0) || !(g.h > 0) || (!(b && b > 0) && !(h && h > 0))) return { b: Math.max(8, g.b), h: Math.max(8, g.h) }
  const f = Math.min(b && b > 0 ? b / g.b : Infinity, h && h > 0 ? h / g.h : Infinity)
  return { b: Math.max(8, r0(g.b * f)), h: Math.max(8, r0(g.h * f)) }
}

// ---------------------------------------------------------------------------------------------------------------
// Seite lesen, ändern und schreiben, je Seite nacheinander; mit Prüfsumme, damit nichts überschrieben wird, was
// inzwischen in der App oder am anderen Rechner dazukam
const reihen = new Map<string, Promise<unknown>>()
function nacheinander<T>(schluessel: string, f: () => Promise<T>): Promise<T> {
  const jetzt = (reihen.get(schluessel) ?? Promise.resolve()).catch(() => undefined).then(f)
  reihen.set(schluessel, jetzt)
  void jetzt.finally(() => reihen.get(schluessel) === jetzt && reihen.delete(schluessel)).catch(() => undefined)
  return jetzt
}

export function notizbuchWerkzeuge(vault: string, vorlage: () => string | null): Werkzeug[] {
  const ablage = new NotizbuchAblage(vault)

  // Name, wie Claude ihn schreibt; Groß- und Kleinschreibung egal
  const seite = async (v: unknown): Promise<string> => {
    const n = gueltigerName(v)
    const alle = await ablage.liste()
    const genau = alle.find((x) => x.name === n) ?? alle.find((x) => n && x.name.toLowerCase() === n.toLowerCase())
    if (!genau) throw new Error(`Die Notizbuchseite „${text(v)}“ gibt es nicht. Vorhanden: ${alle.map((x) => `„${x.name}“`).join(', ') || 'keine'}.`)
    return genau.name
  }
  const aendereSeite = (name: string, f: (nb: Notizbuch) => Notizbuch): Promise<Notizbuch> =>
    nacheinander('nb:' + name, async () => {
      for (let i = 0; i < 4; i++) {
        const r = await ablage.lies(name)
        if ('fehler' in r) throw new Error(`Die Seite „${name}“ ließ sich nicht lesen: ${r.fehler}`)
        const { stand, ...nb } = r
        const neu = f(nb)
        const w = await ablage.schreibe(name, neu, stand)
        if ('ok' in w) return neu
        if ('fehler' in w) throw new Error(w.fehler)
      }
      throw new Error('Die Seite wird gerade ständig geändert; bitte gleich noch einmal versuchen.')
    })
  // Bild der Seite, wenn sie in der App offen ist
  const mitBild = async (name: string, antwort: string, bild: boolean): Promise<WerkzeugAntwort> => {
    if (!bild) return antwort
    const d = nbBild ? await nbBild(name).catch(() => null) : null
    if (!d) return `${antwort}\n(Kein Bild: die Seite ist in der App nicht offen${nbBild ? '' : ' oder dieser Anschluss läuft ohne die App'}.)`
    return { text: `${antwort}\nDas Bild zeigt die ganze Seite (verkleinert).`, bild: { base64: Buffer.from(d).toString('base64'), typ: 'image/png' } }
  }
  // Datei in den Ordner der Seite (Strukturen, Schemata, Bilder)
  const lege = async (name: string, datei: string, daten: Uint8Array) => {
    const r = await ablage.legeAb(name, datei, daten)
    if ('fehler' in r) throw new Error(r.fehler)
    return r
  }

  return [
    {
      name: 'notizbuch_lesen',
      beschreibung:
        'Liest eine Seite des Notizbuchs der App (freie Fläche mit Text, Zetteln, Handschrift, Strukturen, Pfeilen, Rahmen, Bildern, Eintragskarten): je Objekt Kennung, Art, Lage (x, y, b, h in Bildpunkten) und Inhalt, dazu ein Bild der Seite, wenn sie in der App offen ist (Handschrift steht nur im Bild). Ohne name: die Liste der Seiten.',
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Seite, wie in der Liste links' },
          bild: { type: 'boolean', description: 'Bild der Seite mitschicken (Standard ja)' }
        }
      },
      ausfuehren: async (a) => {
        if (!text(a.name)) {
          const alle = await ablage.liste()
          if (!alle.length) return 'Es gibt noch keine Notizbuchseite.'
          return ['Notizbuchseiten (zuletzt geändert zuerst):', ...alle.map((x) => `- „${x.name}“${x.projekt ? `, Projekt ${x.projekt}` : ''}, geändert ${x.geaendert.slice(0, 16).replace('T', ' ')}`)].join('\n')
        }
        const name = await seite(a.name)
        const r = await ablage.lies(name)
        if ('fehler' in r) throw new Error(r.fehler)
        return mitBild(name, seiteText(name, r), a.bild !== false)
      }
    },
    {
      name: 'notizbuch_zeichnen',
      beschreibung:
        'Fügt einer Notizbuchseite Objekte hinzu; [Name] sieht sie sofort und kann sie mit Strg+Z zurücknehmen. objekte: Liste, je { art, … }. Arten: text { text, groesse? (px, Standard 16), farbe? }; zettel { text, farbe? (gelb, grau, blau, rot, gruen) }; form { form (' +
        NB_FORMEN.join(', ') +
        '), b?, h?, farbe?, fuellung? (hell, voll), strichart? (gestrichelt, gepunktet), breite? }; pfeil { von, nach (Kennungen) oder punkte [x1, y1, x2, y2], text?, farbe?, breite?, strichart?, spitze? (ende, beide, keine) }; rahmen { titel, um (Kennungen, die er umschließt) oder x, y, b, h, gefuellt? }; struktur { smiles } (ChemDraw mit [Name]s Vorlage); schema { edukte, produkte, reagenzien? (Listen von SMILES), ueber?, unter? (Zeilen) } (Reaktionsschema mit ChemDraw, bekannte Moleküle wie in [Name]s Zeichnungen); reaktionspfeil { ueber?, unter?, b? }; eintrag { ordner } (Eintragskarte); bild { datei } (PNG, JPEG, GIF oder SVG, Pfad im Laborbuch oder auf dem Rechner, wird in den Ordner der Seite kopiert). Lage: x, y (linke obere Ecke) oder neben / unterhalb (Kennung, dann rechts daneben bzw. darunter); ohne Angabe in einer Reihe unter dem, was schon da ist. ref: eigener Name für ein neues Objekt, auf den sich spätere in derselben Liste beziehen (von, nach, neben, unterhalb, um). farbe: schwarz, blau, rot, gruen, gelb oder #rrggbb. Die Antwort nennt die neuen Kennungen und zeigt die Seite.',
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Seite' },
          objekte: { type: 'array', items: { type: 'object' }, description: 'je { art, … }, siehe oben' },
          bild: { type: 'boolean', description: 'Bild der Seite danach mitschicken (Standard ja)' }
        },
        required: ['name', 'objekte']
      },
      ausfuehren: async (a) => {
        const name = await seite(a.name)
        const wuensche = liste(a.objekte)
        if (!wuensche.length) throw new Error('objekte: mindestens ein Objekt, je { art, … }.')
        if (wuensche.length > 60) throw new Error('objekte: höchstens 60 auf einmal.')
        const ARTEN = ['text', 'zettel', 'notiz', 'form', 'pfeil', 'rahmen', 'struktur', 'schema', 'reaktionspfeil', 'reaktion', 'eintrag', 'bild']
        // zuerst alles, was Dateien braucht (ChemDraw, Bilder), außerhalb der Schreibsperre; Kennungen stehen fest,
        // damit ein zweiter Versuch nach einer Änderung von außen dieselben nimmt
        type Vorbereitet = { w: Roh; art: string; id: string; masse?: { b: number; h: number }; datei?: string; cdx?: string; smiles?: string }
        const vor: Vorbereitet[] = []
        const hinweise: string[] = []
        for (const [i, w] of wuensche.entries()) {
          const art = text(w.art).toLowerCase()
          if (!ARTEN.includes(art)) throw new Error(`objekte[${i}]: art ${text(w.art) || '(fehlt)'} gibt es nicht; möglich: text, zettel, form, pfeil, rahmen, struktur, schema, reaktionspfeil, eintrag, bild.`)
          const v: Vorbereitet = { w, art, id: neueId() }
          if (art === 'struktur') {
            const smiles = text(w.smiles)
            if (!smiles || /\s/.test(smiles) || smiles.length > 2000) throw new Error(`objekte[${i}]: struktur braucht smiles ohne Leerzeichen.`)
            let cdxDaten: Buffer
            try {
              cdxDaten = await smilesAlsCdx(smiles, vorlage())
            } catch (e) {
              throw new Error(`objekte[${i}]: Struktur nicht gezeichnet, ChemDraw ging nicht (${(e as Error).message}). Nichts hinzugefügt.`)
            }
            const cdx = await lege(name, 'Struktur.cdx', cdxDaten)
            const svg = await chemdrawAlsSvg(cdx.voll)
            const bild = await lege(name, cdx.pfad.split('/').pop()!.replace(/\.cdx$/i, '.svg'), Buffer.from(svg, 'utf8'))
            Object.assign(v, { datei: bild.pfad, cdx: cdx.pfad, smiles, masse: passend(svgGroesse(svg), 300, 240, { b: 120, h: 90 }) })
          } else if (art === 'schema') {
            const stoffe = (x: unknown, was: string, muss: boolean): SchemaStoff[] => {
              const l = (Array.isArray(x) ? x : []).map((s) => (typeof s === 'string' ? { smiles: s.trim() } : { smiles: text((s as Roh)?.smiles), ...(text((s as Roh)?.beschriftung) ? { beschriftung: text((s as Roh).beschriftung) } : {}) }))
              if (l.some((s) => !s.smiles || /\s/.test(s.smiles))) throw new Error(`objekte[${i}]: ${was} als SMILES ohne Leerzeichen.`)
              if (muss && !l.length) throw new Error(`objekte[${i}]: schema braucht ${was}.`)
              if (l.length > 6) throw new Error(`objekte[${i}]: höchstens 6 ${was}.`)
              return l
            }
            const zeilen = (x: unknown) => zeilenAus(x as string | string[] | undefined).slice(0, 8).map((z) => z.slice(0, 120))
            const eingabe = { edukte: stoffe(w.edukte, 'edukte', true), produkte: stoffe(w.produkte, 'produkte', true), reagenzien: stoffe(w.reagenzien, 'reagenzien', false), ueber: zeilen(w.ueber), unter: zeilen(w.unter), molmasse: w.molmasse !== false }
            hinweise.push(...(await vorbilderSuchen(vault, [...eingabe.edukte, ...eingabe.reagenzien, ...eingabe.produkte])))
            let r: Awaited<ReturnType<typeof zeichneSchema>>
            try {
              r = await zeichneSchema(eingabe, vorlage(), { schluessel: (x) => inchiSchluessel(x), festerSchluessel: (x) => inchiSchluessel(x, true) })
            } catch (e) {
              throw new Error(`objekte[${i}]: Schema nicht gezeichnet (${(e as Error).message}). Nichts hinzugefügt.`)
            }
            const cdx = await lege(name, 'Schema.cdx', r.cdx)
            const bild = await lege(name, cdx.pfad.split('/').pop()!.replace(/\.cdx$/i, '.svg'), Buffer.from(r.svg, 'utf8'))
            Object.assign(v, { datei: bild.pfad, cdx: cdx.pfad, masse: passend(svgGroesse(r.svg), 900, 400, { b: 500, h: 160 }) })
          } else if (art === 'bild') {
            const roh = text(w.datei)
            if (!roh) throw new Error(`objekte[${i}]: bild braucht datei.`)
            const kandidaten = isAbsolute(roh) ? [roh] : [join(vault, ...roh.split(/[\\/]/)), join(vault, 'Laborbuch', ...roh.split(/[\\/]/))]
            const quelle = kandidaten.find((p) => existsSync(p))
            if (!quelle) throw new Error(`objekte[${i}]: ${roh} gibt es nicht.`)
            const endung = extname(quelle).toLowerCase()
            if (!['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp'].includes(endung)) throw new Error(`objekte[${i}]: nur PNG, JPEG, GIF, WEBP oder SVG.`)
            const daten = await fsp.readFile(quelle)
            const rel = relative(resolve(ablage.ordner(), name), resolve(quelle))
            const imOrdner = !rel.startsWith('..') && !isAbsolute(rel)
            const pfad = imOrdner ? `Laborbuch/_Notizbuch/${name}/${rel.split(/[\\/]/).join('/')}` : (await lege(name, quelle.split(/[\\/]/).pop()!, daten)).pfad
            Object.assign(v, { datei: pfad, masse: passend(endung === '.svg' ? svgGroesse(daten.toString('utf8')) : bildGroesse(daten), 480, 380, { b: 320, h: 240 }) })
          } else if (art === 'eintrag') {
            const ordner = text(w.ordner)
            if (!ordner || /[\\/]/.test(ordner) || !existsSync(join(vault, 'Laborbuch', ordner, `${ordner}.md`))) throw new Error(`objekte[${i}]: den Eintrag ${ordner || '(ordner fehlt)'} gibt es nicht.`)
          }
          vor.push(v)
        }

        // dann die Seite: Lage, Verweise, Objekte
        const neueIds: string[] = []
        await aendereSeite(name, (nb) => {
          const alle = [...nb.objekte]
          const refs = new Map<string, string>()
          const finde = (v: unknown, wofuer: string): NbObjekt => {
            const s = text(v)
            const id = refs.get(s) ?? s
            const o = alle.find((x) => x.id === id)
            if (!o) throw new Error(`${wofuer}: ${s || '(leer)'} ist weder eine Kennung auf der Seite noch ein ref davor.`)
            return o
          }
          // Reihe unter dem Vorhandenen für alles ohne Lage
          const k0 = gesamtKasten(nb.objekte)
          const reihe = { x0: k0 ? k0.x : 0, x: k0 ? k0.x : 0, y: k0 ? k0.y + k0.h + 60 : 0, h: 0 }
          // neben oder unterhalb: so weit nach rechts bzw. unten, bis nichts darunter liegt (Rahmen und Pfeile dürfen;
          // im Test vom 16.11.2026 lag ein Schema „unterhalb“ einer Struktur halb auf dem höheren Zettel daneben)
          const frei = (x: number, y: number, b: number, h: number, wohin: 'rechts' | 'unten', fest: { x: boolean; y: boolean }) => {
            for (let i = 0; i < 200; i++) {
              const im = alle.find((o) => o.art !== 'rahmen' && o.art !== 'pfeil' && ((k) => k.x < x + b && x < k.x + k.b && k.y < y + h && y < k.y + k.h)(kasten(o)))
              if (!im) break
              const k = kasten(im)
              if (wohin === 'unten' && !fest.y) y = k.y + k.h + 30
              else if (wohin === 'rechts' && !fest.x) x = k.x + k.b + 40
              else break
            }
            return { x, y }
          }
          const platz = (w: Roh, b: number, h: number): { x: number; y: number } => {
            const x = zahl(w.x)
            const y = zahl(w.y)
            if (x !== undefined && y !== undefined) return { x, y }
            if (w.neben !== undefined) {
              const k = kasten(finde(w.neben, 'neben'))
              return frei(x ?? k.x + k.b + 40, y ?? k.y, b, h, 'rechts', { x: x !== undefined, y: y !== undefined })
            }
            if (w.unterhalb !== undefined) {
              const k = kasten(finde(w.unterhalb, 'unterhalb'))
              return frei(x ?? k.x, y ?? k.y + k.h + 30, b, h, 'unten', { x: x !== undefined, y: y !== undefined })
            }
            if (reihe.x > reihe.x0 && reihe.x + b > reihe.x0 + 1600) {
              reihe.x = reihe.x0
              reihe.y += reihe.h + 40
              reihe.h = 0
            }
            const p = { x: x ?? reihe.x, y: y ?? reihe.y }
            reihe.x += b + 40
            reihe.h = Math.max(reihe.h, h)
            return p
          }
          neueIds.length = 0
          for (const [i, v] of vor.entries()) {
            const w = v.w
            const fehler = (s: string) => new Error(`objekte[${i}]: ${s}`)
            let o: NbObjekt
            const mass = (vorB: number, vorH: number) => ({ b: Math.max(8, zahl(w.b) ?? vorB), h: Math.max(8, zahl(w.h) ?? vorH) })
            if (v.art === 'text' || v.art === 'zettel' || v.art === 'notiz') {
              const t = typeof w.text === 'string' ? w.text.slice(0, 20000) : ''
              if (!t.trim()) throw fehler('text fehlt.')
              const zeilen = t.split('\n')
              if (v.art === 'text') {
                const g = Math.min(64, Math.max(10, zahl(w.groesse) ?? 16))
                const m = mass(Math.min(600, Math.max(80, Math.max(...zeilen.map((z) => z.length)) * g * 0.55 + 16)), zeilen.length * g * 1.35 + 12)
                o = { id: v.id, art: 'text', ...platz(w, m.b, m.h), ...m, text: t, farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]), groesse: g, claude: true }
              } else {
                const m = mass(220, Math.max(130, zeilen.length * 22 + 30))
                o = { id: v.id, art: 'notiz', ...platz(w, m.b, m.h), ...m, text: t, farbe: farbe(w.farbe, ZETTEL, NOTIZ_FARBE), claude: true }
              }
            } else if (v.art === 'form') {
              const form = text(w.form) as NbForm
              if (!(NB_FORMEN as readonly string[]).includes(form)) throw fehler(`form: ${NB_FORMEN.join(', ')}.`)
              const m = mass(140, 90)
              const fuell = text(w.fuellung)
              const strich = text(w.strichart)
              o = {
                id: v.id,
                art: 'form',
                form,
                ...platz(w, m.b, m.h),
                ...m,
                farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]),
                ...(fuell === 'hell' || fuell === 'voll' ? { fuellung: fuell } : {}),
                ...(strich === 'gestrichelt' || strich === 'gepunktet' ? { strichart: strich } : {}),
                ...(zahl(w.breite) ? { breite: Math.min(12, Math.max(0.5, zahl(w.breite)!)) } : {}),
                claude: true
              }
            } else if (v.art === 'reaktionspfeil' || v.art === 'reaktion') {
              const m = mass(160, 64)
              o = { id: v.id, art: 'reaktion', ...platz(w, m.b, m.h), b: m.b, h: 64, ueber: text(w.ueber), unter: text(w.unter), farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]), claude: true }
            } else if (v.art === 'struktur' || v.art === 'schema' || v.art === 'bild') {
              // Bilder behalten ihr Seitenverhältnis: b und h sind der Platz, in den das Bild passen soll (bis 0.91.0
              // galten beide einzeln, das Bild stand dann mit weißen Streifen in einem zu großen Kasten)
              const m = imVerhaeltnis(v.masse!, zahl(w.b), zahl(w.h))
              o =
                v.art === 'bild'
                  ? { id: v.id, art: 'bild', ...platz(w, m.b, m.h), ...m, datei: v.datei!, ...(text(w.unterschrift) ? { unterschrift: text(w.unterschrift) } : {}), claude: true }
                  : { id: v.id, art: 'struktur', ...platz(w, m.b, m.h), ...m, datei: v.datei!, ...(v.cdx ? { cdx: v.cdx } : {}), ...(v.smiles ? { smiles: v.smiles } : {}), claude: true }
            } else if (v.art === 'eintrag') {
              const m = mass(300, 200)
              o = { id: v.id, art: 'eintrag', ...platz(w, m.b, m.h), ...m, ordner: text(w.ordner), claude: true }
            } else if (v.art === 'rahmen') {
              const titel = text(w.titel)
              let x = zahl(w.x)
              let y = zahl(w.y)
              let b = zahl(w.b)
              let h = zahl(w.h)
              if (Array.isArray(w.um) && w.um.length) {
                const k = gesamtKasten((w.um as unknown[]).map((u) => finde(u, 'um')))!
                ;[x, y, b, h] = [k.x - 24, k.y - 30, k.b + 48, k.h + 54]
              }
              if (x === undefined || y === undefined || b === undefined || h === undefined) throw fehler('rahmen braucht um (Kennungen) oder x, y, b, h.')
              const r: NbObjekt = { id: v.id, art: 'rahmen', x, y, b, h, titel, ...(w.gefuellt === true ? { fuellung: true } : {}), ...(w.farbe !== undefined ? { farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]) } : {}), claude: true }
              alle.unshift(r) // hinter alles andere, wie in der App
              neueIds.push(v.id)
              if (text(w.ref)) refs.set(text(w.ref), v.id)
              continue
            } else {
              // pfeil
              const spitze = text(w.spitze)
              const strich = text(w.strichart)
              let von: string | undefined
              let nach: string | undefined
              let punkte: [number, number, number, number] = [0, 0, 0, 0]
              if (w.von !== undefined || w.nach !== undefined) {
                if (w.von === undefined || w.nach === undefined) throw fehler('pfeil braucht von und nach (oder punkte).')
                von = finde(w.von, 'von').id
                nach = finde(w.nach, 'nach').id
              } else if (Array.isArray(w.punkte) && w.punkte.length === 4 && w.punkte.every((p) => zahl(p) !== undefined)) punkte = (w.punkte as unknown[]).map((p) => zahl(p)!) as [number, number, number, number]
              else throw fehler('pfeil braucht von und nach (Kennungen) oder punkte [x1, y1, x2, y2].')
              const p: Pfeil = {
                id: v.id,
                art: 'pfeil',
                punkte,
                ...(von ? { von } : {}),
                ...(nach ? { nach } : {}),
                farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]),
                ...(text(w.text) ? { text: text(w.text) } : {}),
                ...(zahl(w.breite) ? { breite: Math.min(12, Math.max(0.5, zahl(w.breite)!)) } : {}),
                ...(strich === 'gestrichelt' || strich === 'gepunktet' ? { strichart: strich } : {}),
                ...(spitze === 'beide' || spitze === 'keine' ? { spitze } : {}),
                claude: true
              }
              o = von ? { ...p, punkte: andocken(p, alle) } : p
            }
            if (zahl(w.drehung) && (o.art === 'text' || o.art === 'notiz' || o.art === 'form' || o.art === 'bild' || o.art === 'struktur')) o = { ...o, drehung: zahl(w.drehung)! }
            alle.push(o)
            neueIds.push(v.id)
            if (text(w.ref)) refs.set(text(w.ref), v.id)
          }
          return { ...nb, objekte: alle }
        })
        const zeilen = vor.map((v, i) => `- ${neueIds[i] ?? v.id} ${v.art}${text(v.w.ref) ? ` (ref ${text(v.w.ref)})` : ''}`)
        return mitBild(name, [`Auf „${name}“ hinzugefügt (${vor.length}):`, ...zeilen, ...hinweise].join('\n'), a.bild !== false)
      }
    },
    {
      name: 'notizbuch_aendern',
      beschreibung:
        'Ändert oder löscht Objekte auf einer Notizbuchseite (Kennungen aus notizbuch_lesen); [Name] kann es mit Strg+Z zurücknehmen. Was [Name] selbst auf die Seite gebracht hat, nur auf [Name]s Wunsch ändern oder löschen. aenderungen: Liste, je { id, … }: x, y (linke obere Ecke) oder dx, dy (verschieben, auch Pfeile und Handschrift); b, h; text (Text, Zettel, Beschriftung eines Pfeils; die Formatierung geht dabei verloren); titel (Rahmen); ueber, unter (Reaktionspfeil); farbe; groesse (Text); drehung (Grad); form, fuellung, strichart, breite, spitze wie bei notizbuch_zeichnen; loeschen: true. Angedockte Pfeile gehen mit.',
      schema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Seite' },
          aenderungen: { type: 'array', items: { type: 'object' }, description: 'je { id, … }, siehe oben' },
          bild: { type: 'boolean', description: 'Bild der Seite danach mitschicken (Standard ja)' }
        },
        required: ['name', 'aenderungen']
      },
      ausfuehren: async (a) => {
        const name = await seite(a.name)
        const wuensche = liste(a.aenderungen)
        if (!wuensche.length) throw new Error('aenderungen: mindestens eine, je { id, … }.')
        if (wuensche.length > 400) throw new Error('aenderungen: höchstens 400 auf einmal.')
        const bericht: string[] = []
        await aendereSeite(name, (nb) => {
          bericht.length = 0
          let alle = [...nb.objekte]
          const bewegt = new Set<string>()
          for (const [i, w] of wuensche.entries()) {
            const id = text(w.id)
            const pos = alle.findIndex((o) => o.id === id)
            if (pos < 0) throw new Error(`aenderungen[${i}]: ${id || '(id fehlt)'} gibt es auf der Seite nicht.`)
            let o = alle[pos]
            const fehler = (s: string) => new Error(`aenderungen[${i}] (${id}, ${o.art}): ${s}`)
            if (w.loeschen === true) {
              alle = alle.filter((x) => x.id !== id)
              bericht.push(`- ${id} gelöscht: ${beschreibe(o, nb.objekte)}`)
              continue
            }
            const vorher = beschreibe(o, alle)
            const dx = zahl(w.dx)
            const dy = zahl(w.dy)
            if (dx !== undefined || dy !== undefined) {
              o = verschoben(o, dx ?? 0, dy ?? 0)
              bewegt.add(id)
            }
            if (zahl(w.x) !== undefined || zahl(w.y) !== undefined) {
              if (o.art === 'pfeil' || o.art === 'strich') {
                const k = kasten(o)
                o = verschoben(o, (zahl(w.x) ?? k.x) - k.x, (zahl(w.y) ?? k.y) - k.y)
              } else o = { ...o, x: zahl(w.x) ?? o.x, y: zahl(w.y) ?? o.y }
              bewegt.add(id)
            }
            if (zahl(w.b) !== undefined || zahl(w.h) !== undefined) {
              if (o.art === 'pfeil' || o.art === 'strich') throw fehler('Pfeile und Handschrift haben keine Größe; mit dx, dy verschieben.')
              // Bilder und Strukturen im Seitenverhältnis ihres Kastens, alles andere frei
              o = o.art === 'bild' || o.art === 'struktur' ? { ...o, ...imVerhaeltnis({ b: o.b, h: o.h }, zahl(w.b), zahl(w.h)) } : { ...o, b: Math.max(8, zahl(w.b) ?? o.b), h: Math.max(8, zahl(w.h) ?? o.h) }
              bewegt.add(id)
            }
            if (Array.isArray(w.punkte) && o.art === 'pfeil') {
              if (w.punkte.length !== 4 || !w.punkte.every((p) => zahl(p) !== undefined)) throw fehler('punkte: [x1, y1, x2, y2].')
              const { von: _v, nach: _n, ...rest } = o
              o = { ...rest, punkte: (w.punkte as unknown[]).map((p) => zahl(p)!) as [number, number, number, number] }
            }
            if (w.text !== undefined) {
              const t = typeof w.text === 'string' ? w.text.slice(0, 20000) : ''
              if (o.art === 'text' || o.art === 'notiz' || o.art === 'claude') {
                const { html: _h, ...rest } = o as Extract<NbObjekt, { art: 'text' | 'notiz' }>
                o = { ...(rest as NbObjekt), text: t } as NbObjekt
              } else if (o.art === 'pfeil') o = t.trim() ? { ...o, text: t.trim() } : (({ text: _t, ...rest }) => rest)(o)
              else throw fehler('text gibt es nur bei Text, Zettel und Pfeil.')
            }
            if (w.titel !== undefined) {
              if (o.art !== 'rahmen') throw fehler('titel gibt es nur bei Rahmen.')
              o = { ...o, titel: text(w.titel) }
            }
            if (w.ueber !== undefined || w.unter !== undefined) {
              if (o.art !== 'reaktion') throw fehler('ueber und unter gibt es nur beim Reaktionspfeil.')
              o = { ...o, ...(w.ueber !== undefined ? { ueber: text(w.ueber) } : {}), ...(w.unter !== undefined ? { unter: text(w.unter) } : {}) }
            }
            if (w.farbe !== undefined) {
              if (o.art === 'notiz') o = { ...o, farbe: farbe(w.farbe, ZETTEL, NOTIZ_FARBE) }
              else if (o.art === 'text' || o.art === 'form' || o.art === 'rahmen' || o.art === 'reaktion' || o.art === 'pfeil' || o.art === 'strich') o = { ...o, farbe: farbe(w.farbe, STIFT, NB_FARBEN[0]) }
              else throw fehler('hat keine Farbe.')
            }
            if (w.groesse !== undefined) {
              if (o.art !== 'text' && o.art !== 'notiz') throw fehler('groesse gibt es nur bei Text und Zettel.')
              o = { ...o, groesse: Math.min(64, Math.max(10, zahl(w.groesse) ?? 16)) }
            }
            if (w.drehung !== undefined) {
              if (o.art === 'pfeil' || o.art === 'strich' || o.art === 'rahmen' || o.art === 'reaktion' || o.art === 'eintrag' || o.art === 'messung' || o.art === 'claude') throw fehler('lässt sich nicht drehen.')
              const g = ((((zahl(w.drehung) ?? 0) % 360) + 540) % 360) - 180
              o = g ? { ...o, drehung: g } : (({ drehung: _d, ...rest }) => rest as NbObjekt)(o)
            }
            if (w.form !== undefined) {
              if (o.art !== 'form' || !(NB_FORMEN as readonly string[]).includes(text(w.form))) throw fehler(`form nur bei Formen: ${NB_FORMEN.join(', ')}.`)
              o = { ...o, form: text(w.form) as NbForm }
            }
            if (w.fuellung !== undefined) {
              const f = text(w.fuellung)
              if (o.art === 'form') o = f === 'hell' || f === 'voll' ? { ...o, fuellung: f } : (({ fuellung: _f, ...rest }) => rest)(o)
              else if (o.art === 'rahmen') o = f && f !== 'keine' && f !== 'false' ? { ...o, fuellung: true } : (({ fuellung: _f, ...rest }) => rest)(o)
              else throw fehler('fuellung gibt es nur bei Form und Rahmen.')
            }
            if (w.strichart !== undefined) {
              const s = text(w.strichart)
              if (o.art !== 'form' && o.art !== 'pfeil') throw fehler('strichart gibt es nur bei Form und Pfeil.')
              o = s === 'gestrichelt' || s === 'gepunktet' ? { ...o, strichart: s } : (({ strichart: _s, ...rest }) => rest)(o)
            }
            if (w.breite !== undefined) {
              if (o.art !== 'form' && o.art !== 'pfeil') throw fehler('breite gibt es nur bei Form und Pfeil.')
              o = { ...o, breite: Math.min(12, Math.max(0.5, zahl(w.breite) ?? 2.2)) }
            }
            if (w.spitze !== undefined) {
              if (o.art !== 'pfeil') throw fehler('spitze gibt es nur beim Pfeil.')
              const s = text(w.spitze)
              o = s === 'beide' || s === 'keine' ? { ...o, spitze: s } : (({ spitze: _s, ...rest }) => rest)(o)
            }
            alle[alle.findIndex((x) => x.id === id)] = o
            bericht.push(`- ${id} geändert, vorher: ${vorher}`)
          }
          // Pfeile an bewegten Objekten neu andocken
          if (bewegt.size) alle = alle.map((o) => (o.art === 'pfeil' && ((o.von && bewegt.has(o.von)) || (o.nach && bewegt.has(o.nach))) ? { ...o, punkte: andocken(o, alle) } : o))
          return { ...nb, objekte: alle }
        })
        return mitBild(name, [`Auf „${name}“:`, ...bericht].join('\n'), a.bild !== false)
      }
    }
  ]
}
