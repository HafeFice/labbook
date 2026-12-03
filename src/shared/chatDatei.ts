// Dateinamen und Pfade in Claudes Antworten (als Code gesetzt, z. B. `Dateien/Spektrum.png`) erkennen; sie werden im
// Chat anklickbar, wenn es die Datei gibt (Wunsch vom 18.11.2026). Hier nur die Vorauswahl ohne Dateisystem; ob es die
// Datei gibt und wo, entscheidet der Hauptprozess (main/chatDatei.ts).

// bekannte Endungen von Dateien im Laborbuch und in den Rohdaten (.d: Agilent-Ordner)
const ENDUNG = /\.(png|jpe?g|gif|webp|bmp|svg|tiff?|pdf|md|txt|csv|tsv|json|xlsx?|docx?|pptx?|cdx|cdxml|mol|sdf|ket|rxn|jdx|dx|mnova|opju?|zip|raw|d|mzml|mzxml|log|inp|out|xyz)$/i

export function siehtAusWieDatei(text: string): boolean {
  const x = text.trim()
  if (!x || x.length > 300 || /[\n\r\t<>|"*?]/.test(x) || /^[a-z][a-z+.-]*:\/\//i.test(x)) return false
  if (ENDUNG.test(x)) return true
  // Ordnerpfad ohne Endung: mindestens ein Trenner zwischen zwei Namen, keine Rechenzeichen wie in „H2O/EA“ (zu kurz)
  const ohneLaufwerk = x.replace(/^[A-Za-z]:[\\/]/, '')
  const teile = ohneLaufwerk.split(/[\\/]/).filter(Boolean)
  if (/^[A-Za-z]:[\\/]/.test(x)) return teile.length >= 1 && teile.every((t) => t.trim() === t)
  return teile.length >= 2 && teile.every((t) => t.trim() === t && t.length >= 2) && teile.some((t) => t.length >= 6)
}
