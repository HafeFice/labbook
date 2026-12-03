// Stoppuhr als Baustein eines Eintrags (Rückmeldung vom 08.11.2026: „Als neues Modul hätte ich gerne noch eine Stoppuhr,
// ähnlich von der Funktion wie die, die wir schon eingefügt haben, aber mit Zeitstempeln, wie z.B. „Analyse entnommen“
// oder „noch etwas hinzugefügt““). Anders als die Uhren in der Seitenleiste (nur auf diesem Rechner) steht sie im Kopf
// des Eintrags und ist damit auf beiden Rechnern gleich und Teil des Protokolls:
//   stoppuhr: { start: "2026-11-08T10:15:03+01:00", ende: "…" (nur angehalten), marken: [{ zeit, text }] }
// Gespeichert werden nur Uhrzeiten (mit Zeitzone, damit die Sommerzeit nichts verschiebt); die Zeit seit dem Start
// rechnet die App und zeigt sie als berechnet.
// Von Hand geänderte Uhrzeiten (seit 13.11.2026, zeitAendern unten) behalten die aufgezeichnete daneben: vorher bei einem
// Zeitstempel, startVorher und endeVorher bei Start und Ende.
import { sprache } from './sprache.ts'

// i: Stelle in der gespeicherten Liste (zum Ändern); vorher: die aufgezeichnete Uhrzeit, wenn von Hand geändert
export type Marke = { zeit: string; text: string; i?: number; vorher?: string }
// unlesbar: was im Kopf steht, aber keine Uhrzeit ist (z. B. von Hand „10:47“ nachgetragen); es wird gezeigt, nicht
// verworfen (Prüfung vom 08.11.2026). angehalten: es steht ein ende da, auch wenn es sich nicht lesen lässt.
export type Stoppuhr = {
  start: string | null
  ende: string | null
  marken: Marke[]
  unlesbar: { roh: string; text: string; i: number }[]
  startUnlesbar: string | null
  endeUnlesbar: string | null
  angehalten: boolean
  // beendet: nach dem Anhalten als Ende der Reaktion markiert (Rückmeldung vom 13.11.2026: „ein Stopp Button, der dann das Ende
  // der Reaktion markiert … nachdem man anhalten geklickt hat“); gespeichert als beendet: true neben ende
  beendet: boolean
  anzahl: number // Einträge in der gespeicherten Liste marken, lesbar oder nicht
  startVorher: string | null // aufgezeichnete Uhrzeit, wenn Start oder Ende von Hand geändert sind
  endeVorher: string | null
}

const gueltig = (s: unknown): s is string => typeof s === 'string' && s.length <= 40 && Number.isFinite(Date.parse(s))
const da = (v: unknown) => v !== undefined && v !== null && v !== ''
const alsText = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))
// streng für Neues (Claudes Werkzeug): Datum, Uhrzeit und Zeitzone
export const MIT_ZEITZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

export function leseStoppuhr(v: unknown): Stoppuhr {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const roh = Array.isArray(o.marken) ? o.marken : []
  const marken: Marke[] = []
  const unlesbar: Stoppuhr['unlesbar'] = []
  roh.forEach((m, i) => {
    const x: Record<string, unknown> = m && typeof m === 'object' && !Array.isArray(m) ? (m as Record<string, unknown>) : { zeit: m }
    if (gueltig(x.zeit)) marken.push({ zeit: x.zeit, text: alsText(x.text), i, ...(gueltig(x.vorher) ? { vorher: x.vorher } : {}) })
    else unlesbar.push({ roh: alsText(x.zeit), text: alsText(x.text), i })
  })
  const start = gueltig(o.start) ? o.start : null
  const ende = start && gueltig(o.ende) ? o.ende : null
  return {
    start,
    ende,
    marken,
    unlesbar,
    startUnlesbar: da(o.start) && !start ? alsText(o.start) : null,
    endeUnlesbar: da(o.ende) && !gueltig(o.ende) ? alsText(o.ende) : null,
    angehalten: da(o.ende),
    beendet: o.beendet === true && da(o.ende),
    anzahl: roh.length,
    startVorher: start && gueltig(o.startVorher) ? o.startVorher : null,
    endeVorher: ende && gueltig(o.endeVorher) ? o.endeVorher : null
  }
}

// Uhrzeiten nachträglich ändern (Rückmeldung vom 13.11.2026: „Hier hab ich vergessen, den Timer zu beenden, die Zeit ist also
// falsch, wär cool wenn man das nachträglich anpassen könnte“). Beim ersten Ändern bleibt die aufgezeichnete Uhrzeit
// als vorher stehen, damit im Protokoll zu sehen ist, was nachgetragen wurde; wer genau auf sie zurückstellt, nimmt die
// Markierung wieder weg. Ende und ein Zeitstempel mit derselben Uhrzeit (Reaktionsende, angehalten) gehören zusammen
// und werden zusammen geändert, sonst stünde oben eine andere Zeit als in der Tabelle.

// Teile einer Uhrzeit in der Zeit dieses Rechners, wie Datums- und Zeitfelder sie brauchen
export function zeitTeile(zeit: string): { datum: string; uhrzeit: string } {
  const d = new Date(Date.parse(zeit))
  const z = (n: number) => String(n).padStart(2, '0')
  return { datum: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, uhrzeit: `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}` }
}

// Neue Uhrzeit aus einer alten, mit neuem Datum (JJJJ-MM-TT) und/oder neuer Uhrzeit (hh:mm oder hh:mm:ss); null, wenn
// sich etwas nicht lesen lässt oder es den Tag nicht gibt
export function neueZeit(alt: string, teile: { datum?: string; uhrzeit?: string }): string | null {
  const a = zeitTeile(alt)
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((teile.datum ?? a.datum).trim())
  const u = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec((teile.uhrzeit ?? a.uhrzeit).trim())
  if (!d || !u || !gueltig(alt)) return null
  const [j, mo, tag, h, mi, s] = [+d[1], +d[2], +d[3], +u[1], +u[2], u[3] ? +u[3] : 0]
  if (h > 23 || mi > 59 || s > 59) return null
  const x = new Date(j, mo - 1, tag, h, mi, s)
  if (x.getFullYear() !== j || x.getMonth() !== mo - 1 || x.getDate() !== tag) return null
  return zeitstempel(x)
}

type Teilpfad = (string | number)[]
export type ZeitSchritt = { art: 'setze'; pfad: Teilpfad; wert: unknown } | { art: 'entferne'; pfad: Teilpfad }

// Schritte, um die Uhrzeit von start, ende oder dem Zeitstempel an Stelle i (in der gespeicherten Liste) auf neu zu
// setzen; Pfade ab der Uhr. jetzt: für die Prüfung, dass eine laufende Uhr nicht in der Zukunft startet.
export function zeitAendern(v: unknown, ziel: 'start' | 'ende' | number, neu: string, jetzt = Date.now()): { schritte: ZeitSchritt[] } | { fehler: string } {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  if (!gueltig(neu)) return { fehler: 'Uhrzeit nicht lesbar' }
  const marken = Array.isArray(o.marken) ? o.marken : []
  const marke = (i: number) => (marken[i] && typeof marken[i] === 'object' ? (marken[i] as Record<string, unknown>) : {})
  const zahl = Date.parse(neu)
  const schritte: ZeitSchritt[] = []
  const setze = (zeitPfad: Teilpfad, vorherPfad: Teilpfad, alt: unknown, altVorher: unknown) => {
    if (alt === neu) return
    schritte.push({ art: 'setze', pfad: zeitPfad, wert: neu })
    const aufgezeichnet = gueltig(altVorher) ? altVorher : gueltig(alt) ? alt : null
    if (aufgezeichnet && Date.parse(aufgezeichnet) === zahl) {
      if (altVorher !== undefined) schritte.push({ art: 'entferne', pfad: vorherPfad })
    } else if (aufgezeichnet && aufgezeichnet !== altVorher) schritte.push({ art: 'setze', pfad: vorherPfad, wert: aufgezeichnet })
  }
  // Ende und die Zeitstempel mit genau dieser Uhrzeit
  const endeGruppe = () => {
    if (gueltig(o.start) && zahl < Date.parse(o.start)) return 'Das Ende liegt vor dem Start.'
    setze(['ende'], ['endeVorher'], o.ende, o.endeVorher)
    marken.forEach((_, i) => {
      if (marke(i).zeit === o.ende) setze(['marken', i, 'zeit'], ['marken', i, 'vorher'], marke(i).zeit, marke(i).vorher)
    })
    return null
  }
  if (ziel === 'start') {
    if (gueltig(o.ende) && zahl > Date.parse(o.ende)) return { fehler: 'Der Start liegt nach dem Ende.' }
    if (!o.ende && zahl > jetzt) return { fehler: 'Der Start liegt in der Zukunft.' }
    setze(['start'], ['startVorher'], o.start, o.startVorher)
  } else if (ziel === 'ende') {
    if (!gueltig(o.ende)) return { fehler: 'Die Uhr ist nicht angehalten.' }
    const f = endeGruppe()
    if (f) return { fehler: f }
  } else {
    const m = marke(ziel)
    if (!gueltig(m.zeit)) return { fehler: 'Uhrzeit nicht lesbar' }
    if (gueltig(o.ende) && m.zeit === o.ende) {
      const f = endeGruppe()
      if (f) return { fehler: f }
    } else setze(['marken', ziel, 'zeit'], ['marken', ziel, 'vorher'], m.zeit, m.vorher)
  }
  return { schritte }
}

// Uhrzeit mit Zeitzone, z. B. 2026-11-08T10:15:03+01:00
export function zeitstempel(d = new Date()): string {
  const z = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0')
  const versatz = -d.getTimezoneOffset()
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}${versatz >= 0 ? '+' : '-'}${z(versatz / 60)}:${z(versatz % 60)}`
}

// Millisekunden von a bis b (b als Zeitstempel oder Zeitpunkt in ms); null, wenn etwas fehlt
export function dauer(a: string | null, b: string | number | null): number | null {
  if (!a || b === null) return null
  const x = Date.parse(a)
  const y = typeof b === 'number' ? b : Date.parse(b)
  return Number.isFinite(x) && Number.isFinite(y) ? y - x : null
}

// Dauer als h:mm:ss (immer mit Stunden, damit die Spalte gleich lang bleibt); vor dem Start mit Minus
export function zeigeDauer(ms: number): string {
  const s = Math.floor(Math.abs(ms) / 1000)
  const z = (n: number) => String(n).padStart(2, '0')
  return `${ms < 0 ? '−' : ''}${Math.floor(s / 3600)}:${z(Math.floor((s % 3600) / 60))}:${z(s % 60)}`
}

// Uhrzeit eines Zeitstempels in der Zeit dieses Rechners; an einem anderen Tag als der Start mit Datum davor
export function zeigeUhrzeit(zeit: string, start?: string | null): string {
  const d = new Date(Date.parse(zeit))
  const z = (n: number) => String(n).padStart(2, '0')
  const uhr = `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`
  if (!start) return uhr
  const s = new Date(Date.parse(start))
  if (s.toDateString() === d.toDateString()) return uhr
  return sprache() === 'en' ? `${z(d.getMonth() + 1)}-${z(d.getDate())} ${uhr}` : `${z(d.getDate())}.${z(d.getMonth() + 1)}. ${uhr}`
}

// Datum eines Zeitstempels in der Zeit dieses Rechners, wie in den Einträgen des Nutzers (09.11.2026); für die eigene Spalte der
// Tabelle (Rückmeldung vom 09.11.2026: „eine Tabellenspalte mit Datum … für alle Zeitpunkte“)
export function zeigeDatum(zeit: string): string {
  const d = new Date(Date.parse(zeit))
  if (Number.isNaN(d.getTime())) return '–'
  const z = (n: number) => String(n).padStart(2, '0')
  // in der englischen Oberfläche wie die übrigen Daten dort: ISO
  return sprache() === 'en' ? `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` : `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}`
}
