import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Aenderung, Eintrag, Konflikt, Pfad, Projekt, UmstellungsVorschau } from '../../shared/typen'
import { reinheitOhneProzent } from '../../shared/stoechiometrie'
import { UmstellenVorschau } from './Umstellen'
import { wendeAufWerteAn } from '../../shared/aenderungen'
import { beschreibungAus } from '../../shared/beschreibung'
import { ansatzBeschreibung, bildZuAnsatz } from '../../shared/ansatzInhalt'
import { useAnsatzWahl } from './ansatzWahl'
import { istFormat2 } from '../../shared/pruefeEintrag'
import { alsHtml, karten, teileAbschnitte, type Abschnitt } from './markdown'
import { datumDe, deutsch, zahl } from './format'
import { ansatzTitel, StoechiometrieV2, type ReaktionsKarten } from './Stoechiometrie'
import { PeptidPlan, PeptidProdukt } from './PeptidAnsatz'
import { ansatzNummer } from '../../shared/kopie'
import { BeschreibungsFeld } from './Beschreibung'
import { Bearbeitbar } from './Bearbeitbar'
import { Rohdaten } from './Rohdaten'
import { Bilder } from './Bilder'
import { Literatur } from './Literatur'
import { ohneHerkunft, pfadText, setzeOderEntferne, umkehrung, wertText, type Aendern } from './bearbeiten'
import { ClaudeZeichen, claudeText } from './ClaudeZeichen'
import { api } from './api'
import { speichernBeginnt, speichernEndet } from './speicherstand'
import { kopfStil, markenStil } from './farben'
import { GeltungSchalter } from './GeltungSchalter'
import { geltungVon, schaltbar, umschaltFrage, umschalten, zusammenfuehrbar } from '../../shared/geltung'
import { Kasten, type Ziehen } from './Kasten'
import { GriffKnopf, useSortieren, type Griff } from './Verschieben'
import { aufbauMitFolge, ordneTeile } from '../../shared/aufbau'
import { NummerAendern } from './NummerAendern'
import { t } from '../../shared/sprache'
import { BAUSTEINE, basisVon, bausteineVon, feldVon, fehlendeBausteine, MEHRFACH_FELDER, mitBaustein, nummerVon, PEPTID_TEILE, STANDARD_ORGANISCH, TABELLEN, type Baustein, type BausteinId, type MehrfachBaustein } from '../../shared/bausteine'
import { Tipp } from './Bearbeitbar'
import { BausteinVorschau } from './BausteinVorschau'
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'
import { Ablauf, Material, Platte } from './Bausteine'
import { StoppuhrBaustein } from './StoppuhrBaustein'

type Props = {
  eintrag: Eintrag
  projekte: Projekt[]
  projektFarbe: string
  nurLesen: boolean
  beiGespeichert: (e: Eintrag) => void
  kopieren?: () => void // neuen Eintrag mit diesem als Vorlage anlegen
  imStammbaum?: () => void // Übersicht öffnen, mit diesem Eintrag im Blick
  umbenannt?: (ordner: string) => void // Nummer geändert: Liste neu laden und den Eintrag unter dem neuen Ordner öffnen
  ansatzLoeschen?: (ansatzId: string) => void // Rückfrage zum Löschen eines Ansatzes öffnen (AnsatzLoeschen.tsx)
}

type Zeile = Record<string, unknown>

// Ein Speicherschritt: Felder ändern oder die Beschreibung ersetzen
type Schritt = { art: 'felder'; aenderungen: Aenderung[] } | { art: 'text'; alt: string; neu: string }

type KonfliktZustand =
  | { art: 'felder'; konflikte: Konflikt[]; eintrag: Eintrag; schritt: Schritt; was: string }
  | { art: 'text'; jetzt: string; eintrag: Eintrag; schritt: Extract<Schritt, { art: 'text' }>; was: string }

function liste(v: unknown): Zeile[] {
  return Array.isArray(v) ? v.filter((x): x is Zeile => !!x && typeof x === 'object') : []
}

function text(v: unknown): string {
  return v === undefined || v === null ? '' : String(v)
}

// Buchstaben der Ansätze in ihrer Reihenfolge, zum Vergleich zweier Fassungen
const ansatzFolge = (felder: Record<string, unknown>) => liste(felder.ansaetze).map((a) => text(a.id)).join('|')

function Html({ quelle, ordner }: { quelle: string; ordner?: string }) {
  return <div className="text" dangerouslySetInnerHTML={{ __html: alsHtml(quelle, ordner) }} />
}

// Claude-Karten einklappbar (Wunsch vom 07.11.2026, P7): zugeklappt Titel, Art und Datum und nur die fett
// gesetzte Kernaussage (ältere Karten ohne Fettes: der erste Satz), aufgeklappt die ganze Karte
function ClaudeKarten({ inhalt, ordner }: { inhalt: string; ordner: string }) {
  const { vorspann, karten: liste } = useMemo(() => karten(inhalt), [inhalt])
  const [offen, setOffen] = useState<Set<number>>(new Set())
  const umschalten = (i: number) =>
    setOffen((o) => {
      const n = new Set(o)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })
  return (
    <>
      {/* Zeilen vor den Karten (z. B. „Im Gedächtnis: …“) klein und grau (08.11.2026) */}
      {vorspann && (
        <div className="claude-vorspann">
          <Html quelle={vorspann} ordner={ordner} />
        </div>
      )}
      {liste.map((k, i) => {
        const auf = offen.has(i)
        return (
          <div key={`${i}-${k.titel}`} className={'claude-karte' + (auf ? ' auf' : '')}>
            <button type="button" className="claude-karte-kopf" aria-expanded={auf} onClick={() => umschalten(i)} title={auf ? t('Zuklappen') : t('Aufklappen')}>
              <svg className="claude-karte-pfeil" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
              <span className="claude-karte-titel">{k.titel}</span>
              {k.meta && !auf && <span className="claude-karte-meta">{k.meta.split(' · ').slice(0, 2).join(' · ')}</span>}
            </button>
            {auf ? (
              <Html quelle={k.rumpf} ordner={ordner} />
            ) : (
              k.kern && (
                <p className={'claude-karte-kern' + (k.fett ? '' : ' normal')} onClick={() => umschalten(i)}>
                  {k.kern}
                </p>
              )
            )}
          </div>
        )
      })}
    </>
  )
}

// Bausteine im Kasten Reaktion (die Tabelle mit Beschreibung seit 09.11.2026 statt der Stofftabelle)
const REAKTION: string[] = ['schema', 'stoffe', 'stufen', 'stufenkarte', 'peptid']

// Abschnitte der Notiz auf die festen Bereiche verteilen
function verteile(abschnitte: Abschnitt[]) {
  const finde = (namen: string[]) => abschnitte.filter((a) => namen.includes(a.titel.toLowerCase()))
  const daten = finde(['analytik', 'daten'])
  const claude = finde(['claude'])
  const dateien = finde(['dateien'])
  const ansatz = finde(['ansatz'])
  const rest = abschnitte.filter((a) => ![...daten, ...claude, ...dateien, ...ansatz].includes(a))
  return { ansatz, rest, daten, claude, dateien }
}

function KonfliktAnzeige({ k, felder, meineUebernehmen, verwerfen }: { k: KonfliktZustand; felder: Zeile; meineUebernehmen: () => void; verwerfen: () => void }) {
  const nurWerte = k.art === 'text' || k.konflikte.every((x) => x.art === 'wert')
  return (
    <div className="konflikt" role="alert">
      <p>
        <strong>{t('Nicht gespeichert: {was}.', { was: k.was })}</strong>{' '}
        {t('Der Eintrag wurde inzwischen anderswo geändert (anderer Rechner oder ein anderes Programm), und zwar an derselben Stelle. Was dort sonst geändert wurde, ist übernommen.')}
      </p>
      {k.art === 'felder' ? (
        <div className="tabelle-rahmen">
          <table className="tabelle">
            <thead>
              <tr>
                <th>{t('Feld')}</th>
                <th>{t('vorher')}</th>
                <th>{t('jetzt in der Datei')}</th>
                <th>{t('deine Eingabe')}</th>
              </tr>
            </thead>
            <tbody>
              {k.konflikte.map((x, i) => (
                <tr key={i}>
                  <td>{pfadText(felder, x.pfad)}</td>
                  <td>{x.art === 'zeile' ? t('Zeilen verschoben') : wertText(x.vorher)}</td>
                  <td>{wertText(x.jetzt)}</td>
                  <td>{wertText(x.meins)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-vergleich">
          <div>
            <p className="klein">{t('jetzt in der Datei')}</p>
            <pre>{k.jetzt}</pre>
          </div>
          <div>
            <p className="klein">{t('deine Fassung')}</p>
            <pre>{k.schritt.neu}</pre>
          </div>
        </div>
      )}
      <div className="knoepfe">
        {nurWerte && (
          <button type="button" className="knopf" onClick={meineUebernehmen}>
            {k.art === 'text' ? t('Meine Fassung speichern') : t('Meine Eingabe übernehmen')}
          </button>
        )}
        <button type="button" className="knopf zweit" onClick={verwerfen}>
          {t('Die Fassung aus der Datei behalten')}
        </button>
      </div>
      {!nurWerte && <p className="klein">{t('Weil sich Zeilen verschoben haben, könnte deine Eingabe in der falschen Zeile landen. Bitte noch einmal eintragen.')}</p>}
    </div>
  )
}

export function EintragAnsicht({ eintrag, projekte, projektFarbe, nurLesen, beiGespeichert, kopieren, imStammbaum, umbenannt, ansatzLoeschen }: Props) {
  const v2 = istFormat2(eintrag.felder)
  const kann = v2 && !nurLesen
  const aktuell = useRef(eintrag)
  const kette = useRef<Promise<void>>(Promise.resolve())
  const kopfRef = useRef<HTMLElement>(null)
  // Reiter der Ansätze unter dem Banner (Stoechiometrie.tsx, ReaktionsKarten.ansatzReiter)
  const [reiterOrt, setReiterOrt] = useState<HTMLDivElement | null>(null)

  // Höhe des festen Kopfs als CSS-Variable: die Formatierleiste der Beschreibung bleibt beim Blättern darunter stehen
  // (mit den Reitern der Ansätze darunter; --kopf-banner: nur der Banner, dort kleben die Reiter)
  useEffect(() => {
    const k = kopfRef.current
    const wurzel = k?.parentElement
    if (!k || !wurzel) return
    const ro = new ResizeObserver(() => {
      wurzel.style.setProperty('--kopf-banner', `${k.offsetHeight}px`)
      wurzel.style.setProperty('--kopf-hoehe', `${k.offsetHeight + (reiterOrt?.offsetHeight ?? 0)}px`)
    })
    ro.observe(k)
    if (reiterOrt) ro.observe(reiterOrt)
    return () => ro.disconnect()
  }, [reiterOrt])
  const [ausstehend, setAusstehend] = useState<Schritt[]>([])
  // Platz im Kopf für das ⓘ der Stöchiometrie (Stoechiometrie.tsx, ReaktionsKarten.hinweise)
  const [hinweisOrt, setHinweisOrt] = useState<HTMLSpanElement | null>(null)
  const [ansatzOrt, setAnsatzOrt] = useState<HTMLDivElement | null>(null)
  const [verlauf, setVerlauf] = useState<{ was: string; schritt: Schritt }[]>([])
  // Wiederherstellen (Strg+Y): was zuletzt rückgängig gemacht wurde; eine neue Änderung leert die Liste
  const [vorwaerts, setVorwaerts] = useState<{ was: string; schritt: Schritt }[]>([])
  const [status, setStatus] = useState<{ text: string; fehler?: boolean } | null>(null)
  const [konflikt, setKonflikt] = useState<KonfliktZustand | null>(null)
  const [umstellung, setUmstellung] = useState<UmstellungsVorschau | null>(null)
  const [umstellFehler, setUmstellFehler] = useState('')

  const vorschauLaden = async () => {
    const r = await api.umstellenVorschau(eintrag.ordner)
    if ('fehler' in r) setUmstellFehler(r.fehler)
    else setUmstellung(r)
  }

  useEffect(() => {
    // Kam die Fassung von außen (anderswo gespeichert, Ansatz gelöscht) und sind die Ansätze nicht mehr dieselben,
    // zeigen ältere Schritte auf falsche Stellen: Rückgängig und Wiederherstellen fangen neu an
    if (eintrag !== aktuell.current && ansatzFolge(eintrag.felder) !== ansatzFolge(aktuell.current.felder)) {
      setVerlauf([])
      setVorwaerts([])
    }
    aktuell.current = eintrag
  }, [eintrag])

  // Jeder Schritt wird sofort gespeichert, einer nach dem anderen, immer auf die zuletzt gelesene Fassung.
  // merken: 'neu' (eigene Änderung: Umkehrung in den Verlauf, Wiederherstellen leeren), 'rueck' (Rückgängig: Umkehrung
  // zum Wiederherstellen), 'vor' (Wiederherstellen: Umkehrung wieder in den Verlauf), false (nichts merken)
  const fuehreAus = (schritt: Schritt, was: string, merken: 'neu' | 'rueck' | 'vor' | false) => {
    setAusstehend((a) => [...a, schritt])
    setStatus({ text: t('Speichert …') })
    speichernBeginnt()
    kette.current = kette.current
      .then(async () => {
        const e = aktuell.current
        const umkehr: Schritt | null =
          schritt.art === 'text'
            ? { art: 'text', alt: schritt.neu, neu: schritt.alt }
            : ((u) => (u ? { art: 'felder' as const, aenderungen: u } : null))(umkehrung(e.felder, schritt.aenderungen))
        const r =
          schritt.art === 'felder'
            ? await api.speichern(e.ordner, e.stempel, schritt.aenderungen)
            : await api.speichernBeschreibung(e.ordner, e.stempel, schritt.alt, schritt.neu)
        if (r.ok) {
          aktuell.current = r.eintrag
          beiGespeichert(r.eintrag)
          setStatus({ text: r.zusammengefuehrt ? t('Gespeichert, mit Änderungen von anderswo zusammengeführt') : t('Gespeichert') })
          // nach einer nicht umkehrbaren Änderung (Zeile entfernt) passen ältere Schritte nicht mehr sicher
          if (merken === 'neu' || merken === 'vor') setVerlauf((v) => (umkehr ? [...v.slice(-29), { was, schritt: umkehr }] : []))
          if (merken === 'neu') setVorwaerts([])
          if (merken === 'rueck') setVorwaerts((v) => (umkehr ? [...v.slice(-29), { was, schritt: umkehr }] : []))
        } else if ('konflikte' in r) {
          setStatus(null)
          setKonflikt({ art: 'felder', konflikte: r.konflikte, eintrag: r.eintrag, schritt, was })
        } else if ('textKonflikt' in r && schritt.art === 'text') {
          setStatus(null)
          setKonflikt({ art: 'text', jetzt: r.textKonflikt, eintrag: r.eintrag, schritt, was })
        } else {
          setStatus({ text: 'fehler' in r ? r.fehler : t('Nicht gespeichert.'), fehler: true })
        }
      })
      .catch((x) => setStatus({ text: String(x), fehler: true }))
      .finally(() => {
        setAusstehend((a) => a.slice(1))
        speichernEndet()
      })
  }

  const aendern: Aendern | null = kann ? (aenderungen, was) => fuehreAus({ art: 'felder', aenderungen }, was, 'neu') : null
  const setzeKopf = (feld: string, was: string) =>
    kann ? (w: string) => aendern!([w ? { art: 'setze', pfad: [feld], wert: w } : { art: 'entferne', pfad: [feld] }, ...ohneHerkunft(f, [feld])], was) : null
  // Kopffeld zuletzt von Claude geändert (herkunft oben im Kopf)
  const kopfVonClaude = (feld: string) => !!f.herkunft && typeof f.herkunft === 'object' && (f.herkunft as Record<string, unknown>)[feld] === 'claude'

  const rueckgaengig = () => {
    const letzter = verlauf[verlauf.length - 1]
    if (!letzter) return
    setVerlauf((v) => v.slice(0, -1))
    fuehreAus(letzter.schritt, letzter.was, 'rueck')
  }
  const wiederherstellen = () => {
    const letzter = vorwaerts[vorwaerts.length - 1]
    if (!letzter) return
    setVorwaerts((v) => v.slice(0, -1))
    fuehreAus(letzter.schritt, letzter.was, 'vor')
  }

  // Strg+Z / Strg+Y (auch Strg+Umschalt+Z) für alle Änderungen am Eintrag (Wunsch); in Eingabefeldern und im
  // Editor der Beschreibung gilt deren eigenes Rückgängig
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const k = e.key.toLowerCase()
      if (k !== 'z' && k !== 'y') return
      const ziel = e.target as HTMLElement | null
      if (ziel?.closest?.('input, textarea, select, [contenteditable="true"], .cm-editor, .ProseMirror, .zeichner')) return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) wiederherstellen()
      else rueckgaengig()
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  })

  const loeseKonflikt = (meine: boolean) => {
    if (!konflikt) return
    aktuell.current = konflikt.eintrag
    beiGespeichert(konflikt.eintrag)
    setKonflikt(null)
    if (!meine) return
    if (konflikt.art === 'text') fuehreAus({ art: 'text', alt: konflikt.jetzt, neu: konflikt.schritt.neu }, konflikt.was, 'neu')
    else fuehreAus(konflikt.schritt, konflikt.was, 'neu')
  }

  // Angezeigt wird der Stand mit den noch laufenden Schritten, damit nichts zurückspringt
  const f = useMemo(
    () => wendeAufWerteAn(eintrag.felder, ausstehend.flatMap((s) => (s.art === 'felder' ? s.aenderungen : []))),
    [eintrag.felder, ausstehend]
  )
  // Gewählter Ansatz (Spalte „Ansatz“ im Kopf, Seitenleiste). Seit 10.11.2026 hat jeder Ansatz seine eigene Beschreibung
  // und seine eigenen Bilder (shared/ansatzInhalt.ts; Rückmeldung vom 09.11.2026: „Neue ‚leere Ansätze‘ haben trotzdem Bilder
  // und Beschreibung übernommen“). Daten bleiben beim Eintrag.
  const [ansatzWahl] = useAnsatzWahl(eintrag.ordner)
  const ansatzListe = v2 ? liste(f.ansaetze) : []
  const ai = Math.max(0, Math.min(ansatzWahl, ansatzListe.length - 1))
  const fRef = useRef(f)
  fRef.current = f
  const letzterText = [...ausstehend].reverse().find((s) => s.art === 'text') as Extract<Schritt, { art: 'text' }> | undefined
  const beschreibung = letzterText ? letzterText.neu : beschreibungAus(eintrag.text)
  const ordnerPfad = `Laborbuch/${eintrag.ordner}`
  const [wegFrage, setWegFrage] = useState<string | null>(null)
  const [wegWahl, setWegWahl] = useState<BausteinId[]>([])
  const [dazuOffen, setDazuOffen] = useState(false)

  const edukte = v2 ? [] : liste(f.edukte)
  const produkte = v2 ? [] : liste(f.produkte)
  const { vorspann, abschnitte } = teileAbschnitte(eintrag.text)
  const b = verteile(abschnitte)
  // Abschnitt "Dateien" ohne eingebettete Bilder (die zeigt der Bilder-Teil oben in "Daten")
  const weitereDateien = b.dateien.map((a) => ({ ...a, inhalt: ohneBilder(a.inhalt) })).filter((a) => a.inhalt.trim())
  const titel = v2 ? text(f.titel) : eintrag.titel
  const datum = v2 ? text(f.datum) : eintrag.datum
  const projekt = v2 ? text(f.projekt) : eintrag.projekt
  const projektOptionen = projekte.map((p) => ({ wert: p.name, text: p.name }))
  const produktIds = v2 ? liste(f.ansaetze).flatMap((a) => liste(a.produkte).map((p) => text(p.id)).filter(Boolean)) : []
  // Bausteine des Eintrags (shared/bausteine.ts) in ihrer Reihenfolge; Schema, Stofftabelle (mit den Produkten) und
  // Peptid bilden die Gruppe Reaktion. Bilder und Daten sind seit den Karten zwei eigene (Rückmeldung vom 09.11.2026: „also
  // wirklich alle Module“), vorher ein gemeinsamer Kasten. Claude steht immer unten
  const bs: BausteinId[] = v2 ? bausteineVon(f) : STANDARD_ORGANISCH
  // Messungen im Rohdaten-Ordner, wenn der Baustein „Daten“ fehlt (Durchsicht vom 17.11.2026, Befund 5)
  const ohneDaten = !bs.includes('daten')
  const fruehereNr = Array.isArray(f.nr_frueher) ? f.nr_frueher.map(String).join(' ') : ''
  const [messungen, setMessungen] = useState(0)
  useEffect(() => {
    setMessungen(0)
    if (!ohneDaten) return
    let ab = false
    api
      .rohdatenSuchen(fruehereNr ? [eintrag.nr, ...fruehereNr.split(' ')] : eintrag.nr)
      .then((r) => !ab && setMessungen(r.funde.length))
      .catch(() => undefined)
    return () => {
      ab = true
    }
  }, [eintrag.ordner, eintrag.nr, fruehereNr, ohneDaten])
  const gruppen: string[] = []
  for (const x of bs) {
    const g = REAKTION.includes(x) ? 'reaktion' : x
    if (!gruppen.includes(g)) gruppen.push(g)
  }
  // Bausteine herausnehmen und wieder dazunehmen (Rückmeldung vom 07.11.2026: „Alle Module sollten auch auf Nachfrage wieder
  // löschbar sein innerhalb des Laborbuchs“). Geändert wird nur die Liste bausteine im Kopf; was in einem Baustein
  // steht, bleibt gespeichert und ist wieder da, wenn man ihn wieder dazunimmt.
  const derGruppe = (g: string): BausteinId[] => bs.filter((x) => (g === 'reaktion' ? REAKTION.includes(x) : x === g))
  const setzeBausteine = (neu: BausteinId[], was: string) => aendern?.([{ art: 'setze', pfad: ['bausteine'], wert: neu }], was)
  // weitere Kopien heißen „Stoppuhr 2“, „Beschreibung 3“ …
  const bausteinName = (b: BausteinId) => {
    const name = t(BAUSTEINE.find((x) => x.id === basisVon(b))?.name ?? b)
    return nummerVon(b) > 1 ? `${name} ${nummerVon(b)}` : name
  }
  // Sicht einer weiteren Kopie auf den Eintrag: ihre Felder (stoppuhr_2 …) unter den gewohnten Namen, und jede Änderung
  // geht an ihre Felder zurück. So arbeiten Stoppuhr, Literatur und Material unverändert auch als Kopie.
  // je: das Modul gilt je Ansatz (geltung.ts); dann liegen die Felder beim gewählten Ansatz, beim ersten im Kopf
  const kopieSicht = (basis: MehrfachBaustein, n: number, je = false): { felder: Record<string, unknown>; aendern: Aendern | null } => {
    const namen: readonly string[] = MEHRFACH_FELDER[basis]
    const ziel = je ? ai : 0
    const quelle: Record<string, unknown> = ziel > 0 ? ((ansatzListe[ziel] ?? {}) as Record<string, unknown>) : f
    const felder: Record<string, unknown> = { ...f }
    for (const x of namen) {
      const w = quelle[feldVon(x, n)]
      if (w === undefined) delete felder[x]
      else felder[x] = w
    }
    const um = (p: Pfad): Pfad => (typeof p[0] === 'string' && namen.includes(p[0]) ? [...(ziel > 0 ? ['ansaetze', ziel] : []), feldVon(p[0], n), ...p.slice(1)] : p)
    return { felder, aendern: aendern ? (ae, was) => aendern(ae.map((x) => ({ ...x, pfad: um(x.pfad) })), was) : null }
  }
  // gemeinsam für alle Ansätze oder je Ansatz (Wunsch vom 18.11.2026): Seitenstreifen und Schalter nur bei mehreren
  // Ansätzen; je Ansatz in der Projektfarbe, für alle grau
  const mehrereAnsaetze = v2 && ansatzListe.length > 1
  const jeAnsatz = (id: string) => mehrereAnsaetze && geltungVon(f, id) === 'je'
  const geltungKlasse = (id: string) => (mehrereAnsaetze ? (geltungVon(f, id) === 'je' ? 'geltung-je' : 'geltung-alle') : undefined)
  const schalterFuer = (id: string, name: string): ReactNode => {
    if (!mehrereAnsaetze || !schaltbar(id)) return null
    const namen = ansatzListe.map((a, i) => ansatzTitel(a, i))
    const fr = umschaltFrage(f, id, beschreibung)
    const je = geltungVon(f, id) === 'je'
    return (
      <GeltungSchalter
        name={name}
        je={je}
        frage={fr ? { ziel: fr.ziel, andere: fr.andere.map((i) => namen[i]), leere: fr.leere.map((i) => namen[i]), zusammen: zusammenfuehrbar(id) } : null}
        umschalten={
          kann && aendern
            ? (wahl) => {
                const ueberschriften = ansatzListe.map((a, i) => ansatzTitel(a, i) + (text(a.titel) ? ` · ${text(a.titel)}` : ''))
                const r = umschalten(f, id, wahl, ueberschriften, beschreibung)
                const was = je ? t('{name} für alle Ansätze', { name }) : t('{name} je Ansatz', { name })
                if (r.textNeu !== undefined) fuehreAus({ art: 'text', alt: beschreibung, neu: r.textNeu }, was, 'neu')
                aendern(r.aenderungen, was)
              }
            : null
        }
      />
    )
  }
  // Reihenfolge der Kästen und Karten ändern (Rückmeldung vom 09.11.2026: „die Reihenfolge der Module … verändern können“, dann
  // nach seinem Video „Reaktion und Stöchiometrie sind immernoch nicht getrennt, sodass ich ein anderes Modul nicht
  // dazwischen schieben kann“): eine Liste aus den Modulen und den Karten der Reaktion (r:schema:1, r:stoffe:2 …). Die
  // ganze Folge steht im Kopf unter anordnung (shared/aufbau.ts: ordneTeile, aufbauMitFolge), die Bausteine in der Folge
  // ihres ersten Auftretens unter bausteine. Ohne anordnung gilt bausteine, die Reaktion an ihrer Stelle in der Folge ihrer
  // Ansätze (aufbau).
  const kartenListe = (r: ReaktionsKarten | null) =>
    ordneTeile(
      gruppen.flatMap((g) => (g === 'reaktion' && r ? r.teile.map((k) => `r:${k}`) : [g])),
      f.anordnung
    )
  const legeKarten = (neu: string[]) => {
    const neueGruppen: string[] = []
    for (const k of neu) {
      const g = k.startsWith('r:') ? 'reaktion' : k
      if (!neueGruppen.includes(g)) neueGruppen.push(g)
    }
    const neuBs = neueGruppen.flatMap(derGruppe)
    const ae: Aenderung[] = []
    if (neuBs.join() !== bs.join()) ae.push({ art: 'setze', pfad: ['bausteine'], wert: neuBs })
    ae.push({ art: 'setze', pfad: ['anordnung'], wert: aufbauMitFolge(f.anordnung, neu) })
    aendern?.(ae, t('Reihenfolge geändert'))
  }
  // Einwaage und Checkliste gehören zur Peptidsynthese und lassen sich nicht allein herausnehmen (shared/bausteine.ts)
  const wegKnopf = (g: string) =>
    aendern && v2 && !PEPTID_TEILE.includes(g as Baustein)
      ? () => {
          setWegFrage(g)
          setWegWahl(derGruppe(g))
        }
      : undefined
  const wegFrageFuer = (g: string) => {
    if (wegFrage !== g) return null
    const teile = derGruppe(g)
    return (
      <div className="baustein-frage" role="alertdialog" aria-label={t('Baustein herausnehmen')} onKeyDown={(e) => e.key === 'Escape' && setWegFrage(null)}>
        <p>{teile.length === 1 ? t('„{name}“ aus diesem Eintrag nehmen?', { name: bausteinName(teile[0]) }) : t('Was soll aus diesem Eintrag heraus?')}</p>
        {teile.length > 1 && (
          <div className="baustein-frage-wahl">
            {teile.map((b) => (
              <label key={b}>
                <input type="checkbox" checked={wegWahl.includes(b)} onChange={(e) => setWegWahl((w) => (e.target.checked ? [...w, b] : w.filter((x) => x !== b)))} />
                {bausteinName(b)}
              </label>
            ))}
          </div>
        )}
        <p className="klein">{t('Was darin steht, bleibt im Eintrag gespeichert und ist wieder da, wenn du den Baustein wieder dazunimmst.')}</p>
        <div className="baustein-frage-knoepfe">
          <button
            type="button"
            className="knopf gefahr"
            disabled={!wegWahl.length}
            autoFocus
            onClick={() => {
              setzeBausteine(
                bs.filter((x) => !wegWahl.includes(x)),
                t('{namen} herausgenommen', { namen: wegWahl.map(bausteinName).join(', ') })
              )
              setWegFrage(null)
            }}
          >
            {t('Herausnehmen')}
          </button>
          <button type="button" className="knopf zweit" onClick={() => setWegFrage(null)}>
            {t('Abbrechen')}
          </button>
        </div>
      </div>
    )
  }
  const fehlend = v2 ? fehlendeBausteine(bs, f.synthese === 'peptid') : []

  const reaktionGruppe = v2 && f.synthese !== 'peptid'
  const reaktionTitel =
    v2 && f.synthese === 'peptid' ? t('Peptidsynthese') : !bs.includes('schema') ? t('Stöchiometrie') : !bs.includes('stoffe') && !bs.includes('stufen') && !bs.includes('stufenkarte') ? t('Reaktion') : t('Reaktion und Stöchiometrie')

  const ablegen = async (datei: File): Promise<string | null> => {
    const r = await api.dateiAblegen(eintrag.ordner, datei.name || 'image.png', new Uint8Array(await datei.arrayBuffer()))
    if ('fehler' in r) {
      setStatus({ text: r.fehler, fehler: true })
      return null
    }
    return r.pfad
  }
  // Bild, das in die Beschreibung eines weiteren Ansatzes eingefügt wird, gehört zu diesem Ansatz
  const ablegenZu = (i: number) => async (datei: File): Promise<string | null> => {
    const pfad = await ablegen(datei)
    const vorn = `${ordnerPfad}/`
    if (pfad && i > 0 && aendern && pfad.startsWith(vorn)) {
      const ae = bildZuAnsatz(fRef.current, pfad.slice(vorn.length), i)
      if (ae.length) aendern(ae, t('Bilder'))
    }
    return pfad
  }
  const ausEingang = async (name: string): Promise<{ pfad: string; text?: string } | null> => {
    const r = await api.ausEingang(eintrag.ordner, name)
    if ('fehler' in r) {
      setStatus({ text: r.fehler, fehler: true })
      return null
    }
    return r
  }

  // weitere Kopie eines Moduls (Beschreibung 2, Stoppuhr 2 …) als eigener Kasten
  const kopie = (g: string, ziehen?: Ziehen): ReactNode => {
    const id = g as BausteinId
    const basis = basisVon(id) as MehrfachBaustein
    const n = nummerVon(id)
    const name = bausteinName(id)
    const dom = `${basis}-${n}`
    let rumpf: ReactNode
    if (basis === 'beschreibung') {
      // wie die erste Beschreibung je Ansatz: beim ersten im Kopf, bei jedem weiteren am Ansatz (Rückmeldung vom
      // 18.11.2026: keine gemeinsame Beschreibung für alle Ansätze)
      const feld = feldVon('beschreibung', n)
      const beim = jeAnsatz(g) && ai > 0
      const pfad = beim ? ['ansaetze', ai, feld] : [feld]
      const wert = beim ? ansatzListe[ai]?.[feld] : f[feld]
      const inhalt = typeof wert === 'string' ? wert : ''
      rumpf = kann ? (
        <BeschreibungsFeld
          key={`${eintrag.ordner}|${g}|${beim ? text(ansatzListe[ai].id) : ''}`}
          text={inhalt}
          ordner={ordnerPfad}
          speichern={(_alt, neu) => aendern!([setzeOderEntferne(pfad, neu.trim() ? neu : undefined)], name)}
          ablegen={beim ? ablegenZu(ai) : ablegen}
          ausEingang={ausEingang}
        />
      ) : inhalt ? (
        <Html quelle={inhalt} ordner={ordnerPfad} />
      ) : (
        <p className="klein">{t('Noch keine Beschreibung.')}</p>
      )
    } else {
      const je = jeAnsatz(g)
      const s = kopieSicht(basis, n, je)
      const sk = `${eintrag.ordner}|${g}|${je ? ai : ''}`
      rumpf =
        basis === 'stoppuhr' ? (
          <StoppuhrBaustein key={sk} felder={s.felder} aendern={s.aendern} />
        ) : basis === 'literatur' ? (
          <Literatur key={sk} felder={s.felder} aendern={s.aendern} titel={name} kopfId={`h-${dom}`} />
        ) : (
          <Material key={sk} felder={s.felder} aendern={s.aendern} />
        )
    }
    return (
      <Kasten key={g} id={dom} titel={name} weg={wegKnopf(g)} oben={wegFrageFuer(g)} ziehen={ziehen} className={geltungKlasse(g)} schalter={schalterFuer(g, name)}>
        {basis !== 'literatur' && (
          <div className="panel-kopf">
            <h2 id={`h-${dom}`}>{name}</h2>
          </div>
        )}
        {rumpf}
      </Kasten>
    )
  }
  // ein Modul als Kasten (Reaktion nur als Peptidsynthese oder im alten Format)
  const kasten = (g: string, ziehen?: Ziehen): ReactNode => {
          if (nummerVon(g as BausteinId) > 1) return kopie(g, ziehen)
          if (g === 'reaktion')
            return (
        <Kasten
          key="reaktion"
          id="reaktion"
          titel={reaktionTitel}
          // nur Peptidsynthese und altes Format; sonst liegen die Karten der Reaktion einzeln zwischen den Modulen
          weg={wegKnopf('reaktion')}
          oben={wegFrageFuer('reaktion')}
          ziehen={ziehen}
          className={geltungKlasse('reaktion')}
        >
          {v2 ? (
            <StoechiometrieV2
              key={eintrag.ordner}
              felder={f}
              nr={eintrag.nr}
              ordner={eintrag.ordner}
              aendern={aendern}
              teile={{ schema: bs.includes('schema'), stoffe: bs.includes('stoffe'), stufen: bs.includes('stufen'), stufenkarte: bs.includes('stufenkarte'), peptidplan: bs.includes('peptidplan'), peptidprodukt: bs.includes('peptidprodukt') }}
              ablegen={nurLesen ? null : ablegen}
              herausnehmen={aendern && v2 ? (b) => setzeBausteine(bs.filter((x) => x !== b), t('{namen} herausgenommen', { namen: bausteinName(b) })) : null}
              ansatzLoeschen={kann && ansatzLoeschen ? ansatzLoeschen : null}
              kopfOrte={f.synthese === 'peptid' ? { hinweis: hinweisOrt, ansatz: ansatzOrt, reiter: reiterOrt } : null}
            />
          ) : (
            <>
              <h2 id="h-reaktion">{t('Reaktion und Stöchiometrie')}</h2>
              {text(f.bedingungen) && (
                <p className="bedingungen">
                  <strong>{t('Bedingungen:')}</strong> {text(f.bedingungen)}
                </p>
              )}
              {eintrag.kopfFehler ? (
                <p className="kopf-fehler" role="alert">
                  <strong>{t('Der Kopf dieses Eintrags lässt sich nicht lesen.')}</strong> {eintrag.kopfFehler}. {t('Deshalb fehlen Tabelle und Felder, und der Eintrag wird nur gelesen. Ein früherer Stand lässt sich mit Rechtsklick auf den Eintrag › Ältere Fassung zurückholen; sonst die Stelle in der Datei berichtigen.')}
                </p>
              ) : (
                <p className="klein">{t('Eintrag im alten Format. Er wird hier nur gelesen, bearbeiten lässt er sich erst nach der Umstellung auf Format 2.')}</p>
              )}
              {!nurLesen && !umstellung && !eintrag.kopfFehler && (
                <button type="button" className="knopf-klein" onClick={vorschauLaden}>
                  {t('Auf Format 2 umstellen …')}
                </button>
              )}
              {umstellFehler && <p className="rohdaten-meldung">{umstellFehler}</p>}
              {umstellung && (
                <UmstellenVorschau
                  ordner={eintrag.ordner}
                  vorschau={umstellung}
                  umgestellt={(e) => {
                    setUmstellung(null)
                    beiGespeichert(e)
                  }}
                  schliessen={() => setUmstellung(null)}
                />
              )}
              {edukte.length > 0 && (
                <div className="tabelle-rahmen">
                  <table className="tabelle">
                    <thead>
                      <tr>
                        <th>{t('Edukt')}</th>
                        <th>{t('Quelle')}</th>
                        <th className="r">M [g/mol]</th>
                        <th className="r">m [mg]</th>
                        <th className="r">n [µmol]</th>
                      </tr>
                    </thead>
                    <tbody>
                      {edukte.map((e, i) => {
                        const mw = zahl(e.mw)
                        const mg = zahl(e.menge_mg)
                        const umol = mw && mg !== null ? (mg / mw) * 1000 : null
                        return (
                          <tr key={i}>
                            <td>{text(e.name)}</td>
                            <td>{text(e.quelle)}</td>
                            <td className="r">{text(e.mw)}</td>
                            <td className="r">{text(e.menge_mg)}</td>
                            <td className="r ber" title={t('berechnet aus m und M')}>
                              {umol !== null ? deutsch(umol, 1) : ''}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {produkte.length > 0 && (
                <div className="tabelle-rahmen">
                  <table className="tabelle">
                    <thead>
                      <tr>
                        <th>{t('Produkt')}</th>
                        <th className="r">M [g/mol]</th>
                        <th className="r">{t('Ausbeute [mg]')}</th>
                        <th className="r">{t('Ausbeute [%]')}</th>
                        <th>{t('Reinheit [%]')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {produkte.map((p, i) => (
                        <tr key={i}>
                          <td>
                            {text(p.id) && <span className="klein">{text(p.id)} </span>}
                            {text(p.name)}
                          </td>
                          <td className="r">{text(p.mw)}</td>
                          <td className="r">{text(p.ausbeute_mg)}</td>
                          <td className="r">{text(p.ausbeute_prozent)}</td>
                          <td>{reinheitOhneProzent(text(p.reinheit))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
          {b.ansatz.map((a) => (
            <div key={a.titel} className="unterbereich">
              <h3>{a.titel}</h3>
              <Html quelle={a.inhalt} ordner={ordnerPfad} />
            </div>
          ))}
        </Kasten>
            )
          if (g === 'beschreibung')
            return (
        <Kasten key="beschreibung" id="beschreibung" titel={t('Beschreibung')} weg={wegKnopf('beschreibung')} oben={wegFrageFuer('beschreibung')} ziehen={ziehen} className={geltungKlasse('beschreibung')} schalter={schalterFuer('beschreibung', t('Beschreibung'))}>
          <div className="panel-kopf">
            <h2 id="h-beschreibung">{t('Beschreibung')}</h2>
          </div>
          {ai > 0 && jeAnsatz('beschreibung') ? (
            // weiterer Ansatz: seine Beschreibung steht am Ansatz im Kopf der Notiz; der Schlüssel legt das Feld beim
            // Wechsel des Ansatzes neu an (das alte speichert dabei noch, was offen war)
            kann ? (
              <BeschreibungsFeld
                key={'ansatz-' + text(ansatzListe[ai].id)}
                text={ansatzBeschreibung(f, ai, '')}
                ordner={ordnerPfad}
                speichern={(_alt, neu) => aendern!([setzeOderEntferne(['ansaetze', ai, 'beschreibung'], neu.trim() ? neu : undefined)], t('Beschreibung'))}
                ablegen={ablegenZu(ai)}
                ausEingang={ausEingang}
              />
            ) : ansatzBeschreibung(f, ai, '') ? (
              <Html quelle={ansatzBeschreibung(f, ai, '')} ordner={ordnerPfad} />
            ) : (
              <p className="klein">{t('Noch keine Beschreibung.')}</p>
            )
          ) : kann ? (
            <BeschreibungsFeld
              key="ansatz-0"
              text={beschreibung}
              ordner={ordnerPfad}
              speichern={(alt, neu) => fuehreAus({ art: 'text', alt, neu }, t('Beschreibung'), 'neu')}
              ablegen={ablegen}
              ausEingang={ausEingang}
            />
          ) : (
            <>
              {vorspann && <Html quelle={vorspann} ordner={ordnerPfad} />}
              {b.rest.map((a) => (
                <div key={a.titel} className="unterbereich">
                  <h3>{a.titel}</h3>
                  <Html quelle={a.inhalt} ordner={ordnerPfad} />
                </div>
              ))}
              {!vorspann && !b.rest.length && <p className="klein">{t('Noch keine Beschreibung.')}</p>}
            </>
          )}
        </Kasten>
            )
          // Abschnitte „Daten“ und „Dateien“ aus dem Text der Notiz: bei den Daten, ohne Baustein Daten bei den Bildern
          const datenText = (
            <>
              {b.daten.map((a) => (
                <Html key={a.titel} quelle={a.inhalt} ordner={ordnerPfad} />
              ))}
              {weitereDateien.length > 0 && (
                <>
                  <h3 className="daten-weitere">{t('Weitere Dateien')}</h3>
                  {weitereDateien.map((a) => (
                    <Html key={a.titel} quelle={a.inhalt} ordner={ordnerPfad} />
                  ))}
                </>
              )}
            </>
          )
          if (g === 'bilder')
            return (
              <Kasten key="bilder" id="bilder" titel={t('Bilder')} weg={wegKnopf('bilder')} oben={wegFrageFuer('bilder')} ziehen={ziehen} className={geltungKlasse('bilder')} schalter={schalterFuer('bilder', t('Bilder'))}>
                <Bilder key={eintrag.ordner} ordner={eintrag.ordner} felder={v2 ? f : {}} aendern={v2 ? aendern : null} ablegen={!nurLesen} ansatz={jeAnsatz('bilder') ? ai : 0} fuerAlle={mehrereAnsaetze && !jeAnsatz('bilder')} />
                {!bs.includes('daten') && datenText}
              </Kasten>
            )
          if (g === 'daten')
            return (
              <Kasten key="daten" id="daten" titel={t('Daten')} weg={wegKnopf('daten')} oben={wegFrageFuer('daten')} ziehen={ziehen} className={geltungKlasse('daten')}>
                <Rohdaten key={eintrag.ordner} felder={v2 ? f : {}} nr={eintrag.nr} ordner={eintrag.ordner} aendern={aendern} produkte={produktIds} />
                {datenText}
              </Kasten>
            )
          if (g === 'literatur')
            return (
        <Kasten key="literatur" id="literatur" titel={t('Literatur')} weg={wegKnopf('literatur')} oben={wegFrageFuer('literatur')} ziehen={ziehen} className={geltungKlasse('literatur')} schalter={schalterFuer('literatur', t('Literatur'))}>
          {(() => {
            const s = kopieSicht('literatur', 1, jeAnsatz('literatur'))
            return <Literatur key={`${eintrag.ordner}|${jeAnsatz('literatur') ? ai : ''}`} felder={v2 ? s.felder : {}} aendern={s.aendern} />
          })()}
        </Kasten>
            )
          if (g === 'material')
            return (
              <Kasten key="material" id="material" titel={t('Material')} weg={wegKnopf('material')} oben={wegFrageFuer('material')} ziehen={ziehen} className={geltungKlasse('material')} schalter={schalterFuer('material', t('Material'))}>
                <div className="panel-kopf">
                  <h2 id="h-material">{t('Material')}</h2>
                </div>
                {(() => {
                  const s = kopieSicht('material', 1, jeAnsatz('material'))
                  return <Material key={`${eintrag.ordner}|${jeAnsatz('material') ? ai : ''}`} felder={s.felder} aendern={s.aendern} />
                })()}
              </Kasten>
            )
          if (g === 'ablauf')
            return (
              <Kasten key="ablauf" id="ablauf" titel={t('Ablauf')} weg={wegKnopf('ablauf')} oben={wegFrageFuer('ablauf')} ziehen={ziehen} className={geltungKlasse('ablauf')}>
                <div className="panel-kopf">
                  <h2 id="h-ablauf">{t('Ablauf')}</h2>
                </div>
                <Ablauf felder={f} aendern={aendern} />
              </Kasten>
            )
          if (g === 'peptidplan') {
            const a = ansatzListe[ai]
            if (!a) return null
            const name = ansatzTitel(a, ai)
            return (
              <Kasten key="peptidplan" id="peptidplan" titel={t('Einwaage und Checkliste')} ziehen={ziehen} className={geltungKlasse('peptidplan')}>
                <div className="panel-kopf">
                  <h2 id="h-peptidplan">
                    {t('Einwaage und Checkliste')}
                    {ansatzListe.length > 1 && <span className="panel-kopf-zusatz"> · {name}</span>}
                  </h2>
                </div>
                <PeptidPlan key={`${eintrag.ordner}:${ai}`} ansatz={a} ap={['ansaetze', ai]} nr={ansatzNummer(f, ai, eintrag.nr)} ansatzName={name} aendern={aendern} />
              </Kasten>
            )
          }
          if (g === 'peptidprodukt') {
            const a = ansatzListe[ai]
            if (!a) return null
            const name = ansatzTitel(a, ai)
            return (
              <Kasten key="peptidprodukt" id="peptidprodukt" titel={t('Produkt und Eigenschaften')} ziehen={ziehen} className={geltungKlasse('peptidprodukt')}>
                <div className="panel-kopf">
                  <h2 id="h-peptidprodukt">
                    {t('Produkt und Eigenschaften')}
                    {ansatzListe.length > 1 && <span className="panel-kopf-zusatz"> · {name}</span>}
                  </h2>
                </div>
                <PeptidProdukt key={`${eintrag.ordner}:${ai}`} ansatz={a} ap={['ansaetze', ai]} nr={ansatzNummer(f, ai, eintrag.nr)} ansatzName={name} aendern={aendern} />
              </Kasten>
            )
          }
          if (g === 'stoppuhr')
            return (
              <Kasten key="stoppuhr" id="stoppuhr" titel={t('Stoppuhr')} weg={wegKnopf('stoppuhr')} oben={wegFrageFuer('stoppuhr')} ziehen={ziehen} className={geltungKlasse('stoppuhr')} schalter={schalterFuer('stoppuhr', t('Stoppuhr'))}>
                <div className="panel-kopf">
                  <h2 id="h-stoppuhr">{t('Stoppuhr')}</h2>
                </div>
                {(() => {
                  const s = kopieSicht('stoppuhr', 1, jeAnsatz('stoppuhr'))
                  return <StoppuhrBaustein key={`${eintrag.ordner}|${jeAnsatz('stoppuhr') ? ai : ''}`} felder={s.felder} aendern={s.aendern} />
                })()}
              </Kasten>
            )
          if (g === 'platte')
            return (
              <Kasten key="platte" id="platte" titel={t('Platte')} weg={wegKnopf('platte')} oben={wegFrageFuer('platte')} ziehen={ziehen} className={geltungKlasse('platte')}>
                <div className="panel-kopf">
                  <h2 id="h-platte">{t('Platte')}</h2>
                </div>
                <Platte felder={f} aendern={aendern} />
              </Kasten>
            )
          return null
  }
  // eine Karte der Reaktion; über der ersten die Reiter der Ansätze und ⓘ, unter der letzten „+ Stufe“ usw.
  const reaktionsKarte = (r: ReaktionsKarten, k: string, griff: Griff | undefined, liste: string[]) => {
    const teil = k.slice(2)
    const alle = liste.filter((x) => x.startsWith('r:'))
    return (
      <div ref={griff?.ref} className="reaktion-platz">
        {alle[0] === k && r.kopf}
        <section className={'panel teil teil-' + teil.split(':')[0] + (griff ? ' mit-griff' : '') + (mehrereAnsaetze ? ' geltung-je' : '')} data-teil={teil} aria-label={r.titel(teil)}>
          {griff && <GriffKnopf griff={griff} titel={r.titel(teil)} className="teil-griff" />}
          {r.inhalt(teil)}
        </section>
        {alle[alle.length - 1] === k && r.leiste}
      </div>
    )
  }
  const darfZiehen = !!aendern && v2
  const zeige = (r: ReaktionsKarten | null) => (k: string, griff: Griff | undefined, liste: string[]) =>
    r && k.startsWith('r:') ? reaktionsKarte(r, k, griff, liste) : kasten(k, griff)
  const seite =
    reaktionGruppe && gruppen.includes('reaktion') ? (
      <StoechiometrieV2
        key={eintrag.ordner}
        felder={f}
        nr={eintrag.nr}
        ordner={eintrag.ordner}
        aendern={aendern}
        teile={{ schema: bs.includes('schema'), stoffe: bs.includes('stoffe'), stufen: bs.includes('stufen'), stufenkarte: bs.includes('stufenkarte'), peptidplan: bs.includes('peptidplan'), peptidprodukt: bs.includes('peptidprodukt') }}
        ablegen={nurLesen ? null : ablegen}
        herausnehmen={aendern && v2 ? (b) => setzeBausteine(bs.filter((x) => x !== b), t('{namen} herausgenommen', { namen: bausteinName(b) })) : null}
        ansatzLoeschen={kann && ansatzLoeschen ? ansatzLoeschen : null}
        alsKarten={(r) => (
          <>
            {hinweisOrt && createPortal(r.hinweise, hinweisOrt)}
            {reiterOrt && r.ansatzReiter && createPortal(r.ansatzReiter, reiterOrt)}
            <KartenSeite liste={kartenListe(r)} fertig={darfZiehen ? legeKarten : null} zeige={zeige(r)} />
          </>
        )}
      />
    ) : (
      <KartenSeite liste={kartenListe(null)} fertig={darfZiehen ? legeKarten : null} zeige={zeige(null)} />
    )

  return (
    <div className="eintrag-ansicht" style={markenStil(projektFarbe)}>
      <header className="kopf" ref={kopfRef} style={kopfStil(projektFarbe)}>
        {/* ohne Beschriftungen „Laborbuch-Nr.“, „Kurzbezeichnung“, „Datum“ (Wahl vom 19.11.2026, Entwurf 3 mit Symbol am
            Datum: „Gerne die Version von Heute, ohne Beschriftung, nur Datum kriegt ein Symbol“) */}
        <div className="kopf-links" aria-label={t('Laborbuch-Nr.')}>
          <span className="kopf-nr-zeile">
            <NummerAendern eintrag={eintrag} umbenannt={kann && umbenannt ? umbenannt : null} bereit={!ausstehend.length} felder={f} ansatz={ai} aendern={aendern} />
            {kopieren && v2 && (
              <button
                type="button"
                className="kopf-symbol"
                onClick={kopieren}
                aria-label={t('Als Vorlage kopieren')}
                title={t('Als Vorlage kopieren, ohne Mengen und Ergebnisse')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
                </svg>
              </button>
            )}
            {imStammbaum && (
              <button type="button" className="kopf-symbol" onClick={imStammbaum} aria-label={t('Im Stammbaum zeigen')} title={t('Im Stammbaum zeigen: woher die Stoffe kommen, wohin das Produkt geht')}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="2" y="3" width="6" height="5" rx="1" />
                  <rect x="2" y="16" width="6" height="5" rx="1" />
                  <rect x="16" y="9.5" width="6" height="5" rx="1" />
                  <path d="M8 5.5h3a2 2 0 0 1 2 2V10a2 2 0 0 0 2 2h1M8 18.5h3a2 2 0 0 0 2-2V14a2 2 0 0 1 2-2" />
                </svg>
              </button>
            )}
            <span className="kopf-hinweise" ref={setHinweisOrt} />
            {ohneDaten && messungen > 0 && (
              <button
                type="button"
                className="kopf-messungen"
                disabled={!kann}
                title={kann ? t('Im Rohdaten-Ordner liegen Messungen zu diesem Eintrag. Klicken nimmt den Baustein „Daten“ dazu.') : t('Im Rohdaten-Ordner liegen Messungen zu diesem Eintrag.')}
                onClick={() => setzeBausteine(mitBaustein(bs, 'daten'), t('{name} dazugenommen', { name: bausteinName('daten') }))}
              >
                {messungen === 1 ? t('1 Messung') : t('{n} Messungen', { n: messungen })}
              </button>
            )}
          </span>
        </div>
        <div className="kopf-mitte" aria-label={t('Kurzbezeichnung')}>
          <h1 className="kopf-titel">
            <Bearbeitbar wert={titel} label={t('Kurzbezeichnung')} platzhalter={t('Ohne Kurzbezeichnung')} className="hell" speichern={setzeKopf('titel', t('Kurzbezeichnung'))} />
            {kopfVonClaude('titel') && <ClaudeZeichen titel={claudeText('Kurzbezeichnung geändert')} />}
          </h1>
          <span className="kopf-projekt">
            <Bearbeitbar
              art="auswahl"
              optionen={projektOptionen}
              wert={projekt}
              label={t('Projekt')}
              platzhalter={t('ohne Projekt')}
              className="hell"
              speichern={setzeKopf('projekt', t('Projekt'))}
            />
            {!kann && <span className="kopf-hinweis">{eintrag.kopfFehler ? t('Kopf nicht lesbar, nur lesen') : v2 ? t('nur lesen') : t('altes Format, nur lesen')}</span>}
          </span>
        </div>
        {/* Spalte „Ansatz“, wenn es mehrere gibt (Stoechiometrie.tsx, ReaktionsKarten.ansatzSpalte) */}
        <div className="kopf-ansatz-ort" ref={setAnsatzOrt} />
        <div className="kopf-rechts" aria-label={t('Datum')}>
          <span className="kopf-datum">
            <svg className="kopf-datum-symbol" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
              <path d="M3.5 10h17M8 3v4M16 3v4" />
            </svg>
            <Bearbeitbar art="datum" wert={datum} anzeige={datum ? datumDe(datum) : undefined} label={t('Datum')} className="hell" speichern={setzeKopf('datum', t('Datum'))} />
            {kopfVonClaude('datum') && <ClaudeZeichen titel={claudeText('Datum geändert')} />}
          </span>
          {kann && (status || verlauf.length > 0) && (
            <span className={'kopf-status' + (status?.fehler ? ' fehler' : '')} role="status">
              {status?.text}
              {verlauf.length > 0 && !ausstehend.length && (
                <button type="button" className="rueckgaengig" onClick={rueckgaengig} title={t('Rückgängig: {was} · Strg+Z', { was: verlauf[verlauf.length - 1].was })}>
                  {t('Rückgängig')}
                </button>
              )}
            </span>
          )}
        </div>
      </header>
      <div className="ansatz-reiter-ort" ref={setReiterOrt} style={kopfStil(projektFarbe)} />

      <div className="bereiche">
        {eintrag.konfliktkopien.length > 0 && (
          <div className="meldung">
            {t('Der Abgleich zwischen den Rechnern hat für diesen Eintrag Konfliktkopien angelegt: {dateien}. Bitte mit der Hauptdatei vergleichen und die überzählige Datei löschen.', {
              dateien: eintrag.konfliktkopien.join(', ')
            })}
          </div>
        )}
        {konflikt && <KonfliktAnzeige k={konflikt} felder={f} meineUebernehmen={() => loeseKonflikt(true)} verwerfen={() => loeseKonflikt(false)} />}

        {/* Bausteine des Eintrags in ihrer Reihenfolge (shared/bausteine.ts, Plan vom 07.11.2026). Daten: oben
            alle Bilder des Eintrags, dann Messungen, dann die übrigen Dateien (früher ein eigener Kasten "Dateien";
            Wunsch vom 25.10.2026: nur noch Daten, Bilder darin nicht doppelt) */}
        {seite}

        {aendern && fehlend.length > 0 && (
          <div className="baustein-dazu">
            {!dazuOffen ? (
              <button type="button" className="baustein-dazu-knopf" onClick={() => setDazuOffen(true)} title={t('Baustein hinzufügen')}>
                <Linien groesse={14}>
                  <path d="M12 5v14M5 12h14" />
                </Linien>
                {t('Baustein hinzufügen')}
              </button>
            ) : (
              <div className="baustein-wahl" aria-label={t('Baustein hinzufügen')}>
                {fehlend.map((b, i) => (
                  <Tipp key={b} hell ohneFokus verzoegerung={350} className="baustein-tipp" inhalt={<BausteinVorschau id={b} name={BAUSTEINE.find((x) => x.id === b)?.name ?? b} />}>
                    <button
                      type="button"
                      style={{ '--i': i } as CSSProperties}
                      className="baustein-kachel"
                      onClick={() => {
                        // Stofftabelle und Tabelle mit Beschreibung tauschen den Platz (dieselben Werte)
                        const statt = TABELLEN.includes(b) ? bs.find((x) => TABELLEN.includes(x as Baustein)) : undefined
                        const neu = mitBaustein(bs, b)
                        // eine weitere Kopie heißt „Stoppuhr 2“ usw.
                        const dazu = neu.find((x) => !bs.includes(x)) ?? b
                        setzeBausteine(neu, statt ? t('{name} statt {alt}', { name: bausteinName(b), alt: bausteinName(statt) }) : t('{name} dazugenommen', { name: bausteinName(dazu) }))
                        setDazuOffen(false)
                      }}
                    >
                      <Linien groesse={18}>{BAUSTEIN_SYMBOL[b]}</Linien>
                      <span>{bausteinName(b).replace('Reaktionsschema', 'Reaktions­schema').replace('Stofftabelle', 'Stoff­tabelle').replace('Beschreibung', 'Beschrei­bung')}</span>
                    </button>
                  </Tipp>
                ))}
                <button type="button" className="baustein-dazu-zu" onClick={() => setDazuOffen(false)} aria-label={t('Schließen')} title={t('Schließen')}>
                  ✕
                </button>
              </div>
            )}
          </div>
        )}

        <Kasten id="claude" titel="Claude" className="panel-claude">
          <h2 id="h-claude">Claude</h2>
          {b.claude.some((a) => a.inhalt.trim()) ? (
            b.claude.map((a) => <ClaudeKarten key={a.titel} inhalt={a.inhalt} ordner={ordnerPfad} />)
          ) : (
            <p className="klein">{t('Noch nichts von Claude.')}</p>
          )}
        </Kasten>

      </div>
    </div>
  )
}

// Module und Karten der Reaktion in einer Liste, an den drei Punkten links verschiebbar (Verschieben.tsx); ohne fertig
// oder mit nur einem Teil ohne Griff
function KartenSeite({ liste, fertig, zeige }: { liste: string[]; fertig: ((neu: string[]) => void) | null; zeige: (k: string, griff: Griff | undefined, liste: string[]) => ReactNode }) {
  const griff = useSortieren(liste, (neu) => fertig?.(neu))
  const mitGriff = !!fertig && liste.length > 1
  return (
    <>
      {liste.map((k) => (
        <Fragment key={k}>{zeige(k, mitGriff ? griff(k) : undefined, liste)}</Fragment>
      ))}
    </>
  )
}

// eingebettete Bilder (![[x.png|340]] oder ![](x.png)) samt der Bildunterschrift direkt darunter (*…*) entfernen
const BILD_ZEILE = /^\s*!\[(\[[^\]]+\.(png|jpe?g|gif|webp|bmp|svg)(\|[^\]]*)?\]|[^\]]*\]\([^)]+\.(png|jpe?g|gif|webp|bmp|svg)\))\]?\s*$/i
export function ohneBilder(md: string): string {
  const zeilen = md.split('\n')
  const aus: string[] = []
  for (let i = 0; i < zeilen.length; i++) {
    if (BILD_ZEILE.test(zeilen[i])) {
      if (/^\s*\*[^*].*\*\s*$/.test(zeilen[i + 1] ?? '')) i++
      continue
    }
    aus.push(zeilen[i])
  }
  return aus.join('\n').replace(/\n{3,}/g, '\n\n')
}
