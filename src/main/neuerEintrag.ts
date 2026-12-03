// Neuer Eintrag im Datenformat v2: Ordner Laborbuch\STxxx\ mit STxxx.md und Dateien\. Eine Folienseite
// (.canvas) legt die App nicht an. Die Nummer wird wie im Obsidian-Modul vorgeschlagen (naechsteNummer in
// main.js): höchste vorhandene Nummer oder letzteNummer aus data.json, je nachdem, was größer ist, plus eins.
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { kopfAusWerten } from './kopfAendern.ts'
import { DateiExistiertFehler, schreibeSicher } from './sicherSchreiben.ts'
import { gueltigeNummer } from './laborbuch.ts'
import type { Geladen } from './eintragSpeichern.ts'
import type { NeuerEintragDaten } from '../shared/typen'
import { VORGABEN as PEPTID_VORGABEN } from '../shared/peptid.ts'
import { bereinigt, istStandard } from '../shared/bausteine.ts'
import { t } from '../shared/sprache.ts'

export type NeuerEintrag = NeuerEintragDaten // datum als JJJJ-MM-TT

export function nummerZahl(nr: string): number {
  const m = String(nr || '').match(/(\d+)/)
  return m ? parseInt(m[1], 10) : -1
}

// Kürzel der Nummern (z. B. ST): das häufigste unter den vorhandenen Einträgen, sonst das aus der Einrichtung
export function kuerzelAus(vorhandene: string[], standard = 'ST'): string {
  const zahl = new Map<string, number>()
  for (const nr of vorhandene) {
    const m = /^([A-Z]{1,4})\d/.exec(nr)
    if (m) zahl.set(m[1], (zahl.get(m[1]) ?? 0) + 1)
  }
  let bestes = standard
  let n = 0
  for (const [k, c] of zahl) if (c > n) [bestes, n] = [k, c]
  return bestes
}

// projektNummern: Nummern der Einträge im gewählten Projekt. Haben die ein eigenes Kürzel (Testreaktionen: TR),
// gilt dieses; letzteNummer (Zähler des Obsidian-Moduls) zählt nur die allgemeinen Nummern.
export function naechsteNummer(vorhandene: string[], letzteNummer = 0, standardKuerzel = 'ST', projektNummern: string[] = []): string {
  const allgemein = kuerzelAus(vorhandene, standardKuerzel)
  const kuerzel = projektNummern.length ? kuerzelAus(projektNummern, allgemein) : allgemein
  // leeres Laborbuch ohne eingestelltes Kürzel: kein Vorschlag, die Person wählt das Kürzel selbst (Wahl vom 19.11.2026: „Kürzel machen wir verpflichtend“)
  if (!kuerzel) return ''
  let max = kuerzel === allgemein ? letzteNummer || 0 : 0
  const muster = new RegExp(`^${kuerzel}\\d`)
  for (const nr of vorhandene) if (muster.test(nr)) max = Math.max(max, nummerZahl(nr))
  return kuerzel + String(max + 1).padStart(3, '0')
}

export function pruefeNeuenEintrag(e: NeuerEintrag): string[] {
  const fehler: string[] = []
  if (!gueltigeNummer(e.nr)) fehler.push(t('Die Nummer darf Buchstaben, Ziffern, _ - und . enthalten, ohne Leerzeichen, z. B. ST201 oder TEST.'))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.datum)) fehler.push(t('Das Datum braucht die Form JJJJ-MM-TT.'))
  if (!e.projekt.trim()) fehler.push(t('Bitte ein Projekt wählen.'))
  return fehler
}

// vorlage: Kopf aus einem kopierten Eintrag (kopieFelder) und dessen Nummer
// Bausteine (Vorlage aus shared/bausteine.ts): nur wenn anders als die Vorgabe der Art; Material mit den Namen
// der Vorlage und leeren Werten, Platte mit 96 Wells, Ablauf leer
function bausteinFelder(e: NeuerEintrag): Record<string, unknown> {
  if (!e.bausteine) return {}
  const peptid = e.synthese === 'peptid'
  const b = bereinigt(e.bausteine, peptid)
  // leerer Eintrag (Wahl „Leer“, Rückmeldung vom 09.11.2026): ohne Bausteine, man nimmt sie danach dazu. Vorher galt eine
  // leere Liste hier als „Vorgabe der Art“, der Eintrag bekam dann doch die Standardbausteine.
  if (!b.length) return { bausteine: [] }
  return {
    ...(istStandard(b, peptid) ? {} : { bausteine: b }),
    ...(b.includes('material') ? { material: (e.material?.length ? e.material : [{ name: '' }]).map((m) => ({ name: m.name, wert: '' })) } : {}),
    ...(b.includes('ablauf') ? { ablauf: [] } : {}),
    ...(b.includes('platte') ? { platte: { format: 96, proben: [{ name: 'Kontrolle' }, { name: 'Probe A' }], wells: {} } } : {})
  }
}

export function vorlageEintrag(e: NeuerEintrag, vorlage?: { felder: Record<string, unknown>; von: string }): string {
  const titel = e.titel.trim() || 'ohne Titel'
  const kopf = kopfAusWerten(
    vorlage?.felder ??
      (e.synthese === 'peptid'
        ? {
            // Peptidsynthese: Standardbedingungen stehen gleich im Eintrag, damit sich gerechnete Mengen später nicht
            // ändern, wenn sich eine Vorgabe in der App ändert
            format: 2,
            typ: 'ansatz',
            synthese: 'peptid',
            nr: e.nr,
            datum: e.datum,
            projekt: e.projekt.trim(),
            titel,
            ansaetze: [{ id: 'A', peptid: { sequenz: '', ...PEPTID_VORGABEN }, produkte: [{ id: e.nr }] }],
            ...bausteinFelder(e)
          }
        : {
            format: 2,
            typ: 'ansatz',
            nr: e.nr,
            datum: e.datum,
            projekt: e.projekt.trim(),
            titel,
            bedingungen: '',
            // eine leere Zeile, damit die Stofftabelle gleich da ist (Rückmeldung vom 07.11.2026: „Beim Erstellen eines neuen
            // Dokuments sollte die Edukt-Tabelle bereits vorhanden sein (eine Zeile ohne Eintrag reicht)“)
            ansaetze: [{ id: 'A', stoffe: !e.bausteine || e.bausteine.includes('stoffe') || e.bausteine.includes('stufen') || e.bausteine.includes('stufenkarte') ? [{ name: '', rolle: 'edukt', bezug: true }] : [], produkte: [{ id: e.nr }] }],
            ...bausteinFelder(e)
          })
  )
  // feste Abschnitte wie in der Vorlage des Obsidian-Moduls, ohne die Tabelle unter ## Ansatz
  return [
    '---',
    kopf.trimEnd(),
    '---',
    `# ${e.nr} · ${titel}`,
    '',
    // die Beschreibung bleibt leer (freie Stichpunkte); nur die festen Bereiche stehen schon da
    ...(vorlage ? [`Nach Vorlage ${vorlage.von}.`, ''] : []),
    '## Analytik',
    '',
    '```laborbuch-rohdaten',
    '```',
    '',
    '## Claude',
    '',
    '## Dateien',
    ''
  ].join('\n')
}

// Legt Laborbuch\<nr>\ an; gibt es den Ordner schon, wird nichts geändert
export async function legeEintragAn(laborbuchOrdner: string, e: NeuerEintrag, vorlage?: { felder: Record<string, unknown>; von: string }): Promise<{ datei: string; geladen: Geladen }> {
  const fehler = pruefeNeuenEintrag(e)
  if (fehler.length) throw new Error(fehler.join(' '))
  const ordner = join(laborbuchOrdner, e.nr)
  try {
    await fsp.mkdir(ordner)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw new DateiExistiertFehler(ordner)
    throw err
  }
  await fsp.mkdir(join(ordner, 'Dateien'))
  const datei = join(ordner, `${e.nr}.md`)
  const text = vorlageEintrag(e, vorlage)
  return { datei, geladen: { text, stempel: await schreibeSicher(datei, text, null) } }
}
