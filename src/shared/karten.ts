// Karten von Claude unter ## Claude: Überschrift ###, darunter kursiv Art, Datum und Herkunft (Datenformat,
// "Der Text unter den Feldern"). Eine Literaturkarte nennt eine echte Quelle mit DOI oder sagt ausdrücklich, dass
// die Quelle fehlt.

export const KARTEN_ARTEN = ['Auswertung', 'Rechnung', 'Literatur', 'Bild', 'Vorschlag', 'Frage']

export type Karte = { titel: string; art: string; datum: string; herkunft: string; text: string }

// Fehler als Text oder null
export function pruefeKarte(k: Karte): string | null {
  if (!k.titel.trim() || k.titel.length > 120 || /[\r\n]/.test(k.titel)) return 'Der Titel fehlt, ist länger als 120 Zeichen oder hat einen Zeilenumbruch.'
  if (!KARTEN_ARTEN.includes(k.art)) return `Art muss eine von ${KARTEN_ARTEN.join(', ')} sein.`
  if (!k.herkunft.trim() || /[\r\n]/.test(k.herkunft)) return 'Die Herkunft fehlt (z. B. "berechnet aus der Einwaage") oder hat einen Zeilenumbruch.'
  if (!k.text.trim() || k.text.length > 20000) return 'Der Text fehlt oder ist länger als 20000 Zeichen.'
  if (/^#{1,3}\s/m.test(k.text)) return 'Im Text keine Überschriften mit #, ## oder ###; die Karte hat schon ihre Überschrift.'
  // dass die Quelle fehlt, darf auch in der Herkunft und in anderer Wortfolge stehen („Zu beidem fehlt eine Quelle“,
  // „keine DOI gefunden“); bis 19.11.2026 nur „Quelle fehlt“ im Text, das kostete Fehlversuche (Auswertung der Chats)
  const fehltQuelle = /quelle fehlt|fehlt (eine|die) quelle|keine (quelle|doi)|ohne (quelle|doi)/i
  if (k.art === 'Literatur' && !/10\.\d{4,9}\/\S+/.test(k.text) && !fehltQuelle.test(k.text) && !fehltQuelle.test(k.herkunft)) {
    return 'Eine Literaturkarte braucht im Text eine echte Quelle mit DOI (10.xxxx/...) oder ausdrücklich den Satz „Die Quelle fehlt“ (im Text oder in der Herkunft).'
  }
  return null
}

function datumDe(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso
}

export function karteText(k: Karte): string {
  return `### ${k.titel.trim()}\n*${k.art} · ${datumDe(k.datum)} · ${k.herkunft.trim()}*\n\n${k.text.trim()}\n`
}

// Eine Karte als überholt kennzeichnen (seit 11.11.2026, Auswertung der Gespräche im Chat der App: Karten ließen sich
// nicht berichtigen, die falsche Aussage blieb ohne Hinweis stehen): unter Überschrift und Kopfzeile kommt der Vermerk
// als eigener, fetter Absatz, der alte Wortlaut bleibt. titel wörtlich; gibt es mehrere, ist die letzte gemeint.
// Ergebnis: neuer Text, 'fehlt' (keine solche Karte) oder 'schon' (trägt schon einen Vermerk).
export const UEBERHOLT = '**Überholt'
export function markiereKarte(notiz: string, titel: string, vermerk: string): string | 'fehlt' | 'schon' {
  const eol = notiz.includes('\r\n') ? '\r\n' : '\n'
  const zeilen = notiz.split(/\r?\n/)
  const kopfEnde = zeilen[0] === '---' ? zeilen.indexOf('---', 1) : -1
  let imCode = false
  let inClaude = false
  let fund = -1
  for (let i = kopfEnde + 1; i < zeilen.length; i++) {
    if (/^(```|~~~)/.test(zeilen[i])) imCode = !imCode
    if (imCode) continue
    if (/^##\s/.test(zeilen[i])) inClaude = /^##\s+Claude\s*$/i.test(zeilen[i])
    else if (inClaude && /^###\s/.test(zeilen[i]) && zeilen[i].replace(/^###\s+/, '').trim() === titel.trim()) fund = i
  }
  if (fund < 0) return 'fehlt'
  let bei = fund + 1
  if (/^\*.*\*\s*$/.test(zeilen[bei] ?? '')) bei++
  while (bei < zeilen.length && zeilen[bei].trim() === '') bei++
  if ((zeilen[bei] ?? '').startsWith(UEBERHOLT)) return 'schon'
  const neu = [...zeilen.slice(0, bei), vermerk, '', ...zeilen.slice(bei)]
  // zwischen Kopfzeile und Vermerk genau eine Leerzeile
  if (neu[bei - 1].trim() !== '') neu.splice(bei, 0, '')
  return neu.join(eol)
}

// Karte ans Ende von ## Claude; fehlt der Abschnitt, kommt er vor ## Dateien oder ans Ende. Überschriften in
// Codeblöcken zählen nicht. Zeilenenden der Notiz bleiben, wie sie sind.
export function fuegeKarteEin(notiz: string, karte: string): string {
  const eol = notiz.includes('\r\n') ? '\r\n' : '\n'
  const zeilen = notiz.split(/\r?\n/)
  const block = karte.replace(/\n+$/, '').split('\n')
  let imCode = false
  let claude = -1
  let dateien = -1
  let ende = -1
  const kopfEnde = zeilen[0] === '---' ? zeilen.indexOf('---', 1) : -1
  for (let i = kopfEnde + 1; i < zeilen.length; i++) {
    if (/^(```|~~~)/.test(zeilen[i])) imCode = !imCode
    if (imCode || !/^##\s/.test(zeilen[i])) continue
    if (claude >= 0 && ende < 0) ende = i
    if (/^##\s+Claude\s*$/i.test(zeilen[i])) claude = i
    if (/^##\s+Dateien\s*$/i.test(zeilen[i])) dateien = i
  }
  const einfuegen = (bei: number, neu: string[]) => {
    let davor = bei
    while (davor > 0 && zeilen[davor - 1].trim() === '') davor--
    const nachher = zeilen.slice(bei)
    const text = [...zeilen.slice(0, davor), '', ...neu, ...(nachher.some((z) => z.trim()) ? [''] : []), ...nachher].join(eol)
    return text.endsWith(eol) ? text : text + eol
  }
  if (claude >= 0) return einfuegen(ende >= 0 ? ende : zeilen.length, block)
  return einfuegen(dateien >= 0 ? dateien : zeilen.length, ['## Claude', '', ...block])
}
