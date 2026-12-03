import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ende, fehlendePakete, PYTHON_PAKETE, rechnerStand, richtePaketeEin, wingetInstalliere, type Starter } from '../src/main/rechner.ts'

const py = { befehl: 'python', vorne: [] }

test('fehlende Python-Pakete: Modulnamen werden zu den Namen bei pip', async () => {
  const s: Starter = async () => ({ code: 0, text: '["rainbow", "fisher_py"]\n' })
  assert.deepEqual(await fehlendePakete(py, s), ['rainbow-api', 'fisher-py'])
  assert.deepEqual(await fehlendePakete(py, async () => ({ code: 0, text: '[]' })), [])
  // Python antwortet nicht verwertbar
  assert.equal(await fehlendePakete(py, async () => ({ code: 1, text: 'Traceback …' })), null)
})

test('Pakete einrichten: nur bekannte Pakete, für den Nutzer, Fehler als Meldung', async () => {
  const aufrufe: string[][] = []
  const gut: Starter = async (_exe, args) => {
    aufrufe.push(args)
    return { code: 0, text: 'Successfully installed' }
  }
  assert.deepEqual(await richtePaketeEin(py, ['rainbow-api', 'boeses-paket; rm -rf'], gut), { ok: true })
  assert.deepEqual(aufrufe[0], ['-m', 'pip', 'install', '--user', '--disable-pip-version-check', '--no-input', 'rainbow-api'])
  // nichts zu tun: pip läuft gar nicht
  assert.deepEqual(await richtePaketeEin(py, [], gut), { ok: true })
  assert.equal(aufrufe.length, 1)
  const r = await richtePaketeEin({ befehl: 'py', vorne: ['-3'] }, ['numpy'], async (_e, args) => ({ code: 1, text: `${args[0]}\nERROR: kein Netz` }))
  assert.ok('fehler' in r && /kein Netz/.test(r.fehler))
})

test('winget: ohne Rückfragen, „schon installiert“ gilt als gelungen', async () => {
  const aufrufe: string[][] = []
  const s: Starter = async (exe, args) => {
    aufrufe.push([exe, ...args])
    return { code: 0, text: 'Successfully installed' }
  }
  assert.deepEqual(await wingetInstalliere('claude', s), { ok: true })
  assert.equal(aufrufe[0][0], 'winget')
  assert.ok(aufrufe[0].includes('Anthropic.ClaudeCode') && aufrufe[0].includes('--accept-package-agreements') && aufrufe[0].includes('--disable-interactivity'))
  assert.deepEqual(await wingetInstalliere('python', async () => ({ code: 1, text: 'Found an existing package already installed.' })), { ok: true })
  const r = await wingetInstalliere('python', async () => ({ code: 1, text: 'a\nb\nc\nKein Paket gefunden' }))
  assert.ok('fehler' in r && /Kein Paket gefunden/.test(r.fehler))
})

test('Stand des Rechners', async () => {
  const nichts = { python: () => null, chemdraw: () => null, mestrenova: () => null, msconvert: () => null, claude: () => null }
  const leer = await rechnerStand(nichts, async () => ({ code: 0, text: '[]' }))
  assert.equal(leer.python.da, false)
  assert.deepEqual(leer.python.fehlt, PYTHON_PAKETE.map((p) => p.pip))
  assert.equal(leer.claude || leer.chemdraw || leer.mestrenova || leer.proteowizard, false)
  const voll = await rechnerStand({ ...nichts, python: () => py, chemdraw: () => 'C:/x/ChemDraw.exe', claude: () => 'claude.exe' }, async () => ({ code: 0, text: '["scipy"]' }))
  assert.deepEqual(voll.python, { da: true, fehlt: ['scipy'], unklar: false })
  assert.equal(voll.chemdraw && voll.claude, true)
  const stumm = await rechnerStand({ ...nichts, python: () => py }, async () => ({ code: 1, text: '' }))
  assert.deepEqual(stumm.python, { da: true, fehlt: [], unklar: true })
  assert.equal(ende('a\n\n b \nc\nd', 2), 'c | d')
})
