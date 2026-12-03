// Stoffdatenbank (Rückmeldung vom 07.11.2026): „Neben dem Stammbaum soll es einen neuen Knopf geben, hier sollen alle Stoffe
// wie in einem Chemikalienkataster aufgelistet werden. Die Informationen im Stammbaum sollen hier auch angezeigt werden.
// Zudem soll man hier und auch im Stammbaum neue Lagerorte hinzufügen können. Nach der Struktursuche sollen hier dann
// nur die Chemikalien angezeigt werden, die man gesucht hat.“ Dieselben Daten wie der Stammbaum (Verbindungen aus den
// Schemata), als Tabelle: Struktur, Name (nur wenn eine Tabellenzeile einen trägt), Formel, Molmasse (berechnet),
// hergestellt in, eingesetzt in, theoretisch übrig (berechnet), Lagerorte (eigene und aus dem Kataster). Ein Klick auf
// eine Zeile zeigt dieselbe Karte wie im Stammbaum.
// Später am 07.11.2026 dazu: Export als CSV, Spalte „übrig (berechnet)“, Etikett mit QR-Code unter dem Lagerort; kein
// „ohne Namen“ mehr (Rückmeldung: „Die allermeisten Stoffe haben hier keine Namen. Wir könnten hier IUPAC Namen nehmen …
// Ansonsten würd ich es eher rauslassen.“ IUPAC-Namen kann die App lokal nicht erzeugen, siehe ENTWICKLUNG.md).
import { useEffect, useMemo, useState } from 'react'
import type { LagerEintrag, StammbaumQuelle } from '../../shared/typen'
import type { Knoten, Reaktion, Stammbaum } from '../../shared/stammbaum'
import type { Bilanz } from '../../shared/mengenbilanz'
import { molmasse, molmasseText } from '../../shared/summenformel'
import { imBestand, normal } from '../../shared/stoffsuche'
import { stoffeCsv } from '../../shared/stofftabelle'
import { useStoffe } from './stoffe'
import { strukturBild } from './strukturen'
import { markeFarben, punktFarbe } from './farben'
import { ProjektAuswahl } from './ProjektAuswahl'
import { MengenKarte, bilanzVon, ladeBilanzDaten, masseText, mengeText } from './stammKarte'
import { Etikett } from './Etikett'
import type { ClaudeName } from '../../shared/namen'
import { laengsterWeg, aehnlicheReaktionen } from '../../shared/weg'
import { heute, zahlenImText } from './format'
import { api } from './api'
import { t } from '../../shared/sprache'

const tief = (s: string) => s.replace(/\d/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)])
// Ein Name, der nur die Summenformel der Verbindung ist (so legt die App Zeilen aus dem Schema an), gilt nicht als
// Name. Verglichen wird mit der Formel der Verbindung selbst; Kürzel wie DIPEA, HATU, THF oder TsCl bleiben Namen
// (Prüfung vom 08.11.2026: die frühere Regel „sieht aus wie Elementsymbole“ verwarf sie)
const ohneLeer = (s: string) => s.replace(/\s+/g, '').replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
const istEigeneFormel = (name: string, formel: string) => !!formel && ohneLeer(name) === ohneLeer(formel)

export function StrukturSymbol() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" />
      <path d="M12 7.5l3.9 2.25v4.5" strokeOpacity="0.55" />
    </svg>
  )
}
function QrSymbol() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h1M20 14h1" />
    </svg>
  )
}

function Bildchen({ smiles, peptid }: { smiles: string | null; peptid: boolean }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let ab = false
    if (smiles) void strukturBild(smiles).then((s) => !ab && setSrc(s))
    return () => {
      ab = true
    }
  }, [smiles])
  // Peptide: die Sequenz steht in der Namensspalte, hier nur ein Zeichen statt der abgeschnittenen Sequenz
  if (peptid)
    return (
      <span className="stoffe-peptid" aria-hidden="true">
        <svg width="34" height="14" viewBox="0 0 34 14" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="5" cy="7" r="4" />
          <circle cx="17" cy="7" r="4" />
          <circle cx="29" cy="7" r="4" />
          <path d="M9 7h4M21 7h4" />
        </svg>
      </span>
    )
  return src ? <img className="stoffe-bild" src={src} alt="" /> : <span className="stoffe-bild leer" />
}

type Filter = 'alle' | 'ausgang' | 'zwischen' | 'ende' | 'lager'
type Sortierung = { spalte: 'name' | 'mw' | 'hergestellt' | 'uebrig' | 'lager'; ab: boolean }

export function Stoffdatenbank(props: {
  baum: Stammbaum
  quellen: StammbaumQuelle[]
  reaktionen: Reaktion[]
  namen: Map<string, { name: string; cas?: string }>
  farbeVon: (projekt: string) => string
  oeffne: (ordner: string) => void
  struktur: string[] | null
  strukturWeg: () => void
  strukturSuchen: () => void
  lager: Record<string, LagerEintrag>
  lagerSetzen: (schluessel: string, eintrag: LagerEintrag) => Promise<string | null>
  imStammbaum: (id: string) => void
}) {
  const { baum, quellen, reaktionen, namen, farbeVon, oeffne, struktur, strukturWeg, strukturSuchen, lager, lagerSetzen, imStammbaum } = props
  const stoffListe = useStoffe()
  // Namen von Claude (Laborbuch\_Namen.json): nur, wo es keinen eigenen Namen gibt, als Vorschlag gekennzeichnet
  const [claudeNamen, setClaudeNamen] = useState<Record<string, ClaudeName>>({})
  useEffect(() => {
    void api.claudeNamen().then(setClaudeNamen).catch(() => undefined)
  }, [quellen])
  const [suche, setSuche] = useState('')
  const [filter, setFilter] = useState<Filter>('alle')
  const [projekt, setProjekt] = useState('')
  const [sortierung, setSortierung] = useState<Sortierung>({ spalte: 'hergestellt', ab: true })
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const [etikett, setEtikett] = useState<string | null>(null)
  const [meldung, setMeldung] = useState<{ text: string; pfad?: string; fehler?: boolean } | null>(null)
  const info = useMemo(() => new Map(quellen.map((q) => [q.nr, q])), [quellen])
  const nachId = useMemo(() => new Map(baum.knoten.map((k) => [k.id, k])), [baum])
  const projekte = useMemo(() => [...new Set(quellen.map((q) => q.projekt).filter(Boolean))], [quellen])
  const farbe = (nr: string) => punktFarbe(farbeVon(info.get(nr)?.projekt ?? ''))

  // Mengenbilanz je Verbindung (dieselbe Rechnung wie die Karte): alle Einträge des Stammbaums einmal lesen
  // Ein Eintrag, der sich nicht lesen lässt, fehlt nur in seiner Zeile (steht dort unter „nicht mitgerechnet“); geht
  // das Lesen ganz schief, steht der Fehler da, statt „keine Menge“ vorzutäuschen (Prüfung vom 08.11.2026)
  const [bilanzen, setBilanzen] = useState<Map<string, Bilanz> | null>(null)
  const [bilanzFehler, setBilanzFehler] = useState('')
  useEffect(() => {
    let ab = false
    setBilanzen(null)
    setBilanzFehler('')
    ;(async () => {
      const d = await ladeBilanzDaten(
        baum.knoten.flatMap((k) => [...k.erzeugtIn, ...k.verwendetIn]),
        info
      )
      if (ab) return
      // ließ sich gar nichts lesen, ist das ein Fehler und keine leere Bilanz
      if (d.nichtGelesen.size && !d.eintraege.size) throw new Error(t('Kein Eintrag ließ sich lesen.'))
      setBilanzen(new Map(baum.knoten.map((k) => [k.id, bilanzVon(k, d, reaktionen)])))
    })().catch((x) => {
      if (ab) return
      setBilanzFehler(String(x instanceof Error ? x.message : x))
      setBilanzen(new Map())
    })
    return () => {
      ab = true
    }
  }, [baum, info, reaktionen])

  const zeilen = useMemo(() => {
    return baum.knoten.map((k) => {
      const n = namen.get(k.id)
      const formel = k.formel?.replace(/\s+/g, '') ?? ''
      const name = n?.name && !istEigeneFormel(n.name, formel) ? n.name : ''
      const vorschlag = !name && !k.text ? claudeNamen[k.id] : undefined
      const mw = formel ? molmasseText(formel) : null
      const eigen = lager[k.id]?.orte ?? []
      const kataster = n?.name || n?.cas ? imBestand(n?.name ?? '', n?.cas ?? '', stoffListe).lager : []
      const art: Filter = !k.erzeugtIn.length ? 'ausgang' : !k.verwendetIn.length ? 'ende' : 'zwischen'
      return { k, name, vorschlag, peptid: k.text ?? '', formel, mw, eigen, kataster, art }
    })
  }, [baum, namen, lager, stoffListe, claudeNamen])

  const sichtbar = useMemo(() => {
    const s = normal(suche)
    const passt = zeilen.filter((z) => {
      if (struktur && !struktur.includes(z.k.id)) return false
      if (filter === 'lager' ? !(z.eigen.length || z.kataster.length) : filter !== 'alle' && z.art !== filter) return false
      if (projekt && ![...z.k.erzeugtIn, ...z.k.verwendetIn].some((nr) => info.get(nr)?.projekt === projekt)) return false
      if (!s) return true
      return [z.name, z.vorschlag?.name ?? '', z.peptid, z.formel, ...z.k.erzeugtIn, ...z.k.verwendetIn, ...z.eigen.map((o) => o.ort)].some((x) => normal(x).includes(s))
    })
    const wert = (z: (typeof zeilen)[number]): number | string | null =>
      sortierung.spalte === 'name'
        ? (z.name || z.peptid || z.formel).toLowerCase() || null
        : sortierung.spalte === 'mw'
          ? (z.mw ? Number(z.mw) : null)
          : sortierung.spalte === 'uebrig'
            ? (bilanzen?.get(z.k.id)?.uebrig_mg ?? null)
            : sortierung.spalte === 'lager'
              ? (z.eigen[0]?.ort ?? z.kataster[0]?.ort ?? '').toLowerCase() || null
              : (z.k.erzeugtIn[0] ?? z.k.verwendetIn[0] ?? '')
    // ohne Wert immer nach unten, in beiden Richtungen
    return [...passt].sort((a, b) => {
      const x = wert(a)
      const y = wert(b)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de', { numeric: true })
      return sortierung.ab ? c : -c
    })
  }, [zeilen, suche, filter, projekt, struktur, sortierung, info, bilanzen])

  const exportieren = async () => {
    setMeldung(null)
    const csv = stoffeCsv(
      sichtbar.map((z) => {
        const b = bilanzen?.get(z.k.id)
        return {
          name: z.name || z.peptid,
          formel: z.formel,
          mw: z.formel ? molmasse(z.formel) : null,
          smiles: z.k.smiles ?? '',
          hergestellt: z.k.erzeugtIn,
          eingesetzt: z.k.verwendetIn,
          uebrigMg: b?.uebrig_mg ?? null,
          uebrigMmol: b?.uebrig_mmol ?? null,
          offen: b ? [...b.ohneMenge, ...b.ohneZeile, ...(b.nichtGelesen ?? [])] : [],
          lager: z.eigen.map((o) => (o.menge ? `${o.ort} (${o.menge})` : o.ort)),
          kataster: z.kataster.map((o) => o.ort ?? '').filter(Boolean)
        }
      })
    )
    const r = await api.csvSpeichern(csv, `${t('Stoffe')}_${heute()}`)
    if ('fehler' in r) setMeldung({ text: r.fehler, fehler: true })
    else if ('pfad' in r) setMeldung({ text: t('Gespeichert: {pfad}', { pfad: r.pfad }), pfad: r.pfad })
  }

  const kopf = (spalte: Sortierung['spalte'], titel: string, klasse = '', tipp?: string) => (
    <th className={klasse} title={tipp}>
      <button type="button" className={'stoffe-sort' + (sortierung.spalte === spalte ? ' an' : '')} onClick={() => setSortierung((s) => ({ spalte, ab: s.spalte === spalte ? !s.ab : true }))}>
        {titel}
        {sortierung.spalte === spalte ? (sortierung.ab ? ' ↑' : ' ↓') : ''}
      </button>
    </th>
  )
  // höchstens drei Nummern, der Rest als „+n“ mit Tooltip (Rückmeldung vom 08.11.2026: „die Liste … wirkt alles etwas unruhig“)
  const nummern = (liste: string[]) => (
    <span className="stoffe-nummern">
      {liste.slice(0, liste.length > 3 ? 2 : 3).map((nr) => (
        <button key={nr} type="button" className="stoffe-nr" style={markeFarben(farbe(nr))} title={info.get(nr)?.titel ?? nr} onClick={(e) => (e.stopPropagation(), oeffne(info.get(nr)?.ordner ?? nr))}>
          {nr}
        </button>
      ))}
      {liste.length > 3 && (
        <span className="stoffe-nr mehr" title={liste.slice(2).join(', ')}>
          +{liste.length - 2}
        </span>
      )}
    </span>
  )
  // theoretisch übrig (berechnet): hergestellt minus eingesetzt; fehlt in einem Eintrag die Menge oder die passende
  // Zeile, steht ein Sternchen dran und der Tooltip nennt die Einträge
  const uebrig = (z: (typeof zeilen)[number]) => {
    if (!bilanzen) return <span className="klein">…</span>
    if (bilanzFehler)
      return (
        <span className="klein" title={t('Die Mengen ließen sich nicht lesen: {grund}', { grund: bilanzFehler })}>
          ?
        </span>
      )
    const b = bilanzen.get(z.k.id)
    if (b?.nichtGelesen?.length && b.uebrig_mmol === null)
      return (
        <span className="klein" title={t('{nummern} nicht lesbar, nicht mitgerechnet', { nummern: b.nichtGelesen.join(', ') })}>
          ?
        </span>
      )
    if (!b || b.uebrig_mmol === null)
      return (
        <span className="klein" title={z.k.erzeugtIn.length ? t('Keine hergestellte Menge eingetragen.') : t('Ausgangsstoff, in keinem Eintrag hergestellt.')}>
          –
        </span>
      )
    const offen = [...b.ohneMenge, ...b.ohneZeile, ...(b.nichtGelesen ?? [])]
    const tipp = [
      t('Theoretisch übrig, berechnet: hergestellt minus eingesetzt, aus den Tabellen der Einträge.'),
      b.uebrig_mmol < 0 ? t('Mehr eingesetzt als hier hergestellt, z. B. aus einem weiteren Ansatz oder gekauft.') : '',
      offen.length ? t('Nicht mitgerechnet: {nummern}.', { nummern: offen.join(', ') }) : ''
    ]
      .filter(Boolean)
      .join(' ')
    // Entwurf C (11.11.2026): Klassen für Rest, Minus, Null; seit der Rückmeldung „Mengen angaben ungefärbt“ ohne eigene Farbe
    const art = b.uebrig_mmol < -1e-9 ? ' stoffe-minus' : Math.abs(b.uebrig_mmol) < 1e-9 ? ' stoffe-null' : ' stoffe-rest'
    return (
      <span className={'ber' + art} title={tipp}>
        {b.uebrig_mg !== null ? masseText(b.uebrig_mg) : mengeText(b.uebrig_mmol)}
        {offen.length > 0 && <sup className="stoffe-offen">*</sup>}
      </span>
    )
  }
  const k = gewaehlt ? nachId.get(gewaehlt) : null
  const e = etikett ? zeilen.find((z) => z.k.id === etikett) : null
  const FILTER: { id: Filter; text: string }[] = [
    { id: 'alle', text: 'Alle' },
    { id: 'ausgang', text: 'Ausgangsstoffe' },
    { id: 'zwischen', text: 'Zwischenstufen' },
    { id: 'ende', text: 'Endprodukte' },
    { id: 'lager', text: 'mit Lagerort' }
  ]

  return (
    <div className="stoffe">
      <div className="stoffe-leiste">
        <input className="leinwand-suche" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('Name, Formel, Nummer oder Lagerort')} aria-label={t('Stoffe durchsuchen')} />
        <button type="button" className="leinwand-struktur mit-text" onClick={strukturSuchen} title={t('Nach Grundgerüst suchen (bleibt auf diesem Rechner)')}>
          <StrukturSymbol />
          {t('Struktursuche')}
        </button>
        <span className="leinwand-projekt">
          <ProjektAuswahl alle label={t('Projekt')} projekte={projekte.map((name) => ({ name, farbe: farbeVon(name) }))} wert={projekt} setze={setProjekt} />
        </span>
        <span className="stoffe-filter" role="radiogroup" aria-label={t('Welche Stoffe')}>
          {FILTER.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={filter === f.id} className={filter === f.id ? 'an' : ''} onClick={() => setFilter(f.id)}>
              {t(f.text)}
            </button>
          ))}
        </span>
      </div>
      <div className="leinwand-zeile2 stoffe-zeile2">
        {struktur && (
          <button type="button" className="leinwand-chip an" title={t('Hervorhebung aufheben')} onClick={strukturWeg}>
            {t('Grundgerüst')}: {struktur.length === 1 ? t('1 Verbindung') : struktur.length ? t('{n} Verbindungen', { n: struktur.length }) : t('nichts gefunden')} ✕
          </button>
        )}
        <span className="stoffe-rechts">
          {meldung && (
            <span className={meldung.fehler ? 'fehler-text' : 'klein'} title={meldung.text}>
              {meldung.fehler ? meldung.text : t('Gespeichert')}
              {meldung.pfad && (
                <button type="button" className="stoffe-oeffnen" onClick={() => void api.exportOeffnen(meldung.pfad!)}>
                  {t('Öffnen')}
                </button>
              )}
            </span>
          )}
          <button
            type="button"
            className="stoffe-export"
            disabled={!bilanzen || !!bilanzFehler || !sichtbar.length}
            onClick={() => void exportieren()}
            title={
              bilanzFehler
                ? t('Die Mengen ließen sich nicht lesen: {grund}', { grund: bilanzFehler })
                : bilanzen
                  ? t('{n} Verbindungen als CSV speichern', { n: sichtbar.length })
                  : t('Mengen werden noch gerechnet …')
            }
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
            </svg>
            {t('Exportieren (CSV)')}
          </button>
        </span>
      </div>
      <div className="stoffe-rahmen">
        <table className="tabelle stoffe-tabelle">
          {/* feste Breiten, den Rest bekommt der Name (sonst quetscht die Tabelle die Namen auf wenige Zeichen) */}
          <colgroup>
            <col style={{ width: 84 }} />
            <col />
            <col style={{ width: 72 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 170 }} />
            <col style={{ width: 92 }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 36 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="stoffe-bild-spalte" />
              {kopf('name', t('Stoff'))}
              {kopf('mw', 'M', 'r', t('Molmasse in g/mol, berechnet aus der Summenformel'))}
              {kopf('hergestellt', t('hergestellt'))}
              <th>{t('eingesetzt')}</th>
              {kopf('uebrig', t('übrig (ber.)'), 'r', t('Theoretisch übrig, berechnet: hergestellt minus eingesetzt, aus den Tabellen der Einträge.'))}
              {kopf('lager', t('Lager'))}
              <th />
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((z) => (
              <tr key={z.k.id} className={gewaehlt === z.k.id ? 'gewaehlt' : undefined} onClick={() => setGewaehlt((g) => (g === z.k.id ? null : z.k.id))}>
                <td className="stoffe-bild-spalte">
                  <Bildchen smiles={z.k.smiles} peptid={!!z.peptid} />
                </td>
                <td>
                  {/* lange Namen auf zwei Zeilen gekürzt, ganz beim Anklicken der Zeile und im Tooltip (Rückmeldung vom 08.11.2026) */}
                  {z.peptid ? (
                    <div className="stoffe-name stoffe-sequenz" title={z.peptid}>
                      {z.peptid}
                    </div>
                  ) : z.name ? (
                    <div className="stoffe-name" title={z.name}>
                      {z.name}
                    </div>
                  ) : z.vorschlag ? (
                    <div
                      className="stoffe-name stoffe-vorschlag"
                      title={[
                        z.vorschlag.name,
                        z.vorschlag.geprueft ? t('Name von Claude, mit OPSIN geprüft: der Name ergibt genau diese Struktur') : t('Name von Claude vorgeschlagen, noch nicht geprüft'),
                        !z.vorschlag.geprueft && z.vorschlag.pruefung ? z.vorschlag.pruefung : '',
                        z.vorschlag.einig === false && z.vorschlag.zweiter ? t('Zweiter Vorschlag: {name}', { name: z.vorschlag.zweiter }) : z.vorschlag.einig ? t('Zwei unabhängige Vorschläge waren gleich.') : ''
                      ]
                        .filter(Boolean)
                        .join('\n')}
                    >
                      {/* statt der Marke „Claude, ungeprüft“ ein kleiner Punkt (hohl: zwei Vorschläge wichen ab); geprüfte
                          Namen ohne Punkt */}
                      {!z.vorschlag.geprueft && <span className={'stoffe-claude' + (z.vorschlag.einig === false ? ' uneinig' : '')} aria-label={t('Name von Claude vorgeschlagen, noch nicht geprüft')} />}
                      {z.vorschlag.name}
                    </div>
                  ) : null}
                  {/* Entwurf C (Rückmeldung vom 11.11.2026): eine Zeile je Stoff, die Formel klein dahinter; ganz beim Anklicken */}
                  {z.formel && <span className={'stoffe-formel' + (z.name || z.peptid || z.vorschlag ? '' : ' allein')}>{tief(z.formel)}</span>}
                </td>
                <td className="r ber" title={t('berechnet aus der Summenformel')}>
                  {z.mw ? zahlenImText(String(z.mw)) : '–'}
                </td>
                <td>{z.k.erzeugtIn.length ? nummern(z.k.erzeugtIn) : <span className="klein">{t('Ausgangsstoff')}</span>}</td>
                <td>{nummern(z.k.verwendetIn)}</td>
                <td className="r stoffe-uebrig">{uebrig(z)}</td>
                <td className="stoffe-lager">
                  <div className="stoffe-lager-innen">
                  <div className="stoffe-orte">
                  {z.eigen.map((o, i) => (
                    <span key={'e' + i} className="stoffe-ort" title={[o.ort, o.menge, o.notiz, o.datum].filter(Boolean).join(' · ')}>
                      {o.ort}
                    </span>
                  ))}
                  {z.kataster.slice(0, 2).map((o, i) => (
                    <span key={'k' + i} className="stoffe-ort kataster" title={`${o.ort} · ${t('aus dem Chemikalienkataster')}`}>
                      {o.ort}
                    </span>
                  ))}
                  {z.kataster.length > 2 && (
                    <div className="klein" title={z.kataster.slice(2).map((o) => o.ort).join('\n')}>
                      {t('+{n} weitere', { n: z.kataster.length - 2 })}
                    </div>
                  )}
                  </div>
                  {z.k.erzeugtIn.length > 0 && (
                    <button
                      type="button"
                      className="stoffe-qr"
                      title={t('Etikett mit QR-Code')}
                      aria-label={t('Etikett mit QR-Code')}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setEtikett(z.k.id)
                      }}
                    >
                      <QrSymbol />
                    </button>
                  )}
                  </div>
                </td>
                <td className="aktionen">
                  <button
                    type="button"
                    className="stoffe-zum-baum"
                    title={t('Im Stammbaum zeigen')}
                    aria-label={t('Im Stammbaum zeigen')}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      imStammbaum(z.k.id)
                    }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="6" height="6" rx="1" />
                      <rect x="15" y="15" width="6" height="6" rx="1" />
                      <path d="M9 6h4a2 2 0 0 1 2 2v7" />
                    </svg>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!sichtbar.length && <p className="klein stoffe-leer">{t('Keine Verbindung passt.')}</p>}
      </div>
      {/* Zählzeile unten wie im Stammbaum (Rückmeldung vom 08.11.2026) */}
      <div className="stoffe-fuss">
        <span className="leinwand-info">{t('{n} von {m} Verbindungen', { n: sichtbar.length, m: zeilen.length })}</span>
      </div>
      {k && (
        <MengenKarte
          k={k}
          info={info}
          reaktionen={reaktionen}
          oeffne={oeffne}
          schliessen={() => setGewaehlt(null)}
          kette={laengsterWeg(baum.kanten, k.id)}
          nachId={nachId}
          farbe={farbe}
          cas={namen.get(k.id)?.cas}
          aehnlich={aehnlicheReaktionen(baum.kanten, (id) => nachId.get(id)?.formel, k.id)}
          zeigen={() => imStammbaum(k.id)}
          lager={lager[k.id]}
          name={namen.get(k.id)?.name}
          lagerSetzen={lagerSetzen}
        />
      )}
      {e && (
        <Etikett
          stoff={{ name: e.name || e.peptid, formel: e.formel, mw: e.mw, nummern: e.k.erzeugtIn.map((nr) => ({ nr, datum: info.get(nr)?.datum ?? '' })) }}
          schliessen={() => setEtikett(null)}
        />
      )}
    </div>
  )
}

export type { Knoten }
