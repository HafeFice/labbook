// Strukturen aus den Reaktionsschemata der Einträge lesen, lokal mit Indigo (dasselbe wie im Zeichner, nichts geht
// an einen Dienst): Reaktions-SMILES, je Verbindung der InChIKey (erster Block, also ohne Stereo und Ladung) als
// Schlüssel und die Summenformel. Ergebnisse je Datei (Pfad und Änderungszeit) bleiben im Speicher dieses Rechners,
// damit die Übersicht beim nächsten Öffnen sofort da ist.
// Indigo erst bei Bedarf laden (Durchsicht vom 17.11.2026: rund 8 MB, die sonst schon beim Start der App geladen wurden)
type Anbieter = typeof import('ketcher-standalone/dist/binaryWasm').StandaloneStructServiceProvider
import type { StammbaumQuelle } from '../../shared/typen'
import { folgePfeilen, schwereAtome, teileKet, teileReaktion, type Reaktion, type TabellenTeil, type Teil } from '../../shared/stammbaum'
import { molfileAlsSvg } from '../../shared/molbild'
import { alsTeil, teileMitSchritten, zerlegeRxn, type SchemaTeil } from '../../shared/schemaTeile'
import { api } from './api'
import { groessterTeil } from '../../shared/massen'

type Dienst = {
  convert: (d: { struct: string; output_format: string; input_format?: string }) => Promise<{ struct: string }>
  calculate: (d: { struct: string; properties: string[] }) => Promise<Record<string, string>>
  layout: (d: { struct: string; output_format: string }) => Promise<{ struct: string }>
  dearomatize: (d: { struct: string; output_format: string }) => Promise<{ struct: string }>
  aromatize: (d: { struct: string; output_format: string }) => Promise<{ struct: string }>
}

let dienst: Dienst | null = null
// letzte Meldung von Indigo (zum Nachsehen, warum ein Schema nicht lesbar war) und wie viele Schemata keine Reaktion
// ergaben (eine einzelne Struktur ohne Pfeil oder etwas, das Indigo nicht lesen kann)
export let letzterFehler = ''
export let ohneReaktion = 0
function erzeuge(A: Anbieter): Dienst {
  if (!dienst) {
    const d = new A().createStructService({} as never) as unknown as Dienst & { worker: Worker }
    leiteUm(d.worker)
    dienst = d
  }
  return dienst
}
let laedt: Promise<Dienst> | null = null
function echterDienst(): Promise<Dienst> {
  if (dienst) return Promise.resolve(dienst)
  laedt ??= import('ketcher-standalone/dist/binaryWasm').then((m) => erzeuge(m.StandaloneStructServiceProvider))
  return laedt
}
// Stellvertreter: jede Anfrage wartet, bis Indigo geladen ist; die Aufrufer bleiben, wie sie waren
const stellvertreter: Dienst = {
  convert: async (x) => (await echterDienst()).convert(x),
  calculate: async (x) => (await echterDienst()).calculate(x),
  layout: async (x) => (await echterDienst()).layout(x),
  dearomatize: async (x) => (await echterDienst()).dearomatize(x),
  aromatize: async (x) => (await echterDienst()).aromatize(x)
}
function holeDienst(): Dienst {
  return dienst ?? stellvertreter
}

// ketcher-standalone (3.18) hat für alle Indigo-Dienste einen gemeinsamen Worker, und jeder neue Dienst setzt dessen
// onmessage auf sich. Ging nach diesem Dienst ein Molekülzeichner auf, kam hier keine Antwort mehr an und jede Anfrage
// hing für immer (so blieb „Übernehmen“ beim neuen Eintrag aus dem Stammbaum stehen, 28.10.2026); umgekehrt nahm
// dieser Dienst einem offenen Zeichner die Antworten weg. Deshalb verteilt eine Weiche die Antworten: während einer
// Anfrage aus der Schlange unten an diesen Dienst, sonst an den Zeichner, der onmessage zuletzt gesetzt hat.
let eigeneAnfrage = false
function leiteUm(w: Worker): void {
  const eigener = w.onmessage
  w.onmessage = null // sonst käme jede Antwort hier doppelt an
  let fremder: Worker['onmessage'] = null
  Object.defineProperty(w, 'onmessage', {
    configurable: true,
    get: () => fremder,
    set: (h: Worker['onmessage']) => {
      fremder = h
    }
  })
  w.addEventListener('message', (e) => (eigeneAnfrage || !fremder ? eigener : fremder)?.call(w, e))
}

// vor dem ersten Zeichner aufrufen, damit die Weiche steht, bevor er onmessage setzt; der Zeichner bringt den Anbieter
// mit, deshalb geht das ohne Warten
export function indigoTeilen(A: Anbieter): void {
  erzeuge(A)
}

// Indigo arbeitet im Hintergrund eine Anfrage nach der anderen ab; gleichzeitige Anfragen bekamen dort teils dieselbe
// Antwort (alle Bilder zeigten dieselbe Struktur). Deshalb stehen die Bilder hier in einer Schlange.
let schlange: Promise<unknown> = Promise.resolve()
function nacheinander<T>(f: () => Promise<T>): Promise<T> {
  const mitWeiche = async () => {
    eigeneAnfrage = true
    try {
      return await f()
    } finally {
      eigeneAnfrage = false
    }
  }
  const p = schlange.then(mitWeiche, mitWeiche)
  schlange = p.catch(() => undefined)
  return p
}

const SPEICHER = 'laborbuch.strukturen.v8'
// SMILES; stufen siehe teileKet; schritte siehe folgePfeilen (je Pfeil bzw. je parallele Reihe Edukte und Produkte)
type Gelesen = { edukte: string[]; produkte: string[]; stufen?: string[][]; schritte?: { edukte: string[]; produkte: string[] }[] }
type DateiErgebnis = { zeit: number; groesse: number } & Gelesen
type TeilErgebnis = { schluessel: string; formel: string }
type Zwischen = { dateien: Record<string, DateiErgebnis>; teile: Record<string, TeilErgebnis | null> }

function lies(): Zwischen {
  try {
    const z = JSON.parse(localStorage.getItem(SPEICHER) ?? '') as Zwischen
    if (z && z.dateien && z.teile) return z
  } catch {
    /* leer anfangen */
  }
  return { dateien: {}, teile: {} }
}

function schreib(z: Zwischen): void {
  try {
    localStorage.setItem(SPEICHER, JSON.stringify(z))
  } catch {
    /* zu groß oder kein Speicher: dann eben beim nächsten Mal neu */
  }
}

async function leseDatei(d: Dienst, pfad: string): Promise<Gelesen | null> {
  const r = await api.dateiLesen(pfad)
  if ('fehler' in r) return null
  // ohne Formatangabe, wie Ketcher selbst: Indigo erkennt base64-CDX und KET am Inhalt (mit Angabe liest es CDX falsch).
  // Zuerst als KET zerlegen (siehe teileKet): mehrere Pfeile in einer Reihe werden so zur Kette.
  let t: ReturnType<typeof teileKet> = null
  try {
    const ket = (await d.convert({ struct: r.inhalt, output_format: 'chemical/x-indigo-ket' })).struct
    // Mehrere Pfeile oder parallele Reihen: jedem Pfeil folgen (folgePfeilen). Bei einem Pfeil mit einer Reihe bleibt es
    // beim Weg über Indigos Reaktions-SMILES unten.
    const f = folgePfeilen(ket)
    if (f && f.schritte.length && (f.pfeile >= 2 || f.schritte.length >= 2)) {
      const smiles = new Map<string, string[]>()
      for (const m of new Set(f.schritte.flatMap((s) => [...s.edukte, ...s.produkte]))) {
        try {
          const s = await d.convert({ struct: m, output_format: 'chemical/x-daylight-smiles' })
          smiles.set(m, s.struct.trim().split(' ')[0].split('.').filter(Boolean))
        } catch {
          smiles.set(m, [])
        }
      }
      const aus = (liste: string[]) => [...new Set(liste.flatMap((m) => smiles.get(m) ?? []))]
      const schritte = f.schritte.map((s) => ({ edukte: aus(s.edukte), produkte: aus(s.produkte) })).filter((s) => s.edukte.length && s.produkte.length)
      if (schritte.length) {
        const alsProdukt = new Set(schritte.flatMap((s) => s.produkte))
        return { edukte: [...new Set(schritte.flatMap((s) => s.edukte))].filter((x) => !alsProdukt.has(x)), produkte: [...alsProdukt], schritte }
      }
    }
    t = teileKet(ket)
  } catch {
    t = null
  }
  if (!t?.stufen) {
    try {
      const s = await d.convert({ struct: r.inhalt, output_format: 'chemical/x-daylight-smiles' })
      return teileReaktion(s.struct)
    } catch (x) {
      letzterFehler = `${pfad}: ${String((x as Error)?.message ?? x)}`
    }
  }
  // Ausweg, wenn Indigo keine Reaktions-SMILES schreiben kann: jede Struktur einzeln als SMILES
  if (!t) return null
  const smiles = new Map<string, string[]>()
  for (const m of new Set([...t.edukte, ...t.produkte])) {
    try {
      const s = await d.convert({ struct: m, output_format: 'chemical/x-daylight-smiles' })
      smiles.set(m, s.struct.trim().split(' ')[0].split('.').filter(Boolean))
    } catch {
      smiles.set(m, [])
    }
  }
  const aus = (liste: string[]) => [...new Set(liste.flatMap((m) => smiles.get(m) ?? []))]
  return { edukte: aus(t.edukte), produkte: aus(t.produkte), ...(t.stufen ? { stufen: t.stufen.map(aus) } : {}) }
}

async function teilAus(d: Dienst, smiles: string): Promise<TeilErgebnis | null> {
  if (schwereAtome(smiles) < 6) return null
  // kleines Anion ohne eigene positive Ladung (Trifluoracetat, Tosylat, Triflat neben einem Ammoniumsalz): ein Gegenion,
  // keine Verbindung der Synthese; es stand als eigenes „Produkt“ im Stammbaum und verband fremde Einträge (24.11.2026)
  if (schwereAtome(smiles) < 12 && /\[[^\]]*-\d*\]/.test(smiles) && !/\[[^\]]*\+\d*\]/.test(smiles)) return null
  try {
    const k = await d.convert({ struct: smiles, output_format: 'chemical/x-inchi-key' })
    const schluessel = k.struct.trim().split('-')[0]
    if (!/^[A-Z]{14}$/.test(schluessel)) return null
    let formel = ''
    try {
      formel = (await d.calculate({ struct: smiles, properties: ['gross'] })).gross ?? ''
    } catch {
      formel = ''
    }
    return { schluessel, formel }
  } catch {
    return null
  }
}

// Reaktionen aller Einträge; fortschritt(fertig, alle) nach jeder gelesenen Datei
export async function leseReaktionen(quellen: StammbaumQuelle[], fortschritt: (fertig: number, alle: number) => void): Promise<Reaktion[]> {
  const d = holeDienst()
  const z = lies()
  ohneReaktion = 0
  const alle = quellen.reduce((n, q) => n + q.schemata.length, 0)
  let fertig = 0
  const reaktionen: Reaktion[] = []
  const behalten: Record<string, DateiErgebnis> = {}
  for (const q of quellen) {
    const edukte: Teil[] = []
    const produkte: Teil[] = []
    const schritte: NonNullable<Reaktion['schritte']> = []
    const je: NonNullable<Reaktion['je']> = Object.fromEntries((q.ansaetze ?? []).map((a) => [a, { edukte: [], produkte: [] }]))
    for (const s of q.schemata) {
      let e = z.dateien[s.pfad]
      if (!e || e.zeit !== s.zeit || e.groesse !== s.groesse) {
        const r = await nacheinander(() => leseDatei(d, s.pfad))
        e = { zeit: s.zeit, groesse: s.groesse, edukte: r?.edukte ?? [], produkte: r?.produkte ?? [], ...(r?.stufen ? { stufen: r.stufen } : {}), ...(r?.schritte ? { schritte: r.schritte } : {}) }
      }
      behalten[s.pfad] = e
      if (!e.edukte.length && !e.produkte.length) ohneReaktion++
      // SMILES → Schlüssel (kleine Teile wie Salze fallen weg), dabei Edukte und Produkte des Eintrags sammeln
      const schluessel = async (liste: string[], ziel: Teil[]) => {
        const aus: string[] = []
        for (const smiles of liste) {
          if (!(smiles in z.teile)) z.teile[smiles] = await nacheinander(() => teilAus(d, smiles))
          const t = z.teile[smiles]
          if (!t) continue
          if (!ziel.some((x) => x.schluessel === t.schluessel)) ziel.push({ schluessel: t.schluessel, smiles, formel: t.formel })
          if (!aus.includes(t.schluessel)) aus.push(t.schluessel)
        }
        return aus
      }
      const ed = await schluessel(e.edukte, edukte)
      const pr = await schluessel(e.produkte, produkte)
      let anfang = ed
      let ende = pr
      if (e.schritte) {
        // je Pfeil bzw. je parallele Reihe ein Schritt; Anfang: was kein Schritt herstellt, Ende: was kein Schritt einsetzt
        const eigene: { edukte: string[]; produkte: string[] }[] = []
        for (const st of e.schritte) {
          const se = await schluessel(st.edukte, [])
          const sp = await schluessel(st.produkte, [])
          if (se.length && sp.length) eigene.push({ edukte: se, produkte: sp })
        }
        for (const st of eigene) schritte.push({ ...st, ...(s.ansatz ? { ansatz: s.ansatz } : {}) })
        const hergestellt = new Set(eigene.flatMap((x) => x.produkte))
        const verbraucht = new Set(eigene.flatMap((x) => x.edukte))
        anfang = [...verbraucht].filter((x) => !hergestellt.has(x))
        ende = [...hergestellt].filter((x) => !verbraucht.has(x))
        if (!ende.length) ende = [...hergestellt]
      } else if (e.stufen) {
        const st: string[][] = []
        for (const [i, liste] of e.stufen.entries()) st.push(await schluessel(liste, i ? produkte : edukte))
        for (let i = 1; i < st.length; i++) schritte.push({ edukte: st[i - 1], produkte: st[i], ...(s.ansatz ? { ansatz: s.ansatz } : {}) })
        anfang = st[0]
        ende = st[st.length - 1]
      } else schritte.push({ edukte: ed, produkte: pr, ...(s.ansatz ? { ansatz: s.ansatz } : {}) })
      if (s.ansatz && s.ansatz in je) {
        je[s.ansatz].edukte.push(...anfang.filter((x) => !je[s.ansatz!].edukte.includes(x)))
        je[s.ansatz].produkte.push(...ende.filter((x) => !je[s.ansatz!].produkte.includes(x)))
      }
      fortschritt(++fertig, alle)
    }
    // Produkte aus der Tabelle mit Struktur (bei Salzen der größte Teil); der Stammbaum stellt die, die das Schema nicht
    // zeigt, neben das gezeichnete Produkt (Varianten eines Screenings, Rückmeldung vom 23.11.2026)
    const tabelle: NonNullable<Reaktion['tabelle']> = []
    if (!q.peptide?.length) {
      for (const zl of q.zeilen ?? []) {
        // Produkte und Edukte (die zeigen, woraus ein Produkt der Tabelle in seiner Stufe entstand)
        if ((zl.art !== 'produkt' && !zl.edukt) || !zl.smiles) continue
        const smiles = groessterTeil(zl.smiles, schwereAtome)
        if (!(smiles in z.teile)) z.teile[smiles] = await nacheinander(() => teilAus(d, smiles))
        const t = z.teile[smiles]
        if (!t) continue
        const zeile: TabellenTeil = {
          schluessel: t.schluessel,
          smiles,
          formel: t.formel,
          ...(zl.art === 'produkt' ? {} : { rolle: 'edukt' as const }),
          ...(zl.ansatz ? { ansatz: zl.ansatz } : {}),
          ...(zl.id ? { id: zl.id } : {}),
          ...(zl.stufe ? { stufe: zl.stufe } : {}),
          ...(zl.variante ? { variante: zl.variante } : {})
        }
        const gleich = (x: TabellenTeil) => (['schluessel', 'rolle', 'ansatz', 'id', 'stufe', 'variante'] as const).every((f) => x[f] === zeile[f])
        if (!tabelle.some(gleich)) tabelle.push(zeile)
      }
    }
    // was im selben Eintrag Edukt und Produkt ist (z. B. Zwischenstufe in einem zweistufigen Schema), bleibt beides
    // Peptide stehen im Einbuchstabencode da (Schlüssel aus dem Code, so findet ein späterer Eintrag dasselbe Peptid)
    for (const pep of q.peptide ?? []) produkte.push({ schluessel: `pep:${pep.text}`, smiles: '', formel: pep.formel, text: pep.text })
    // je nur, wenn die Schemata ihrem Ansatz zugeordnet sind (sonst gilt ein Verweis wie bisher dem ganzen Eintrag)
    const zugeordnet = q.schemata.some((s) => s.ansatz)
    if (edukte.length || produkte.length || tabelle.length)
      reaktionen.push({
        nr: q.nr,
        edukte,
        produkte,
        ...(q.peptide?.length ? {} : { schritte }),
        ...(zugeordnet ? { je } : {}),
        ...(q.nummern && Object.keys(q.nummern).length ? { nummern: q.nummern } : {}),
        ...(tabelle.length ? { tabelle } : {})
      })
  }
  schreib({ dateien: behalten, teile: z.teile })
  return reaktionen
}

// Schema aus ChemDraw (base64-CDX oder CDXML) als KET für die App, dazu Edukte und Produkte mit Molmasse und
// Summenformel für die Tabelle (wie im Zeichner, nur ohne ihn zu öffnen)
export function schemaAusChemDraw(inhalt: string): Promise<{ ket: string; teile: SchemaTeil[] }> {
  const d = holeDienst()
  return nacheinander(async () => {
    const ket = (await d.convert({ struct: inhalt, output_format: 'chemical/x-indigo-ket' })).struct
    const teile: SchemaTeil[] = []
    const knoten = (JSON.parse(ket) as { root?: { nodes?: { type?: string }[] } }).root?.nodes ?? []
    if (!knoten.some((k) => k.type === 'arrow' || k.type === 'multi-tailed-arrow')) return { ket, teile }
    try {
      // ohne eigene Optionen: mit Optionen will der Dienst einen offenen Zeichner (ketcherId); so gibt er V2000
      const rxn = (await d.convert({ struct: ket, output_format: 'chemical/x-mdl-rxnfile' })).struct
      const { edukte, produkte } = zerlegeRxn(rxn)
      for (const [seite, bloecke] of [
        ['edukt', edukte],
        ['produkt', produkte]
      ] as const) {
        for (const struct of bloecke) {
          const werte = await d.calculate({ struct, properties: ['molecular-weight', 'gross'] })
          const smiles = await d.convert({ struct, output_format: 'chemical/x-daylight-smiles' })
          teile.push(alsTeil(seite, smiles.struct, werte['molecular-weight'], werte.gross))
        }
      }
    } catch {
      return { ket, teile: [] }
    }
    // mehrere Schritte: Produkte und Edukte späterer Schritte in ihre Stufe (über die Lage der Pfeile)
    return { ket, teile: await teileMitSchritten(ket, teile, async (s) => String((await d.calculate({ struct: s, properties: ['gross'] })).gross ?? '')) }
  })
}

// InChIKey je SMILES, damit derselbe Stoff in anderer Schreibweise als gleich erkannt wird (Tabelle aus dem Schema);
// was Indigo nicht lesen kann, fehlt in der Liste
// Gefundene Schlüssel merkt sich die App bis zum Schließen (dieselben SMILES kommen im Stammbaum, in der Karte und in
// der Stoffdatenbank immer wieder); was nicht ging, wird beim nächsten Mal wieder versucht
const schluesselGemerkt = new Map<string, string>()
export function inchiSchluessel(smiles: string[]): Promise<Map<string, string>> {
  const alle = [...new Set(smiles.filter(Boolean))]
  const aus = new Map<string, string>()
  for (const s of alle) if (schluesselGemerkt.has(s)) aus.set(s, schluesselGemerkt.get(s)!)
  const fehlt = alle.filter((s) => !aus.has(s))
  if (!fehlt.length) return Promise.resolve(aus)
  const d = holeDienst()
  return nacheinander(async () => {
    for (const s of fehlt) {
      try {
        const k = (await d.convert({ struct: s, output_format: 'chemical/x-inchi-key' })).struct.trim()
        if (/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(k)) {
          aus.set(s, k)
          schluesselGemerkt.set(s, k)
        }
      } catch {
        /* ohne Schlüssel: dann zählt das SMILES selbst */
      }
    }
    return aus
  })
}

// Zeichnung (KET) im Format eines Zeichenprogramms: CDX als base64 (ChemDraw), CDXML, RXN oder MOL. Eine
// Zeichnung ohne Reaktionspfeil lässt sich nicht als RXN schreiben, dann als MOL.
const MIME = { cdx: 'chemical/x-cdx', cdxml: 'chemical/x-cdxml', rxn: 'chemical/x-mdl-rxnfile', mol: 'chemical/x-mdl-molfile', smiles: 'chemical/x-daylight-smiles' } as const
export function alsFormat(ket: string, format: keyof typeof MIME): Promise<string> {
  const d = holeDienst()
  return nacheinander(async () => {
    try {
      return (await d.convert({ struct: ket, output_format: MIME[format] })).struct
    } catch (x) {
      if (format !== 'rxn') throw x
      return (await d.convert({ struct: ket, output_format: MIME.mol })).struct
    }
  })
}

// Bild einer Verbindung als SVG (Daten-URL), einmal je SMILES: Koordinaten von Indigo, gezeichnet von molbild.ts
// (die Bildfunktion von Ketcher geht nur mit offenem Zeichner)
const bilder = new Map<string, Promise<string | null>>()
export function strukturBild(smiles: string): Promise<string | null> {
  let b = bilder.get(smiles)
  if (!b) {
    const d = holeDienst()
    b = nacheinander(async () => {
      const l = await d.layout({ struct: smiles, output_format: 'chemical/x-mdl-molfile' })
      // aromatische Ringe als Kekulé-Struktur (Koordinaten bleiben)
      const m = await d.dearomatize({ struct: l.struct, output_format: 'chemical/x-mdl-molfile' }).catch(() => l)
      const svg = molfileAlsSvg(m.struct)
      return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null
    }).catch(() => null)
    bilder.set(smiles, b)
  }
  return b
}

// Summenformel einer Verbindung, lokal mit Indigo, einmal je SMILES; bei Salzen der größte Teil (Hinweis mit den
// erwarteten Massen am Produkt, P4). null, wenn Indigo die Struktur nicht lesen kann.
const formeln = new Map<string, Promise<string | null>>()
export function summenformelVon(smiles: string): Promise<string | null> {
  const teil = groessterTeil(smiles, schwereAtome)
  let f = formeln.get(teil)
  if (!f) {
    const d = holeDienst()
    f = nacheinander(async () => ((await d.calculate({ struct: teil, properties: ['gross'] })).gross ?? '').replace(/\s+/g, '') || null).catch(() => null)
    formeln.set(teil, f)
  }
  return f
}

// Molfile mit aromatischen Bindungen (Ordnung 4), für die Teilstruktursuche im Stammbaum; einmal je Struktur
const aromatisch = new Map<string, Promise<string | null>>()
export function aromatischesMolfile(struct: string): Promise<string | null> {
  let m = aromatisch.get(struct)
  if (!m) {
    const d = holeDienst()
    m = nacheinander(async () => (await d.aromatize({ struct, output_format: 'chemical/x-mdl-molfile' })).struct).catch(() => null)
    aromatisch.set(struct, m)
  }
  return m
}
