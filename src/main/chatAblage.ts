// Gespräche mit Claude je Eintrag, in der Nextcloud: Laborbuch\Eingang\Claude\<Eintrag>.jsonl (das allgemeine Gespräch
// in _allgemein.jsonl). Dieselbe Datei schreibt auch die Antwort auf Fragen vom Handy (handyClaude.ts), und das Handy
// liest sie; so ist es ein Gespräch an Desktop, Laptop und Handy. Je Zeile eine Nachricht; es wird nur angehängt, nie
// neu geschrieben, damit zwei Apps sich nichts überschreiben. „Neues Gespräch“ ist eine Zeile mit neu: true; was davor
// steht, bleibt als früheres Gespräch lesbar.
// Claude Code selbst speichert seine Sitzungen nur auf dem Rechner, auf dem sie liefen. Welche Sitzung zu welchem
// Gespräch gehört und bis wohin sie das Gespräch kennt, merkt sich deshalb jeder Rechner selbst (chat.ts); was
// inzwischen anderswo dazukam, bekommt Claude mit der nächsten Nachricht als Vorgeschichte (nachholen, verlaufText).
import { appendFileSync, mkdirSync, promises as fsp, readdirSync, readFileSync } from 'node:fs'
import { istPerson } from '../shared/person.ts'
import { join } from 'node:path'
import { ALLGEMEIN, basisVon, gueltigerSchluessel, reiterNr, reiterSchluessel } from '../shared/chatSchluessel.ts'
import type { ChatBlock, ChatNachricht } from '../shared/typen'

export { ALLGEMEIN, basisVon, gueltigerSchluessel, reiterNr, reiterSchluessel }

export type AblageZeile = {
  id: string
  // die Person, die das Laborbuch führt: 'person', in Gesprächen bis 0.91.2 'basti' (wird weiter gelesen, istPerson)
  von: 'person' | 'basti' | 'claude' | 'app'
  zeit: string
  text: string
  quelle?: 'desktop' | 'handy' // fehlt bei älteren Zeilen vom Handy
  rechner?: string
  sitzung?: string // Sitzung von Claude Code, aus der die Zeile stammt (nur Desktop)
  bloecke?: ChatBlock[] // Antwort am Desktop mit Werkzeugen; text ist dann nur der Text daraus
  bilder?: number
  bildDateien?: string[] // Bilder, die der Nutzer mitgeschickt hat, als Pfad im Vault (seit 03.11.2026; vom Handy nur die Zahl)
  neu?: boolean // hier beginnt ein neues Gespräch
  // „Neu formulieren“ nach einer Sperre (Wunsch vom 07.12.2026): diese Frage tritt an die Stelle der Frage mit dieser ID;
  // die alte Frage und alles danach bleiben in der Datei, im Gespräch stehen sie nicht mehr (ohneErsetzte)
  ersetzt?: string
}

export const NEUES_GESPRAECH = 'Neues Gespräch'

export function ablageOrdner(vault: string): string {
  return join(vault, 'Laborbuch', 'Eingang', 'Claude')
}

export function ablageDatei(vault: string, schluessel: string): string {
  if (!gueltigerSchluessel(schluessel)) throw new Error(`Ungültiges Gespräch: ${String(schluessel)}`)
  return join(ablageOrdner(vault), `${schluessel}.jsonl`)
}

// alle Reiter eines Eintrags mit Ablage (1 immer), aufsteigend; liste: Dateinamen im Ordner (für die Tests)
export function reiterVon(vault: string, basis: string, liste?: string[]): number[] {
  let namen: string[] = []
  try {
    namen = liste ?? readdirSync(ablageOrdner(vault))
  } catch {
    /* noch keine Ablage */
  }
  const nrn = new Set([1])
  for (const n of namen) {
    if (!n.endsWith('.jsonl')) continue
    const k = n.slice(0, -6)
    if (gueltigerSchluessel(k) && basisVon(k) === basis) nrn.add(reiterNr(k))
  }
  return [...nrn].sort((a, b) => a - b)
}

export function leseZeilen(text: string): AblageZeile[] {
  const aus: AblageZeile[] = []
  for (const z of text.split(/\r?\n/)) {
    if (!z.trim()) continue
    try {
      const d = JSON.parse(z) as AblageZeile
      if (d && typeof d.id === 'string' && typeof d.text === 'string' && (istPerson(d.von) || d.von === 'claude' || d.von === 'app')) aus.push(d)
    } catch {
      /* halbe Zeile (wird gerade geschrieben) oder kaputt */
    }
  }
  return aus
}

export function leseAblage(vault: string, schluessel: string): AblageZeile[] {
  try {
    return leseZeilen(readFileSync(ablageDatei(vault, schluessel), 'utf8'))
  } catch {
    return []
  }
}

// eine Zeile anhängen (in einem Zug ans Ende; überschreibt nie, was eine andere App gleichzeitig angehängt hat)
export async function haengeAn(vault: string, schluessel: string, zeile: AblageZeile): Promise<void> {
  await fsp.mkdir(ablageOrdner(vault), { recursive: true })
  await fsp.appendFile(ablageDatei(vault, schluessel), JSON.stringify(zeile) + '\n', 'utf8')
}

// dasselbe sofort, für den Fall, dass die App gleich danach endet (abgebrochener Zug, chat.ts beendeProzess)
export function haengeAnSofort(vault: string, schluessel: string, zeile: AblageZeile): void {
  mkdirSync(ablageOrdner(vault), { recursive: true })
  appendFileSync(ablageDatei(vault, schluessel), JSON.stringify(zeile) + '\n', 'utf8')
}

// Gespräche einer Datei, getrennt an den Zeilen mit neu: true; start ist die ID dieser Zeile ('' beim ersten)
export type Abschnitt = { start: string; zeilen: AblageZeile[] }
export function abschnitte(zeilen: AblageZeile[]): Abschnitt[] {
  const aus: Abschnitt[] = [{ start: '', zeilen: [] }]
  for (const z of zeilen) {
    if (z.neu) aus.push({ start: z.id, zeilen: [] })
    else aus[aus.length - 1].zeilen.push(z)
  }
  return aus.map((a) => ({ ...a, zeilen: ohneErsetzte(a.zeilen) }))
}

// Eine neu formulierte Frage (ersetzt) nimmt die alte Frage und alles danach aus dem Gespräch
export function ohneErsetzte(zeilen: AblageZeile[]): AblageZeile[] {
  const aus: AblageZeile[] = []
  for (const z of zeilen) {
    const i = z.ersetzt ? aus.findIndex((x) => x.id === z.ersetzt) : -1
    if (i >= 0) aus.length = i
    aus.push(z)
  }
  return aus
}

export function aktuell(zeilen: AblageZeile[]): Abschnitt {
  const a = abschnitte(zeilen)
  return a[a.length - 1]
}

// Zeilen als Chat; eine Meldung der App (z. B. Abbruch) steht kursiv bei Claude
export function alsNachrichten(zeilen: AblageZeile[]): ChatNachricht[] {
  return zeilen.map((z): ChatNachricht => {
    if (istPerson(z.von)) return { id: z.id, rolle: 'du', bloecke: z.text ? [{ art: 'text', text: z.text }] : [], bilder: z.bilder, ...(z.bildDateien?.length ? { bildDateien: z.bildDateien } : {}), ...(z.quelle === 'handy' || !z.quelle ? { quelle: 'handy' } : {}) }
    if (z.von === 'claude') return { id: z.id, rolle: 'claude', bloecke: z.bloecke?.length ? z.bloecke : [{ art: 'text', text: z.text }] }
    return { id: z.id, rolle: 'claude', bloecke: [{ art: 'text', text: `*${z.text}*` }] }
  })
}

// Was diese Sitzung noch nicht kennt: im laufenden Gespräch die Zeilen nach „gesehen“, ohne die eigenen (gleiche
// Sitzung). Ist „gesehen“ dort nicht zu finden (neues Gespräch seitdem), alles im laufenden Gespräch.
export function nachholen(zeilen: AblageZeile[], gesehen: string | null, eigeneSitzung: string | null): AblageZeile[] {
  const a = aktuell(zeilen).zeilen
  const i = gesehen ? a.findIndex((z) => z.id === gesehen) : -1
  return a.slice(i + 1).filter((z) => !(eigeneSitzung && z.sitzung === eigeneSitzung))
}

function zeitKurz(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${zwei(d.getHours())}:${zwei(d.getMinutes())}`
}

// Vorgeschichte für Claude, die jüngsten Zeilen zuerst behalten, höchstens max Zeichen
export function verlaufText(zeilen: AblageZeile[], max = 20000, person = '[Name]'): string {
  const teile: string[] = []
  let laenge = 0
  for (const z of [...zeilen].reverse()) {
    // nur Arbeitsschritte ohne Text (vor einem Nachtrag): nichts zu erzählen
    if (!z.text.trim() && !z.bilder) continue
    const wo = z.quelle === 'desktop' ? (z.rechner ? `am Rechner ${z.rechner}` : 'am Rechner') : 'am Handy'
    const wer = istPerson(z.von) ? `${person} (${wo})` : z.von === 'claude' ? 'Claude' : 'Laborbuch-App'
    const zeile = `[${zeitKurz(z.zeit)}] ${wer}: ${z.text.trim()}${z.bilder ? ` (${z.bilder} Bild${z.bilder > 1 ? 'er' : ''})` : ''}`
    if (laenge + zeile.length > max) {
      teile.push('[… ältere Nachrichten weggelassen]')
      break
    }
    teile.push(zeile)
    laenge += zeile.length + 1
  }
  return teile.reverse().join('\n')
}

function kuerze(t: string, n: number): string {
  return t.length > n ? t.slice(0, n) + ' …' : t
}

// Werkzeugaufrufe für die Ablage: lange Texte kürzen, damit die Datei klein bleibt
export function kuerzeBloecke(bloecke: ChatBlock[]): ChatBlock[] {
  const knapp = (v: unknown, tiefe = 0): unknown => {
    if (typeof v === 'string') return kuerze(v, 500)
    if (Array.isArray(v)) return tiefe > 4 ? [] : v.slice(0, 50).map((x) => knapp(x, tiefe + 1))
    if (v && typeof v === 'object') return tiefe > 4 ? {} : Object.fromEntries(Object.entries(v).slice(0, 50).map(([k, x]) => [k, knapp(x, tiefe + 1)]))
    return v
  }
  return bloecke.map((b) => (b.art === 'werkzeug' ? { ...b, eingabe: knapp(b.eingabe), ...(b.ergebnis !== undefined ? { ergebnis: kuerze(b.ergebnis, 1500) } : {}) } : b))
}

// Titel eines Gesprächs: die erste Frage
export function titelVon(zeilen: AblageZeile[]): string {
  const erste = zeilen.find((z) => istPerson(z.von) && z.text.trim())
  return erste ? kuerze(erste.text.replace(/\s+/g, ' ').trim(), 80) : ''
}
