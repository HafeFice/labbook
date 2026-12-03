// Formular für einen neuen Eintrag: Nummer (vorgeschlagen wie im Obsidian-Modul), Datum, Projekt, Kurzbezeichnung.
// Mit Vorlage wird ein vorhandener Eintrag kopiert (was mitkommt, steht in shared/kopie.ts). Sonst Art des Eintrags
// als Vorlage aus Bausteinen (shared/bausteine.ts).
import { useEffect, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react'
import type { EintragKurz, Projekt } from '../../shared/typen'
import { api } from './api'
import { heute } from './format'
import { ProjektAuswahl } from './ProjektAuswahl'
import { t } from '../../shared/sprache'
import { BAUSTEINE, VORLAGE_LEER, VORLAGEN_FEST, mitBaustein, moeglicheBausteine, type Baustein, type BausteinId, type EintragsVorlage, PEPTID_TEILE } from '../../shared/bausteine'

// im Dialog nur die Module selbst; weitere Kopien (Stoppuhr 2 …) nimmt man im Eintrag dazu
const nurModule = (l: BausteinId[]): Baustein[] => l.filter((b): b is Baustein => !b.includes(':'))
import { BAUSTEIN_SYMBOL, Linien } from './bausteinSymbole'
import { Tipp } from './Bearbeitbar'
import { BausteinVorschau } from './BausteinVorschau'

type Props = {
  projekte: Projekt[]
  vorschlagProjekt: string
  vorlage?: EintragKurz | null
  abbrechen: () => void
  angelegt: (ordner: string) => void
}

export function NeuerEintrag({ projekte, vorschlagProjekt, vorlage, abbrechen, angelegt }: Props) {
  const [nr, setNr] = useState('')
  const [datum, setDatum] = useState(heute())
  const [projekt, setProjekt] = useState(vorlage?.projekt || vorschlagProjekt || projekte[0]?.name || '')
  const [titel, setTitel] = useState(vorlage?.titel ?? '')
  // Vorlage und Bausteine (Wunsch vom 07.11.2026): feste Vorlagen und eigene aus Laborbuch\_Vorlagen; die
  // Bausteine lassen sich an- und abwählen, eine geänderte Auswahl unter einem Namen als Vorlage speichern
  const [eigene, setEigene] = useState<EintragsVorlage[]>([])
  useEffect(() => {
    let ab = false
    api
      .eintragsVorlagen()
      .then((v) => !ab && setEigene(v))
      .catch(() => {})
    return () => {
      ab = true
    }
  }, [])
  const alleVorlagen = [...VORLAGEN_FEST, ...eigene, VORLAGE_LEER]
  const [vorlageId, setVorlageId] = useState('organisch')
  const gewaehlt = alleVorlagen.find((v) => v.id === vorlageId) ?? VORLAGEN_FEST[0]
  const synthese = gewaehlt.synthese === 'peptid' ? 'peptid' : 'organisch'
  const [bausteine, setBausteine] = useState<Baustein[]>(nurModule(VORLAGEN_FEST[0].bausteine))
  const [vorlagenName, setVorlagenName] = useState('')
  const [vorlagenMeldung, setVorlagenMeldung] = useState('')
  const waehleVorlage = (v: EintragsVorlage) => {
    setVorlageId(v.id)
    setBausteine(nurModule(v.bausteine))
    setVorlagenName('')
    setVorlagenMeldung('')
  }
  const geaendert = bausteine.join() !== gewaehlt.bausteine.join()
  // dazunehmen an der üblichen Stelle (mitBaustein), eine selbst gewählte Reihenfolge der übrigen bleibt
  // nur Module, keine weiteren Kopien: mitBaustein fügt hier nur ein, was noch fehlt
  const umschalten = (b: Baustein) => !PEPTID_TEILE.includes(b) && setBausteine((x) => (x.includes(b) ? x.filter((y) => y !== b) : nurModule(mitBaustein(x, b))))
  // Reihenfolge (Rückmeldung vom 09.11.2026): die gewählten Bausteine stehen vorn in der Reihenfolge des neuen Eintrags und
  // lassen sich an eine andere Stelle ziehen, die übrigen dahinter
  const [gezogen, setGezogen] = useState<Baustein | null>(null)
  const [ablage, setAblage] = useState<{ b: Baustein; nachher: boolean } | null>(null)
  const legeAb = (von: Baustein, zu: Baustein, nachher: boolean) =>
    setBausteine((x) => {
      if (von === zu || !x.includes(von) || !x.includes(zu)) return x
      const ohne = x.filter((y) => y !== von)
      const i = ohne.indexOf(zu) + (nachher ? 1 : 0)
      return [...ohne.slice(0, i), von, ...ohne.slice(i)]
    })
  // eigene Vorlage per Rechtsklick löschen (Rückmeldung vom 12.11.2026); gespeichert ohne Bausteine heißt entfernt
  const [vorlagenMenue, setVorlagenMenue] = useState<{ v: EintragsVorlage; x: number; y: number } | null>(null)
  useEffect(() => {
    if (!vorlagenMenue) return
    const zu = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return
      if (ev.type === 'mousedown' && (ev.target as HTMLElement | null)?.closest?.('.kontext-menue')) return
      setVorlagenMenue(null)
    }
    window.addEventListener('mousedown', zu)
    window.addEventListener('keydown', zu)
    window.addEventListener('blur', zu)
    return () => {
      window.removeEventListener('mousedown', zu)
      window.removeEventListener('keydown', zu)
      window.removeEventListener('blur', zu)
    }
  }, [vorlagenMenue])
  const vorlageLoeschen = async (v: EintragsVorlage) => {
    setVorlagenMenue(null)
    setVorlagenMeldung('')
    const r = await api.eintragsVorlageSpeichern({ name: v.name, bausteine: [] })
    if ('fehler' in r) return setVorlagenMeldung(r.fehler)
    setEigene(r.vorlagen)
    if (vorlageId === v.id) waehleVorlage(VORLAGEN_FEST[0])
  }

  // eigene Vorlage gewählt und geändert: unter ihrem Namen speichern; sonst (fest oder „+“) unter einem neuen Namen
  const eigeneGewaehlt = !gewaehlt.fest
  const neueVorlage = gewaehlt.id === VORLAGE_LEER.id
  const alsVorlageSpeichern = async () => {
    setVorlagenMeldung('')
    const name = eigeneGewaehlt ? gewaehlt.name : vorlagenName.trim()
    const r = await api.eintragsVorlageSpeichern({ name, bausteine, ...(synthese === 'peptid' ? { synthese } : {}), ...(gewaehlt.material ? { material: gewaehlt.material } : {}) })
    if ('fehler' in r) return setVorlagenMeldung(r.fehler)
    setEigene(r.vorlagen)
    const neu = r.vorlagen.find((v) => v.name.toLowerCase() === name.toLowerCase())
    if (neu) setVorlageId(neu.id)
    setVorlagenName('')
  }
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)

  // Vorschlag folgt dem Projekt (Testreaktionen: TRxxx), bis jemand selbst eine Nummer eintippt
  const [nrVonHand, setNrVonHand] = useState(false)
  // leeres Laborbuch ohne Kürzel: kein Vorschlag, die erste Nummer legt das Kürzel fest (Wahl vom 19.11.2026: „Kürzel machen wir verpflichtend“)
  const [ohneKuerzel, setOhneKuerzel] = useState(false)
  useEffect(() => {
    if (nrVonHand) return
    let ab = false
    api
      .naechsteNummer(projekt)
      .then((n) => {
        if (ab) return
        setNr(n)
        setOhneKuerzel(!n)
      })
      .catch(() => {})
    return () => {
      ab = true
    }
  }, [projekt, nrVonHand])

  const anlegen = async (e: FormEvent) => {
    e.preventDefault()
    if (ohneKuerzel && !/^[A-Z]{1,4}\d{3,}$/.test(nr.trim())) {
      setFehler(t('Die erste Nummer legt dein Kürzel fest: 1 bis 4 Großbuchstaben und eine dreistellige Zahl, z. B. AB001.'))
      return
    }
    setLaeuft(true)
    setFehler('')
    try {
      const r = vorlage
        ? await api.eintragKopieren(vorlage.ordner, { nr, datum, projekt, titel })
        : await api.neuerEintrag({ nr, datum, projekt, titel, ...(synthese === 'peptid' ? { synthese } : {}), bausteine, ...(gewaehlt.material ? { material: gewaehlt.material } : {}) })
      if ('fehler' in r) setFehler(r.fehler)
      else angelegt(r.ordner)
    } catch (err) {
      setFehler(String(err))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <div className="bereiche neu-bereich">
      <form className="panel neu-formular" onSubmit={anlegen}>
        <h2>{vorlage ? t('Neuer Eintrag nach Vorlage {nr}', { nr: vorlage.nr }) : t('Neuer Eintrag')}</h2>
        {vorlage && (
          <p className="klein" title={t('Ohne Mengen, Ergebnisse, Daten, Beschreibung und Fotos')}>
            {t('Übernimmt Stoffe, Äquivalente, Produkte und Schema, ohne Mengen und Ergebnisse.')}
          </p>
        )}
        {!vorlage && (
          <>
            <div className="synthese-wahl" role="radiogroup" aria-label={t('Vorlage')}>
              {alleVorlagen.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={vorlageId === v.id}
                  className={vorlageId === v.id ? 'an' : undefined}
                  onClick={() => waehleVorlage(v)}
                  onContextMenu={
                    v.fest
                      ? undefined
                      : (ev: ReactMouseEvent) => {
                          ev.preventDefault()
                          setVorlagenMenue({ v, x: ev.clientX, y: ev.clientY })
                        }
                  }
                  title={v.id === VORLAGE_LEER.id ? t('Neue Vorlage: Bausteine wählen und speichern') : v.fest ? undefined : t('Rechtsklick: Vorlage löschen')}
                  aria-label={v.id === VORLAGE_LEER.id ? t('Neue Vorlage') : undefined}
                >
                  {v.id === VORLAGE_LEER.id ? '+' : v.fest ? t(v.name) : v.name}
                </button>
              ))}
            </div>
            {vorlagenMenue && (
              <div className="kontext-menue" role="menu" aria-label={vorlagenMenue.v.name} style={{ left: Math.min(vorlagenMenue.x, window.innerWidth - 230), top: Math.min(vorlagenMenue.y, window.innerHeight - 60) }}>
                <button type="button" role="menuitem" className="kontext-gefahr" onClick={() => void vorlageLoeschen(vorlagenMenue.v)}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16" />
                    <path d="M10 11v6M14 11v6" />
                    <path d="M6 7l1 13h10l1-13M9 7V4h6v3" />
                  </svg>
                  {t('Vorlage „{name}“ löschen', { name: vorlagenMenue.v.name })}
                </button>
              </div>
            )}
            <div className="baustein-wahl" aria-label={t('Bausteine')}>
              {[...bausteine.map((id) => BAUSTEINE.find((b) => b.id === id)!).filter(Boolean), ...BAUSTEINE.filter((b) => !bausteine.includes(b.id))]
                .filter((b) => moeglicheBausteine(synthese === 'peptid').includes(b.id))
                .map((b) => (
                <Tipp key={b.id} hell ohneFokus verzoegerung={350} className="baustein-tipp" inhalt={<BausteinVorschau id={b.id} name={b.name} />}>
                  <button
                    type="button"
                    aria-pressed={bausteine.includes(b.id)}
                    className={'baustein-kachel' + (bausteine.includes(b.id) ? ' an' : '') + (ablage?.b === b.id ? (ablage.nachher ? ' ziel-nach' : ' ziel-vor') : '')}
                    onClick={() => umschalten(b.id)}
                    disabled={b.id === 'peptid'}
                    draggable={bausteine.includes(b.id) && b.id !== 'peptid'}
                    title={PEPTID_TEILE.includes(b.id) ? t('Gehört zur Peptidsynthese; ziehen: Reihenfolge ändern') : bausteine.includes(b.id) ? t('Ziehen: Reihenfolge ändern') : undefined}
                    onDragStart={(e) => {
                      setGezogen(b.id)
                      e.dataTransfer.setData('application/x-laborbuch-baustein', b.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragEnd={() => (setGezogen(null), setAblage(null))}
                    onDragOver={(e) => {
                      if (!gezogen || gezogen === b.id || !bausteine.includes(b.id)) return
                      e.preventDefault()
                      const r = e.currentTarget.getBoundingClientRect()
                      setAblage({ b: b.id, nachher: e.clientX > r.left + r.width / 2 })
                    }}
                    onDragLeave={() => setAblage((a) => (a?.b === b.id ? null : a))}
                    onDrop={(e) => {
                      if (!gezogen || !bausteine.includes(b.id)) return
                      e.preventDefault()
                      const r = e.currentTarget.getBoundingClientRect()
                      legeAb(gezogen, b.id, e.clientX > r.left + r.width / 2)
                      setGezogen(null)
                      setAblage(null)
                    }}
                  >
                    <Linien groesse={18}>{BAUSTEIN_SYMBOL[b.id]}</Linien>
                    {/* lange Wörter mit fester Trennstelle; Electron trennt nicht selbst */}
                    <span>{t(b.name).replace('Reaktionsschema', 'Reaktions­schema').replace('Stofftabelle', 'Stoff­tabelle').replace('Beschreibung', 'Beschrei­bung')}</span>
                  </button>
                </Tipp>
              ))}
            </div>
            {(geaendert || neueVorlage) && (
              <div className="vorlage-speichern">
                {!eigeneGewaehlt && <input value={vorlagenName} onChange={(e) => setVorlagenName(e.target.value)} placeholder={t('Name der Vorlage, z. B. Säulenchromatographie')} maxLength={60} />}
                <button
                  type="button"
                  className="knopf zweit"
                  onClick={() => void alsVorlageSpeichern()}
                  disabled={(!eigeneGewaehlt && !vorlagenName.trim()) || !bausteine.length}
                  title={eigeneGewaehlt ? t('Vorlage „{name}“ mit dieser Auswahl speichern', { name: gewaehlt.name }) : t('Vorlage für neue Einträge, auf beiden Rechnern')}
                >
                  {t('Speichern')}
                </button>
                {vorlagenMeldung && <span className="rohdaten-meldung">{vorlagenMeldung}</span>}
              </div>
            )}
          </>
        )}
        <div className="formular-zeilen">
          <label>
            <span>{t('Nummer')}</span>
            <input value={nr} onChange={(e) => (setNr(e.target.value), setNrVonHand(true))} required maxLength={40} placeholder={ohneKuerzel ? t('z. B. AB001') : 'ST201'} autoFocus={ohneKuerzel} />
            {ohneKuerzel && <small className="formular-hinweis">{t('Erster Eintrag: Die Buchstaben werden dein Kürzel (oft die Initialen), alle weiteren Nummern zählen davon weiter.')}</small>}
          </label>
          <label>
            <span>{t('Datum')}</span>
            <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />
          </label>
          <div className="formular-feld">
            <span>{t('Projekt')}</span>
            <ProjektAuswahl projekte={projekte} wert={projekt} setze={setProjekt} />
          </div>
          <label className="breit">
            <span>{t('Kurzbezeichnung')}</span>
            <input value={titel} onChange={(e) => setTitel(e.target.value)} placeholder={t('z. B. Amidkupplung Benzoesäure mit Benzylamin')} autoFocus />
          </label>
        </div>
        {fehler && <div className="meldung">{fehler}</div>}
        <div className="knoepfe">
          <button type="submit" className="knopf" disabled={laeuft || !nr}>
            {laeuft ? t('Legt an …') : vorlage ? t('Kopie anlegen') : t('Anlegen')}
          </button>
          <button type="button" className="knopf zweit" onClick={abbrechen}>
            {t('Abbrechen')}
          </button>
        </div>
      </form>
    </div>
  )
}
