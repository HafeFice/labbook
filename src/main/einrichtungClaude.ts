// Werkzeuge für die Einrichtung mit Claude (P11; Rückmeldung vom 07.11.2026: „Claude fragt dann einfach nacheinander ‚Hast du
// einen Ordner für deine Analytik?‘ ‚Welche Analytik‘ … und am Ende hat man alles individuell eingerichtet.“). Claude
// sieht selbst nach (Stand der Einrichtung, Ordner, Kopfzeilen einer Excel), schlägt vor und stellt erst ein, wenn die
// Person zugestimmt hat. Nur im MCP-Server der App, nicht im Anschluss für die Claude-App: die Einstellungen gelten je
// Rechner und liegen im Benutzerordner der App. Nichts geht nach außen; gelesen werden nur Namen und Kopfzeilen, nie
// Messdaten.
import { readdirSync, readFileSync, statSync, type Dirent } from 'node:fs'
import { basename, extname, isAbsolute, join, resolve } from 'node:path'
import type { Werkzeug } from './mcp.ts'
import { einrichtungsStand, gedaechtnisAnlegen, wendeRohdatenAn } from './einrichtung.ts'
import { leseEinstellungen, schreibeEinstellungen } from './einstellungen.ts'
import { KATASTER_FELDER, katasterNachZuordnung, leseTabelle, pruefeKatasterZuordnung } from './kataster.ts'
import { ladeProjekteRoh, type VaultQuelle } from './laborbuch.ts'
import { rohdatenOrte } from './rohdaten.ts'
import { findeChemDraw } from './chemdraw.ts'
import { findeMestReNova } from './mestrenova.ts'
import { artMitZuordnung, pruefeRohdatenArten, ROHDATEN_ARTEN } from '../shared/rohdaten.ts'
import { PROJEKT_FARBEN } from '../shared/einrichtung.ts'
import type { Schreibzugriff } from './schreibzugriff.ts'

type Roh = Record<string, unknown>
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const istOrdner = (p: string) => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

// Kennzeichen von Messdaten in einem Ordner, nur an Namen erkannt (nichts wird geöffnet)
function kennzeichen(namen: Dirent[], innen: (n: string) => string[]): string[] {
  const k = new Set<string>()
  for (const d of namen) {
    const n = d.name.toLowerCase()
    if (d.isDirectory() && n.endsWith('.d')) k.add('Agilent-Messungen (.d)')
    if (n.endsWith('.raw')) k.add('Thermo-Rohdaten (.raw)')
    if (/\.(mzml|mzxml)$/.test(n)) k.add('mzML/mzXML')
    if (n.endsWith('.zip')) k.add('ZIP-Archive')
    if (n.endsWith('.mnova')) k.add('MestReNova (.mnova)')
    if (/\.(jdx|dx)$/.test(n)) k.add('JCAMP-DX')
    if (n.endsWith('.xlsx')) k.add('Excel (.xlsx)')
  }
  // Bruker (TopSpin): acqus in einem nummerierten Ordner, hier oder eine Ebene tiefer (NMR\ST201\1\acqus); nur ein paar
  // Ordner als Stichprobe
  for (const d of namen.filter((x) => x.isDirectory()).slice(0, 6)) {
    const drin = innen(d.name)
    const nummern = drin.filter((n) => /^\d+$/.test(n)).slice(0, 2)
    if (drin.includes('acqus') || nummern.some((n) => innen(join(d.name, n)).includes('acqus'))) {
      k.add('Bruker-NMR (TopSpin)')
      break
    }
  }
  return [...k]
}

// Netzwerkpfade (\\Rechner\Freigabe) nicht: dort meldete Windows sich mit dem Konto an (Prüfung vom 08.11.2026)
const netzwerk = (p: string) => /^[\\/]{2}/.test(p)

function ordnerAnsehen(pfad: string): string {
  if (netzwerk(pfad)) return 'Netzwerkpfade sieht die Einrichtung nicht an; bitte einen Ordner auf diesem Rechner (z. B. im Nextcloud-Ordner).'
  if (!isAbsolute(pfad) || !istOrdner(pfad)) return `Den Ordner ${pfad} gibt es nicht (oder es ist kein absoluter Pfad).`
  let alle: Dirent[]
  try {
    alle = readdirSync(pfad, { withFileTypes: true }).filter((d) => !d.name.startsWith('.') && !d.name.startsWith('~$'))
  } catch (e) {
    return `Der Ordner ${pfad} lässt sich nicht lesen: ${(e as Error).message}`
  }
  const ordner = alle.filter((d) => d.isDirectory())
  const dateien = alle.filter((d) => d.isFile())
  const endungen = new Map<string, number>()
  for (const d of dateien) endungen.set(extname(d.name).toLowerCase() || '(ohne)', (endungen.get(extname(d.name).toLowerCase() || '(ohne)') ?? 0) + 1)
  const zeilen = [`Ordner ${pfad}: ${ordner.length} Unterordner, ${dateien.length} Dateien.`]
  if (endungen.size) zeilen.push(`Dateien nach Endung: ${[...endungen].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, n]) => `${e} ${n}`).join(', ')}.`)
  if (dateien.length) zeilen.push(`Beispiele: ${dateien.slice(0, 12).map((d) => d.name).join(', ')}${dateien.length > 12 ? ' …' : ''}`)
  if (ordner.length) zeilen.push('Unterordner (Zahl der Einträge darin, Kennzeichen):')
  for (const o of ordner.slice(0, 60)) {
    let innen: Dirent[] = []
    try {
      innen = readdirSync(join(pfad, o.name), { withFileTypes: true }).slice(0, 400)
    } catch {
      zeilen.push(`- ${o.name}: nicht lesbar`)
      continue
    }
    const k = kennzeichen(innen, (n) => {
      try {
        return readdirSync(join(pfad, o.name, n)).slice(0, 50)
      } catch {
        return []
      }
    })
    const bsp = innen.slice(0, 3).map((d) => d.name).join(', ')
    zeilen.push(`- ${o.name}: ${innen.length}${innen.length >= 400 ? '+' : ''} Einträge${k.length ? `, ${k.join(', ')}` : ''}${bsp ? ` (z. B. ${bsp})` : ''}`)
  }
  if (ordner.length > 60) zeilen.push(`… und ${ordner.length - 60} weitere Unterordner.`)
  return zeilen.join('\n')
}

const spaltenName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)))

function tabelleAnsehen(datei: string, zeilenZahl: number): string {
  if (netzwerk(datei) || !isAbsolute(datei) || !/\.(xlsx|csv)$/i.test(datei)) return 'Bitte den absoluten Pfad einer .xlsx- oder .csv-Datei auf diesem Rechner angeben.'
  let blaetter: { blatt: string; zeilen: string[][] }[]
  try {
    blaetter = leseTabelle(datei)
  } catch (e) {
    return `Die Datei ${datei} lässt sich nicht lesen: ${(e as Error).message}`
  }
  const aus = [`${basename(datei)}: ${blaetter.length} Blätter.`]
  for (const b of blaetter.slice(0, 20)) {
    const breite = Math.min(15, Math.max(0, ...b.zeilen.slice(0, zeilenZahl).map((z) => z.length)))
    aus.push(`\nBlatt „${b.blatt}“, ${b.zeilen.length} Zeilen. Erste ${Math.min(zeilenZahl, b.zeilen.length)} Zeilen (Spalten wie in Excel):`)
    if (!breite) continue
    aus.push(`| Zeile | ${Array.from({ length: breite }, (_, i) => spaltenName(i)).join(' | ')} |`)
    b.zeilen.slice(0, zeilenZahl).forEach((z, i) => aus.push(`| ${i + 1} | ${Array.from({ length: breite }, (_, j) => (z[j] ?? '').replace(/\|/g, '/').slice(0, 30)).join(' | ')} |`))
  }
  if (blaetter.length > 20) aus.push(`… und ${blaetter.length - 20} weitere Blätter.`)
  return aus.join('\n')
}

// Stand in Sätzen, nach den acht Schritten der Einrichtung
function standText(vault: string, quelle: VaultQuelle | null): string {
  const s = einrichtungsStand(vault, quelle)
  const e = leseEinstellungen()
  const orte = rohdatenOrte(vault)
  const ja = (b: boolean | null | undefined) => (b ? 'ja' : 'nein')
  const projekte = ladeProjekteRoh(vault)
  const verbunden = e.apps ?? []
  const gefunden = [findeChemDraw() ? 'ChemDraw' : '', findeMestReNova() ? 'MestReNova' : ''].filter(Boolean)
  const anschluss = s.claudeApp.anschluss
  return [
    'Stand der Einrichtung auf diesem Rechner:',
    `1. Claude: Claude Code ${s.claude.pfad ? `gefunden (${s.claude.pfad})` : 'nicht gefunden'}; Claude Code außerhalb der App mit dem Gedächtnis verbunden: ${ja(s.claude.gedaechtnis)}.`,
    `2. Laborbuch: Ordner ${s.laborbuch.pfad ?? '—'} (${s.laborbuch.eintraege} Einträge); Name der Person: ${s.person ?? 'nicht eingetragen'}.`,
    `3. Rohdaten: Hauptordner ${orte.wurzel}${s.rohdaten.quelle === 'einstellung' ? ' (in der Einrichtung gewählt)' : ' (Vorgabe: neben dem Laborbuch-Ordner)'}; Rohdatenordner: ${
      s.rohdaten.ordner.map((o) => `${o.name} (${o.da ? 'da' : 'fehlt'}, Art ${artMitZuordnung(o.name, orte.arten)}${orte.arten && Object.keys(orte.arten).some((k) => k.toLowerCase() === o.name.toLowerCase()) ? ', eingestellt' : ', nach dem Namen'})`).join(', ') || 'keine'
    }; weitere Unterordner im Hauptordner: ${s.rohdaten.unterordner.filter((u) => !s.rohdaten.ordner.some((o) => o.name === u)).slice(0, 30).join(', ') || 'keine'}.`,
    `4. Chemikalien: Bestandslisten: ${(s.kataster.dateien ?? []).join('; ') || 'keine gefunden'}; mit fester Spaltenzuordnung: ${(e.kataster ?? []).map((z) => `${basename(z.datei)} (${Object.entries(z.spalten).map(([f, sp]) => `${f} ${sp}`).join(', ')})`).join('; ') || 'keine (die App erkennt die Spalten selbst)'}.`,
    `5. Projekte: ${projekte.map((p) => p.name).join(', ') || 'keine'}; Nummern: ${s.nummer.kuerzel ? `Kürzel ${s.nummer.kuerzel}${s.nummer.ausEintraegen ? ' (aus den Einträgen, nicht mehr änderbar)' : ' (Laborbuch noch leer, änderbar)'}, nächste ${s.nummer.naechste}` : 'noch kein Kürzel (Pflicht; die Person wählt es, z. B. ihre Initialen; nicht selbst festlegen)'}.`,
    `6. Programme: verbunden ${verbunden.map((a) => a.name).join(', ') || 'keine'}; auf dem Rechner gefunden: ${gefunden.join(', ') || 'weder ChemDraw noch MestReNova'}. Verbinden geht nur über den Knopf „Apps verbinden“ in der Zeile „Programme“.`,
    `7. Gedächtnis und Cowork: Anweisungsdatei ${s.gedaechtnis?.anweisung ?? 'fehlt'}, INDEX.md ${ja(s.gedaechtnis?.index)}, Gemeinsam/ ${ja(s.gedaechtnis?.gemeinsam)}, Projektseiten ${s.gedaechtnis?.projekte.map((p) => `${p.name} ${p.seite ? 'da' : 'fehlt'}`).join(', ') || '—'}; Claude-App ${s.claudeApp.da ? 'da' : 'nicht gefunden'}, Anschluss ${anschluss ? `${anschluss.version}${anschluss.aktiv ? '' : ' (aus)'}` : 'nicht installiert'}, mitgeliefert ${s.claudeApp.mitgeliefert ?? '—'} (Knopf „Anschluss installieren“ bzw. „Anschluss erneuern“ in der Einrichtung).`,
    `8. Abgeschlossen: ${ja(s.eingerichtet)}.`
  ].join('\n')
}

export function einrichtungsWerkzeuge(vault: string, schreiben: Schreibzugriff, quelle: VaultQuelle | null, geaendert: () => void): Werkzeug[] {
  return [
    {
      name: 'einrichtung_lesen',
      beschreibung:
        'Einrichtung der Laborbuch-App: zeigt den Stand auf diesem Rechner nach den acht Schritten (Claude, Laborbuch und Name, Rohdatenordner mit Art der Analytik, Bestandslisten der Chemikalien mit Spaltenzuordnung, Projekte und Nummern, Programme, Gedächtnis und Cowork, abgeschlossen). Am Anfang der Einrichtung und nach jedem Einstellen lesen.',
      schema: { type: 'object', properties: {} },
      ausfuehren: async () => standText(vault, quelle)
    },
    {
      name: 'ordner_ansehen',
      beschreibung:
        'Einrichtung: zeigt einen Ordner auf diesem Rechner (absoluter Pfad): Unterordner mit Zahl der Einträge und Kennzeichen von Messdaten (Bruker-NMR, Agilent .d, Thermo .raw, mzML, ZIP …), Dateien nach Endung, Beispiele. Liest nur Namen, öffnet keine Datei. Zum Finden der Rohdatenordner und der Bestandslisten.',
      schema: { type: 'object', properties: { pfad: { type: 'string', description: 'absoluter Pfad, z. B. C:\\Users\\name\\Nextcloud' } }, required: ['pfad'] },
      ausfuehren: async (a) => ordnerAnsehen(resolve(text(a.pfad)))
    },
    {
      name: 'tabelle_ansehen',
      beschreibung:
        'Einrichtung: zeigt eine Excel- oder CSV-Datei (.xlsx, .csv, absoluter Pfad): Blätter und ihre ersten Zeilen mit Spaltenbuchstaben wie in Excel. Zum Zuordnen der Spalten einer Bestandsliste (Name, CAS, Menge, Lagerort …).',
      schema: { type: 'object', properties: { datei: { type: 'string' }, zeilen: { type: 'number', description: 'wie viele Zeilen je Blatt (Standard 8, höchstens 30)' } }, required: ['datei'] },
      ausfuehren: async (a) => tabelleAnsehen(resolve(text(a.datei)), Math.min(30, Math.max(1, Number(a.zeilen) || 8)))
    },
    {
      name: 'einrichtung_setzen',
      beschreibung: `Einstellungen der App: stellt ein, was die Person im Gespräch gewünscht oder bestätigt hat (nie ungefragt); außerhalb des Gesprächs der Einrichtung fragt die App vorher mit „Erlauben“. Teile, alle optional: person (Name, so nennst du sie); kuerzel (Kürzel der Nummern, ein bis vier Großbuchstaben, nur solange das Laborbuch leer ist); rohdaten = { hauptordner (absoluter Pfad, nur zusammen mit ordner), ordner (Namen der Rohdatenordner darin), arten ({ Ordnername: Art }, Arten: ${ROHDATEN_ARTEN.join(', ')}; ergänzt die bisherigen) }, auch nur ordner oder nur arten; kataster = Liste { datei (absoluter Pfad .xlsx oder .csv), blaetter (optional, Namen), kopfzeile (Zeile der Spaltenköpfe wie in Excel und tabelle_ansehen, 1 = erste; fehlt: keine), spalten ({ ${KATASTER_FELDER.join(', ')} } als Buchstaben wie A, name muss sein), quelle (kurzer Name der Liste) }, ergänzt die bisherigen (eine Liste mit derselben Datei wird ersetzt), oder null (alle zurück zur Erkennung durch die App); projekt = { name } (neues Projekt); gedaechtnis = { gebiet, projekte (Text, mit Komma getrennt), sprache (Deutsch oder Englisch), wuensche } legt das Gerüst des Gedächtnisses an, nur was fehlt. Die Antwort sagt, was eingestellt ist (bei kataster mit Probe der gelesenen Einträge).`,
      schema: {
        type: 'object',
        properties: {
          person: { type: 'string' },
          kuerzel: { type: 'string' },
          rohdaten: { type: 'object' },
          kataster: { type: ['array', 'null'] },
          projekt: { type: 'object' },
          gedaechtnis: { type: 'object' }
        }
      },
      ausfuehren: async (a) => {
        const zeilen: string[] = []
        const fehler: string[] = []
        if (a.person !== undefined) {
          const r = await schreiben.setzePerson(a.person)
          if ('fehler' in r) fehler.push(`Name: ${r.fehler}`)
          else zeilen.push(`Eingestellt: Name ${r.person}.`)
        }
        if (a.kuerzel !== undefined) {
          const k = text(a.kuerzel)
          if (!/^[A-Z]{1,4}$/.test(k)) fehler.push('Kürzel: ein bis vier Großbuchstaben, z. B. ST.')
          else if (einrichtungsStand(vault, quelle).nummer.ausEintraegen) fehler.push('Kürzel: das Laborbuch hat schon Einträge; das Kürzel kommt aus ihnen.')
          else {
            schreibeEinstellungen({ kuerzel: k })
            zeilen.push(`Eingestellt: Kürzel ${k} (nächste Nummer ${einrichtungsStand(vault, quelle).nummer.naechste}).`)
          }
        }
        if (a.rohdaten !== undefined) {
          // Teile einzeln (Prüfung vom 08.11.2026): nur arten ändert nur die Arten (ergänzt, der Hauptordner bleibt, wie
          // er ist); ein neuer Hauptordner nur zusammen mit seinen Ordnern; nur ordner gelten im bisherigen Hauptordner
          const r = (a.rohdaten && typeof a.rohdaten === 'object' ? a.rohdaten : {}) as Roh
          const ordner = Array.isArray(r.ordner) ? r.ordner.map(text).filter(Boolean) : null
          const wurzel = text(r.hauptordner) ? resolve(text(r.hauptordner)) : ordner ? (leseEinstellungen().rohdatenWurzel ?? rohdatenOrte(vault).wurzel) : null
          const arten = r.arten !== undefined ? pruefeRohdatenArten(r.arten) : null
          if (text(r.hauptordner) && !ordner) fehler.push('Rohdaten: zu einem neuen Hauptordner bitte auch die Ordner darin angeben (ordner).')
          else if (wurzel && (!isAbsolute(wurzel) || /^[\\/]{2}/.test(wurzel) || !istOrdner(wurzel))) fehler.push(`Rohdaten: den Hauptordner ${wurzel} gibt es nicht (oder es ist ein Netzwerkpfad).`)
          else if (wurzel && ordner && (!ordner.length || ordner.length > 80 || ordner.some((n) => /[\\/]/.test(n) || n === '.' || n === '..' || !istOrdner(join(wurzel, n)))))
            fehler.push(`Rohdaten: nicht alle Ordner liegen in ${wurzel} (${ordner.filter((n) => !istOrdner(join(wurzel, n))).join(', ')}).`)
          else if (r.arten !== undefined && Object.keys(arten!).length !== Object.keys((r.arten as Roh) ?? {}).length)
            fehler.push(`Rohdaten: unbekannte Art; erlaubt sind ${ROHDATEN_ARTEN.join(', ')}.`)
          else if (!wurzel && !arten) fehler.push('Rohdaten: hauptordner mit ordner, nur ordner oder nur arten angeben.')
          else {
            const e = schreibeEinstellungen({
              ...(wurzel && ordner ? { rohdatenWurzel: wurzel, rohdatenOrdner: ordner } : {}),
              ...(arten ? { rohdatenArten: { ...(leseEinstellungen().rohdatenArten ?? {}), ...arten } } : {})
            })
            wendeRohdatenAn(e)
            const o = rohdatenOrte(vault)
            zeilen.push(`Eingestellt: Rohdaten in ${o.wurzel}, Ordner ${o.ordner.map((n) => `${n} (${artMitZuordnung(n, o.arten)})`).join(', ')}.`)
          }
        }
        if (a.kataster !== undefined) {
          if (a.kataster === null) {
            schreibeEinstellungen({ kataster: undefined })
            zeilen.push('Eingestellt: Bestandslisten wieder ohne feste Zuordnung (die App erkennt die Spalten selbst).')
          } else {
            const z = pruefeKatasterZuordnung(a.kataster)
            const roh = Array.isArray(a.kataster) ? a.kataster.length : 0
            const fehlt = z.filter((x) => {
              try {
                return !statSync(x.datei).isFile()
              } catch {
                return true
              }
            })
            if (!z.length || z.length !== roh) fehler.push('Kataster: jede Liste braucht datei (absoluter Pfad .xlsx) und spalten mit mindestens name (Buchstaben wie A).')
            else if (fehlt.length) fehler.push(`Kataster: diese Dateien gibt es nicht: ${fehlt.map((x) => x.datei).join(', ')}.`)
            else {
              // Probe: so viele Einträge liest die App damit, die ersten als Beispiel
              const proben: string[] = []
              for (const x of z) {
                try {
                  const st = katasterNachZuordnung(leseTabelle(x.datei), x)
                  proben.push(`${basename(x.datei)}: ${st.length} Einträge${st.length ? `, z. B. ${st.slice(0, 3).map((s) => `${s.name}${s.cas ? ` (${s.cas})` : ''}, ${s.ort}${s.menge ? `, ${s.menge}` : ''}`).join('; ')}` : ''}`)
                } catch (e) {
                  proben.push(`${basename(x.datei)}: nicht lesbar (${(e as Error).message})`)
                }
              }
              // ergänzt: eine Liste mit derselben Datei wird ersetzt, die übrigen bleiben (null setzt alle zurück)
              const gleich = (p: string, q: string) => p.replace(/\\/g, '/').toLowerCase() === q.replace(/\\/g, '/').toLowerCase()
              const alle = [...(leseEinstellungen().kataster ?? []).filter((x) => !z.some((y) => gleich(x.datei, y.datei))), ...z]
              schreibeEinstellungen({ kataster: alle })
              zeilen.push(`Eingestellt: ${z.length} Bestandsliste(n) mit fester Spaltenzuordnung (zusammen ${alle.length}). ${proben.join(' · ')}`)
            }
          }
        }
        if (a.projekt !== undefined) {
          const p = (a.projekt && typeof a.projekt === 'object' ? a.projekt : {}) as Roh
          const vergeben = ladeProjekteRoh(vault).map((x) => x.farbe.toLowerCase())
          const farbe = PROJEKT_FARBEN.find((f) => !vergeben.includes(f.toLowerCase())) ?? PROJEKT_FARBEN[vergeben.length % PROJEKT_FARBEN.length]
          const r = await schreiben.neuesProjekt({ name: text(p.name), farbe })
          if ('fehler' in r) fehler.push(`Projekt: ${r.fehler}`)
          else zeilen.push(`Eingestellt: Projekt ${text(p.name)} angelegt.`)
        }
        if (a.gedaechtnis !== undefined) {
          const r = await gedaechtnisAnlegen(vault, schreiben, a.gedaechtnis)
          if ('fehler' in r) fehler.push(`Gedächtnis: ${r.fehler}`)
          else zeilen.push(`Eingestellt: Gedächtnis ${r.angelegt.length ? `angelegt: ${r.angelegt.join(', ')}` : 'war schon vollständig'}${r.hinweis ? ` (${r.hinweis})` : ''}.`)
        }
        if (zeilen.length) geaendert()
        if (!zeilen.length && !fehler.length) return 'Nichts angegeben; Teile: person, kuerzel, rohdaten, kataster, projekt, gedaechtnis.'
        if (fehler.length && !zeilen.length) throw new Error(fehler.join(' '))
        return [...zeilen, ...fehler.map((f) => `Nicht eingestellt: ${f}`)].join('\n')
      }
    }
  ]
}
