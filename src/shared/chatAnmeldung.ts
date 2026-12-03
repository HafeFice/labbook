// Claude Code ohne Anmeldung antwortet nicht mit einem Fehler, sondern mit einer eigenen „Antwort“ (Modell
// „<synthetic>“): „Not logged in · Please run /login“. Im Chat der App stand diese Zeile roh da; /login gibt es dort
// nicht (zweite Nutzerin, 03.11.2026; Vorschlag zum Onboarding vom 16.11.2026). Erkannt wird nur diese eigene Antwort von
// Claude Code, nie ein Text, den Claude selbst schreibt.
// Seit 23.11.2026 auch „Failed to authenticate: OAuth session expired and could not be refreshed“ (Claude Code mit
// error: authentication_failed, wenn die Anmeldung abgelaufen ist und sich nicht erneuern ließ); vorher stand die
// Zeile roh im Chat (Rückmeldung vom 23.11.2026: „Was soll das bedeuten?“).
export function anmeldungFehlt(modell: unknown, text: string): boolean {
  return modell === '<synthetic>' && /not logged in|please run \/login|oauth token has expired|oauth session expired|failed to authenticate|could not be refreshed|invalid api key/i.test(text)
}
