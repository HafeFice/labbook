import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { APP_WISSEN_DATEI, KERN_MAX, appWissen, setzeAppWissenOrte, teileAppWissen } from '../src/main/appWissen.ts'
import { antwortText, laborbuchWerkzeuge } from '../src/main/werkzeuge.ts'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'

const MD = path.join('resources', 'anleitung', APP_WISSEN_DATEI)

// Die Anleitung kommt mit der App (Wunsch vom 08.11.2026). Ihr Kern geht als Anweisung des MCP-Servers an
// Claude, die Claude Code auf 4096 Zeichen kürzt; der Anschluss stellt noch den Hinweis zur Oberfläche davor
test('Anleitung: Kern höchstens KERN_MAX Zeichen, Ausführlich vorhanden, Kommentare für Entwickler weg (08.11.2026)', () => {
  const t = teileAppWissen(fs.readFileSync(MD, 'utf8'))
  assert.ok(t.kern.length > 1000)
  assert.ok(t.kern.length <= KERN_MAX, `Kern hat ${t.kern.length} Zeichen, höchstens ${KERN_MAX}`)
  assert.match(t.kern, /^# Laborbuch-App/)
  assert.match(t.kern, /nur über diese Werkzeuge/)
  assert.match(t.kern, /anleitung_lesen/)
  assert.match(t.ausfuehrlich, /^## Ausführlich/)
  assert.ok(!/<!--|SCHNITT/.test(t.kern + t.ausfuehrlich))
  // keine echten Eintragsnummern im Repository
  assert.ok(!/\bST[01]\d{2}\b/.test(t.kern + t.ausfuehrlich))
  // ohne Schnitt alles als Kern, Windows-Zeilenenden wie Unix
  assert.deepEqual(teileAppWissen('<!-- x -->\r\nA\r\nB'), { kern: 'A\nB', ausfuehrlich: '' })
})

// Nennt die Anleitung ein Werkzeug oder einen Parameter, den es nicht (mehr) gibt, fällt das hier auf
test('Anleitung: jedes genannte Werkzeug und jeder Parameter mit Unterstrich gibt es (08.11.2026)', () => {
  const t = teileAppWissen(fs.readFileSync(MD, 'utf8'))
  const werkzeuge = laborbuchWerkzeuge(os.tmpdir(), {} as Schreibzugriff, () => undefined)
  const namen = new Set(werkzeuge.map((w) => w.name))
  const parameter = new Set<string>()
  const sammle = (o: unknown): void => {
    if (!o || typeof o !== 'object') return
    const p = (o as { properties?: Record<string, unknown> }).properties
    if (p) for (const [k, v] of Object.entries(p)) {
      parameter.add(k)
      sammle(v)
    }
    const items = (o as { items?: unknown }).items
    if (items) sammle(items)
  }
  for (const w of werkzeuge) sammle(w.schema)
  const genannt = new Set((t.kern + '\n' + t.ausfuehrlich).match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [])
  const unbekannt = [...genannt].filter((n) => !namen.has(n) && !parameter.has(n))
  assert.deepEqual(unbekannt, [])
  // die wichtigsten kommen vor
  for (const n of ['ansatz_uebernehmen', 'schema_zeichnen', 'datei_ablegen', 'gedaechtnis_suchen', 'gedaechtnis_eintragen', 'eintrag_lesen']) assert.ok(genannt.has(n), n)
  // Werkzeugbeschreibungen gehen an jede Installation: keine echten Eintragsnummern (Beispiele ab ST200)
  const echte = werkzeuge.filter((w) => /\bST[01]\d{2}\b/.test(w.beschreibung + JSON.stringify(w.schema))).map((w) => w.name)
  assert.deepEqual(echte, [])
})

test('Anleitung: fehlt die Datei, sagt der Notfalltext das; anleitung_lesen liefert den Abschnitt Ausführlich (08.11.2026)', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbanleitung-'))
  try {
    const vault = path.join(wurzel, 'Claude')
    fs.mkdirSync(path.join(vault, 'Laborbuch'), { recursive: true })
    const lies = async () => antwortText(await laborbuchWerkzeuge(vault, new Schreibzugriff(vault), () => undefined).find((w) => w.name === 'anleitung_lesen')!.ausfuehren({}))

    setzeAppWissenOrte([path.join(wurzel, 'gibt-es-nicht.md'), null, undefined])
    const notfall = appWissen()
    assert.equal(notfall.datei, null)
    assert.match(notfall.kern, /fehlt in dieser Installation/)
    assert.match(notfall.kern, /nur über diese Werkzeuge/)
    assert.match(await lies(), /fehlt in dieser Installation/)

    // erster lesbarer Ort gilt; eine geänderte Datei gilt ohne Neustart
    const eigene = path.join(wurzel, 'eigene.md')
    fs.writeFileSync(eigene, '# Kern\n<!-- SCHNITT -->\n## Ausführlich\n\nSo soll es sein.\n')
    setzeAppWissenOrte([path.join(wurzel, 'gibt-es-nicht.md'), eigene, MD])
    assert.equal(appWissen().datei, eigene)
    assert.equal(await lies(), 'Anleitung_fuer_Claude.md, Abschnitt „Ausführlich“:\n\n## Ausführlich\n\nSo soll es sein.')
    fs.writeFileSync(eigene, '# Kern 2\n<!-- SCHNITT -->\n## Ausführlich\n\nNeu.\n')
    assert.equal(appWissen().kern, '# Kern 2')

    // eine leere Datei zählt nicht
    fs.writeFileSync(eigene, '<!-- nur ein Kommentar -->\n')
    assert.equal(appWissen().datei, MD)
  } finally {
    setzeAppWissenOrte([MD])
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})
