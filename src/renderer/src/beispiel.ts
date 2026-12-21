// Erfundene Beispieldaten für die Browser-Vorschau. Keine echten Einträge, Strukturen oder Messwerte.
// Gespeichert wird nur im Speicher, mit derselben Logik zum Zusammenführen wie in der App.
import { STANDARD_MODELL } from '../../shared/modelle'
import type { Aenderung, Api, ChatApi, ChatEreignis, ChatNachricht, Eintrag, EintragKurz, NeuerEintragDaten, NmrSpektrum, Projekt, RohdatenFund, SpeicherAntwort, Stempel } from '../../shared/typen'
import { kopieFelder } from '../../shared/kopie'
import { ordne, verschiebe } from '../../shared/reihenfolge'
import { stelleUm } from '../../shared/umstellen'
import { findeKonflikte, wendeAufWerteAn } from '../../shared/aenderungen'
import { beschreibungAus, ersetzeBeschreibung, gleicheBeschreibung } from '../../shared/beschreibung'
import { istFormat2, pruefeEintrag } from '../../shared/pruefeEintrag'

type Gespeichert = Omit<Eintrag, 'stempel' | 'konfliktkopien'> & { stempel?: Stempel }

const eintraege: Gespeichert[] = [
  {
    ordner: 'ST203', nr: 'ST203', titel: 'Suzuki-Kupplung 4-Bromanisol mit Phenylboronsäure', datum: '2026-10-18', projekt: 'Methoden',
    felder: {
      bedingungen: 'Pd(PPh₃)₄ 5 mol %, K₂CO₃ 2 eq, Dioxan/Wasser 4:1, 90 °C, über Nacht',
      edukte: [
        { name: '4-Bromanisol', mw: '187.04', menge_mg: 187 },
        { name: 'Phenylboronsäure', mw: '121.93', menge_mg: 146 }
      ],
      produkte: [{ id: 'ST203', name: '4-Methoxybiphenyl', mw: '184.24' }]
    },
    text: '## Durchführung\n\n- Entgast (3x Vakuum und Argon)\n- Katalysator zuletzt zugegeben\n\n## Ergebnis\n\nNoch offen.\n'
  },
  {
    ordner: 'ST202', nr: 'ST202', titel: 'Boc-Schutz von Benzylamin', datum: '2026-10-16', projekt: 'Projekt B',
    felder: {
      bedingungen: 'Boc₂O 1,1 eq, NEt₃ 1,5 eq, DCM, 0 °C, dann RT, 3 h',
      edukte: [{ name: 'Benzylamin', mw: '107.16', menge_mg: '214.3' }],
      produkte: [{ id: 'ST202', name: 'tert-Butyl-N-benzylcarbamat', mw: '207.27', ausbeute_mg: '380.1', ausbeute_prozent: 92 }]
    },
    text: '## Durchführung\n\nBenzylamin in DCM vorgelegt, NEt₃ zugegeben, Boc₂O bei 0 °C portionsweise.\n\n## Ergebnis\n\n**380,1 mg farbloses Öl**\n'
  },
  {
    // Format 2, wie das Beispiel in LABORBUCH_DATENFORMAT.md
    ordner: 'ST201', nr: 'ST201', titel: 'Amidkupplung Benzoesäure mit Benzylamin, DCM und DMF', datum: '2026-10-14', projekt: 'Projekt A',
    felder: {
      format: 2, typ: 'ansatz', nr: 'ST201', datum: '2026-10-14', projekt: 'Projekt A',
      titel: 'Amidkupplung Benzoesäure mit Benzylamin, DCM und DMF',
      bedingungen: 'EDC·HCl, HOBt, DIPEA, RT, über Nacht',
      ansaetze: [
        {
          id: 'A', titel: 'in DCM',
          stoffe: [
            { name: 'Benzoesäure', rolle: 'edukt', bezug: true, cas: '65-85-0', mw: '122.12', herkunft: { mw: 'rdkit' }, menge_mg: '122.1' },
            { name: 'Benzylamin', rolle: 'edukt', mw: '107.16', dichte: '0.981', aequiv: '1.1', volumen_uL: '120' },
            { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71', aequiv: '1.2', von: 'claude', status: 'uebernommen', datum: '2026-10-14' },
            { name: 'HOBt', rolle: 'additiv', mw: '135.13', aequiv: '1.2' },
            { name: 'DCM', rolle: 'loesungsmittel', volumen_mL: '5' }
          ],
          produkte: [{ id: 'ST201-A', name: 'N-Benzylbenzamid', mw: '211.26', ausbeute_mg: '183.8', reinheit: '> 95 % (LCMS, 254 nm)' }]
        },
        {
          id: 'B', titel: 'in DMF',
          stoffe: [
            { name: 'Benzoesäure', rolle: 'edukt', bezug: true, mw: '122.12', menge_mg: '61.0' },
            { name: 'Benzylamin', rolle: 'edukt', mw: '107.16', dichte: '0.981', aequiv: '1.1' },
            { name: 'EDC·HCl', rolle: 'reagenz', mw: '191.71', aequiv: '1.2' },
            { name: 'DIPEA', rolle: 'base', mw: '129.25', dichte: '0.742', aequiv: '2.5', von: 'claude', status: 'vorschlag', datum: '2026-10-20' },
            { name: 'DMF', rolle: 'loesungsmittel', konz_M: '0.2', volumen_uL: '3000' }
          ],
          produkte: [{ id: 'ST201-B', name: 'N-Benzylbenzamid', mw: '211.26' }]
        }
      ],
      daten: [
        { art: 'NMR', pfad: 'NMR/ST201-A_1H/10', zu: 'ST201-A', notiz: '1H, CDCl3', verknuepft: 'claude', datum: '2026-10-15' },
        { art: 'LCMS', pfad: 'MS Data/ST201.D', zu: ['ST201-A', 'ST201-B'], verknuepft: 'person', datum: '2026-10-15' }
      ]
    },
    text:
      '# ST201 · Amidkupplung Benzoesäure mit Benzylamin\n\n> [!info] Beispiel\n> Erfundener Eintrag für die Browser-Vorschau.\n\n' +
      '## Durchführung\n\n- Beide Ansätze parallel, Benzoesäure vorgelegt, Reagenzien nacheinander zugegeben\n- **DC nach 2 h:** A fast vollständig, B noch Edukt\n\n' +
      '## Ergebnis\n\n**A: 183,8 mg weißer Feststoff.** B wird morgen aufgearbeitet.\n\n## Analytik\n\n```laborbuch-rohdaten\n```\n\n' +
      '## Claude\n\n### Ausbeute A\n*Rechnung · 15.10.2026 · berechnet aus der Einwaage*\n\n183,8 mg / 211,26 g/mol = 0,870 mmol. Bezug: Benzoesäure 122,1 mg / 122,12 g/mol = 1,00 mmol. Ausbeute 87 %.\n'
  }
]

// Jede Fassung bekommt einen Stempel; die Werte je Stempel sind die Ausgangsfassung beim Zusammenführen
let zaehler = 0
const fassungen = new Map<string, Record<string, unknown>>()

function neueFassung(e: Gespeichert): void {
  const sha256 = (++zaehler).toString(16).padStart(64, '0')
  e.stempel = { sha256, groesse: 0, mtimeMs: Date.now() }
  fassungen.set(sha256, structuredClone(e.felder))
  const text = (v: unknown) => (v === undefined || v === null ? '' : String(v))
  if (istFormat2(e.felder)) Object.assign(e, { titel: text(e.felder.titel), datum: text(e.felder.datum), projekt: text(e.felder.projekt) })
}

eintraege.forEach(neueFassung)

function alsEintrag(e: Gespeichert): Eintrag {
  return { ...structuredClone(e), stempel: e.stempel!, konfliktkopien: [] }
}

// Für Tests der Oberfläche: eine Änderung wie vom anderen Rechner, ohne dass die Oberfläche davon weiß
export function fremdeAenderung(ordner: string, aenderungen: Aenderung[]): void {
  const e = eintraege.find((x) => x.ordner === ordner)
  if (!e) return
  e.felder = wendeAufWerteAn(e.felder, aenderungen)
  neueFassung(e)
}

function speichern(ordner: string, stempel: Stempel, aenderungen: Aenderung[]): SpeicherAntwort {
  const e = eintraege.find((x) => x.ordner === ordner)
  if (!e) return { ok: false, fehler: 'Den Eintrag gibt es nicht mehr.' }
  if (!istFormat2(e.felder)) return { ok: false, fehler: 'Dieser Eintrag ist noch im alten Format.' }
  const vorher = fassungen.get(stempel.sha256)
  if (!vorher) return { ok: false, fehler: 'Bitte neu laden.' }
  const zusammengefuehrt = stempel.sha256 !== e.stempel!.sha256
  if (zusammengefuehrt) {
    const konflikte = findeKonflikte(vorher, e.felder, aenderungen)
    if (konflikte.length) return { ok: false, konflikte, eintrag: alsEintrag(e) }
  }
  e.felder = wendeAufWerteAn(e.felder, aenderungen)
  neueFassung(e)
  return { ok: true, eintrag: alsEintrag(e), zusammengefuehrt }
}

// Für Tests der Oberfläche: die Beschreibung wie vom anderen Rechner ersetzen
export function fremdeTextAenderung(ordner: string, neu: string): void {
  const e = eintraege.find((x) => x.ordner === ordner)
  if (!e) return
  e.text = ersetzeBeschreibung(e.text, neu)
  neueFassung(e)
}

function speichernBeschreibung(ordner: string, stempel: Stempel, alt: string, neu: string): SpeicherAntwort {
  const e = eintraege.find((x) => x.ordner === ordner)
  if (!e) return { ok: false, fehler: 'Den Eintrag gibt es nicht mehr.' }
  if (!istFormat2(e.felder)) return { ok: false, fehler: 'Dieser Eintrag ist noch im alten Format.' }
  const zusammengefuehrt = stempel.sha256 !== e.stempel!.sha256
  const jetzt = beschreibungAus(e.text)
  if (!gleicheBeschreibung(jetzt, alt)) {
    if (gleicheBeschreibung(jetzt, neu)) return { ok: true, eintrag: alsEintrag(e), zusammengefuehrt }
    return { ok: false, textKonflikt: jetzt, eintrag: alsEintrag(e) }
  }
  e.text = ersetzeBeschreibung(e.text, neu)
  neueFassung(e)
  return { ok: true, eintrag: alsEintrag(e), zusammengefuehrt }
}

// abgelegte Dateien der Vorschau (Schema als .ket und .svg), nur im Speicher
const dateien = new Map<string, string>()

// Für Tests der Oberfläche: eine aus ChemDraw kopierte Struktur nachstellen (base64-CDX, null = keine)
let chemdraw: string | null = null
export function chemdrawKopieren(base64: string | null): void {
  chemdraw = base64
}

// Erfundene Rohdaten zu ST201 und ein gerechnetes Spektrum aus Lorentz-Linien (keine Messung)
const ROHDATEN: RohdatenFund[] = [
  { pfad: 'MS Data/ST201.D', ordner: 'MS Data', name: 'ST201.D', istOrdner: true, geaendert: '2026-10-15T10:00:00.000Z' },
  { pfad: 'NMR/ST201-A_1H', ordner: 'NMR', name: 'ST201-A_1H', istOrdner: true, geaendert: '2026-10-15T09:00:00.000Z' },
  { pfad: 'NMR/ST201-B_1H.zip', ordner: 'NMR', name: 'ST201-B_1H.zip', istOrdner: false, geaendert: '2026-10-16T09:00:00.000Z' }
]

function beispielSpektrum(pfad: string, experiment?: string): NmrSpektrum {
  const n = 16384
  const links = 12
  const rechts = -1
  const linien: [number, number][] = [[7.8, 2], [7.48, 1], [7.42, 2], [7.34, 4], [7.29, 1], [7.26, 0.3], [6.4, 0.8], [4.64, 2], [1.56, 0.4], [0, 0.2]]
  const b = 0.004
  const werte = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const ppm = links - ((links - rechts) * i) / (n - 1)
    werte[i] = 1e6 * linien.reduce((s, [p, h]) => s + (h * b * b) / ((ppm - p) ** 2 + b * b), 0)
  }
  const ordner = !pfad.endsWith('.zip')
  return {
    pfad, experiment: ordner ? (experiment ?? '10') : '', experimente: ordner ? ['10', '11'] : [''],
    titel: 'Erfundenes Beispielspektrum, gerechnet, keine Messung', kern: '1H', loesungsmittel: 'CDCl3', frequenz_MHz: 400.13,
    pulsprogramm: 'zg30', scans: 16, datum: '2026-10-15', ppmLinks: links, ppmRechts: rechts, werte,
    peaks: linien.slice(0, 5).map(([ppm, h]) => ({ ppm, intensitaet: h * 1e6 }))
  }
}

const projekte: Projekt[] = [
  { name: 'Projekt A', farbe: '#643779' },
  { name: 'Projekt B', farbe: '#0E2841' },
  { name: 'Methoden', farbe: '#1F6F78' }
]

function neuerEintrag(d: NeuerEintragDaten, vorlage?: string): { ordner: string } | { fehler: string } {
  const nr = d.nr.trim().toUpperCase()
  if (!/^[A-Z]{1,4}\d{1,5}$/.test(nr)) return { fehler: 'Bitte eine Nummer wie ST201 angeben.' }
  if (eintraege.some((e) => e.nr === nr)) return { fehler: `${nr} gibt es schon.` }
  const titel = d.titel.trim() || 'ohne Titel'
  const alt = vorlage ? eintraege.find((x) => x.ordner === vorlage) : undefined
  if (vorlage && (!alt || !istFormat2(alt.felder))) return { fehler: 'Nur Einträge im Datenformat 2 lassen sich als Vorlage nehmen.' }
  const e: Gespeichert = {
    ordner: nr, nr, titel, datum: d.datum, projekt: d.projekt,
    felder: alt
      ? kopieFelder(alt.felder, { nr, datum: d.datum, projekt: d.projekt, titel })
      : { format: 2, typ: 'ansatz', nr, datum: d.datum, projekt: d.projekt, titel, bedingungen: '', ansaetze: [{ id: 'A', stoffe: [{ name: '', rolle: 'edukt', bezug: true }], produkte: [{ id: nr }] }] },
    text: `# ${nr} · ${titel}\n\n${alt ? `Nach Vorlage ${alt.nr}.\n\n` : ''}## Analytik\n\n## Claude\n`
  }
  // das Schema der Vorlage unter neuem Namen, wie in der App
  for (const a of alt && Array.isArray(e.felder.ansaetze) ? (e.felder.ansaetze as Record<string, unknown>[]) : []) {
    const altA = (alt!.felder.ansaetze as Record<string, unknown>[]).find((x) => x.id === a.id)
    for (const endung of ['.svg', '.ket']) {
      const inhalt = typeof altA?.schema === 'string' ? dateien.get(`Laborbuch/${alt!.ordner}/${String(altA.schema).replace(/\.svg$/, endung)}`) : undefined
      if (inhalt !== undefined && typeof a.schema === 'string') dateien.set(`Laborbuch/${nr}/${a.schema.replace(/\.svg$/, endung)}`, inhalt)
    }
  }
  neueFassung(e)
  eintraege.push(e)
  return { ordner: nr }
}

// Kopf eines alten Beispieleintrags, wie er in der Datei stünde (Nummer, Titel usw. liegen hier außerhalb der felder)
function alterKopf(e: Gespeichert): Record<string, unknown> {
  return { typ: 'ansatz', nr: e.nr, datum: e.datum, projekt: e.projekt, titel: e.titel, ...e.felder }
}

// Reihenfolge der Liste, nur im Speicher
let reihenfolge: string[] = []

function liste(): EintragKurz[] {
  return ordne(
    eintraege.map(({ ordner, nr, titel, datum, projekt }) => ({ ordner, nr, titel, datum, projekt })),
    reihenfolge
  )
}

// Gespielter Chat: zeigt, wie Antworten, Werkzeugzeilen und Erlaubnis-Fragen aussehen. Es antwortet kein Claude.
// Je Eintrag ein Gespräch wie in der App, nur im Speicher.
const chatHoerer = new Set<(e: ChatEreignis) => void>()
const chatGespraeche = new Map<string, ChatNachricht[]>()
const chatVon = (g: string) => chatGespraeche.get(g) ?? (chatGespraeche.set(g, []), chatGespraeche.get(g)!)
let chatAktiv = '_allgemein' // Gespräch, in dem gerade gespielt wird
let chatLaeuft = false
let chatModell = STANDARD_MODELL
let chatDenken = 'high'
let chatBerechtigung = 'auto'
let chatErlaubt: ((ja: boolean) => void) | null = null
let chatNr = 0
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
type OhneGespraech = ChatEreignis extends infer E ? (E extends unknown ? Omit<E, 'gespraech'> : never) : never
function chatMelde(e: OhneGespraech, g = chatAktiv): void {
  if (e.art === 'nachricht') chatVon(g).push(e.nachricht)
  for (const f of chatHoerer) f({ ...e, gespraech: g } as ChatEreignis)
}
function chatZustand(g = chatAktiv): { gespraech: string; verfuegbar: boolean; sitzung: string | null; laeuft: boolean; modell: string; denken: string; berechtigung: string; kennungen: Record<string, string> } {
  return { gespraech: g, verfuegbar: true, sitzung: chatVon(g).length ? 'vorschau' : null, laeuft: chatLaeuft && g === chatAktiv, modell: chatModell, denken: chatDenken, berechtigung: chatBerechtigung, kennungen: {} }
}
async function chatSpielen(kontext: string): Promise<void> {
  const nr = /ST\d+/.exec(kontext)?.[0] ?? 'ST201'
  const ordner = eintraege.find((e) => e.nr === nr)?.ordner ?? nr
  const wid = `w${++chatNr}`
  await pause(400)
  chatMelde({ art: 'nachricht', nachricht: { id: `c${chatNr}a`, rolle: 'claude', bloecke: [{ art: 'werkzeug', id: wid, name: 'mcp__laborbuch__eintrag_lesen', eingabe: { ordner } }] } })
  await pause(700)
  chatMelde({ art: 'ergebnis', werkzeugId: wid, text: `${nr}: erfundener Beispieleintrag`, fehler: false })
  const teile = ['Das ist die **Browser-Vorschau**', ', hier antwortet kein echtes Claude. ', 'In der App läuft an dieser Stelle Claude Code im Hintergrund.\n\n', 'So sieht eine Rückfrage zur Erlaubnis aus:']
  for (const t of teile) {
    await pause(250)
    chatMelde({ art: 'teiltext', text: t })
  }
  await pause(300)
  chatMelde({ art: 'nachricht', nachricht: { id: `c${chatNr}b`, rolle: 'claude', bloecke: [{ art: 'text', text: teile.join('') }] } })
  const ja = await new Promise<boolean>((r) => {
    chatErlaubt = r
    chatMelde({ art: 'erlaubnis', erlaubnis: { anfrage: `e${chatNr}`, werkzeug: 'Bash', anzeige: 'Bash', eingabe: { command: 'dir Laborbuch' }, immerMoeglich: true } })
  })
  chatMelde({ art: 'erlaubnisErledigt', anfrage: `e${chatNr}` })
  chatMelde({ art: 'nachricht', nachricht: { id: `c${chatNr}c`, rolle: 'claude', bloecke: [{ art: 'text', text: ja ? 'Erlaubt. (In der Vorschau passiert dabei nichts.)' : 'Abgelehnt, ich mache ohne weiter.' }] } })
  chatLaeuft = false
  chatMelde({ art: 'zustand', zustand: chatZustand() })
  chatMelde({ art: 'fertig' })
}
const beispielChat: ChatApi = {
  zustand: async (g) => ({ ...chatZustand(g), nachrichten: [...chatVon(g)], erlaubnisse: [] }),
  sende: async (g, text, kontext, bilder) => {
    if (chatLaeuft) return { fehler: 'Claude arbeitet noch.' }
    chatAktiv = g
    chatLaeuft = true
    chatMelde({ art: 'nachricht', nachricht: { id: `d${++chatNr}`, rolle: 'du', bloecke: [{ art: 'text', text }], bilder: bilder.length || undefined } })
    chatMelde({ art: 'zustand', zustand: chatZustand() })
    void chatSpielen(kontext)
    return null
  },
  umformulieren: async () => ({ fehler: 'Umformulieren gibt es nur in der App.' }),
  erlaube: (_anfrage, erlauben) => {
    chatErlaubt?.(erlauben)
    chatErlaubt = null
  },
  stopp: () => {
    chatErlaubt?.(false)
  },
  neu: async (g) => {
    chatGespraeche.set(g, [])
  },
  verlauf: async () => [
    { id: 'a:alt', titel: 'Beispiel: Ausbeute nachrechnen', zeit: '2026-10-20T09:00:00Z', eintraege: [], art: 'frueher' },
    { id: 's:alt2', titel: 'Beispiel: Gespräch aus der Zeit davor', zeit: '2026-10-19T09:00:00Z', eintraege: [], art: 'claude-code' }
  ],
  oeffne: async () => ({ fehler: 'Frühere Gespräche gibt es nur in der App.' }),
  laufende: async () => (chatLaeuft ? [chatAktiv] : []),
  modell: async (m) => {
    chatModell = m
    chatMelde({ art: 'zustand', zustand: chatZustand() })
  },
  denken: async (d) => {
    chatDenken = d
    chatMelde({ art: 'zustand', zustand: chatZustand() })
  },
  berechtigung: async (b) => {
    chatBerechtigung = b
    chatMelde({ art: 'zustand', zustand: chatZustand() })
  },
  // erfundener Stand für die Vorschau
  wartenBeenden: async () => undefined,
  dateienFinden: async () => ({}),
  dateiOeffnen: async () => null,
  kontingent: async () => ({
    fuenfStunden: { prozent: 15, zurueck: new Date(Date.now() + 3 * 3600_000).toISOString() },
    woche: { prozent: 3, zurueck: new Date(Date.now() + 6 * 86400_000).toISOString() },
    stand: new Date().toISOString(),
    abo: 'team'
  }),
  beiEreignis: (fn) => {
    chatHoerer.add(fn)
    return () => chatHoerer.delete(fn)
  }
}

export const beispielApi: Api = {
  // Vorschau im Browser: Sprache über ?lang=en
  sprache: new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'de',
  zoom: async () => 1,
  beiZoom: () => () => {},
  spracheSetzen: async (s) => {
    const u = new URL(location.href)
    u.searchParams.set('lang', s)
    location.href = u.toString()
  },
  chat: beispielChat,
  info: async () => ({ vault: null, nurLesen: false }),
  liste: async () => liste(),
  // in der Vorschau: keine Strukturdateien, ein kleines erfundenes Notiznetz
  uebersicht: {
    stammbaum: async () =>
      liste().map((e) => ({ ordner: e.ordner, nr: e.nr, titel: e.titel, datum: e.datum, projekt: e.projekt, schemata: [], verweise: [] })),
    gedaechtnis: async () => ({
      knoten: [
        { pfad: 'INDEX.md', ordner: '', zeichen: 4000 },
        { pfad: 'Projekt/AKTUELL.md', ordner: 'Projekt', zeichen: 3000 },
        { pfad: 'Projekt/REGELN.md', ordner: 'Projekt', zeichen: 1500 },
        { pfad: 'Notizen/alt.md', ordner: 'Notizen', zeichen: 800 }
      ],
      kanten: [
        { von: 'INDEX.md', nach: 'Projekt/AKTUELL.md' },
        { von: 'Projekt/AKTUELL.md', nach: 'Projekt/REGELN.md' }
      ],
      start: 'INDEX.md'
    }),
    notiz: async () => '# Beispiel\n\nErfundene Notiz der Vorschau.'
  },
  // in der Vorschau ein erfundener Stand, Wählen geht hier nicht
  sicherung: {
    stand: async () => ({ lokal: null, extern: null, laeuft: false, fehler: null }),
    jetzt: async () => ({ lokal: null, extern: null, laeuft: false, fehler: null }),
    fassungen: async () => [],
    wiederherstellen: async () => ({ fehler: 'Im Beispiel nicht verfügbar.' }),
    oeffnen: async () => undefined,
    externWaehlen: async () => ({ stand: { lokal: null, extern: null, laeuft: false, fehler: null } }),
    externEntfernen: async () => ({ lokal: null, extern: null, laeuft: false, fehler: null })
  },
  einrichtung: {
    stand: async () => ({
      version: '0.0.0',
      laborbuch: { pfad: null, quelle: null, eintraege: 0, gewaehlt: null },
      rohdaten: { wurzel: null, quelle: 'laborbuch', ordner: [{ name: 'NMR', da: false }, { name: 'MS Data', da: false }], unterordner: [] },
      claude: { pfad: null, gedaechtnis: null },
      kataster: { datei: null },
      chrompotato: { datei: null },
      eingang: { da: false, fotos: 0, claude: true, zustaendig: null },
      eingerichtet: false,
      updatesGithub: false,
      nummer: { kuerzel: 'ST', ausEintraegen: true, naechste: 'ST202' },
      zeigen: false,
      person: null,
      lcms: { verzoegerung: null },
      claudeApp: { da: false, anschluss: null, mitgeliefert: null },
      gedaechtnis: null,
      coworkZeile: '',
      verknuepfung: { da: false, moeglich: false }
    }),
    laborbuchWaehlen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich kein Ordner wählen.' }),
    laborbuchAnlegen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich kein Ordner anlegen.' }),
    rohdatenWaehlen: async () => ({ abgebrochen: true }),
    rohdatenZuruecksetzen: async () => true,
    rohdatenOrdner: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    claudeCodeGedaechtnis: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    kuerzel: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    eingangAnlegen: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    handyClaude: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    lcmsAusRohdaten: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    updatesGithub: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    fertig: async () => true,
    willkommenFertig: async () => undefined,
    gesehen: async () => true,
    neuStarten: async () => undefined,
    person: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    lcmsVerzoegerung: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    gedaechtnis: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    anschluss: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    claudeCode: async () => false,
    rechner: async () => ({ claude: false, chemdraw: false, mestrenova: false, proteowizard: false, winget: false, python: { da: false, fehlt: [], unklar: false } }),
    installiere: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
    proteowizardSeite: async () => undefined,
    claudeAngemeldet: async () => null,
    claudeAnmelden: async () => false,
    claudeAnmeldeStand: async () => ({ laeuft: false, url: null, code: false }),
    claudeAnmeldeOeffnen: async () => false,
    claudeAnmeldeCode: async () => false,
    laborbuchStandard: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    messordnerDazu: async () => ({ abgebrochen: true as const }),
    messordnerWeg: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    claudeAppLaden: async () => undefined,
    verknuepfung: async () => ({ fehler: 'Geht nur in der App.' }),
    beiAenderung: () => () => undefined,
    mitClaudeWeiter: async () => undefined,
    mitClaudeAbholen: async () => false,
    bestandWaehlen: async () => ({ abgebrochen: true as const }),
    bestandAnsehen: async () => ({ fehler: 'In der Vorschau nicht verfügbar.' }),
    bestandProbe: async () => ({ fehler: 'In der Vorschau nicht verfügbar.' }),
    bestandSpeichern: async () => ({ fehler: 'In der Vorschau nicht verfügbar.' }),
    bestandEntfernen: async () => beispielApi.einrichtung.stand()
  },
  // in der Vorschau nur über Nummer, Titel und Text der Beispiele
  volltext: async (frage) => {
    const w = frage.toLowerCase().split(/\s+/).filter(Boolean)
    return eintraege
      .filter((e) => w.length && w.every((x) => JSON.stringify(e).toLowerCase().includes(x)))
      .map((e) => ({ ordner: e.ordner, wo: 'Eintrag', ausschnitt: String(e.felder?.titel ?? e.ordner), markiert: [0, 0] as [number, number] }))
  },
  eintrag: async (ordner) => {
    const e = eintraege.find((x) => x.ordner === ordner)
    return e ? alsEintrag(e) : null
  },
  projekte: async () => [...projekte],
  speichern: async (ordner, stempel, aenderungen) => speichern(ordner, stempel, aenderungen),
  speichernBeschreibung: async (ordner, stempel, alt, neu) => speichernBeschreibung(ordner, stempel, alt, neu),
  dateiAblegen: async () => ({ fehler: 'In der Browser-Vorschau lassen sich keine Dateien ablegen.' }),
  bilder: async () => [],
  bildInPapierkorb: async () => ({ fehler: 'Bilder entfernen geht nur in der App.' }),
  ansatzEntfernen: async () => ({ ok: false, fehler: 'Ansätze entfernen geht nur in der App.' }),
  bildKopieren: async () => ({ fehler: 'Kopieren geht nur in der App.' }),
  chatBildKopieren: async () => ({ fehler: 'Kopieren geht nur in der App.' }),
  chatBildMenue: async () => null,
  bildMenue: async () => null,
  bildSpeichernUnter: async () => ({ fehler: 'Speichern geht nur in der App.' }),
  bildAusZwischenablage: async () => ({ fehler: 'Einfügen geht nur in der App.' }),
  eingang: async () => [],
  ausEingang: async () => ({ fehler: 'In der Browser-Vorschau gibt es keinen Eingang.' }),
  datenWaehlen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich keine Datei wählen.' }),
  datenPfade: async () => ({ fehler: 'In der Browser-Vorschau lassen sich keine Dateien verknüpfen.' }),
  datenMitProgramm: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
  literaturWaehlen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich keine Datei wählen.' }),
  literaturOeffnen: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
  chemdrawBild: async () => ({ fehler: 'In der Browser-Vorschau gibt es kein ChemDraw.' }),
  peptidLesen: async () => ({ fehler: 'In der Browser-Vorschau gibt es kein ChemDraw.' }),
  strukturEinfuegen: async () => ({ keine: true as const }),
  notizbuch: {
    liste: async () => [],
    lies: async () => ({ version: 1 as const, objekte: [], stand: '' }),
    schreibe: async () => ({ ok: true as const, stand: '' }),
    beiAenderung: () => () => undefined,
    beiBildAnfrage: () => () => undefined,
    bildAntwort: async () => undefined,
    neu: async (name: string) => ({ name }),
    umbenennen: async (_a: string, neu: string) => ({ name: neu }),
    loeschen: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    ablegen: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    einfuegen: async () => ({ keine: true as const }),
    struktur: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    strukturNeu: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    bild: async () => ({ fehler: 'In der Vorschau nicht möglich.' }),
    pngSpeichern: async () => ({ fehler: 'In der Vorschau nicht möglich.' })
  },
  strukturOeffnen: async () => ({ keine: true as const }),
  strukturBild: async () => ({ fehler: 'In der Browser-Vorschau gibt es kein ChemDraw.' }),
  strukturKopieren: async () => ({ keine: true }),
  dateiLesen: async (pfad) => {
    const inhalt = dateien.get(pfad)
    return inhalt === undefined ? { fehler: 'Datei nicht gefunden.' } : { inhalt, base64: false, stempel: { sha256: '0'.repeat(64), groesse: inhalt.length, mtimeMs: 0 } }
  },
  schemaFeldKopieren: async () => ({ fehler: 'Weitere Zeichenfelder gibt es nur in der App.' }),
  schemaSpeichern: async (ordner, ansatz, ket, svg) => {
    const stamm = `${ordner}-${ansatz}_Schema`
    dateien.set(`Laborbuch/${ordner}/Dateien/${stamm}.ket`, ket)
    dateien.set(`Laborbuch/${ordner}/Dateien/${stamm}.svg`, svg)
    return { schema: `Dateien/${stamm}.svg` }
  },
  bildLesen: async () => ({ fehler: 'Bilder zuschneiden geht nur in der App, nicht in der Browser-Vorschau.' }),
  chemdrawLesen: async () => (chemdraw ? { base64: chemdraw } : { fehler: 'Einfügen aus ChemDraw geht nur in der App, nicht in der Browser-Vorschau.' }),
  rohdatenSuchen: async (nr) => ({ funde: nr === 'ST201' ? ROHDATEN : [], hinweise: ['Browser-Vorschau: erfundene Funde, keine echte Suche.'] }),
  // erfundener Katasterauszug für die Vorschau
  stoffeAusEintraegen: async () => [],
  kataster: async () => ({
    datei: 'Beispielkataster.xlsx',
    stoffe: [
      { name: 'N,N-Diisopropylethylamine', formel: 'C8H19N', cas: '7087-68-5', ort: 'Box 1 · Basen', menge: '100 mL' },
      { name: '4-Chlorbenzoylchlorid', formel: 'C7H4Cl2O', cas: '122-01-0', ort: 'Box 2 · Säurechloride', menge: '25 g' }
    ]
  }),
  // erfundene Kurven: ein paar Gauß-Peaks auf leichtem Untergrund
  msVorschau: async (pfad) => {
    if (!pfad.startsWith('MS Data/')) return { fehler: 'Keine LC-MS-Messung.' }
    const kurve = (peaks: [number, number, number][]) => {
      const p = Array.from({ length: 280 }, (_x, i) => 0.03 + peaks.reduce((s, [m, b, h]) => s + h * Math.exp(-(((i - m) / b) ** 2)), 0))
      const max = Math.max(...p)
      return p.map((v) => v / max)
    }
    return { kopf: 'Beispiel.D', tStart: 0, tEnde: 5, spuren: [{ name: 'UV 254 nm', punkte: kurve([[90, 3, 1], [150, 4, 0.35]]) }, { name: 'TIC', punkte: kurve([[92, 4, 0.8], [151, 5, 1], [200, 6, 0.3]]) }] }
  },
  nmrLesen: async (pfad, experiment) => (pfad.startsWith('NMR/') ? beispielSpektrum(pfad, experiment) : { fehler: 'Kein NMR-Datensatz.' }),
  nmrFenster: async () => ({ fehler: 'Laborbuch NMR gibt es nur in der App, nicht in der Browser-Vorschau.' }),
  rohdatenZeigen: async () => ({ fehler: 'Den Explorer öffnet nur die App, nicht die Browser-Vorschau.' }),
  chrompotatoOeffnen: async () => ({ fehler: 'Chrompotato öffnet nur die App, nicht die Browser-Vorschau.' }),
  andock: { stand: async () => ({ teile: [], aktiv: null, gross: false }), beiStand: () => () => undefined, beiBild: () => () => undefined, flaeche: () => undefined, verdeckt: () => undefined, waehlen: () => undefined, schliessen: () => undefined, loesen: () => undefined, gross: () => undefined },
  update: {
    pruefen: async () => ({ neu: false }),
    installieren: async () => ({ fehler: 'Updates gibt es nur in der App.' })
  },
  rueckmeldung: { moeglich: async () => false, bild: async () => null, senden: async () => ({ fehler: 'Rückmeldungen gibt es nur in der App.' }) },
  // Programme verbinden geht nur in der App
  apps: {
    stand: async () => ({ apps: [], standard: {} }),
    vorschlaege: async () => [],
    waehlen: async () => ({ fehler: 'Programme verbinden geht nur in der App, nicht in der Browser-Vorschau.' }),
    verbinden: async () => ({ fehler: 'Programme verbinden geht nur in der App, nicht in der Browser-Vorschau.' }),
    trennen: async () => ({ apps: [], standard: {} }),
    standard: async () => ({ apps: [], standard: {} }),
    strukturBearbeiten: async () => ({ fehler: 'In der Browser-Vorschau gibt es keine verbundenen Programme.' }),
    peptidZeichnen: async () => ({ fehler: 'In der Browser-Vorschau gibt es keine verbundenen Programme.' }),
    nmrOeffnen: async () => ({ fehler: 'In der Browser-Vorschau gibt es keine verbundenen Programme.' }),
    datenOeffnen: async () => ({ fehler: 'In der Browser-Vorschau gibt es keine verbundenen Programme.' }),
    beiAenderung: () => () => undefined
  },
  pptSpeichern: async () => ({ fehler: 'Speichern geht nur in der App, nicht in der Browser-Vorschau.' }),
  pdfSpeichern: async () => ({ fehler: 'Speichern geht nur in der App, nicht in der Browser-Vorschau.' }),
  csvSpeichern: async () => ({ fehler: 'Speichern geht nur in der App, nicht in der Browser-Vorschau.' }),
  exportOeffnen: async () => ({ fehler: 'Öffnen geht nur in der App.' }),
  neuesProjekt: async (p) => {
    if (projekte.some((x) => x.name.toLowerCase() === p.name.toLowerCase())) return { fehler: `Das Projekt ${p.name} gibt es schon.` }
    projekte.push(p)
    return { projekte: [...projekte] }
  },
  projektFarbe: async (name, farbe) => {
    const p = projekte.find((x) => x.name === name)
    if (!p) return { fehler: `Das Projekt ${name} gibt es nicht (mehr).` }
    p.farbe = farbe
    return { projekte: [...projekte] }
  },
  entferneProjekt: async (name) => {
    const eigene = eintraege.filter((e) => e.projekt === name)
    if (eigene.length) return { fehler: `Zu ${name} ${eigene.length === 1 ? 'gehört noch ein Eintrag' : `gehören noch ${eigene.length} Einträge`} (${eigene.map((e) => e.nr).join(', ')}). Erst einem anderen Projekt zuordnen.` }
    const i = projekte.findIndex((p) => p.name === name)
    if (i < 0) return { fehler: `Das Projekt ${name} gibt es nicht (mehr).` }
    projekte.splice(i, 1)
    return { projekte: [...projekte] }
  },
  neuerEintrag: async (daten) => neuerEintrag(daten),
  beispielEintrag: async () => ({ fehler: 'In der Browser-Vorschau nicht möglich.' }),
  eintragsVorlagen: async () => [],
  eintragsVorlageSpeichern: async () => ({ fehler: 'In der Vorschau werden keine Vorlagen gespeichert.' }),
  eintragKopieren: async (vorlage, daten) => neuerEintrag(daten, vorlage),
  umbenennen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich nichts umbenennen.' }),
  // Umstellung wie in der App, nur ohne Kopftext (den schreibt erst der Hauptprozess)
  umstellenVorschau: async (ordner) => {
    const e = eintraege.find((x) => x.ordner === ordner)
    if (!e || istFormat2(e.felder)) return { fehler: 'Kein Eintrag im alten Format.' }
    const { edukte: _e, produkte: _p, ...rest } = alterKopf(e)
    const u = stelleUm(alterKopf(e), e.text)
    const befunde = pruefeEintrag({ format: 2, ...rest, ansaetze: u.ansaetze }).map((b) => `${b.art === 'fehler' ? 'Fehler' : 'Hinweis'}: ${b.meldung}`)
    return { ...u, befunde, kopfAlt: '', kopfNeu: '', stempel: e.stempel! }
  },
  umstellen: async (ordner, stempel) => {
    const e = eintraege.find((x) => x.ordner === ordner)
    if (!e || istFormat2(e.felder)) return { ok: false, fehler: 'Kein Eintrag im alten Format.' }
    if (stempel.sha256 !== e.stempel!.sha256) return { ok: false, fehler: 'Der Eintrag wurde seit der Vorschau geändert. Bitte die Vorschau neu öffnen.' }
    const { edukte: _e, produkte: _p, ...rest } = alterKopf(e)
    e.felder = { format: 2, ...rest, ansaetze: stelleUm(alterKopf(e), e.text).ansaetze }
    neueFassung(e)
    return { ok: true, eintrag: alsEintrag(e), zusammengefuehrt: false }
  },
  verschieben: async (ordner, vor) => {
    reihenfolge = verschiebe(
      liste().map((e) => e.ordner),
      ordner,
      vor
    )
    return { liste: liste() }
  },
  anpinnen: async () => ({ fehler: 'In der Browser-Vorschau lässt sich nichts anpinnen.' }),
  inPapierkorb: async () => ({ fehler: 'In der Browser-Vorschau wird nichts gelöscht.' }),
  ausPapierkorb: async () => ({ fehler: 'In der Browser-Vorschau wird nichts gelöscht.' }),
  ordneProjekte: async () => ({ fehler: 'In der Browser-Vorschau bleibt die Reihenfolge.' }),
  wegNamen: async () => ({}),
  lagerorte: async () => ({}),
  claudeNamen: async () => ({}),
  lagerorteSetzen: async () => ({ fehler: 'In der Browser-Vorschau bleiben die Lagerorte.' }),
  wegBenennen: async () => ({ fehler: 'In der Browser-Vorschau bleiben die Namen.' }),
  naechsteNummer: async (projekt?: string) => {
    const kuerzel = eintraege.find((e) => e.projekt === projekt)?.nr.match(/^[A-Z]+/)?.[0] ?? 'ST'
    const zahlen = eintraege.filter((e) => e.nr.startsWith(kuerzel)).map((e) => parseInt(e.nr.replace(/\D/g, ''), 10) || 0)
    return kuerzel + String(Math.max(0, ...zahlen) + 1).padStart(3, '0')
  }
}
