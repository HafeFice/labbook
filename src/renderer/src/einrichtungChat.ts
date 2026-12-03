// Einrichtung mit Claude (P11): die Einrichtung schaltet das Claude-Fenster rechts auf ihr eigenes Gespräch und wieder
// zurück. text: erster Satz, der nur in ein noch leeres Gespräch geht (ein begonnenes geht einfach weiter).
export const EINRICHTUNG_CHAT = 'laborbuch:einrichtung-chat'
export const EINRICHTUNG_KONTEXT = 'Einrichtung der Laborbuch-App: links sieht die Person die Einrichtung, rechts dieses Gespräch.'

export function meldeEinrichtungChat(an: boolean, text?: string): void {
  window.dispatchEvent(new CustomEvent(EINRICHTUNG_CHAT, { detail: { an, ...(text ? { text } : {}) } }))
}
