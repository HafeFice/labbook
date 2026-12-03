// Willkommensfenster beim ersten Start (Wunsch vom 28.10.2026): eigenes Fenster, noch ohne Laborbuch, die
// wichtigen Einstellungen nacheinander wie beim Einrichten eines neuen Handys. Alles bleibt später in der Einrichtung
// (Zahnrad) erreichbar. Nutzt dieselben Funktionen wie die Einrichtung.
// Umgebaut am 16.11.2026 nach der Prüfung vor der Veröffentlichung und Probelauf (Onboarding_ausprobieren.bat):
// - Laborbuch: Ordner mit einem Klick am vorgeschlagenen Ort, Name und Kürzel im selben Schritt, Felder ohne Beispiele
//   („Die ‚z. B. Anna‘ sind nicht nötig“).
// - Projekte: als Ordner mit Farbe, so wie sie später links in der App stehen („man sieht schon direkt, dass man hier
//   quasi Ordner erstellt“). Die Notizen für Claude legt die App dazu still an; ohne Namen nur die Projekte (vorher
//   brach das Anlegen mit einem Fehler ab).
// - Messdaten: mehrere Ordner, erkannt an den Dateien statt am Namen („MS Data (fehlt)“ beim Ordner mit den MS-Daten).
// - Claude: ausdrücklich freiwillig, mit Erklärung; Anmelden ohne PowerShell-Fenster; der Anschluss für die Claude-App
//   mit einer kleinen bewegten Anleitung zum Hineinziehen.
// - Fertig: grün nur, was wirklich geht.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from './api'
import type { EinrichtungStand, RechnerStand } from '../../shared/typen'
import { PROJEKT_FARBEN } from '../../shared/einrichtung'
import { appName, sprache as oberflaeche, t } from '../../shared/sprache'

const SCHRITTE = ['sprache', 'laborbuch', 'projekte', 'daten', 'programme', 'claude', 'fertig'] as const
type Schritt = (typeof SCHRITTE)[number]
// Farben zur Wahl: die der Einrichtung und ein paar mehr
const FARBEN = [...PROJEKT_FARBEN, '#D07A1F', '#643779', '#0E2841', '#5F6B7A']

function Kolben() {
  return (
    <svg width="44" height="44" viewBox="0 0 64 64" aria-hidden="true">
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#fff" stroke="#e3dde8" />
      <path d="M25 12h14M27 12v14L15 48a4 4 0 0 0 3.5 6h27a4 4 0 0 0 3.5-6L37 26V12" fill="none" stroke="#5b2f73" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M19.5 44h25l3.2 5.6a2 2 0 0 1-1.7 3H18a2 2 0 0 1-1.7-3z" fill="#f0a35a" />
    </svg>
  )
}
function Ordner({ farbe }: { farbe: string }) {
  return (
    <svg width="20" height="17" viewBox="0 0 24 20" aria-hidden="true">
      <path d="M2 4a2 2 0 0 1 2-2h5l2.2 2.6H20a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill={farbe} />
      <path d="M2 8h20v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#fff" opacity="0.22" />
    </svg>
  )
}

// Bewegte Anleitung: die Datei Laborbuch.mcpb in die Claude-App ziehen (Wunsch vom 16.11.2026: „So versteht das
// auch jemand, der nie einen mcp eingerichtet hat“). Vereinfachte Fassung seiner Bildschirmaufnahme vom selben Tag,
// seit 0.83.2 näher am echten Aussehen (Rückmeldung: „eher so aussehen lassen, wie sie in der Wirklichkeit aussehen“): links
// der Windows-Explorer (Reiter, Adresszeile, Ordnerbaum, Dateiliste), rechts die Einstellungen der Claude-App mit der
// Seite „Erweiterungen“; nach dem Ablegen das Fenster mit „Installieren“. Nur CSS, in einer Schleife; der Schritt, der
// gerade läuft, ist in der Liste darunter hervorgehoben.
function AnschlussAnleitung() {
  const zeile = (art: 'ordner' | 'blatt', breite: number) => (
    <div className="zieh-zeile">
      <i className={'zieh-' + art} />
      <u style={{ width: breite }} />
    </div>
  )
  const punkt = (breite: number) => (
    <span>
      <i />
      <u style={{ width: breite }} />
    </span>
  )
  return (
    <div className="willkommen-zieh" aria-label={t('So kommt der Anschluss in die Claude-App')}>
      <div className="zieh-buehne" aria-hidden="true">
        <div className="zieh-fenster zieh-explorer">
          <div className="zieh-reiter">
            <span>
              <i className="zieh-ordner" />
              Laborbuch
              <small>×</small>
            </span>
            <em>+</em>
            <b>–&ensp;□&ensp;×</b>
          </div>
          <div className="zieh-adresse">
            <b>←&ensp;→&ensp;↑</b>
            <span>
              <i className="zieh-ordner" />
              › Laborbuch
            </span>
          </div>
          <div className="zieh-baum">
            <i style={{ background: '#4a90e2' }} />
            <i style={{ background: '#f0b429' }} />
            <i style={{ background: '#3fa56b' }} />
            <i style={{ background: '#f0b429' }} />
            <i style={{ background: '#9b6bd6' }} />
            <i style={{ background: '#f0b429' }} />
          </div>
          <div className="zieh-liste">
            <div className="zieh-kopfzeile">Name</div>
            {zeile('ordner', 62)}
            {zeile('blatt', 84)}
            <div className="zieh-zeile gewaehlt">
              <i className="zieh-blatt" />
              Laborbuch.mcpb
            </div>
            {zeile('blatt', 96)}
            {zeile('blatt', 48)}
          </div>
        </div>
        <div className="zieh-fenster zieh-claude">
          <div className="zieh-kopf">
            {t('Einstellungen')}
            <small>×</small>
          </div>
          <div className="zieh-menue">
            <div className="zieh-suche" />
            {punkt(40)}
            {punkt(28)}
            {punkt(46)}
            {punkt(34)}
            <b>
              <i />
              {t('Erweiterungen')}
            </b>
            {punkt(38)}
          </div>
          <div className="zieh-haupt">
            <strong>{t('Erweiterungen')}</strong>
            <u style={{ width: 150 }} />
            <u style={{ width: 96, marginTop: 12, background: '#cfd3d9' }} />
            <div className="zieh-pille" />
            <div className="zieh-ziel">
              <i />
              {t('Datei hier ablegen')}
            </div>
          </div>
          <div className="zieh-schleier" />
          <div className="zieh-karte">
            <span className="zieh-kolben">
              <svg viewBox="0 0 16 16" width="15" height="15">
                <path d="M6 1.5h4M6.7 1.5v4.3L3 12.6a1.3 1.3 0 0 0 1.2 1.9h7.6a1.3 1.3 0 0 0 1.2-1.9L9.3 5.8V1.5" fill="none" stroke="#c0492b" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M5 10.5h6l1 2.4a.6.6 0 0 1-.6.8H4.6a.6.6 0 0 1-.6-.8z" fill="#e58a6f" />
              </svg>
            </span>
            <div>
              <em>{appName()}</em>
              <u style={{ width: 92 }} />
              <u style={{ width: 64 }} />
            </div>
            <span className="zieh-knopf">
              <span className="vor">{t('Installieren')}</span>
              <span className="nach">✓ {t('Installiert')}</span>
            </span>
            <div className="zieh-warnung">
              <i />
              <u style={{ width: 170 }} />
              <u style={{ width: 120 }} />
            </div>
          </div>
        </div>
        <span className="zieh-datei">
          <i className="zieh-blatt" />
          Laborbuch.mcpb
        </span>
        <svg className="zieh-zeiger" viewBox="0 0 16 22" width="16" height="22">
          <path d="M1 1v17l4.5-4 3 7 2.6-1.1-3-6.9H14z" fill="#fff" stroke="#111" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      </div>
      <ol>
        <li>{t('In der Claude-App die Einstellungen öffnen und dort „Erweiterungen“ wählen.')}</li>
        <li>{t('Die Datei Laborbuch.mcpb aus dem Explorer-Fenster in dieses Fenster ziehen.')}</li>
        <li>{t('In der Claude-App auf „Installieren“ klicken. Danach hier „Erneut prüfen“.')}</li>
      </ol>
    </div>
  )
}

const kurz = (p: string | null | undefined) => (p ? p.replace(/^[A-Z]:\\Users\\[^\\]+\\/i, '…\\') : '')
type Projekt = { name: string; farbe: string }

export function Willkommen() {
  // der Schritt steht in der Adresse des Fensters (#projekte …): übersteht das Neuladen beim Umschalten der Sprache,
  // ein neues Fenster beginnt aber immer vorn
  const [schritt, setSchritt] = useState<Schritt>(() => {
    const s = location.hash.slice(1) as Schritt
    return SCHRITTE.includes(s) ? s : 'sprache'
  })
  const [stand, setStand] = useState<EinrichtungStand | null>(null)
  const [meldung, setMeldung] = useState('')
  const [leer, setLeer] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [kuerzel, setKuerzel] = useState('')
  const [projekte, setProjekte] = useState<Projekt[]>([])
  const [neuName, setNeuName] = useState('')
  const [neuFarbe, setNeuFarbe] = useState(FARBEN[0])
  const [farbwahl, setFarbwahl] = useState<number | 'neu' | null>(null)
  const [beschaeftigt, setBeschaeftigt] = useState(false)
  const [hinweis, setHinweis] = useState('')
  const [verknuepfung, setVerknuepfung] = useState(true) // Desktop-Verknüpfung: vorab angehakt (Wunsch)
  // Claude: angemeldet (null: nicht feststellbar), laufende Anmeldung, Anleitung zum Anschluss
  const [angemeldet, setAngemeldet] = useState<boolean | null>(null)
  const [anmeldung, setAnmeldung] = useState<{ url: string | null } | null>(null)
  const [code, setCode] = useState('')
  const [anleitung, setAnleitung] = useState<'zeigen' | 'probe' | null>(null)
  // Programme auf diesem Rechner (Schritt „programme“) und was gerade installiert wird
  const [rechner, setRechner] = useState<RechnerStand | null>(null)
  const [installiert, setInstalliert] = useState<'claude' | 'python' | 'pakete' | null>(null)
  const nameFeld = useRef<HTMLInputElement>(null)

  const laden = useCallback(async () => {
    const s = await api.einrichtung.stand()
    setStand(s)
    setName((n) => n || s.person || '')
    setKuerzel((k) => k || s.nummer.kuerzel)
    return s
  }, [])
  useEffect(() => {
    void laden()
  }, [laden])

  // Anmeldung prüfen: beim Start, wenn man ins Fenster zurückkommt, und alle paar Sekunden, solange eine Anmeldung läuft
  const claudePfad = stand?.claude.pfad
  const pruefeAnmeldung = useCallback(async () => {
    const an = await api.einrichtung.claudeAngemeldet?.().catch(() => null)
    setAngemeldet(an ?? null)
    if (an) setAnmeldung(null)
  }, [])
  useEffect(() => {
    if (!claudePfad) return setAngemeldet(null)
    void pruefeAnmeldung()
    window.addEventListener('focus', pruefeAnmeldung)
    return () => window.removeEventListener('focus', pruefeAnmeldung)
  }, [claudePfad, pruefeAnmeldung])
  const anmeldungLaeuft = anmeldung !== null
  useEffect(() => {
    if (!anmeldungLaeuft) return
    const uhr = setInterval(() => {
      void pruefeAnmeldung()
      void api.einrichtung.claudeAnmeldeStand().then((a) => setAnmeldung((x) => (x ? { url: a.url ?? x.url } : x)))
    }, 2500)
    return () => clearInterval(uhr)
  }, [anmeldungLaeuft, pruefeAnmeldung])

  const geheZu = (s: Schritt) => {
    setMeldung('')
    setHinweis('')
    setFarbwahl(null)
    setSchritt(s)
    history.replaceState(null, '', `#${s}`)
  }
  // Rechner prüfen, sobald der Schritt mit den Programmen oder mit Claude offen ist
  const pruefeRechner = useCallback(async () => setRechner(await api.einrichtung.rechner()), [])
  useEffect(() => {
    if (schritt === 'programme') void pruefeRechner()
  }, [schritt, pruefeRechner])
  // ohne Fenster installieren (Claude Code, Python, Python-Pakete); danach neu prüfen
  const installiere = async (was: 'claude' | 'python' | 'pakete') => {
    setMeldung('')
    setHinweis('')
    setInstalliert(was)
    try {
      const r = await api.einrichtung.installiere(was)
      if ('probe' in r) setHinweis(t('Probelauf: Hier würde jetzt installiert. Auf diesem Rechner ändert der Probelauf nichts.'))
      else if ('fehler' in r) {
        // Claude Code: gelingt es ohne Fenster nicht, wie bisher in einem sichtbaren Fenster
        if (was === 'claude' && (await api.einrichtung.claudeCode())) setHinweis(t('Ein Fenster installiert jetzt Claude Code; dort Fragen mit „Y“ bestätigen. Danach hier „Erneut prüfen“.'))
        else setMeldung(t('Die Installation ist nicht gelungen: {fehler}', { fehler: r.fehler }))
      }
      await Promise.all([laden(), pruefeRechner()])
    } finally {
      setInstalliert(null)
    }
  }

  const i = SCHRITTE.indexOf(schritt)
  const weiter = () => geheZu(SCHRITTE[Math.min(SCHRITTE.length - 1, i + 1)])
  const zurueck = () => geheZu(SCHRITTE[Math.max(0, i - 1)])
  const fertig = async () => {
    if (schritt === 'fertig' && verknuepfung && stand?.verknuepfung.moeglich && !stand.verknuepfung.da) {
      const r = await api.einrichtung.verknuepfung()
      if ('fehler' in r) return setMeldung(r.fehler)
    }
    void api.einrichtung.willkommenFertig()
  }

  const s = stand
  const g = s?.gedaechtnis ?? null
  const pfad = s?.laborbuch.pfad ?? null
  const vorhanden = g?.projekte.map((p) => p.name) ?? []
  const nimmProjekt = (liste: Projekt[]): Projekt[] => {
    const n = neuName.trim().replace(/\s+/g, ' ')
    if (!n || [...vorhanden, ...liste.map((p) => p.name)].some((x) => x.toLowerCase() === n.toLowerCase())) return liste
    return [...liste, { name: n.slice(0, 60), farbe: neuFarbe }]
  }
  const projektDazu = () => {
    const neu = nimmProjekt(projekte)
    setNeuName('')
    if (neu === projekte) return
    setProjekte(neu)
    // nächste noch nicht benutzte Farbe vorschlagen
    setNeuFarbe(FARBEN.find((f) => !neu.some((p) => p.farbe === f)) ?? FARBEN[neu.length % FARBEN.length])
  }

  // „Weiter“ übernimmt, was im Schritt eingetragen ist; geht etwas nicht, bleibt der Schritt mit der Meldung stehen
  const uebernehmen = async () => {
    setMeldung('')
    setBeschaeftigt(true)
    try {
      if (schritt === 'laborbuch') {
        if (name.trim() && name.trim() !== s?.person) {
          const r = await api.einrichtung.person(name.trim())
          if ('fehler' in r) return setMeldung(r.fehler)
        }
        const k = kuerzel.trim().toUpperCase()
        if (k && k !== s?.nummer.kuerzel && !s?.nummer.ausEintraegen) {
          const r = await api.einrichtung.kuerzel(k)
          if ('fehler' in r) return setMeldung(r.fehler)
        }
      }
      if (schritt === 'projekte') {
        // was noch im Feld steht, zählt mit
        const alle = nimmProjekt(projekte)
        const r = await api.einrichtung.gedaechtnis({
          name: name.trim(),
          gebiet: '',
          projekte: alle.map((p) => p.name).join('\n'),
          sprache: oberflaeche() === 'en' ? 'Englisch' : 'Deutsch',
          wuensche: '',
          farben: Object.fromEntries(alle.map((p) => [p.name, p.farbe]))
        })
        if ('fehler' in r) return setMeldung(r.fehler)
        if (r.hinweis) return setMeldung(r.hinweis)
        setProjekte([])
        setNeuName('')
      }
      await laden()
      weiter()
    } finally {
      setBeschaeftigt(false)
    }
  }

  const nachOrdnerwahl = async (r: Awaited<ReturnType<typeof api.einrichtung.laborbuchWaehlen>>) => {
    if ('leer' in r) setLeer(r.leer)
    else if ('fehler' in r) setMeldung(r.fehler)
    await laden()
    if ('vault' in r) requestAnimationFrame(() => nameFeld.current?.focus())
  }
  const ordnerWaehlen = async () => {
    setMeldung('')
    setLeer(null)
    await nachOrdnerwahl(await api.einrichtung.laborbuchWaehlen())
  }

  let inhalt: ReactNode = null
  let weiterText = t('Weiter')
  let weiterGeht = true
  let ueberspringbar = true
  if (schritt === 'sprache') {
    ueberspringbar = false
    inhalt = (
      <>
        <Kolben />
        <h1>{t('Willkommen beim Laborbuch')}</h1>
        <p className="willkommen-unter">{t('Dein elektronisches Laborbuch für die Synthese. In wenigen Schritten ist es eingerichtet.')}</p>
        <div className="willkommen-wahl">
          {(['de', 'en'] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              className={oberflaeche() === sp ? 'an' : ''}
              onClick={() => {
                if (oberflaeche() === sp) return weiter()
                // Umschalten lädt das Fenster neu; danach geht es beim nächsten Schritt weiter
                history.replaceState(null, '', '#laborbuch')
                void api.spracheSetzen(sp)
              }}
            >
              <strong>{sp === 'de' ? 'Deutsch' : 'English'}</strong>
              <span>{sp === 'de' ? 'Oberfläche auf Deutsch' : 'Interface in English'}</span>
            </button>
          ))}
        </div>
      </>
    )
  } else if (schritt === 'laborbuch') {
    ueberspringbar = false
    // ein Kürzel ist Pflicht, solange das Laborbuch keine Einträge hat (Wahl vom 19.11.2026: „Kürzel machen wir verpflichtend“)
    weiterGeht = !!pfad && !beschaeftigt && (!!s?.nummer.ausEintraegen || kuerzel.trim().length > 0)
    inhalt = (
      <>
        <h2>{t('Dein Laborbuch')}</h2>
        <p className="willkommen-unter">{t('Deine Einträge liegen als Dateien in einem Ordner auf diesem Rechner. Du bestimmst, wo.')}</p>
        {pfad ? (
          <>
            <div className="willkommen-fund ok">
              <span className="haken">✓</span>
              <div>
                <strong>{s && s.laborbuch.eintraege ? (s.laborbuch.eintraege === 1 ? t('Laborbuch gefunden: 1 Eintrag') : t('Laborbuch gefunden: {n} Einträge', { n: s.laborbuch.eintraege })) : t('Hier liegt dein Laborbuch')}</strong>
                <span title={pfad}>{kurz(pfad)}</span>
              </div>
              <button type="button" className="knopf-klein" onClick={() => void ordnerWaehlen()}>
                {t('Ändern …')}
              </button>
            </div>
            <div className="willkommen-felder">
              <label className="willkommen-feld">
                <span>{t('Dein Name')}</span>
                <input ref={nameFeld} value={name} onChange={(e) => setName(e.target.value)} autoFocus={!name} />
              </label>
              <label className="willkommen-feld kurz">
                <span>{t('Kürzel für die Nummern')}</span>
                <input value={kuerzel} maxLength={4} onChange={(e) => setKuerzel(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} disabled={!!s?.nummer.ausEintraegen} />
              </label>
            </div>
            <p className="willkommen-leise">
              {s?.nummer.ausEintraegen
                ? t('Das Kürzel kommt aus deinen Einträgen, der nächste heißt {nr}.', { nr: s.nummer.naechste })
                : kuerzel
                  ? t('Mit dem Kürzel beginnen deine Eintragsnummern; der erste Eintrag heißt {nr}.', { nr: `${kuerzel}001` })
                  : t('Bitte ein Kürzel für deine Eintragsnummern wählen, 1 bis 4 Buchstaben, oft die Initialen. Es lässt sich später nicht mehr ändern.')}
            </p>
          </>
        ) : leer ? (
          <div className="willkommen-frage">
            <p>{t('In {ordner} liegt noch kein Laborbuch. Hier ein neues anlegen?', { ordner: kurz(leer) })}</p>
            <button
              type="button"
              className="knopf"
              onClick={async () => {
                const r = await api.einrichtung.laborbuchAnlegen(leer)
                setLeer(null)
                await nachOrdnerwahl(r)
              }}
            >
              {t('Neues Laborbuch anlegen')}
            </button>
            <button type="button" className="knopf zweit" onClick={() => setLeer(null)}>
              {t('Abbrechen')}
            </button>
          </div>
        ) : (
          <div className="willkommen-orte">
            <button
              type="button"
              className="willkommen-ort haupt"
              onClick={async () => {
                setMeldung('')
                await nachOrdnerwahl(await api.einrichtung.laborbuchStandard())
              }}
            >
              <strong>{t('Neues Laborbuch anlegen')}</strong>
              <span title={s?.laborbuch.vorschlag}>{kurz(s?.laborbuch.vorschlag)}</span>
            </button>
            <button type="button" className="willkommen-ort" onClick={() => void ordnerWaehlen()}>
              <strong>{t('Anderen Ordner wählen …')}</strong>
              <span>{t('z. B. in OneDrive oder Nextcloud, damit es auf mehreren Rechnern gleich ist, oder ein vorhandenes Laborbuch')}</span>
            </button>
          </div>
        )}
      </>
    )
  } else if (schritt === 'projekte') {
    weiterGeht = !!pfad && !beschaeftigt
    const palette = (gewaehlt: string, waehle: (f: string) => void) => (
      <span className="willkommen-palette" role="listbox" aria-label={t('Farbe des Ordners')}>
        {FARBEN.map((f) => (
          <button key={f} type="button" role="option" aria-selected={f === gewaehlt} className={f === gewaehlt ? 'an' : ''} style={{ background: f }} onClick={() => waehle(f)} aria-label={f} />
        ))}
      </span>
    )
    inhalt = (
      <>
        <h2>{t('Deine Projekte')}</h2>
        <p className="willkommen-unter">{t('Projekte sind die Ordner links in der App: Jeder Eintrag gehört zu einem. Leg jetzt eins oder mehrere an; weitere kommen später mit einem Klick dazu.')}</p>
        <div className="willkommen-projekt-neu">
          <button type="button" className="willkommen-farbe" onClick={() => setFarbwahl(farbwahl === 'neu' ? null : 'neu')} title={t('Farbe des Ordners')} aria-label={t('Farbe des Ordners')}>
            <Ordner farbe={neuFarbe} />
          </button>
          <input
            value={neuName}
            onChange={(e) => setNeuName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                projektDazu()
              }
            }}
            aria-label={t('Name des Projekts')}
            placeholder={t('Name des Projekts')}
            disabled={!pfad}
            autoFocus
          />
          <button type="button" className="knopf zweit" onClick={projektDazu} disabled={!neuName.trim()}>
            {t('Hinzufügen')}
          </button>
        </div>
        {farbwahl === 'neu' && palette(neuFarbe, (f) => (setNeuFarbe(f), setFarbwahl(null)))}
        {(projekte.length > 0 || vorhanden.length > 0) && (
          <ul className="willkommen-projekte" aria-label={t('So stehen sie links in der App')}>
            {vorhanden.map((n) => (
              <li key={'v' + n} className="da">
                <Ordner farbe="#9aa3ae" />
                <span>{n}</span>
                <small>{t('schon da')}</small>
              </li>
            ))}
            {projekte.map((p, k) => (
              <li key={p.name}>
                <button type="button" className="willkommen-farbe" onClick={() => setFarbwahl(farbwahl === k ? null : k)} title={t('Farbe des Ordners')} aria-label={t('Farbe des Ordners')}>
                  <Ordner farbe={p.farbe} />
                </button>
                <span>{p.name}</span>
                {farbwahl === k && palette(p.farbe, (f) => (setProjekte(projekte.map((x, j) => (j === k ? { ...x, farbe: f } : x))), setFarbwahl(null)))}
                <button type="button" className="willkommen-weg" onClick={() => setProjekte(projekte.filter((_, j) => j !== k))} aria-label={t('{name} entfernen', { name: p.name })}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="willkommen-leise">{t('Zu jedem Projekt legt die App eine Notizseite an (Ziel, Stand, nächste Schritte). Dort hält Claude später fest, was ihr gelernt habt.')}</p>
        {!pfad && <p className="willkommen-leise">{t('Dafür erst einen Laborbuch-Ordner wählen.')}</p>}
      </>
    )
    weiterText = projekte.length || neuName.trim() ? t('Anlegen und weiter') : t('Weiter')
  } else if (schritt === 'daten') {
    const r = s?.rohdaten
    const da = r?.wurzel ? r.ordner.filter((o) => o.da) : []
    inhalt = (
      <>
        <h2>{t('Wo liegen deine Messdaten?')}</h2>
        <p className="willkommen-unter">{t('NMR, LC-MS und andere Messungen. Die App sucht dort zu jedem Eintrag die Dateien, deren Name mit der Eintragsnummer beginnt, und ändert dort nichts. Du kannst mehrere Ordner angeben.')}</p>
        {da.length ? (
          da.map((o) => (
            <div key={o.name} className={'willkommen-fund' + (o.funde?.length ? ' ok' : '')}>
              <span className={'haken' + (o.funde?.length ? '' : ' leer')}>{o.funde?.length ? '✓' : '?'}</span>
              <div>
                <strong title={`${r!.wurzel}\\${o.name}`}>{kurz(`${r!.wurzel}\\${o.name.replace(/\//g, '\\')}`)}</strong>
                <span>{o.funde?.length ? o.funde.join(' · ') : t('Keine bekannten Messdaten erkannt. Der Ordner wird trotzdem durchsucht.')}</span>
                {!!o.fremd?.length && <span>{t('{formate}: wird gefunden und verknüpft, zum Ansehen öffnet die App dein eigenes Programm.', { formate: o.fremd.join(', ') })}</span>}
              </div>
              <button
                type="button"
                className="willkommen-weg"
                aria-label={t('{name} entfernen', { name: o.name })}
                onClick={async () => {
                  const a = await api.einrichtung.messordnerWeg(o.name)
                  if ('fehler' in a) setMeldung(a.fehler)
                  else setStand(a)
                }}
              >
                ×
              </button>
            </div>
          ))
        ) : (
          <div className="willkommen-fund">
            <span className="haken leer">–</span>
            <div>
              <strong>{t('Noch kein Ordner für Messdaten')}</strong>
              <span>{t('Freiwillig: Ohne ihn geht alles andere auch, Messungen lassen sich dann einzeln verknüpfen.')}</span>
            </div>
          </div>
        )}
        <button
          type="button"
          className="knopf zweit willkommen-aktion"
          onClick={async () => {
            setMeldung('')
            const a = await api.einrichtung.messordnerDazu()
            if ('fehler' in a) setMeldung(a.fehler)
            else if (!('abgebrochen' in a)) setStand(a)
          }}
        >
          {da.length ? t('Weiteren Ordner hinzufügen …') : t('Ordner hinzufügen …')}
        </button>
      </>
    )
  } else if (schritt === 'programme') {
    const r = rechner
    const py = r?.python
    const zeile = (da: boolean, name: string, text: string, knopf?: ReactNode) => (
      <div className={'willkommen-fund' + (da ? ' ok' : '')}>
        <span className={'haken' + (da ? '' : ' leer')}>{da ? '✓' : '–'}</span>
        <div>
          <strong>{name}</strong>
          <span className="willkommen-umbruch">{text}</span>
        </div>
        {knopf}
      </div>
    )
    const warte = (was: 'claude' | 'python' | 'pakete', text: string) =>
      installiert === was ? (
        <span className="willkommen-laeuft">
          <span className="willkommen-warte" aria-hidden="true" />
          {t('läuft …')}
        </span>
      ) : (
        <button type="button" className="knopf-klein" disabled={!!installiert} onClick={() => void installiere(was)}>
          {text}
        </button>
      )
    inhalt = (
      <>
        <h2>{t('Verknüpfe deine Programme mit dem Laborbuch')}</h2>
        <p className="willkommen-unter">{t('Das Laborbuch bringt eigene Werkzeuge mit: einen Struktureditor und Fenster für NMR und LC-MS. Mit diesen Programmen arbeitet es zusätzlich zusammen, wenn sie auf dem Rechner sind.')}</p>
        {!r ? (
          <p className="willkommen-leise">{t('Sehe nach …')}</p>
        ) : (
          <>
            {zeile(r.chemdraw, 'ChemDraw', r.chemdraw ? t('Strukturen und Schemata zeichnet die App mit ChemDraw.') : t('Nicht gefunden. Strukturen zeichnest du dann im eingebauten Editor.'))}
            {zeile(r.mestrenova, 'MestReNova', r.mestrenova ? t('NMR-Messungen lassen sich auch in MestReNova öffnen.') : t('Nicht gefunden. NMR-Messungen öffnest du im eingebauten NMR-Fenster.'))}
            {zeile(
              !!py?.da && !py.fehlt.length && !py.unklar,
              'Python',
              !py?.da
                ? t('Nicht gefunden. Ohne Python zeichnet Claude keine Auswertebilder (NMR, LC-MS). Installation über winget; du nimmst damit die Bedingungen des Pakets an.')
                : py.unklar
                  ? t('Gefunden, antwortet aber nicht. Die Auswertebilder von Claude brauchen es.')
                  : py.fehlt.length
                    ? t('Gefunden. Für die Auswertebilder von Claude fehlen noch: {pakete}.', { pakete: py.fehlt.join(', ') })
                    : t('Mit allen Paketen für die Auswertebilder von Claude (NMR, LC-MS).'),
              !py?.da ? (r.winget ? warte('python', t('Installieren')) : undefined) : py.fehlt.length ? warte('pakete', t('Pakete einrichten')) : undefined
            )}
            {zeile(
              r.proteowizard,
              'ProteoWizard',
              r.proteowizard ? t('MS-Daten von Waters, SCIEX, Bruker, Shimadzu und Agilent MassHunter wandelt die App damit um.') : t('Nicht gefunden. Nur nötig für MS-Daten von Waters, SCIEX, Bruker, Shimadzu oder Agilent MassHunter.'),
              r.proteowizard ? undefined : (
                <button type="button" className="knopf-klein" onClick={() => void api.einrichtung.proteowizardSeite()}>
                  {t('Zur Seite')}
                </button>
              )
            )}
          </>
        )}
        <button type="button" className="link-knopf willkommen-pruefen" onClick={() => void pruefeRechner()}>
          {t('Erneut prüfen')}
        </button>
      </>
    )
  } else if (schritt === 'claude') {
    const c = s?.claude
    const ca = s?.claudeApp
    const bereit = !!c?.pfad && angemeldet === true
    inhalt = (
      <>
        <h2>{t('Claude, dein Assistent')}</h2>
        <p className="willkommen-unter">
          {t('Freiwillig. Claude ist ein KI-Assistent von Anthropic: Im Chat rechts in der App liest er deine Einträge, rechnet nach und trägt auf Wunsch ein. Dafür brauchst du ein eigenes, kostenpflichtiges Claude-Konto. Was du Claude zeigst, geht an Anthropic. Die App funktioniert auch ohne Claude.')}
        </p>
        <div className={'willkommen-fund' + (bereit ? ' ok' : '')}>
          <span className={'haken' + (bereit ? '' : ' leer')}>{bereit ? '✓' : '?'}</span>
          <div>
            <strong>{!c?.pfad ? t('Claude Code ist noch nicht installiert') : angemeldet === true ? t('Claude ist angemeldet') : angemeldet === false ? t('Claude Code ist da, aber noch nicht angemeldet') : t('Claude Code ist da')}</strong>
            <span>{!c?.pfad ? t('Claude Code ist das Programm, über das der Chat der App mit Claude spricht.') : angemeldet === true ? t('Der Chat rechts in der App ist bereit.') : t('Ohne Anmeldung antwortet der Chat nicht.')}</span>
          </div>
          {c?.pfad && angemeldet === false && !anmeldung ? (
            <button
              type="button"
              className="knopf-klein"
              onClick={async () => {
                setMeldung('')
                const ok = await api.einrichtung.claudeAnmelden()
                if (ok) setAnmeldung({ url: null })
                else setMeldung(t('Die Anmeldung ließ sich nicht starten.'))
              }}
            >
              {t('Anmelden')}
            </button>
          ) : (
            !c?.pfad && (
              installiert === 'claude' ? (
                <span className="willkommen-laeuft">
                  <span className="willkommen-warte" aria-hidden="true" />
                  {t('läuft …')}
                </span>
              ) : (
                <button type="button" className="knopf-klein" disabled={!!installiert} title={t('Installation über winget; du nimmst damit die Bedingungen des Pakets an.')} onClick={() => void installiere('claude')}>
                  {t('Installieren')}
                </button>
              )
            )
          )}
        </div>
        {anmeldung && angemeldet !== true && (
          <div className="willkommen-anmeldung">
            <p>
              <span className="willkommen-warte" aria-hidden="true" />
              {t('Die Anmeldung ist im Browser aufgegangen. Melde dich dort mit deinem Claude-Konto an und komm dann hierher zurück; die App merkt es von selbst.')}
            </p>
            <div>
              <button type="button" className="link-knopf" onClick={() => void api.einrichtung.claudeAnmeldeOeffnen()} disabled={!anmeldung.url}>
                {t('Seite noch einmal öffnen')}
              </button>
              <span className="willkommen-code">
                <input value={code} onChange={(e) => setCode(e.target.value)} aria-label={t('Code von der Anmeldeseite')} placeholder={t('Code, falls die Seite einen zeigt')} />
                <button
                  type="button"
                  className="knopf-klein"
                  disabled={!code.trim()}
                  onClick={async () => {
                    const ok = await api.einrichtung.claudeAnmeldeCode(code.trim())
                    if (ok) setCode('')
                    else setMeldung(t('Der Code ließ sich nicht übergeben. Bitte „Anmelden“ noch einmal.'))
                  }}
                >
                  {t('Übernehmen')}
                </button>
              </span>
            </div>
          </div>
        )}
        {/* Einrichtung mit Claude (P11): ist Claude bereit, richtet Claude den Rest im Chat der App mit ein */}
        {bereit && pfad && (
          <div className="willkommen-claude">
            <div>
              <strong>{t('Den Rest mit Claude einrichten')}</strong>
              <span>{t('Claude sieht nach, wo deine Messdaten und deine Chemikalienliste liegen, schlägt vor und stellt ein, was du bestätigst.')}</span>
            </div>
            <button type="button" className="knopf" onClick={() => void api.einrichtung.mitClaudeWeiter()}>
              {t('Mit Claude weiter')}
            </button>
          </div>
        )}
        <div className={'willkommen-fund' + (ca?.anschluss?.aktiv ? ' ok' : '')}>
          <span className={'haken' + (ca?.anschluss?.aktiv ? '' : ' leer')}>{ca?.anschluss?.aktiv ? '✓' : '–'}</span>
          <div>
            <strong>{ca?.anschluss?.aktiv ? t('Claude-App mit Anschluss') : t('Auch in der Claude-App (für später)')}</strong>
            <span>{!ca?.da ? t('Mit dem Anschluss erreicht Claude dein Laborbuch auch aus der Claude-App heraus. Die Claude-App ist auf diesem Rechner nicht installiert.') : t('Mit dem Anschluss erreicht Claude dein Laborbuch auch aus der Claude-App heraus.')}</span>
          </div>
          {!ca?.da ? (
            <button type="button" className="knopf-klein" onClick={() => void api.einrichtung.claudeAppLaden()}>
              {t('Herunterladen')}
            </button>
          ) : (
            !ca.anschluss?.aktiv &&
            !!pfad && (
              <button
                type="button"
                className="knopf-klein"
                onClick={async () => {
                  const r = await api.einrichtung.anschluss()
                  if ('fehler' in r) return setMeldung(r.fehler)
                  if (r.geoeffnet) setHinweis(t('In der Claude-App ist ein Fenster aufgegangen: dort auf „Installieren“ klicken. Danach hier „Erneut prüfen“.'))
                  else setAnleitung(r.probe ? 'probe' : 'zeigen')
                }}
              >
                {t('Anschluss installieren')}
              </button>
            )
          )}
        </div>
        {anleitung && (
          <>
            <AnschlussAnleitung />
            {anleitung === 'probe' && <p className="willkommen-leise">{t('Probelauf: Hier ginge jetzt ein Explorer-Fenster mit der Datei auf. Am Anschluss deiner echten Claude-App ändert der Probelauf nichts.')}</p>}
          </>
        )}
        <button
          type="button"
          className="link-knopf willkommen-pruefen"
          onClick={() => {
            void laden()
            void pruefeAnmeldung()
          }}
        >
          {t('Erneut prüfen')}
        </button>
      </>
    )
    weiterText = bereit ? t('Weiter') : t('Ohne Claude weiter')
    ueberspringbar = false
  } else {
    const messordner = s?.rohdaten.wurzel ? s.rohdaten.ordner.filter((o) => o.da) : []
    const punkte: [boolean, string][] = [
      [!!pfad, pfad ? t('Laborbuch: {pfad}', { pfad: kurz(pfad) }) : t('Laborbuch: noch keins gewählt')],
      [!!s?.person, s?.person ? t('Name: {name}', { name: s.person }) : t('Name: noch offen')],
      [!!g?.projekte.length, g?.projekte.length ? t('Projekte: {namen}', { namen: g.projekte.map((p) => p.name).join(', ') }) : t('Projekte: noch keins')],
      [messordner.length > 0, messordner.length ? t('Messdaten: {n} Ordner', { n: messordner.length }) : t('Messdaten: noch kein Ordner')],
      [!!s?.claude.pfad && angemeldet === true, !s?.claude.pfad ? t('Claude: nicht eingerichtet') : angemeldet === true ? t('Claude: angemeldet') : t('Claude: installiert, aber nicht angemeldet')]
    ]
    const offen = punkte.some(([ok]) => !ok)
    inhalt = (
      <>
        <Kolben />
        <h2>{pfad ? t('Dein Laborbuch ist bereit') : t('Fast fertig')}</h2>
        <p className="willkommen-unter">{offen ? t('Was noch offen ist, holst du jederzeit in der Einrichtung nach (Zahnrad unten links).') : t('Alles ist eingerichtet. Ändern lässt es sich jederzeit in der Einrichtung (Zahnrad unten links).')}</p>
        <ul className="willkommen-liste">
          {punkte.map(([ok, text]) => (
            <li key={text} className={ok ? 'ok' : ''}>
              <span className="haken">{ok ? '✓' : '–'}</span>
              {text}
            </li>
          ))}
        </ul>
        {s?.verknuepfung.da ? (
          <p className="willkommen-leise">{t('Die Verknüpfung auf dem Desktop ist schon da.')}</p>
        ) : (
          s?.verknuepfung.moeglich && (
            <label className="willkommen-haken">
              <input type="checkbox" checked={verknuepfung} onChange={(e) => setVerknuepfung(e.target.checked)} />
              {t('Verknüpfung auf dem Desktop anlegen')}
            </label>
          )
        )}
      </>
    )
    weiterText = t('Laborbuch öffnen')
    ueberspringbar = false
  }

  return (
    <div className="willkommen">
      <header className="willkommen-kopf">
        <span className="willkommen-marke">{t('Laborbuch einrichten')}</span>
        <ol className="willkommen-punkte" aria-label={t('Schritt {n} von {m}', { n: i + 1, m: SCHRITTE.length })}>
          {SCHRITTE.map((x, k) => (
            <li key={x} className={k < i ? 'erledigt' : k === i ? 'jetzt' : ''} />
          ))}
        </ol>
        {schritt !== 'fertig' ? (
          <button type="button" className="link-knopf" onClick={() => void api.einrichtung.willkommenFertig()} title={t('Später in der Einrichtung (Zahnrad unten links)')}>
            {t('Später einrichten')}
          </button>
        ) : (
          <span />
        )}
      </header>
      <main className="willkommen-inhalt">
        <div className="willkommen-karte">
          {inhalt}
          {hinweis && <p className="willkommen-hinweis">{hinweis}</p>}
          {meldung && (
            <p className="willkommen-meldung" role="alert">
              {meldung}
            </p>
          )}
        </div>
      </main>
      <footer className="willkommen-fuss">
        {i > 0 ? (
          <button type="button" className="knopf zweit" onClick={zurueck}>
            {t('Zurück')}
          </button>
        ) : (
          <span />
        )}
        <span className="willkommen-fuss-rechts">
          {ueberspringbar && (
            <button type="button" className="link-knopf" onClick={weiter}>
              {t('Überspringen')}
            </button>
          )}
          <button type="button" className="knopf" disabled={!weiterGeht} onClick={() => (schritt === 'fertig' ? void fertig() : schritt === 'laborbuch' || schritt === 'projekte' ? void uebernehmen() : weiter())}>
            {weiterText}
          </button>
        </span>
      </footer>
    </div>
  )
}
