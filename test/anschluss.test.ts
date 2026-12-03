import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { teileAppWissen } from '../src/main/appWissen.ts'
import { anweisungsMarke, gueltigerName } from '../src/shared/person.ts'

// Der Anschluss für die Claude-App spricht MCP über stdio: eine Nachricht je Zeile, Antworten ebenso, Benachrichtigungen
// ohne Antwort; die Werkzeuge sind dieselben wie im Chat der App
test('Anschluss: initialize, Werkzeugliste, Werkzeug, unbekannte Methode, Benachrichtigung über stdio', async () => {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), 'lbanschluss-'))
  const vault = path.join(wurzel, 'Claude')
  fs.mkdirSync(path.join(vault, 'Laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'INDEX.md'), '# INDEX\n\nEinstieg.\n')
  fs.writeFileSync(path.join(vault, 'ANWEISUNGEN.md'), '# Anweisungen\n\nKurz antworten.\n')
  // der längste Name, den die Einrichtung erlaubt (40 Zeichen): die Anleitung wird damit länger und muss trotzdem in
  // 4096 Zeichen passen
  const name = 'Maximiliane-Sophie Alexandra von Hohenbe'
  assert.equal(name.length, 40)
  assert.equal(gueltigerName(name), name)
  fs.mkdirSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
  fs.writeFileSync(path.join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ person: name }))
  const md = path.join('resources', 'anleitung', 'Anleitung_fuer_Claude.md')
  const p = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', path.join('src', 'anschluss', 'server.ts')], {
    env: { ...process.env, LABORBUCH_VAULT: vault, LABORBUCH_ANLEITUNG: md },
    stdio: ['pipe', 'pipe', 'pipe']
  })
  const zeilen: Record<string, any>[] = []
  let puffer = ''
  p.stdout.setEncoding('utf8')
  p.stdout.on('data', (d: string) => {
    puffer += d
    let i
    while ((i = puffer.indexOf('\n')) >= 0) {
      zeilen.push(JSON.parse(puffer.slice(0, i)))
      puffer = puffer.slice(i + 1)
    }
  })
  const warte = async (n: number) => {
    for (let k = 0; k < 200 && zeilen.length < n; k++) await new Promise((r) => setTimeout(r, 25))
  }
  const sende = (o: unknown) => p.stdin.write(JSON.stringify(o) + '\n')
  try {
    sende({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } })
    sende({ jsonrpc: '2.0', method: 'notifications/initialized' })
    sende({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    sende({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'notiz_lesen', arguments: { datei: 'INDEX.md' } } })
    sende({ jsonrpc: '2.0', id: 4, method: 'gibt/es/nicht' })
    sende({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'anleitung_lesen', arguments: {} } })
    await warte(5)
    const alle = new Map(zeilen.map((z) => [z.id, z]))
    const nach = {
      get: (id: number) => {
        const z = alle.get(id)
        assert.ok(z, `Antwort ${id} fehlt`)
        return z
      }
    }
    assert.equal(zeilen.length, 5)
    assert.equal(nach.get(1).result.serverInfo.name, 'laborbuch')
    const ins: string = nach.get(1).result.instructions
    assert.match(ins, /^Du arbeitest über den Laborbuch-Anschluss in der Claude-App/)
    assert.match(ins, /liest du ANWEISUNGEN\.md und INDEX\.md zu Beginn mit notiz_lesen/)
    // Hinweis und Kern der mitgelieferten Anleitung stehen ganz in den ersten 4096 Zeichen (so weit liest Claude Code)
    const kern = teileAppWissen(fs.readFileSync(md, 'utf8')).kern
    const kernEnde = kern.slice(-60)
    assert.ok(!kernEnde.includes('[Name]'))
    assert.ok(ins.includes(kernEnde), 'Ende des Kerns fehlt')
    assert.ok(ins.indexOf(kernEnde) + kernEnde.length <= 4096, `Kern endet bei ${ins.indexOf(kernEnde) + kernEnde.length}`)
    assert.ok(!ins.includes('[Name]'))
    assert.ok(ins.includes(name))
    // danach, wo nicht gekürzt wird: Ausführlich, Anweisungen, INDEX.md
    assert.match(ins, /## Ausführlich/)
    assert.match(ins, new RegExp(`<${anweisungsMarke(name)} datei="ANWEISUNGEN.md">\n# Anweisungen`))
    assert.match(ins, /<gedaechtnis-einstieg datei="INDEX.md">/)
    const anl = nach.get(5).result.content[0].text
    assert.match(anl, /^Anleitung_fuer_Claude\.md, Abschnitt „Ausführlich“:/)
    assert.ok(anl.includes(name))
    assert.ok(!anl.includes('[Name]'))
    const namen = nach.get(2).result.tools.map((t: { name: string }) => t.name)
    for (const n of ['eintrag_lesen', 'gedaechtnis_suchen', 'notiz_lesen', 'gedaechtnis_eintragen', 'gedaechtnis_korrigieren']) assert.ok(namen.includes(n), n)
    assert.match(nach.get(3).result.content[0].text, /^INDEX\.md, Zeilen 1 bis 4 von 4/)
    assert.equal(nach.get(4).error.code, -32601)
  } finally {
    p.stdin.end()
    await new Promise((r) => p.on('exit', r))
    fs.rmSync(wurzel, { recursive: true, force: true })
  }
})
