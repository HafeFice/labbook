// Einen Ansatz mit allem entfernen, was zu ihm gehört (seit 10.11.2026). Rückmeldung vom 09.11.2026: „Man kann die Ansätze
// nicht löschen (am besten über rechtsklick auf dem Eintrag in der linken Seitenleiste --> Löschen --> Bestätigung zum
// löschen)“. Hier steht nur die Rechnung am Text der Notiz, damit sie sich ohne Dateien prüfen lässt; geschrieben und
// verschoben wird in schreibzugriff.ts.
//
// Was mit dem Ansatz geht: seine Zeilen im Kopf, seine Beschreibung und seine Bilder (siehe ansatzInhalt.ts). Nichts
// wird gelöscht: Der Ansatz steht danach als Text in Laborbuch\_Papierkorb\<Nummer>_Ansaetze, seine Bilder liegen in
// Laborbuch\_Papierkorb\<Nummer>_Bilder. Strukturen aus ChemDraw und Schemata des Ansatzes stehen nicht in der
// Bilderliste; sie bleiben in Dateien\ liegen.
import { ansatzAbgang } from '../shared/ansatzInhalt.ts'
import { ansatzNummer } from '../shared/kopie.ts'
import { istFormat2 } from '../shared/pruefeEintrag.ts'
import { t } from '../shared/sprache.ts'
import { aendereKopf, kopfAusWerten, kopfWerte, KopfFehler, setzeNotiz, zerlegeNotiz } from './kopfAendern.ts'

type Roh = Record<string, unknown>
type Bild = { pfad: string; name: string }

export type OhneAnsatz = {
  text: string // die Notiz ohne den Ansatz
  id: string // Buchstabe des entfernten Ansatzes
  name: string // seine Nummer, z. B. ST201-B oder ST201_2
  stoffe: number
  produkte: number
  beschreibung: boolean // er hatte eine Beschreibung
  bilderWeg: { pfad: string; name: string; ziel: string }[] // ziel: Dateiname im Papierkorb
  bilderBleiben: string[] // Namen der Bilder, die bleiben, weil sie anderswo im Eintrag genannt sind
  verwaist: string[] // Daten, die an einem Produkt des Ansatzes hingen (Pfad oder Name)
  sicherung: string // Text der Datei im Papierkorb, aus der sich der Ansatz zurückholen lässt
}

const liste = (v: unknown): Roh[] => (Array.isArray(v) ? v.filter((x): x is Roh => !!x && typeof x === 'object') : [])

// text: die ganze Notiz; ansatz: Buchstabe (id) des Ansatzes; bilder: Bilderliste des Eintrags; wann: Zeitstempel für
// die Namen im Papierkorb (wie bei einzelnen Bildern: <Zeit>_<Name>); ordner: Ordner des Eintrags
export function ohneAnsatz(text: string, ansatz: string, bilder: Bild[], wann: string, ordner: string): OhneAnsatz | { fehler: string } {
  try {
    const notiz = zerlegeNotiz(text)
    const felder = kopfWerte(notiz.kopf)
    if (!istFormat2(felder)) return { fehler: t('Dieser Eintrag ist noch im alten Format. Er lässt sich erst nach der Umstellung auf Format 2 bearbeiten.') }
    const ansaetze = liste(felder.ansaetze)
    const gesucht = ansatz.trim().toUpperCase()
    const i = ansaetze.findIndex((a) => String(a.id ?? '').trim().toUpperCase() === gesucht)
    if (!gesucht || i < 0) return { fehler: t('Den Ansatz gibt es nicht mehr.') }
    if (ansaetze.length < 2) return { fehler: t('Das ist der einzige Ansatz; ein Eintrag braucht mindestens einen.') }
    // Text der Notiz unter dem Kopf, wie in speichereBeschreibung
    const schluss = /^---[ \t]*(?:\r?\n|$)/.exec(notiz.rest)?.[0] ?? ''
    const ab = ansatzAbgang(felder, i, notiz.rest.slice(schluss.length), bilder)
    if (!ab) return { fehler: t('Den Ansatz gibt es nicht mehr.') }
    const a = ansaetze[i]
    const name = ansatzNummer(felder, i)
    const neu = setzeNotiz({ ...notiz, rest: schluss + ab.text }, aendereKopf(notiz.kopf, ab.aenderungen))
    const bilderWeg = ab.bilderWeg.map((b) => ({ pfad: b.pfad, name: b.name, ziel: `${wann}_${b.name}` }))
    // Sicherung: der Ansatz, wie er im Kopf stand, mit den Angaben seiner Bilder; die Beschreibung als Text darunter
    const { beschreibung: _b, ...ohneText } = a
    const weg = new Set(bilderWeg.map((b) => b.pfad))
    const angaben = liste(felder.bilder).filter((b) => typeof b.datei === 'string' && weg.has(b.datei))
    const yaml = kopfAusWerten({ ansaetze: [ohneText], ...(angaben.length ? { bilder: angaben } : {}) }).trimEnd()
    const sicherung = [
      `# ${t('Ansatz {name}, entfernt aus {nr} am {wann}', { name, nr: String(felder.nr ?? ordner), wann: wann.replace('_', ' ') })}`,
      '',
      t('Zum Zurückholen: den Block unter „Ansatz“ im Kopf der Notiz unter ansaetze wieder einfügen (die Angaben unter bilder ebenso), die Beschreibung in den Eintrag kopieren und die Bilder aus dem Papierkorb zurück nach Dateien schieben.'),
      '',
      `## ${t('Ansatz')}`,
      '',
      '```yaml',
      yaml,
      '```',
      '',
      `## ${t('Beschreibung')}`,
      '',
      ab.beschreibung || t('(keine)'),
      '',
      `## ${t('Bilder')}`,
      '',
      ...(bilderWeg.length ? bilderWeg.map((b) => `- ${b.pfad} → Laborbuch/_Papierkorb/${ordner}_Bilder/${b.ziel}`) : [t('(keine)')]),
      ''
    ].join('\n')
    return {
      text: neu,
      id: String(a.id ?? ''),
      name,
      stoffe: liste(a.stoffe).length,
      produkte: liste(a.produkte).length,
      beschreibung: !!ab.beschreibung,
      bilderWeg,
      bilderBleiben: ab.bilderBleiben.map((b) => b.name),
      verwaist: ab.verwaist.map((d) => String(d.pfad ?? d.name ?? '')).filter(Boolean),
      sicherung
    }
  } catch (e) {
    if (e instanceof KopfFehler) return { fehler: e.message }
    throw e
  }
}
