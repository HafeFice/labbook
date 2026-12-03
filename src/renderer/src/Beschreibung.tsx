// Freie Beschreibung eines Eintrags: Stichpunkte, eigene Überschriften, Tabellen, Fotos. Bearbeitet wird wie in Word
// direkt im formatierten Text (ProseMirror, textBearbeiten.ts), ohne Umschalten und ohne sichtbare Markdown-Zeichen.
// Gespeichert wird beim Verlassen des Felds, weiter als Markdown wie in Obsidian (textModell.ts); was man nicht
// angefasst hat, bleibt Zeichen für Zeichen, wie es war. Fotos lassen sich einfügen (Strg+V) oder hineinziehen, in
// der Größe ziehen und zuschneiden. Eine in ChemDraw kopierte Struktur kommt mit Strg+V als Bild von ChemDraw herein,
// die .cdx liegt daneben; Doppelklick öffnet sie in ChemDraw, nach dem Speichern dort zeichnet sich das Bild neu.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { EditorView } from 'prosemirror-view'
import { Slice } from 'prosemirror-model'
import { Selection, TextSelection, type Command } from 'prosemirror-state'
import type { EingangDatei } from '../../shared/typen'
import { api } from './api'
import { dateiAdresse } from './markdown'
import { ladeText, schema, schreibeText, type Geladen } from './textModell'
import {
  absatzArt,
  bildAdresse,
  bildNeu,
  farbeAn,
  fotoAnsicht,
  inTabelle,
  listeArt,
  listeUmschalten,
  marke,
  markeAn,
  rueckgaengig,
  setzeAbsatzArt,
  setzeFarbe,
  setzeFotoEin,
  setzeTextEin,
  sonderKuerzel,
  STRUKTUR_BILD,
  tabelleEinfuegen,
  tabellenBefehle,
  wiederholen,
  zustand,
  type Absatzart
} from './textBearbeiten'
import { Zuschneiden } from './Zuschneiden'
import { bildNamen, bildPfad, strukturenZumKopieren } from './strukturKopie'
import { sprache, t } from '../../shared/sprache'
import { SCHRIFTFARBEN } from '../../shared/schriftfarbe'
import 'prosemirror-view/style/prosemirror.css'
import 'prosemirror-gapcursor/style/gapcursor.css'

type Props = {
  text: string // Beschreibung, wie sie in der Notiz steht
  ordner: string // Eintragsordner ab dem Vault, z. B. Laborbuch/ST201
  speichern: ((alt: string, neu: string) => void) | null
  ablegen: ((datei: File) => Promise<string | null>) | null // gibt den Pfad ab dem Vault zurück
  ausEingang: ((name: string) => Promise<{ pfad: string; text?: string } | null>) | null // Foto oder Notiz aus Laborbuch\Eingang verschieben
  // klein, z. B. der Text einer Stufe (Tabelle mit Beschreibung, 09.11.2026): die Formatierleiste erscheint nur beim
  // Schreiben und liegt dann über dem Feld, damit nichts springt
  kompakt?: boolean
  platzhalter?: string
  label?: string
}

// Uhrzeit eines Fotos im Eingang: heute nur die Uhrzeit, sonst mit Datum
function eingangZeit(ms: number): string {
  const d = new Date(ms)
  const uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  // in der englischen Oberfläche Monat-Tag wie das ISO-Datum
  const tag = sprache() === 'en' ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? uhr : `${tag} ${uhr}`
}

const LEER = 'Hier schreiben. Fotos und Strukturen aus ChemDraw mit Strg+V, Fotos auch hineinziehen.'

// Was zu einem Editor gehört; bleibt bei diesem Editor, auch wenn die Ansicht schon weiter ist
type Sitzung = {
  view: EditorView
  geladen: Geladen // Text, auf den sich die Änderungen beziehen, in Blöcken
  basis: string
  geaendert: boolean
  speichern: Props['speichern']
}

type Knopf = { label: string; titel: string; anzeige: ReactNode; tun: Command; an?: boolean; pruefen?: boolean }

// Schwarz zuerst (Wunsch vom 05.11.2026, sonst fand man nicht zurück): nimmt die Farbe weg, der Text steht dann
// wieder in der normalen Schrift
const SCHWARZ = { name: 'Schwarz', farbe: '' }
const FARBWAHL = [SCHWARZ, ...SCHRIFTFARBEN]

// zuletzt gewählte Schriftfarbe (wie in Word: der Knopf färbt gleich in dieser Farbe)
const LETZTE_FARBE = 'laborbuch-schriftfarbe'
function letzteFarbe(): (typeof FARBWAHL)[number] {
  try {
    const f = localStorage.getItem(LETZTE_FARBE)
    return FARBWAHL.find((x) => x.farbe === f) ?? SCHRIFTFARBEN[0]
  } catch {
    return SCHRIFTFARBEN[0]
  }
}

const ABSATZARTEN: { art: Absatzart; text: string }[] = [
  { art: 'text', text: 'Text' },
  { art: 'ueberschrift', text: 'Überschrift' },
  { art: 'unterueberschrift', text: 'Unterüberschrift' }
]

// aus welchem Eintrag zuletzt kopiert oder ausgeschnitten wurde (Ordner ab dem Vault): Bilder ohne Pfad im kopierten
// Stück liegen dort. Gilt über den Wechsel des Eintrags hinweg, damit das Einfügen in einem anderen Eintrag sie findet.
let kopiertAus: string | null = null

const symbol = (pfad: ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {pfad}
  </svg>
)

export function BeschreibungsFeld({ text, ordner, speichern, ablegen, ausEingang, kompakt, platzhalter, label }: Props) {
  const leerRef = useRef(platzhalter)
  leerRef.current = platzhalter
  const [, setStand] = useState(0) // Leiste nach jeder Änderung neu zeichnen
  const [fokus, setFokus] = useState(false)
  const [menue, setMenue] = useState(false)
  const [farbMenue, setFarbMenue] = useState(false)
  const [farbe, setFarbe] = useState(letzteFarbe)
  const [legtAb, setLegtAb] = useState(0)
  const [meldung, setMeldung] = useState('')
  const [schnitt, setSchnitt] = useState<{ pfad: string; ersetzen: (neu: string) => void } | null>(null)
  const huelle = useRef<HTMLDivElement>(null)
  const feld = useRef<HTMLDivElement>(null)
  const sitzung = useRef<Sitzung | null>(null)
  const textRef = useRef(text)
  const legtAbRef = useRef(0)
  const schnittOffen = useRef(false)
  const ablegenRef = useRef(ablegen)
  textRef.current = text
  ablegenRef.current = ablegen

  const laden = useCallback((s: Sitzung, inhalt: string) => {
    s.geladen = ladeText(inhalt)
    s.basis = inhalt
    s.geaendert = false
    s.view.updateState(zustand(s.geladen.doc, leerRef.current ?? t(LEER)))
    setStand((x) => x + 1)
  }, [])

  // Änderungen speichern; das Dokument bleibt, nur der Bezug wechselt auf den gespeicherten Text
  const sichern = useCallback((s: Sitzung) => {
    if (!s.geaendert) return
    s.geaendert = false
    const neu = schreibeText(s.view.state.doc, s.geladen)
    if (neu.trim() === s.basis.trim()) return
    s.speichern?.(s.basis, neu)
    s.basis = neu
    s.geladen = ladeText(neu)
  }, [])

  const legeAb = useCallback(async (dateien: File[], v: EditorView) => {
    const ab = ablegenRef.current
    if (!ab || !dateien.length) return
    legtAbRef.current += dateien.length
    setLegtAb(legtAbRef.current)
    for (const d of dateien) {
      const pfad = await ab(d)
      legtAbRef.current -= 1
      setLegtAb(legtAbRef.current)
      if (pfad) setzeFotoEin(v, pfad)
      else setMeldung(t('{name} ließ sich nicht ablegen.', { name: d.name }))
    }
    v.focus()
  }, [])

  // Editor anlegen (einer je Eintrag; die Ansicht wird beim Wechsel neu aufgebaut)
  useEffect(() => {
    if (!feld.current) return
    const geladen = ladeText(textRef.current)
    const s: Sitzung = { view: null as unknown as EditorView, geladen, basis: textRef.current, geaendert: false, speichern }
    const eintragOrdner = ordner.replace(/^Laborbuch\//, '')
    // ChemDraw-Dateien, die von hier aus geöffnet wurden: Bild (Pfad ab dem Vault) -> Zeit der Datei beim Öffnen
    const geoeffnet = new Map<string, number>()
    const strukturOeffnen = async (name: string, sonst?: () => void) => {
      const pfad = bildPfad(name, ordner)
      const r = await api.strukturOeffnen(pfad)
      if ('keine' in r) return sonst?.()
      if ('fehler' in r) return setMeldung(r.fehler)
      setMeldung('')
      geoeffnet.set(pfad, r.seit)
    }
    // Strg+V ohne Text und Dateien: liegt eine Struktur aus ChemDraw in der Zwischenablage, kommt sie als Bild herein
    const strukturEinfuegen = async (v: EditorView) => {
      legtAbRef.current += 1
      setLegtAb(legtAbRef.current)
      const r = await api.strukturEinfuegen(eintragOrdner).catch((e: unknown) => ({ fehler: String(e) }))
      legtAbRef.current -= 1
      setLegtAb(legtAbRef.current)
      if ('keine' in r) return
      if ('fehler' in r) return setMeldung(r.fehler)
      setMeldung('')
      setzeFotoEin(v, r.pfad, null) // in der Größe aus ChemDraw
    }
    // Strg+V mit Strukturen aus der Beschreibung: jede, die noch im Eintrag steht oder aus einem anderen kommt, bekommt
    // eine eigene ChemDraw-Datei (strukturKopie.ts); Bilder ohne Pfad aus einem anderen Eintrag zeigen auf ihren Ort dort
    const mitEigenenDateien = async (v: EditorView, stueck: Slice, kopieren: string[], quelle: string) => {
      const neu = new Map<string, string>()
      legtAbRef.current += 1
      setLegtAb(legtAbRef.current)
      try {
        for (const name of kopieren) {
          const r = await api.strukturKopieren(bildPfad(name, quelle), eintragOrdner).catch((e: unknown) => ({ fehler: String(e) }))
          if ('fehler' in r) return setMeldung(r.fehler)
          if ('pfad' in r) neu.set(name, r.pfad)
        }
      } finally {
        legtAbRef.current -= 1
        setLegtAb(legtAbRef.current)
      }
      setMeldung('')
      const fremd = quelle !== ordner
      const fertig = bildNamen(stueck, (name) => neu.get(name) ?? (fremd && !name.includes('/') ? bildPfad(name, quelle) : null))
      v.dispatch(v.state.tr.replaceSelection(fertig).scrollIntoView())
      v.focus()
    }
    // nach dem Speichern in ChemDraw: Bilder der Strukturen neu zeichnen. Ein .png aus der Übertragung bleibt liegen,
    // die Beschreibung zeigt dann das neue .svg daneben (neu gezeichnet erst nach dem Öffnen von hier; ein schon
    // früher gezeichnetes .svg, z. B. wenn die App vor dem Speichern der Beschreibung zuging, wird gleich genommen)
    let frischt = false
    const auffrischen = async () => {
      if (frischt) return
      frischt = true
      try {
        const namen = new Set<string>()
        view.state.doc.descendants((n) => {
          if (n.type === schema.nodes.bild && STRUKTUR_BILD.test(n.attrs.name)) namen.add(n.attrs.name)
        })
        for (const name of namen) {
          const pfad = bildPfad(name, ordner)
          const r = await api.strukturBild(pfad, geoeffnet.get(pfad) ?? null)
          if ('fehler' in r) {
            if (geoeffnet.has(pfad)) setMeldung(r.fehler)
            continue
          }
          const neu = name.includes('/') ? r.bild : r.bild.split('/').pop()!
          if (r.neu) bildNeu(neu)
          if (neu !== name && view.editable) {
            const tr = view.state.tr
            view.state.doc.descendants((n, pos) => {
              if (n.type === schema.nodes.bild && n.attrs.name === name) tr.setNodeMarkup(pos, undefined, { ...n.attrs, name: neu })
            })
            view.dispatch(tr)
            sichern(s) // gleich, nicht erst beim Verlassen des Felds
          } else if (r.neu) {
            for (const img of view.dom.querySelectorAll<HTMLImageElement>('.wort-foto img')) if (img.alt === name) img.src = bildAdresse(name, ordner)
          }
        }
      } finally {
        frischt = false
      }
    }
    const view: EditorView = new EditorView(feld.current, {
      state: zustand(geladen.doc, leerRef.current ?? t(LEER)),
      editable: () => Boolean(s.speichern),
      attributes: { class: 'text wort-text', 'aria-label': label ?? t('Beschreibung'), spellcheck: 'false' },
      nodeViews: {
        bild: fotoAnsicht({
          ordner,
          zuschneiden: (name, ersetzen) => {
            schnittOffen.current = true
            setSchnitt({ pfad: bildPfad(name, ordner), ersetzen })
          },
          vergroessern: (src, name) => window.dispatchEvent(new CustomEvent('lupe', { detail: { src, alt: name } })),
          struktur: (name) => void strukturOeffnen(name)
        })
      },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr))
        if (tr.docChanged) {
          s.geaendert = true
          // Änderung ohne Schreiben im Feld (Foto am Griff gezogen): gleich speichern, ein Verlassen kommt nicht
          if (!view.hasFocus()) setTimeout(() => !view.hasFocus() && !schnittOffen.current && sichern(s), 0)
        }
        setStand((x) => x + 1)
      },
      handleKeyDown(v, e) {
        const k = sonderKuerzel(e)
        if (k) {
          e.preventDefault()
          k(v.state, v.dispatch)
          return true
        }
        if (e.key === 'Escape' || (e.key === 'Enter' && e.ctrlKey)) {
          e.preventDefault()
          v.dom.blur()
          return true
        }
        return false
      },
      handlePaste(v, e, slice) {
        if (!v.editable || !e.clipboardData) return false
        const dateien = [...e.clipboardData.files]
        if (dateien.length) void legeAb(dateien, v)
        // ChemDraw legt kein Pixelbild und keinen Text ab, nur sein eigenes Format (und EMF, MOL, SMILES)
        else if (!slice.size) void strukturEinfuegen(v)
        else {
          // Bilder aus der Beschreibung (auch aus einem anderen Eintrag): Strukturen als eigene Datei
          const quelle = kopiertAus ?? ordner
          const { from, to } = v.state.selection
          const kopieren = strukturenZumKopieren(v.state.doc, slice, from, to, ordner, quelle)
          let fremdeBilder = false
          if (quelle !== ordner) slice.content.descendants((n) => void (n.type === schema.nodes.bild && !String(n.attrs.name).includes('/') && (fremdeBilder = true)))
          if (!kopieren.length && !fremdeBilder) return false
          void mitEigenenDateien(v, slice, kopieren, quelle)
        }
        e.preventDefault()
        return true
      },
      handleDOMEvents: {
        copy: () => {
          kopiertAus = ordner
          return false
        },
        cut: () => {
          kopiertAus = ordner
          return false
        }
      },
      handleDrop(v, e) {
        const dateien = [...(e.dataTransfer?.files ?? [])]
        if (!dateien.length || !v.editable) return false
        e.preventDefault()
        const pos = v.posAtCoords({ left: e.clientX, top: e.clientY })
        if (pos) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(pos.pos))))
        void legeAb(dateien, v)
        return true
      },
      handleDoubleClickOn(_v, _pos, node, _nodePos, e) {
        if (node.type !== schema.nodes.bild) return false
        const img = (e.target as HTMLElement | null)?.closest('.wort-foto')?.querySelector('img')
        const lupe = () => img && window.dispatchEvent(new CustomEvent('lupe', { detail: { src: img.src, alt: node.attrs.name } }))
        // Struktur aus ChemDraw: in ChemDraw öffnen (ohne .cdx daneben doch groß ansehen)
        if (STRUKTUR_BILD.test(node.attrs.name)) void strukturOeffnen(node.attrs.name, lupe)
        else lupe()
        return true
      },
      // eingefügter Text (z. B. aus dem Chat) wird als Markdown gelesen: **fett** kommt fett an
      clipboardTextParser(roh) {
        return Slice.maxOpen(ladeText(roh).doc.content)
      }
    })
    s.view = view
    sitzung.current = s
    setStand((x) => x + 1)
    // Speichern in ChemDraw kommt über den Beobachter an, zur Sicherheit auch beim Zurückkommen ins Fenster
    void auffrischen()
    const weg = api.beiAenderung?.((o) => {
      if (o === eintragOrdner) void auffrischen()
    })
    const fokus = () => void auffrischen()
    window.addEventListener('focus', fokus)
    return () => {
      weg?.()
      window.removeEventListener('focus', fokus)
      // Wechsel zu einem anderen Eintrag oder Schließen: Offenes noch speichern
      sichern(s)
      view.destroy()
      if (sitzung.current === s) sitzung.current = null
    }
    // Der Editor gehört zu genau einem Eintrag; Text und Speichern kommen über die Effekte unten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordner])

  // Speichern-Funktion aktuell halten (sie hängt am Eintrag)
  useEffect(() => {
    const s = sitzung.current
    if (!s) return
    const vorher = Boolean(s.speichern)
    s.speichern = speichern
    if (vorher !== Boolean(speichern)) s.view.setProps({})
  }, [speichern])

  // Text von anderswo geändert (Claude, Rückgängig, anderer Rechner): neu laden, wenn hier gerade niemand schreibt
  useEffect(() => {
    const s = sitzung.current
    if (!s || text === s.basis) return
    if (s.view.hasFocus() || s.geaendert || legtAbRef.current || schnittOffen.current) return
    laden(s, text)
  }, [text, laden])

  const verlassen = useCallback(() => {
    const s = sitzung.current
    if (!s || legtAbRef.current || schnittOffen.current) return // erst Fotos ablegen bzw. Zuschneiden beenden
    setFokus(false)
    setMenue(false)
    setFarbMenue(false)
    sichern(s)
    // inzwischen von anderswo geändert: jetzt nachladen
    if (!s.geaendert && textRef.current.trim() !== s.basis.trim()) laden(s, textRef.current)
  }, [sichern, laden])

  // Verlassen speichert: Fokus geht aus Leiste und Editor heraus (nicht in den Zuschneiden-Dialog)
  useEffect(() => {
    const h = huelle.current
    if (!h) return
    const rein = () => setFokus(true)
    const raus = (e: FocusEvent) => {
      const ziel = e.relatedTarget as Node | null
      if (ziel && (h.contains(ziel) || (ziel as HTMLElement).closest?.('.zuschneiden'))) return
      // Fokus kann kurz ins Nichts gehen (z. B. Klick auf ein Foto); dann erst schauen, wo er landet
      setTimeout(() => {
        if (!h.contains(document.activeElement)) verlassen()
      }, 0)
    }
    h.addEventListener('focusin', rein)
    h.addEventListener('focusout', raus)
    return () => {
      h.removeEventListener('focusin', rein)
      h.removeEventListener('focusout', raus)
    }
  }, [verlassen])

  // Eingang (Fotos vom Handy über die Nextcloud): Knopf nur, wenn dort etwas liegt; neu holen, wenn sich dort etwas tut.
  // Fotos mit der Nummer eines anderen Eintrags vorn im Namen (Handy-App) lässt der Hauptprozess weg.
  const [eingang, setEingang] = useState<EingangDatei[]>([])
  const [eingangOffen, setEingangOffen] = useState(false)
  const eingangFotos = eingang.filter((d) => d.text === undefined)
  const eingangNotizen = eingang.filter((d) => d.text !== undefined)
  const ausEingangRef = useRef(ausEingang)
  ausEingangRef.current = ausEingang
  const mitEingang = Boolean(ausEingang)
  const eintragsOrdner = ordner.split('/').pop() ?? ''
  useEffect(() => {
    if (!mitEingang) return
    let ab = false
    const holen = () =>
      api
        .eingang(eintragsOrdner)
        .then((l) => !ab && setEingang(l))
        .catch(() => undefined)
    void holen()
    const weg = api.beiAenderung?.((o) => {
      if (o === 'Eingang') void holen()
    })
    return () => {
      ab = true
      weg?.()
    }
  }, [mitEingang, eintragsOrdner])

  // Farben: Klick daneben oder Esc schließt
  useEffect(() => {
    if (!farbMenue) return
    const klick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.farb-wahl')) setFarbMenue(false)
    }
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFarbMenue(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [farbMenue])

  // Klick daneben oder Esc schließt die Auswahl
  useEffect(() => {
    if (!eingangOffen) return
    const klick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.eingang-wahl')) setEingangOffen(false)
    }
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEingangOffen(false)
    }
    document.addEventListener('mousedown', klick)
    document.addEventListener('keydown', taste)
    return () => {
      document.removeEventListener('mousedown', klick)
      document.removeEventListener('keydown', taste)
    }
  }, [eingangOffen])

  // Foto einsetzen: an der Cursorstelle, wenn gerade geschrieben wird, sonst am Ende; eine Notiz als eigener Absatz
  const ausDemEingang = async (d: EingangDatei) => {
    const s = sitzung.current
    const hole = ausEingangRef.current
    if (!s || !hole) return
    setEingangOffen(false)
    legtAbRef.current += 1
    setLegtAb(legtAbRef.current)
    const r = await hole(d.name)
    legtAbRef.current -= 1
    setLegtAb(legtAbRef.current)
    if (!r) return
    setEingang((l) => l.filter((x) => x.name !== d.name))
    if (!s.view.hasFocus()) s.view.dispatch(s.view.state.tr.setSelection(Selection.atEnd(s.view.state.doc)))
    if (r.text !== undefined) setzeTextEin(s.view, r.text)
    else setzeFotoEin(s.view, r.pfad)
  }

  const v = sitzung.current?.view
  const st = v?.state
  const tun = (c: Command) => {
    if (!v) return
    c(v.state, v.dispatch, v)
    v.focus()
  }
  const geht = (c: Command) => Boolean(v && st && c(st, undefined, v))

  const knoepfe: (Knopf | '|' | 'farbe')[] = st
    ? [
        { label: t('Fett'), titel: t('Fett · Strg+B'), anzeige: <b>{t('F')}</b>, tun: marke(schema.marks.strong), an: markeAn(st, schema.marks.strong) },
        { label: t('Kursiv'), titel: t('Kursiv · Strg+I'), anzeige: <i>{t('K')}</i>, tun: marke(schema.marks.em), an: markeAn(st, schema.marks.em) },
        { label: t('Unterstrichen'), titel: t('Unterstrichen · Strg+U'), anzeige: <u>U</u>, tun: marke(schema.marks.u), an: markeAn(st, schema.marks.u) },
        { label: t('Durchgestrichen'), titel: t('Durchgestrichen · Strg+Umschalt+X'), anzeige: <s>{t('D')}</s>, tun: marke(schema.marks.s), an: markeAn(st, schema.marks.s) },
        { label: t('Hochgestellt'), titel: t('Hochgestellt · Strg+Umschalt+Plus'), anzeige: <span>x<sup>2</sup></span>, tun: marke(schema.marks.sup), an: markeAn(st, schema.marks.sup) },
        { label: t('Tiefgestellt'), titel: t('Tiefgestellt · Strg+#'), anzeige: <span>x<sub>2</sub></span>, tun: marke(schema.marks.sub), an: markeAn(st, schema.marks.sub) },
        'farbe',
        '|',
        {
          label: t('Stichpunkte'),
          titel: t('Stichpunkte (oder „- “ am Zeilenanfang tippen); Tab rückt ein, Umschalt+Tab aus'),
          anzeige: symbol(
            <>
              <line x1="9" y1="6" x2="20" y2="6" />
              <line x1="9" y1="12" x2="20" y2="12" />
              <line x1="9" y1="18" x2="20" y2="18" />
              <circle cx="4.5" cy="6" r="1" fill="currentColor" />
              <circle cx="4.5" cy="12" r="1" fill="currentColor" />
              <circle cx="4.5" cy="18" r="1" fill="currentColor" />
            </>
          ),
          tun: listeUmschalten(schema.nodes.bullet_list),
          an: listeArt(st) === 'punkte'
        },
        {
          label: t('Nummeriert'),
          titel: t('Nummerierte Liste (oder „1. “ am Zeilenanfang tippen)'),
          anzeige: symbol(
            <>
              <line x1="10" y1="6" x2="20" y2="6" />
              <line x1="10" y1="12" x2="20" y2="12" />
              <line x1="10" y1="18" x2="20" y2="18" />
              <path d="M4 4h1v4" />
              <path d="M4 10.5a1.2 1.2 0 0 1 2 .8c0 .9-2 1.7-2 2.7h2" />
            </>
          ),
          tun: listeUmschalten(schema.nodes.ordered_list),
          an: listeArt(st) === 'nummern'
        },
        {
          label: t('Tabelle'),
          titel: t('Tabelle einfügen (Tab springt zur nächsten Zelle)'),
          anzeige: symbol(
            <>
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="3" y1="15" x2="21" y2="15" />
              <line x1="10" y1="4" x2="10" y2="20" />
            </>
          ),
          tun: tabelleEinfuegen(),
          pruefen: true
        },
        '|',
        {
          label: t('Rückgängig'),
          titel: t('Rückgängig · Strg+Z'),
          anzeige: symbol(<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />),
          tun: rueckgaengig,
          pruefen: true
        },
        {
          label: t('Wiederholen'),
          titel: t('Wiederholen · Strg+Y'),
          anzeige: symbol(<path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />),
          tun: wiederholen,
          pruefen: true
        }
      ]
    : []

  const tabelle = st && inTabelle(st)
  const art = st ? absatzArt(st) : 'text'
  const bearbeitbar = Boolean(speichern)

  return (
    <div className={'beschreibung-bearbeiten' + (fokus ? ' hat-fokus' : '') + (kompakt ? ' kompakt' : '')} ref={huelle}>
      {bearbeitbar && (
        // Klicks auf die Leiste nehmen dem Editor nicht den Fokus, sonst würde er schließen und speichern
        <div className="format-leiste" role="toolbar" aria-label={t('Formatierung')} onMouseDown={(e) => e.preventDefault()}>
          <span className="absatz-wahl">
            <button type="button" className="absatz-knopf" title={t('Absatzart')} aria-haspopup="menu" aria-expanded={menue} onClick={() => setMenue((m) => !m)}>
              {t(ABSATZARTEN.find((a) => a.art === art)?.text ?? '')}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {menue && (
              <span className="absatz-menue" role="menu">
                {ABSATZARTEN.map((a) => (
                  <button
                    key={a.art}
                    type="button"
                    role="menuitem"
                    className={'absatz-' + a.art + (a.art === art ? ' an' : '')}
                    onClick={() => {
                      setMenue(false)
                      tun(setzeAbsatzArt(a.art))
                    }}
                  >
                    {t(a.text)}
                  </button>
                ))}
              </span>
            )}
          </span>
          <span className="leiste-trenner" />
          {knoepfe.map((k, i) =>
            k === '|' ? (
              <span key={'t' + i} className="leiste-trenner" />
            ) : k === 'farbe' ? (
              // wie in Word: „A“ färbt in der zuletzt gewählten Farbe, der Pfeil daneben zeigt alle Farben
              <span key="farbe" className={'farb-wahl' + (farbMenue ? ' offen' : '')}>
                <button
                  type="button"
                  className="farb-knopf"
                  title={t('Schriftfarbe {farbe}', { farbe: t(farbe.name) })}
                  aria-label={t('Schriftfarbe {farbe}', { farbe: t(farbe.name) })}
                  onClick={() => tun(setzeFarbe(farbe.farbe || null))}
                >
                  <span className="farb-a">A</span>
                  <span className="farb-balken" style={{ background: farbe.farbe || 'var(--text)' }} />
                </button>
                <button
                  type="button"
                  className={'farb-pfeil' + (farbMenue ? ' an' : '')}
                  title={t('Schriftfarbe wählen')}
                  aria-label={t('Schriftfarbe wählen')}
                  aria-haspopup="menu"
                  aria-expanded={farbMenue}
                  onClick={() => setFarbMenue((m) => !m)}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {farbMenue && (
                  <span className="farb-menue" role="menu">
                    <span className="farb-felder">
                      {FARBWAHL.map((f) => (
                        <button
                          key={f.farbe}
                          type="button"
                          role="menuitem"
                          className={'farb-feld' + (st && (farbeAn(st) ?? '') === f.farbe ? ' an' : '')}
                          title={t('Schriftfarbe {farbe}', { farbe: t(f.name) })}
                          aria-label={t('Schriftfarbe {farbe}', { farbe: t(f.name) })}
                          style={{ background: f.farbe || 'var(--text)' }}
                          onClick={() => {
                            setFarbMenue(false)
                            setFarbe(f)
                            try {
                              localStorage.setItem(LETZTE_FARBE, f.farbe)
                            } catch {
                              /* ohne Speicher bleibt die Farbe nur bis zum Neustart */
                            }
                            tun(setzeFarbe(f.farbe || null))
                          }}
                        />
                      ))}
                    </span>
                  </span>
                )}
              </span>
            ) : (
              <button
                key={k.label}
                type="button"
                title={k.titel}
                aria-label={k.label}
                aria-pressed={k.an ?? undefined}
                className={k.an ? 'an' : undefined}
                disabled={k.pruefen && !geht(k.tun)}
                onClick={() => tun(k.tun)}
              >
                {k.anzeige}
              </button>
            )
          )}
          {eingang.length > 0 && (
            <span className={'eingang-wahl' + (eingangOffen ? ' offen' : '')}>
              <button
                type="button"
                className={'eingang-knopf' + (eingangOffen ? ' an' : '')}
                title={t('Fotos und Notizen aus dem Eingang (z. B. vom Handy)')}
                aria-haspopup="menu"
                aria-expanded={eingangOffen}
                onClick={() => setEingangOffen((o) => !o)}
              >
                {symbol(
                  <>
                    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
                    <path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z" />
                  </>
                )}
                {t('Eingang')} <span className="eingang-zahl">{eingang.length}</span>
              </button>
              {eingangOffen && (
                <span className="eingang-menue" role="menu">
                  {eingangFotos.length > 0 && (
                    <span className="eingang-raster">
                      {eingangFotos.slice(0, 12).map((d) => (
                        <button key={d.name} type="button" role="menuitem" title={t('{name} einfügen', { name: d.name })} onClick={() => void ausDemEingang(d)}>
                          <img src={dateiAdresse(d.pfad)} alt="" loading="lazy" decoding="async" />
                          <span className="klein">{eingangZeit(d.zeit)}</span>
                        </button>
                      ))}
                    </span>
                  )}
                  {eingangNotizen.length > 0 && (
                    <span className="eingang-notizen">
                      {eingangNotizen.slice(0, 12).map((d) => (
                        <button key={d.name} type="button" role="menuitem" title={t('Notiz {name} einsetzen', { name: d.name })} onClick={() => void ausDemEingang(d)}>
                          <span className="klein">{t('Notiz, {zeit}', { zeit: eingangZeit(d.zeit) })}</span>
                          <span className="eingang-notiz-text">{d.text}</span>
                        </button>
                      ))}
                    </span>
                  )}
                  <span className="klein eingang-hinweis">
                    {eingangFotos.length > 12 ? t('Die neuesten 12 von {n} Fotos.', { n: eingangFotos.length }) + ' ' : ''}
                    {eingangNotizen.length > 12 ? t('Die neuesten 12 von {n} Notizen.', { n: eingangNotizen.length }) + ' ' : ''}
                    {t('Klick: einsetzen und in die Dateien verschieben.')}
                  </span>
                </span>
              )}
            </span>
          )}
          {tabelle && (
            <span className="tabellen-leiste">
              <button type="button" title={t('Zeile darunter einfügen')} onClick={() => tun(tabellenBefehle.addRowAfter)}>
                + {t('Zeile')}
              </button>
              <button type="button" title={t('Spalte rechts einfügen')} onClick={() => tun(tabellenBefehle.addColumnAfter)}>
                + {t('Spalte')}
              </button>
              <button type="button" title={t('Zeile löschen')} onClick={() => tun(tabellenBefehle.deleteRow)}>
                − {t('Zeile')}
              </button>
              <button type="button" title={t('Spalte löschen')} onClick={() => tun(tabellenBefehle.deleteColumn)}>
                − {t('Spalte')}
              </button>
              <button type="button" title={t('Ganze Tabelle löschen')} onClick={() => tun(tabellenBefehle.deleteTable)}>
                {t('Tabelle löschen')}
              </button>
            </span>
          )}
        </div>
      )}
      <div ref={feld} className={'beschreibung-feld' + (bearbeitbar ? ' kann-bearbeiten' : '')} />
      {bearbeitbar && (
        <p className={'klein beschreibung-hinweis' + (legtAb || meldung ? ' sichtbar' : '')}>
          {legtAb ? t('Wird abgelegt …') : ''}
          {meldung && <span className="fehler-text"> {meldung}</span>}
        </p>
      )}
      {schnitt && ablegen && (
        <Zuschneiden
          pfad={schnitt.pfad}
          ablegen={ablegen}
          fertig={(neu) => {
            schnittOffen.current = false
            if (neu) schnitt.ersetzen(neu)
            setSchnitt(null)
            sitzung.current?.view.focus()
          }}
        />
      )}
    </div>
  )
}
