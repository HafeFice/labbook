// Was hat sich an einem Eintrag geändert, seit Claude ihn zuletzt gelesen oder beantwortet hat? (Auswertung der Chats vom
// 19.11.2026, Fund A 1 und C 4.1: [Name] trug parallel ein, Claude arbeitete mit dem alten Stand weiter.) Der Eintrag
// wird in benannte Teile zerlegt (Kopf, Abschnitte des Textes, je Ansatz die Felder, jede Stoff- und Produktzeile);
// verglichen wird Teil für Teil. Zeilen heißen nach ihrem Namen, damit eine neue Zeile nicht alle folgenden als
// geändert erscheinen lässt.

export type Teile = Record<string, string>

type Roh = Record<string, unknown>
const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])
const text = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))
// ohne die Herkunft: sie ändert sich mit, ist aber keine eigene Änderung am Inhalt
const ohneHerkunft = (z: Roh) => JSON.stringify(Object.fromEntries(Object.entries(z).filter(([k]) => k !== 'herkunft' && k !== 'von')))
const KOPF = ['nr', 'titel', 'datum', 'projekt']

export function teileVon(felder: Record<string, unknown>, inhalt: string): Teile {
  const t: Teile = {}
  t['Kopf'] = JSON.stringify(KOPF.map((k) => text(felder[k])))
  for (const a of liste(felder.ansaetze)) {
    const id = text(a.id) || 'A'
    t[`Ansatz ${id}`] = JSON.stringify(Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'stoffe' && k !== 'produkte' && k !== 'herkunft')))
    const zaehle = new Map<string, number>()
    for (const [art, zeilen] of [['Stoff', liste(a.stoffe)], ['Produkt', liste(a.produkte)]] as const)
      for (const z of zeilen) {
        const name = text(z.name) || text(z.id) || 'ohne Namen'
        const schluessel = `${art}|${name}`
        const n = (zaehle.get(schluessel) ?? 0) + 1
        zaehle.set(schluessel, n)
        t[`Ansatz ${id}, ${art} „${name}“${n > 1 ? ` (${n}.)` : ''}`] = ohneHerkunft(z)
      }
  }
  // übrige Felder (Bausteine, Daten, Literatur …) zusammen
  const rest = Object.fromEntries(Object.entries(felder).filter(([k]) => !KOPF.includes(k) && k !== 'ansaetze' && k !== 'herkunft'))
  t['weitere Felder (Bausteine, Daten, Literatur)'] = JSON.stringify(rest)
  // Text nach Abschnitten (## Überschrift); was vor der ersten steht, als „Text“
  const abschnitte = inhalt.replace(/\r\n/g, '\n').split(/^(?=## )/m)
  for (const s of abschnitte) {
    const kopf = /^## (.+)$/m.exec(s)?.[1]?.trim()
    const name = kopf ? `Abschnitt „${kopf}“` : 'Text'
    t[name] = (t[name] ?? '') + s.trim()
  }
  return t
}

// geänderte, neue und weggefallene Teile, lesbar; leer, wenn nichts anders ist
export function geaenderteTeile(alt: Teile, neu: Teile, hoechstens = 8): string[] {
  const aus: string[] = []
  for (const [k, v] of Object.entries(neu)) {
    if (!(k in alt)) aus.push(`neu: ${k}`)
    else if (alt[k] !== v) aus.push(k)
  }
  for (const k of Object.keys(alt)) if (!(k in neu)) aus.push(`entfernt: ${k}`)
  return aus.length > hoechstens ? [...aus.slice(0, hoechstens), `und ${aus.length - hoechstens} weitere`] : aus
}
