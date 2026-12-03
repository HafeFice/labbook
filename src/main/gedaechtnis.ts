// Gemeinsames Gedächtnis (Wunsch vom 25.10.2026): Laborbuch-Chat, Cowork und Claude Code teilen ein
// Gedächtnis aus Dateien in Nextcloud\Claude, aufgebaut wie beim Menschen. Vorab (Arbeitsgedächtnis) nur die persönlichen
// Anweisungen, INDEX.md und zum offenen Eintrag die Startseite seines Projekts; alles Weitere sucht Claude bei Bedarf
// (Laborbuch = Erlebtes, Notizen = Gelerntes) und schreibt Neues mit Datum, Herkunft und Verweis zurück. So bleibt
// das Kontextfenster klein (Anthropic, "Effective context engineering for AI agents", 29.09.2025).
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { findeImText, haengeAnAbschnitt, verweisEinfuegen } from '../shared/gedaechtnis.ts'
import { anweisungsMarke, fuerOrt, fuerPerson, mitNamensHinweis } from '../shared/person.ts'
import type { Projekt } from '../shared/typen'
import { eintragsDatei, ladeListe, ladeProjekte, personAus, sichererPfad } from './laborbuch.ts'
import { DateiGeaendertFehler, istKonfliktkopie, leseMitStempel, schreibeSicher } from './sicherSchreiben.ts'
import { alleNotizen } from './uebersicht.ts'
import { sucheImLaborbuch } from './volltext.ts'

// Die persönlichen Anweisungen für alle Oberflächen; die erste vorhandene Datei gilt (Claude_Science_Kontext.md ist die
// heutige, ANWEISUNGEN.md der Name für neue Nutzer aus der Einrichtung)
export const ANWEISUNG_NAMEN = ['ANWEISUNGEN.md', 'Claude_Science_Kontext.md']
const STARTSEITEN = ['AKTUELL.md', 'PROJECT_STATE.md', 'README.md']

export function anweisungsDatei(vault: string): string | null {
  return ANWEISUNG_NAMEN.find((n) => existsSync(join(vault, n))) ?? null
}

function istOrdner(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

// Startseite eines Projekts im Gedächtnis: ausdrücklich in der Projektliste (gedaechtnis), sonst der Ordner, der wie
// das Projekt heißt (z. B. Alpha → Alpha_Notizen), darin AKTUELL.md, PROJECT_STATE.md oder README.md
export function projektSeite(vault: string, projekt: string, projekte: Projekt[] = ladeProjekte(vault)): string | null {
  const name = projekt.trim()
  if (!name) return null
  const ausdruecklich = projekte.find((p) => p.name === name)?.gedaechtnis
  if (ausdruecklich && existsSync(join(vault, ausdruecklich))) return ausdruecklich.replace(/\\/g, '/')
  const klein = name.toLowerCase()
  let ordner: string[] = []
  try {
    ordner = readdirSync(vault).filter((n) => istOrdner(join(vault, n)))
  } catch {
    return null
  }
  const passend = ordner
    .filter((o) => {
      const k = o.toLowerCase()
      return k === klein || k.startsWith(klein + '_') || k.startsWith(klein + '-') || k.startsWith(klein + ' ')
    })
    .sort((a, b) => a.length - b.length)
  for (const o of passend) for (const s of STARTSEITEN) if (existsSync(join(vault, o, s))) return `${o}/${s}`
  return null
}

// Hinweis für den Kontext einer Chat-Nachricht: Projekt des Eintrags und seine Startseite
export function projektHinweis(vault: string, ordner: string): string {
  const e = ladeListe(vault).find((x) => x.ordner === ordner)
  if (!e?.projekt) return ''
  const seite = projektSeite(vault, e.projekt)
  return seite
    ? ` Gedächtnis des Projekts ${e.projekt}: ${seite} (Startseite, vor fachlichen Antworten lesen).`
    : ` Für das Projekt ${e.projekt} gibt es noch keine Startseite im Gedächtnis.`
}

/* ---------- Suchen ---------- */

const istEintragsNotiz = (rel: string) => /^Laborbuch\/[^/]+\/[^/]+\.md$/.test(rel) && !/^Laborbuch\/_/.test(rel)

const notizCache = new Map<string, { mtime: number; groesse: number; text: string }>()
function notizText(vault: string, rel: string): string {
  const p = join(vault, rel)
  try {
    const st = statSync(p)
    const z = notizCache.get(p)
    if (z && z.mtime === st.mtimeMs && z.groesse === st.size) return z.text
    const text = readFileSync(p, 'utf8')
    notizCache.set(p, { mtime: st.mtimeMs, groesse: st.size, text })
    return text
  } catch {
    return ''
  }
}

export type GedaechtnisTreffer = {
  eintraege: { ordner: string; nr: string; datum: string; projekt: string; titel: string; begriffe: string[]; wo: string; ausschnitt: string }[]
  notizen: { pfad: string; zeile: number; begriffe: string[]; ausschnitt: string }[]
  konfliktkopien: string[] // von der Nextcloud, wenn zwei Geräte dieselbe Notiz geändert haben; zusammenführen
}

// Mehrere Begriffe sind Alternativen (Trivialname, IUPAC, englisch, Abkürzung); innerhalb eines Begriffs müssen
// alle Wörter vorkommen. Eintrag und Notiz zählen einmal, mit allen Begriffen, die passen.
export function sucheGedaechtnis(vault: string, begriffe: string[], o: { bereich?: 'alles' | 'laborbuch' | 'notizen'; hoechstens?: number } = {}): GedaechtnisTreffer {
  const liste = begriffe.map((b) => b.trim()).filter(Boolean).slice(0, 12)
  const hoechstens = Math.min(60, Math.max(1, o.hoechstens ?? 20))
  const aus: GedaechtnisTreffer = { eintraege: [], notizen: [], konfliktkopien: konfliktkopien(vault) }
  if (!liste.length) return aus
  if (o.bereich !== 'notizen') {
    const meta = new Map(ladeListe(vault).map((e) => [e.ordner, e]))
    const je = new Map<string, GedaechtnisTreffer['eintraege'][number]>()
    for (const b of liste) {
      for (const f of sucheImLaborbuch(vault, b)) {
        const da = je.get(f.ordner)
        if (da) {
          if (!da.begriffe.includes(b)) da.begriffe.push(b)
          continue
        }
        const m = meta.get(f.ordner)
        je.set(f.ordner, { ordner: f.ordner, nr: m?.nr ?? f.ordner, datum: m?.datum ?? '', projekt: m?.projekt ?? '', titel: m?.titel ?? '', begriffe: [b], wo: f.wo, ausschnitt: f.ausschnitt })
      }
    }
    aus.eintraege = [...je.values()].sort((a, b) => b.begriffe.length - a.begriffe.length || b.datum.localeCompare(a.datum)).slice(0, hoechstens)
  }
  if (o.bereich !== 'laborbuch') {
    const je = new Map<string, GedaechtnisTreffer['notizen'][number]>()
    for (const rel of alleNotizen(vault)) {
      if (istEintragsNotiz(rel) || istKonfliktkopie(basename(rel))) continue
      const text = notizText(vault, rel)
      for (const b of liste) {
        const f = findeImText(text, b)
        if (!f) continue
        const da = je.get(rel)
        if (da) da.begriffe.push(b)
        else je.set(rel, { pfad: rel, zeile: f.zeile, begriffe: [b], ausschnitt: f.ausschnitt })
      }
    }
    aus.notizen = [...je.values()].sort((a, b) => b.begriffe.length - a.begriffe.length || a.pfad.localeCompare(b.pfad)).slice(0, hoechstens)
  }
  return aus
}

export function trefferText(t: GedaechtnisTreffer): string {
  const teile: string[] = []
  if (t.eintraege.length) {
    teile.push(`Laborbuch (${t.eintraege.length}):`)
    for (const e of t.eintraege) teile.push(`- ${e.nr} · ${e.datum} · ${e.projekt || 'ohne Projekt'} · ${e.titel} | passt zu: ${e.begriffe.join(', ')} | ${e.wo}: ${e.ausschnitt}`)
  }
  if (t.notizen.length) {
    teile.push(`Notizen im Gedächtnis (${t.notizen.length}):`)
    for (const n of t.notizen) teile.push(`- ${n.pfad}:${n.zeile} | passt zu: ${n.begriffe.join(', ')} | ${n.ausschnitt}`)
  }
  if (!teile.length) teile.push('Nichts gefunden. Andere Namen versuchen (Trivialname, IUPAC, englisch, Abkürzung) oder ein einzelnes Wort.')
  if (t.konfliktkopien.length)
    teile.push(`Konfliktkopien der Nextcloud (zwei Geräte haben dieselbe Notiz geändert; Inhalt in die Notiz übernehmen, dann mit konfliktkopie_erledigt beiseitelegen): ${t.konfliktkopien.join(', ')}`)
  return teile.join('\n')
}

// Konfliktkopien von Notizen im Gedächtnis (die des Laborbuchs zeigt die App am Eintrag)
export function konfliktkopien(vault: string): string[] {
  return alleNotizen(vault).filter((rel) => !rel.startsWith('Laborbuch/') && istKonfliktkopie(basename(rel)))
}

function hinweisKonflikt(vault: string, rel: string): string {
  const stamm = basename(rel, '.md').toLowerCase()
  const ordner = dirname(rel)
  const k = konfliktkopien(vault).filter((x) => dirname(x) === ordner && basename(x).toLowerCase().startsWith(stamm))
  return k.length ? ` Achtung: Von dieser Notiz gibt es eine Konfliktkopie der Nextcloud (${k.join(', ')}). Lies sie, übernimm, was fehlt, und lege sie dann mit konfliktkopie_erledigt beiseite.` : ''
}

// Pfad, wie Claude ihn nennt, als Pfad ab dem Vault: ab Nextcloud\Claude, als ganzer Pfad im Vault (z. B.
// C:\Users\…\OneDrive\Claude\INDEX.md) oder schon relativ
function abVault(vault: string, datei: string): string {
  const v = vault.replace(/\\/g, '/').replace(/\/+$/, '')
  let p = datei.trim().replace(/\\/g, '/')
  if (p.toLowerCase().startsWith(v.toLowerCase() + '/')) p = p.slice(v.length + 1)
  return p.replace(/^(.*\/)?Nextcloud\/Claude\//i, '').replace(/^\.?\//, '')
}

// Eine zusammengeführte Konfliktkopie beiseitelegen (verschieben, nicht löschen) nach
// _Werkzeuge/Konfliktkopien_erledigt/<Datum>/, damit sie nicht mehr gemeldet wird
export function konfliktkopieErledigt(vault: string, datei: string): string {
  const rel = abVault(vault, datei)
  if (!istKonfliktkopie(basename(rel)) || rel.startsWith('Laborbuch/')) throw new Error(`${rel} ist keine Konfliktkopie einer Notiz.`)
  const voll = resolve(vault, rel)
  const r = relative(vault, voll)
  if (!r || r.startsWith('..') || isAbsolute(r) || !existsSync(voll)) throw new Error(`${rel} gibt es nicht.`)
  const d = new Date()
  const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const ziel = join(vault, '_Werkzeuge', 'Konfliktkopien_erledigt', tag, r.replace(/[\\/]/g, '__'))
  mkdirSync(dirname(ziel), { recursive: true })
  if (existsSync(ziel)) throw new Error(`${relative(vault, ziel)} gibt es schon.`)
  renameSync(voll, ziel)
  return `${rel} liegt jetzt in ${relative(vault, ziel).replace(/\\/g, '/')}.`
}

// Eine Notiz lesen, ganz oder Zeilen von bis (ab 1); lange Notizen werden abschnittsweise gelesen
export function leseNotiz(vault: string, datei: string, von?: number, bis?: number): string {
  const rel = abVault(vault, datei).replace(/^Claude\//, '')
  if (!/\.md$/i.test(rel)) throw new Error('Lesen geht hier nur für Notizen (.md).')
  if (/(^|\/)(\.obsidian|\.git|node_modules)(\/|$)/i.test(rel)) throw new Error('Dieser Ordner ist gesperrt.')
  const voll = sichererPfad(vault, rel)
  if (!voll) throw new Error(`${rel} gibt es nicht. Pfade ab Nextcloud\\Claude, z. B. INDEX.md.`)
  const zeilen = readFileSync(voll, 'utf8').split(/\r?\n/)
  const a = Math.max(1, Math.floor(von ?? 1))
  let b = Math.min(zeilen.length, Math.floor(bis ?? zeilen.length))
  // höchstens rund 40000 Zeichen auf einmal, damit das Kontextfenster nicht voll läuft
  let laenge = 0
  for (let i = a - 1; i < b; i++) {
    laenge += zeilen[i].length + 1
    if (laenge > 40000) {
      b = i
      break
    }
  }
  const kopf = `${rel}, Zeilen ${a} bis ${b} von ${zeilen.length}${b < zeilen.length ? ' (weiter mit von)' : ''}`
  return `${kopf}\n\n${zeilen.slice(a - 1, b).join('\n')}`
}

/* ---------- Eintragen ---------- */

// Notizen, in die Claude nicht schreibt: das Laborbuch (dafür gibt es die Laborbuch-Werkzeuge), die persönlichen Anweisungen,
// Werkzeuge und Einstellungen
const GESPERRT = /(^|\/)(Laborbuch|_Werkzeuge|\.obsidian|\.git|node_modules|Dateien)(\/|$)/i

function datumDe(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`
}

// relativer Pfad einer Notiz im Vault, auch für eine neue Datei; null, wenn er hinausführt oder gesperrt ist
export function notizPfad(vault: string, datei: string): { rel: string; voll: string } | { fehler: string } {
  const rel = abVault(vault, datei).replace(/^Claude\//, '')
  if (!/\.md$/i.test(rel)) return { fehler: 'Ins Gedächtnis gehören Markdown-Notizen (.md).' }
  if (GESPERRT.test(rel)) return { fehler: 'In das Laborbuch schreibst du mit den Laborbuch-Werkzeugen (z. B. karte_schreiben); Werkzeug- und Einstellungsordner sind gesperrt.' }
  if (ANWEISUNG_NAMEN.some((n) => n.toLowerCase() === rel.toLowerCase()) || /^claude\.md$/i.test(rel)) return { fehler: `${rel} sind [Name]s Anweisungen; die ändert nur [Name].` }
  const voll = resolve(vault, rel)
  const r = relative(vault, voll)
  if (!r || r.startsWith('..') || isAbsolute(r)) return { fehler: 'Der Pfad führt aus Nextcloud\\Claude hinaus.' }
  const eltern = dirname(voll)
  if (!istOrdner(eltern)) return { fehler: `Den Ordner ${relative(vault, eltern) || '.'} gibt es nicht. Neue Notizen nur in vorhandenen Ordnern (z. B. Gemeinsam).` }
  const rEcht = relative(realpathSync(vault), realpathSync(eltern))
  if (rEcht.startsWith('..') || isAbsolute(rEcht)) return { fehler: 'Der Pfad führt aus Nextcloud\\Claude hinaus.' }
  return { rel: r.replace(/\\/g, '/'), voll }
}

// Verweise [[STxxx]] auf alle Einträge, die im Text oder in der Herkunft nur als Nummer stehen (und auf den Eintrag,
// um den es geht), damit das Netz in der Übersicht sie verbindet; der Text selbst bleibt, wie Claude ihn schrieb
function verweiseAufEintraege(vault: string, alles: string, text: string, eintrag: string): string {
  // in der Reihenfolge, in der sie im Text stehen; der Eintrag, um den es geht, zuletzt
  const gefunden: { ordner: string; stelle: number }[] = []
  for (const o of ladeListe(vault).map((e) => e.ordner)) {
    const muster = new RegExp(`(^|[^\\w\\[/-])${o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'i')
    const m = muster.exec(alles)
    if (m) gefunden.push({ ordner: o, stelle: m.index })
  }
  const namen = new Set(gefunden.sort((a, b) => a.stelle - b.stelle).map((g) => g.ordner))
  if (eintrag) namen.add(eintrag)
  return [...namen]
    .filter((o) => !text.includes(`[[${o}`))
    .map((o) => `[[${o}]]`)
    .join(', ')
}

export type Aendern = { datei: string; alt: string; neu: string; grund: string }

// Eine Stelle im Gedächtnis korrigieren (Regel: widerlegte Aussagen sichtbar korrigieren, mit Datum): die
// Stelle muss genau einmal vorkommen; hinter ihrem Absatz (bei einer Tabelle hinter der Tabelle) steht danach, wann
// und warum korrigiert wurde und was vorher dastand
export async function aendereImGedaechtnis(vault: string, a: Aendern): Promise<string> {
  const ziel = notizPfad(vault, a.datei)
  if ('fehler' in ziel) throw new Error(ziel.fehler)
  if (!existsSync(ziel.voll)) throw new Error(`${ziel.rel} gibt es nicht.`)
  const alt = a.alt.replace(/\r\n/g, '\n')
  const neu = a.neu.replace(/\r\n/g, '\n').trim()
  const grund = a.grund.trim()
  if (!alt.trim()) throw new Error('alt fehlt: die Stelle, wörtlich wie in der Notiz.')
  if (!grund) throw new Error('grund fehlt: warum die Stelle nicht mehr stimmt (z. B. "Hypothese, nicht belegt").')
  const vorher = alt.replace(/\s+/g, ' ').trim()
  const notiz = `*Claude, korrigiert am ${datumDe()}: ${grund}. Vorher stand: „${vorher.length > 400 ? vorher.slice(0, 400) + ' …' : vorher}“*`
  for (let versuch = 1; ; versuch++) {
    const jetzt = await leseMitStempel(ziel.voll)
    const eol = jetzt.text.includes('\r\n') ? '\r\n' : '\n'
    const t = jetzt.text.replace(/\r\n/g, '\n')
    const n = t.split(alt).length - 1
    if (n !== 1) throw new Error(n ? `Die Stelle steht ${n}-mal in ${ziel.rel}; bitte ein längeres, eindeutiges Stück nehmen.` : `Die Stelle steht so nicht in ${ziel.rel} (wörtlich, mit denselben Zeichen).`)
    const p = t.indexOf(alt)
    const ersetzt = t.slice(0, p) + neu + t.slice(p + alt.length)
    const absatzEnde = ersetzt.indexOf('\n\n', p + neu.length)
    const bei = absatzEnde < 0 ? ersetzt.replace(/\n+$/, '').length : absatzEnde
    const fertig = (ersetzt.slice(0, bei).replace(/\n+$/, '') + '\n' + notiz + ersetzt.slice(bei)).replace(/\n*$/, '\n')
    try {
      await schreibeSicher(ziel.voll, fertig.replace(/\n/g, eol), jetzt.stempel)
      break
    } catch (e) {
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
  if (!readFileSync(ziel.voll, 'utf8').includes(notiz.slice(0, 60))) throw new Error(`In ${ziel.rel} steht die Korrektur nach dem Schreiben nicht; bitte noch einmal lesen und prüfen.`)
  return `In ${ziel.rel} korrigiert; der alte Wortlaut steht mit Datum und Grund darunter.${hinweisKonflikt(vault, ziel.rel)}`
}

export type Eintragen = { datei: string; text: string; herkunft: string; abschnitt?: string; eintrag?: string }

// Block mit Datum und Herkunft in eine Notiz; mit eintrag zusätzlich der Verweis in beide Richtungen. Danach wird
// nachgelesen, ob der Text wirklich in der Datei steht (Regel: Erfolgsmeldungen nicht glauben).
export async function trageInsGedaechtnis(vault: string, a: Eintragen, geaendert: (ordner: string) => void = () => undefined): Promise<string> {
  const ziel = notizPfad(vault, a.datei)
  if ('fehler' in ziel) throw new Error(ziel.fehler)
  const text = a.text.replace(/\r\n/g, '\n').trim()
  if (!text) throw new Error('Der Text fehlt.')
  if (text.length > 20000) throw new Error('Der Text ist länger als 20000 Zeichen; lieber verdichten.')
  const herkunft = a.herkunft.trim()
  if (!herkunft) throw new Error('herkunft fehlt: gemessen, berechnet, vermutet, entschieden … und woher (z. B. "gemessen, aus ST201").')
  const ordner = a.eintrag?.trim() || ''
  const eintragDatei = ordner ? eintragsDatei(vault, ordner) : null
  if (ordner && !eintragDatei) throw new Error(`Den Eintrag ${ordner} gibt es nicht.`)
  const verweis = verweiseAufEintraege(vault, `${text}\n${herkunft}`, text, ordner)
  const block = `${text}\n*Claude, ${datumDe()}, ${herkunft}${verweis ? ` (${verweis})` : ''}*`

  for (let versuch = 1; ; versuch++) {
    try {
      if (!existsSync(ziel.voll)) {
        if (a.abschnitt?.trim()) throw new Error(`${ziel.rel} gibt es noch nicht; eine neue Notiz ohne abschnitt anlegen.`)
        const titel = /^#\s/.test(text) ? '' : `# ${basename(ziel.rel, '.md').replace(/_/g, ' ')}\n\n`
        await schreibeSicher(ziel.voll, `${titel}${block}\n`, null)
      } else {
        const jetzt = await leseMitStempel(ziel.voll)
        const neu = haengeAnAbschnitt(jetzt.text, block, a.abschnitt)
        if (typeof neu !== 'string') throw new Error(neu.fehler)
        await schreibeSicher(ziel.voll, neu, jetzt.stempel)
      }
      break
    } catch (e) {
      if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
      throw e
    }
  }
  if (!readFileSync(ziel.voll, 'utf8').includes(block.split('\n')[0])) throw new Error(`In ${ziel.rel} steht der Text nach dem Schreiben nicht; bitte noch einmal lesen und prüfen.`)

  let rueck = ''
  if (eintragDatei) {
    const linkZiel = ziel.rel.replace(/\.md$/i, '')
    for (let versuch = 1; ; versuch++) {
      const jetzt = await leseMitStempel(eintragDatei)
      const neu = verweisEinfuegen(jetzt.text, linkZiel, basename(linkZiel))
      if (neu === jetzt.text) break
      try {
        await schreibeSicher(eintragDatei, neu, jetzt.stempel)
        rueck = `, Verweis darauf unter ## Claude in ${ordner}`
        geaendert(ordner)
        break
      } catch (e) {
        if (e instanceof DateiGeaendertFehler && e.aktuell && versuch < 3) continue
        rueck = `, der Verweis in ${ordner} ging nicht (${e instanceof Error ? e.message : String(e)})`
        break
      }
    }
  }
  return `Eingetragen in ${ziel.rel}${a.abschnitt?.trim() ? ` (Abschnitt ${a.abschnitt.trim()})` : ''}${rueck}.${hinweisKonflikt(vault, ziel.rel)}`
}

/* ---------- Anweisung des Chats ---------- */

function leseOderNichts(p: string): string {
  try {
    return readFileSync(p, 'utf8').trim()
  } catch {
    return ''
  }
}

// Text für --append-system-prompt-file (Chat, Handy) und die Anweisung des Anschlusses: die festen Texte der App
// (Hinweise zur Oberfläche und aus der mitgelieferten Anleitung, src/main/appWissen.ts), dann die persönlichen Anweisungen und
// INDEX.md. Die Regeln fürs Gedächtnis stehen seit 08.11.2026 in der mitgelieferten Anleitung, nicht mehr hier. Wird
// bei jedem Start des Chats neu gelesen, damit Änderungen sofort gelten. Gehört das Laborbuch jemand anderem (Name aus
// der Einrichtung), steht dessen Name statt des Platzhalters [Name] darin.
export function chatAnleitung(vault: string, appTexte: string): string {
  // den Ort des Laborbuchs nur in den festen Texten der App, nicht in den Anweisungen und INDEX.md, die wörtlich folgen
  const teile = [fuerOrt(appTexte, vault, homedir())]
  const anw = anweisungsDatei(vault)
  const anwText = anw ? leseOderNichts(join(vault, anw)) : ''
  const person = personAus(vault)
  const marke = anweisungsMarke(person)
  if (anwText) teile.push('', `<${marke} datei="${anw}">`, anwText, `</${marke}>`)
  const index = leseOderNichts(join(vault, 'INDEX.md'))
  if (index) teile.push('', '<gedaechtnis-einstieg datei="INDEX.md">', index, '</gedaechtnis-einstieg>')
  else teile.push('', 'INDEX.md gibt es in diesem Laborbuch noch nicht.')
  return mitNamensHinweis(fuerPerson(teile.join('\n'), person), person)
}
