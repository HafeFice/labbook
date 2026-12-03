import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import type { Eintrag, EintragKurz, Info, Projekt } from '../../shared/typen'
import { api, istBeispiel } from './api'
import { Seitenleiste } from './Seitenleiste'
import { Kopfleiste, type Modus } from './Kopfleiste'
import { Notizbuch, NotizbuchListe } from './Notizbuch'
import { EintragAnsicht } from './EintragAnsicht'
import { NeuerEintrag } from './NeuerEintrag'
import { ClaudeFenster } from './ClaudeFenster'
import { NB_FRAGE } from './nbFrage'
import { offenesFeld, speichertGerade, wennGespeichert } from './speicherstand'
import { ohneHerkunft } from './bearbeiten'
import { Lupe } from './Lupe'
import { GlobaleTipps } from './GlobaleTipps'
import { Einrichtung, KOPF_EREIGNIS, kopfBleibtStehen } from './Einrichtung'
import { AppsVerbinden } from './Programme'
import { Uebersicht, type Fokus } from './Uebersicht'
import { Andock } from './Andock'
import { AnsatzLoeschen } from './AnsatzLoeschen'
import { ansatzVon, setzeAnsatz } from './ansatzWahl'
import { appName, t } from '../../shared/sprache'

import { useBeziehungen } from './synthesewege'

const BREITE_SCHLUESSEL = 'laborbuch.claudeBreite'
const LEISTE_SCHLUESSEL = 'laborbuch.leisteBreite'
// Seitenleiste links: eine Leiste, ziehbar von LEISTE_MIN bis LEISTE_MAX (Rückmeldung vom 09.11.2026, Variante C: „wenn man
// die Seitenleiste noch kleiner macht, soll sie verschwinden. Wenn man sie wieder offen haben will muss man sie von der
// Seitenleiste wieder von links nach rechts ziehen. Dasselbe sollte auch für die Claude Leiste rechts gelten.“). Schmaler
// als LEISTE_MIN gezogen ist sie zu; am Streifen am linken Rand (.leiste-rand) zieht man sie über AUF_AB wieder heraus,
// das Symbol in der Kopfleiste öffnet und schließt sie. Ersetzt die schmale Leiste mit Nummern (P10, 07.11.2026).
const LEISTE_STANDARD = 264
const LEISTE_MIN = 150
const LEISTE_MAX = 480
const AUF_AB = 170
// Claude rechts ebenso: schmaler als CLAUDE_ZU gezogen zu, am Streifen rechts über CLAUDE_AUF wieder heraus
const CLAUDE_ZU = 260
// so breit bleibt der Eintrag mindestens, bevor der Chat von selbst einklappt (Durchsicht vom 17.11.2026)
const MITTE_MIN = 520
const CLAUDE_AUF = 340
const ZULETZT_SCHLUESSEL = 'laborbuch.zuletzt'

function gespeicherteBreite(): number {
  try {
    const v = Number(localStorage.getItem(BREITE_SCHLUESSEL))
    return Number.isFinite(v) && v >= 320 ? v : 480
  } catch {
    return 480
  }
}

function gespeicherteLeiste(): number {
  try {
    const v = Number(localStorage.getItem(LEISTE_SCHLUESSEL))
    return Number.isFinite(v) && v >= LEISTE_MIN && v <= LEISTE_MAX ? v : LEISTE_STANDARD
  } catch {
    return LEISTE_STANDARD
  }
}

export function App() {
  const [breite, setBreite] = useState(gespeicherteBreite)
  const [leiste, setLeiste] = useState(gespeicherteLeiste)
  // Seitenleiste und Claude offen oder zu; auf diesem Rechner gemerkt
  const gemerktOffen = (schluessel: string) => {
    try {
      return localStorage.getItem(schluessel) !== '0'
    } catch {
      return true
    }
  }
  const [linksOffen, setLinksOffen] = useState(() => gemerktOffen('laborbuch.leisteOffen'))
  const [rechtsOffen, setRechtsOffen] = useState(() => gemerktOffen('laborbuch.claudeOffen'))
  // Breite des Fensters (für den Vorrang des Eintrags) und ob der Chat trotz schmalem Fenster offen sein soll
  const [fensterB, setFensterB] = useState(() => window.innerWidth)
  const [platzOffen, setPlatzOffen] = useState(false)
  useEffect(() => {
    const neu = () => {
      setFensterB(window.innerWidth)
      setPlatzOffen(false)
    }
    window.addEventListener('resize', neu)
    return () => window.removeEventListener('resize', neu)
  }, [])
  const merkeOffen = (schluessel: string, an: boolean) => {
    try {
      localStorage.setItem(schluessel, an ? '1' : '0')
    } catch {
      /* nur bis zum Neustart */
    }
  }
  const setzeLinks = (an: boolean, suchen = false) => {
    setLinksOffen(an)
    merkeOffen('laborbuch.leisteOffen', an)
    if (suchen) requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new Event('laborbuch:suchen'))))
  }
  const setzeRechts = (an: boolean) => {
    setRechtsOffen(an)
    merkeOffen('laborbuch.claudeOffen', an)
  }
  // „Claude fragen …“ im Notizbuch geht ins Gespräch der Seite: dafür das Claude-Fenster aufmachen (16.11.2026)
  const setzeRechtsRef = useRef(setzeRechts)
  setzeRechtsRef.current = setzeRechts
  useEffect(() => {
    const auf = () => setzeRechtsRef.current(true)
    window.addEventListener(NB_FRAGE, auf)
    return () => window.removeEventListener(NB_FRAGE, auf)
  }, [])
  const linksOffenRef = useRef(linksOffen)
  linksOffenRef.current = linksOffen
  const setzeLinksRef = useRef(setzeLinks)
  setzeLinksRef.current = setzeLinks
  const [leisteZieht, setLeisteZieht] = useState(false)
  // farbiger Kopf fest oder mitwandernd (Schalter in der Einrichtung)
  const [kopfFest, setKopfFest] = useState(kopfBleibtStehen)
  useEffect(() => {
    const neu = () => setKopfFest(kopfBleibtStehen())
    window.addEventListener(KOPF_EREIGNIS, neu)
    return () => window.removeEventListener(KOPF_EREIGNIS, neu)
  }, [])
  const [info, setInfo] = useState<Info | null>(null)
  const [projekte, setProjekte] = useState<Projekt[]>([])
  const [liste, setListe] = useState<EintragKurz[]>([])
  const [aktiv, setAktiv] = useState<string | null>(null)
  // kurze Meldung unten mit Knopf (z. B. „ST900 liegt im Papierkorb · Rückgängig“), verschwindet nach 10 s
  const [meldung, setMeldung] = useState<{ text: string; knopf?: { text: string; tun: () => void } } | null>(null)
  useEffect(() => {
    if (!meldung) return
    const uhr = setTimeout(() => setMeldung(null), 10_000)
    return () => clearTimeout(uhr)
  }, [meldung])
  const [eintrag, setEintrag] = useState<Eintrag | null>(null)
  const [fehler, setFehler] = useState('')
  const [neu, setNeu] = useState(false)
  const [einrichtung, setEinrichtung] = useState(false)
  const [mitClaudeSofort, setMitClaudeSofort] = useState(false)
  // Laborbuch (ein Eintrag), Notizbuch (freie Fläche, 12.11.2026) oder Übersicht (Stammbaum, Gedächtnis)
  const [modus, setModus] = useState<Modus>('laborbuch')
  // offenes Notizbuch, auf diesem Rechner gemerkt
  const [nbName, setNbNameState] = useState<string | null>(() => {
    try {
      return localStorage.getItem('laborbuch.notizbuch')
    } catch {
      return null
    }
  })
  const setNbName = (n: string | null) => {
    setNbNameState(n)
    try {
      if (n) localStorage.setItem('laborbuch.notizbuch', n)
      else localStorage.removeItem('laborbuch.notizbuch')
    } catch {
      /* ohne Speicher */
    }
  }
  const [stammFokus, setStammFokus] = useState<Fokus | null>(null)
  const [vorlage, setVorlage] = useState<EintragKurz | null>(null)
  // Rückfrage vor dem Entfernen eines Ansatzes (aus der Seitenleiste oder aus dem Kopf des Eintrags)
  const [ansatzWeg, setAnsatzWeg] = useState<{ ordner: string; id: string } | null>(null)
  // verwandte Reaktionen (Rechtsklick in der Seitenleiste: „Stammbaum für … anzeigen“)
  const beziehungen = useBeziehungen(liste, !!info?.vault && !istBeispiel, aktiv ?? '')

  // Fenster schließen, während ein Feld offen ist oder noch gespeichert wird: erst das Feld verlassen (das speichert),
  // warten, dann schließen. Bleibt danach eine Rückfrage offen (Konflikt), bleibt das Fenster offen.
  useEffect(() => {
    let darfZu = false
    const vorDemSchliessen = (e: BeforeUnloadEvent) => {
      if (darfZu || istBeispiel) return
      const feld = offenesFeld()
      if (!feld && !speichertGerade()) return
      e.preventDefault()
      e.returnValue = ''
      feld?.blur()
      setTimeout(async () => {
        await wennGespeichert()
        if (document.querySelector('.konflikt')) return
        darfZu = true
        window.close()
      }, 50)
    }
    window.addEventListener('beforeunload', vorDemSchliessen)
    return () => window.removeEventListener('beforeunload', vorDemSchliessen)
  }, [])

  useEffect(() => {
    let abgebrochen = false
    ;(async () => {
      try {
        const i = await api.info()
        if (abgebrochen) return
        setInfo(i)
        // ohne Laborbuch gleich die Einrichtung (z. B. auf einem neuen Rechner oder bei jemand anderem im Team)
        if (!i.vault && !istBeispiel) {
          setEinrichtung(true)
          return
        }
        // beim ersten Start nach dem Installer und einmal, wenn die Einrichtung neue Schritte hat
        if (!istBeispiel)
          void Promise.all([api.einrichtung.stand(), api.einrichtung.mitClaudeAbholen()])
            .then(([s, mitClaude]) => {
              if (abgebrochen) return
              // im Willkommensfenster „Den Rest mit Claude einrichten“ gewählt: Einrichtung gleich mit Claude (P11)
              if (mitClaude) setMitClaudeSofort(true)
              if (s.zeigen || mitClaude) setEinrichtung(true)
            })
            .catch(() => undefined)
        const [p, l] = await Promise.all([api.projekte(), api.liste()])
        if (abgebrochen) return
        setProjekte(p)
        setListe(l)
        // zuletzt geöffneter Eintrag (je Rechner gemerkt), sonst der oberste
        let zuletzt: string | null = null
        try {
          zuletzt = localStorage.getItem(ZULETZT_SCHLUESSEL)
        } catch {
          /* egal */
        }
        if (l.length) setAktiv(l.some((e) => e.ordner === zuletzt) ? zuletzt : l[0].ordner)
      } catch (e) {
        setFehler(String(e))
      }
    })()
    return () => {
      abgebrochen = true
    }
  }, [])

  useEffect(() => {
    if (!aktiv) {
      setEintrag(null)
      return
    }
    try {
      localStorage.setItem(ZULETZT_SCHLUESSEL, aktiv)
    } catch {
      /* egal */
    }
    let abgebrochen = false
    api
      .eintrag(aktiv)
      .then((e) => {
        if (!abgebrochen) setEintrag(e)
      })
      .catch((e) => setFehler(String(e)))
    return () => {
      abgebrochen = true
    }
  }, [aktiv])

  // Claude hat über die Werkzeuge der App etwas geschrieben oder eine Datei wurde von außen geändert: Liste und, wenn
  // er offen ist, den Eintrag neu laden (dieselbe Fassung, etwa nach dem eigenen Speichern, bleibt liegen)
  const aktivRef = useRef(aktiv)
  aktivRef.current = aktiv
  // Ändern sich viele Einträge auf einmal (z. B. ein Abgleich über die Nextcloud), lädt die Liste nur einmal neu
  const listeUhr = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () =>
      api.beiAenderung?.((ordner) => {
        if (listeUhr.current) clearTimeout(listeUhr.current)
        listeUhr.current = setTimeout(() => {
          listeUhr.current = null
          api
            .liste()
            .then(setListe)
            .catch((x) => setFehler(String(x)))
        }, 150)
        if (!ordner || ordner !== aktivRef.current) return
        api
          .eintrag(ordner)
          .then((e) => {
            if (e) setEintrag((jetzt) => (jetzt && jetzt.ordner === e.ordner && jetzt.stempel.sha256 !== e.stempel.sha256 ? e : jetzt))
          })
          .catch((x) => setFehler(String(x)))
      }),
    []
  )

  // Felder werden sofort gespeichert; ein offenes Feld speichert beim Verlassen, also auch beim Wechsel
  const waehle = (ordner: string) => {
    setModus('laborbuch')
    if (ordner === aktiv && !neu) return
    setNeu(false)
    setAktiv(ordner)
  }

  // Ein Speichern, das erst nach dem Wechsel fertig wird, darf den neu geöffneten Eintrag nicht ersetzen
  const beiGespeichert = useCallback((e: Eintrag) => {
    setEintrag((jetzt) => (jetzt && jetzt.ordner === e.ordner ? e : jetzt))
    api
      .liste()
      .then(setListe)
      .catch((x) => setFehler(String(x)))
  }, [])

  const angelegt = async (ordner: string) => {
    try {
      setListe(await api.liste())
    } catch (x) {
      setFehler(String(x))
    }
    setNeu(false)
    setAktiv(ordner)
  }

  const neuAnlegen = (v: EintragKurz | null) => {
    setModus('laborbuch')
    setVorlage(v)
    setNeu(true)
  }

  // Reihenfolge der Liste: der Hauptprozess schreibt sie und gibt die neue Liste zurück
  const verschieben = async (ordner: string, vor: string | null) => {
    try {
      const r = await api.verschieben(ordner, vor)
      if ('fehler' in r) setFehler(r.fehler)
      else setListe(r.liste)
    } catch (x) {
      setFehler(String(x))
    }
  }

  const neuesProjekt = async (p: Projekt): Promise<string | null> => {
    try {
      const r = await api.neuesProjekt(p)
      if ('fehler' in r) return r.fehler
      setProjekte(r.projekte)
      return null
    } catch (x) {
      return String(x)
    }
  }

  const projektFarbe = async (name: string, farbe: string): Promise<string | null> => {
    try {
      const r = await api.projektFarbe(name, farbe)
      if ('fehler' in r) return r.fehler
      setProjekte(r.projekte)
      return null
    } catch (x) {
      return String(x)
    }
  }

  // Rechtsklick in der Seitenleiste: anpinnen, Kurzbezeichnung oder Projekt ändern (wie im Kopf des Eintrags, nur
  // wenn die Notiz seit dem Lesen unverändert ist), Papierkorb, Projekte ordnen
  const anpinnen = async (ordner: string, an: boolean): Promise<string | null> => {
    try {
      const r = await api.anpinnen(ordner, an)
      if ('fehler' in r) return r.fehler
      setListe(r.liste)
      return null
    } catch (x) {
      return String(x)
    }
  }
  const setzeKopfVon = async (ordner: string, feld: 'titel' | 'projekt', wert: string): Promise<string | null> => {
    try {
      const e = await api.eintrag(ordner)
      if (!e) return t('Den Eintrag gibt es nicht mehr.')
      const r = await api.speichern(ordner, e.stempel, [wert ? { art: 'setze', pfad: [feld], wert } : { art: 'entferne', pfad: [feld] }, ...ohneHerkunft(e.felder, [feld])])
      if (!r.ok) return 'fehler' in r ? r.fehler : t('Der Eintrag wurde gerade anderswo geändert. Bitte noch einmal.')
      beiGespeichert(r.eintrag)
      return null
    } catch (x) {
      return String(x)
    }
  }
  const loeschen = async (ordner: string): Promise<string | null> => {
    try {
      const r = await api.inPapierkorb(ordner)
      if ('fehler' in r) return r.fehler
      setListe(r.liste)
      if (aktiv === ordner) setAktiv(r.liste[0]?.ordner ?? null)
      const nr = liste.find((e) => e.ordner === ordner)?.nr ?? ordner
      setMeldung({
        text: t('{nr} liegt im Papierkorb.', { nr }),
        knopf: {
          text: t('Rückgängig'),
          tun: async () => {
            const z = await api.ausPapierkorb(r.ziel)
            if ('fehler' in z) return setMeldung({ text: z.fehler })
            setListe(z.liste)
            setAktiv(z.ordner)
            setMeldung({ text: t('{nr} ist zurück.', { nr }) })
          }
        }
      })
      return null
    } catch (x) {
      return String(x)
    }
  }
  // Ansatz entfernen: erst ein offenes Feld verlassen und das Speichern abwarten, damit die Rückfrage den Stand zeigt,
  // der auf der Platte steht, und keine Änderung mehr unterwegs ist, die auf den Ansatz zeigt
  const ansatzLoeschen = async (ordner: string, id: string) => {
    offenesFeld()?.blur()
    await new Promise((weiter) => setTimeout(weiter, 0))
    await wennGespeichert()
    setAnsatzWeg({ ordner, id })
  }
  const ordneProjekte = async (namen: string[]): Promise<string | null> => {
    try {
      const r = await api.ordneProjekte(namen)
      if ('fehler' in r) return r.fehler
      setProjekte(r.projekte)
      return null
    } catch (x) {
      return String(x)
    }
  }

  const entferneProjekt = async (name: string): Promise<string | null> => {
    try {
      const r = await api.entferneProjekt(name)
      if ('fehler' in r) return r.fehler
      setProjekte(r.projekte)
      return null
    } catch (x) {
      return String(x)
    }
  }

  // Fenstertitel mit dem geöffneten Eintrag (Taskleiste, Alt+Tab)
  useEffect(() => {
    const app = info?.testordner ? t('Laborbuch (Testordner)') : appName()
    document.title = neu ? t('Neuer Eintrag · {app}', { app }) : eintrag ? `${eintrag.nr}${eintrag.titel ? ' · ' + eintrag.titel : ''} · ${app}` : app
  }, [eintrag, neu, info])

  // Tastenkürzel: Strg+K oder Strg+F sucht, Strg+N legt einen neuen Eintrag an
  const neuRef = useRef<(() => void) | null>(null)
  neuRef.current = info && !info.nurLesen ? () => neuAnlegen(null) : null
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return
      const k = e.key.toLowerCase()
      // Strg+F im Chat sucht im Gespräch (ClaudeChat.tsx), im Terminal gehört es dem Terminal
      if (k === 'k' || (k === 'f' && !(document.activeElement as HTMLElement | null)?.closest?.('.xterm, .chat'))) {
        // Seitenleiste zu: zum Suchen öffnen
        if (!linksOffenRef.current) {
          e.preventDefault()
          setzeLinksRef.current(true, true)
          return
        }
        // Suchzeile in der Seitenleiste aufklappen und hineinsetzen (Seitenleiste.tsx)
        e.preventDefault()
        window.dispatchEvent(new Event('laborbuch:suchen'))
      } else if (k === 'n' && neuRef.current) {
        e.preventDefault()
        neuRef.current()
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [])

  const farbeVon = useMemo(() => {
    const m = new Map(projekte.map((p) => [p.name, p.farbe]))
    return (name: string) => m.get(name) ?? '#8A93A3'
  }, [projekte])

  // Breite des Claude-Fensters: ziehen am Teiler oder Pfeiltasten, wird pro Rechner gemerkt
  const setzeBreite = useCallback((b: number) => {
    // die Mitte bleibt mindestens so breit wie neben einer Seitenleiste von 264 px bei 640 px Abzug
    const grenze = Math.max(320, Math.min(1000, window.innerWidth - (linksOffen ? leiste : 0) - 376))
    const neu = Math.round(Math.max(320, Math.min(grenze, b)))
    setBreite(neu)
    try {
      localStorage.setItem(BREITE_SCHLUESSEL, String(neu))
    } catch {
      /* ohne Speicher geht es auch */
    }
  }, [leiste, linksOffen])

  // Breite der Seitenleiste: ziehen am rechten Rand, Pfeiltasten, Doppelklick stellt zurück; die Mitte bleibt breit genug
  const setzeLeiste = useCallback((b: number) => {
    const grenze = Math.max(LEISTE_MIN, Math.min(LEISTE_MAX, window.innerWidth - (rechtsOffen ? breite : 0) - 480))
    const neu = Math.round(Math.max(LEISTE_MIN, Math.min(grenze, b)))
    setLeiste(neu)
    try {
      localStorage.setItem(LEISTE_SCHLUESSEL, String(neu))
    } catch {
      /* ohne Speicher geht es auch */
    }
  }, [breite, rechtsOffen])

  // am rechten Rand der Seitenleiste ziehen; schmaler als LEISTE_MIN schließt sie. Am Streifen links (zu) wieder heraus.
  const leisteZiehen = (start: ReactPointerEvent<HTMLDivElement>) => {
    start.preventDefault()
    setLeisteZieht(true)
    // zugezogen: wieder geöffnet hat sie die Breite vom Anfang, nicht die kleinste
    const vorher = leiste
    const bewegen = (e: PointerEvent) => {
      const x = e.clientX
      if (!linksOffenRef.current) {
        if (x > AUF_AB) {
          setzeLinksRef.current(true)
          setzeLeiste(x)
        }
      } else if (x < LEISTE_MIN) {
        setzeLinksRef.current(false)
        setzeLeiste(vorher)
      } else setzeLeiste(x)
    }
    // am Fenster, nicht am Griff: beim Herausziehen ersetzt die Seitenleiste den Streifen, der Griff wäre dann weg
    const loslassen = () => {
      setLeisteZieht(false)
      window.removeEventListener('pointermove', bewegen)
      window.removeEventListener('pointerup', loslassen)
    }
    window.addEventListener('pointermove', bewegen)
    window.addEventListener('pointerup', loslassen)
  }

  // am Teiler vor Claude ziehen; schmaler als CLAUDE_ZU schließt es, am Streifen rechts (zu) wieder heraus
  const rechtsOffenRef = useRef(rechtsOffen)
  rechtsOffenRef.current = rechtsOffen
  const ziehen = (start: ReactPointerEvent<HTMLDivElement>) => {
    start.preventDefault()
    const vorher = breite
    const bewegen = (e: PointerEvent) => {
      const b = window.innerWidth - e.clientX
      if (!rechtsOffenRef.current) {
        if (b > CLAUDE_AUF) {
          setRechtsOffen(true)
          merkeOffen('laborbuch.claudeOffen', true)
          rechtsOffenRef.current = true
          setzeBreite(b)
        }
      } else if (b < CLAUDE_ZU) {
        setzeBreite(vorher)
        setRechtsOffen(false)
        merkeOffen('laborbuch.claudeOffen', false)
        rechtsOffenRef.current = false
      } else setzeBreite(b)
    }
    const loslassen = () => {
      window.removeEventListener('pointermove', bewegen)
      window.removeEventListener('pointerup', loslassen)
    }
    window.addEventListener('pointermove', bewegen)
    window.addEventListener('pointerup', loslassen)
  }
  // Claude bleibt bei der Einrichtung sichtbar (sie führt das Gespräch dort); zu bleibt es geladen, nur verborgen
  const claudeSichtbar = rechtsOffen || einrichtung
  // Der Eintrag hat Vorrang (Durchsicht vom 17.11.2026, Befund 1): mindestens MITTE_MIN breit. Erst wird der Chat
  // schmaler (bis 320 px), reicht das nicht, klappt er von selbst ein, ohne dass das gemerkt wird; ein Klick auf den
  // Knopf holt ihn trotzdem (platzOffen, bis zur nächsten Größenänderung des Fensters).
  const platzRechts = fensterB - (linksOffen ? leiste : 0) - MITTE_MIN
  const platzZu = rechtsOffen && !einrichtung && !platzOffen && platzRechts < 320
  const chatSichtbar = claudeSichtbar && !platzZu
  const chatBreite = einrichtung || platzOffen ? breite : Math.max(320, Math.min(breite, platzRechts))
  const oeffneChat = () => {
    setzeRechts(true)
    setPlatzOffen(true)
  }

  return (
    <div className={'app' + (kopfFest ? '' : ' kopf-laeuft-mit')} style={{ '--leiste-breite': `${leiste}px`, '--claude-breite': `${chatSichtbar ? chatBreite : 0}px` } as CSSProperties}>
      <Lupe />
      <GlobaleTipps />
      <AppsVerbinden />
      {ansatzWeg && (
        <AnsatzLoeschen
          key={ansatzWeg.ordner + '/' + ansatzWeg.id}
          ordner={ansatzWeg.ordner}
          ansatz={ansatzWeg.id}
          schliessen={() => setAnsatzWeg(null)}
          entfernt={(r, index) => {
            const ordner = ansatzWeg.ordner
            setAnsatzWeg(null)
            // gewählt bleibt derselbe Ansatz; war es der entfernte, der davor
            const wahl = ansatzVon(ordner)
            if (index >= 0 && wahl >= index) setzeAnsatz(ordner, Math.max(0, wahl - 1))
            setEintrag((jetzt) => (jetzt && jetzt.ordner === ordner ? r.eintrag : jetzt))
            setListe(r.liste)
            setFehler(r.hinweis ?? '')
          }}
        />
      )}
      {einrichtung && (
        <Einrichtung
          mitClaudeSofort={mitClaudeSofort}
          schliessen={
            info?.vault
              ? () => {
                  setEinrichtung(false)
                  setMitClaudeSofort(false)
                  void api.einrichtung.gesehen()
                  // die Einrichtung kann Projekte angelegt haben (Gedächtnis)
                  void api.projekte().then(setProjekte)
                }
              : null
          }
        />
      )}
      <Kopfleiste
        modus={modus}
        setzeModus={(m) => {
          // schließt auch „Neuer Eintrag“ (Rückmeldung vom 12.11.2026: „Wenn man auf Übersicht oben links klickt, soll dieses Fenster auch schließen“)
          setNeu(false)
          setStammFokus(null)
          setModus(m)
        }}
        linksOffen={linksOffen}
        rechtsOffen={chatSichtbar}
        links={() => setzeLinks(!linksOffen)}
        rechts={() => (chatSichtbar ? (setPlatzOffen(false), setzeRechts(false)) : oeffneChat())}
      />
      {meldung && (
        <div className="app-meldung" role="status">
          <span>{meldung.text}</span>
          {meldung.knopf && (
            <button type="button" onClick={() => void meldung.knopf!.tun()}>
              {meldung.knopf.text}
            </button>
          )}
          <button type="button" className="app-meldung-zu" aria-label={t('Schließen')} onClick={() => setMeldung(null)}>
            ✕
          </button>
        </div>
      )}
      <div className="app-rumpf">
      {linksOffen ? (
      <>
      {modus === 'notizbuch' ? (
        <NotizbuchListe aktiv={nbName} waehle={setNbName} projekte={projekte.map((p) => p.name)} farbeVon={farbeVon} nurLesen={info?.nurLesen ?? true} />
      ) : (
      <Seitenleiste
        beziehungen={beziehungen}
        einrichtung={istBeispiel ? undefined : () => setEinrichtung(true)}
        modus={modus}
        setzeModus={(m) => {
          // über den Umschalter: ganzer Stammbaum, ohne den zuletzt angesehenen Eintrag im Blick
          setNeu(false)
          setStammFokus(null)
          setModus(m)
        }}
        liste={liste}
        projekte={projekte}
        farbeVon={farbeVon}
        aktiv={neu ? null : aktiv}
        waehle={waehle}
        neu={info && !info.nurLesen ? () => neuAnlegen(null) : undefined}
        neuesProjekt={info && !info.nurLesen ? neuesProjekt : undefined}
        entferneProjekt={info && !info.nurLesen ? entferneProjekt : undefined}
        projektFarbe={info && !info.nurLesen ? projektFarbe : undefined}
        verschieben={info && !info.nurLesen ? verschieben : undefined}
        anpinnen={info && !info.nurLesen ? anpinnen : undefined}
        titelAendern={info && !info.nurLesen ? (o, text) => setzeKopfVon(o, 'titel', text) : undefined}
        projektSetzen={info && !info.nurLesen ? (o, p) => setzeKopfVon(o, 'projekt', p) : undefined}
        kopieren={info && !info.nurLesen ? (e) => neuAnlegen(e) : undefined}
        loeschen={info && !info.nurLesen ? loeschen : undefined}
        ansatzLoeschen={info && !info.nurLesen ? (o, id) => void ansatzLoeschen(o, id) : undefined}
        ordneProjekte={info && !info.nurLesen ? ordneProjekte : undefined}
      />
      )}
      <div
        className={'leiste-griff' + (leisteZieht ? ' zieht' : '')}
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Breite der Seitenleiste')}
        aria-valuenow={leiste}
        aria-valuemin={LEISTE_MIN}
        aria-valuemax={LEISTE_MAX}
        tabIndex={0}
        title={t('Ziehen: Breite, ganz nach links: schließen · Doppelklick: zurücksetzen')}
        onPointerDown={leisteZiehen}
        onDoubleClick={() => setzeLeiste(LEISTE_STANDARD)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            if (leiste <= LEISTE_MIN) setzeLinks(false)
            else setzeLeiste(leiste - 24)
          }
          if (e.key === 'ArrowRight') setzeLeiste(leiste + 24)
        }}
      />
      </>
      ) : (
        <div
          className={'leiste-rand links-rand' + (leisteZieht ? ' zieht' : '')}
          role="separator"
          aria-orientation="vertical"
          aria-label={t('Seitenleiste herausziehen')}
          tabIndex={0}
          title={t('Nach rechts ziehen öffnet die Seitenleiste')}
          onPointerDown={leisteZiehen}
          onDoubleClick={() => setzeLinks(true)}
          onKeyDown={(e) => e.key === 'ArrowRight' && setzeLinks(true)}
        />
      )}
      {/* oben Eintrag und Claude, darunter Laborbuch NMR bzw. LC-MS, wenn eine Messung offen ist */}
      <div className="arbeit">
      <div className="arbeit-oben">
      <main className="mitte">
        {istBeispiel && <div className="banner">{t('Browser-Vorschau mit erfundenen Beispieldaten, gespeichert wird nur bis zum Neuladen')}</div>}
        {info?.fehler && <div className="meldung">{info.fehler}</div>}
        {fehler && <div className="meldung">{fehler}</div>}
        {modus === 'uebersicht' && !neu ? (
          <Uebersicht farbeVon={farbeVon} projekte={projekte.map((p) => p.name)} fokus={stammFokus} oeffne={(o) => (o ? waehle(o) : setModus('laborbuch'))} />
        ) : modus === 'notizbuch' && !neu ? (
          nbName ? (
            <Notizbuch
              key={nbName}
              name={nbName}
              nurLesen={info?.nurLesen ?? true}
              projekte={projekte.map((p) => p.name)}
              farbeVon={farbeVon}
              liste={liste}
              aktuelleNr={eintrag?.nr ?? null}
              oeffneEintrag={(o) => waehle(o)}
            />
          ) : (
            <div className="leer">{linksOffen ? t('Noch kein Notizbuch. Links mit „Neues Notizbuch“ anlegen.') : t('Noch kein Notizbuch. Die Seitenleiste öffnen und dort „Neues Notizbuch“ wählen.')}</div>
          )
        ) : neu ? (
          <NeuerEintrag
            key={vorlage?.ordner ?? ''}
            projekte={projekte}
            vorschlagProjekt={eintrag?.projekt ?? ''}
            vorlage={vorlage}
            abbrechen={() => setNeu(false)}
            angelegt={angelegt}
          />
        ) : eintrag ? (
          <EintragAnsicht
            key={eintrag.ordner}
            eintrag={eintrag}
            projekte={projekte}
            projektFarbe={farbeVon(eintrag.projekt)}
            nurLesen={info?.nurLesen ?? true}
            beiGespeichert={beiGespeichert}
            kopieren={info && !info.nurLesen ? () => neuAnlegen(eintrag) : undefined}
            umbenannt={angelegt}
            ansatzLoeschen={info && !info.nurLesen ? (id) => void ansatzLoeschen(eintrag.ordner, id) : undefined}
            imStammbaum={() => {
              setStammFokus({ nr: eintrag.nr })
              setModus('uebersicht')
            }}
          />
        ) : (
          <div className="leer">
            {liste.length ? t('Eintrag wird geladen.') : info?.vault ? t('Noch keine Einträge. Mit „Neuer Eintrag“ oben links geht es los.') : t('Kein Laborbuch gefunden.')}
            {!liste.length && info?.vault && !info.nurLesen && (
              <p>
                <button
                  type="button"
                  className="knopf zweit"
                  onClick={async () => {
                    const r = await api.beispielEintrag()
                    if ('fehler' in r) return setFehler(r.fehler)
                    setProjekte(await api.projekte())
                    await angelegt(r.ordner)
                  }}
                >
                  {t('Beispieleintrag ansehen')}
                </button>
              </p>
            )}
          </div>
        )}
      </main>
      {chatSichtbar ? (
        <div
          className="teiler"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('Breite des Claude-Fensters')}
          aria-valuenow={chatBreite}
          tabIndex={0}
          title={t('Ziehen: Breite, ganz nach rechts: schließen')}
          onPointerDown={ziehen}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setzeBreite(breite + 40)
            if (e.key === 'ArrowRight') {
              if (breite - 40 < CLAUDE_ZU) setzeRechts(false)
              else setzeBreite(breite - 40)
            }
          }}
        />
      ) : (
        <div
          className="leiste-rand rechts-rand"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('Claude herausziehen')}
          tabIndex={0}
          title={t('Nach links ziehen öffnet Claude')}
          onPointerDown={ziehen}
          onDoubleClick={oeffneChat}
          onKeyDown={(e) => e.key === 'ArrowLeft' && oeffneChat()}
        />
      )}
      <div className="claude-huelle" style={{ display: chatSichtbar ? 'contents' : 'none' }}>
        {/* offene Notizbuchseite: das Gespräch gehört zu ihr (Rückmeldung vom 16.11.2026) */}
        <ClaudeFenster eintrag={eintrag} notizbuch={modus === 'notizbuch' && !neu && nbName ? { name: nbName } : null} breite={chatBreite} />
      </div>
      </div>
      <Andock />
      </div>
      </div>
    </div>
  )
}
