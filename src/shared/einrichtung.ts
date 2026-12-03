// Einrichtung: Texte und Vorlagen ohne Dateizugriff (getestet in test/einrichtung.test.ts). Das Gerüst des
// Gedächtnisses folgt dem Aufbau, der am 25.10.2026 für alle Oberflächen festgelegt wurde: Anweisungen der Person,
// INDEX.md als kurzer Einstieg, je Projekt eine Startseite, Gemeinsam/ für Lehren über die Projekte hinaus.

export const WINGET_CLAUDE_CODE = 'winget install --id Anthropic.ClaudeCode --exact --source winget'
export const CLAUDE_APP_LADEN = 'https://claude.ai/download'
// Stufe der Einrichtung: steigt, wenn neue Schritte dazukommen; wer eine ältere durchlaufen hat, sieht sie einmal
// wieder (2 = Name, Claude-App mit Anschluss, Gedächtnis, Cowork)
export const EINRICHTUNG_STUFE = 2
// Farben für Projekte aus der Einrichtung, dieselben wie beim Anlegen in der Seitenleiste
export const PROJEKT_FARBEN = ['#1F6F78', '#2E7D32', '#B23A48', '#6B5B95', '#8D6E63', '#00838F']

export type GedaechtnisAntworten = {
  name: string
  gebiet: string // Arbeitsgebiet, z. B. "Doktorandin in der organischen Chemie"
  projekte: string[]
  sprache: 'Deutsch' | 'Englisch'
  wuensche: string // weitere Wünsche an Claude, eine Zeile je Wunsch
}

// Ordner eines Projekts im Gedächtnis: der Name, ohne Zeichen, die Windows in Ordnernamen nicht erlaubt
export function projektOrdner(name: string): string {
  const o = name
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  if (!o) return 'Projekt'
  return /^(laborbuch|gemeinsam|_werkzeuge)$/i.test(o) ? `${o}_Projekt` : o
}

export function projekteAusText(text: string): string[] {
  const gesehen = new Set<string>()
  const aus: string[] = []
  for (const roh of text.split(/[\n;,]/)) {
    const p = roh.replace(/^[\s\-–•*]+/, '').trim()
    if (!p || p.length > 40 || gesehen.has(p.toLowerCase())) continue
    gesehen.add(p.toLowerCase())
    aus.push(p)
  }
  return aus
}

const zeilen = (text: string) =>
  text
    .split(/\n/)
    .map((z) => z.replace(/^[\s\-–•*]+/, '').trim())
    .filter(Boolean)

export function anweisungenVorlage(a: GedaechtnisAntworten, seiten: Record<string, string>): string {
  const projekte = a.projekte.length
    ? a.projekte.map((p) => `- ${p}${seiten[p] ? ` (Startseite: \`${seiten[p]}\`)` : ''}`).join('\n')
    : '- Noch keine. Projekte entstehen in der Laborbuch-App; ihre Startseiten legt die Einrichtung an.'
  return [
    '# Anweisungen für Claude',
    '',
    `Diese Datei lesen der Chat der Laborbuch-App, Cowork (über den Laborbuch-Anschluss) und Claude Code zuerst. Sie gehört ${a.name}; Claude ändert sie nur, wenn ${a.name} das ausdrücklich will.`,
    '',
    '## Wer ich bin',
    '',
    `${a.name}${a.gebiet.trim() ? `, ${a.gebiet.trim()}` : ''}.`,
    '',
    '## Projekte',
    '',
    projekte,
    '',
    '## Wie Claude arbeiten soll',
    '',
    `- Antworten auf ${a.sprache}, in einfacher Sprache.`,
    '- Nie Daten löschen, überschreiben oder ändern, damit ein Ergebnis besser aussieht. Keine Quellen, DOIs oder Zahlen erfinden; Berechnetes klar von Gemessenem trennen.',
    '- Nichts nur scheinbar erledigen: Was nicht geht oder was die Daten nicht hergeben, offen sagen.',
    '- Unveröffentlichte Strukturen, Messdaten und Projektinhalte gehen an keinen externen Dienst.',
    ...zeilen(a.wuensche).map((w) => `- ${w}`),
    ''
  ].join('\n')
}

export function indexVorlage(datum: string, anweisung: string, projekte: { name: string; seite: string }[]): string {
  return [
    '# INDEX: Einstieg für Claude, egal an welcher Oberfläche',
    '',
    `Stand: ${datum} (angelegt von der Einrichtung der Laborbuch-App). Diese Datei ist der Einstieg ins Gedächtnis.`,
    'Sie bleibt kurz: sie sagt, wo etwas steht, nicht was drinsteht. Claude hält sie auf dem Stand, wenn Dateien dazukommen.',
    '',
    '## Zuerst lesen',
    '',
    `1. \`${anweisung}\`: wer ich bin und wie Claude arbeiten soll.`,
    '2. Zum Projekt des Eintrags seine Projektübersicht `PROJECT_STATE.md` (Tabelle unten). Alles Weitere nur, wenn die Frage es braucht.',
    '',
    '## Was wo liegt',
    '',
    '| Bereich | Ordner | maßgebliche Datei |',
    '|---|---|---|',
    '| Laborbuch: was wann gemacht wurde, mit Zahlen | `Laborbuch/` | ein Ordner je Eintrag (in der Laborbuch-App) |',
    ...projekte.map((p) => `| ${p.name} | \`${p.seite.split('/')[0]}/\` | \`${p.seite.split('/').slice(1).join('/')}\` |`),
    '| Gelerntes für alle Projekte | `Gemeinsam/` | `Methoden.md` |',
    '',
    '## Wie das Gedächtnis wächst',
    '',
    'Was Claude herausfindet (Ergebnis, Lehre, Entscheidung, offene Frage), trägt es mit Datum und Herkunft dort ein, wo es',
    'hingehört: eine Erkenntnis in die Datei ihres Themas, eine verdichtete Lehre nach `Gemeinsam/Methoden.md`, eine Aufgabe',
    'auf die Startseite des Projekts. Zahlen aus dem Laborbuch werden nicht abgeschrieben, sondern mit der Nummer des',
    'Eintrags in doppelten eckigen Klammern verwiesen.',
    ''
  ].join('\n')
}

export function projektVorlage(name: string, datum: string): string {
  return [
    `# ${name}: Projektübersicht`,
    '',
    `Stand: ${datum}. Projektübersicht im Gedächtnis; Claude liest sie nach INDEX.md. Kurz halten: Ziel, Stand, nächste Schritte, offene Fragen.`,
    'Details gehören in eigene Dateien in diesem Ordner; hier nur darauf verweisen.',
    '',
    '## Ziel',
    '',
    '## Stand',
    '',
    '## Nächste Schritte',
    '',
    '## Offene Fragen',
    ''
  ].join('\n')
}

export function methodenVorlage(beispielNr: string): string {
  return [
    '# Methoden und Lehren für alle Projekte',
    '',
    'Verdichtete Lehren aus dem Laborbuch, die über ein Projekt hinaus gelten. Jede mit Datum, Herkunft (gemessen,',
    `berechnet, vermutet oder entschieden) und Verweis auf den Eintrag, z. B. [[${beispielNr}]].`,
    ''
  ].join('\n')
}

// Eine Zeile für die Anweisungen eines Cowork-Projekts in der Claude-App: dort ist das Gedächtnis über den
// Laborbuch-Anschluss erreichbar
// englisch: in der englischen Oberfläche auch diese Zeile englisch (die Namen der Werkzeuge bleiben, wie sie sind)
export function coworkZeile(anweisung: string, englisch = false): string {
  return englisch
    ? `My memory lives in the Laborbuch connector. At the start, read ${anweisung} and INDEX.md with notiz_lesen and work by the rules there; before every subject-matter answer, search the lab book and the notes with gedaechtnis_suchen.`
    : `Mein Gedächtnis liegt im Laborbuch-Anschluss. Lies zu Beginn mit notiz_lesen ${anweisung} und INDEX.md und arbeite nach den Regeln dort; suche vor jeder fachlichen Antwort mit gedaechtnis_suchen im Laborbuch und in den Notizen.`
}

// Fassungen vergleichen (0.13.1 ist älter als 0.14.0); Unlesbares zählt als 0
// Ab dieser Fassung holt sich der Anschluss in der Claude-App den Kern aus der installierten App (src/anschluss/laden.ts);
// ein solcher Anschluss muss nach Updates nicht mehr erneuert werden, nur ein älterer
export const ANSCHLUSS_AKTUALISIERT_SICH_AB = '0.73.0'
export function anschlussVeraltet(installiert: string, mitgeliefert: string): boolean {
  return aelter(installiert, mitgeliefert) && aelter(installiert, ANSCHLUSS_AKTUALISIERT_SICH_AB)
}

export function aelter(a: string, b: string): boolean {
  const teile = (v: string) => v.split('.').map((x) => Number.parseInt(x, 10) || 0)
  const x = teile(a)
  const y = teile(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0)
  }
  return false
}

// gleicher Ordner, auch mit / statt \ und anderer Groß- und Kleinschreibung (Windows)
export function gleicherOrdner(a: string, b: string): boolean {
  const n = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return n(a) === n(b)
}

// Claude Code außerhalb der App (Terminal, Desktop-App) kennt das Gedächtnis über Verweise in ~/.claude/CLAUDE.md
// (Einrichtung von Hand, seit 27.10.2026 per Knopf). Der Block ist markiert, damit er erkannt und nie doppelt
// eingetragen wird; Pfade unter dem Benutzerordner als ~/…, sonst absolut, immer mit /.
export const CLAUDE_MD_ANFANG = '<!-- Laborbuch: Gedächtnis (von der Laborbuch-App eingetragen) -->'
export const CLAUDE_MD_ENDE = '<!-- Ende Laborbuch -->'

export function claudeMdPfad(datei: string, heim: string): string {
  const d = datei.replace(/\\/g, '/')
  const h = heim.replace(/\\/g, '/').replace(/\/+$/, '')
  return d.toLowerCase().startsWith(h.toLowerCase() + '/') ? '~' + d.slice(h.length) : d
}

export function claudeMdBlock(anweisung: string | null, index: string, heim: string): string {
  return [
    CLAUDE_MD_ANFANG,
    'Das gemeinsame Gedächtnis sind die Notizen im Laborbuch-Ordner (geteilt mit dem Laborbuch-Chat und Cowork). Fachliches dort eintragen, nicht im eingebauten Gedächtnis von Claude Code.',
    '',
    ...(anweisung ? [`@${claudeMdPfad(anweisung, heim)}`, ''] : []),
    `@${claudeMdPfad(index, heim)}`,
    CLAUDE_MD_ENDE
  ].join('\n')
}

// verbunden: der markierte Block steht drin oder ein Verweis auf genau diese INDEX.md (z. B. von Hand eingetragen)
export function claudeMdVerbunden(text: string, index: string, heim: string): boolean {
  if (text.includes(CLAUDE_MD_ANFANG)) return true
  const n = (p: string) => p.replace(/\\/g, '/').toLowerCase()
  const ziele = [n(claudeMdPfad(index, heim)), n(index)]
  return text.split(/\r?\n/).some((z) => {
    const m = /^\s*@(\S+)/.exec(z)
    return !!m && ziele.includes(n(m[1]))
  })
}

// den Block anhängen (nichts Vorhandenes ändern); mit derselben Zeilenart wie die Datei
export function claudeMdMitGedaechtnis(alt: string, block: string): string {
  const nl = alt.includes('\r\n') ? '\r\n' : '\n'
  const b = block.replace(/\n/g, nl)
  if (!alt.trim()) return b + nl
  return alt.replace(/\s*$/, '') + nl + nl + b + nl
}
