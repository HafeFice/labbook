// Antwortknöpfe im Chat (Einrichtung mit Claude, P11): Claude schreibt mögliche Antworten als [[antwort:Text]]; der Chat
// nimmt sie aus dem Text und zeigt sie unter der letzten Nachricht als Knöpfe, ein Klick schickt den Text. Höchstens
// vier, jede höchstens 120 Zeichen; doppelte nur einmal. Wiki-Verweise wie [[ST201]] bleiben, wie sie sind.
const MUSTER = /\[\[antwort:\s*([^\]\n]{1,120}?)\s*\]\]/gi

export function antwortenAus(text: string): { text: string; antworten: string[] } {
  const antworten: string[] = []
  const rest = text.replace(MUSTER, (_m, a: string) => {
    const x = a.trim()
    if (x && antworten.length < 4 && !antworten.some((y) => y.toLowerCase() === x.toLowerCase())) antworten.push(x)
    return ''
  })
  // Zeilen, die nur aus Knöpfen bestanden, fallen ganz weg
  return { text: antworten.length ? rest.replace(/[ \t]*\n(?:[ \t]*\n)+/g, '\n\n').replace(/\s+$/, '') : text, antworten }
}
