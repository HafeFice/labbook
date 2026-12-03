// Der Text einer Notiz unter dem Kopfbereich, aufgeteilt in Titelzeile (# ...), Vorspann und Abschnitte (## ...).
// „Beschreibung“ ist alles außer Titel und den festen Abschnitten, die eigene Bereiche in der App haben. Beim
// Ersetzen bleiben die festen Abschnitte, wo sie sind; die Beschreibung kommt an die Stelle ihres ersten Teils.

// Abschnitte mit eigenem Bereich in der App (Kleinschreibung)
export const FESTE_ABSCHNITTE = ['ansatz', 'analytik', 'daten', 'claude', 'dateien']

type Block = { art: 'titel' | 'vorspann' | 'abschnitt'; name: string; zeilen: string[] }

function zerlege(text: string): Block[] {
  const bloecke: Block[] = []
  let aktuell: Block = { art: 'vorspann', name: '', zeilen: [] }
  let imCode = false
  let titelGesehen = false
  for (const z of text.split('\n')) {
    if (/^```/.test(z)) imCode = !imCode
    const ueberschrift = !imCode ? /^##\s+(.+?)\s*$/.exec(z) : null
    if (ueberschrift) {
      bloecke.push(aktuell)
      aktuell = { art: 'abschnitt', name: ueberschrift[1].toLowerCase(), zeilen: [z] }
    } else if (!imCode && !titelGesehen && aktuell.art === 'vorspann' && /^#\s+/.test(z) && aktuell.zeilen.every((x) => !x.trim())) {
      // die erste Überschrift wiederholt nur den Kopf und gehört nicht zur Beschreibung
      titelGesehen = true
      bloecke.push(aktuell, { art: 'titel', name: '', zeilen: [z] })
      aktuell = { art: 'vorspann', name: '', zeilen: [] }
    } else {
      aktuell.zeilen.push(z)
    }
  }
  bloecke.push(aktuell)
  return bloecke
}

function istBeschreibung(b: Block): boolean {
  if (b.art === 'vorspann') return b.zeilen.some((z) => z.trim())
  return b.art === 'abschnitt' && !FESTE_ABSCHNITTE.includes(b.name)
}

function ohneLeerzeilenAussen(zeilen: string[]): string[] {
  let a = 0
  let e = zeilen.length
  while (a < e && !zeilen[a].trim()) a++
  while (e > a && !zeilen[e - 1].trim()) e--
  return zeilen.slice(a, e)
}

// Überschriften aus den alten Vorlagen (App und Obsidian-Modul); ohne Inhalt gehören sie nicht zur Beschreibung, die
// leer bleiben soll. Beim nächsten Speichern der Beschreibung fallen sie weg.
const VORLAGE = ['durchführung', 'ergebnis', 'beobachtungen']

function leereVorlage(b: Block): boolean {
  return b.art === 'abschnitt' && VORLAGE.includes(b.name) && b.zeilen.slice(1).every((z) => !z.trim())
}

// Text der Beschreibung, wie er im Eingabefeld steht (Zeilenenden \n, ohne Leerzeilen am Anfang und Ende)
export function beschreibungAus(text: string): string {
  const zeilen = zerlege(text.replace(/\r\n/g, '\n'))
    .filter((b) => istBeschreibung(b) && !leereVorlage(b))
    .flatMap((b) => [...ohneLeerzeilenAussen(b.zeilen), ''])
  return ohneLeerzeilenAussen(zeilen).join('\n')
}

export function gleicheBeschreibung(a: string, b: string): boolean {
  return a.replace(/\r\n/g, '\n').trim() === b.replace(/\r\n/g, '\n').trim()
}

// Ersetzt die Beschreibung; Titel und feste Abschnitte bleiben Zeichen für Zeichen erhalten
export function ersetzeBeschreibung(text: string, neu: string): string {
  const crlf = text.includes('\r\n')
  const bloecke = zerlege(text.replace(/\r\n/g, '\n'))
  const neuZeilen = ohneLeerzeilenAussen(neu.replace(/\r\n/g, '\n').split('\n'))
  // Platz der neuen Beschreibung: ihr erster bisheriger Teil, sonst vor dem ersten der festen Bereiche Analytik,
  // Daten, Claude oder Dateien, sonst am Ende
  let platz = bloecke.findIndex(istBeschreibung)
  if (platz < 0) platz = bloecke.findIndex((b) => b.art === 'abschnitt' && b.name !== 'ansatz')
  if (platz < 0) platz = bloecke.length
  const aus: string[][] = []
  bloecke.forEach((b, i) => {
    if (i === platz && neuZeilen.length) aus.push(['', ...neuZeilen, ''])
    if (!istBeschreibung(b)) aus.push(b.zeilen)
  })
  if (platz === bloecke.length && neuZeilen.length) aus.push(['', ...neuZeilen, ''])
  // zwischen zwei Blöcken genau eine Leerzeile, wo die Beschreibung angrenzt
  const zeilen: string[] = []
  for (const teil of aus) {
    if (teil[0] === '' && zeilen.length && !zeilen[zeilen.length - 1].trim()) {
      while (zeilen.length && !zeilen[zeilen.length - 1].trim()) zeilen.pop()
    }
    zeilen.push(...teil)
  }
  const ergebnis = zeilen.join('\n')
  return crlf ? ergebnis.replace(/\n/g, '\r\n') : ergebnis
}
