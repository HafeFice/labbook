// Daten eines Eintrags: alles, was die App zur Nummer in NMR\ und MS Data\ findet, steht automatisch in der Liste,
// zusammen mit den Zeilen aus dem Feld daten (dort stehen Art, zu und Notiz, wenn jemand sie eingetragen hat, und
// Daten von anderswo). Wer bei einem Fund etwas einträgt, legt dafür eine Zeile in daten an. Beim Darüberfahren zeigt
// die App eine kleine Vorschau; ein Klick öffnet NMR-Messungen in Laborbuch NMR, LC-MS-Daten in Laborbuch LC-MS (je
// ein eigenes Fenster) oder im gewählten verbundenen Programm. An den Rohdaten selbst ändert die App nichts.
import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { DatenPfade, NmrSpektrum, RohdatenFund, RohdatenSuche } from '../../shared/typen'
import { artVon, artVonDatei, istMs, liegtIn, mitProgrammOeffenbar } from '../../shared/rohdaten'
import { vorschauLinie } from '../../shared/bruker'
import { t } from '../../shared/sprache'
import { PERSON } from '../../shared/person'
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'
import { Bearbeitbar, EntfernenKnopf, Hinweise, type Option } from './Bearbeitbar'
import { setzeOderEntferne, type Aendern } from './bearbeiten'
import { datumDe, heute, rund } from './format'
import { ClaudeZeichen, claudeText } from './ClaudeZeichen'
import { api } from './api'
import { summenformelVon } from './strukturen'
import { erwarteteMassen } from '../../shared/massen'
import { gewaehlt, useApps, type App } from './appWahl'
import { ProgrammWahl } from './Programme'
import { gemerkteSortierung, merkeSortierung, naechsteSortierung, sortiert, type DatenSpalte, type Sortierung } from './datenSortierung'

type Zeile = Record<string, unknown>

const ARTEN: Option[] = ['NMR', 'LCMS', 'HRMS', 'IR', 'DC', 'Rechnung', 'sonstiges'].map((a) => ({ wert: a, text: a }))

const erklaerung = () => <p>{t('Alles aus dem Rohdaten-Ordner, was mit der Nummer beginnt. Klick auf den Namen öffnet die Messung.')}</p>

function liste(v: unknown): Zeile[] {
  return Array.isArray(v) ? v.filter((x): x is Zeile => !!x && typeof x === 'object') : []
}

function text(v: unknown): string {
  return v === undefined || v === null ? '' : String(v)
}

// zu: eine Produkt-ID oder mehrere, durch Komma getrennt
function zuText(v: unknown): string {
  return Array.isArray(v) ? v.map(text).join(', ') : text(v)
}
function zuWert(t: string): unknown {
  const teile = t
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
  return teile.length > 1 ? teile : (teile[0] ?? '')
}

function name(pfad: string): string {
  return pfad.split('/').pop() || pfad
}

// NMR/ST201-A_1H/10 → ST201-A_1H/10 (der Oberordner steht klein daneben)
function ohneOberordner(pfad: string): string {
  return pfad.split('/').slice(1).join('/') || pfad
}

/* ---------- Vorschau beim Darüberfahren ---------- */

// Spuren mit Werten 0 bis 1 über der x-Achse (ppm bzw. Minuten)
export type Vorschau = { kopf: string; links: string; rechts: string; spuren: { name: string; punkte: number[] }[] }
export type VorschauArt = 'nmr' | 'ms'
const vorschauen = new Map<string, Promise<Vorschau | { fehler: string }>>()
const FARBEN = ['#1d2b44', '#c2410c']

export function ladeVorschau(pfad: string, art: VorschauArt): Promise<Vorschau | { fehler: string }> {
  const schluessel = `${art}:${pfad}`
  let p = vorschauen.get(schluessel)
  if (!p) {
    p =
      art === 'nmr'
        ? api.nmrLesen(pfad).then((s: NmrSpektrum | { fehler: string }) =>
            'fehler' in s
              ? s
              : {
                  kopf: [s.kern, s.loesungsmittel, s.frequenz_MHz ? `${Math.round(s.frequenz_MHz)} MHz` : '', s.experimente.length > 1 ? t('{n} Messungen', { n: s.experimente.length }) : '']
                    .filter(Boolean)
                    .join(' · '),
                  links: `${rund(s.ppmLinks)} ppm`,
                  rechts: `${rund(s.ppmRechts)} ppm`,
                  spuren: [{ name: '', punkte: vorschauLinie(s.werte, 280) }]
                }
          )
        : api.msVorschau(pfad).then((m) => ('fehler' in m ? m : { kopf: m.kopf, links: `${rund(m.tStart)} min`, rechts: `${rund(m.tEnde)} min`, spuren: m.spuren }))
    vorschauen.set(schluessel, p)
  }
  return p
}

// hinweis: was ein Klick auf den Namen tut; steht unten in der Vorschau (statt als Hinweis von Windows, der sie verdeckte)
function DatenVorschau({ pfad, art, ort, hinweis }: { pfad: string; art: VorschauArt; ort: DOMRect; hinweis?: string }) {
  const [v, setV] = useState<Vorschau | { fehler: string } | null>(null)
  useEffect(() => {
    let ab = false
    setV(null)
    ladeVorschau(pfad, art).then((r) => !ab && setV(r))
    return () => {
      ab = true
    }
  }, [pfad, art])
  const B = 300
  const H = 96
  // unter der Zeile, bei wenig Platz darüber; nie über den Fensterrand
  const unten = ort.bottom + H + 60 < window.innerHeight
  const stil = { left: Math.max(8, Math.min(ort.left, window.innerWidth - B - 28)), top: unten ? ort.bottom + 6 : ort.top - H - 64 }
  const gut = v && !('fehler' in v) ? v : null
  return (
    <div className="daten-vorschau" style={stil} role="tooltip">
      <div className="daten-vorschau-kopf">
        <span>{gut?.kopf || name(pfad)}</span>
        {gut && gut.spuren.length > 1 && (
          <span className="daten-vorschau-legende">
            {gut.spuren.map((s, k) => (
              <span key={s.name} style={{ color: FARBEN[k % FARBEN.length] }}>
                {s.name}
              </span>
            ))}
          </span>
        )}
      </div>
      {!v && <div className="daten-vorschau-leer">{t('Wird gelesen …')}</div>}
      {v && 'fehler' in v && <div className="daten-vorschau-leer">{v.fehler}</div>}
      {gut && (
        <>
          <svg width={B} height={H} viewBox={`0 0 ${B} ${H}`} aria-label={t('Vorschau {name}', { name: name(pfad) })}>
            {gut.spuren.map((s, k) => (
              <polyline
                key={k}
                fill="none"
                stroke={FARBEN[k % FARBEN.length]}
                strokeWidth="1"
                strokeLinejoin="round"
                opacity={k ? 0.85 : 1}
                points={s.punkte.map((p, i) => `${((i / Math.max(1, s.punkte.length - 1)) * B).toFixed(1)},${(H - 3 - p * (H - 8)).toFixed(1)}`).join(' ')}
              />
            ))}
          </svg>
          <div className="daten-vorschau-achse">
            <span>{gut.links}</span>
            <span>{gut.rechts}</span>
          </div>
        </>
      )}
      {hinweis && <div className="daten-vorschau-hinweis">{t('Klick: {was}', { was: hinweis })}</div>}
    </div>
  )
}

type Props = { felder: Zeile; nr: string; ordner: string; aendern: Aendern | null; produkte: string[] }

// so viele Zeilen stehen da, bevor die Liste eingeklappt wird
const KURZ = 10

// eine Zeile der Liste: aus daten (i) oder nur gefunden
type ListenZeile = { pfad: string; d?: Zeile; i?: number; fund?: RohdatenFund }

export function Rohdaten({ felder, nr, ordner, aendern, produkte }: Props) {
  const daten = liste(felder.daten)
  const [suche, setSuche] = useState<RohdatenSuche | null>(null)
  const [meldung, setMeldung] = useState('')
  // verbundene Programme: das gewählte öffnet Messungen beim Klick, sonst die eigenen Fenster der App
  const apps = useApps()
  const nmrApp = gewaehlt(apps, 'nmr')
  const lcmsApp = gewaehlt(apps, 'lcms')
  const [alleZeigen, setAlleZeigen] = useState(false)
  // Sortierung nach einer Spalte (Klick auf den Kopf), gemerkt für alle Einträge
  const [sortierung, setSortierung] = useState<Sortierung>(gemerkteSortierung)
  const [vorschau, setVorschau] = useState<{ pfad: string; art: VorschauArt; ort: DOMRect; hinweis?: string } | null>(null)
  const warten = useRef<ReturnType<typeof setTimeout> | null>(null)

  // nach einer Umbenennung auch unter den früheren Nummern (nr_frueher)
  const frueher = Array.isArray(felder.nr_frueher) ? felder.nr_frueher.map(String).join(' ') : ''
  const nummern = frueher ? [nr, ...frueher.split(' ')] : nr
  useEffect(() => {
    let ab = false
    setSuche(null)
    setMeldung('')
    api.rohdatenSuchen(nummern).then((r) => {
      if (!ab) setSuche(r)
    })
    return () => {
      ab = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nr, frueher])
  // neu suchen, wenn man ins Fenster zurückkommt (z. B. nach dem Abholen neuer Messungen im Explorer; bis 02.11.2026
  // nur beim Öffnen des Eintrags, eben abgeholte Messungen standen deshalb nicht da), ohne die Liste zu leeren
  const neuSuchen = useRef<() => Promise<RohdatenFund[]>>(async () => [])
  neuSuchen.current = async () => {
    const r = await api.rohdatenSuchen(nummern)
    setSuche(r)
    return r.funde
  }
  useEffect(() => {
    let zuletzt = Date.now()
    const fokus = () => {
      if (Date.now() - zuletzt < 5000) return
      zuletzt = Date.now()
      void neuSuchen.current()
    }
    window.addEventListener('focus', fokus)
    return () => window.removeEventListener('focus', fokus)
  }, [])

  useEffect(() => () => {
    if (warten.current) clearTimeout(warten.current)
  }, [])

  const funde = suche?.funde ?? []
  const zeilen: ListenZeile[] = [
    ...daten.map((d, i) => ({ pfad: text(d.pfad), d, i, fund: funde.find((f) => liegtIn(text(d.pfad), f.pfad)) })),
    ...funde.filter((f) => !daten.some((d) => liegtIn(text(d.pfad), f.pfad))).map((fund) => ({ pfad: fund.pfad, fund }))
  ]
  // wie in der Tabelle zu lesen; beim Datum bei gleichem Tag nach der genauen Zeit der Datei
  const spaltenWert = (z: ListenZeile, spalte: DatenSpalte): string => {
    const d = z.d
    if (spalte === 'art') return d ? text(d.art) : (z.fund?.art ?? artVon(z.pfad))
    if (spalte === 'datei') return ohneOberordner(z.pfad)
    if (spalte === 'zu') return d ? zuText(d.zu) : ''
    if (spalte === 'notiz') return text(d?.notiz)
    return d ? text(d.datum) || (z.fund?.geaendert ?? '') : (z.fund?.geaendert ?? '')
  }
  const geordnet = sortiert(zeilen, sortierung, spaltenWert, (z) => z.fund?.geaendert ?? '')
  const sichtbar = alleZeigen ? geordnet : geordnet.slice(0, KURZ)
  const kopf = (spalte: DatenSpalte, beschriftung: string) => {
    const an = sortierung?.spalte === spalte ? sortierung : null
    return (
      <th aria-sort={an ? (an.ab ? 'descending' : 'ascending') : undefined}>
        <button
          type="button"
          className={'sortier-knopf' + (an ? ' an' : '')}
          title={!an ? t('Nach {spalte} sortieren', { spalte: beschriftung }) : !an.ab ? t('Absteigend sortieren') : t('Wieder in der ursprünglichen Reihenfolge')}
          onClick={() => {
            const neu = naechsteSortierung(sortierung, spalte)
            setSortierung(neu)
            merkeSortierung(neu)
          }}
        >
          {beschriftung}
          <span className="sortier-pfeil" aria-hidden="true">
            {an ? (an.ab ? '↓' : '↑') : ''}
          </span>
        </button>
      </th>
    )
  }

  const zeigen = async (pfad: string) => {
    const r = await api.rohdatenZeigen(pfad)
    setMeldung(r ? `${name(pfad)}: ${r.fehler}` : '')
  }
  // erwartete Ionen der Produkte mit Struktur (P4, Plan vom 07.11.2026): [M+H]⁺, berechnet wie im Hinweis am
  // Produkt; Laborbuch LC-MS legt dafür nach dem Laden Ionenspuren an
  const ionen = async (): Promise<{ label: string; mz: number }[]> => {
    const aus: { label: string; mz: number }[] = []
    // Produkte mit derselben ID (weitere Produkte haben die Nummer des Eintrags): dann den Namen dazu, sonst heißen zwei
    // Spuren gleich
    const alle = liste(felder.ansaetze).flatMap((a) => liste(a.produkte))
    const mehrfach = (id: string) => alle.filter((q) => String(q.id ?? '') === id).length > 1
    for (const a of liste(felder.ansaetze))
      for (const p of liste(a.produkte)) {
        const smiles = typeof p.smiles === 'string' ? p.smiles : ''
        if (!smiles || aus.length >= 6) continue
        const f = await summenformelVon(smiles).catch(() => null)
        const m = f ? erwarteteMassen(f) : null
        if (m && !aus.some((x) => Math.abs(x.mz - m.mh) < 1e-4)) {
          const id = String(p.id ?? '') || nr
          const name = typeof p.name === 'string' ? p.name.trim() : ''
          aus.push({ label: `${id}${mehrfach(String(p.id ?? '')) && name ? ` ${name}` : ''} [M+H]⁺`, mz: m.mh })
        }
      }
    return aus
  }
  const chrompotato = async (pfad: string) => {
    setMeldung('')
    const r = await api.chrompotatoOeffnen(pfad, await ionen().catch(() => []))
    if (r) setMeldung(`${name(pfad)}: ${r.fehler}`)
  }
  const laborbuchNmr = async (pfad: string) => {
    setMeldung('')
    const r = await api.nmrFenster(pfad, ordner)
    if (r) setMeldung(`${name(pfad)}: ${r.fehler}`)
  }
  const inProgramm = async (pfad: string, a: App) => {
    setMeldung('')
    const r = a.art === 'nmr' ? await api.apps.nmrOeffnen(a.id, pfad) : await api.apps.datenOeffnen(a.id, pfad)
    if (!r) return
    if ('fehler' in r) return setMeldung(`${name(pfad)}: ${r.fehler}`)
    if ('dokument' in r) return setMeldung(t('{name}: deine gespeicherte Fassung {dokument} geöffnet', { name: name(pfad), dokument: r.dokument }))
    // das Programm liest dieses Format nicht: in Laborbuch LC-MS
    await chrompotato(pfad)
    setMeldung(t('{name}: {grund}, deshalb in Laborbuch LC-MS geöffnet.', { name: name(pfad), grund: r.eingebaut }))
  }

  const mitProgramm = async (pfad: string) => {
    setMeldung('')
    const r = await api.datenMitProgramm(pfad)
    if (r) setMeldung(`${name(pfad)}: ${r.fehler}`)
  }
  // Dateien oder Ordner aus der Nextcloud verknüpfen (z. B. Avogadro-Datei einer Rechnung, LC-MS-Messungen), auch
  // mehrere auf einmal; was die App ohnehin zur Nummer findet, steht schon in der Liste und bekommt keine eigene Zeile
  const verknuepfe = async (r: DatenPfade) => {
    if (!aendern) return
    const gefunden = await neuSuchen.current()
    const schon: string[] = []
    const neu: Zeile[] = []
    for (const { pfad, art } of r.pfade) {
      const da = [...daten.map((d) => text(d.pfad)), ...neu.map((d) => text(d.pfad))].some((x) => liegtIn(pfad, x) && liegtIn(x, pfad)) || gefunden.some((f) => liegtIn(pfad, f.pfad) && liegtIn(f.pfad, pfad))
      if (da) schon.push(name(pfad))
      else neu.push({ art: art ?? artVonDatei(pfad), pfad, ...(produkte.length === 1 ? { zu: produkte[0] } : {}), verknuepft: PERSON, datum: heute() })
    }
    if (neu.length)
      aendern(
        neu.map((wert) => ({ art: 'haengeAn' as const, pfad: ['daten'], wert })),
        neu.length === 1 ? t('Daten › {name} verknüpft', { name: name(text(neu[0].pfad)) }) : t('Daten › {n} verknüpft', { n: neu.length })
      )
    const teile = [
      ...(schon.length ? [schon.length === 1 ? t('{name} steht schon in der Liste.', { name: schon[0] }) : t('{n} stehen schon in der Liste.', { n: schon.length })] : []),
      ...(r.ausserhalb.length ? [t('Nicht im Rohdaten-Ordner, deshalb nicht verknüpft (der Pfad stimmte sonst auf einem anderen Rechner nicht): {namen}', { namen: r.ausserhalb.join(', ') })] : [])
    ]
    setMeldung(teile.join(' '))
  }
  const dateiVerknuepfen = async () => {
    const r = await api.datenWaehlen()
    if ('fehler' in r) return setMeldung(r.fehler)
    if ('pfade' in r) await verknuepfe(r)
  }
  // Dateien und Ordner aus dem Explorer hierher ziehen (Wunsch vom 02.11.2026)
  const [drueber, setDrueber] = useState(false)
  const fallen = async (e: DragEvent) => {
    e.preventDefault()
    setDrueber(false)
    if (!aendern || !api.pfadVon) return
    const pfade = Array.from(e.dataTransfer.files)
      .map((f) => api.pfadVon!(f))
      .filter(Boolean)
    if (!pfade.length) return
    const r = await api.datenPfade(pfade)
    if ('fehler' in r) return setMeldung(r.fehler)
    await verknuepfe(r)
  }
  const ablage = {
    onDragOver: (e: DragEvent) => {
      if (!aendern || !e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      setDrueber(true)
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrueber(false)
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return
      e.stopPropagation()
      void fallen(e)
    }
  }

  // Klick auf den Namen öffnet die Messung: NMR in Laborbuch NMR, LC-MS in Laborbuch LC-MS, jeweils oder im gewählten
  // verbundenen Programm; andere Dateien (z. B. Avogadro, Excel, PDF) mit ihrem Programm
  const oeffnen = (pfad: string, art: string, istOrdner: boolean): { tun: () => void; titel: string; programm?: boolean } | null => {
    if (art === 'NMR') {
      if (nmrApp) return { tun: () => void inProgramm(pfad, nmrApp), titel: t('In {app} öffnen', { app: nmrApp.name }), programm: true }
      return { tun: () => void laborbuchNmr(pfad), titel: t('In Laborbuch NMR öffnen (auswerten, integrieren, Bericht)') }
    }
    if (['LCMS', 'HRMS'].includes(art) || istMs(pfad, istOrdner)) {
      if (lcmsApp) return { tun: () => void inProgramm(pfad, lcmsApp), titel: t('In {app} öffnen', { app: lcmsApp.name }), programm: true }
      return { tun: () => chrompotato(pfad), titel: t('In Laborbuch LC-MS öffnen (ohne Netz); ist dort schon eine Messung offen, kommt diese als weiterer Lauf dazu') }
    }
    if (!istOrdner && mitProgrammOeffenbar(pfad)) return { tun: () => void mitProgramm(pfad), titel: t('Mit dem passenden Programm öffnen (z. B. Avogadro)'), programm: true }
    return null
  }
  // zu nur, wenn es etwas zu unterscheiden gibt: mehrere Produkte oder ein abweichender Eintrag
  const zuSpalte = produkte.length > 1 || daten.some((d) => zuText(d.zu) && zuText(d.zu) !== produkte[0])

  // Vorschau erst nach kurzem Verweilen, damit beim Überstreichen der Liste nichts aufblitzt
  const vorschauAn = (pfad: string, art: VorschauArt, el: HTMLElement, hinweis?: string) => {
    if (warten.current) clearTimeout(warten.current)
    warten.current = setTimeout(() => setVorschau({ pfad, art, ort: el.getBoundingClientRect(), hinweis }), 300)
  }
  const vorschauAus = () => {
    if (warten.current) clearTimeout(warten.current)
    setVorschau(null)
  }

  // Wert bei einer Zeile eintragen: steht sie schon in daten, dort ändern; sonst eine Zeile für den Fund anlegen
  const setze = (z: ListenZeile, feld: string, was: string) => {
    if (!aendern) return null
    return (w: unknown) => {
      if (z.i !== undefined) return aendern([setzeOderEntferne(['daten', z.i, feld], w)], t('Daten › {name} › {was}', { name: name(z.pfad), was }))
      if (w === '' || w === undefined) return
      const neu: Zeile = { art: z.fund?.art ?? artVon(z.pfad), pfad: z.pfad }
      if (produkte.length === 1) neu.zu = produkte[0]
      neu[feld] = w
      neu.verknuepft = PERSON
      neu.datum = heute()
      aendern([{ art: 'haengeAn', pfad: ['daten'], wert: neu }], t('Daten › {name} › {was}', { name: name(z.pfad), was }))
    }
  }

  return (
    <div className={'daten-ablage' + (drueber ? ' drueber' : '')} {...ablage}>
      <div className="panel-kopf">
        <h2 id="h-daten">{t('Daten')}</h2>
        <ProgrammWahl orte={['nmr', 'lcms']} beschriftung={t('Öffnen mit')} className="daten-wahl" titel={t('Messungen öffnen mit')} />
        <Hinweise warnungen={[]} hinweise={suche?.hinweise ?? []} info={erklaerung()} />
      </div>

      {zeilen.length > 0 && (
        <div className="tabelle-rahmen">
          <table className="tabelle rohdaten-tabelle">
            <thead>
              <tr>
                {kopf('art', t('Art'))}
                {kopf('datei', t('Datei'))}
                {zuSpalte && kopf('zu', t('zu'))}
                {kopf('notiz', t('Notiz'))}
                {kopf('datum', t('Datum'))}
                <th className="aktionen" aria-label={t('Aktionen')} />
              </tr>
            </thead>
            <tbody>
              {sichtbar.map((z) => {
                const d = z.d
                const art = d ? text(d.art) : (z.fund?.art ?? artVon(z.pfad))
                const auf = oeffnen(z.pfad, art, z.fund?.istOrdner ?? false)
                const vArt: VorschauArt | null = art === 'NMR' ? 'nmr' : ['LCMS', 'HRMS'].includes(art) || istMs(z.pfad, z.fund?.istOrdner ?? false) ? 'ms' : null
                return (
                  <tr key={(z.i ?? '') + z.pfad} className={d?.status === 'vorschlag' ? 'vorschlag' : ''}>
                    <td>
                      <Bearbeitbar art="auswahl" optionen={ARTEN.map((o) => ({ ...o, text: t(o.text) }))} wert={art} anzeige={art ? t(art) : undefined} label={t('Art')} speichern={setze(z, 'art', t('Art'))} />
                    </td>
                    <td
                      className="pfad rohdaten-name"
                      title={vArt ? undefined : z.pfad}
                      onMouseEnter={vArt ? (e) => vorschauAn(z.pfad, vArt, e.currentTarget, auf?.titel) : undefined}
                      onMouseLeave={vArt ? vorschauAus : undefined}
                    >
                      {auf ? (
                        <button
                          type="button"
                          className="datei-link"
                          title={vArt ? undefined : `${z.pfad}\n${auf.titel}`}
                          aria-label={`${ohneOberordner(z.pfad)}: ${auf.titel}`}
                          onClick={() => {
                            vorschauAus()
                            auf.tun()
                          }}
                        >
                          {ohneOberordner(z.pfad)}
                        </button>
                      ) : (
                        ohneOberordner(z.pfad)
                      )}
                    </td>
                    {zuSpalte && <td>
                      {d ? (
                        <Bearbeitbar wert={zuText(d.zu)} label={t('zu')} speichern={aendern ? (w) => setze(z, 'zu', t('zu'))!(zuWert(w)) : null} />
                      ) : (
                        <Bearbeitbar wert="" anzeige={produkte.length === 1 ? <span className="ber">{produkte[0]}</span> : undefined} label={t('zu')} speichern={aendern ? (w) => setze(z, 'zu', t('zu'))!(zuWert(w)) : null} />
                      )}
                    </td>}
                    <td>
                      <Bearbeitbar wert={text(d?.notiz)} label={t('Notiz')} speichern={setze(z, 'notiz', t('Notiz'))} />
                    </td>
                    <td className="rohdaten-quelle">
                      {d ? (
                        <>
                          {d.verknuepft === 'claude' ? <ClaudeZeichen titel={claudeText('Verknüpft', d.datum)} /> : text(d.verknuepft)}{' '}
                          {text(d.datum) && <span className="klein">{datumDe(text(d.datum))}</span>}
                        </>
                      ) : (
                        <span className="klein" title={t('Automatisch gefunden; Datum der Datei')}>
                          {z.fund?.geaendert ? datumDe(z.fund.geaendert) : ''}
                        </span>
                      )}
                    </td>
                    <td className="aktionen">
                      {auf && (
                        <button
                          type="button"
                          className="symbol"
                          onClick={() => {
                            vorschauAus()
                            auf.tun()
                          }}
                          title={auf.titel}
                          aria-label={auf.titel}
                        >
                          {auf.programm ? (
                            // Pfeil aus einem Kasten: im eigenen Programm öffnen
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M14 4h6v6M20 4l-9 9" />
                              <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
                            </svg>
                          ) : (
                            // Kurve in einem Fenster: Messung ansehen
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <rect x="3" y="4" width="18" height="16" rx="2" />
                              <path d="M6 16l3-5 2.5 3L14 8l4 8" />
                            </svg>
                          )}
                        </button>
                      )}
                      <button type="button" className="symbol" onClick={() => zeigen(z.pfad)} title={t('Im Explorer zeigen')} aria-label={t('Im Explorer zeigen')}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                        </svg>
                      </button>
                      {aendern && z.i !== undefined && (
                        <EntfernenKnopf
                          label={t('Angaben')}
                          entfernen={() => aendern([{ art: 'entferne', pfad: ['daten', z.i!] }], t('Daten › {name} entfernt', { name: name(z.pfad) }))}
                        />
                      )}
                      {/* ohne eigene Zeile in daten nichts zu entfernen: gleich breiter Platz, damit die Symbole in allen
                          Zeilen untereinander stehen (Bild vom 02.11.2026) */}
                      {aendern && z.i === undefined && (
                        <button type="button" className="weg platz" tabIndex={-1} aria-hidden="true">
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {zeilen.length > KURZ && (
        <button type="button" className="knopf-klein" onClick={() => setAlleZeigen((x) => !x)}>
          {alleZeigen ? t('Weniger zeigen') : t('Alle {n} zeigen', { n: zeilen.length })}
        </button>
      )}
      {aendern && (
        <button
          type="button"
          className="knopf-symbol"
          onClick={() => void dateiVerknuepfen()}
          aria-label={t('+ Dateien verknüpfen')}
          title={`${t('+ Dateien verknüpfen')} · ${t('Dateien aus dem Rohdaten-Ordner verknüpfen, auch per Ziehen aus dem Explorer')}`}
        >
          <Linien groesse={13}>{BAUSTEIN_SYMBOL.daten}</Linien>
        </button>
      )}

      {suche && !zeilen.length && <p className="klein">{t('Zu {nr} ist im Rohdaten-Ordner nichts gefunden.', { nr })}</p>}
      {!suche && !zeilen.length && <p className="klein">{t('Suche Rohdaten …')}</p>}
      {meldung && (
        <p className="rohdaten-meldung" role="status">
          {meldung}
        </p>
      )}
      {vorschau && <DatenVorschau pfad={vorschau.pfad} art={vorschau.art} ort={vorschau.ort} hinweis={vorschau.hinweis} />}
    </div>
  )
}
