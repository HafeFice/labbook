// Modellwahl im Chat wie in der Claude-App (Rückmeldung vom 09.11.2026: „genauso machen wie in Claude mit erweiterter
// Modellauswahl. Hinzufügen aber nur die neusten Fable Modelle und Opus 5, alles darunter ist nicht interessant“, dann
// „Fable 5.2 ist übrigens auch gerade rausgekommen, das bitte auch einfügen“). Opus, Sonnet und Haiku über die
// Kurznamen von Claude Code (bis 21.12.2026, siehe unten), Fable mit festen Kennungen: der Kurzname
// `fable` meinte am 09.11.2026 mit Claude Code 2.1.302 noch Fable 5.1, nach einem Update stünde sonst zweimal 5.2 da.
// Geprüft am 09.11.2026 mit je einer kurzen Anfrage: claude-fable-5-2 antwortet (Claude Code 2.1.302 meldet dazu
// „unrecognized_model“, nimmt sie aber), claude-fable-5 antwortet, claude-opus-5 steht in früheren Gesprächen.
import { istAelter, modellVersion } from './modellVersion.ts'

// Seit 19.11.2026 lernt die Liste neue Fable-Versionen selbst (Wunsch vom 19.11.2026: „Können wir diese Leiste auch so anpassen, dass sie immer updated, wenn Claude ein neues Modell rausbringt?“): sie nimmt die Kennungen, die in den
// Gesprächen von Claude Code auf diesem Rechner vorkommen (auch aus der Claude-App und dem Terminal,
// chatVerlauf.gesehenKennungen), dazu die bekannten.
// Seit 21.12.2026 (Wunsch: „Füge mal Opus 5.6 und Sonnet 5.6 zur Modellauswahl in der App hinzu“) gilt das auch für Opus
// und Sonnet, mit festen Kennungen statt der Kurznamen: ein Kurzname meint, was das installierte Claude Code dafür hält,
// und 2.1.345 kennt 5.6 noch nicht (`opus` blieb Opus 5.5). So steht in der Liste genau das, was auch antwortet. Vorn
// stehen das neueste Opus, die zwei neuesten Fable, das neueste Sonnet und Haiku (weiter der Kurzname), der Rest unter
// „Weitere Modelle“.
type Familie = 'opus' | 'fable' | 'sonnet'
const BEKANNT: Record<Familie, string[]> = {
  opus: ['claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5'],
  fable: ['claude-fable-5-2', 'claude-fable-5-1', 'claude-fable-5'],
  sonnet: ['claude-sonnet-5-6', 'claude-sonnet-5-5']
}
export const GELERNTE_FAMILIEN = Object.keys(BEKANNT)
// Kennung, die die App aus den Gesprächen lernt (ohne Datum am Ende)
export const lernbareKennung = (k: unknown): k is string => typeof k === 'string' && new RegExp(`^claude-(?:${GELERNTE_FAMILIEN.join('|')})-\\d{1,2}(-\\d{1,2})?$`).test(k)

export type ModellListe = { vorn: string[]; weitere: string[] }
export function modellListe(gesehen: string[] = []): ModellListe {
  const familie = (f: Familie): string[] => {
    const aelteste = BEKANNT[f][BEKANNT[f].length - 1]
    // je Version eine Kennung (claude-fable-5 und claude-fable-5-0 wären dieselbe), die bekannte zuerst; Älteres als die
    // bekannten (etwa Opus 4.8 aus einem alten Gespräch) kommt nicht dazu
    const je = new Map<string, string>()
    for (const k of [...BEKANNT[f], ...gesehen.filter((x) => lernbareKennung(x) && modellVersion(x)?.familie === f && !istAelter(x, aelteste))]) {
      const v = modellVersion(k)
      if (v && !je.has(v.version.join('.'))) je.set(v.version.join('.'), k)
    }
    return [...je.values()].sort((a, b) => (istAelter(a, b) ? 1 : istAelter(b, a) ? -1 : 0))
  }
  const opus = familie('opus')
  const fable = familie('fable')
  const sonnet = familie('sonnet')
  return { vorn: [opus[0], fable[0], fable[1], sonnet[0], 'haiku'], weitere: [...opus.slice(1), ...sonnet.slice(1), ...fable.slice(2)] }
}

// Wer vor dem 21.12.2026 „Opus“ oder „Sonnet“ gewählt hatte, hatte den Kurznamen gespeichert und damit 5.5. Dabei bleibt
// es, bis jemand 5.6 anklickt: ein Update der App wechselt niemandem das Modell.
const FRUEHER: Record<string, string> = { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5' }
export const festesModell = (m: string): string => FRUEHER[m] ?? m
// ohne eigene Wahl
export const STANDARD_MODELL = 'claude-opus-5-5'
export const MODELLE_VORN = modellListe().vorn
export const MODELLE_WEITERE = modellListe().weitere
export const MODELLE = [...MODELLE_VORN, ...MODELLE_WEITERE]
// erlaubt sind die Kurznamen und jede Kennung der Form claude-<familie>-<zahl>[-<zahl>] (auch eine neu gelernte)
export function gueltigesModell(m: unknown): m is string {
  return typeof m === 'string' && (['opus', 'sonnet', 'haiku'].includes(m) || /^claude-[a-z]+-\d+(-\d{1,2})?$/.test(m))
}
// Kurznamen, deren Nummer die App aus den Antworten von Claude Code abliest
export const KURZNAMEN = ['haiku']

const NAMEN: Record<string, string> = { opus: 'Opus', fable: 'Fable', sonnet: 'Sonnet', haiku: 'Haiku' }
// Version, die der Kurzname heute meint, für die Anzeige, solange Claude Code noch keine gemeldet hat
const HEUTE: Record<string, string> = { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-5-5' }

// Name mit Nummer: Kurzname mit der gemeldeten Kennung (opus + claude-opus-5-5 → Opus 5.5), feste Kennung aus sich
// selbst (claude-fable-5-2 → Fable 5.2); ohne Nummer nur der Name
export function modellName(wahl: string, kennung?: string): string {
  const fest = modellVersion(wahl)
  const familie = fest ? fest.familie : wahl
  const v = fest ?? [kennung, HEUTE[wahl]].map(modellVersion).find((x) => x?.familie === familie)
  const name = NAMEN[familie] ?? familie
  return v && v.familie === familie ? `${name} ${v.version[0]}${v.version[1] ? '.' + v.version[1] : ''}` : name
}
