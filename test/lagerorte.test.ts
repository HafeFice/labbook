import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Schreibzugriff } from '../src/main/schreibzugriff.ts'
import { ladeLagerorte, pruefeLagerEintrag } from '../src/main/lagerorte.ts'

test('Lagerorte: anlegen, ändern, leeren; Unbekanntes fällt weg', async () => {
  const v = fs.mkdtempSync(path.join(os.tmpdir(), 'lblager-'))
  fs.mkdirSync(path.join(v, 'Laborbuch'))
  const s = new Schreibzugriff(v)
  const a = await s.setzeLagerorte('ABCDEFGHIJKLMN', { name: 'Testamid', formel: 'C9H11NO2', orte: [{ ort: 'Box 9', menge: '120 mg', datum: '2026-11-07', unbekannt: 1 }, { ort: '  ' }] })
  assert.ok('lagerorte' in a)
  assert.deepEqual(ladeLagerorte(v), { ABCDEFGHIJKLMN: { name: 'Testamid', formel: 'C9H11NO2', orte: [{ ort: 'Box 9', menge: '120 mg', datum: '2026-11-07' }] } })
  await s.setzeLagerorte('pep:ACD', { orte: [{ ort: 'Gefrierschrank', notiz: 'TFA-Salz' }] })
  assert.equal(Object.keys(ladeLagerorte(v)).length, 2)
  await s.setzeLagerorte('ABCDEFGHIJKLMN', { orte: [] })
  assert.deepEqual(Object.keys(ladeLagerorte(v)), ['pep:ACD'])
  assert.ok('fehler' in (await s.setzeLagerorte('', { orte: [] })))
  assert.equal(pruefeLagerEintrag('x'), null)
  fs.rmSync(v, { recursive: true, force: true })
})
