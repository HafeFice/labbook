// Gemeinsames Gedächtnis (Wunsch vom 25.10.2026): Claude merkt sich, was es lernt, in Notizen unter
// Nextcloud\Claude, damit Laborbuch-Chat, Cowork und Claude Code dasselbe Gedächtnis haben. Hier nur die
// Textarbeit, ohne Dateien: einen Block ans Ende eines Abschnitts setzen und im Eintrag auf eine Notiz verweisen.

type Ueberschrift = { zeile: number; ebene: number; text: string }

function ueberschriften(zeilen: string[]): Ueberschrift[] {
  const aus: Ueberschrift[] = []
  let imCode = false
  const kopfEnde = zeilen[0] === '---' ? zeilen.indexOf('---', 1) : -1
  for (let i = kopfEnde + 1; i < zeilen.length; i++) {
    if (/^(```|~~~)/.test(zeilen[i])) imCode = !imCode
    const m = imCode ? null : /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(zeilen[i])
    if (m) aus.push({ zeile: i, ebene: m[1].length, text: m[2] })
  }
  return aus
}

// zeilen bei Stelle bei einfügen, mit genau einer Leerzeile davor und (wenn danach noch etwas kommt) danach
function setzeEin(zeilen: string[], bei: number, block: string[], eol: string): string {
  let davor = bei
  while (davor > 0 && zeilen[davor - 1].trim() === '') davor--
  const nachher = zeilen.slice(bei)
  const anfang = zeilen.slice(0, davor)
  const text = [...anfang, ...(anfang.length ? [''] : []), ...block, ...(nachher.some((z) => z.trim()) ? [''] : []), ...nachher].join(eol)
  return text.endsWith(eol) ? text : text + eol
}

// Block ans Ende eines Abschnitts (Überschrift wörtlich, Groß- und Kleinschreibung egal) oder ans Ende der Notiz.
// Der Abschnitt endet vor der nächsten Überschrift gleicher oder höherer Ebene.
export function haengeAnAbschnitt(notiz: string, block: string, abschnitt?: string): string | { fehler: string } {
  const eol = notiz.includes('\r\n') ? '\r\n' : '\n'
  const zeilen = notiz.replace(/(\r?\n)+$/, '').split(/\r?\n/)
  const neu = block.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n')
  if (!abschnitt?.trim()) return setzeEin(zeilen, zeilen.length, neu, eol)
  const alle = ueberschriften(zeilen)
  const gesucht = abschnitt.replace(/^#+\s*/, '').trim().toLowerCase()
  const k = alle.findIndex((u) => u.text.toLowerCase() === gesucht)
  if (k < 0) {
    const da = alle.map((u) => `${'#'.repeat(u.ebene)} ${u.text}`).slice(0, 40)
    return { fehler: `Den Abschnitt "${abschnitt}" gibt es dort nicht. Vorhanden: ${da.join(' | ') || 'keine Überschriften'}` }
  }
  const naechste = alle.slice(k + 1).find((u) => u.ebene <= alle[k].ebene)
  return setzeEin(zeilen, naechste ? naechste.zeile : zeilen.length, neu, eol)
}

// Verweis im Eintrag auf eine Notiz des Gedächtnisses: unter ## Claude eine Zeile "Im Gedächtnis: [[…|…]], …".
// Steht der Verweis schon irgendwo im Eintrag, bleibt alles, wie es ist.
export function verweisEinfuegen(notiz: string, ziel: string, anzeige: string): string {
  if (notiz.includes(`[[${ziel}|`) || notiz.includes(`[[${ziel}]]`)) return notiz
  const eol = notiz.includes('\r\n') ? '\r\n' : '\n'
  const zeilen = notiz.replace(/(\r?\n)+$/, '').split(/\r?\n/)
  const link = `[[${ziel}|${anzeige}]]`
  const alle = ueberschriften(zeilen)
  const claude = alle.findIndex((u) => u.ebene === 2 && /^claude$/i.test(u.text))
  if (claude >= 0) {
    const start = alle[claude].zeile
    const ende = alle.slice(claude + 1).find((u) => u.ebene <= 2)?.zeile ?? zeilen.length
    for (let i = start + 1; i < ende; i++) {
      if (!/^Im Gedächtnis:/.test(zeilen[i])) continue
      zeilen[i] = `${zeilen[i].replace(/\s+$/, '')}, ${link}`
      return zeilen.join(eol) + eol
    }
    // als erste Zeile unter der Überschrift, vor den Karten
    const rest = zeilen.slice(start + 1)
    while (rest.length && rest[0].trim() === '') rest.shift()
    return [...zeilen.slice(0, start + 1), '', `Im Gedächtnis: ${link}`, ...(rest.length ? ['', ...rest] : [])].join(eol) + eol
  }
  const dateien = alle.find((u) => u.ebene === 2 && /^dateien$/i.test(u.text))
  return setzeEin(zeilen, dateien ? dateien.zeile : zeilen.length, ['## Claude', '', `Im Gedächtnis: ${link}`], eol)
}

// Suchform: klein, tief- und hochgestellte Ziffern wie normale (H₂O findet H2O)
const TIEF = '₀₁₂₃₄₅₆₇₈₉'
const HOCH = '⁰¹²³⁴⁵⁶⁷⁸⁹'
export function suchform(t: string): string {
  return t.toLowerCase().replace(/[₀-₉⁰¹²³⁴-⁹]/g, (z) => String(TIEF.includes(z) ? TIEF.indexOf(z) : HOCH.indexOf(z)))
}

// Fundstelle in einem Text: alle Wörter des Begriffs kommen im Text vor; gezeigt wird die erste Zeile mit dem
// längsten Wort, gekürzt um die Stelle herum
export function findeImText(text: string, begriff: string): { zeile: number; ausschnitt: string } | null {
  const woerter = suchform(begriff).split(/\s+/).filter(Boolean)
  if (!woerter.length) return null
  const such = suchform(text)
  if (!woerter.every((w) => such.includes(w))) return null
  const haupt = [...woerter].sort((a, b) => b.length - a.length)[0]
  const zeilen = text.split(/\r?\n/)
  const suchZeilen = such.split(/\r?\n/)
  const i = suchZeilen.findIndex((z) => z.includes(haupt))
  if (i < 0) return null
  const z = zeilen[i].replace(/\s+/g, ' ').trim()
  const p = suchform(z).indexOf(haupt)
  const von = Math.max(0, p - 70)
  const bis = Math.min(z.length, p + haupt.length + 90)
  return { zeile: i + 1, ausschnitt: (von > 0 ? '…' : '') + z.slice(von, bis) + (bis < z.length ? '…' : '') }
}
