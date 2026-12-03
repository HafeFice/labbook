import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beobachteLaborbuch, ordnerAusPfad } from '../src/main/beobachter.ts'

test('Beobachter: Pfad → Eintragsordner, Zwischendateien zählen nicht', () => {
  assert.equal(ordnerAusPfad('ST201\\ST201.md'), 'ST201')
  assert.equal(ordnerAusPfad('ST201/Dateien/Foto.jpg'), 'ST201')
  assert.equal(ordnerAusPfad('reihenfolge.json'), null)
  assert.equal(ordnerAusPfad('Start.md'), undefined)
  assert.equal(ordnerAusPfad('ST201\\.ST201.md.~lb-1a2b3c4d'), undefined)
  assert.equal(ordnerAusPfad('ST201\\.ST201.md.~4711'), undefined)
  assert.equal(ordnerAusPfad('_Werkzeuge\\x.py'), undefined)
  assert.equal(ordnerAusPfad('.obsidian\\workspace.json'), undefined)
})

test('Beobachter: Änderung von außen kommt einmal je Eintrag an', async () => {
  const vault = mkdtempSync(join(tmpdir(), 'lb-beob-'))
  mkdirSync(join(vault, 'Laborbuch', 'ST201'), { recursive: true })
  const gemeldet: (string | null)[] = []
  const stopp = beobachteLaborbuch(vault, (o) => gemeldet.push(o), 150)
  try {
    await new Promise((r) => setTimeout(r, 100))
    writeFileSync(join(vault, 'Laborbuch', 'ST201', 'ST201.md'), '---\nnr: ST201\n---\n')
    writeFileSync(join(vault, 'Laborbuch', 'ST201', 'ST201.md'), '---\nnr: ST201\ntitel: erfunden\n---\n')
    writeFileSync(join(vault, 'Laborbuch', 'ST201', '.ST201.md.~lb-00000000'), 'x')
    for (let i = 0; i < 40 && !gemeldet.length; i++) await new Promise((r) => setTimeout(r, 50))
    await new Promise((r) => setTimeout(r, 300))
    assert.deepEqual(gemeldet, ['ST201'])
  } finally {
    stopp()
    rmSync(vault, { recursive: true, force: true })
  }
})
