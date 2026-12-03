// „Claude fragen …“ im Notizbuch (Rechtsklick auf eine Auswahl): die Frage mit einem Bild der Auswahl geht in das
// Gespräch dieser Seite im Claude-Fenster (16.11.2026; vorher ins allgemeine Gespräch, die Antwort als Blase auf der
// Seite). ClaudeChat schickt sie, das Claude-Fenster geht dafür auf und zeigt den Chat.
import type { ChatBild } from '../../shared/typen'

export const NB_FRAGE = 'laborbuch:nb-frage'
export type NbFrage = { name: string; text: string; bilder: ChatBild[] }

export function meldeNbFrage(f: NbFrage): void {
  window.dispatchEvent(new CustomEvent(NB_FRAGE, { detail: f }))
}
