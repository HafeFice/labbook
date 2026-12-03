// Modellwahl im Chat wie in der Claude-App (Rückmeldung vom 09.11.2026: „genauso machen wie in Claude mit erweiterter
// Modellauswahl. Hinzufügen aber nur die neusten Fable Modelle und Opus 5, alles darunter ist nicht interessant“, dann
// „Fable 5.2 ist übrigens auch gerade rausgekommen, das bitte auch einfügen“). Opus, Sonnet und Haiku über die
// Kurznamen von Claude Code (immer das neueste der Familie, `--model opus`), Fable mit festen Kennungen: der Kurzname
// `fable` meinte am 09.11.2026 mit Claude Code 2.1.302 noch Fable 5.1, nach einem Update stünde sonst zweimal 5.2 da.
// Geprüft am 09.11.2026 mit je einer kurzen Anfrage: claude-fable-5-2 antwortet (Claude Code 2.1.302 meldet dazu
// „unrecognized_model“, nimmt sie aber), claude-fable-5 antwortet, claude-opus-5 steht in früheren Gesprächen.
import { istAelter, modellVersion } from './modellVersion.ts'

// Seit 19.11.2026 lernt die Liste neue Fable-Versionen selbst (Wunsch vom 19.11.2026: „Können wir diese Leiste auch so anpassen, dass sie immer updated, wenn Claude ein neues Modell rausbringt?“): Opus, Sonnet und Haiku folgen über die
// Kurznamen ohnehin dem neuesten Modell; für Fable nimmt die App die Kennungen, die in den Gesprächen von Claude Code
// auf diesem Rechner vorkommen (auch aus der Claude-App und dem Terminal, chatVerlauf.gesehenKennungen), dazu die
// bekannten. Vorn stehen die zwei neuesten Fable, die älteren rutschen unter „Weitere Modelle“.
const FABLE_BEKANNT = ['claude-fable-5-2', 'claude-fable-5-1', 'claude-fable-5']
export type ModellListe = { vorn: string[]; weitere: string[] }
export function modellListe(fableGesehen: string[] = []): ModellListe {
  const neu = fableGesehen.filter((k) => /^claude-fable-\d+(-\d{1,2})?$/.test(k))
  // je Version eine Kennung (claude-fable-5 und claude-fable-5-0 wären dieselbe), die bekannte zuerst
  const je = new Map<string, string>()
  for (const k of [...FABLE_BEKANNT, ...neu]) {
    const v = modellVersion(k)
    if (v && !je.has(v.version.join('.'))) je.set(v.version.join('.'), k)
  }
  const fable = [...je.values()].sort((a, b) => (istAelter(a, b) ? 1 : istAelter(b, a) ? -1 : 0))
  return { vorn: ['opus', fable[0], fable[1], 'sonnet', 'haiku'], weitere: ['claude-opus-5', ...fable.slice(2)] }
}
export const MODELLE_VORN = modellListe().vorn
export const MODELLE_WEITERE = modellListe().weitere
export const MODELLE = [...MODELLE_VORN, ...MODELLE_WEITERE]
// erlaubt sind die Kurznamen und jede Kennung der Form claude-<familie>-<zahl>[-<zahl>] (auch eine neu gelernte)
export function gueltigesModell(m: unknown): m is string {
  return typeof m === 'string' && (['opus', 'sonnet', 'haiku'].includes(m) || /^claude-[a-z]+-\d+(-\d{1,2})?$/.test(m))
}
// Kurznamen, deren Nummer die App aus den Antworten von Claude Code abliest
export const KURZNAMEN = ['opus', 'sonnet', 'haiku']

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
