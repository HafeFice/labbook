import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ausAbfrage, ausEreignis, KontingentWaechter, zusammen } from '../src/main/kontingent.ts'
import type { Kontingent } from '../src/shared/typen'

// Antworten in der Form, wie Claude Code 2.1.302 sie am 04.11.2026 geliefert hat (Werte erfunden)
const JETZT = new Date('2026-11-04T14:00:00Z')

test('Kontingent aus get_usage: Prozent und Zeitpunkt je Fenster', () => {
  const k = ausAbfrage(
    {
      subscription_type: 'team',
      rate_limits_available: true,
      rate_limits: {
        five_hour: { utilization: 42, resets_at: '2026-11-04T17:30:00.360895+00:00' },
        seven_day: { utilization: 7, resets_at: '2026-11-11T01:00:00+00:00' },
        seven_day_opus: null
      }
    },
    JETZT
  )
  assert.deepEqual(k, {
    fuenfStunden: { prozent: 42, zurueck: '2026-11-04T17:30:00.360Z' },
    woche: { prozent: 7, zurueck: '2026-11-11T01:00:00.000Z' },
    stand: '2026-11-04T14:00:00.000Z',
    abo: 'team'
  })
  // ohne Abo-Grenzen (API-Schlüssel) oder in anderer Form: nichts
  assert.equal(ausAbfrage({ rate_limits_available: false, rate_limits: null }), null)
  assert.equal(ausAbfrage({ rate_limits_available: true, rate_limits: { five_hour: { utilization: '42' } } }), null)
  assert.equal(ausAbfrage(null), null)
  // ein Fenster ohne Zeitpunkt bleibt, nur ohne „neu ab“
  assert.deepEqual(ausAbfrage({ rate_limits_available: true, rate_limits: { five_hour: { utilization: 5, resets_at: null } } }, JETZT)?.fuenfStunden, { prozent: 5, zurueck: null })
})

test('Kontingent aus rate_limit_event: Anteil wird Prozent, Sekunden werden Zeit', () => {
  const k = ausEreignis(
    {
      status: 'allowed',
      rateLimitType: 'five_hour',
      unifiedWindows: { five_hour: { utilization: 0.14, resetsAt: 1793813400 }, seven_day: { utilization: 1.02, resetsAt: 1794358800 } }
    },
    JETZT
  )
  assert.deepEqual(k?.fuenfStunden, { prozent: 14, zurueck: new Date(1793813400 * 1000).toISOString() })
  // über der Grenze bleibt über 100, damit man es sieht
  assert.equal(k?.woche?.prozent, 102)
  // ohne unifiedWindows (API-Schlüssel, ältere Fassung): nichts
  assert.equal(ausEreignis({ status: 'allowed' }), null)
  assert.equal(ausEreignis('kaputt'), null)
})

test('Kontingent: neuer Stand ersetzt nur, was er mitbringt', () => {
  const alt: Kontingent = { fuenfStunden: { prozent: 10, zurueck: null }, woche: { prozent: 3, zurueck: null }, stand: '2026-11-04T13:00:00.000Z' }
  const neu: Kontingent = { fuenfStunden: { prozent: 20, zurueck: null }, woche: null, stand: '2026-11-04T14:00:00.000Z' }
  assert.deepEqual(zusammen(alt, neu), { fuenfStunden: { prozent: 20, zurueck: null }, woche: { prozent: 3, zurueck: null }, stand: '2026-11-04T14:00:00.000Z' })
})

test('Kontingent: fragt Claude Code ohne Nachricht, merkt sich den Stand und fragt nicht bei jedem Mal', async () => {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'lbkont-'))
  // Ersatz für Claude Code: zählt die Aufrufe, antwortet auf get_usage und endet, wenn die Eingabe zu ist
  const js = path.join(ordner, 'claude-ersatz.js')
  fs.writeFileSync(
    js,
    String.raw`const fs = require('fs')
const zaehler = require('path').join(process.cwd(), 'aufrufe.txt')
fs.appendFileSync(zaehler, process.argv.slice(2).join(' ') + '\n')
let puffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => {
  puffer += d
  for (const z of puffer.split('\n').slice(0, -1)) {
    const m = JSON.parse(z)
    if (m.type === 'control_request' && m.request.subtype === 'get_usage')
      process.stdout.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { subscription_type: 'pro', rate_limits_available: true, rate_limits: { five_hour: { utilization: 33, resets_at: '2026-11-04T17:30:00+00:00' }, seven_day: { utilization: 4, resets_at: '2026-11-11T01:00:00+00:00' } } } } }) + '\n')
  }
  puffer = puffer.slice(puffer.lastIndexOf('\n') + 1)
})
process.stdin.on('end', () => process.exit(0))
`
  )
  const cmd = path.join(ordner, 'claude.cmd')
  fs.writeFileSync(cmd, `@echo off\r\n"${process.execPath}" "${js}" %*\r\n`)
  const gemeldet: Kontingent[] = []
  const w = new KontingentWaechter(process.platform === 'win32' ? cmd : js, ordner, (k) => gemeldet.push(k))
  assert.equal(w.aktuell(), null)
  const k = await w.frage()
  assert.equal(k?.fuenfStunden?.prozent, 33)
  assert.equal(k?.woche?.prozent, 4)
  assert.equal(gemeldet.length, 1)
  // gleich danach noch einmal: kein zweiter Aufruf, derselbe Stand
  assert.equal((await w.frage())?.fuenfStunden?.prozent, 33)
  const aufrufe = fs.readFileSync(path.join(ordner, 'aufrufe.txt'), 'utf8').trim().split('\n')
  assert.equal(aufrufe.length, 1)
  // ohne Werkzeuge und MCP-Server, nur der Datenstrom
  assert.match(aufrufe[0], /-p --input-format stream-json --output-format stream-json --verbose --strict-mcp-config/)
  // ein Gespräch meldet einen neueren Stand: der gilt, die Woche bleibt
  w.ereignis({ unifiedWindows: { five_hour: { utilization: 0.4, resetsAt: 1793813400 } } })
  assert.equal(w.aktuell()?.fuenfStunden?.prozent, 40)
  assert.equal(w.aktuell()?.woche?.prozent, 4)
  // nach dem Neustart der App steht der letzte Stand gleich da
  const w2 = new KontingentWaechter(null, ordner, () => undefined)
  assert.equal(w2.aktuell()?.fuenfStunden?.prozent, 40)
  assert.equal(w2.aktuell()?.abo, 'pro')
  // ohne Claude Code: keine Abfrage, der gemerkte Stand bleibt
  assert.equal((await w2.frage(true))?.fuenfStunden?.prozent, 40)
  // der Ersatz endet kurz nach der Antwort; bis dahin hält er den Ordner
  for (let i = 0; ; i++) {
    try {
      fs.rmSync(ordner, { recursive: true, force: true })
      break
    } catch (x) {
      if (i > 40) throw x
      await new Promise((r) => setTimeout(r, 150))
    }
  }
})

test('Kontingent aus get_usage mit der Liste limits: Einordnung von Claude Code und Wochenlimit je Modell', () => {
  // Form wie bei Claude Code am 17.11.2026 (Werte erfunden)
  const antwort = {
    subscription_type: 'team',
    rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 70, resets_at: '2026-11-17T17:10:00+00:00' },
      seven_day: { utilization: 40, resets_at: '2026-11-18T01:00:00+00:00' },
      limits: [
        { kind: 'session', group: 'session', percent: 78, severity: 'warning', resets_at: '2026-11-17T17:10:00+00:00', scope: null },
        { kind: 'weekly_all', group: 'weekly', percent: 62, severity: 'normal', resets_at: '2026-11-18T01:00:00+00:00', scope: null },
        { kind: 'weekly_scoped', group: 'weekly', percent: 58, severity: 'normal', resets_at: '2026-11-18T00:59:59+00:00', scope: { model: { display_name: 'Fable', id: null }, surface: null } },
        { kind: 'weekly_scoped', group: 'weekly', percent: 5, severity: 'normal', resets_at: null, scope: { model: { display_name: '<b>', id: null } } },
        { kind: 'neu_unbekannt', percent: 12 }
      ]
    }
  }
  const k = ausAbfrage(antwort, JETZT)!
  // die Liste gilt vor den alten Feldern
  assert.deepEqual(k.fuenfStunden, { prozent: 78, zurueck: '2026-11-17T17:10:00.000Z', stufe: 'warnung' })
  assert.deepEqual(k.woche, { prozent: 62, zurueck: '2026-11-18T01:00:00.000Z', stufe: 'normal' })
  // ein Modell mit gültigem Namen, der Name mit Zeichen wie < > fällt weg
  assert.deepEqual(k.modelle, [{ prozent: 58, zurueck: '2026-11-18T00:59:59.000Z', stufe: 'normal', name: 'Fable' }])
  // rate_limit_event bringt keine Modelle mit: die bisherigen bleiben stehen
  const z = zusammen(k, { fuenfStunden: { prozent: 80, zurueck: null }, woche: null, stand: JETZT.toISOString() })
  assert.equal(z.modelle?.[0].name, 'Fable')
  assert.equal(z.fuenfStunden?.prozent, 80)
  // ohne Liste wie bisher
  const alt = ausAbfrage({ rate_limits_available: true, rate_limits: { five_hour: { utilization: 10, resets_at: null }, seven_day: null } }, JETZT)!
  assert.equal(alt.modelle, undefined)
  assert.equal(alt.fuenfStunden?.stufe, undefined)
})
