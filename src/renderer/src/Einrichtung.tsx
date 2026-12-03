// Einrichtung: eine Liste, die alles auf diesem Rechner einrichtet (Wunsch vom 26.10.2026: Einrichtung und
// Installer als ein Ablauf; wer die App neu installiert, z. B. jemand anderes im Team, soll ohne Hilfe durchkommen).
// Der Installer startet die App, die App öffnet diese Liste von selbst: beim ersten Start, wenn kein Laborbuch da ist
// und einmal, wenn neue Schritte dazukommen (EINRICHTUNG_STUFE). Was die App findet, ist abgehakt; bei den übrigen
// Punkten hilft ein Knopf. Claude-App und Claude Code installiert die Person selbst (Fenster bzw. Dialog der Programme),
// die Laborbuch-App ändert deren Einstellungen nie.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { EinrichtungStand, RechnerStand, SicherungStand } from '../../shared/typen'
import { aelter, gleicherOrdner, projekteAusText, projektOrdner, WINGET_CLAUDE_CODE, anschlussVeraltet } from '../../shared/einrichtung'
import { api } from './api'
import { useClaudeAngemeldet } from './claudeAnmeldung'
import { ART_TEXT, EINGEBAUT, oeffneVerbinden, useApps } from './appWahl'
import { SPRACHEN, sprache as oberflaeche, t } from '../../shared/sprache'
import { meldeEinrichtungChat } from './einrichtungChat'
import { Hinweise } from './Bearbeitbar'
import { BestandslisteDialog } from './Bestandsliste'

// Darstellung je Rechner (Wunsch vom 26.10.2026: der farbige Kopf wandert beim Scrollen mit; seit seiner
// Rückmeldung am Nachmittag ist das die Vorgabe, stehen bleibt er nur, wenn es in der Einrichtung angehakt ist)
export const KOPF_SCHLUESSEL = 'kopf-fest'
export const KOPF_EREIGNIS = 'laborbuch:kopf'
export function kopfBleibtStehen(): boolean {
  try {
    return localStorage.getItem(KOPF_SCHLUESSEL) === 'ja'
  } catch {
    return false
  }
}

// knapp nach Vorgabe (laborbuch-ui-knapp, 27.10.2026 auch für die Einrichtung): in der Zeile nur der Stand,
// Erklärungen im Tooltip (tipp) über Titel und Text
// info: Hintergrund im ⓘ neben dem Titel statt im Tooltip (Rückmeldung 08.11.2026: Tooltips kurz, Hintergrund ins ⓘ)
function Zeile({ ok, optional, titel, tipp, info, children, knoepfe }: { ok: boolean; optional?: boolean; titel: string; tipp?: string; info?: string; children: ReactNode; knoepfe?: ReactNode }) {
  return (
    <div className={'einrichtung-zeile' + (ok ? ' ok' : optional ? ' optional' : ' fehlt')}>
      <span className="einrichtung-zeichen" aria-hidden="true">
        {ok ? '✓' : optional ? '–' : '!'}
      </span>
      <div className="einrichtung-inhalt" title={tipp}>
        <div className="einrichtung-titel">
          {titel}
          {info && <Hinweise warnungen={[]} hinweise={[]} info={<p className="info-text">{info}</p>} />}
        </div>
        <div className="einrichtung-text">{children}</div>
      </div>
      {knoepfe && <div className="einrichtung-knoepfe">{knoepfe}</div>}
    </div>
  )
}

// Programme auf diesem Rechner, wie im Willkommensfenster (Schritt „Programme“, seit 0.86.0; hier seit 0.87.0, damit
// sich Python und die Pakete auch später nachholen lassen)
function ProgrammeZeilen({ melden }: { melden: (m: string) => void }) {
  const [r, setR] = useState<RechnerStand | null>(null)
  const [laeuft, setLaeuft] = useState<'python' | 'pakete' | null>(null)
  const laden = useCallback(() => {
    void api.einrichtung.rechner().then(setR)
  }, [])
  useEffect(laden, [laden])
  const installiere = async (was: 'python' | 'pakete') => {
    setLaeuft(was)
    try {
      const x = await api.einrichtung.installiere(was)
      if ('probe' in x) melden(t('Probelauf: Hier würde jetzt installiert. Auf diesem Rechner ändert der Probelauf nichts.'))
      else if ('fehler' in x) melden(t('Die Installation ist nicht gelungen: {fehler}', { fehler: x.fehler }))
      laden()
    } finally {
      setLaeuft(null)
    }
  }
  if (!r) return null
  const py = r.python
  const knopf = (was: 'python' | 'pakete', text: string) => (
    <button type="button" disabled={!!laeuft} title={t('Installation über winget; du nimmst damit die Bedingungen des Pakets an.')} onClick={() => void installiere(was)}>
      {laeuft === was ? t('läuft …') : text}
    </button>
  )
  return (
    <>
      <Zeile ok={r.chemdraw} optional titel="ChemDraw">
        {r.chemdraw ? t('Strukturen und Schemata zeichnet die App mit ChemDraw.') : t('Nicht gefunden. Strukturen zeichnest du dann im eingebauten Editor.')}
      </Zeile>
      <Zeile ok={r.mestrenova} optional titel="MestReNova">
        {r.mestrenova ? t('NMR-Messungen lassen sich auch in MestReNova öffnen.') : t('Nicht gefunden. NMR-Messungen öffnest du im eingebauten NMR-Fenster.')}
      </Zeile>
      <Zeile
        ok={py.da && !py.fehlt.length && !py.unklar}
        optional
        titel="Python"
        knoepfe={!py.da ? (r.winget ? knopf('python', t('Installieren')) : undefined) : py.fehlt.length ? knopf('pakete', t('Pakete einrichten')) : undefined}
      >
        {!py.da
          ? t('Nicht gefunden. Ohne Python zeichnet Claude keine Auswertebilder (NMR, LC-MS). Installation über winget; du nimmst damit die Bedingungen des Pakets an.')
          : py.unklar
            ? t('Gefunden, antwortet aber nicht. Die Auswertebilder von Claude brauchen es.')
            : py.fehlt.length
              ? t('Gefunden. Für die Auswertebilder von Claude fehlen noch: {pakete}.', { pakete: py.fehlt.join(', ') })
              : t('Mit allen Paketen für die Auswertebilder von Claude (NMR, LC-MS).')}
      </Zeile>
      <Zeile
        ok={r.proteowizard}
        optional
        titel="ProteoWizard"
        knoepfe={
          r.proteowizard ? undefined : (
            <button type="button" onClick={() => void api.einrichtung.proteowizardSeite()}>
              {t('Zur Seite')}
            </button>
          )
        }
      >
        {r.proteowizard ? t('MS-Daten von Waters, SCIEX, Bruker, Shimadzu und Agilent MassHunter wandelt die App damit um.') : t('Nicht gefunden. Nur nötig für MS-Daten von Waters, SCIEX, Bruker, Shimadzu oder Agilent MassHunter.')}
      </Zeile>
    </>
  )
}

// Tägliche Sicherung (Entscheidung vom 08.11.2026): Stand, jetzt sichern, Ordner öffnen, externe Platte
function SicherungZeile({ melden }: { melden: (m: string) => void }) {
  const [s, setS] = useState<SicherungStand | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const laden = useCallback(() => {
    api.sicherung
      .stand()
      .then(setS)
      .catch(() => undefined)
  }, [])
  useEffect(laden, [laden])
  // nachsehen, solange die Einrichtung offen ist: während eines Laufs (auch des automatischen) alle zwei Sekunden,
  // sonst alle zehn, damit ein später begonnener Lauf und sein Ergebnis erscheinen
  const sichert = laeuft || !!s?.laeuft
  useEffect(() => {
    const uhr = window.setInterval(laden, s?.laeuft ? 2000 : 10_000)
    return () => window.clearInterval(uhr)
  }, [s?.laeuft, laden])
  const datum = (x: string) => (oberflaeche() === 'en' ? x : `${x.slice(8, 10)}.${x.slice(5, 7)}.${x.slice(0, 4)}`)
  const heute = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })()
  // ein Stand mit einem Datum nach heute (Uhr falsch gestellt) zählt nicht als „zuletzt“
  const staende = (s?.lokal?.staende ?? []).filter((x) => x.slice(0, 10) <= heute)
  const letzter = staende.length ? staende[staende.length - 1] : null
  const lueckenhaft = (s?.lokal?.letzter?.fehler.length ?? 0) > 0
  // ok, wenn der letzte Stand höchstens drei Tage alt ist und nichts schiefging
  const ok = !!letzter && !lueckenhaft && !s?.fehler && Date.now() - new Date(`${letzter.slice(0, 10)}T00:00:00`).getTime() < 3 * 86_400_000
  const gesperrt = sichert || !!s?.neustart
  const jetzt = async () => {
    setLaeuft(true)
    try {
      setS(await api.sicherung.jetzt())
    } catch (x) {
      melden(String(x))
    } finally {
      setLaeuft(false)
    }
  }
  const platte = async () => {
    const r = await api.sicherung.externWaehlen()
    setS(r.stand)
    if (r.fehler) melden(r.fehler)
  }
  const ex = s?.extern
  const exStaende = (ex?.staende ?? []).filter((x) => x.slice(0, 10) <= heute)
  const exLetzter = exStaende.length ? exStaende[exStaende.length - 1] : null
  return (
    <Zeile
      ok={ok}
      optional
      titel={t('Sicherung')}
      tipp={t('Tägliche Sicherung auf diesem Rechner, außerhalb des abgeglichenen Ordners')}
      info={t(
        'Jeden Tag beim Start ein Stand auf diesem Rechner, außerhalb des abgeglichenen Ordners: das Laborbuch und aus dem übrigen Ordner Notizen und Dateien bis 20 MB, ohne Installer und ohne die Rohdaten von ORCA-Rechnungen. Aufbewahrt werden die letzten 14 Tage, 8 Wochen und 12 Monate. Einen Eintrag holst du mit Rechtsklick in der Seitenleiste zurück („Ältere Fassung …“).'
      )}
      knoepfe={
        <>
          <button type="button" onClick={() => void jetzt()} disabled={gesperrt} title={t('Jetzt einen weiteren Stand anlegen')}>
            {sichert ? t('Sichert …') : t('Jetzt sichern')}
          </button>
          {letzter && (
            <button type="button" onClick={() => void api.sicherung.oeffnen()} title={t('Zurückholen per Rechtsklick auf den Eintrag in der Seitenleiste')}>
              {t('Ordner öffnen')}
            </button>
          )}
          <button type="button" onClick={() => void platte()} disabled={!!s?.neustart} title={t('Zusätzlich auf eine externe Platte sichern')}>
            {ex ? t('Andere Platte …') : t('Externe Platte …')}
          </button>
          {ex && (
            <button type="button" onClick={async () => setS(await api.sicherung.externEntfernen())}>
              {t('Ohne Platte')}
            </button>
          )}
        </>
      }
    >
      {s?.neustart
        ? t('Gilt nach dem Neustart.')
        : letzter
          ? staende.length === 1
            ? t('Zuletzt {datum}, ein Stand.', { datum: datum(letzter) })
            : t('Zuletzt {datum}, {n} Stände.', { datum: datum(letzter), n: staende.length })
          : t('Noch keine Sicherung; die erste kommt eine Minute nach dem Start.')}
      {ex && !s?.neustart && (
        <div className="klein">
          {!ex.da ? mitPfad(t('Externe Platte nicht angeschlossen ({pfad}).'), ex.platte) : exLetzter ? t('Externe Platte: zuletzt {datum}.', { datum: datum(exLetzter) }) : t('Externe Platte: noch keine Sicherung.')}
        </div>
      )}
      {s?.fehler && <div className="hinweis-text">{s.fehler}</div>}
      {s?.hinweise && <div className="klein">{s.hinweise}</div>}
    </Zeile>
  )
}

// übersetzter Text mit dem Pfad als hervorgehobenem Teil an der Stelle von {pfad}
function mitPfad(text: string, pfad: string): ReactNode {
  const [vor, nach = ''] = text.split('{pfad}')
  return (
    <>
      {vor}
      <span className="pfad">{pfad}</span>
      {nach}
    </>
  )
}

// mitClaudeSofort: aus dem Willkommensfenster mit „Den Rest mit Claude einrichten“ gekommen (P11)
export function Einrichtung({ schliessen, mitClaudeSofort }: { schliessen: (() => void) | null; mitClaudeSofort?: boolean }) {
  const [stand, setStand] = useState<EinrichtungStand | null>(null)
  const angemeldet = useClaudeAngemeldet(stand?.claude.pfad)
  const apps = useApps()
  const [neustart, setNeustart] = useState(false)
  const [leer, setLeer] = useState<string | null>(null)
  const [meldung, setMeldung] = useState('')
  const [kopfFest, setKopfFest] = useState(kopfBleibtStehen)
  // Größe der Oberfläche (main/fenstergroesse.ts), je Rechner
  const [zoom, setZoom] = useState(1.1)
  useEffect(() => {
    void api.zoom().then(setZoom)
    return api.beiZoom(setZoom)
  }, [])
  const [kopiert, setKopiert] = useState<'' | 'winget' | 'cowork'>('')
  const [name, setName] = useState('')
  const [gebiet, setGebiet] = useState('')
  const [projekteText, setProjekteText] = useState('')
  const [sprache, setSprache] = useState<'Deutsch' | 'Englisch'>(oberflaeche() === 'en' ? 'Englisch' : 'Deutsch')
  const [wuensche, setWuensche] = useState('')
  const [angelegt, setAngelegt] = useState<string[] | null>(null)
  const [hinweis, setHinweis] = useState<{ wo: 'claudeCode' | 'anschluss'; text: string } | null>(null)

  const laden = useCallback(() => {
    api.einrichtung
      .stand()
      .then((s) => {
        setStand(s)
        setName((n) => n || s.person || '')
      })
      .catch((x) => setMeldung(String(x)))
  }, [])
  useEffect(laden, [laden])
  // Claude hat im Gespräch der Einrichtung etwas eingestellt: neu lesen
  useEffect(() => api.einrichtung.beiAenderung(laden), [laden])

  // Einrichtung mit Claude (P11): die Einrichtung rückt nach links, rechts führt Claude im Chat durch die Schritte
  const [mitClaude, setMitClaude] = useState(false)
  // Bestandsliste einrichten (seit 0.98.0): datei null heißt erst wählen
  const [bestand, setBestand] = useState<{ datei: string | null } | null>(null)
  const starteMitClaude = () => {
    setMitClaude(true)
    meldeEinrichtungChat(true, t('Bitte richte die Laborbuch-App mit mir ein.'))
  }
  const sofortGestartet = useRef(false)
  useEffect(() => {
    if (!mitClaudeSofort || sofortGestartet.current || !stand?.laborbuch.pfad || !stand.claude.pfad) return
    sofortGestartet.current = true
    starteMitClaude()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mitClaudeSofort, stand])
  // beim Schließen gilt im Chat wieder das Gespräch des Eintrags
  useEffect(() => () => meldeEinrichtungChat(false), [])

  useEffect(() => {
    if (!schliessen) return
    // Esc im Chat rechts gehört dem Chat, nicht der Einrichtung
    const taste = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target instanceof Element && e.target.closest('.rechts')) && schliessen()
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [schliessen])

  const laborbuchWaehlen = async () => {
    setMeldung('')
    setLeer(null)
    const r = await api.einrichtung.laborbuchWaehlen()
    if ('leer' in r) setLeer(r.leer)
    else if ('fehler' in r) setMeldung(r.fehler)
    else if ('vault' in r) {
      if (r.neustart) setNeustart(true)
      laden()
    }
  }

  const anlegen = async () => {
    if (!leer) return
    const r = await api.einrichtung.laborbuchAnlegen(leer)
    setLeer(null)
    if ('fehler' in r) setMeldung(r.fehler)
    else if ('vault' in r && r.neustart) setNeustart(true)
    laden()
  }

  const rohdatenWaehlen = async () => {
    setMeldung('')
    await api.einrichtung.rohdatenWaehlen()
    laden()
  }

  const nameUebernehmen = async () => {
    setMeldung('')
    const r = await api.einrichtung.person(name)
    if ('fehler' in r) setMeldung(r.fehler)
    else {
      setStand(r)
      setName(r.person ?? name)
    }
  }

  const gedaechtnisAnlegen = async () => {
    setMeldung('')
    const r = await api.einrichtung.gedaechtnis({ name, gebiet, projekte: projekteText, sprache, wuensche })
    if ('fehler' in r) return setMeldung(r.fehler)
    setAngelegt(r.angelegt)
    setStand(r.stand)
    setProjekteText('')
    if (r.hinweis) setMeldung(r.hinweis)
  }

  const anschlussInstallieren = async () => {
    setMeldung('')
    const r = await api.einrichtung.anschluss()
    if ('fehler' in r) return setMeldung(r.fehler)
    setHinweis({
      wo: 'anschluss',
      text: r.geoeffnet
        ? t('In der Claude-App ist ein Fenster aufgegangen: dort auf „Installieren“ klicken. Der Laborbuch-Ordner ist schon eingetragen. Danach hier „Erneut prüfen“.')
        : t('Der Explorer zeigt jetzt Laborbuch.mcpb: die Datei in die Claude-App ziehen (Einstellungen, Erweiterungen) und dort installieren. Danach hier „Erneut prüfen“.') + ' ' + t('Das ist nur einmal nötig, danach bleibt der Anschluss mit jedem Update aktuell.')
    })
  }

  const claudeCodeInstallieren = async () => {
    setHinweis({ wo: 'claudeCode', text: t('Claude Code wird installiert …') })
    const still = await api.einrichtung.installiere('claude')
    if ('ok' in still) {
      setHinweis({ wo: 'claudeCode', text: t('Claude Code ist installiert. Jetzt anmelden.') })
      laden()
      return
    }
    if ('probe' in still) return setHinweis({ wo: 'claudeCode', text: t('Probelauf: Hier würde jetzt installiert. Auf diesem Rechner ändert der Probelauf nichts.') })
    const ok = await api.einrichtung.claudeCode()
    setHinweis({
      wo: 'claudeCode',
      text: ok
        ? t('Ein Fenster installiert jetzt Claude Code; dort Fragen mit „Y“ bestätigen. Ist es fertig, die App neu starten und im Terminal rechts einmal anmelden.')
        : t('Das Fenster ließ sich nicht öffnen. Den Befehl unten kopieren und in ein Windows-Terminal einfügen.')
    })
  }

  // nach einem neuen Laborbuch-Ordner erst neu starten, ohne die Einrichtung abzuschließen: danach öffnet sie sich
  // wieder und es geht mit Name und Gedächtnis weiter
  const fertig = async () => {
    if (neustart) return void (await api.einrichtung.neuStarten())
    await api.einrichtung.fertig()
    schliessen?.()
  }

  const s = stand
  const kurz = (p: string | null) => (p ? p.replace(/^[A-Z]:\\Users\\[^\\]+\\/i, '…\\') : '')
  const kopiere = (art: 'winget' | 'cowork', text: string) => void navigator.clipboard.writeText(text).then(() => setKopiert(art))

  // Gedächtnis: was fehlt und was "Anlegen" deshalb anlegen würde (gleiche Regeln wie im Hauptprozess)
  const g = s?.gedaechtnis ?? null
  const neueProjekte = projekteAusText(projekteText).filter((p) => !g?.projekte.some((x) => x.name.toLowerCase() === p.toLowerCase()))
  const wuerdeAnlegen = g
    ? [
        ...(g.anweisung ? [] : ['ANWEISUNGEN.md']),
        ...(g.index ? [] : ['INDEX.md']),
        ...(g.gemeinsam ? [] : ['Gemeinsam/Methoden.md']),
        ...g.projekte.filter((p) => !p.seite).map((p) => `${projektOrdner(p.name)}/PROJECT_STATE.md`),
        ...neueProjekte.map((p) => `${projektOrdner(p)}/PROJECT_STATE.md`)
      ]
    : []
  // nötig sind Anweisungen, INDEX.md und Gemeinsam/Methoden.md; Startseiten der Projekte sind empfohlen, nicht Pflicht
  // (nicht jedes Projekt braucht eine, z. B. Testreaktionen)
  const gedaechtnisOk = !!g && !!g.anweisung && g.index && g.gemeinsam

  // Claude-App mit Anschluss
  const ca = s?.claudeApp
  const anschlussAlt = !!ca?.anschluss && !!ca.mitgeliefert && anschlussVeraltet(ca.anschluss.version, ca.mitgeliefert)
  const anschlussAnderswo = !!ca?.anschluss?.ordner && !!s?.laborbuch.pfad && !gleicherOrdner(ca.anschluss.ordner, s.laborbuch.pfad)
  // eine ältere Fassung ist nur ein Hinweis (der Anschluss läuft weiter), sonst stünde der Schritt nach jedem Update offen
  const anschlussOk = !!ca?.da && !!ca.anschluss && ca.anschluss.aktiv && !anschlussAnderswo

  // Fortschritt über die nötigen Schritte
  const schritte = s ? [!!s.laborbuch.pfad, !!s.person, !!s.claude.pfad, anschlussOk, gedaechtnisOk] : []
  const erledigt = schritte.filter(Boolean).length

  return (
    <div className={'einrichtung-huelle' + (mitClaude ? ' mit-claude' : '')} role="dialog" aria-modal={!mitClaude} aria-label={t('Einrichtung')}>
      <div className="einrichtung">
        <div className="einrichtung-kopf">
          <div>
            <h2 title={t('Einstellungen dieses Rechners')}>{t('Einrichtung')}</h2>
            <p className="klein">Version {s?.version ?? '…'}</p>
          </div>
          {/* Einrichtung mit Claude (P11): braucht ein Laborbuch und Claude Code, ein neu gewählter Ordner gilt erst nach dem Neustart */}
          {s?.laborbuch.pfad && s.claude.pfad && !neustart && (
            <span className="einrichtung-mit-claude">
              {mitClaude ? (
                <>
                  <span className="klein">{t('Claude führt rechts durch die Einrichtung.')}</span>
                  <button type="button" onClick={() => (setMitClaude(false), meldeEinrichtungChat(false))}>
                    {t('Ohne Claude')}
                  </button>
                </>
              ) : (
                <button type="button" className="haupt" onClick={starteMitClaude} title={t('Claude richtet rechts im Chat mit dir ein')}>
                  {t('Mit Claude einrichten')}
                </button>
              )}
            </span>
          )}
          {schliessen && (
            <button type="button" className="einrichtung-zu" aria-label={t('Schließen')} title={t('Schließen')} onClick={schliessen}>
              ✕
            </button>
          )}
        </div>
        {!s ? (
          <p className="klein">{t('Wird geprüft …')}</p>
        ) : (
          <>
            {!s.eingerichtet ? (
              <p className="einrichtung-willkommen">{t('Willkommen beim Laborbuch. Was fehlt, richtet der Knopf rechts ein.')}</p>
            ) : (
              s.zeigen && <p className="einrichtung-willkommen">{t('Neu: Name, Anschluss für die Claude-App und Gedächtnis.')}</p>
            )}
            <div className="einrichtung-fortschritt" aria-label={t('{erledigt} von {n} Schritten erledigt', { erledigt, n: schritte.length })}>
              <div className="einrichtung-balken">
                <span style={{ width: `${(100 * erledigt) / Math.max(1, schritte.length)}%` }} />
              </div>
              <span className="klein">{t('{erledigt} von {n} Schritten erledigt', { erledigt, n: schritte.length })}</span>
            </div>

            {/* Sprache ganz oben und zweisprachig benannt, damit sie auch findet, wer kein Deutsch liest */}
            <Zeile ok titel="Sprache / Language" tipp={t('Sprache der App auf diesem Rechner')}>
              <span className="sprache-wahl" role="radiogroup" aria-label="Sprache / Language">
                {SPRACHEN.map((x) => (
                  <button
                    key={x.wert}
                    type="button"
                    role="radio"
                    aria-checked={oberflaeche() === x.wert}
                    className={oberflaeche() === x.wert ? 'an' : undefined}
                    onClick={() => oberflaeche() !== x.wert && void api.spracheSetzen(x.wert)}
                  >
                    {x.name}
                  </button>
                ))}
              </span>
            </Zeile>

            <h3 className="einrichtung-gruppe">{t('Laborbuch')}</h3>
            <Zeile
              ok={!!s.laborbuch.pfad}
              titel={t('Laborbuch-Ordner')}
              tipp={t('Ordner mit dem Ordner „Laborbuch“, am besten einer, der sich abgleicht')}
              knoepfe={
                <button type="button" onClick={laborbuchWaehlen}>
                  {s.laborbuch.pfad ? t('Anderen Ordner …') : t('Ordner wählen …')}
                </button>
              }
            >
              {s.laborbuch.pfad ? (
                <>
                  <span className="pfad">{kurz(s.laborbuch.pfad)}</span> {s.laborbuch.eintraege === 1 ? t('mit einem Eintrag') : t('mit {n} Einträgen', { n: s.laborbuch.eintraege })}
                  {s.laborbuch.quelle === 'nextcloud' && ' ' + t('(von selbst gefunden: Nextcloud\\Claude)')}
                  {s.laborbuch.quelle === 'umgebung' && ' ' + t('(Testordner aus LABORBUCH_VAULT)')}
                </>
              ) : (
                t('Nicht gefunden.')
              )}
              {s.laborbuch.gewaehlt && s.laborbuch.gewaehlt !== s.laborbuch.pfad && <div className="hinweis-text">{t('Gewählt: {pfad}; gilt nach dem Neustart.', { pfad: kurz(s.laborbuch.gewaehlt) })}</div>}
              {leer && (
                <div className="einrichtung-frage">
                  {mitPfad(t('In {pfad} gibt es keinen Ordner „Laborbuch“. Dort ein neues, leeres Laborbuch anlegen?'), kurz(leer))}
                  <div className="einrichtung-knoepfe">
                    <button type="button" className="haupt" onClick={anlegen}>
                      {t('Anlegen')}
                    </button>
                    <button type="button" onClick={laborbuchWaehlen}>
                      {t('Anderen Ordner …')}
                    </button>
                  </div>
                </div>
              )}
            </Zeile>
            <Zeile
              ok={!!s.person}
              titel={t('Dein Name')}
              tipp={t('So nennt Claude dich, auf jedem Rechner')}
              knoepfe={
                <button type="button" onClick={nameUebernehmen} disabled={!s.laborbuch.pfad || neustart || !name.trim() || name.trim() === (s.person ?? '')}>
                  {t('Übernehmen')}
                </button>
              }
            >
              <input
                className="einrichtung-feld kurz"
                value={name}
                maxLength={40}
                aria-label={t('Dein Name')}
                disabled={!s.laborbuch.pfad || neustart}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void nameUebernehmen()}
              />
              {(!s.laborbuch.pfad || neustart) && <div className="klein">{neustart ? t('Geht, sobald das Laborbuch da ist (nach dem Neustart).') : t('Geht, sobald das Laborbuch da ist.')}</div>}
            </Zeile>
            <Zeile ok={!!s.laborbuch.pfad && !!s.nummer.kuerzel} titel={t('Nummern der Einträge')} tipp={s.nummer.ausEintraegen ? t('Das Kürzel kommt aus den vorhandenen Einträgen') : t('Meist die eigenen Initialen')}>
              {s.nummer.ausEintraegen ? (
                <>{t('Kürzel {kuerzel}, nächster Eintrag {nr}.', { kuerzel: s.nummer.kuerzel, nr: s.nummer.naechste })}</>
              ) : (
                <>
                  {t('Kürzel:')}{' '}
                  <input
                    className="einrichtung-kuerzel"
                    defaultValue={s.nummer.kuerzel}
                    maxLength={4}
                    aria-label={t('Kürzel')}
                    onBlur={async (e) => {
                      const k = e.currentTarget.value.trim().toUpperCase()
                      if (!k || k === s.nummer.kuerzel) return
                      const r = await api.einrichtung.kuerzel(k)
                      if ('fehler' in r) setMeldung(r.fehler)
                      else setStand(r)
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />{' '}
                  {s.nummer.naechste ? t('→ der erste Eintrag heißt {nr}.', { nr: s.nummer.naechste }) : t('→ bitte ein Kürzel eintragen, ohne gibt es keine Nummern.')}
                </>
              )}
            </Zeile>
            <Zeile
              ok={!!s.rohdaten.wurzel && s.rohdaten.ordner.some((o) => o.da)}
              optional
              titel={t('Rohdaten (NMR, LC-MS)')}
              tipp={t('Hier sucht die App Messdaten zur Nummer eines Eintrags')}
              knoepfe={
                <>
                  <button type="button" onClick={rohdatenWaehlen}>
                    {t('Ordner wählen …')}
                  </button>
                  {s.rohdaten.quelle === 'einstellung' && (
                    <button
                      type="button"
                      title={t('Auf die Vorgabe zurücksetzen')}
                      onClick={async () => {
                        await api.einrichtung.rohdatenZuruecksetzen()
                        laden()
                      }}
                    >
                      {t('Zurücksetzen')}
                    </button>
                  )}
                </>
              }
            >
              {s.rohdaten.wurzel ? (
                <>
                  <span className="pfad">{kurz(s.rohdaten.wurzel)}</span>:{' '}
                  {s.rohdaten.ordner.map((o, i) => (
                    <span key={o.name}>
                      {i > 0 && ', '}
                      {o.name} {o.da ? '✓' : t('(fehlt)')}
                    </span>
                  ))}
                  {s.rohdaten.unterordner.length > 0 && (
                    <details className="einrichtung-details" title={t('Ordner mit Rohdaten ankreuzen')}>
                      <summary>{t('Unterordner')}</summary>
                      {s.rohdaten.unterordner.map((n) => {
                        const gewaehlt = s.rohdaten.ordner.some((o) => o.name === n)
                        return (
                          <label key={n} className="einrichtung-programme">
                            <input
                              type="checkbox"
                              checked={gewaehlt}
                              onChange={async () => {
                                const jetzt = s.rohdaten.ordner.map((o) => o.name).filter((x) => s.rohdaten.unterordner.includes(x))
                                const neu = gewaehlt ? jetzt.filter((x) => x !== n) : [...jetzt, n]
                                if (!neu.length) return
                                const r = await api.einrichtung.rohdatenOrdner(neu)
                                if ('fehler' in r) setMeldung(r.fehler)
                                else setStand(r)
                              }}
                            />{' '}
                            {n}
                          </label>
                        )
                      })}
                    </details>
                  )}
                </>
              ) : (
                t('Noch kein Ordner.')
              )}
            </Zeile>
            {s.laborbuch.pfad && !neustart && (
              <Zeile
                ok={s.lcms.verzoegerung !== null}
                optional
                titel={t('LC-MS-Anlage')}
                tipp={t('Zeit vom UV-Detektor bis zum MS. Damit legt Claude die Massenspektren zu den UV-Peaks. Ohne Angabe: 0,045 min bei Agilent .D, sonst 0.')}
              >
                {t('MS nach UV:')}{' '}
                <input
                  key={String(s.lcms.verzoegerung)}
                  className="einrichtung-kuerzel einrichtung-zahl"
                  defaultValue={s.lcms.verzoegerung === null ? '' : String(s.lcms.verzoegerung).replace('.', oberflaeche() === 'en' ? '.' : ',')}
                  inputMode="decimal"
                  maxLength={7}
                  aria-label={t('MS nach UV in Minuten')}
                  onBlur={async (e) => {
                    const roh = e.currentTarget.value.trim().replace(',', '.').replace('−', '-')
                    if (!roh) return
                    const v = Number(roh)
                    if (v === s.lcms.verzoegerung) return
                    const r = await api.einrichtung.lcmsVerzoegerung(v)
                    if ('fehler' in r) setMeldung(r.fehler)
                    else setStand(r)
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                />{' '}
                min
              </Zeile>
            )}
            {s.laborbuch.pfad && <SicherungZeile melden={setMeldung} />}

            <h3 className="einrichtung-gruppe">Claude</h3>
            <Zeile
              ok={!!s.claude.pfad && angemeldet !== false}
              titel={t('Claude Code (Chat und Terminal rechts in der App)')}
              knoepfe={
                <>
                  {s.claude.pfad && angemeldet === false && (
                    <button type="button" className="haupt" title={t('Mit dem eigenen Claude-Konto anmelden')} onClick={() => void api.einrichtung.claudeAnmelden()}>
                      {t('Anmelden')}
                    </button>
                  )}
                  {!s.claude.pfad && (
                    <button type="button" className="haupt" title={t('Claude Code installieren')} onClick={() => void claudeCodeInstallieren()}>
                      {t('Installieren')}
                    </button>
                  )}
                  {s.claude.pfad && s.claude.gedaechtnis === false && (
                    <button
                      type="button"
                      title={t('Claude Code außerhalb der App mit dem Gedächtnis verbinden')}
                      disabled={!g?.index || neustart}
                      onClick={async () => {
                        const r = await api.einrichtung.claudeCodeGedaechtnis()
                        if ('fehler' in r) setMeldung(r.fehler)
                        else setStand(r)
                      }}
                    >
                      {t('Mit Gedächtnis verbinden')}
                    </button>
                  )}
                  <button type="button" onClick={laden}>
                    {t('Erneut prüfen')}
                  </button>
                </>
              }
            >
              {s.claude.pfad ? (
                <>
                  <span className="pfad">{kurz(s.claude.pfad)}</span>
                  {angemeldet !== null && <div className="klein">{angemeldet ? t('Angemeldet') : t('Noch nicht angemeldet: ohne Anmeldung antwortet der Chat nicht')}</div>}
                  {s.claude.gedaechtnis !== null && (
                    <div className="klein" title={t('Claude Code kennt das Gedächtnis auch außerhalb der App')}>
                      {s.claude.gedaechtnis ? t('Gedächtnis außerhalb der App: verbunden') : t('Gedächtnis außerhalb der App: nicht verbunden')}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {t('Nicht gefunden.')}
                  {hinweis?.wo === 'claudeCode' && <div className="einrichtung-frage">{hinweis.text}</div>}
                  <details className="einrichtung-details">
                    <summary>{t('Befehl zum Selbst-Eingeben')}</summary>
                    <code className="einrichtung-befehl">{WINGET_CLAUDE_CODE}</code>
                    <button type="button" className="klein-knopf" onClick={() => kopiere('winget', WINGET_CLAUDE_CODE)}>
                      {kopiert === 'winget' ? t('Kopiert') : t('Kopieren')}
                    </button>
                  </details>
                </>
              )}
            </Zeile>
            <Zeile
              ok={anschlussOk}
              titel={t('Claude-App mit Laborbuch-Anschluss (Cowork)')}
              tipp={t('Damit arbeitet Claude auch in Cowork mit dem Laborbuch')}
              knoepfe={
                <>
                  {!ca?.da && (
                    <button type="button" className="haupt" title={t('Claude-App herunterladen')} onClick={() => void api.einrichtung.claudeAppLaden()}>
                      {t('Claude-App laden')}
                    </button>
                  )}
                  {ca?.da && (!ca.anschluss || anschlussAlt || anschlussAnderswo) && (
                    <button
                      type="button"
                      className="haupt"
                      title={t('Anschluss in der Claude-App installieren')}
                      onClick={() => void anschlussInstallieren()}
                      disabled={!ca.mitgeliefert || !s.laborbuch.pfad || neustart}
                    >
                      {ca.anschluss ? t('Anschluss erneuern') : t('Anschluss installieren')}
                    </button>
                  )}
                  <button type="button" onClick={laden}>
                    {t('Erneut prüfen')}
                  </button>
                </>
              }
            >
              {!ca?.da ? (
                <>{t('Claude-App fehlt.')}</>
              ) : !ca.anschluss ? (
                <>
                  {t('Claude-App da, Anschluss fehlt.')}
                  {!ca.mitgeliefert && <div className="klein">{t('Der Anschluss fehlt in dieser Installation der Laborbuch-App.')}</div>}
                </>
              ) : (
                <>
                  {ca.anschluss.aktiv
                    ? t('Anschluss {version}.', { version: ca.anschluss.version || '?' })
                    : t('Anschluss {version}, ausgeschaltet (in der Claude-App unter Einstellungen, Erweiterungen einschalten).', { version: ca.anschluss.version || '?' })}
                  {anschlussAlt && ' ' + t('Mit der App kommt {version}.', { version: String(ca.mitgeliefert) })}
                  {anschlussAnderswo && (
                    <>
                      {' '}
                      {mitPfad(t('Liest {pfad}, nicht dieses Laborbuch.'), kurz(ca.anschluss.ordner))}
                    </>
                  )}
                </>
              )}
              {hinweis?.wo === 'anschluss' && <div className="einrichtung-frage">{hinweis.text}</div>}
            </Zeile>
            <Zeile
              ok={gedaechtnisOk}
              titel={t('Gedächtnis für Claude')}
              tipp={t('Notizen, die Claude überall liest und fortschreibt; angelegt wird nur, was fehlt')}
              knoepfe={
                g && wuerdeAnlegen.length > 0 ? (
                  <button type="button" className="haupt" onClick={() => void gedaechtnisAnlegen()} disabled={!s.person || neustart} title={!s.person ? t('Erst oben den Namen übernehmen') : t('Legt an: {dateien}', { dateien: wuerdeAnlegen.join(', ') })}>
                    {gedaechtnisOk ? t('Startseiten anlegen') : t('Fehlendes anlegen')}
                  </button>
                ) : undefined
              }
            >
              {!g ? (
                t('Geht, sobald das Laborbuch da ist.')
              ) : (
                <>
                  <ul className="einrichtung-liste">
                    <li className={g.anweisung ? 'da' : ''}>{g.anweisung ? t('{datei}: wer du bist und wie Claude arbeiten soll', { datei: g.anweisung }) : t('ANWEISUNGEN.md: wer du bist und wie Claude arbeiten soll (fehlt)')}</li>
                    <li className={g.index ? 'da' : ''}>{g.index ? t('INDEX.md: Einstieg, wo was liegt') : t('INDEX.md: Einstieg, wo was liegt (fehlt)')}</li>
                    <li className={g.gemeinsam ? 'da' : ''}>{g.gemeinsam ? t('Gemeinsam/Methoden.md: Lehren für alle Projekte') : t('Gemeinsam/Methoden.md: Lehren für alle Projekte (fehlt)')}</li>
                    {g.projekte.map((p) => (
                      <li key={p.name} className={p.seite ? 'da' : 'frei'}>
                        {t('Projekt {name}: {seite}', { name: p.name, seite: p.seite ? p.seite : t('ohne Startseite (freiwillig)') })}
                      </li>
                    ))}
                  </ul>
                  {!g.anweisung && (
                    <div className="einrichtung-formular">
                      <label>
                        {t('Arbeitsgebiet')}
                        <input className="einrichtung-feld" value={gebiet} maxLength={200} placeholder={t('z. B. Doktorandin in der organischen Chemie, Peptidsynthese')} onChange={(e) => setGebiet(e.target.value)} />
                      </label>
                      <label>
                        {t('Claude antwortet auf')}
                        <select className="einrichtung-feld kurz" value={sprache} onChange={(e) => setSprache(e.target.value as 'Deutsch' | 'Englisch')}>
                          <option value="Deutsch">{t('Deutsch')}</option>
                          <option value="Englisch">{t('Englisch')}</option>
                        </select>
                      </label>
                      <label>
                        {t('Weitere Wünsche an Claude (je Zeile einer, freiwillig)')}
                        <textarea className="einrichtung-feld" rows={2} value={wuensche} maxLength={2000} placeholder={t('z. B. Mengen immer in mmol und mg angeben')} onChange={(e) => setWuensche(e.target.value)} />
                      </label>
                    </div>
                  )}
                  <label className="einrichtung-formular" title={t('Jedes bekommt eine Startseite und kommt in die Projektliste')}>
                    {g.projekte.length ? t('Weitere Projekte (je Zeile eins, freiwillig)') : t('Deine Projekte (je Zeile eins)')}
                    <textarea className="einrichtung-feld" rows={2} value={projekteText} maxLength={2000} placeholder={t('z. B. Makrozyklen')} onChange={(e) => setProjekteText(e.target.value)} />
                  </label>
                  {angelegt && <div className="einrichtung-frage">{angelegt.length ? t('Angelegt: {dateien}.', { dateien: angelegt.join(', ') }) : t('Es fehlte nichts.')}</div>}
                </>
              )}
            </Zeile>
            <Zeile
              ok={false}
              optional
              titel={t('Cowork-Projekt in der Claude-App')}
              tipp={t('Damit liest Claude in Cowork zuerst deine Anweisungen')}
              knoepfe={
                <button type="button" onClick={() => kopiere('cowork', s.coworkZeile)}>
                  {kopiert === 'cowork' ? t('Kopiert') : t('Zeile kopieren')}
                </button>
              }
            >
              {t('In die Anweisungen jedes Cowork-Projekts:')}
              <code className="einrichtung-befehl">{s.coworkZeile}</code>
            </Zeile>

            <h3 className="einrichtung-gruppe">{t('Auf diesem Rechner')}</h3>
            <ProgrammeZeilen melden={setMeldung} />

            <h3 className="einrichtung-gruppe">{t('Weitere Möglichkeiten')}</h3>
            {s.verknuepfung.moeglich && (
              <Zeile
                ok={s.verknuepfung.da}
                optional
                titel={t('Verknüpfung auf dem Desktop')}
                knoepfe={
                  !s.verknuepfung.da && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await api.einrichtung.verknuepfung()
                        if ('fehler' in r) setMeldung(r.fehler)
                        else setStand(r)
                      }}
                    >
                      {t('Anlegen')}
                    </button>
                  )
                }
              >
                {s.verknuepfung.da ? t('Da; ein Doppelklick öffnet das Laborbuch.') : t('Fehlt noch.')}
              </Zeile>
            )}
            <Zeile
              ok={!!s.kataster.datei}
              optional
              titel={t('Bestandslisten (Lagerorte beim Eintippen von Stoffen)')}
              knoepfe={
                <button type="button" onClick={() => setBestand({ datei: null })}>
                  {t('Liste hinzufügen …')}
                </button>
              }
            >
              {s.kataster.datei ? (
                (s.kataster.dateien?.length ? s.kataster.dateien : [s.kataster.datei]).map((d) => {
                  const gleich = (x: string) => x.toLowerCase() === d.toLowerCase()
                  const fest = (s.kataster.zugeordnet ?? []).some(gleich)
                  const gefunden = (s.kataster.gefunden ?? []).some(gleich)
                  return (
                    <span key={d} className="bestand-zeile">
                      <span className="pfad">{kurz(d)}</span>
                      <small>{fest ? t('Spalten zugeordnet') : t('Spalten von selbst erkannt')}</small>
                      <button type="button" className="klein-knopf" onClick={() => setBestand({ datei: d })}>
                        {t('Spalten zuordnen')}
                      </button>
                      {fest && (
                        <button
                          type="button"
                          className="klein-knopf"
                          title={gefunden ? t('Die App erkennt die Spalten dann wieder von selbst') : t('Die Liste wird nicht mehr gelesen; die Datei bleibt, wie sie ist')}
                          onClick={async () => setStand(await api.einrichtung.bestandEntfernen(d))}
                        >
                          {gefunden ? t('Zuordnung entfernen') : t('Entfernen')}
                        </button>
                      )}
                    </span>
                  )
                })
              ) : (
                t('Noch keine Liste. Mit „Liste hinzufügen“ eine Excel- oder CSV-Liste wählen.')
              )}
            </Zeile>
            <Zeile
              ok
              optional
              titel={t('Programme')}
              knoepfe={
                <button type="button" onClick={() => oeffneVerbinden()}>
                  {t('Apps verbinden')}
                </button>
              }
            >
              {(['struktur', 'nmr', 'lcms'] as const).map((art) => {
                const verbunden = apps.apps.filter((a) => a.art === art).map((a) => a.name)
                return (
                  <span key={art} className="einrichtung-programme">
                    {t(ART_TEXT[art])}: {t(EINGEBAUT[art])} {t('(eingebaut)')}{verbunden.length ? ', ' + t('verbunden: {apps}', { apps: verbunden.join(', ') }) : ''}
                  </span>
                )
              })}
            </Zeile>
            <Zeile ok={!!s.chrompotato.datei} optional titel={t('Laborbuch LC-MS (bisher Chrompotato)')} tipp={t('Das mitgelieferte LC-MS-Programm; eine neuere Fassung aus dem Rohdaten-Ordner nur, wenn hier erlaubt')}>
              {!s.chrompotato.datei ? (
                t('Fehlt in dieser Installation; LC-MS-Daten öffnen dann nicht in der App.')
              ) : s.chrompotato.eingebaut ? (
                t('Eingebaut, Fassung {version}.', { version: String(s.chrompotato.version) })
              ) : (
                mitPfad(t('Neuere Fassung {version} aus dem Rohdaten-Ordner: {pfad}', { version: String(s.chrompotato.version) }), kurz(s.chrompotato.datei))
              )}
              {s.chrompotato.imOrdner && (
                <label className="einrichtung-programme" title={t('Die Datei läuft abgeschottet und ohne Netz, ist aber nicht von der App geprüft. Nur erlauben, wenn sie aus einer vertrauenswürdigen Quelle stammt.')}>
                  <input
                    type="checkbox"
                    checked={!!s.chrompotato.ausOrdner}
                    onChange={async (ev) => {
                      const r = await api.einrichtung.lcmsAusRohdaten(ev.target.checked)
                      if ('fehler' in r) setMeldung(r.fehler)
                      else setStand(r)
                    }}
                  />{' '}
                  {t('Neuere Fassung aus dem Rohdaten-Ordner verwenden ({version})', { version: s.chrompotato.imOrdner })}
                </label>
              )}
            </Zeile>
            <Zeile
              ok={s.eingang.da}
              optional
              titel={t('Eingang für Fotos vom Handy')}
              tipp={t('Fotos vom Handy kommen hierher und stehen beim Eintrag unter „Eingang“')}
              knoepfe={
                !s.eingang.da && s.laborbuch.pfad ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await api.einrichtung.eingangAnlegen()
                      if ('fehler' in r) setMeldung(r.fehler)
                      else setStand(r)
                    }}
                  >
                    {t('Anlegen')}
                  </button>
                ) : undefined
              }
            >
              {s.eingang.da ? (
                <>
                  <span className="pfad">Laborbuch\Eingang</span>, {s.eingang.fotos === 1 ? t('ein Foto darin.') : t('{n} Fotos darin.', { n: s.eingang.fotos })}
                  <label className="einrichtung-programme" title={t('Nur mit den Laborbuch-Werkzeugen; es antwortet nur ein Rechner')}>
                    <input
                      type="checkbox"
                      checked={s.eingang.claude}
                      onChange={async (e) => {
                        const r = await api.einrichtung.handyClaude(e.target.checked)
                        if ('fehler' in r) setMeldung(r.fehler)
                        else setStand(r)
                      }}
                    />{' '}
                    {t('Fragen vom Handy an Claude auf diesem Rechner beantworten')}
                    {s.eingang.zustaendig ? '. ' + t('Gerade zuständig: {rechner}', { rechner: s.eingang.zustaendig }) : ''}
                  </label>
                </>
              ) : (
                t('Ordner Laborbuch\\Eingang fehlt.')
              )}
            </Zeile>
            <Zeile ok titel={t('Updates')} tipp={t('Neue Fassungen kommen von GitHub; die App fragt dort höchstens einmal je Stunde nach und schickt nichts aus dem Laborbuch')}>
              <label className="einrichtung-programme">
                <input
                  type="checkbox"
                  checked={s.updatesGithub}
                  onChange={async (ev) => {
                    const r = await api.einrichtung.updatesGithub(ev.target.checked)
                    if ('fehler' in r) setMeldung(r.fehler)
                    else setStand(r)
                  }}
                />{' '}
                {t('Bei GitHub nach neuen Fassungen sehen')}
              </label>
            </Zeile>
            <Zeile ok titel={t('Darstellung')}>
              <label className="einrichtung-programme">
                <input
                  type="checkbox"
                  checked={kopfFest}
                  onChange={(e) => {
                    setKopfFest(e.target.checked)
                    try {
                      localStorage.setItem(KOPF_SCHLUESSEL, e.target.checked ? 'ja' : 'nein')
                    } catch {
                      /* ohne Speicher gilt es nur bis zum Neustart */
                    }
                    window.dispatchEvent(new Event(KOPF_EREIGNIS))
                  }}
                />{' '}
                {t('Farbigen Kopf des Eintrags beim Scrollen oben festhalten')}
              </label>
              <label className="einrichtung-programme">
                {t('Größe der Oberfläche')}{' '}
                <select value={String(zoom)} onChange={(e) => void api.zoom(Number(e.target.value)).then(setZoom)} aria-label={t('Größe der Oberfläche')}>
                  {[0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5].map((f) => (
                    <option key={f} value={String(f)}>
                      {Math.round(f * 100)} %
                    </option>
                  ))}
                </select>{' '}
                <span className="klein">{t('auch mit Strg+Plus, Strg+Minus, Strg+0')}</span>
              </label>
            </Zeile>
            {meldung && <p className="fehler-text">{meldung}</p>}
            <div className="einrichtung-fuss">
              <button
                type="button"
                className="haupt"
                title={neustart ? t('Das neue Laborbuch gilt nach einem Neustart der App') : erledigt < schritte.length ? t('Offene Schritte gehen auch später (Zahnrad unten links)') : undefined}
                onClick={fertig}
                disabled={!s.laborbuch.pfad && !neustart}
              >
                {neustart ? t('Neu starten') : t('Fertig')}
              </button>
            </div>
          </>
        )}
        {bestand && <BestandslisteDialog datei={bestand.datei} schliessen={() => setBestand(null)} gespeichert={setStand} />}
      </div>
    </div>
  )
}
