// Zugriff auf das Laborbuch in der Nextcloud: Lesen. Geschrieben wird in eintragSpeichern.ts und neuerEintrag.ts.
import { constants as fsConstants, copyFileSync, existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { t } from '../shared/sprache.ts'
import type { Eintrag, EintragKurz, Projekt } from '../shared/typen'
import { istKonfliktkopie, stempelAus } from './sicherSchreiben.ts'
import { leseAngepinnt, leseReihenfolge, ordne } from '../shared/reihenfolge.ts'
import { fuerOrt, fuerPerson } from '../shared/person.ts'

// Nur falls die Projektliste fehlt; die echten Namen und Farben stehen in der Nextcloud, nicht im Code
const STANDARD_PROJEKTE: Projekt[] = [
  { name: 'Projekt 1', farbe: '#643779' },
  { name: 'Projekt 2', farbe: '#0E2841' },
  { name: 'Projekt 3', farbe: '#D07A1F' }
]

// Der Vault ist Nextcloud\Claude; der Pfad zur Nextcloud ist je Rechner verschieden. Reihenfolge: Umgebungsvariable
// (Tests), der in der Einrichtung gewählte Ordner, Nextcloud\Claude im Benutzerordner.
export type VaultQuelle = 'umgebung' | 'einstellung' | 'nextcloud'

export function findeVaultMitQuelle(start = homedir(), gespeichert?: string): { vault: string; quelle: VaultQuelle } | null {
  // ausdrücklich angegeben (Tests, Selbsttest): nur dieser Ordner. Fehlt er, kein Vault statt des echten Laborbuchs
  // (am 07.11.2026 lief ein Selbsttest so auf dem echten Laborbuch, weil der Testordner verschwunden war; geschrieben hat
  // er dank der Markierung .laborbuch-testvault nichts)
  const umgebung = process.env.LABORBUCH_VAULT?.trim()
  if (umgebung) return existsSync(join(umgebung, 'Laborbuch')) ? { vault: umgebung, quelle: 'umgebung' } : null
  const kandidaten: [string | undefined, VaultQuelle][] = [
    [process.env.LABORBUCH_VAULT, 'umgebung'],
    [gespeichert, 'einstellung'],
    // Probelauf des Onboardings (LABORBUCH_PROBE=1, 16.11.2026): wie auf einem fremden Rechner, ohne den Ordner
    // Nextcloud\Claude dieses Rechners
    [process.env.LABORBUCH_PROBE === '1' ? undefined : join(start, 'Nextcloud', 'Claude'), 'nextcloud']
  ]
  for (const [k, quelle] of kandidaten) {
    if (k && existsSync(join(k, 'Laborbuch'))) return { vault: k, quelle }
  }
  return null
}

export function findeVault(start = homedir(), gespeichert?: string): string | null {
  return findeVaultMitQuelle(start, gespeichert)?.vault ?? null
}

// gewählter Ordner → Vault: der Ordner selbst, wenn darin "Laborbuch" liegt, oder der Ordner darüber, wenn es der
// Laborbuch-Ordner selbst ist
export function vaultAusOrdner(pfad: string): string | null {
  if (existsSync(join(pfad, 'Laborbuch')) && statSync(join(pfad, 'Laborbuch')).isDirectory()) return pfad
  if (/^laborbuch$/i.test(basename(pfad)) && statSync(pfad).isDirectory()) return dirname(pfad)
  return null
}

// kopfFehler: der Kopf ist da, lässt sich aber nicht lesen (Meldung des YAML-Lesers mit Zeile, gezählt ab der ersten
// Zeile der Datei); dann sind die Felder leer und der Eintrag darf nicht gespeichert werden
export function teileFrontmatter(roh: string): { felder: Record<string, unknown>; text: string; kopfFehler?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(roh)
  if (!m) return { felder: {}, text: roh }
  let felder: Record<string, unknown> = {}
  let kopfFehler: string | undefined
  try {
    const y = parseYaml(m[1])
    if (y && typeof y === 'object' && !Array.isArray(y)) felder = y as Record<string, unknown>
  } catch (e) {
    felder = {}
    const f = e as { linePos?: { line: number; col: number }[]; message?: string; code?: string }
    let zeile = f.linePos?.[0]?.line
    // fehlendes Anführungszeichen: die erste Zeile mit einer ungeraden Zahl davon, nicht das Ende des Kopfs
    if (f.code === 'MISSING_CHAR' && /quote/i.test(String(f.message))) {
      const offen = m[1].split(/\r?\n/).findIndex((z) => (z.replace(/\\"/g, '').match(/"/g)?.length ?? 0) % 2 === 1)
      if (offen >= 0) zeile = offen + 1
    }
    const kurz = String(f.message ?? e).split('\n')[0].replace(/ at line \d+, column \d+:?$/, '').slice(0, 160)
    kopfFehler = zeile ? `${t('Zeile {n} der Datei', { n: zeile + 1 })}: ${kurz}` : kurz
  }
  return { felder, text: roh.slice(m[0].length), ...(kopfFehler ? { kopfFehler } : {}) }
}

function alsText(v: unknown): string {
  return v === undefined || v === null ? '' : String(v)
}

// Ordnernamen kommen aus dem Renderer, deshalb nur einfache Namen ohne Pfadteile zulassen: Buchstaben (auch Umlaute),
// Ziffern, _ - . und nicht mit einem Punkt am Anfang
export function gueltigerOrdner(name: string): boolean {
  return /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(name)
}

// Nummer (Name) eines neuen Eintrags: frei, aber ein gültiger Ordnername unter Windows
export function gueltigeNummer(nr: string): boolean {
  return nr.length <= 40 && gueltigerOrdner(nr) && !/[.]$/.test(nr) && !/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(nr)
}

export function eintragsDatei(vault: string, ordner: string): string | null {
  if (!gueltigerOrdner(ordner)) return null
  const datei = join(vault, 'Laborbuch', ordner, ordner + '.md')
  return existsSync(datei) ? datei : null
}

export function reihenfolgePfad(vault: string): string {
  return join(vault, 'Laborbuch', 'reihenfolge.json')
}

// Liste in der Reihenfolge, die in der Seitenleiste gezogen wurde (reihenfolge.json), sonst neueste Nummer oben
export function ladeListe(vault: string): EintragKurz[] {
  let reihenfolge: string[] = []
  let angepinnt: string[] = []
  try {
    const text = readFileSync(reihenfolgePfad(vault), 'utf8')
    reihenfolge = leseReihenfolge(text)
    angepinnt = leseAngepinnt(text)
  } catch {
    reihenfolge = []
  }
  return ordne(ladeListeRoh(vault), reihenfolge).map((e) => (angepinnt.includes(e.ordner) ? { ...e, angepinnt: true } : e))
}

// Zwischenspeicher der Liste je Notiz (Durchsicht vom 17.11.2026, Befund 14): gelesen wird nur, was sich seit dem
// letzten Mal geändert hat (Änderungszeit und Größe); null: keine Notiz eines Ansatzes (anderer typ)
type ListenTeil = Omit<EintragKurz, 'konflikt' | 'angepinnt'>
const listenSpeicher = new Map<string, { mtime: number; groesse: number; teil: ListenTeil | null }>()
function listenTeil(name: string, datei: string): ListenTeil | null {
  const st = statSync(datei)
  const alt = listenSpeicher.get(datei)
  if (alt && alt.mtime === st.mtimeMs && alt.groesse === st.size) return alt.teil
  const { felder } = teileFrontmatter(readFileSync(datei, 'utf8'))
  let teil: ListenTeil | null = null
  if (!felder.typ || felder.typ === 'ansatz') {
    // Ansätze als Unterpunkte in der Seitenleiste, sobald es mehr als einen gibt (Rückmeldung vom 09.11.2026: „ST201 --
    // ST201 A -- ST201 B“, Nummer von Claude ersetzt)
    const ansaetze = Array.isArray(felder.ansaetze)
      ? (felder.ansaetze as unknown[]).map((a, i) => {
          const r = a && typeof a === 'object' ? (a as Record<string, unknown>) : {}
          const id = alsText(r.id) || String.fromCharCode(65 + i)
          return { id, ...(alsText(r.name) ? { name: alsText(r.name) } : {}), ...(alsText(r.titel) ? { titel: alsText(r.titel) } : {}), ...(alsText(r.nummer) ? { nummer: alsText(r.nummer) } : {}) }
        })
      : []
    teil = {
      ordner: name,
      nr: alsText(felder.nr) || name,
      titel: alsText(felder.titel),
      datum: alsText(felder.datum),
      projekt: alsText(felder.projekt),
      ...(ansaetze.length > 1 ? { ansaetze } : {})
    }
  }
  listenSpeicher.set(datei, { mtime: st.mtimeMs, groesse: st.size, teil })
  return teil
}

// Stoffe aus den eigenen Einträgen für die Vorschläge beim Eintippen (Durchsicht vom 17.11.2026, Befund 9): je Name der
// jüngste Eintrag, der eine Molmasse oder CAS-Nummer dazu hat; Zwischenspeicher je Notiz wie bei der Liste
export type EintragsStoff = { name: string; mw?: string; dichte?: string; cas?: string; nr: string; datum: string }
const stoffSpeicher = new Map<string, { mtime: number; groesse: number; stoffe: EintragsStoff[] }>()
function stoffeEiner(name: string, datei: string): EintragsStoff[] {
  const st = statSync(datei)
  const alt = stoffSpeicher.get(datei)
  if (alt && alt.mtime === st.mtimeMs && alt.groesse === st.size) return alt.stoffe
  const { felder } = teileFrontmatter(readFileSync(datei, 'utf8'))
  const nr = alsText(felder.nr) || name
  const datum = alsText(felder.datum)
  const stoffe: EintragsStoff[] = []
  for (const a of Array.isArray(felder.ansaetze) ? (felder.ansaetze as unknown[]) : []) {
    const r = a && typeof a === 'object' ? (a as Record<string, unknown>) : {}
    for (const s of Array.isArray(r.stoffe) ? (r.stoffe as unknown[]) : []) {
      const z = s && typeof s === 'object' ? (s as Record<string, unknown>) : {}
      const n = alsText(z.name).trim()
      const mw = alsText(z.mw).trim()
      const cas = alsText(z.cas).trim()
      const dichte = alsText(z.dichte).trim()
      if (!n || n.length > 120 || (!mw && !cas)) continue
      stoffe.push({ name: n, nr, datum, ...(mw ? { mw } : {}), ...(cas ? { cas } : {}), ...(dichte ? { dichte } : {}) })
    }
  }
  stoffSpeicher.set(datei, { mtime: st.mtimeMs, groesse: st.size, stoffe })
  return stoffe
}
// Nur, was sich verlässlich übernehmen lässt: Namen wie „Amin“ oder „Säure“ stehen in vielen Einträgen für ganz
// verschiedene Stoffe, und ein Kurzname kann einmal falsch sein (in einem echten Laborbuch stand „Benzoesäure“ einmal mit
// der Molmasse eines Derivats). Deshalb: alle Molmassen eines Namens stimmen auf 0,3 g/mol überein, und der Stoff steht
// in mindestens zwei Einträgen oder hat eine CAS-Nummer. anzahl: in so vielen Einträgen.
const mwZahl = (t?: string) => {
  const n = t ? Number(t.replace(',', '.')) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}
export function stoffeAusEintraegen(vault: string): (EintragsStoff & { anzahl: number })[] {
  const lb = join(vault, 'Laborbuch')
  const jeName = new Map<string, EintragsStoff[]>()
  for (const name of readdirSync(lb)) {
    if (name.startsWith('_') || name.startsWith('.') || !gueltigerOrdner(name)) continue
    const datei = eintragsDatei(vault, name)
    if (!datei) continue
    let stoffe: EintragsStoff[] = []
    try {
      stoffe = stoffeEiner(name, datei)
    } catch {
      continue
    }
    for (const s of stoffe) {
      const k = s.name.toLowerCase()
      jeName.set(k, [...(jeName.get(k) ?? []), s])
    }
  }
  const aus: (EintragsStoff & { anzahl: number })[] = []
  for (const alle of jeName.values()) {
    const mws = alle.map((s) => mwZahl(s.mw)).filter((x): x is number => x !== null)
    if (mws.length && Math.max(...mws) - Math.min(...mws) > 0.3) continue
    const cas = [...new Set(alle.map((s) => s.cas).filter(Boolean))]
    if (cas.length > 1) continue
    const eintraege = new Set(alle.map((s) => s.nr)).size
    if (eintraege < 2 && !cas.length) continue
    // der jüngste Eintrag mit Molmasse gibt Namen und Werte, die CAS-Nummer von dort, wo eine steht
    const juengster = [...alle].sort((a, b) => (b.mw ? 1 : 0) - (a.mw ? 1 : 0) || b.datum.localeCompare(a.datum))[0]
    aus.push({ ...juengster, ...(cas.length ? { cas: cas[0] } : {}), anzahl: eintraege })
  }
  return aus
}

export function ladeListeRoh(vault: string): EintragKurz[] {
  const lb = join(vault, 'Laborbuch')
  const liste: EintragKurz[] = []
  for (const name of readdirSync(lb)) {
    if (name.startsWith('_') || name.startsWith('.') || !gueltigerOrdner(name)) continue
    if (!statSync(join(lb, name)).isDirectory()) continue
    const datei = eintragsDatei(vault, name)
    if (!datei) continue
    const teil = listenTeil(name, datei)
    if (!teil) continue
    // Konfliktkopien der Nextcloud oben im Eintragsordner (dort liegt die Notiz); die in Dateien\ zeigt der Eintrag
    let konflikt = false
    try {
      konflikt = readdirSync(join(lb, name)).some(istKonfliktkopie)
    } catch {
      konflikt = false
    }
    liste.push(konflikt ? { ...teil, konflikt } : { ...teil })
  }
  // Neueste Nummer oben
  return liste.sort((a, b) => b.nr.localeCompare(a.nr, 'de', { numeric: true }))
}

// roh ist der ganze Dateiinhalt, auf den sich der Stempel bezieht; ihn braucht das Speichern als Ausgangsfassung
export function ladeEintragMitText(vault: string, ordner: string): { eintrag: Eintrag; roh: string } | null {
  const datei = eintragsDatei(vault, ordner)
  if (!datei) return null
  const inhalt = readFileSync(datei)
  const roh = inhalt.toString('utf8')
  const { felder, text, kopfFehler } = teileFrontmatter(roh)
  const eintrag: Eintrag = {
    ordner,
    nr: alsText(felder.nr) || ordner,
    titel: alsText(felder.titel),
    datum: alsText(felder.datum),
    projekt: alsText(felder.projekt),
    felder,
    text,
    stempel: stempelAus(inhalt, statSync(datei)),
    konfliktkopien: [],
    ...(kopfFehler ? { kopfFehler } : {})
  }
  return { eintrag, roh }
}

export function ladeEintrag(vault: string, ordner: string): Eintrag | null {
  return ladeEintragMitText(vault, ordner)?.eintrag ?? null
}

// Einstellungen des Laborbuchs (Name, Projekte und Farben, Untergrenze der Nummern, Rohdaten-Ordner, Gerätewerte).
// Bis 0.91.2 lagen sie in der Datei des früheren Obsidian-Moduls (.obsidian\plugins\laborbuch\data.json), das seit
// 17.11.2026 nicht mehr genutzt wird; für neue Nutzer legte die App diesen Ordner sonst eigens an. Jetzt
// Laborbuch\einstellungen.json; beim ersten Zugriff wird die alte Datei dorthin kopiert, sie selbst bleibt liegen.
export function modulDatenPfad(vault: string): string {
  const neu = join(vault, 'Laborbuch', 'einstellungen.json')
  if (existsSync(neu)) return neu
  const alt = join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json')
  if (existsSync(alt) && existsSync(join(vault, 'Laborbuch'))) {
    try {
      copyFileSync(alt, neu, fsConstants.COPYFILE_EXCL)
    } catch {
      /* schon da (ein anderer Aufruf war schneller) oder nicht schreibbar: dann die alte lesen */
    }
    return existsSync(neu) ? neu : alt
  }
  return neu
}

function modulDaten(vault: string): { projekte?: Projekt[]; letzteNummer?: unknown; person?: unknown } {
  return JSON.parse(readFileSync(modulDatenPfad(vault), 'utf8'))
}

// selbst gewählte Namen der Synthesewege in der Seitenleiste (P2): erster Eintrag des Wegs → Name
export function ladeWegNamen(vault: string): Record<string, string> {
  try {
    const d = (modulDaten(vault) as { synthesewege?: unknown }).synthesewege
    if (!d || typeof d !== 'object') return {}
    return Object.fromEntries(Object.entries(d as Record<string, unknown>).filter((x): x is [string, string] => typeof x[1] === 'string' && !!x[1].trim() && x[0].length <= 60))
  } catch {
    return {}
  }
}

// Untergrenze für den Nummernvorschlag, wie im Obsidian-Modul (dort in den Einstellungen)
export function ladeLetzteNummer(vault: string): number {
  try {
    const n = Number(modulDaten(vault).letzteNummer)
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  } catch {
    return 0
  }
}

// Name der Person, der das Laborbuch gehört (Einrichtung, Feld person); fehlt er, null
export function personAus(vault: string): string | null {
  try {
    const p = modulDaten(vault).person
    return typeof p === 'string' && p.trim() ? p.trim() : null
  } catch {
    return null
  }
}

// Verzögerung zwischen UV-Detektor und MS der LC-MS-Anlage in Minuten (Einrichtung). Sie gehört zur Anlage und steht
// deshalb beim Laborbuch, nicht beim Rechner. Fehlt sie, null: dann gilt die Vorgabe des Auswerteskripts.
export function gueltigeVerzoegerung(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1 ? Math.round(v * 1000) / 1000 : null
}
export function ladeLcmsVerzoegerung(vault: string): number | null {
  try {
    return gueltigeVerzoegerung((modulDaten(vault) as { lcmsVerzoegerung?: unknown }).lcmsVerzoegerung)
  } catch {
    return null
  }
}

// Texte für Claude mit dem Namen der Person und dem Ort ihres Laborbuchs (shared/person.ts)
export function fuerLaborbuch(text: string, vault: string, person = personAus(vault)): string {
  return fuerOrt(fuerPerson(text, person), vault, homedir())
}

// nur die Projekte, die wirklich eingetragen sind (ohne die Platzhalter für eine fehlende Liste)
export function ladeProjekteRoh(vault: string): Projekt[] {
  try {
    return (modulDaten(vault).projekte ?? []).filter((x) => x && typeof x.name === 'string' && typeof x.farbe === 'string')
  } catch {
    return []
  }
}

// Projekte und Farben wie im Obsidian-Modul, damit beide gleich aussehen
export function ladeProjekte(vault: string): Projekt[] {
  try {
    const daten = modulDaten(vault)
    const p = (daten.projekte ?? []).filter((x) => x && typeof x.name === 'string' && typeof x.farbe === 'string')
    return p.length ? p : STANDARD_PROJEKTE
  } catch {
    return STANDARD_PROJEKTE
  }
}

// Nur Dateien innerhalb des Vaults ausliefern, auch nicht über Verknüpfungen hinaus
export function sichererPfad(vault: string, rel: string): string | null {
  const ziel = resolve(vault, rel)
  const r = relative(vault, ziel)
  if (!r || r.startsWith('..') || isAbsolute(r)) return null
  if (!existsSync(ziel) || !statSync(ziel).isFile()) return null
  const echt = realpathSync(ziel)
  const rEcht = relative(realpathSync(vault), echt)
  if (!rEcht || rEcht.startsWith('..') || isAbsolute(rEcht)) return null
  return echt
}
