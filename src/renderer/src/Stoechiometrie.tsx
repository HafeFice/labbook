// Reaktion und Stöchiometrie im Datenformat 2: ein Reiter je Ansatz, Tabelle der Stoffe und Produkte.
// Eingetragenes steht so, wie es eingetippt wurde; Berechnetes kursiv. Jedes Feld lässt sich einzeln bearbeiten
// und wird sofort gespeichert. Hinweise und Widersprüche stehen als Symbole oben rechts.
import { Fragment, lazy, Suspense, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useZoom } from './zoom'
import { createRoot, type Root } from 'react-dom/client'
import { auszuwiegen, passendeEinheit, rechneAnsatz, reinheitOhneProzent, stufenMitText, stufenName, stufenText, trageEin, verschiebeKomma, type Groesse } from '../../shared/stoechiometrie'
import { ansatzNummer, freierAnsatzBuchstabe, idsFuerZweitenAnsatz, kopiereAnsatz, naechsteAnsatzNummer, naechsteProduktId, produktIdAendern } from '../../shared/kopie'
import { stufeEinfuegen, stufeEntfernen } from '../../shared/stufeEntfernen'
import { aufbauMitFolge, aufbauOhneSchema, neuerTextfeldSchluessel, ordneTeile, standardKarten, textfeldSchluessel } from '../../shared/aufbau'
import { useAnsatzWahl } from './ansatzWahl'
import { AnsatzReiter } from './AnsatzReiter'
import { GriffPunkte, SortierListe, zieheElement, ziehenZurueck } from './Verschieben'
import { istEingeklappt, KlappSymbol, merkeEingeklappt, WegSymbol } from './Kasten'
import { BAUSTEINE, type Baustein } from '../../shared/bausteine'
import { BeschreibungsFeld } from './Beschreibung'
import { BAUSTEIN_SYMBOL, Linien, TABELLE_SYMBOL } from './bausteinSymbole'
import { englischerName, passenderName, sucheStoffe, ortKurz } from '../../shared/stoffsuche'
import { useStoffe } from './stoffe'
import { pruefeEintrag } from '../../shared/pruefeEintrag'
import { aenderungenAusSchema } from '../../shared/schemaTeile'
import type { Aenderung, Pfad, Stempel } from '../../shared/typen'
import { ohneHerkunft, schreibtGerade, setzeOderEntferne, type Aendern } from './bearbeiten'
import { Bearbeitbar, EntfernenKnopf, Hinweise, Tipp, type Option } from './Bearbeitbar'
import { rund, rundGenauer, zahlAnzeige, zahlenImText } from './format'
import { dateiAdresse } from './markdown'
import { api } from './api'
import { ohneRandSvg } from './schemaBild'
import { ClaudeZeichen, claudeText } from './ClaudeZeichen'
import type { ZeichnerErgebnis } from './Molekuelzeichner'
import { gewaehlt, useApps } from './appWahl'
import { ProgrammWahl } from './Programme'
import { Formel } from './Formel'
import { hatStoffInfo, ProduktMassen, StoffInfo } from './StoffTipps'
import { PeptidAnsatz, type PeptidVerbindung } from './PeptidAnsatz'
import { VORGABEN } from '../../shared/peptid'
import { alsFormat, inchiSchluessel, schemaAusChemDraw } from './strukturen'
import { sprache, t } from '../../shared/sprache'

// Ketcher ist groß; er wird erst geladen, wenn jemand ein Schema zeichnet
const Molekuelzeichner = lazy(() => import('./Molekuelzeichner'))

type Roh = Record<string, unknown>

// Ketcher verträgt das doppelte Auf- und Abbauen im StrictMode nicht (danach bleibt eine tote Instanz). Der
// Zeichner bekommt deshalb eine eigene React-Wurzel ohne StrictMode, direkt im body.
export function EigeneWurzel({ children }: { children: ReactNode }) {
  const wurzel = useRef<Root | null>(null)
  useEffect(() => {
    const huelle = document.createElement('div')
    document.body.appendChild(huelle)
    const w = createRoot(huelle)
    wurzel.current = w
    return () => {
      wurzel.current = null
      // nicht mitten im Rendern abbauen
      setTimeout(() => {
        w.unmount()
        huelle.remove()
      })
    }
  }, [])
  useEffect(() => {
    wurzel.current?.render(children)
  })
  return null
}

// InChIKeys für die SMILES aus dem Schema und der Tabelle (gleicher Stoff, andere Schreibweise: keine zweite Zeile).
// Der Molekülzeichner lädt beim ersten Mal nach; fehlen danach noch Schlüssel, noch zweimal versuchen (bis 19.11.2026
// reichte ein einziger Schlüssel, dann fehlten nach einem Neustart die übrigen und ganze Schemata kamen doppelt in die
// Tabelle). Leer heißt: kein Vergleich; was am Ende noch fehlt, vergleicht aenderungenAusSchema über die Molmasse.
async function schluesselFuer(ansatz: Roh, teile: { smiles: string }[]): Promise<Map<string, string>> {
  const zeilen = [ansatz.stoffe, ansatz.produkte].flatMap((l) => (Array.isArray(l) ? (l as Roh[]) : []))
  const smiles = [...new Set([...teile.map((t) => t.smiles), ...zeilen.map((z) => (typeof z?.smiles === 'string' ? z.smiles : ''))].filter(Boolean))]
  if (!teile.length) return new Map()
  let beste = new Map<string, string>()
  for (let versuch = 0; versuch < 3; versuch++) {
    const m = await inchiSchluessel(smiles).catch(() => null)
    if (m && m.size >= beste.size) beste = m
    if (beste.size === smiles.length) return beste
    await new Promise((r) => setTimeout(r, 1000))
  }
  return beste
}

// Ansatz, wie er gerade in der Datei steht (nicht der Stand der Oberfläche): eine Übernahme kurz nach einer anderen
// sieht sonst deren Zeilen noch nicht und hängt dieselben Stoffe noch einmal an. Nur derselbe Ansatz (gleiche Kennung);
// geht das Lesen nicht, bleibt es beim Stand der Oberfläche.
async function ansatzVonPlatte(ordner: string, ap: Pfad, stand: Roh): Promise<Roh> {
  try {
    const e = await api.eintrag(ordner)
    const liste = e?.felder?.ansaetze
    const i = typeof ap[1] === 'number' ? ap[1] : -1
    const a = Array.isArray(liste) ? (liste[i] as Roh | undefined) : undefined
    return a && typeof a === 'object' && a.id === stand.id ? a : stand
  } catch {
    return stand
  }
}
// schon übernommene ChemDraw-Fassungen je Datei (Ordner|Pfad → sha256) und laufende Übernahmen, für alle Karten
// gemeinsam: dieselbe Fassung kommt nur einmal in die Tabelle (Fehler vom 18.11.2026: Produkte dreifach)
const cdUebernommen = new Map<string, string>()
// Dasselbe über den Neustart hinweg (pro Rechner): Der Kasten für das Schema bleibt beim Wechsel des Ansatzes und des
// Eintrags derselbe, sein Merker für „schon gesehen“ galt deshalb nur für das erste Schema einer Sitzung; jedes weitere
// wurde nach jedem Neustart einmal neu aus der ChemDraw-Datei eingelesen, samt Ergänzen der Tabelle (Rückmeldung vom
// 23.11.2026: immer wieder doppelte Produktzeilen mit der Summenformel als Namen, auch nachdem sie entfernt waren).
const CD_SPEICHER = 'laborbuch.chemdrawUebernommen.v1'
function cdGemerkt(schluessel: string): string | null {
  try {
    const g = JSON.parse(localStorage.getItem(CD_SPEICHER) ?? '{}') as Record<string, unknown>
    return typeof g?.[schluessel] === 'string' ? (g[schluessel] as string) : null
  } catch {
    return null
  }
}
function cdMerke(schluessel: string, sha256: string): void {
  cdUebernommen.set(schluessel, sha256)
  try {
    const g = JSON.parse(localStorage.getItem(CD_SPEICHER) ?? '{}') as Record<string, string>
    if (g[schluessel] === sha256) return
    localStorage.setItem(CD_SPEICHER, JSON.stringify({ ...g, [schluessel]: sha256 }))
  } catch {
    /* nur bis zum Neustart */
  }
}
const cdInArbeit = new Set<string>()

// Reaktionsschema eines Ansatzes: Bild aus Dateien\, ein Klick öffnet das gewählte Zeichenprogramm: Ketcher in der
// App oder ein verbundenes Programm (Menü oben rechts, siehe Programme.tsx).
// ort 'peptid': im Peptidmodus; dort wählt der Peptidteil selbst (Sequenz oder ein Programm) und zeigt das Menü.
// peptid: im Peptidmodus die Verbindung zur Sequenz (Struktur aus der Sequenz zeichnen, Sequenz aus der Struktur)
// feld: weiteres Zeichenfeld unter dem Schema (Nummer 2, 3 …, Daten und Pfad unter schemata im Ansatz); ohne feld das
// Schema des Ansatzes selbst. Nur das erste Feld füllt Tabelle und Produkte aus der Zeichnung. ecke und marke kommen
// von SchemaFelder (Knöpfe unten links, Kreis am Rahmen)
function SchemaBereich(props: {
  ordner: string
  ansatz: Roh
  ap: Pfad
  produktBasis: string
  ansatzName: string
  aendern: Aendern | null
  ort?: 'struktur' | 'peptid'
  peptid?: PeptidVerbindung
  feld?: { nr: number; daten: Roh; pfad: Pfad }
  ecke?: ReactNode
  marke?: ReactNode
}) {
  const { ordner, ansatz, ap, produktBasis, ansatzName, aendern, peptid, ecke, marke } = props
  const ort = props.ort ?? 'struktur'
  const feldNr = props.feld?.nr ?? 1
  const quelle = props.feld?.daten ?? ansatz
  const zp = props.feld?.pfad ?? ap
  const schema = typeof quelle.schema === 'string' ? quelle.schema : ''
  const id = String(ansatz.id ?? '')
  const dateiStamm = `${ordner}-${id}${feldNr > 1 ? `-${feldNr}` : ''}_Schema`
  const [bild, setBild] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [zeichner, setZeichner] = useState<{ anfang: string | null; stempel: Stempel | null; zusatz: string | null; runde?: number } | null>(null)
  const app = gewaehlt(useApps(), ort)
  const extern = !!app && !!aendern && !!id
  const mitChemDraw = extern && !!app.chemdraw

  // Schema als Strukturdatei (z. B. eine .cdx, die Claude aus einer Folie abgelegt hat): Bild erst nach einmal Öffnen
  const strukturDatei = /\.(cdx|cdxml|mol|rxn|ket|sdf)$/i.test(schema)

  // SVG kommt als Text über die Brücke (immer der aktuelle Stand), andere Bilder über lbdatei
  useEffect(() => {
    let ab = false
    if (!schema || strukturDatei) return setBild(null)
    const pfad = `Laborbuch/${ordner}/${schema}`
    if (!/\.svg$/i.test(schema)) return setBild(dateiAdresse(pfad))
    api.dateiLesen(pfad).then((r) => {
      if (!ab) setBild('fehler' in r ? null : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(ohneRandSvg(r.inhalt))}`)
    })
    return () => {
      ab = true
    }
  }, [ordner, schema, strukturDatei, version])

  // Reaktion groß über die ganze Breite der App: nur auf Klick auf die Lupe oben links (Wunsch vom 26.10.2026,
  // vorher vergrößerte sich das Schema schon beim Darüberfahren); zu mit Klick oder Esc. Mausrad zoomt weiter heran,
  // Ziehen verschiebt (zoom.ts)
  const [gross, setGross] = useState(false)
  const grossFlaeche = useRef<HTMLDivElement>(null)
  const grossBild = useRef<HTMLImageElement>(null)
  const zoomGross = useZoom(grossFlaeche, grossBild, gross)
  const { zurueck: zoomZurueck } = zoomGross
  useEffect(() => {
    zoomZurueck()
    if (!gross) return
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && setGross(false)
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [gross, zoomZurueck])

  // zusatz: Struktur aus ChemDraw, die zur bisherigen Zeichnung dazukommt
  const oeffnen = async (zusatz: string | null = null) => {
    const eigene = `Laborbuch/${ordner}/Dateien/${dateiStamm}.ket`
    const r = await api.dateiLesen(eigene)
    if (!('fehler' in r)) return setZeichner({ anfang: r.inhalt, stempel: r.stempel, zusatz })
    // ein Schema aus ChemDraw oder einer Übertragung: die Strukturdatei mit gleichem Namen öffnen
    const stamm = schema.replace(/\.[^./]+$/, '')
    for (const endung of schema ? ['.ket', '.cdx', '.cdxml', '.rxn', '.mol'] : []) {
      const q = await api.dateiLesen(`Laborbuch/${ordner}/${stamm}${endung}`)
      if (!('fehler' in q)) return setZeichner({ anfang: q.inhalt, stempel: null, zusatz })
    }
    setZeichner({ anfang: null, stempel: null, zusatz })
  }

  // ChemDraw als Zeichner: ein Klick öffnet die ChemDraw-Datei des Schemas in ChemDraw (eine Zeichnung aus Ketcher
  // kommt als Anfang mit). Jedes Speichern dort (Strg+S) kommt über den Beobachter an: ChemDraw zeichnet das Bild
  // selbst (genau so steht es dann im Eintrag), Indigo liest daraus die Struktur für Tabelle und Stammbaum.
  const [cdDatei, setCdDatei] = useState<string | null>(null)
  const [cdMeldung, setCdMeldung] = useState('')
  const cdGesehen = useRef<string | null>(null)
  const cdGesehenFuer = useRef<string | null>(null) // zu welcher Datei cdGesehen gehört
  const cdLaeuft = useRef(false)
  const aktuell = useRef({ ansatz, quelle, schema, aendern, peptid })
  aktuell.current = { ansatz, quelle, schema, aendern, peptid }
  const ketPfad = `Laborbuch/${ordner}/Dateien/${dateiStamm}.ket`

  // ein anderes Zeichenprogramm bekommt das Schema als Datei in seinem Format; was es dort speichert, öffnet sich hier
  // im Zeichner zum Prüfen und Übernehmen (ein Bild zeichnet nur ChemDraw selbst)
  const [fremdDatei, setFremdDatei] = useState<string | null>(null)
  const fremdGesehen = useRef<string | null>(null)

  const inProgramm = async () => {
    if (!app) return
    setCdMeldung(t('{programm} wird geöffnet …', { programm: app.name }))
    let inhalt: string | null = null
    if (!app.chemdraw || typeof quelle.chemdraw !== 'string') {
      const k = await api.dateiLesen(ketPfad)
      if (!('fehler' in k)) inhalt = await alsFormat(k.inhalt, app.chemdraw ? 'cdx' : (app.format ?? 'rxn')).catch(() => null)
    }
    const r = await api.apps.strukturBearbeiten(app.id, ordner, id, inhalt, feldNr)
    if ('fehler' in r) return setCdMeldung(r.fehler)
    if (r.chemdraw) {
      setCdDatei(r.datei)
      return setCdMeldung(t('In ChemDraw geöffnet. Nach dem Speichern dort (Strg+S) steht das Schema hier.'))
    }
    // ab jetzt zählt nur, was im Programm gespeichert wird
    const q = await api.dateiLesen(`Laborbuch/${ordner}/${r.datei}`)
    fremdGesehen.current = 'fehler' in q ? null : q.stempel.sha256
    setFremdDatei(r.datei)
    setCdMeldung(t('In {programm} geöffnet ({datei}). Nach dem Speichern dort erscheint das Schema hier zum Übernehmen.', { programm: app.name, datei: r.datei.split('/').pop() ?? '' }))
  }

  const ausFremdUebernehmen = async () => {
    if (!fremdDatei) return
    const roh = await api.dateiLesen(`Laborbuch/${ordner}/${fremdDatei}`)
    if ('fehler' in roh || roh.stempel.sha256 === fremdGesehen.current) return
    fremdGesehen.current = roh.stempel.sha256
    const k = await api.dateiLesen(ketPfad)
    setZeichner((z) => ({ anfang: roh.inhalt, stempel: 'fehler' in k ? null : k.stempel, zusatz: null, runde: (z?.runde ?? 0) + 1 }))
    setCdMeldung('')
  }
  useEffect(() => {
    if (!fremdDatei) return
    const weg = api.beiAenderung?.((o) => {
      if (o === ordner) void ausFremdUebernehmen()
    })
    const fokus = () => void ausFremdUebernehmen()
    window.addEventListener('focus', fokus)
    return () => {
      weg?.()
      window.removeEventListener('focus', fokus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fremdDatei, ordner])
  // anderes Programm gewählt: die Datei des vorigen nicht mehr beobachten
  useEffect(() => {
    setFremdDatei(null)
    setCdMeldung('')
  }, [app?.id])

  // Peptid (Wunsch vom 26.10.2026): passt eine vorhandene Zeichnung zur Sequenz, öffnet ChemDraw sie; sonst
  // zeichnet ChemDraw die Sequenz als neue Datei (die alte bleibt liegen) und öffnet sie
  const peptidOeffnen = async () => {
    const pv = aktuell.current.peptid
    if (!pv || !app) return
    const rel = typeof aktuell.current.ansatz.chemdraw === 'string' ? aktuell.current.ansatz.chemdraw : null
    if (rel) {
      if (!pv.smiles) return void inProgramm()
      const s = await api.peptidLesen(ordner, rel)
      if (!('fehler' in s) && pv.passt(s.smiles)) return void inProgramm()
    }
    if (!pv.smiles) return pv.fehlt ? setCdMeldung(pv.fehlt) : void inProgramm()
    setCdMeldung(t('ChemDraw zeichnet die Sequenz …'))
    const r = await api.apps.peptidZeichnen(app.id, ordner, id, pv.smiles)
    if ('fehler' in r) return setCdMeldung(r.fehler)
    setCdDatei(r.datei)
  }
  // beim Umschalten von der Sequenz auf ChemDraw (nicht schon beim Öffnen des Eintrags); jeder Wechsel nur einmal,
  // auch wenn der Kasten nach einem früheren Wechsel neu erscheint (sonst ging ChemDraw doppelt auf)
  const erledigt = useRef(peptid?.wechsel ?? 0)
  useEffect(() => {
    if (!peptid || peptid.wechsel <= erledigt.current || !mitChemDraw) return
    erledigt.current = peptid.wechsel
    void peptidOeffnen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peptid?.wechsel])

  const ausChemDrawUebernehmen = async () => {
    const { quelle: a, schema: sch, aendern: aend, peptid: pv } = aktuell.current
    const rel = cdDatei ?? (typeof a.chemdraw === 'string' ? a.chemdraw : null)
    if (!rel || !aend || cdLaeuft.current) return
    const cdSchluessel = `${ordner}|${rel}`
    // anderer Ansatz oder Eintrag in demselben Kasten: der Merker der vorigen Datei gilt hier nicht
    if (cdGesehenFuer.current !== cdSchluessel) {
      cdGesehenFuer.current = cdSchluessel
      cdGesehen.current = null
    }
    if (cdInArbeit.has(cdSchluessel)) return
    cdLaeuft.current = true
    cdInArbeit.add(cdSchluessel)
    try {
      const roh = await api.dateiLesen(`Laborbuch/${ordner}/${rel}`)
      if ('fehler' in roh || roh.stempel.sha256 === cdGesehen.current) return
      // eine andere Karte (oder diese vor dem Neuzeichnen) hat genau diese Fassung schon übernommen
      if (cdUebernommen.get(cdSchluessel) === roh.stempel.sha256 || cdGemerkt(cdSchluessel) === roh.stempel.sha256) {
        cdGesehen.current = roh.stempel.sha256
        return
      }
      // beim ersten Blick: ist das Bild im Eintrag schon von dieser Fassung (jünger als die ChemDraw-Datei)?
      if (cdGesehen.current === null && rel === a.chemdraw && /\.svg$/i.test(sch)) {
        const b = await api.dateiLesen(`Laborbuch/${ordner}/${sch}`)
        if (!('fehler' in b) && b.stempel.mtimeMs >= roh.stempel.mtimeMs) {
          cdGesehen.current = roh.stempel.sha256
          cdMerke(cdSchluessel, roh.stempel.sha256)
          return
        }
      }
      cdGesehen.current = roh.stempel.sha256
      // ein neues, noch leeres Dokument: nichts zu übernehmen
      if (!roh.base64 && !/<(fragment|n|graphic|t)\b/i.test(roh.inhalt)) return
      const bild = await api.chemdrawBild(ordner, rel)
      if ('fehler' in bild) return setCdMeldung(bild.fehler)
      const { ket, teile } = await schemaAusChemDraw(roh.inhalt)
      const alt = await api.dateiLesen(ketPfad)
      const r = await api.schemaSpeichern(ordner, id, ket, bild.svg, 'fehler' in alt ? null : alt.stempel, feldNr)
      if ('fehler' in r) return setCdMeldung(r.fehler)
      const jetztFeld = aktuell.current.quelle
      // Tabelle und Produkte nur aus dem ersten Feld; im Peptidmodus gar nicht (vorher wurde das Peptid eine Zeile).
      // Ohne Strukturvergleich keine neuen Zeilen, wenn schon Zeilen mit Struktur da sind (sonst doppelte).
      const mitTabelle = !pv && feldNr <= 1
      const jetzt = mitTabelle ? await ansatzVonPlatte(ordner, ap, aktuell.current.ansatz) : aktuell.current.ansatz
      const schluessel = mitTabelle ? await schluesselFuer(jetzt, teile) : new Map<string, string>()
      const mitStruktur = [jetzt.stoffe, jetzt.produkte].some((l) => Array.isArray(l) && (l as Roh[]).some((z) => typeof z?.smiles === 'string' && z.smiles))
      const ohneVergleich = mitTabelle && !schluessel.size && mitStruktur
      const ausSchema = !mitTabelle || ohneVergleich ? [] : aenderungenAusSchema(ap, jetzt, teile, produktBasis, schluessel)
      const aenderungen = [
        ...(aktuell.current.schema !== r.schema ? [{ art: 'setze' as const, pfad: [...zp, 'schema'], wert: r.schema }] : []),
        ...(jetztFeld.chemdraw !== rel ? [{ art: 'setze' as const, pfad: [...zp, 'chemdraw'], wert: rel }] : []),
        ...ausSchema
      ]
      if (aenderungen.length) aend(aenderungen, `${ansatzName} › ${t('Reaktionsschema aus ChemDraw')}`)
      // Peptid: die Struktur, wie ChemDraw sie sieht, zurück in die Sequenz
      if (pv) {
        const s = await api.peptidLesen(ordner, rel)
        if ('fehler' in s) setCdMeldung(t('Sequenz nicht aus ChemDraw gelesen: {fehler}', { fehler: s.fehler }))
        else pv.beiStruktur(s.smiles)
      }
      setVersion((v) => v + 1)
      cdMerke(cdSchluessel, roh.stempel.sha256)
      // übernommen: das Bild zeigt es, ein Hinweis ist nicht nötig (Rückmeldung)
      setCdMeldung(ohneVergleich ? t('Schema übernommen. Die Tabelle ist nicht ergänzt, weil der Strukturvergleich gerade nicht ging; bitte Stoffe und Produkte prüfen.') : '')
    } catch (e) {
      setCdMeldung(t('Aus ChemDraw nicht übernommen: {fehler}', { fehler: e instanceof Error ? e.message : String(e) }))
    } finally {
      cdLaeuft.current = false
      cdInArbeit.delete(cdSchluessel)
    }
  }

  // Speichern in ChemDraw kommt über den Beobachter an, zur Sicherheit auch beim Zurückkommen ins Fenster und beim
  // Öffnen des Eintrags (falls in ChemDraw gespeichert wurde, während ein anderer Eintrag offen war)
  const cdAktiv = mitChemDraw && (!!cdDatei || typeof quelle.chemdraw === 'string')
  useEffect(() => {
    if (!cdAktiv) return
    void ausChemDrawUebernehmen()
    const weg = api.beiAenderung?.((o) => {
      if (o === ordner) void ausChemDrawUebernehmen()
    })
    const fokus = () => void ausChemDrawUebernehmen()
    window.addEventListener('focus', fokus)
    return () => {
      weg?.()
      window.removeEventListener('focus', fokus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cdAktiv, cdDatei, ordner, id])

  // Eine ChemDraw-Zeichnung (Feld chemdraw) verliert im Molekülzeichner ihre Anordnung, und sein Speichern ersetzt sie
  // (Rückmeldungen vom 27. und 28.10.2026): dort erst fragen, statt gleich zu öffnen
  const chemdrawZeichnung = typeof quelle.chemdraw === 'string' && /\.cdx(ml)?$/i.test(quelle.chemdraw)
  const [ketcherFrage, setKetcherFrage] = useState(false)
  const bearbeiten = () => {
    if (extern) return peptid && mitChemDraw ? void peptidOeffnen() : void inProgramm()
    if (chemdrawZeichnung && !ketcherFrage) return setKetcherFrage(true)
    setKetcherFrage(false)
    void oeffnen()
  }

  // Strg+V mit einer Struktur aus ChemDraw, während kein Eingabefeld aktiv ist: Zeichner mit der Struktur öffnen
  useEffect(() => {
    if (!aendern || zeichner || extern) return
    const beimEinfuegen = (e: ClipboardEvent) => {
      if (schreibtGerade() || e.clipboardData?.getData('text/plain')) return
      api.chemdrawLesen().then((r) => {
        if (!('fehler' in r)) void oeffnen(r.base64)
      })
    }
    document.addEventListener('paste', beimEinfuegen)
    return () => document.removeEventListener('paste', beimEinfuegen)
  })

  const uebernehmen = async (e: ZeichnerErgebnis): Promise<string | null> => {
    if (!aendern || !zeichner) return null
    if (e.leer) {
      if (schema) aendern([{ art: 'entferne', pfad: [...zp, 'schema'] }], `${ansatzName} › ${t('Reaktionsschema entfernt')}`)
      return null
    }
    const r = await api.schemaSpeichern(ordner, id, e.ket, e.svg, zeichner.stempel, feldNr)
    if ('fehler' in r) return r.fehler
    const chemdrawVorher = typeof quelle.chemdraw === 'string' ? quelle.chemdraw : null
    const aenderungen = [
      ...(schema !== r.schema ? [{ art: 'setze' as const, pfad: [...zp, 'schema'], wert: r.schema }] : []),
      ...(e.chemdraw && e.chemdraw !== chemdrawVorher ? [{ art: 'setze' as const, pfad: [...zp, 'chemdraw'], wert: e.chemdraw }] : []),
      ...(e.chemdraw === null && chemdrawVorher ? [{ art: 'entferne' as const, pfad: [...zp, 'chemdraw'] }] : []),
      ...(feldNr > 1 ? [] : aenderungenAusSchema(ap, ansatz, e.teile, produktBasis, await schluesselFuer(ansatz, e.teile)))
    ]
    if (aenderungen.length) aendern(aenderungen, `${ansatzName} › ${t('Reaktionsschema')}`)
    setVersion((v) => v + 1)
    return null
  }

  const wahl = aendern && id && ort === 'struktur' && feldNr === 1 ? <ProgrammWahl orte={['struktur']} className="schema-wahl" titel={t('Zeichnen mit')} /> : null

  return (
    <>
      {bild ? (
        <div
          className={'schema' + (aendern ? ' kann-bearbeiten' : '')}
          onClick={aendern ? bearbeiten : undefined}
          title={
            !aendern
              ? undefined
              : extern
                ? t('In {programm} bearbeiten', { programm: app.name })
                : t('Im Molekülzeichner bearbeiten; aus ChemDraw einfügen · Strg+V')
          }
        >
          {wahl}
          {marke}
          {ecke}
          <button
            type="button"
            className="schema-lupe"
            title={t('Reaktion groß ansehen')}
            aria-label={t('Reaktion groß ansehen')}
            onClick={(e) => {
              e.stopPropagation()
              setGross(true)
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5M11 8v6M8 11h6" />
            </svg>
          </button>
          <img src={bild} alt={t('Reaktionsschema {ansatz}', { ansatz: ansatzName })} />
          {gross && (
            <div
              ref={grossFlaeche}
              className={'schema-gross' + (zoomGross.z.k > 1 ? ' gezoomt' : '')}
              role="dialog"
              aria-label={t('Reaktionsschema {ansatz}, groß', { ansatz: ansatzName })}
              title={t('Mausrad: zoomen · Ziehen: verschieben')}
              {...zoomGross.ereignisse}
              onClick={(e) => {
                e.stopPropagation()
                if (!zoomGross.gezogen()) setGross(false)
              }}
            >
              <img ref={grossBild} src={bild} alt={t('Reaktionsschema {ansatz}', { ansatz: ansatzName })} style={zoomGross.stil} draggable={false} />
            </div>
          )}
        </div>
      ) : (
        aendern && (
          <div className="schema-leer-huelle">
            <button type="button" className="schema-leer" onClick={bearbeiten} title={extern ? t('In {programm} zeichnen', { programm: app.name }) : t('Oder aus ChemDraw einfügen · Strg+V')}>
              {!schema
                ? extern
                  ? t('Reaktion in {programm} zeichnen', { programm: app.name })
                  : t('Reaktion zeichnen')
                : strukturDatei
                  ? t('Schema aus {datei} öffnen und mit „Übernehmen“ als Bild speichern', { datei: schema.split('/').pop() ?? '' })
                  : t('Schema-Bild fehlt. Klicken, um es neu zu zeichnen')}
            </button>
            {wahl}
            {marke}
            {ecke}
          </div>
        )
      )}
      {extern && cdMeldung && (
        <p className="schema-meldung" role="status">
          {cdMeldung}
        </p>
      )}
      {ketcherFrage && !extern && (
        <div className="reiter-frage" role="alertdialog" aria-label={t('ChemDraw-Zeichnung')}>
          <p title={t('Liest ChemDraw nur grob; Speichern ersetzt die ChemDraw-Verknüpfung')}>
            {t('ChemDraw-Zeichnung: Im Molekülzeichner geht die Anordnung verloren. Zum Bearbeiten oben rechts ChemDraw wählen.')}
          </p>
          <div>
            <button type="button" className="knopf zweit" onClick={() => setKetcherFrage(false)} autoFocus>
              {t('Abbrechen')}
            </button>
            <button type="button" className="knopf zweit" onClick={bearbeiten}>
              {t('Trotzdem im Molekülzeichner')}
            </button>
          </div>
        </div>
      )}
      {zeichner && (
        <EigeneWurzel>
          <Suspense
            fallback={
              <div className="zeichner">
                <div className="zeichner-kopf">{t('Molekülzeichner wird geladen …')}</div>
              </div>
            }
          >
            <Molekuelzeichner key={zeichner.runde ?? 0} titel={t('Reaktionsschema {ansatz}', { ansatz: ansatzName })} anfang={zeichner.anfang} zusatz={zeichner.zusatz} uebernehmen={uebernehmen} schliessen={() => setZeichner(null)} />
          </Suspense>
        </EigeneWurzel>
      )}
    </>
  )
}

// Weitere Zeichenfelder unter dem Schema (Wunsch vom 28.10.2026: eine andere Art, Varianten oder Stufen zu
// zeigen). Im Ansatz: schemata: [{ schema, chemdraw, marke }]; das erste Feld bleibt schema und chemdraw des Ansatzes,
// sein Kreis heißt schema_marke. Unten links im Feld: „+“ legt ein leeres Feld darunter an, das Kopiersymbol eine Kopie
// mit eigenen Dateien, ✕ nimmt ein weiteres Feld weg (die Dateien bleiben liegen). Der Kreis (A, B … oder 1, 2 …) ist
// freiwillig und wird am Kreissymbol gewählt.
// zuerst A–E und 1–5; „…“ zeigt mehr, bis 20 (Wunsch vom 28.10.2026: manche Versuche haben mehr als vier Ansätze)
const BUCHSTABEN = 'ABCDEFGHIJKLMNOPQRST'.split('')
const ZAHLEN = Array.from({ length: 20 }, (_x, i) => String(i + 1))
const KURZ = 5
function naechsteMarke(m: string): string {
  for (const reihe of [BUCHSTABEN, ZAHLEN]) {
    const i = reihe.indexOf(m)
    if (i >= 0) return reihe[i + 1] ?? ''
  }
  return ''
}

// nur: nur dieses Zeichenfeld (Tabelle mit Beschreibung, dort steht jedes Feld als eigenes, verschiebbares Teil)
function SchemaFelder(props: { ordner: string; ansatz: Roh; ap: Pfad; produktBasis: string; ansatzName: string; aendern: Aendern | null; nur?: number }) {
  const { ordner, ansatz, ap, ansatzName, aendern: a, nur, ...bereich } = props
  const [markenWahl, setMarkenWahl] = useState<number | null>(null)
  const [mehrMarken, setMehrMarken] = useState(false)
  const [meldung, setMeldung] = useState('')
  const weitere = Array.isArray(ansatz.schemata) ? (ansatz.schemata as Roh[]) : []
  const felder = [
    { nr: 1, daten: ansatz, pfad: ap, markeFeld: 'schema_marke' },
    ...weitere.map((d, i) => ({ nr: i + 2, daten: d && typeof d === 'object' ? d : {}, pfad: [...ap, 'schemata', i] as Pfad, markeFeld: 'marke' }))
  ]
  const id = String(ansatz.id ?? '')
  const markeVon = (d: Roh, feldName: string) => text(d[feldName])

  const neu = async (von: (typeof felder)[number] | null) => {
    if (!a) return
    setMeldung('')
    const nr = felder.length + 1
    const vorher = markeVon(felder[felder.length - 1].daten, felder[felder.length - 1].markeFeld)
    const wert: Roh = vorher && naechsteMarke(vorher) ? { marke: naechsteMarke(vorher) } : {}
    // auch ein leeres Feld fragt den Hauptprozess: der räumt Reste eines früher entfernten Felds unter diesem Namen weg
    const q = von?.daten ?? {}
    const r = await api.schemaFeldKopieren(ordner, id, nr, von && typeof q.schema === 'string' ? q.schema : undefined, von && typeof q.chemdraw === 'string' ? q.chemdraw : undefined)
    if ('fehler' in r) return setMeldung(r.fehler)
    if (von) Object.assign(wert, r)
    a([{ art: 'haengeAn', pfad: [...ap, 'schemata'], wert }], `${ansatzName} › ${von ? t('Zeichenfeld {n} als Kopie', { n: nr }) : t('Zeichenfeld {n}', { n: nr })}`)
  }

  const setzeMarke = (f: (typeof felder)[number], m: string) => {
    if (!a) return
    setMarkenWahl(null)
    const pfad = [...f.pfad, f.markeFeld]
    a([m ? { art: 'setze', pfad, wert: m } : { art: 'entferne', pfad }], `${ansatzName} › ${t('Kreis am Zeichenfeld {n}', { n: f.nr })}`)
  }

  return (
    <>
      {felder.map((f, i) => {
        if (nur !== undefined && f.nr !== nur) return null
        const marke = markeVon(f.daten, f.markeFeld)
        const ecke = a ? (
          <span className="schema-ecke" onClick={(e) => e.stopPropagation()}>
            {i === felder.length - 1 && (
              <>
                <button type="button" onClick={() => void neu(null)} title={t('Weiteres Zeichenfeld hinzufügen')} aria-label={t('Weiteres Zeichenfeld')}>
                  +
                </button>
                <button type="button" onClick={() => void neu(f)} title={t('Zeichenfeld kopieren')} aria-label={t('Zeichenfeld kopieren')}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="12" height="12" rx="2" />
                    <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                  </svg>
                </button>
              </>
            )}
            <button
              type="button"
              className={marke ? 'an' : ''}
              onClick={() => {
                // ist schon ein Kreis jenseits von E bzw. 5 gesetzt, gleich alle zeigen
                setMehrMarken(Math.max(BUCHSTABEN.indexOf(marke), ZAHLEN.indexOf(marke)) >= KURZ)
                setMarkenWahl(markenWahl === i ? null : i)
              }}
              title={t('Kreis am Rahmen: A, B … oder 1, 2 …')}
              aria-label={t('Kreis am Rahmen')}
            >
              ◯
            </button>
            {f.nr > 1 && (
              <button
                type="button"
                onClick={() => a([{ art: 'entferne', pfad: f.pfad }, ...aufbauOhneSchema(ansatz, ap, f.nr)], `${ansatzName} › ${t('Zeichenfeld {n} entfernt', { n: f.nr })}`)}
                title={t('Zeichenfeld entfernen')}
                aria-label={t('Zeichenfeld entfernen')}
              >
                ✕
              </button>
            )}
            {markenWahl === i && (
              <span className="schema-marken" role="listbox" aria-label={t('Kreis am Rahmen')}>
                {[BUCHSTABEN, ZAHLEN].map((reihe, k) => (
                  <span key={k} className="schema-marken-reihe">
                    {(mehrMarken ? reihe : reihe.slice(0, KURZ)).map((m) => (
                      <button key={m} type="button" role="option" aria-selected={m === marke} className={m === marke ? 'an' : ''} onClick={() => setzeMarke(f, m)}>
                        {m}
                      </button>
                    ))}
                  </span>
                ))}
                <span className="schema-marken-reihe">
                  <button type="button" className="mehr" onClick={() => setMehrMarken((x) => !x)} title={mehrMarken ? t('Weniger zeigen') : t('Mehr Buchstaben und Zahlen')} aria-expanded={mehrMarken}>
                    {mehrMarken ? '‹' : '…'}
                  </button>
                  <button type="button" role="option" aria-selected={!marke} onClick={() => setzeMarke(f, '')} title={t('Ohne Kreis')}>
                    –
                  </button>
                </span>
              </span>
            )}
          </span>
        ) : undefined
        return (
          <SchemaBereich
            key={`${ordner}|${text(ansatz.id)}|${f.nr}`}
            {...bereich}
            ordner={ordner}
            ansatz={ansatz}
            ap={ap}
            ansatzName={ansatzName}
            aendern={a}
            feld={f.nr > 1 ? { nr: f.nr, daten: f.daten, pfad: f.pfad } : undefined}
            ecke={ecke}
            marke={marke ? <span className="schema-marke variante">{marke}</span> : undefined}
          />
        )
      })}
      {meldung && <p className="schema-meldung">{meldung}</p>}
    </>
  )
}

const ROLLEN: Record<string, string> = {
  edukt: 'Edukt',
  reagenz: 'Reagenz',
  katalysator: 'Katalysator',
  base: 'Base',
  additiv: 'Additiv',
  loesungsmittel: 'Lösungsmittel'
}
const ROLLEN_OPTIONEN: Option[] = Object.entries(ROLLEN).map(([wert, text]) => ({ wert, text }))

const HERKUNFT: Record<string, string> = {
  etikett: 'vom Etikett',
  kataster: 'aus dem Chemikalienkataster',
  rdkit: 'lokal mit RDKit berechnet',
  ketcher: 'lokal mit dem Molekülzeichner berechnet',
  literatur: 'aus der Literatur',
  claude: 'von Claude, bestätigt',
  stoffliste: 'aus der Stoffliste der App (Molmasse aus der Summenformel, Dichte vom Datenblatt)',
  eintrag: 'aus einem früheren eigenen Eintrag'
}

// Einheit, in der ein Feld eingetragen ist
const EINHEIT_VON_FELD: Record<string, string> = {
  menge_mg: 'mg',
  menge_g: 'g',
  volumen_uL: 'µL',
  volumen_mL: 'mL',
  stoffmenge_umol: 'µmol',
  stoffmenge_mmol: 'mmol',
  stoffmenge_mol: 'mol',
  ausbeute_mg: 'mg',
  ausbeute_g: 'g'
}
// Zehnerpotenz je Einheit, zum Umrechnen innerhalb einer Größe
const POTENZ: Record<string, number> = { mg: 0, g: 3, µL: 0, mL: 3, µmol: 0, mmol: 3, mol: 6 }

// Einheiten der Spalten m, V und n. Von selbst passend zu den Werten (siehe autoEinheit), oben im Spaltenkopf auch
// fest wählbar (pro Rechner gemerkt). Eingetippt wird in der Einheit der Spalte und so gespeichert (menge_g usw.);
// faktor rechnet die intern gerechneten mg, µL, mmol um.
const SPALTEN = {
  m: { titel: 'Masse', einheiten: ['mg', 'g'], felder: ['menge_mg', 'menge_g'], produkt: ['ausbeute_mg', 'ausbeute_g'], faktor: [1, 0.001] },
  v: { titel: 'Volumen', einheiten: ['µL', 'mL'], felder: ['volumen_uL', 'volumen_mL'], produkt: [], faktor: [1, 0.001] },
  n: { titel: 'Stoffmenge', einheiten: ['µmol', 'mmol', 'mol'], felder: ['stoffmenge_umol', 'stoffmenge_mmol', 'stoffmenge_mol'], produkt: [], faktor: [1000, 1, 0.001] }
} as const
type Spalte = keyof typeof SPALTEN
type Einheiten = Record<Spalte, number> // Index in SPALTEN[x].einheiten
const EINHEITEN_SPEICHER = 'laborbuch.einheiten.v2' // nur fest gewählte; ohne Eintrag: von selbst

function gemerkteEinheiten(): Partial<Einheiten> {
  const fest: Partial<Einheiten> = {}
  try {
    const g = JSON.parse(localStorage.getItem(EINHEITEN_SPEICHER) ?? '{}') as Record<string, unknown>
    for (const k of Object.keys(SPALTEN) as Spalte[]) {
      const i = (SPALTEN[k].einheiten as readonly string[]).indexOf(String(g[k]))
      if (i >= 0) fest[k] = i
    }
  } catch {
    /* alles von selbst */
  }
  return fest
}

// Einheiten je Stufe (Wunsch vom 02.11.2026: in Stufe 2 waren 2,8 mg als 0,0028 g zu sehen). Ohne eigene Wahl
// richtet sich jede Stufe nach ihren eigenen Werten; in der Zeile „Stufe n“ lässt sich die Einheit fest wählen, auch
// „automatisch“ (dann gilt für diese Stufe auch eine oben fest gewählte Einheit nicht). Pro Rechner gemerkt, je Eintrag,
// Ansatz und Stufe.
const STUFEN_SPEICHER = 'laborbuch.stufenEinheiten.v1'
type StufenWahl = Partial<Record<Spalte, string>> // Einheit oder 'auto'
function gemerkteStufen(): Record<string, StufenWahl> {
  try {
    const g = JSON.parse(localStorage.getItem(STUFEN_SPEICHER) ?? '{}')
    return g && typeof g === 'object' ? (g as Record<string, StufenWahl>) : {}
  } catch {
    return {}
  }
}

// Eingeklappte Stufen (Wunsch vom 23.11.2026: „Besteht eine Tabelle aus mehreren Stufen, sollte man die Stufen auch
// ein/ausklappen können“): die Kopfzeile bleibt, die Zeilen der Stufe verschwinden, in der Stoff- und in der
// Produkttabelle. Pro Rechner gemerkt, je Eintrag, Ansatz und Stufe (wie die Einheiten); im Eintrag steht nichts davon.
const STUFEN_ZU_SPEICHER = 'laborbuch.stufenZu.v1'
function gemerkteZu(): Record<string, true> {
  try {
    const g = JSON.parse(localStorage.getItem(STUFEN_ZU_SPEICHER) ?? '{}')
    return g && typeof g === 'object' ? (g as Record<string, true>) : {}
  } catch {
    return {}
  }
}

// Einheit von selbst (passendeEinheit): Schwellen in der internen Einheit, ab der die nächste Einheit gilt
const autoEinheit = (spalte: Spalte, werte: (number | null | undefined)[]) => passendeEinheit(werte, spalte === 'n' ? [1, 1000] : [1000])

// Wert für das Eingabefeld einer Spalte: steht er in einer anderen Einheit, umgerechnet (nur das Komma wandert)
function wertInSpalte(zeile: Roh, felder: readonly string[], feld: string): { wert: string; da: string } {
  const da = felder.find((f) => text(zeile[f]) !== '')
  if (!da) return { wert: '', da: feld }
  if (da === feld) return { wert: text(zeile[da]), da }
  const n = POTENZ[EINHEIT_VON_FELD[da]] - POTENZ[EINHEIT_VON_FELD[feld]]
  return { wert: verschiebeKomma(zeile[da], n) ?? text(zeile[da]), da }
}

// wahl: Einheit, die gilt; fest: von Hand gewählt (sonst von selbst). setze(-1) heißt wieder von selbst.
function EinheitWahl({ spalte, wahl, fest, setze }: { spalte: Spalte; wahl: number; fest: boolean; setze: (i: number) => void }) {
  const s = SPALTEN[spalte]
  return (
    <select
      className="einheit-wahl"
      value={wahl}
      onChange={(e) => setze(Number(e.target.value))}
      aria-label={t('Einheit für {spalte}', { spalte: t(s.titel) })}
      title={fest ? t('{spalte}: Einheit fest gewählt', { spalte: t(s.titel) }) : t('{spalte}: Einheit passt sich den Werten an', { spalte: t(s.titel) })}
    >
      {s.einheiten.map((e, i) => (
        <option key={e} value={i}>
          {e}
        </option>
      ))}
      <option value={-1}>{fest ? t('automatisch') : `✓ ${t('automatisch')}`}</option>
    </select>
  )
}

// Zeichen in der Tabelle, unter den Hinweisen (09.11.2026 deutlicher: vorher „Kursiv: berechnet. Dreieck am Wert:
// Rechnung weicht ab. Kreis: Bezugssubstanz.“)
function Erklaerung() {
  return (
    <p className="hinweise-legende">
      {t('Zeichen in der Tabelle:')} <i>{t('kursiv')}</i> {t('= von der App berechnet; Dreieck am Wert = die Rechnung ergibt etwas anderes als eingetragen; gefüllter Kreis = Bezugssubstanz (1 Äq.).')}
    </p>
  )
}

function liste(v: unknown): Roh[] {
  return Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : []
}

function text(v: unknown): string {
  return v === undefined || v === null ? '' : String(v)
}

// Buchstabe einer Variante (Screening: gleiche Grundmischung, je Variante eigene Zeilen und Produkte)
const variante = (z: Roh) => text(z.variante)

// Name und Kurztext einer Variante (varianten im Ansatz, z. B. aus einem früheren eigenen Ansatz): „Name · Kurztext“
function variantenText(ansatz: Roh, v: string): string {
  const info = ansatz.varianten && typeof ansatz.varianten === 'object' ? (ansatz.varianten as Record<string, unknown>)[v] : null
  if (!info || typeof info !== 'object') return ''
  const i = info as Roh
  return [text(i.name), text(i.titel)].filter(Boolean).join(' · ')
}

function VarianteMarke({ v }: { v: string }) {
  return (
    <span className="variante" title={t('Parallelreaktion {v}', { v })} aria-label={t('Parallelreaktion {v}', { v })}>
      {v}
    </span>
  )
}

function herkunftRoh(zeile: Roh, feld: string): unknown {
  const h = zeile.herkunft
  return h && typeof h === 'object' ? (h as Roh)[feld] : undefined
}

function herkunftVon(zeile: Roh, feld: string): string | undefined {
  const h = zeile.herkunft
  if (!h || typeof h !== 'object') return undefined
  const q = (h as Roh)[feld]
  return q === undefined ? undefined : HERKUNFT[String(q)] ? t(HERKUNFT[String(q)]) : String(q)
}

function abweichungText(g: Groesse, faktor: number, einheit: string): string {
  const anders = g.feld ? EINHEIT_VON_FELD[g.feld] : undefined
  return t('eingetragen {wert}, die Rechnung ergibt {rechnung}', { wert: `${zahlAnzeige(g.text)}${anders ? ' ' + anders : ''}`, rechnung: `${rund((g.berechnet ?? 0) * faktor)} ${einheit}` })
}

// faktor rechnet von der internen Einheit (mg, µL, mmol) in die Einheit der Spalte um
function Wert({ g, faktor = 1, einheit, nach = '' }: { g: Groesse | null; faktor?: number; einheit: string; nach?: string }) {
  if (!g) return null
  if (g.quelle === 'berechnet') {
    return (
      <span className="ber">
        {rund(g.zahl * faktor)}
        {nach}
      </span>
    )
  }
  // eingetragen in einer anderen Einheit als die Spalte: in die Einheit der Spalte umgerechnet, nur das Komma
  // wandert (nichts gerundet); wie es eingetragen ist, steht beim Darüberfahren. Geht das nicht, so wie es dasteht.
  const eigene = g.feld ? EINHEIT_VON_FELD[g.feld] : undefined
  const anders = eigene && eigene !== einheit ? eigene : undefined
  const umgerechnet = anders && POTENZ[anders] !== undefined && POTENZ[einheit] !== undefined ? verschiebeKomma(g.text, POTENZ[anders] - POTENZ[einheit]) : null
  return (
    <>
      {umgerechnet !== null ? <span title={t('eingetragen als {wert}', { wert: `${zahlAnzeige(g.text)} ${anders}` })}>{zahlAnzeige(umgerechnet)}</span> : zahlAnzeige(g.text)}
      {anders && umgerechnet === null ? ' ' + anders : nach}
      {g.berechnet !== undefined && (
        <Tipp className="abw-zeichen" inhalt={abweichungText(g, faktor, einheit)}>
          <svg width="11" height="11" viewBox="0 0 24 24" role="img" aria-label={t('Rechnung weicht ab')}>
            <path d="M12 3.5 2.5 20h19z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M12 10v4.2M12 17.2v.1" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </Tipp>
      )}
    </>
  )
}

// Name des Reiters: eigener Name (Feld name) oder "Ansatz A"
export function ansatzTitel(a: Roh, i: number): string {
  return text(a.name) || t('Ansatz {id}', { id: text(a.id) || i + 1 })
}

// frei heißt auch: keine Produkt-ID nr-Buchstabe, z. B. Varianten eines Screenings (Prüfung vom 08.11.2026)
function naechsterBuchstabe(felder: Roh, ansaetze: Roh[]): string {
  return freierAnsatzBuchstabe(felder) ?? String(ansaetze.length + 1)
}

// im offenen Feld eine Nachkommastelle mehr als in der Tabelle
function platzhalter(g: Groesse | null, faktor = 1): string | undefined {
  return g && g.quelle === 'berechnet' ? rundGenauer(g.zahl * faktor) : undefined
}

// teile: welche Bausteine des Eintrags hier stehen (shared/bausteine.ts; Vorgabe beide). Die Produkte gehören seit
// 07.11.2026 zur Stofftabelle (vorher ein eigener Baustein „Produkte“). stufen: Tabelle mit Beschreibung (09.11.2026),
// je Stufe Tabelle, Text und Produkte als eigene Teile, frei verschiebbar wie die Zeichenfelder.
// ablegen: Fotos in den Text einer Stufe (wie in der Beschreibung)
// Karten der Reaktion für die Eintragsansicht, die sie zwischen die übrigen Module legt (Rückmeldung vom 09.11.2026, Video:
// die Stoppuhr ließ sich nicht zwischen Reaktion und Stöchiometrie schieben): teile in ihrer Folge, je Teil Titel und
// Inhalt, kopf über der ersten Karte (Reiter der Ansätze, ⓘ), leiste unter der letzten (+ Stufe usw.)
// hinweise: ⓘ mit Hinweisen und Widersprüchen zur Stöchiometrie, steht seit 09.11.2026 im Kopf des Eintrags (Rückmeldung: „Das
// Informationszeichen eher irgendwo, wos nicht so sehr stört, z.B. in den Header und den Gap zum Header verkleinern“)
// ansatzSpalte: Spalte „Ansatz“ im Kopf, wenn es mehrere Ansätze gibt (sonst steht bei den Symbolen ein Knopf zum Anlegen)
// ansatzReiter: Reiter der Ansätze unter dem Banner (seit 18.11.2026, statt ansatzSpalte im Kopf)
export type ReaktionsKarten = { teile: string[]; titel: (k: string) => string; inhalt: (k: string) => ReactNode; kopf: ReactNode; leiste: ReactNode; hinweise: ReactNode; ansatzSpalte: ReactNode; ansatzReiter: ReactNode }

export function StoechiometrieV2({
  felder,
  nr,
  ordner,
  aendern,
  teile,
  ablegen,
  herausnehmen,
  alsKarten,
  ansatzLoeschen,
  kopfOrte
}: {
  felder: Roh
  nr: string
  ordner: string
  aendern: Aendern | null
  teile?: { schema?: boolean; stoffe?: boolean; stufen?: boolean; stufenkarte?: boolean; peptidplan?: boolean; peptidprodukt?: boolean }
  // Peptidsynthese im Kasten (seit 13.11.2026): ⓘ, „+ Ansatz“ und die Spalte Ansatz in den Kopf des Eintrags wie bei
  // den Synthesen; die Reiter gibt es dann nicht mehr
  kopfOrte?: { hinweis: HTMLElement | null; ansatz: HTMLElement | null; reiter?: HTMLElement | null } | null
  ablegen?: ((datei: File) => Promise<string | null>) | null
  // ✕ an den Karten „Reaktion“ und „Stöchiometrie“: Baustein aus dem Eintrag nehmen (EintragAnsicht)
  herausnehmen?: ((b: Baustein) => void) | null
  // gesetzt: statt selbst zu zeichnen die Karten an die Eintragsansicht geben (nicht bei der Peptidsynthese)
  alsKarten?: ((r: ReaktionsKarten) => ReactNode) | null
  // Rückfrage zum Löschen eines Ansatzes öffnen (AnsatzLoeschen.tsx, seit 10.11.2026); fehlt sie, gibt es kein Löschen
  ansatzLoeschen?: ((ansatzId: string) => void) | null
}) {
  const zeigSchema = teile?.schema !== false
  const stufenAnsicht = (teile?.stufen === true || teile?.stufenkarte === true) && felder.synthese !== 'peptid'
  // Tabelle mit Beschreibung: der Text jeder Stufe als eigene Karte; Stufenkarte: Tabelle, Text und Produkte in einer
  const textGetrennt = stufenAnsicht && teile?.stufenkarte !== true
  const zeigStoffe = teile?.stoffe !== false || stufenAnsicht
  const zeigProdukte = zeigStoffe
  const ansaetze = liste(felder.ansaetze)
  // gewählter Ansatz, gemeinsam mit Kopf und Seitenleiste (ansatzWahl.ts)
  const [gewaehlt, setGewaehlt] = useAnsatzWahl(ordner)
  const [ansatzMenue, setAnsatzMenue] = useState(false)
  const ansatzMenueRef = useRef<HTMLSpanElement | null>(null)
  // Symbol „weiteren Ansatz anlegen“ im Kopf: seit 10.11.2026 immer da, mit eigenem Menü (Rückmeldung vom 09.11.2026: „man
  // kann keine weiteren Ansätze nach dem ersten hinzufügen“; das Symbol verschwand mit dem zweiten Ansatz)
  const [plusMenue, setPlusMenue] = useState(false)
  const plusRef = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    if (!ansatzMenue && !plusMenue) return
    const klick = (e: MouseEvent) => {
      if (!ansatzMenueRef.current?.contains(e.target as Node)) setAnsatzMenue(false)
      if (!plusRef.current?.contains(e.target as Node)) setPlusMenue(false)
    }
    const taste = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAnsatzMenue(false)
      setPlusMenue(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [ansatzMenue, plusMenue])
  const [neueZeile, setNeueZeile] = useState<{ wo: 'stoffe' | 'produkte'; index: number } | null>(null)
  const [teilWeg, setTeilWeg] = useState<string | null>(null) // Rückfrage zum ✕ an einer Karte
  // „+ Stufe“ unter den Karten: kleine Wahl „nur Tabelle“ oder „mit Beschreibung“ (Ort des Knopfs)
  const [stufeWahl, setStufeWahl] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!stufeWahl) return
    const zu = (e: Event) => {
      if (e.type === 'mousedown' && (e.target as HTMLElement | null)?.closest?.('.stufe-wahl, [aria-haspopup="menu"]')) return
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return
      setStufeWahl(null)
    }
    window.addEventListener('mousedown', zu)
    window.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    window.addEventListener('scroll', zu, true)
    return () => {
      window.removeEventListener('mousedown', zu)
      window.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
      window.removeEventListener('scroll', zu, true)
    }
  }, [stufeWahl])
  const [, neuZeichnen] = useState(0) // nach dem Ein- oder Ausklappen einer Karte
  const [umbenennen, setUmbenennen] = useState<number | null>(null)
  const umbenennenAbbruch = useRef(false)
  // „umbenennen“ aus dem Rechtsklick in der Seitenleiste (Seitenleiste.tsx, Wunsch vom 23.11.2026)
  const ansaetzeRef = useRef(ansaetze)
  ansaetzeRef.current = ansaetze
  useEffect(() => {
    const auf = (ev: Event) => {
      const d = (ev as CustomEvent<{ ordner?: string; id?: string }>).detail
      if (!aendern || !d || d.ordner !== ordner) return
      const i = ansaetzeRef.current.findIndex((x) => text(x.id) === d.id)
      if (i < 0) return
      setGewaehlt(i)
      setUmbenennen(i)
    }
    window.addEventListener('ansatz-umbenennen', auf)
    return () => window.removeEventListener('ansatz-umbenennen', auf)
  }, [ordner, aendern, setGewaehlt])
  const [festeEinheiten, setFesteEinheiten] = useState(gemerkteEinheiten)
  const [stufenWahl, setStufenWahl] = useState(gemerkteStufen)
  const [stufenZu, setStufenZu] = useState(gemerkteZu)
  // Stift im Stufenkopf (Rückmeldung vom 08.11.2026: „nimm die „+“ oben in den Tabellen raus, aber ersetze es mit so einem
  // Bleistiftzeichen … dann kriegt man temporär eine Leiste unten mit allen anderen Symbolen, die sonst nur in der
  // untersten Tabelle gezeigt werden“): welche Stufe gerade ihre Symbolleiste zeigt; die letzte Stufe hat sie immer
  // unter der Tabelle
  const [stufeOffenRoh, setStufeOffen] = useState<{ wo: 'stoffe' | 'produkte'; n: number; ansatz: number } | null>(null)
  const stoffListe = useStoffe()
  const waehleEinheit = (spalte: Spalte) => (i: number) =>
    setFesteEinheiten((e) => {
      const neu = { ...e }
      if (i < 0) delete neu[spalte]
      else neu[spalte] = i
      try {
        localStorage.setItem(EINHEITEN_SPEICHER, JSON.stringify(Object.fromEntries((Object.entries(neu) as [Spalte, number][]).map(([k, v]) => [k, SPALTEN[k].einheiten[v]]))))
      } catch {
        /* nur nicht gemerkt */
      }
      return neu
    })
  const index = Math.min(gewaehlt, Math.max(0, ansaetze.length - 1))
  const ansatz = ansaetze[index] as Roh | undefined
  // Peptidsynthese: statt Schema und Stofftabelle der Peptidteil (Sequenz, Bedingungen, Einwaage, Produkt)
  const peptidModus = felder.synthese === 'peptid'
  const stoffe = liste(ansatz?.stoffe)
  const produkte = liste(ansatz?.produkte)
  // Produkt-ID, die in einem anderen Ansatz dieses Eintrags auch vorkommt (rot); im selben Ansatz ist dieselbe ID seit
  // 07.11.2026 gewollt (weitere Produkte bekommen nur die Nummer, Wunsch)
  const doppelt = (p: Roh) => {
    const id = text(p.id).toUpperCase()
    return !!id && ansaetze.filter((x, j) => j !== index && liste(x.produkte).some((q) => text(q.id).toUpperCase() === id)).length > 0
  }

  // Eine neue Zeile öffnet ihren Namen zum Eintippen, sobald sie gespeichert ist
  const anzahl = neueZeile?.wo === 'stoffe' ? stoffe.length : produkte.length
  useEffect(() => {
    if (neueZeile && anzahl > neueZeile.index) setNeueZeile(null)
  }, [neueZeile, anzahl])

  const kopf = (warnungen: string[], hinweise: string[]) => (
    <div className="panel-kopf">
      <h2 id="h-reaktion">{felder.synthese === 'peptid' ? t('Peptidsynthese') : !zeigSchema ? t('Stöchiometrie') : !zeigStoffe ? t('Reaktion') : t('Reaktion und Stöchiometrie')}</h2>
      {!(felder.synthese === 'peptid' && kopfOrte) && <Hinweise warnungen={warnungen} hinweise={hinweise} info={<Erklaerung />} />}
    </div>
  )

  const befundeAlle = pruefeEintrag(felder)
  const peptidModusOhneAnsatz = felder.synthese === 'peptid'
  if (!ansatz) {
    const k = kopf(
      befundeAlle.filter((b) => b.art === 'fehler').map((b) => b.meldung),
      befundeAlle.filter((b) => b.art === 'hinweis').map((b) => b.meldung)
    )
    return alsKarten && !peptidModusOhneAnsatz ? (
      <>
        {alsKarten({
          teile: [],
          titel: () => '',
          inhalt: () => null,
          kopf: null,
          leiste: null,
          ansatzSpalte: null,
          ansatzReiter: null,
          hinweise: <Hinweise warnungen={befundeAlle.filter((b) => b.art === 'fehler').map((b) => b.meldung)} hinweise={befundeAlle.filter((b) => b.art === 'hinweis').map((b) => b.meldung)} info={<Erklaerung />} titel={t('Stöchiometrie')} />
        })}
      </>
    ) : (
      k
    )
  }

  const ap: Pfad = ['ansaetze', index]
  const r = rechneAnsatz(ansatz)
  const a = aendern
  const setze = (pfad: Pfad, wert: unknown, was: string) => a?.([setzeOderEntferne(pfad, wert), ...ohneHerkunft(felder, pfad)], was)
  const ansatzName = ansatzTitel(ansatz, index)

  // Widersprüche: Formatfehler und Werte, bei denen die Rechnung etwas anderes ergibt. Hinweise: was fehlt.
  const befunde = befundeAlle.filter((x) => x.pfad[0] !== 'ansaetze' || x.pfad.length === 1 || x.pfad[1] === index)
  const warnungen = [
    ...befunde.filter((b) => b.art === 'fehler').map((b) => b.meldung),
    ...r.zeilen.flatMap((z) => {
      const name = z.name || t('Zeile {n}', { n: z.index + 1 })
      const paare: [Groesse | null, number, string, string][] = [
        [z.aequiv, 1, t('Äq.'), t('Äq.')],
        [z.mg, 1, 'mg', t('Masse')],
        [z.uL, 1, 'µL', t('Volumen')],
        [z.mmol, 1000, 'µmol', t('Stoffmenge')]
      ]
      return paare.filter(([g]) => g?.berechnet !== undefined).map(([g, f, e, was]) => `${name}, ${was}: ${abweichungText(g!, f, e)}`)
    }),
    ...r.produkte.filter((p) => p.ausbeute_prozent?.berechnet !== undefined).map((p) => `${p.id}, ${t('Ausbeute')}: ${abweichungText(p.ausbeute_prozent!, 1, '%')}`)
  ]
  const hinweise = [
    ...r.hinweise,
    ...befunde.filter((b) => b.art === 'hinweis').map((b) => b.meldung),
    ...r.zeilen.flatMap((z) => z.hinweise.map((m) => `${z.name || t('Zeile {n}', { n: z.index + 1 })}: ${m}`))
  ]

  // eine Bezugssubstanz je Stufe: nur die bisherige derselben Stufe gibt ihren Punkt ab. Ein zweiter Klick auf den vollen
  // Punkt nimmt ihn wieder weg (Rückmeldung vom 12.11.2026 mit Video: „Man kann die Bezugssubstanzen nicht mehr rausnehmen“)
  const setzeBezug = (i: number) => {
    if (!a) return
    if (stoffe[i]?.bezug === true) {
      a([{ art: 'entferne', pfad: [...ap, 'stoffe', i, 'bezug'] }], `${ansatzName} › ${t('Bezugssubstanz')}`)
      return
    }
    const andere = stoffe.flatMap((s, j) => (j !== i && s.bezug === true && stufeVon(s) === stufeVon(stoffe[i]) && variante(s) === variante(stoffe[i]) ? [{ art: 'entferne' as const, pfad: [...ap, 'stoffe', j, 'bezug'] }] : []))
    a([...andere, { art: 'setze', pfad: [...ap, 'stoffe', i, 'bezug'], wert: true }], `${ansatzName} › ${t('Bezugssubstanz')}`)
  }

  const neuerAnsatz = () => {
    if (!a) return
    const id = naechsterBuchstabe(felder, ansaetze)
    const ids = idsFuerZweitenAnsatz(felder)
    // tragen alle Ansätze eine eigene Nummer nach einem Muster, setzt der neue es fort (ST201_1, ST201_2 → ST201_3)
    const nummer = naechsteAnsatzNummer(felder)
    const produktId = nummer ?? `${nr}-${id}`
    // im Peptidmodus mit den Bedingungen des gewählten Ansatzes und leerer Sequenz; die abgehakten Schritte und die
    // Claude-Markierungen gehören zum alten Ansatz
    const neu = peptidModus
      ? {
          id,
          nummer,
          peptid: {
            ...VORGABEN,
            ...(ansatz?.peptid && typeof ansatz.peptid === 'object' ? (ansatz.peptid as Roh) : {}),
            sequenz: '',
            bausteine: undefined,
            doppelt: undefined,
            bedingungen: undefined,
            checkliste: undefined,
            herkunft: undefined
          },
          produkte: [{ id: produktId }]
        }
      : { id, nummer, stoffe: [], produkte: [{ id: produktId }] }
    a(
      [...(ids?.aenderungen ?? []), { art: 'haengeAn', pfad: ['ansaetze'], wert: JSON.parse(JSON.stringify(neu)) }],
      t('Ansatz {id} angelegt', { id }) + (ids ? ` ${t('(Produkt {alt} heißt jetzt {neu})', { alt: ids.alt, neu: ids.neu })}` : '')
    )
    setGewaehlt(ansaetze.length)
  }

  // Kopie des gewählten Ansatzes als neuer Reiter; meist ändert man danach nur eine Sache
  const ansatzKopieren = () => {
    if (!a) return
    const id = naechsterBuchstabe(felder, ansaetze)
    const ids = idsFuerZweitenAnsatz(felder)
    a(
      [...(ids?.aenderungen ?? []), { art: 'haengeAn', pfad: ['ansaetze'], wert: kopiereAnsatz(ansatz, nr, id, { alt: ansatzNummer(felder, index, nr), neu: naechsteAnsatzNummer(felder) }) }],
      t('Ansatz {id} als Kopie von {von} angelegt', { id, von: ansatzName }) + (ids ? ` ${t('(Produkt {alt} heißt jetzt {neu})', { alt: ids.alt, neu: ids.neu })}` : '')
    )
    setGewaehlt(ansaetze.length)
  }

  // Ein Ansatz lässt sich entfernen, solange noch ein anderer bleibt. Seit 10.11.2026 immer über die Rückfrage der
  // Eintragsansicht (AnsatzLoeschen.tsx): mit dem Ansatz gehen seine Beschreibung und seine Bilder in den Papierkorb.
  const ansatzWeg = (i: number) => ansatzLoeschen?.(text(ansaetze[i]?.id))
  const kannWeg = !!a && !!ansatzLoeschen && ansaetze.length > 1

  // Reiter bearbeiten (Stift, Doppelklick oder F2): Name (Feld name; leer oder "Ansatz A" heißt wieder Standard) und
  // der Text dahinter (Feld titel) an einer Stelle (Wunsch vom 26.10.2026; das Feld darunter fiel weg). Die
  // Kennung (A, B …) bleibt, an ihr hängen Produkt-IDs und Schemadateien.
  const ansatzBearbeiten = (i: number, wertName: string, wertText: string) => {
    if (!a) return
    const standard = t('Ansatz {id}', { id: text(ansaetze[i].id) || i + 1 })
    const neuName = wertName && wertName !== standard ? wertName : undefined
    const neuText = wertText || undefined
    const ae: Aenderung[] = []
    if (neuName !== (text(ansaetze[i].name) || undefined)) ae.push(setzeOderEntferne(['ansaetze', i, 'name'], neuName))
    if (neuText !== (text(ansaetze[i].titel) || undefined)) ae.push(setzeOderEntferne(['ansaetze', i, 'titel'], neuText))
    if (ae.length) a(ae, `${ansatzTitel(ansaetze[i], i)} › ${ae.length === 2 ? t('Name und Text') : neuName !== (text(ansaetze[i].name) || undefined) ? t('umbenannt in {name}', { name: neuName ?? standard }) : t('Text')}`)
  }

  // Stoff aus den Vorschlägen: Name wie in der Liste gezeigt; Molmasse, Dichte und CAS nur, wo noch nichts steht
  // (eingetragene Werte überschreibt die App nie). Bei einer neuen Zeile passt sie die Rolle an (z. B. Base).
  const stoffWaehlen = (i: number, schluessel: string) => {
    if (!a) return
    const trenn = schluessel.lastIndexOf('|')
    const v = stoffListe.find((x) => x.schluessel === schluessel.slice(0, trenn))
    const name = schluessel.slice(trenn + 1)
    if (!v) return
    const z = stoffe[i]
    const sp: Pfad = [...ap, 'stoffe', i]
    const herkunft = v.quelle === 'kataster' ? 'kataster' : v.quelle === 'eintrag' ? 'eintrag' : 'stoffliste'
    const ae: Aenderung[] = [{ art: 'setze', pfad: [...sp, 'name'], wert: name }]
    if (!text(z.mw) && v.mw) ae.push({ art: 'setze', pfad: [...sp, 'mw'], wert: v.mw }, { art: 'setze', pfad: [...sp, 'herkunft', 'mw'], wert: herkunft })
    if (!text(z.dichte) && v.dichte) ae.push({ art: 'setze', pfad: [...sp, 'dichte'], wert: v.dichte }, { art: 'setze', pfad: [...sp, 'herkunft', 'dichte'], wert: v.quelle === 'eintrag' ? 'eintrag' : 'stoffliste' })
    if (!text(z.cas) && v.cas) ae.push({ art: 'setze', pfad: [...sp, 'cas'], wert: v.cas })
    if (v.rolle && !text(z.name) && z.bezug !== true && z.rolle !== v.rolle) ae.push({ art: 'setze', pfad: [...sp, 'rolle'], wert: v.rolle })
    a(ae, `${ansatzName} › ${name}${v.ort ? ` (${t('Kataster: {ort}', { ort: v.ort })})` : ''}`)
  }

  // Stufen (stufe: 2, 3 …) für spätere Schritte im selben Ansatz; ohne Feld ist es Stufe 1
  const stufeVon = (s: Roh) => (typeof s.stufe === 'number' && s.stufe >= 1 ? Math.floor(s.stufe) : 1)
  const letzteStufe = stoffe.length ? Math.max(...stoffe.map(stufeVon)) : 1
  // offene Symbolleiste nur im Ansatz, in dem der Stift gedrückt wurde (Prüfung vom 08.11.2026)
  const stufeOffen = stufeOffenRoh && stufeOffenRoh.ansatz === index ? stufeOffenRoh : null
  // „+ Produkt“ unter der Tabelle legt in dieser Stufe an; sie braucht keinen Stift
  const hoechsteProduktStufe = Math.max(1, letzteStufe, ...produkte.map(stufeVon))
  const mitStufen = new Set(stoffe.map(stufeVon)).size > 1
  const reihenfolge = stoffe.map((_s, i) => i).sort((x, y) => stufeVon(stoffe[x]) - stufeVon(stoffe[y]) || x - y)
  // Produkte ebenso (Wunsch vom 28.10.2026): stufe 2, 3 … für Produkte späterer Schritte, nach Stufen getrennt,
  // sobald es Produkte aus mehr als einer Stufe gibt
  const produktReihenfolge = produkte.map((_p, i) => i).sort((x, y) => stufeVon(produkte[x]) - stufeVon(produkte[y]) || x - y)
  const produktStufen = new Set(produkte.map(stufeVon)).size > 1
  const hoechsteStufe = Math.max(letzteStufe, ...produkte.map(stufeVon))

  // Einheiten einer Stufe (stufe null: Tabelle ohne Stufen, alle Zeilen): eigene Wahl der Stufe, sonst oben fest
  // gewählt, sonst passend zu den Werten dieser Stufe
  const stufenSchluessel = (stufe: number) => `${ordner}|${text(ansatz.id) || index}|${stufe}`
  const istZu = (stufe: number) => stufenZu[stufenSchluessel(stufe)] === true
  const klappeStufe = (stufe: number) =>
    setStufenZu((alt) => {
      const k = stufenSchluessel(stufe)
      const neu = { ...alt }
      if (neu[k]) delete neu[k]
      else neu[k] = true
      try {
        localStorage.setItem(STUFEN_ZU_SPEICHER, JSON.stringify(neu))
      } catch {
        /* nur bis zum Neustart */
      }
      return neu
    })
  const einheitenFuer = (stufe: number | null) => {
    const zeilen = r.zeilen.filter((_z, i) => stufe === null || stufeVon(stoffe[i]) === stufe)
    const prod = r.produkte.filter((_p, i) => stufe === null || stufeVon(produkte[i]) === stufe)
    const wahl = stufe === null ? {} : (stufenWahl[stufenSchluessel(stufe)] ?? {})
    const werte: Record<Spalte, (number | null | undefined)[]> = {
      m: [...zeilen.map((z) => z.mg?.zahl), ...prod.map((x) => (x.ausbeute_mg ?? x.theoretisch_mg)?.zahl)],
      v: zeilen.map((z) => z.uL?.zahl),
      n: [...zeilen.map((z) => z.mmol?.zahl), ...prod.map((x) => x.ausbeute_mmol?.zahl)]
    }
    const e = {} as Einheiten
    const fest = {} as Record<Spalte, boolean>
    for (const k of Object.keys(SPALTEN) as Spalte[]) {
      const eigen = wahl[k] === undefined ? -2 : wahl[k] === 'auto' ? -1 : (SPALTEN[k].einheiten as readonly string[]).indexOf(wahl[k]!)
      e[k] = eigen >= 0 ? eigen : eigen === -2 && festeEinheiten[k] !== undefined ? festeEinheiten[k]! : autoEinheit(k, werte[k])
      fest[k] = eigen >= 0 || (eigen === -2 && festeEinheiten[k] !== undefined)
    }
    return { e, fest, em: SPALTEN.m.einheiten[e.m], ev: SPALTEN.v.einheiten[e.v], en: SPALTEN.n.einheiten[e.n], fm: SPALTEN.m.faktor[e.m], fv: SPALTEN.v.faktor[e.v], fn: SPALTEN.n.faktor[e.n] }
  }
  const waehleStufenEinheit = (stufe: number, spalte: Spalte) => (i: number) =>
    setStufenWahl((alt) => {
      const k = stufenSchluessel(stufe)
      const neu = { ...alt, [k]: { ...(alt[k] ?? {}), [spalte]: i < 0 ? 'auto' : SPALTEN[spalte].einheiten[i] } }
      try {
        localStorage.setItem(STUFEN_SPEICHER, JSON.stringify(neu))
      } catch {
        /* nur bis zum Neustart */
      }
      return neu
    })
  // Auswahl der Einheit: oben für die ganze Tabelle, in der Zeile „Stufe n“ für diese Stufe
  const wahlFuer = (spalte: Spalte, stufe: number | null) => {
    const E = einheitenFuer(stufe)
    return <EinheitWahl spalte={spalte} wahl={E.e[spalte]} fest={E.fest[spalte]} setze={stufe === null ? waehleEinheit(spalte) : waehleStufenEinheit(stufe, spalte)} />
  }
  // Überschrift einer Stufe: eigener Name oder „Stufe n“; ein Klick benennt sie um (leer: wieder „Stufe n“)
  const stufenTitel = (n: number) => stufenName(ansatz, n) ?? t('Stufe {n}', { n })
  const stufenKopfText = (n: number) => (
    <Bearbeitbar
      className="stufe-name"
      wert={stufenName(ansatz, n) ?? ''}
      anzeige={stufenTitel(n)}
      label={t('Name von Stufe {n}', { n })}
      platzhalter={t('Stufe {n}', { n })}
      speichern={
        a &&
        ((w: string) => {
          const alt = ansatz.stufennamen && typeof ansatz.stufennamen === 'object' ? (ansatz.stufennamen as Roh) : {}
          const neu: Roh = { ...alt }
          if (w.trim()) neu[String(n)] = w.trim()
          else delete neu[String(n)]
          a([setzeOderEntferne([...ap, 'stufennamen'], Object.keys(neu).length ? neu : undefined)], `${ansatzName} › ${t('Name von Stufe {n}', { n })}`)
        })
      }
    />
  )
  // ✕ in der Kopfzeile einer Stufe (Wunsch vom 05.11.2026): die ganze Stufe weg, die späteren rücken vor; die
  // hier gemerkten Einheiten der Stufen rücken mit
  const ganzeStufeEntfernen = (n: number) => {
    if (!a) return
    a(stufeEntfernen(ansatz, ap, n), `${ansatzName} › ${t('{stufe} entfernt', { stufe: stufenTitel(n) })}`)
    setStufeOffen(null)
    setStufenWahl((alt) => {
      const vorn = stufenSchluessel(0).slice(0, -1)
      const neu: Record<string, StufenWahl> = {}
      for (const [k, v] of Object.entries(alt)) {
        const s = k.startsWith(vorn) ? Number(k.slice(vorn.length)) : NaN
        if (!Number.isInteger(s) || s < n) neu[k] = v
        else if (s > n) neu[vorn + (s - 1)] = v
      }
      try {
        localStorage.setItem(STUFEN_SPEICHER, JSON.stringify(neu))
      } catch {
        /* nur bis zum Neustart */
      }
      return neu
    })
  }
  // Produkte ohne eigene Stufen gehören alle zu einer; deren Einheiten gelten dann für die Produkttabelle
  const produktStufe = produktStufen || !mitStufen || !produkte.length ? null : stufeVon(produkte[0])

  // eine neue Zeile kommt in die letzte Stufe; neueStufe beginnt eine weitere, deren erste Zeile ihr Edukt und ihre
  // Bezugssubstanz ist (meist das Produkt der Stufe davor), damit Äquivalente und Ausbeute der Stufe dazu rechnen.
  // Mit dem „+“ in der Kopfzeile einer Stufe kommt die Zeile in diese Stufe (Wunsch vom 05.11.2026: ein Stoff
  // in Stufe 2, wenn es schon Stufe 3 gibt); die Tabelle ordnet nach Stufen, sie steht also dort.
  const neuerStoff = (neueStufe = false, inStufe?: number) => {
    if (!a) return
    const stufe = neueStufe ? letzteStufe + 1 : (inStufe ?? letzteStufe)
    const wert = !stoffe.length ? { name: '', rolle: 'edukt', bezug: true } : neueStufe ? { name: '', rolle: 'edukt', bezug: true, stufe } : { name: '', rolle: 'reagenz', ...(stufe > 1 ? { stufe } : {}) }
    a([{ art: 'haengeAn', pfad: [...ap, 'stoffe'], wert }], `${ansatzName} › ${neueStufe ? t('Stufe {n}', { n: stufe }) : t('neue Zeile')}`)
    setNeueZeile({ wo: 'stoffe', index: stoffe.length })
  }

  // neue Stufe gleich nach Stufe n (aus der Symbolleiste einer Stufe); die gemerkten Einheiten der späteren Stufen
  // rücken mit
  const stufeDanach = (n: number) => {
    if (!a) return
    a(stufeEinfuegen(ansatz, ap, n), `${ansatzName} › ${t('Stufe {n}', { n: n + 1 })}`)
    setNeueZeile({ wo: 'stoffe', index: stoffe.length })
    setStufenWahl((alt) => {
      const vorn = stufenSchluessel(0).slice(0, -1)
      const neu: Record<string, StufenWahl> = {}
      for (const [k, v] of Object.entries(alt)) {
        const s = k.startsWith(vorn) ? Number(k.slice(vorn.length)) : NaN
        neu[Number.isInteger(s) && s > n ? vorn + (s + 1) : k] = v
      }
      try {
        localStorage.setItem(STUFEN_SPEICHER, JSON.stringify(neu))
      } catch {
        /* nur bis zum Neustart */
      }
      return neu
    })
  }

  // Screening: eine weitere Variante (Buchstabe A, B, …) mit eigener Zeile; die Zeilen ohne Buchstaben sind die
  // Grundmischung. Ohne Produkt (Rückmeldung vom 02.11.2026: für eine Testreaktion unnötig); das kommt mit
  // „+ Produkt“. In der Stufe der übrigen Varianten, sonst in der letzten (dort wird meist getestet).
  const neueVariante = (inStufe?: number) => {
    if (!a) return
    const vorhanden = new Set([...stoffe, ...produkte].map((z) => text(z.variante)).filter(Boolean))
    const buchstabe = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((x) => !vorhanden.has(x))
    if (!buchstabe) return
    const bisher = stoffe.find((z) => text(z.variante))
    const stufe = inStufe ?? (bisher ? stufeVon(bisher) : letzteStufe)
    a([{ art: 'haengeAn', pfad: [...ap, 'stoffe'], wert: { name: '', rolle: 'reagenz', variante: buchstabe, ...(stufe > 1 ? { stufe } : {}) } }], `${ansatzName} › ${t('Parallelreaktion {v}', { v: buchstabe })}`)
    setNeueZeile({ wo: 'stoffe', index: stoffe.length })
  }

  // Neues Produkt in der letzten Stufe, mit dem „+“ in der Kopfzeile einer Stufe in dieser (Wunsch vom
  // 05.11.2026: ein weiteres Produkt in Stufe 3, wenn es schon Stufe 4 gibt). Gibt es dort Parallelreaktionen ohne
  // Produkt, gehört es zur ersten davon: Buchstabe und ID STxxx-<Buchstabe> wie die Probennamen im Labor (ist die vergeben,
  // STxxx-<Ansatz>-<Buchstabe>)
  const neuesProdukt = (inStufe?: number) => {
    if (!a) return
    const stufe = inStufe ?? Math.max(1, letzteStufe, ...produkte.map(stufeVon))
    const ohneProdukt = [...new Set(stoffe.filter((z) => text(z.variante) && stufeVon(z) === stufe).map((z) => text(z.variante)))]
      .filter((v) => !produkte.some((p) => text(p.variante) === v))
      .sort()
    const buchstabe = ohneProdukt[0]
    const ids = new Set(ansaetze.flatMap((x) => (Array.isArray(x.produkte) ? (x.produkte as Roh[]) : []).map((p) => text(p.id))))
    const id = !buchstabe ? naechsteProduktId(felder, index, nr) : ids.has(`${nr}-${buchstabe}`) ? `${nr}-${text(ansatz.id)}-${buchstabe}` : `${nr}-${buchstabe}`
    const wert = { id, ...(buchstabe ? { variante: buchstabe } : {}), ...(stufe > 1 ? { stufe } : {}) }
    a([{ art: 'haengeAn', pfad: [...ap, 'produkte'], wert }], `${ansatzName} › ${t('neues Produkt')}`)
    setNeueZeile({ wo: 'produkte', index: produkte.length })
  }

  // Reiter nur, wenn es mehr als einen Ansatz gibt oder der eine einen eigenen Namen hat (Wunsch vom
  // 28.10.2026: nichts zeigen, was unnötig wirkt). Einen zweiten Ansatz legt sonst „+ Ansatz“ unter der Tabelle an.
  // Im Peptidmodus standen sie bis 13.11.2026 beim Bearbeiten immer da (Rückmeldung: „Die Tabkarte ‚Ansatz A‘ sollte nicht zu
  // sehen sein, wenn man hier keinen anderen Ansatz hat“); seitdem „+ Ansatz“ und die Wahl im Kopf (kopfOrte)
  const mitReitern = ansaetze.length > 1 || !!text(ansatz.name)

  // Zeilen einer Tabelle verschieben (Rückmeldung vom 09.11.2026: „dass wir die Reihenfolge der Einträge in einer Tabelle auch
  // ändern können? Das einfachste wäre hier wieder drag and drop, weiß nur nicht genau wo wir den Ankerpunkt sehen“):
  // drei Punkte ganz links in der Zeile, erst beim Darüberfahren, wie an den Karten; ziehen innerhalb der Stufe, die
  // anderen Zeilen gleiten zur Seite. Gespeichert wird die neue Folge der Stoffe bzw. Produkte dieser Stufe; die Zeilen
  // nehmen alles mit (Herkunft, Claude-Markierung, Bezug), andere Stufen bleiben, wo sie sind.
  const zeilenGriff = (wo: 'stoffe' | 'produkte', i: number, name: string) => (
    <button
      type="button"
      className="zeilen-griff"
      aria-label={t('{name} verschieben', { name })}
      title={t('{name} verschieben: ziehen', { name })}
      onPointerDown={(e) => zeileZiehen(e, wo, i)}
    >
      <GriffPunkte />
    </button>
  )
  const zeileZiehen = (e: ReactPointerEvent, wo: 'stoffe' | 'produkte', i: number) => {
    if (!a || e.button !== 0) return
    const tr = (e.currentTarget as HTMLElement).closest('tr')
    const koerper = tr?.parentElement
    if (!tr || !koerper) return
    const merkmal = wo === 'stoffe' ? 'data-zeile' : 'data-produkt'
    const liste = wo === 'stoffe' ? stoffe : produkte
    const zeilen = [...koerper.querySelectorAll<HTMLElement>(`tr[${merkmal}][data-stufe="${stufeVon(liste[i])}"]`)]
    const pos = zeilen.indexOf(tr)
    if (pos < 0 || zeilen.length < 2) return
    e.preventDefault()
    zieheElement(e.clientY, zeilen, pos, (j) => {
      if (j !== pos) {
        // Plätze dieser Stufe im Feld in der Folge der Tabelle; die Zeilen kommen in neuer Folge auf dieselben Plätze
        const plaetze = zeilen.map((z) => Number(z.getAttribute(merkmal)))
        const folge = plaetze.filter((_x, m) => m !== pos)
        folge.splice(j, 0, plaetze[pos])
        const neu = [...liste]
        ;[...plaetze].sort((x, y) => x - y).forEach((platz, m) => (neu[platz] = liste[folge[m]]))
        a([{ art: 'setze', pfad: [...ap, wo], wert: neu }], `${ansatzName} › ${wo === 'stoffe' ? t('Reihenfolge der Stoffe') : t('Reihenfolge der Produkte')}`)
      }
      requestAnimationFrame(() => ziehenZurueck(zeilen))
    })
  }

  // Tabelle der Stoffe; nur: nur die Zeilen dieser Stufe (Karte einer Stufe in der Tabelle mit Beschreibung), dann wie
  // eine Tabelle ohne Stufen: Einheiten oben im Kopf (die dieser Stufe), Name und ✕ der Stufe im Titel der Karte
  const stoffTabelle = (nur: number | null) => {
    const folge = nur === null ? reihenfolge : reihenfolge.filter((i) => stufeVon(stoffe[i]) === nur)
    // eigene Mischung: Variante mit eigener Bezugssubstanz und mehr als einer Zeile in ihrer Stufe; eine einzelne Zeile
    // bekommt keine eigene Kopfzeile (Rückmeldung vom 12.11.2026: sonst „splittet es immer so komisch auf in 2 Zeilen“)
    const zeilenJe = new Map<string, number>()
    for (const x of stoffe) if (variante(x)) zeilenJe.set(`${stufeVon(x)}|${variante(x)}`, (zeilenJe.get(`${stufeVon(x)}|${variante(x)}`) ?? 0) + 1)
    const eigeneVarianten = new Set(stoffe.filter((x) => x.bezug === true && variante(x) && (zeilenJe.get(`${stufeVon(x)}|${variante(x)}`) ?? 0) > 1).map(variante))
    const inStufen = nur === null && mitStufen
    return (
          <div className={'tabelle-rahmen' + (inStufen ? ' in-stufen' : '')}>
            {/* Entwurf B (Rückmeldung vom 11.11.2026 im Nebengespräch: „B Ausgang genau so wie du es dargestellt hast“): Gruppen
                „Stoff“ und „Menge“ über dem Kopf, Stoff-Spalten grau hinterlegt, ohne Spalte Rolle (steht klein unter dem
                Namen), was abgewogen oder abgemessen wird als Marke in der Projektfarbe, Zahlen mittig */}
            <table className="tabelle stoff-tab">
              <thead>
                <tr className="gruppen-zeile">
                  <th />
                  <th colSpan={4} className="stoff-sp gruppe">
                    {t('Stoff')}
                  </th>
                  <th colSpan={3} className="gruppe">
                    {t('Menge')}
                  </th>
                  {a && <th />}
                </tr>
                <tr>
                  <th>{t('Substanz')}</th>
                  <th className="r stoff-sp">{t('Äq.')}</th>
                  {/* Einheiten wie bei n, m, V: mit Stufen eine Zeile tiefer im Stufenkopf, als fester Text (Rückmeldung vom
                      08.11.2026: „[g/mol] sollte dann ebenfalls eine Zeile weiter unten sitzen, auch wenn man die nicht
                      bearbeiten soll“, „bei der Dichte fehlt auch die Einheit“) */}
                  <th className="r stoff-sp">{inStufen ? 'M' : 'M [g/mol]'}</th>
                  <th className="r stoff-sp" title={t('Dichte der eingesetzten Ware in g/mL')}>
                    {inStufen ? 'ρ' : 'ρ [g/mL]'}
                  </th>
                  <th className="r stoff-sp" title={t('Gehalt in %, z. B. 60 bei NaH in Öl; leer heißt rein')}>
                    {inStufen ? t('Gehalt') : `${t('Gehalt')} [%]`}
                  </th>
                  {/* Stoffmenge vor Masse und Volumen (Wunsch vom 28.10.2026) */}
                  {inStufen ? (
                    <>
                      <th className="r">n</th>
                      <th className="r">m</th>
                      <th className="r">V</th>
                    </>
                  ) : (
                    <>
                      <th className="r">n [{wahlFuer('n', nur)}]</th>
                      <th className="r">m [{wahlFuer('m', nur)}]</th>
                      <th className="r">V [{wahlFuer('v', nur)}]</th>
                    </>
                  )}
                  {a && <th className="aktionen" aria-label={t('Aktionen')} />}
                </tr>
              </thead>
              <tbody>
                {folge.map((i, pos) => {
                  const s = stoffe[i]
                  const stufenKopf = inStufen && (pos === 0 || stufeVon(stoffe[folge[pos - 1]]) !== stufeVon(s))
                  // eingeklappte Stufe: nur ihre Kopfzeile
                  const zu = inStufen && istZu(stufeVon(s))
                  if (zu && !stufenKopf) return null
                  // erste Zeile einer Variante (Screening) in dieser Stufe: Kopfzeile "Varianten"
                  const vorher = pos ? stoffe[folge[pos - 1]] : null
                  // Varianten mit eigener Bezugssubstanz (eigene Mischung, z. B. zusammengeführte Ansätze, seit 10.11.2026):
                  // Kopfzeile vor jeder Variante, mit ihrem Namen und Kurztext aus varianten im Ansatz
                  const eigeneMischung = !!variante(s) && eigeneVarianten.has(variante(s))
                  const variantenKopf = eigeneMischung
                    ? !vorher || variante(vorher) !== variante(s) || stufenKopf
                    : !!variante(s) && (!vorher || !variante(vorher) || stufenKopf)
                  const letzteDerStufe = pos === folge.length - 1 || stufeVon(stoffe[folge[pos + 1]]) !== stufeVon(s)
                  // in der Tabelle mit Beschreibung hat jede Stufe ihre Leiste immer unter ihrer Tabelle (ohne Stift)
                  const leisteHier = !!a && letzteDerStufe && (nur !== null || (inStufen && stufeOffen?.wo === 'stoffe' && stufeOffen.n === stufeVon(s) && stufeVon(s) !== letzteStufe))
                  const z = r.zeilen[i]
                  const { e: einheiten, em, ev, en, fm, fv, fn } = einheitenFuer(inStufen ? stufeVon(s) : nur)
                  const sp: Pfad = [...ap, 'stoffe', i]
                  const name = text(s.name) || t('Zeile {n}', { n: i + 1 })
                  const was = (feld: string) => `${ansatzName} › ${name} › ${feld}`
                  const vorschlag = s.von === 'claude' && s.status === 'vorschlag'
                  const loesungsmittel = z.rolle === 'loesungsmittel'
                  // Felder der gewählten Spalteneinheiten; steht der Wert in einer anderen Einheit, zeigt das
                  // Eingabefeld ihn umgerechnet, gespeichert wird in der Einheit der Spalte
                  const masse = SPALTEN.m.felder[einheiten.m]
                  const volumen = SPALTEN.v.felder[einheiten.v]
                  const stoffmenge = SPALTEN.n.felder[einheiten.n]
                  const mIn = wertInSpalte(s, SPALTEN.m.felder, masse)
                  const vIn = wertInSpalte(s, SPALTEN.v.felder, volumen)
                  const nIn = wertInSpalte(s, SPALTEN.n.felder, stoffmenge)
                  // die Äquivalente sind die Referenz und die Tabelle rechnet mit (trageEin); wer von Hand einträgt,
                  // macht die betroffenen Werte zu seinen, ihre Herkunft fällt weg
                  const zahlSpeichern = (feld: string, label: string) => (w: string) => {
                    const ein = trageEin(ansatz, ap, i, feld, w)
                    const herkunft = [...new Set([feld, ...ein.gesetzt])].flatMap((f) => ohneHerkunft(felder, [...sp, f]))
                    a?.([...ein.aenderungen, ...herkunft], was(label) + (ein.hinweis ? ` (${ein.hinweis})` : ''))
                  }
                  // ein: Wert fürs Eingabefeld und das Feld, in dem er gespeichert ist (vielleicht in einer anderen
                  // Einheit); wer das Feld leert, entfernt dieses
                  const zahlFeld = (feld: string, label: string, anzeige: ReactNode, ph?: string, ein = { wert: text(s[feld]), da: feld }) => (
                    <>
                      <Bearbeitbar
                        art="zahl"
                        wert={ein.wert}
                        label={`${name}, ${label}`}
                        anzeige={anzeige}
                        platzhalter={ph}
                        speichern={a && ((w: string) => zahlSpeichern(w.trim() ? feld : ein.da, label)(w))}
                      />
                      {s.von !== 'claude' && herkunftRoh(s, ein.da) === 'claude' && <ClaudeZeichen klein titel={claudeText(`${label} eingetragen`)} />}
                    </>
                  )
                  return (
                    <Fragment key={i}>
                    {/* eine kleine Lücke vor jeder weiteren Stufe (Wunsch vom 28.10.2026) */}
                    {stufenKopf && pos > 0 && (
                      <tr className="stufe-luecke" aria-hidden="true">
                        <td colSpan={a ? 9 : 8} />
                      </tr>
                    )}
                    {stufenKopf && (
                      <tr className={'stufe-zeile' + (zu ? ' zu' : '')}>
                        <td>
                          <span className="stufe-kopf-inhalt">
                          <StufenKlapp zu={zu} titel={stufenTitel(stufeVon(s))} umschalten={() => klappeStufe(stufeVon(s))} />
                          {stufenKopfText(stufeVon(s))}
                          {zu && <span className="stufe-zu-zahl">{anzahlText(folge.filter((j) => stufeVon(stoffe[j]) === stufeVon(s)).length, 'stoffe')}</span>}
                          {!zu && a && nur === null && stufeVon(s) !== letzteStufe && <StufenStift titel={stufenTitel(stufeVon(s))} offen={stufeOffen?.wo === 'stoffe' && stufeOffen.n === stufeVon(s)} umschalten={() => setStufeOffen((o) => (o?.wo === 'stoffe' && o.n === stufeVon(s) && o.ansatz === index ? null : { wo: 'stoffe', n: stufeVon(s), ansatz: index }))} />}
                          </span>
                        </td>
                        <td className="stoff-sp" />
                        <td className="r stufe-einheit fest stoff-sp">[g/mol]</td>
                        <td className="r stufe-einheit fest stoff-sp">[g/mL]</td>
                        <td className="r stufe-einheit fest stoff-sp">[%]</td>
                        <td className="r stufe-einheit">[{wahlFuer('n', stufeVon(s))}]</td>
                        <td className="r stufe-einheit">[{wahlFuer('m', stufeVon(s))}]</td>
                        <td className="r stufe-einheit">[{wahlFuer('v', stufeVon(s))}]</td>
                        {a && (
                          <td className="aktionen">
                            <EntfernenKnopf label={stufeWegText(stufeVon(s))} entfernen={() => ganzeStufeEntfernen(stufeVon(s))} />
                          </td>
                        )}
                      </tr>
                    )}
                    {!zu && variantenKopf && eigeneMischung && (
                      <tr className="stufe-zeile varianten-zeile">
                        <td colSpan={a ? 9 : 8}>
                          <VarianteMarke v={variante(s)} /> {variantenText(ansatz, variante(s)) || t('Parallelreaktion {v}', { v: variante(s) })}
                        </td>
                      </tr>
                    )}
                    {!zu && variantenKopf && !eigeneMischung && (
                      <tr className="stufe-zeile varianten-zeile">
                        <td colSpan={a ? 9 : 8} title={t('Je Buchstabe eine eigene Reaktion mit der Grundmischung darüber')}>
                          {t('Parallelreaktionen, je eine mit den Mengen darüber')}
                        </td>
                      </tr>
                    )}
                    {!zu && (
                    <tr className={vorschlag ? 'vorschlag' : undefined} data-zeile={i} data-stufe={stufeVon(s)}>
                      <td className={a ? 'mit-zeilengriff' : undefined}>
                        {a && zeilenGriff('stoffe', i, name)}
                        <span className="substanz">
                          {variante(s) && <VarianteMarke v={variante(s)} />}
                          {(a || z.bezug) && (
                            <button
                              type="button"
                              className={'bezug' + (z.bezug ? ' an' : '')}
                              disabled={!a}
                              onClick={() => setzeBezug(i)}
                              aria-pressed={z.bezug}
                              aria-label={z.bezug ? t('{name} ist die Bezugssubstanz', { name }) : t('{name} als Bezugssubstanz (1 Äq.) setzen', { name })}
                              title={z.bezug ? t('Bezugssubstanz (1 Äq.), Klick nimmt sie heraus') : t('Als Bezugssubstanz (1 Äq.) setzen')}
                            />
                          )}
                          {(() => {
                            const feld = (
                              <Bearbeitbar
                                wert={text(s.name)}
                                anzeige={text(s.name) ? <Formel text={text(s.name)} /> : undefined}
                                label={t('Name in {ansatz}, Zeile {n}', { ansatz: ansatzName, n: i + 1 })}
                                platzhalter={t('Name')}
                                startOffen={neueZeile?.wo === 'stoffe' && neueZeile.index === i && !text(s.name)}
                                speichern={a && ((w) => a([{ art: 'setze', pfad: [...sp, 'name'], wert: w }], was(t('Name'))))}
                                vorschlaege={(eingabe) =>
                                  sucheStoffe(eingabe, stoffListe).map((v) => {
                                    const n = passenderName(eingabe, v)
                                    // gefunden über den englischen Namen, oder die Oberfläche ist englisch: den englischen Namen dazu
                                    const en = englischerName(eingabe, v) ?? (sprache() === 'en' ? v.en?.[0] : undefined)
                                    return {
                                      schluessel: `${v.schluessel}|${n}`,
                                      text: n,
                                      zusatz: [en ?? '', n !== v.name ? v.name : '', v.nr ? (v.anzahl && v.anzahl > 1 ? t('aus {nr} und {n} weiteren', { nr: v.nr, n: v.anzahl - 1 }) : t('aus {nr}', { nr: v.nr })) : '', v.mw ? `${zahlenImText(String(v.mw))} g/mol` : '', v.dichte ? `${zahlenImText(String(v.dichte))} g/mL` : ''].filter(Boolean).join(' · '),
                                      marke: v.ort ? ortKurz(v.ort) : undefined
                                    }
                                  })
                                }
                                waehle={(k) => stoffWaehlen(i, k)}
                              />
                            )
                            return hatStoffInfo(text(s.name), text(s.cas), text(s.mw), stoffListe) ? (
                              <Tipp className="stoff-tipp" verzoegerung={450} ohneFokus inhalt={<StoffInfo name={text(s.name)} cas={text(s.cas)} mw={text(s.mw)} stoffe={stoffListe} />}>
                                {feld}
                              </Tipp>
                            ) : (
                              feld
                            )
                          })()}
                        </span>
                        {vorschlag && <span className="marke marke-claude">{t('Vorschlag von Claude')}</span>}
                        {s.von === 'claude' && !vorschlag && <ClaudeZeichen titel={claudeText('Zeile eingetragen', s.datum)} />}
                        {s.von !== 'claude' && herkunftRoh(s, 'name') === 'claude' && <ClaudeZeichen klein titel={claudeText('Name eingetragen')} />}
                        {text(s.quelle) && <span className="klein"> {t('aus {quelle}', { quelle: text(s.quelle) })}</span>}
                        {/* Rolle klein unter dem Namen, eingerückt bis hinter den Bezugskreis (Entwurf B) */}
                        <div className="rolle-unter" style={{ paddingLeft: (variante(s) ? 24 : 0) + (a || z.bezug ? 15 : 0) }}>
                          <Bearbeitbar
                            art="auswahl"
                            optionen={ROLLEN_OPTIONEN.map((o) => ({ ...o, text: t(o.text) }))}
                            wert={z.rolle}
                            anzeige={ROLLEN[z.rolle] ? t(ROLLEN[z.rolle]) : z.rolle || undefined}
                            label={t('{name}, Rolle', { name })}
                            speichern={a && ((w) => setze([...sp, 'rolle'], w, was(t('Rolle'))))}
                          />
                        </div>
                      </td>
                      <td className="r stoff-sp" title={herkunftVon(s, loesungsmittel ? 'konz_M' : 'aequiv')}>
                        {loesungsmittel
                          ? zahlFeld('konz_M', t('Konzentration in M'), <Wert g={z.konz_M} einheit="M" nach=" M" />, platzhalter(z.konz_M))
                          : zahlFeld('aequiv', t('Äq.'), <Wert g={z.aequiv} einheit={t('Äq.')} />, platzhalter(z.aequiv))}
                      </td>
                      <td className="r stoff-sp" title={herkunftVon(s, 'mw')}>
                        {zahlFeld('mw', t('Molmasse in g/mol'), undefined)}
                      </td>
                      <td className="r stoff-sp" title={herkunftVon(s, 'dichte')}>
                        {!loesungsmittel && zahlFeld('dichte', t('Dichte in g/mL'), undefined)}
                      </td>
                      <td className="r stoff-sp" title={herkunftVon(s, 'gehalt_prozent')}>
                        {!loesungsmittel && zahlFeld('gehalt_prozent', t('Gehalt in %'), text(s.gehalt_prozent) ? `${text(s.gehalt_prozent)} %` : undefined)}
                      </td>
                      <td className="r" title={herkunftVon(s, nIn.da)}>
                        {loesungsmittel ? (
                          <Wert g={z.mmol} faktor={fn} einheit={en} />
                        ) : (
                          zahlFeld(stoffmenge, t('Stoffmenge in {einheit}', { einheit: en }), <Wert g={z.mmol} faktor={fn} einheit={en} />, platzhalter(z.mmol, fn), nIn)
                        )}
                      </td>
                      <td className={'r' + (auszuwiegen(s, z) === 'mg' ? ' auswiegen' : '')} title={herkunftVon(s, mIn.da)}>
                        {zahlFeld(masse, t('Masse in {einheit}', { einheit: em }), <Wert g={z.mg} faktor={fm} einheit={em} />, platzhalter(z.mg, fm), mIn)}
                      </td>
                      <td className={'r' + (auszuwiegen(s, z) === 'uL' ? ' auswiegen' : '')} title={herkunftVon(s, vIn.da)}>
                        {zahlFeld(volumen, t('Volumen in {einheit}', { einheit: ev }), <Wert g={z.uL} faktor={fv} einheit={ev} />, platzhalter(z.uL, fv), vIn)}
                      </td>
                      {a && (
                        <td className="aktionen">
                          {vorschlag ? (
                            <>
                              <button type="button" onClick={() => a([{ art: 'setze', pfad: [...sp, 'status'], wert: 'uebernommen' }], was(t('Vorschlag übernommen')))}>
                                {t('Übernehmen')}
                              </button>
                              <button type="button" onClick={() => a([{ art: 'entferne', pfad: sp }], was(t('Vorschlag verworfen')))}>
                                {t('Verwerfen')}
                              </button>
                            </>
                          ) : (
                            <EntfernenKnopf label={t('Zeile {name}', { name })} entfernen={() => a([{ art: 'entferne', pfad: sp }], was(t('entfernt')))} />
                          )}
                        </td>
                      )}
                    </tr>
                    )}
                    {!zu && leisteHier && (
                      <tr className="stufe-leiste">
                        <td colSpan={9}>
                          <button type="button" className="knopf-symbol" onClick={() => neuerStoff(false, stufeVon(s))} title={t('Stoff in {stufe}', { stufe: stufenTitel(stufeVon(s)) })} aria-label={t('Stoff in {stufe}', { stufe: stufenTitel(stufeVon(s)) })}>
                            <Linien groesse={13}>{TABELLE_SYMBOL.stoff}</Linien>
                          </button>
                          <button type="button" className="knopf-symbol" onClick={() => neueVariante(stufeVon(s))} title={t('Parallelreaktion in {stufe}', { stufe: stufenTitel(stufeVon(s)) })} aria-label={t('Parallelreaktion in {stufe}', { stufe: stufenTitel(stufeVon(s)) })}>
                            <Linien groesse={13}>{TABELLE_SYMBOL.parallel}</Linien>
                          </button>
                          <button type="button" className="knopf-symbol" onClick={() => stufeDanach(stufeVon(s))} title={t('Neue Stufe nach {stufe}', { stufe: stufenTitel(stufeVon(s)) })} aria-label={t('Neue Stufe nach {stufe}', { stufe: stufenTitel(stufeVon(s)) })}>
                            <Linien groesse={13}>{TABELLE_SYMBOL.stufe}</Linien>
                          </button>
                          {!mitReitern && nur === null && (
                            <button type="button" className="knopf-symbol" onClick={ansatzKopieren} title={t('+ Ansatz')} aria-label={t('+ Ansatz')}>
                              <Linien groesse={13}>{TABELLE_SYMBOL.ansatz}</Linien>
                            </button>
                          )}
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
    )
  }

  // ✕ einer Stufe: was dabei weggeht
  const stufeWegText = (n: number) =>
    stufenText(ansatz, n).trim() ? t('{stufe} mit Stoffen, Produkten und Text', { stufe: stufenTitel(n) }) : t('{stufe} mit Stoffen und Produkten', { stufe: stufenTitel(n) })

  // Herkunft „von Claude“ eines Texts (stufentext_2, textfeld_1) fällt weg, sobald [Name] ihn in der App ändert: dann
  // ist es [Name]s Text, und wert_setzen schützt ihn (Auswertung der Chats vom 19.11.2026, Fund A 1)
  const textHerkunftWeg = (schluessel: string): Aenderung[] => {
    const h = ansatz.herkunft
    return h && typeof h === 'object' && !Array.isArray(h) && schluessel in (h as Roh) ? [{ art: 'entferne', pfad: [...ap, 'herkunft', schluessel] }] : []
  }
  // Text einer Stufe speichern: leer entfernt ihn (und das Feld stufentexte, wenn sonst keiner mehr da ist)
  const stufenTextSpeichern = (n: number) =>
    a
      ? (_alt: string, neu: string) => {
          const andere = stufenMitText(ansatz).filter((k) => k !== n)
          const ae: Aenderung = neu.trim()
            ? { art: 'setze', pfad: [...ap, 'stufentexte', String(n)], wert: neu }
            : { art: 'entferne', pfad: andere.length ? [...ap, 'stufentexte', String(n)] : [...ap, 'stufentexte'] }
          a([ae, ...textHerkunftWeg(`stufentext_${n}`)], `${ansatzName} › ${t('Text zu {stufe}', { stufe: stufenTitel(n) })}`)
        }
      : null

  // Stufen ohne Feld für die Beschreibung (Wunsch vom 18.11.2026: „die Möglichkeit, nur Stofftabelle oder Stofftabelle mit
  // Beschreibung … man kann also auch 4 Stofftabellen haben und am Ende ein Modul für die Beschreibung“). Im Ansatz unter
  // stufenohnetext: { "2": true }; eine Stufe mit Text zeigt ihn immer.
  const ohneTextFeld = (n: number) => {
    const o = ansatz.stufenohnetext
    return !!o && typeof o === 'object' && !Array.isArray(o) && !!(o as Roh)[String(n)]
  }
  const zeigtText = (n: number) => !!stufenText(ansatz, n).trim() || (!!a && !ohneTextFeld(n))
  const setzeOhneText = (n: number, ohne: boolean): Aenderung[] => {
    const o = ansatz.stufenohnetext
    const alt = o && typeof o === 'object' && !Array.isArray(o) ? (o as Roh) : {}
    if (ohne) return alt[String(n)] ? [] : [{ art: 'setze', pfad: [...ap, 'stufenohnetext', String(n)], wert: true }]
    if (!alt[String(n)]) return []
    const rest = Object.keys(alt).filter((k) => k !== String(n) && alt[k])
    return [{ art: 'entferne', pfad: rest.length ? [...ap, 'stufenohnetext', String(n)] : [...ap, 'stufenohnetext'] }]
  }
  // Beschreibung einer Stufe weglassen: Text weg (wenn einer da ist) und kein Feld mehr; „+ Beschreibung“ in der Stufe holt es zurück
  const textWeglassen = (n: number) => {
    if (!a) return
    const ae: Aenderung[] = []
    if (stufenText(ansatz, n).trim()) {
      const andere = stufenMitText(ansatz).filter((k) => k !== n)
      ae.push({ art: 'entferne', pfad: andere.length ? [...ap, 'stufentexte', String(n)] : [...ap, 'stufentexte'] }, ...textHerkunftWeg(`stufentext_${n}`))
    }
    ae.push(...setzeOhneText(n, true))
    if (ae.length) a(ae, `${ansatzName} › ${t('Beschreibung von {stufe} weggelassen', { stufe: stufenTitel(n) })}`)
  }
  const textDazu = (n: number) => {
    const ae = setzeOhneText(n, false)
    if (a && ae.length) a(ae, `${ansatzName} › ${t('Beschreibung zu {stufe}', { stufe: stufenTitel(n) })}`)
  }
  // ✕ an der Beschreibung einer Stufe: leer sofort, mit Text nach Rückfrage (zweimal klicken)
  const textWegKnopf = (n: number) =>
    stufenText(ansatz, n).trim() ? (
      <EntfernenKnopf label={t('Beschreibung von {stufe}', { stufe: stufenTitel(n) })} entfernen={() => textWeglassen(n)} symbol={<WegSymbol />} />
    ) : (
      <button type="button" className="weg" onClick={() => textWeglassen(n)} aria-label={t('Beschreibung von {stufe} weglassen', { stufe: stufenTitel(n) })} title={t('Beschreibung weglassen')}>
        <WegSymbol />
      </button>
    )

  // Text einer Stufe wie die Beschreibung (Fotos, Strukturen, Formatierung), nur kleiner; mit überschrift: als Karte
  // in der Tabelle mit Beschreibung (Rückmeldung vom 09.11.2026: „bessere Abgrenzungen“); mitWeg: ✕ zum Weglassen
  // (Stufenkarte)
  const stufenTextFeld = (n: number, ueberschrift = false, mitWeg = false) => {
    const inhalt = stufenText(ansatz, n)
    if (!a && !inhalt.trim()) return null
    return (
      <div className={'stufe-text' + (mitWeg && a ? ' mit-weg' : '')}>
        {ueberschrift && <div className="teil-titel">{t('Beschreibung · {stufe}', { stufe: stufenTitel(n) })}</div>}
        {mitWeg && a && <span className="stufe-text-weg">{textWegKnopf(n)}</span>}
        <BeschreibungsFeld
          key={`${ordner}|${text(ansatz.id) || index}|${n}`}
          text={inhalt}
          ordner={`Laborbuch/${ordner}`}
          speichern={stufenTextSpeichern(n)}
          ablegen={a ? (ablegen ?? null) : null}
          ausEingang={null}
          kompakt
          platzhalter={t('Beschreibung zu {stufe} …', { stufe: stufenTitel(n) })}
          label={t('Text zu {stufe}', { stufe: stufenTitel(n) })}
        />
      </div>
    )
  }

  // freies Textfeld ohne Stufe (Rückmeldung vom 09.11.2026: „da fehlt das Beschreibungsfenster“), Feld textfelder im Ansatz;
  // ein geleertes Feld bleibt stehen, bis man es mit ✕ entfernt
  const textfeldInhalt = (k: string) => {
    const roh = ansatz.textfelder && typeof ansatz.textfelder === 'object' ? (ansatz.textfelder as Roh)[k] : undefined
    return typeof roh === 'string' ? roh : roh === undefined || roh === null ? '' : String(roh)
  }
  const textfeldTitel = (k: string) => t('Textfeld {n}', { n: textfeldSchluessel(ansatz).indexOf(k) + 1 })
  const textfeldEntfernen = (k: string) => {
    if (!a) return
    const rest = textfeldSchluessel(ansatz).filter((x) => x !== k)
    a([{ art: 'entferne', pfad: rest.length ? [...ap, 'textfelder', k] : [...ap, 'textfelder'] }, ...textHerkunftWeg(`textfeld_${k}`)], `${ansatzName} › ${t('{name} entfernt', { name: textfeldTitel(k) })}`)
  }
  const textfeld = (k: string, ueberschrift = true) => {
    const inhalt = textfeldInhalt(k)
    if (!a && !inhalt.trim()) return null
    return (
      <div className="stufe-text textfeld">
        {ueberschrift && (
          <div className="teil-titel">
            <span>{textfeldTitel(k)}</span>
            {a && <EntfernenKnopf label={textfeldTitel(k)} entfernen={() => textfeldEntfernen(k)} />}
          </div>
        )}
        <BeschreibungsFeld
          key={`${ordner}|${text(ansatz.id) || index}|textfeld|${k}`}
          text={inhalt}
          ordner={`Laborbuch/${ordner}`}
          speichern={a ? (_alt: string, neu: string) => a([{ art: 'setze', pfad: [...ap, 'textfelder', k], wert: neu.trim() ? neu : '' }, ...textHerkunftWeg(`textfeld_${k}`)], `${ansatzName} › ${textfeldTitel(k)}`) : null}
          ablegen={a ? (ablegen ?? null) : null}
          ausEingang={null}
          kompakt
          platzhalter={t('Hier schreiben, z. B. Aufarbeitung …')}
          label={textfeldTitel(k)}
        />
      </div>
    )
  }

  // Karten der Reaktion (Rückmeldung vom 09.11.2026 abends: „Lass uns das mal wie Karten designen, aber ich würde gerne auch
  // Stöchiometrie von Reaktionsgleichung trennen, somit ist z.B. möglich wenn man Reaktion1 (Karte 1) ->
  // Reaktionstabelle1+Produkttabelle1 (-> Karte 2) und als nächste Karte Reaktion2 (Karte 3) -> …“). Je Zeichenfeld
  // eine Karte, mit der Tabelle mit Beschreibung je Stufe eine Karte (Tabelle, Text, Produkte), mit der Stofftabelle
  // eine Karte „Stöchiometrie“ für alle Stufen, dazu die freien Textfelder; alle frei verschiebbar (shared/aufbau.ts).
  // Stufen: alle mit Stoffen, Produkten oder Text, mindestens Stufe 1
  const stufenListe = (() => {
    const s = new Set<number>([...stoffe.map(stufeVon), ...produkte.map(stufeVon), ...stufenMitText(ansatz)])
    if (!s.size) s.add(1)
    return [...s].sort((x, y) => x - y)
  })()
  const schemaNummern = zeigSchema ? [1, ...(Array.isArray(ansatz.schemata) ? (ansatz.schemata as unknown[]) : []).map((_x, i) => i + 2)] : []
  // mit der Stofftabelle nur Textfelder, in denen etwas steht (anlegen lassen sie sich dort nicht)
  const textfeldKarten = textfeldSchluessel(ansatz).filter((k) => stufenAnsicht || textfeldInhalt(k).trim())
  const textKarten = textGetrennt ? stufenListe.filter(zeigtText) : []
  const teilFolge = ordneTeile(standardKarten(schemaNummern, !zeigStoffe ? [] : stufenAnsicht ? stufenListe : null, textfeldKarten, textKarten), ansatz.aufbau)
  const setzeFolge = (neu: string[]) => {
    if (!a || neu.join() === teilFolge.join()) return
    a([{ art: 'setze', pfad: [...ap, 'aufbau'], wert: aufbauMitFolge(ansatz.aufbau, neu) }], `${ansatzName} › ${t('Reihenfolge geändert')}`)
  }
  // Was mit den Knöpfen unter den Karten dazukommt, steht am Ende (Reaktion 2 nach Stufe 1, dann Stufe 2 …)
  const amEnde = (...neu: string[]): Aenderung => ({ art: 'setze', pfad: [...ap, 'aufbau'], wert: aufbauMitFolge(ansatz.aufbau, [...teilFolge.filter((x) => !neu.includes(x)), ...neu]) })
  // neue Stufe, mit oder ohne Feld für die Beschreibung (Wahl am Knopf „+ Stufe“, seit 18.11.2026)
  const neueStufeKarte = (mitText = true) => {
    if (!a) return
    const n = Math.max(0, ...stufenListe) + 1
    a(
      [
        { art: 'haengeAn', pfad: [...ap, 'stoffe'], wert: { name: '', rolle: 'edukt', bezug: true, ...(n > 1 ? { stufe: n } : {}) } },
        textGetrennt && mitText ? amEnde(`stoffe:${n}`, `text:${n}`) : amEnde(`stoffe:${n}`),
        ...setzeOhneText(n, !mitText)
      ],
      `${ansatzName} › ${t('Stufe {n}', { n })}`
    )
    setNeueZeile({ wo: 'stoffe', index: stoffe.length })
  }
  const neueReaktionKarte = () => {
    if (!a) return
    const k = schemaNummern.length + 1
    a([{ art: 'haengeAn', pfad: [...ap, 'schemata'], wert: {} }, amEnde(`schema:${k}`)], `${ansatzName} › ${t('Reaktion {n}', { n: k })}`)
  }
  const neueTextfeldKarte = () => {
    if (!a) return
    const k = neuerTextfeldSchluessel(ansatz)
    a([{ art: 'setze', pfad: [...ap, 'textfelder', k], wert: '' }, amEnde(`textfeld:${k}`)], `${ansatzName} › ${t('Neues Textfeld')}`)
  }

  const reaktionTitel = (k: number) => (schemaNummern.length > 1 ? t('Reaktion {n}', { n: k }) : t('Reaktion'))
  const teilTitel = (teil: string) => {
    const [art, nummer] = teil.split(':')
    if (art === 'schema') return reaktionTitel(Number(nummer))
    if (art === 'stoffe') return stufenTitel(Number(nummer))
    if (art === 'text') return t('Beschreibung · {stufe}', { stufe: stufenTitel(Number(nummer)) })
    if (art === 'textfeld') return textfeldTitel(nummer)
    return t('Stöchiometrie')
  }

  // Inhalt der Karte einer Stufe: Tabelle, Text, Produkte (Name und ✕ stehen im Titel der Karte)
  const stufenKarte = (n: number) => {
    const mitStoffen = stoffe.some((s) => stufeVon(s) === n)
    const mitProdukten = produkte.some((p) => stufeVon(p) === n)
    return (
      <div className="karte-stufe">
        {mitStoffen ? (
          stoffTabelle(n)
        ) : a ? (
          <div className="stufe-allein-leiste">
            <button type="button" className="knopf-symbol" onClick={() => neuerStoff(false, n)} title={t('Stoff in {stufe}', { stufe: stufenTitel(n) })} aria-label={t('Stoff in {stufe}', { stufe: stufenTitel(n) })}>
              <Linien groesse={13}>{TABELLE_SYMBOL.stoff}</Linien>
            </button>
          </div>
        ) : (
          <p className="klein">{t('Noch keine Stoffe eingetragen.')}</p>
        )}
        {!textGetrennt && zeigtText(n) && stufenTextFeld(n, false, true)}
        {(mitProdukten || a) && (
          <div className="stufe-produkte">
            {mitProdukten && produktTabelle(n)}
            {a && (
              <button type="button" className="knopf-symbol" onClick={() => neuesProdukt(n)} title={t('Produkt in {stufe}', { stufe: stufenTitel(n) })} aria-label={t('Produkt in {stufe}', { stufe: stufenTitel(n) })}>
                <Linien groesse={13}>{TABELLE_SYMBOL.produkt}</Linien>
              </button>
            )}
            {/* Stufe ohne Beschreibung: hier lässt sie sich wieder dazunehmen */}
            {a && !zeigtText(n) && (
              <button type="button" className="knopf-symbol" onClick={() => textDazu(n)} title={t('Beschreibung zu {stufe}', { stufe: stufenTitel(n) })} aria-label={t('Beschreibung zu {stufe}', { stufe: stufenTitel(n) })}>
                <Linien groesse={13}>{BAUSTEIN_SYMBOL.beschreibung}</Linien>
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  // Karte „Stöchiometrie“ der Stofftabelle: alle Stufen in einer Tabelle, darunter die Produkte und die Texte der Stufen
  const tabellenKarte = () => (
    <>
      {stoffe.length > 0 && stoffTabelle(null)}
      {stoffe.length === 0 && !a && <p className="klein">{t('Noch keine Stoffe eingetragen.')}</p>}
      {a && (
        <div className="tabelle-knoepfe">
          {/* nur Symbol mit Tooltip (Wahl vom 07.11.2026, Variante C) */}
          <button type="button" className="knopf-symbol" onClick={() => neuerStoff()} title={t('+ Stoff')} aria-label={t('+ Stoff')}>
            <Linien groesse={13}>{TABELLE_SYMBOL.stoff}</Linien>
          </button>
          {stoffe.length > 0 && (
            <button
              type="button"
              className="knopf-symbol"
              onClick={() => neueVariante()}
              aria-label={t('+ Parallelreaktion')}
              title={`${t('+ Parallelreaktion')} · ${t('Parallelreaktion: je Buchstabe ein anderer Stoff, gleiche Grundmischung')}`}
            >
              <Linien groesse={13}>{TABELLE_SYMBOL.parallel}</Linien>
            </button>
          )}
          {stoffe.length > 0 && (
            <button type="button" className="knopf-symbol" onClick={() => neuerStoff(true)} aria-label={t('+ Stufe')} title={`${t('+ Stufe')} · ${t('Weiteren Schritt im selben Ansatz hinzufügen')}`}>
              <Linien groesse={13}>{TABELLE_SYMBOL.stufe}</Linien>
            </button>
          )}
          {!mitReitern && stoffe.length > 0 && (
            <button type="button" className="knopf-symbol" onClick={ansatzKopieren} aria-label={t('+ Ansatz')} title={`${t('+ Ansatz')} · ${t('Ansatz kopieren, ohne Mengen und Ergebnisse')}`}>
              <Linien groesse={13}>{TABELLE_SYMBOL.ansatz}</Linien>
            </button>
          )}
        </div>
      )}
      {produkte.length > 0 && produktTabelle(null)}
      {a && (
        <button type="button" className="knopf-symbol" onClick={() => neuesProdukt()} title={t('+ Produkt')} aria-label={t('+ Produkt')}>
          <Linien groesse={13}>{TABELLE_SYMBOL.produkt}</Linien>
        </button>
      )}
      {/* Text der Stufen auch hier, damit nach dem Wechsel der Ansicht nichts verschwindet */}
      {stufenMitText(ansatz).map((n) => (
        <div key={n} className="stufe-text-unten">
          <h3 className="stufe-text-titel">{t('Text zu {stufe}', { stufe: stufenTitel(n) })}</h3>
          {stufenTextFeld(n)}
        </div>
      ))}
    </>
  )

  // Jede Karte wie die Module (Rückmeldung vom 09.11.2026: „Die einzelnen Modulkarten sollen jetzt … ein X beim rüberhoovern
  // haben und ein Einklappsymbol was immer angezeigt wird … bei Reaktion und Stöchiometrie ist es nicht der Fall“).
  // ✕ an „Reaktion“ (Hauptschema), „Stöchiometrie“ und an der einzigen Stufe nimmt den Baustein heraus (nach Rückfrage,
  // was darin steht, bleibt gespeichert); an einem weiteren Zeichenfeld, einer von mehreren Stufen oder einem Textfeld
  // entfernt es genau das (zweimal klicken). Eingeklappt merkt sich die App wie bei den Kästen (Schlüssel teil:…).
  const bausteinName = (b: Baustein) => t(BAUSTEINE.find((x) => x.id === b)?.name ?? b)
  const modulVon = (teil: string): Baustein | null => {
    const [art, nummer] = teil.split(':')
    if (art === 'schema') return nummer === '1' ? 'schema' : null
    if (art === 'tabelle') return 'stoffe'
    if (art === 'stoffe') return stufenListe.length > 1 ? null : textGetrennt ? 'stufen' : 'stufenkarte'
    return null
  }
  // Modul der Karten je Stufe (Rückmeldung vom 18.11.2026: „Das Modul ‚Tabelle mit Beschreibung‘ kann man scheinbar nicht
  // wieder löschen“: mit mehr als einer Stufe entfernte das ✕ an einer Stufe nur diese Stufe, das Modul blieb)
  const tabellenModul: Baustein | null = stufenAnsicht ? (textGetrennt ? 'stufen' : 'stufenkarte') : null
  const zeichenfeldEntfernen = (k: number) =>
    a?.([{ art: 'entferne', pfad: [...ap, 'schemata', k - 2] }, ...aufbauOhneSchema(ansatz, ap, k)], `${ansatzName} › ${t('Zeichenfeld {n} entfernt', { n: k })}`)
  const wegFuer = (teil: string): ReactNode => {
    if (!a) return null
    const [art, nummer] = teil.split(':')
    const b = modulVon(teil)
    if (b)
      return herausnehmen ? (
        <button type="button" className="weg" onClick={() => setTeilWeg(teil)} aria-label={t('{titel} aus dem Eintrag nehmen', { titel: bausteinName(b) })} title={t('Aus dem Eintrag nehmen')}>
          <WegSymbol />
        </button>
      ) : null
    if (art === 'schema') return <EntfernenKnopf label={reaktionTitel(Number(nummer))} entfernen={() => zeichenfeldEntfernen(Number(nummer))} symbol={<WegSymbol />} />
    // mehrere Stufen: das ✕ fragt, ob nur diese Stufe oder das ganze Modul weg soll
    if (art === 'stoffe' && herausnehmen && tabellenModul)
      return (
        <button type="button" className="weg" onClick={() => setTeilWeg(teil)} aria-label={t('{stufe} oder das ganze Modul entfernen', { stufe: stufenTitel(Number(nummer)) })} title={t('Entfernen …')}>
          <WegSymbol />
        </button>
      )
    if (art === 'stoffe') return <EntfernenKnopf label={stufeWegText(Number(nummer))} entfernen={() => ganzeStufeEntfernen(Number(nummer))} symbol={<WegSymbol />} />
    if (art === 'textfeld') return <EntfernenKnopf label={textfeldTitel(nummer)} entfernen={() => textfeldEntfernen(nummer)} symbol={<WegSymbol />} />
    // Text einer Stufe: ✕ lässt die Karte weg, mit Text nach Rückfrage (zweimal klicken); „+ Beschreibung“ in der Stufe holt
    // sie zurück (bis 18.11.2026 leerte das ✕ nur den Text, die Karte blieb)
    if (art === 'text') return textWegKnopf(Number(nummer))
    return null
  }
  const titelVon = (teil: string): ReactNode => {
    const [art, nummer] = teil.split(':')
    if (art === 'stoffe') return <span className="stufe-kopf-inhalt">{stufenKopfText(Number(nummer))}</span>
    return teilTitel(teil)
  }
  const rumpfVon = (teil: string): ReactNode => {
    const [art, nummer] = teil.split(':')
    if (art === 'schema')
      return <SchemaFelder ordner={ordner} ansatz={ansatz} ap={ap} produktBasis={ansatzNummer(felder, index, nr)} ansatzName={ansatzName} aendern={a} nur={Number(nummer)} />
    if (art === 'stoffe') return stufenKarte(Number(nummer))
    if (art === 'text') return stufenTextFeld(Number(nummer))
    if (art === 'textfeld') return textfeld(nummer, false)
    return tabellenKarte()
  }
  const teilInhalt = (teil: string) => {
    const zu = istEingeklappt(`teil:${teil}`)
    const b = modulVon(teil)
    const titel = teilTitel(teil)
    return (
      <>
        <div className={'teil-titel' + (zu ? ' zu' : '')}>{titelVon(teil)}</div>
        <span className="teil-ecke">
          {wegFuer(teil)}
          <button
            type="button"
            className={'teil-klappe' + (zu ? ' zu' : '')}
            onClick={() => {
              merkeEingeklappt(`teil:${teil}`, !zu)
              neuZeichnen((x) => x + 1)
            }}
            aria-expanded={!zu}
            aria-label={zu ? t('{titel} aufklappen', { titel }) : t('{titel} einklappen', { titel })}
            title={zu ? t('Aufklappen') : t('Einklappen')}
          >
            <KlappSymbol />
          </button>
        </span>
        {a && b && teilWeg === teil && (
          <div className="baustein-frage" role="alertdialog" aria-label={t('Baustein herausnehmen')} onKeyDown={(e) => e.key === 'Escape' && setTeilWeg(null)}>
            <p>{t('„{name}“ aus diesem Eintrag nehmen?', { name: bausteinName(b) })}</p>
            <p className="klein">{t('Was darin steht, bleibt im Eintrag gespeichert und ist wieder da, wenn du den Baustein wieder dazunimmst.')}</p>
            <div className="baustein-frage-knoepfe">
              <button
                type="button"
                className="knopf gefahr"
                autoFocus
                onClick={() => {
                  setTeilWeg(null)
                  herausnehmen?.(b)
                }}
              >
                {t('Herausnehmen')}
              </button>
              <button type="button" className="knopf zweit" onClick={() => setTeilWeg(null)}>
                {t('Abbrechen')}
              </button>
            </div>
          </div>
        )}
        {a && !b && tabellenModul && teilWeg === teil && teil.startsWith('stoffe:') && (
          <div className="baustein-frage" role="alertdialog" aria-label={t('Entfernen')} onKeyDown={(e) => e.key === 'Escape' && setTeilWeg(null)}>
            <p>{t('Was soll weg?')}</p>
            <div className="baustein-frage-knoepfe">
              <button
                type="button"
                className="knopf gefahr"
                onClick={() => {
                  setTeilWeg(null)
                  ganzeStufeEntfernen(Number(teil.split(':')[1]))
                }}
              >
                {t('Nur {stufe}', { stufe: stufenTitel(Number(teil.split(':')[1])) })}
              </button>
              <button
                type="button"
                className="knopf zweit"
                onClick={() => {
                  setTeilWeg(null)
                  herausnehmen?.(tabellenModul)
                }}
              >
                {t('Das ganze Modul „{name}“', { name: bausteinName(tabellenModul) })}
              </button>
              <button type="button" className="knopf zweit" autoFocus onClick={() => setTeilWeg(null)}>
                {t('Abbrechen')}
              </button>
            </div>
            <p className="klein">{t('Nur die Stufe: weg sind ihre Stoffe, Produkte und ihr Text. Das ganze Modul herauszunehmen löscht nichts: was darin steht, bleibt gespeichert und ist wieder da, wenn du es wieder dazunimmst.')}</p>
          </div>
        )}
        {!zu && rumpfVon(teil)}
      </>
    )
  }
  const kartenLeiste = a && stufenAnsicht ? (
    <div className="karten-leiste">
      <button
        type="button"
        className="knopf-symbol"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setStufeWahl((w) => (w ? null : { x: r.left, y: r.bottom + 4 }))
        }}
        title={t('+ Stufe · neue Tabelle, mit oder ohne Beschreibung')}
        aria-label={t('+ Stufe')}
        aria-haspopup="menu"
        aria-expanded={!!stufeWahl}
      >
        <Linien groesse={13}>{TABELLE_SYMBOL.stufe}</Linien>
      </button>
      {stufeWahl && (
        <div className="kontext-menue stufe-wahl" role="menu" aria-label={t('+ Stufe')} style={{ left: Math.min(stufeWahl.x, window.innerWidth - 240), top: Math.min(stufeWahl.y, window.innerHeight - 90) }}>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setStufeWahl(null)
              neueStufeKarte(false)
            }}
          >
            <Linien groesse={15}>{BAUSTEIN_SYMBOL.stoffe}</Linien>
            {t('Nur Tabelle')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setStufeWahl(null)
              neueStufeKarte(true)
            }}
          >
            <Linien groesse={15}>{BAUSTEIN_SYMBOL.stufenkarte}</Linien>
            {t('Tabelle mit Beschreibung')}
          </button>
        </div>
      )}
      {zeigSchema && (
        <button type="button" className="knopf-symbol" onClick={neueReaktionKarte} title={t('+ Reaktion · neues Zeichenfeld')} aria-label={t('+ Reaktion')}>
          <Linien groesse={13}>{BAUSTEIN_SYMBOL.schema}</Linien>
        </button>
      )}
      <button type="button" className="knopf-symbol" onClick={neueTextfeldKarte} title={t('+ Textfeld')} aria-label={t('+ Textfeld')}>
        <Linien groesse={13}>{BAUSTEIN_SYMBOL.beschreibung}</Linien>
      </button>
      {!mitReitern && (
        <button type="button" className="knopf-symbol" onClick={ansatzKopieren} title={`${t('+ Ansatz')} · ${t('Ansatz kopieren, ohne Mengen und Ergebnisse')}`} aria-label={t('+ Ansatz')}>
          <Linien groesse={13}>{TABELLE_SYMBOL.ansatz}</Linien>
        </button>
      )}
    </div>
  ) : null
  const karten = () => (
    <div className="reaktion-karten">
      <SortierListe key={text(ansatz.id) || index} liste={teilFolge} fertig={a ? setzeFolge : null} titel={teilTitel} inhalt={teilInhalt} />
      {kartenLeiste}
    </div>
  )

  // Tabelle der Produkte; nur: nur die Produkte dieser Stufe, ohne eigene Stufenköpfe
  const produktTabelle = (nur: number | null) => {
    const folgeP = nur === null ? produktReihenfolge : produktReihenfolge.filter((i) => stufeVon(produkte[i]) === nur)
    const pKoepfe = nur === null && produktStufen
    return (
          <div className={'tabelle-rahmen' + (pKoepfe ? ' in-stufen' : '')}>
            {/* wie die Stofftabelle im Design B (Rückmeldung vom 11.11.2026: „Produktabellen dementsprechend auch anpassen
                natürlich“): Stoffdaten M und Reinheit grau, Mengen m, n, Ausbeute weiß, die isolierte Masse als Marke */}
            <table className="tabelle stoff-tab produkt-tab">
              <thead>
                <tr className="gruppen-zeile">
                  <th />
                  <th colSpan={2} className="stoff-sp gruppe">
                    {t('Stoff')}
                  </th>
                  <th colSpan={3} className="gruppe">
                    {t('Menge')}
                  </th>
                  {a && <th />}
                </tr>
                <tr>
                  <th>{t('Produkt')}</th>
                  <th className="r stoff-sp">{pKoepfe ? 'M' : 'M [g/mol]'}</th>
                  <th className="r stoff-sp">{t('Reinheit [%]')}</th>
                  {pKoepfe ? (
                    <>
                      <th className="r">m</th>
                      <th className="r">n</th>
                    </>
                  ) : (
                    <>
                      <th className="r">m [{wahlFuer('m', (nur ?? produktStufe))}]</th>
                      <th className="r">n [{wahlFuer('n', (nur ?? produktStufe))}]</th>
                    </>
                  )}
                  <th className="r">{pKoepfe ? t('Ausbeute') : t('Ausbeute [%]')}</th>
                  {a && <th className="aktionen" aria-label={t('Aktionen')} />}
                </tr>
              </thead>
              <tbody>
                {folgeP.map((i, pos) => {
                  const p = produkte[i]
                  const stufenKopf = pKoepfe && (pos === 0 || stufeVon(produkte[folgeP[pos - 1]]) !== stufeVon(p))
                  const zu = pKoepfe && istZu(stufeVon(p))
                  if (zu && !stufenKopf) return null
                  const produktLeiste =
                    !!a && pKoepfe && (pos === folgeP.length - 1 || stufeVon(produkte[folgeP[pos + 1]]) !== stufeVon(p)) && stufeOffen?.wo === 'produkte' && stufeOffen.n === stufeVon(p) && stufeVon(p) !== hoechsteProduktStufe
                  const e = r.produkte[i]
                  const { e: einheiten, em, en, fm, fn } = einheitenFuer(pKoepfe ? stufeVon(p) : (nur ?? produktStufe))
                  const pp: Pfad = [...ap, 'produkte', i]
                  const id = text(p.id) || t('Produkt {id}', { id: i + 1 })
                  const was = (feld: string) => `${id} › ${feld}`
                  const pFeld = SPALTEN.m.produkt[einheiten.m]
                  const pIn = wertInSpalte(p, SPALTEN.m.produkt, pFeld)
                  // in der Einheit der Spalte speichern; die Masse steht nur einmal, in einer Einheit
                  const produktMasse = (w: string) => {
                    const feld = w.trim() ? pFeld : pIn.da
                    const andere = SPALTEN.m.produkt.filter((f) => f !== feld && text(p[f]) !== '')
                    a?.(
                      [
                        setzeOderEntferne([...pp, feld], w.trim() || undefined),
                        ...andere.map((f) => ({ art: 'entferne' as const, pfad: [...pp, f] })),
                        ...[feld, ...andere].flatMap((f) => ohneHerkunft(felder, [...pp, f]))
                      ],
                      was(t('Ausbeute'))
                    )
                  }
                  return (
                    <Fragment key={i}>
                    {stufenKopf && pos > 0 && (
                      <tr className="stufe-luecke" aria-hidden="true">
                        <td colSpan={a ? 7 : 6} />
                      </tr>
                    )}
                    {stufenKopf && (
                      <tr className={'stufe-zeile' + (zu ? ' zu' : '')}>
                        <td>
                          <span className="stufe-kopf-inhalt">
                          <StufenKlapp zu={zu} titel={stufenTitel(stufeVon(p))} umschalten={() => klappeStufe(stufeVon(p))} />
                          {stufenKopfText(stufeVon(p))}
                          {zu && <span className="stufe-zu-zahl">{anzahlText(folgeP.filter((j) => stufeVon(produkte[j]) === stufeVon(p)).length, 'produkte')}</span>}
                          {!zu && a && stufeVon(p) !== hoechsteProduktStufe && (
                            <StufenStift titel={stufenTitel(stufeVon(p))} offen={stufeOffen?.wo === 'produkte' && stufeOffen.n === stufeVon(p)} umschalten={() => setStufeOffen((o) => (o?.wo === 'produkte' && o.n === stufeVon(p) && o.ansatz === index ? null : { wo: 'produkte', n: stufeVon(p), ansatz: index }))} />
                          )}
                          </span>
                        </td>
                        <td className="r stufe-einheit fest stoff-sp">[g/mol]</td>
                        <td className="stoff-sp" />
                        <td className="r stufe-einheit">[{wahlFuer('m', stufeVon(p))}]</td>
                        <td className="r stufe-einheit">[{wahlFuer('n', stufeVon(p))}]</td>
                        <td className="r stufe-einheit fest">[%]</td>
                        {a && <td />}
                      </tr>
                    )}
                    {!zu && (
                    <tr data-produkt={i} data-stufe={stufeVon(p)}>
                      <td title={text(p.hinweis) || undefined} className={a ? 'mit-zeilengriff' : undefined}>
                        {a && zeilenGriff('produkte', i, id)}
                        {variante(p) && <VarianteMarke v={variante(p)} />}
                        <Bearbeitbar
                          className="produkt-id"
                          wert={text(p.id)}
                          anzeige={text(p.id) ? <span className={'klein' + (doppelt(p) ? ' doppelt' : '')} title={doppelt(p) ? t('Diese ID gibt es auch in einem anderen Ansatz') : undefined}>{text(p.id)}</span> : undefined}
                          label={t('Produkt-ID von {name}', { name: text(p.name) || id })}
                          platzhalter={t('ID')}
                          speichern={a && ((w) => a(produktIdAendern(felder, index, i, w.trim()), was(t('ID'))))}
                        />{' '}
                        {text(p.smiles) ? (
                          <Tipp className="stoff-tipp" verzoegerung={450} ohneFokus inhalt={<ProduktMassen smiles={text(p.smiles)} />}>
                            <Bearbeitbar
                              wert={text(p.name)}
                              anzeige={text(p.name) ? <Formel text={text(p.name)} bezeichnung /> : undefined}
                              label={t('Name von {name}', { name: id })}
                              platzhalter={t('Name')}
                              startOffen={neueZeile?.wo === 'produkte' && neueZeile.index === i && !text(p.name)}
                              speichern={a && ((w) => a([{ art: 'setze', pfad: [...pp, 'name'], wert: w }], was(t('Name'))))}
                            />
                          </Tipp>
                        ) : (
                          <Bearbeitbar
                            wert={text(p.name)}
                            anzeige={text(p.name) ? <Formel text={text(p.name)} bezeichnung /> : undefined}
                            label={t('Name von {name}', { name: id })}
                            platzhalter={t('Name')}
                            startOffen={neueZeile?.wo === 'produkte' && neueZeile.index === i && !text(p.name)}
                            speichern={a && ((w) => a([{ art: 'setze', pfad: [...pp, 'name'], wert: w }], was(t('Name'))))}
                          />
                        )}
                        {(p.von === 'claude' || ['name', 'mw', 'ausbeute_mg', 'ausbeute_prozent', 'reinheit'].some((f) => herkunftRoh(p, f) === 'claude')) && (
                          <ClaudeZeichen titel={claudeText(p.von === 'claude' ? 'Produkt eingetragen' : 'Werte dieses Produkts eingetragen', p.datum)} />
                        )}
                      </td>
                      <td className="r stoff-sp">
                        <Bearbeitbar art="zahl" wert={text(p.mw)} label={t('{name}, Molmasse in g/mol', { name: id })} speichern={a && ((w) => setze([...pp, 'mw'], w, was('M')))} />
                      </td>
                      <td className="r stoff-sp">
                        <Bearbeitbar
                          wert={text(p.reinheit)}
                          anzeige={text(p.reinheit) ? zahlAnzeige(reinheitOhneProzent(text(p.reinheit))) : undefined}
                          label={t('{name}, Reinheit', { name: id })}
                          platzhalter={t('z. B. > 95 (LCMS)')}
                          speichern={a && ((w) => setze([...pp, 'reinheit'], w, was(t('Reinheit'))))}
                        />
                      </td>
                      {/* isolierte Masse: was beim Produkt abgewogen wird, deshalb als Marke wie in der Stofftabelle */}
                      <td className={'r' + (e.ausbeute_mg ? ' auswiegen' : '')}>
                        <Bearbeitbar
                          art="zahl"
                          wert={pIn.wert}
                          label={t('{name}, isolierte Masse in {einheit}', { name: id, einheit: em })}
                          anzeige={<Wert g={e.ausbeute_mg} faktor={fm} einheit={em} />}
                          speichern={a && produktMasse}
                        />
                      </td>
                      <td className="r">
                        <Wert g={e.ausbeute_mmol} faktor={fn} einheit={en} />
                      </td>
                      <td className="r">
                        {e.theoretisch_mg ? (
                          <Tipp inhalt={t('Theoretisch {wert} (ein Produkt je Bezugssubstanz)', { wert: `${rund(e.theoretisch_mg.zahl * fm)} ${em}` })}>
                            {e.ausbeute_prozent ? <Wert g={e.ausbeute_prozent} einheit="%" /> : <span className="ber">–</span>}
                          </Tipp>
                        ) : (
                          <Wert g={e.ausbeute_prozent} einheit="%" />
                        )}
                      </td>
                      {a && (
                        <td className="aktionen">
                          {hoechsteStufe > 1 && (
                            <select
                              className="stufe-wahl"
                              value={stufeVon(p)}
                              aria-label={t('Stufe von {id}', { id })}
                              title={t('Aus welcher Stufe das Produkt stammt')}
                              onChange={(ev) => {
                                const n = Number(ev.target.value)
                                a([setzeOderEntferne([...pp, 'stufe'], n > 1 ? n : undefined)], was(t('Stufe {n}', { n })))
                              }}
                            >
                              {Array.from({ length: hoechsteStufe }, (_x, k) => (
                                // vorn die Nummer, damit die schmale, zugeklappte Auswahl „2 · Gro…“ zeigt (08.11.2026)
                                <option key={k} value={k + 1}>
                                  {stufenName(ansatz, k + 1) ? `${k + 1} · ${stufenName(ansatz, k + 1)}` : stufenTitel(k + 1)}
                                </option>
                              ))}
                            </select>
                          )}
                          <EntfernenKnopf label={t('Produkt {id}', { id })} entfernen={() => a([{ art: 'entferne', pfad: pp }], was(t('entfernt')))} />
                        </td>
                      )}
                    </tr>
                    )}
                    {!zu && produktLeiste && (
                      <tr className="stufe-leiste">
                        <td colSpan={7}>
                          <button type="button" className="knopf-symbol" onClick={() => neuesProdukt(stufeVon(p))} title={t('Produkt in {stufe}', { stufe: stufenTitel(stufeVon(p)) })} aria-label={t('Produkt in {stufe}', { stufe: stufenTitel(stufeVon(p)) })}>
                            <Linien groesse={13}>{TABELLE_SYMBOL.produkt}</Linien>
                          </button>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
    )
  }

  // Ansätze im Kopf des Eintrags (Rückmeldung vom 09.11.2026: „Im Kopf …, dort soll man auch einen zusätzlichen Ansatz anlegen
  // können“): mehrere Ansätze als Spalte „Ansatz“ mit Auswahl, einer als kleiner Knopf zum Anlegen bei den Symbolen. Im
  // Menü wählen, leer anlegen, kopieren, umbenennen, entfernen (wie vorher die Reiter)
  const ansatzBearbeitenFeld = (i: number, extra = '') => {
    const x = ansaetze[i]
    const name = ansatzTitel(x, i)
    return (
      <span
        className={'reiter-bearbeiten' + extra}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return
          if (e.key === 'Escape') umbenennenAbbruch.current = true
          ;(e.target as HTMLElement).blur()
        }}
        onBlur={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
          const feld = (n: string) => (e.currentTarget.querySelector(`input[name="${n}"]`) as HTMLInputElement | null)?.value.trim() ?? ''
          const neuName = feld('name')
          const neuText = feld('text')
          setUmbenennen(null)
          if (umbenennenAbbruch.current) umbenennenAbbruch.current = false
          else ansatzBearbeiten(i, neuName, neuText)
        }}
      >
        <input name="name" className="reiter-name" defaultValue={name} autoFocus maxLength={40} aria-label={t('Name von {name}', { name })} onFocus={(e) => e.currentTarget.select()} />
        <input name="text" className="reiter-name reiter-text-feld" defaultValue={text(x.titel)} maxLength={120} placeholder={t('Text, z. B. was ihn unterscheidet')} aria-label={t('Text zu {name}', { name })} />
      </span>
    )
  }
  const ansatzMenueInhalt = ansatzMenue && (
    <div className="ansatz-menue" role="menu" aria-label={t('Ansätze')}>
      {ansaetze.length > 1 &&
        ansaetze.map((x, i) => (
          <button
            key={i}
            type="button"
            role="menuitemradio"
            aria-checked={i === index}
            onClick={() => {
              setGewaehlt(i)
              setAnsatzMenue(false)
            }}
          >
            <span className="ansatz-menue-zeile">
              {ansatzTitel(x, i)}
              {text(x.titel) && <small>{text(x.titel)}</small>}
            </span>
            {i === index && (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            )}
          </button>
        ))}
      {a && ansaetze.length > 1 && <span className="ansatz-trenner" role="separator" />}
      {a && (
        <button type="button" role="menuitem" onClick={() => (setAnsatzMenue(false), neuerAnsatz())}>
          {t('Leerer Ansatz')}
        </button>
      )}
      {a && (
        <button type="button" role="menuitem" onClick={() => (setAnsatzMenue(false), ansatzKopieren())} title={t('Ansatz kopieren, ohne Mengen und Ergebnisse')}>
          {t('{name} kopieren', { name: ansatzName })}
        </button>
      )}
      {a && mitReitern && (
        <button type="button" role="menuitem" onClick={() => (setAnsatzMenue(false), setUmbenennen(index))}>
          {t('{name} umbenennen', { name: ansatzName })}
        </button>
      )}
      {kannWeg && (
        <button type="button" role="menuitem" className="gefahr" onClick={() => (setAnsatzMenue(false), ansatzWeg(index))}>
          {t('{name} löschen', { name: ansatzName })}
        </button>
      )}
    </div>
  )
  const ansatzSpalte = mitReitern ? (
    <span className="kopf-ansatz" ref={ansatzMenueRef}>
      <span className="kopf-label">{t('Ansatz')}</span>
      {umbenennen === index ? (
        ansatzBearbeitenFeld(index, ' kopf-umbenennen')
      ) : (
        <button
          type="button"
          className="kopf-ansatz-knopf"
          aria-haspopup="menu"
          aria-expanded={ansatzMenue}
          onClick={() => setAnsatzMenue((o) => !o)}
          onDoubleClick={() => a && setUmbenennen(index)}
          title={a ? t('Ansatz wählen, anlegen, umbenennen · Doppelklick: umbenennen') : t('Ansatz wählen')}
        >
          <span className="kopf-ansatz-name">{ansatzName}</span>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      )}
      {text(ansatz.titel) && umbenennen !== index && <span className="kopf-ansatz-titel">{text(ansatz.titel)}</span>}
      {ansatzMenueInhalt}
    </span>
  ) : null
  const ansatzSymbol = a ? (
      <span className="kopf-ansatz-plus" ref={plusRef}>
        <button type="button" className="kopf-symbol" aria-haspopup="menu" aria-expanded={plusMenue} onClick={() => setPlusMenue((o) => !o)} aria-label={t('Weiteren Ansatz anlegen')} title={t('Weiteren Ansatz anlegen (B, C …)')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="7" width="12" height="13" rx="2" />
            <path d="M8 4h11a2 2 0 0 1 2 2v11M9 13.5h6M12 10.5v6" />
          </svg>
        </button>
        {plusMenue && (
          <div className="ansatz-menue ansatz-menue-rechts" role="menu" aria-label={t('Weiteren Ansatz anlegen')}>
            <button type="button" role="menuitem" onClick={() => (setPlusMenue(false), neuerAnsatz())}>
              {t('Leerer Ansatz')}
            </button>
            <button type="button" role="menuitem" onClick={() => (setPlusMenue(false), ansatzKopieren())} title={t('Ansatz kopieren, ohne Mengen und Ergebnisse')}>
              {t('{name} kopieren', { name: ansatzName })}
            </button>
          </div>
        )}
      </span>
    ) : null

  // Reiter unter dem Banner (seit 18.11.2026; Entwurf a): wählen, Doppelklick umbenennen, Rechtsklick Menü, „+“ neu
  const ansatzReiter = mitReitern ? (
    <AnsatzReiter
      ansaetze={ansaetze.map((x, i) => ({ name: ansatzTitel(x, i), titel: text(x.titel) }))}
      index={index}
      waehlen={setGewaehlt}
      umbenennen={umbenennen}
      bearbeitenFeld={(i) => ansatzBearbeitenFeld(i, ' ar-umbenennen')}
      starteUmbenennen={a ? (i) => (setGewaehlt(i), setUmbenennen(i)) : null}
      neu={a ? neuerAnsatz : null}
      kopieren={a ? ansatzKopieren : null}
      weg={kannWeg ? ansatzWeg : null}
    />
  ) : null

  const kopfRest = (
    <>
      {mitReitern && (
        <div className="reiter" role="tablist" aria-label={t('Ansätze')}>
          {ansaetze.map((x, i) => {
            const name = ansatzTitel(x, i)
            const weg = kannWeg
            return (
              <span key={i} className={'reiter-tab' + (i === index ? ' an' : '') + (a ? ' mit-stift' : '') + (weg ? ' mit-weg' : '')}>
                {umbenennen === i ? (
                  <span
                    className="reiter-bearbeiten"
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== 'Escape') return
                      if (e.key === 'Escape') umbenennenAbbruch.current = true
                      ;(e.target as HTMLElement).blur()
                    }}
                    onBlur={(e) => {
                      // Wechsel zwischen den beiden Feldern (Tab) beendet nichts
                      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                      const feld = (n: string) => (e.currentTarget.querySelector(`input[name="${n}"]`) as HTMLInputElement | null)?.value.trim() ?? ''
                      const neuName = feld('name')
                      const neuText = feld('text')
                      setUmbenennen(null)
                      if (umbenennenAbbruch.current) umbenennenAbbruch.current = false
                      else ansatzBearbeiten(i, neuName, neuText)
                    }}
                  >
                    <input name="name" className="reiter-name" defaultValue={name} autoFocus maxLength={40} aria-label={t('Name von {name}', { name })} onFocus={(e) => e.currentTarget.select()} />
                    <input
                      name="text"
                      className="reiter-name reiter-text-feld"
                      defaultValue={text(x.titel)}
                      maxLength={120}
                      placeholder={t('Text, z. B. was ihn unterscheidet')}
                      aria-label={t('Text zu {name}', { name })}
                    />
                  </span>
                ) : (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={i === index}
                    className={i === index ? 'an' : ''}
                    onClick={() => setGewaehlt(i)}
                    onDoubleClick={() => a && setUmbenennen(i)}
                    onKeyDown={(e) => e.key === 'F2' && a && setUmbenennen(i)}
                    title={[name + (text(x.titel) ? ` ${text(x.titel)}` : ''), a ? t('Name und Text ändern · F2') : ''].filter(Boolean).join(' · ')}
                  >
                    <span className="reiter-text">
                      {name}
                      {text(x.titel) && <span className="reiter-titel"> {text(x.titel)}</span>}
                    </span>
                  </button>
                )}
                {a && umbenennen !== i && (
                  <button
                    type="button"
                    className="reiter-stift"
                    aria-label={t('Name und Text von {name} ändern', { name })}
                    title={t('Name und Text von {name} ändern · F2', { name })}
                    onClick={() => {
                      setGewaehlt(i)
                      setUmbenennen(i)
                    }}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
                    </svg>
                  </button>
                )}
                {weg && umbenennen !== i && (
                  <button type="button" className="reiter-weg" aria-label={t('{name} löschen', { name })} title={t('{name} löschen', { name })} onClick={() => ansatzWeg(i)}>
                    ✕
                  </button>
                )}
              </span>
            )
          })}
          {a && (
            <span className="reiter-knoepfe">
              <button type="button" className="reiter-neu" onClick={neuerAnsatz} aria-label={t('Leeren Ansatz hinzufügen')} title={t('Leeren Ansatz hinzufügen')}>
                +
              </button>
              <button
                type="button"
                className="reiter-neu reiter-kopie"
                onClick={ansatzKopieren}
                aria-label={t('{name} kopieren', { name: ansatzName })}
                title={t('{name} als neuen Ansatz kopieren, ohne Mengen und Ergebnisse', { name: ansatzName })}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                </svg>
              </button>
            </span>
          )}
        </div>
      )}
      {!mitReitern && text(ansatz.titel) && <p className="ansatz-titel">{text(ansatz.titel)}</p>}
    </>
  )
  const kopfBereich = (
    <>
      {kopf(warnungen, hinweise)}
      {kopfRest}
    </>
  )
  if (alsKarten && !peptidModus)
    return (
      <>
        {alsKarten({
          teile: teilFolge,
          titel: teilTitel,
          inhalt: teilInhalt,
          kopf: null,
          leiste: kartenLeiste,
          ansatzSpalte,
          ansatzReiter,
          hinweise: (
            <>
              <Hinweise warnungen={warnungen} hinweise={hinweise} info={<Erklaerung />} titel={t('Stöchiometrie')} />
              {ansatzSymbol}
            </>
          )
        })}
      </>
    )
  // Peptidsynthese mit Platz im Kopf: ⓘ und „+ Ansatz“ dorthin, die Wahl des Ansatzes als Spalte im Kopf, keine Reiter
  const imKopf = peptidModus && kopfOrte
  return (
    <div className="stoechiometrie">
      {imKopf ? kopf([], []) : kopfBereich}
      {imKopf && kopfOrte.hinweis && createPortal(
        <>
          <Hinweise warnungen={warnungen} hinweise={hinweise} info={<Erklaerung />} titel={t('Peptidsynthese')} />
          {ansatzSymbol}
        </>,
        kopfOrte.hinweis
      )}
      {imKopf && kopfOrte.reiter && ansatzReiter && createPortal(ansatzReiter, kopfOrte.reiter)}
      {peptidModus ? (
        <PeptidAnsatz
          key={index}
          ansatz={ansatz}
          ap={ap}
          nr={ansatzNummer(felder, index, nr)}
          ansatzName={ansatzName}
          aendern={a}
          ohneAblauf={teile?.peptidplan === true}
          ohneProdukt={teile?.peptidprodukt === true}
          schema={(peptid) => <SchemaBereich key={index} ordner={ordner} ansatz={ansatz} ap={ap} produktBasis={ansatzNummer(felder, index, nr)} ansatzName={ansatzName} aendern={a} ort="peptid" peptid={peptid} />}
        />
      ) : (
        karten()
      )}
    </div>
  )
}

// Stift im Kopf einer Stufe (08.11.2026): zeigt oder versteckt die Symbolleiste unter dieser Stufe
// Winkel vor dem Namen einer Stufe: klappt ihre Zeilen ein und aus
function StufenKlapp({ zu, titel, umschalten }: { zu: boolean; titel: string; umschalten: () => void }) {
  const text = zu ? t('{stufe} ausklappen', { stufe: titel }) : t('{stufe} einklappen', { stufe: titel })
  return (
    <button type="button" className="stufe-klapp" onClick={umschalten} title={text} aria-label={text} aria-expanded={!zu}>
      <Linien groesse={12}>
        <path d={zu ? 'M9 6l6 6-6 6' : 'M6 9l6 6 6-6'} />
      </Linien>
    </button>
  )
}
// was in einer eingeklappten Stufe steckt
function anzahlText(n: number, was: 'stoffe' | 'produkte'): string {
  if (was === 'stoffe') return n === 1 ? t('1 Stoff') : t('{n} Stoffe', { n })
  return n === 1 ? t('1 Produkt') : t('{n} Produkte', { n })
}

function StufenStift({ titel, offen, umschalten }: { titel: string; offen: boolean; umschalten: () => void }) {
  const text = t('{stufe} ergänzen', { stufe: titel })
  return (
    <button type="button" className={'stufe-stift' + (offen ? ' an' : '')} onClick={umschalten} title={text} aria-label={text} aria-pressed={offen}>
      <Linien groesse={12}>
        <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
      </Linien>
    </button>
  )
}
