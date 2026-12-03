import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { artVon, gleicherPfad, liegtIn, rohdatenMuster } from '../src/shared/rohdaten.ts'
import { brukerPeaks, brukerSpektrum, jcampParameter, vorschauLinie } from '../src/shared/bruker.ts'
import { zipLies, zipVerzeichnis } from '../src/main/zip.ts'
import { gespeichertesNmrDokument, inDerNextcloud, innerhalb, lcmsRohdatei, leseNmr, nmrRohdatei, rohdatenOrte, sucheNmrMessungen, sucheRohdaten } from '../src/main/rohdaten.ts'

// ZIP wie aus TopSpin: Einträge gespeichert oder mit Deflate gepackt (Prüfsumme liest die App nicht)
function machZip(dateien: Record<string, Buffer | string>, packen = true): Buffer {
  const teile: Buffer[] = []
  const verzeichnis: Buffer[] = []
  let offset = 0
  for (const [name, inhalt] of Object.entries(dateien)) {
    const roh = Buffer.isBuffer(inhalt) ? inhalt : Buffer.from(inhalt)
    const daten = packen ? deflateRawSync(roh) : roh
    const n = Buffer.from(name)
    const lokal = Buffer.alloc(30)
    lokal.writeUInt32LE(0x04034b50, 0)
    lokal.writeUInt16LE(packen ? 8 : 0, 8)
    lokal.writeUInt32LE(daten.length, 18)
    lokal.writeUInt32LE(roh.length, 22)
    lokal.writeUInt16LE(n.length, 26)
    const zentral = Buffer.alloc(46)
    zentral.writeUInt32LE(0x02014b50, 0)
    zentral.writeUInt16LE(packen ? 8 : 0, 10)
    zentral.writeUInt32LE(daten.length, 20)
    zentral.writeUInt32LE(roh.length, 24)
    zentral.writeUInt16LE(n.length, 28)
    zentral.writeUInt32LE(offset, 42)
    teile.push(lokal, n, daten)
    verzeichnis.push(zentral, n)
    offset += 30 + n.length + daten.length
  }
  const vz = Buffer.concat(verzeichnis)
  const ende = Buffer.alloc(22)
  ende.writeUInt32LE(0x06054b50, 0)
  ende.writeUInt16LE(Object.keys(dateien).length, 8)
  ende.writeUInt16LE(Object.keys(dateien).length, 10)
  ende.writeUInt32LE(vz.length, 12)
  ende.writeUInt32LE(offset, 16)
  return Buffer.concat([...teile, vz, ende])
}

// Erfundenes Spektrum: 4 Punkte von 10 bis 2,5 ppm
const PROCS = '##TITLE= Parameter file\n##$BYTORDP= 0\n##$DTYPP= 0\n##$NC_proc= -1\n##$OFFSET= 10\n##$SF= 400.13\n##$SI= 4\n##$SW_p= 4001.3\n##$XDIM= (0..1)\n4 4\n##END=\n'
const ACQUS = '##$NUC1= <1H>\n##$SOLVENT= <CDCl3>\n##$PULPROG= <zg30>\n##$NS= 16\n##$SFO1= 400.1324\n##$DATE= 1760000000\n'
function int32(werte: number[], gross = false): Buffer {
  const b = Buffer.alloc(werte.length * 4)
  werte.forEach((w, i) => (gross ? b.writeInt32BE(w, i * 4) : b.writeInt32LE(w, i * 4)))
  return b
}

test('Namensregel wie im Obsidian-Modul', () => {
  const m = rohdatenMuster('AB7')!
  for (const name of ['AB-007_A_10.zip', 'AB007', 'ab 7 Test', 'AB7_1H']) assert.ok(m.test(name), name)
  for (const name of ['AB070.zip', 'AB-0071', 'LAB007.raw', 'XAB007']) assert.ok(!m.test(name), name)
  assert.ok(rohdatenMuster('ST201')!.test('ST201 Test 1h 2026-10-15 10-00-00'))
  assert.equal(rohdatenMuster('Probe ohne Nummer'), null)
})

test('Art nach dem Ordner, Pfade ohne Rücksicht auf Schreibweise vergleichen', () => {
  assert.equal(artVon('NMR/ST201_1H.zip'), 'NMR')
  assert.equal(artVon('MS Data/ST201.raw'), 'LCMS')
  assert.equal(artVon('Berichte/x.pdf'), 'sonstiges')
  assert.ok(gleicherPfad('MS Data\\ST201.raw', '/ms data/st201.raw'))
  assert.ok(liegtIn('NMR/ST201_1H/10', 'NMR/st201_1H'))
  assert.ok(liegtIn('NMR/ST201_1H', 'NMR/ST201_1H/'))
  assert.ok(!liegtIn('NMR/ST201_1H_10', 'NMR/ST201_1H'))
})

test('Bruker: Parameter, Skalierung, ppm-Achse, Byte-Reihenfolge, Gleitkomma', () => {
  const p = jcampParameter(PROCS)
  assert.equal(p.SI, '4')
  assert.equal(p.SW_P, '4001.3')
  assert.equal(jcampParameter(ACQUS).NUC1, '1H')
  const s = brukerSpektrum(PROCS, ACQUS, int32([2, 4, -6, 8]), 'Test\n')
  assert.deepEqual([...s.werte], [1, 2, -3, 4])
  assert.equal(s.ppmLinks, 10)
  assert.ok(Math.abs(s.ppmRechts - 2.5) < 1e-9)
  assert.equal(s.kern, '1H')
  assert.equal(s.loesungsmittel, 'CDCl3')
  assert.equal(s.scans, 16)
  assert.equal(s.titel, 'Test')
  assert.equal(s.datum, '2025-10-09')
  const gross = brukerSpektrum(PROCS.replace('BYTORDP= 0', 'BYTORDP= 1'), ACQUS, int32([2, 4, 6, 8], true))
  assert.deepEqual([...gross.werte], [1, 2, 3, 4])
  const f = Buffer.alloc(32)
  ;[0.5, 1.5, 2.5, 3.5].forEach((w, i) => f.writeDoubleLE(w, i * 8))
  assert.deepEqual([...brukerSpektrum(PROCS.replace('DTYPP= 0', 'DTYPP= 2'), ACQUS, f).werte], [0.5, 1.5, 2.5, 3.5])
  assert.throws(() => brukerSpektrum('##$SI= 4\n', ACQUS, int32([1, 2, 3, 4])))
})

test('Peaks aus TopSpin', () => {
  const xml = '<PeakList><PeakList1D><Peak1D F1="7.2600" intensity="1.5e6" type="0"/><Peak1D intensity="20" F1="1.25"/></PeakList1D></PeakList>'
  assert.deepEqual(brukerPeaks(xml), [
    { ppm: 7.26, intensitaet: 1.5e6 },
    { ppm: 1.25, intensitaet: 20 }
  ])
})

test('ZIP lesen: gespeichert und gepackt', () => {
  for (const packen of [true, false]) {
    const zip = machZip({ 'a/acqus': ACQUS, 'a/pdata/1/1r': int32([1, 2, 3, 4]) }, packen)
    const v = zipVerzeichnis(zip)
    assert.deepEqual(
      v.map((e) => e.name),
      ['a/acqus', 'a/pdata/1/1r']
    )
    assert.equal(zipLies(zip, v[0]).toString(), ACQUS)
    assert.deepEqual([...zipLies(zip, v[1])], [...int32([1, 2, 3, 4])])
  }
  assert.throws(() => zipVerzeichnis(Buffer.from('kein zip')))
})

test('Suchen und NMR lesen in einer erfundenen Nextcloud', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-roh-'))
  try {
    const vault = join(wurzel, 'Claude')
    mkdirSync(join(vault, '.obsidian', 'plugins', 'laborbuch'), { recursive: true })
    writeFileSync(join(vault, '.obsidian', 'plugins', 'laborbuch', 'data.json'), JSON.stringify({ nextcloudRelativ: '..', rohdatenOrdner: ['NMR', 'MS Data'] }))
    // Messung als Ordner (direkt) und als ZIP mit zwei Experimentnummern
    const exp = join(wurzel, 'NMR', 'ST201_1H_10')
    mkdirSync(join(exp, 'pdata', '1'), { recursive: true })
    writeFileSync(join(exp, 'acqus'), ACQUS)
    writeFileSync(join(exp, 'pdata', '1', 'procs'), PROCS)
    writeFileSync(join(exp, 'pdata', '1', '1r'), int32([2, 4, 6, 8]))
    writeFileSync(
      join(wurzel, 'NMR', 'ST-201_13C.zip'),
      machZip({
        'ST-201_13C/11/acqus': ACQUS.replace('<1H>', '<13C>'),
        'ST-201_13C/11/pdata/1/procs': PROCS,
        'ST-201_13C/11/pdata/1/1r': int32([10, 20, 30, 40]),
        'ST-201_13C/12/acqus': ACQUS,
        'ST-201_13C/12/fid': 'x'
      })
    )
    writeFileSync(join(wurzel, 'NMR', 'ST2010_1H.zip'), 'gehört zu ST2010')
    mkdirSync(join(wurzel, 'MS Data'))
    writeFileSync(join(wurzel, 'MS Data', 'ST201_A.raw'), 'x')

    const orte = rohdatenOrte(vault)
    const s = sucheRohdaten(orte, 'ST201')
    assert.deepEqual(
      s.funde.map((f) => [f.pfad, f.istOrdner]),
      [
        ['MS Data/ST201_A.raw', false],
        ['NMR/ST-201_13C.zip', false],
        ['NMR/ST201_1H_10', true]
      ]
    )
    assert.deepEqual(s.hinweise, [])

    const ordner = leseNmr(orte, 'NMR/ST201_1H_10')
    assert.ok(!('fehler' in ordner))
    assert.deepEqual([...ordner.werte], [1, 2, 3, 4])
    assert.deepEqual(ordner.experimente, [''])

    const zip = leseNmr(orte, 'NMR/ST-201_13C.zip')
    assert.ok(!('fehler' in zip))
    assert.equal(zip.kern, '13C')
    assert.deepEqual(zip.experimente, ['ST-201_13C/11', 'ST-201_13C/12'])
    assert.deepEqual([...zip.werte], [5, 10, 15, 20])
    const nurFid = leseNmr(orte, 'NMR/ST-201_13C.zip', 'ST-201_13C/12')
    assert.ok('fehler' in nurFid && /verarbeitet/.test(nurFid.fehler))

    assert.ok('fehler' in leseNmr(orte, 'MS Data/ST201_A.raw'))
    assert.equal(innerhalb(orte.wurzel, '../ausserhalb'), null)
    assert.equal(innerhalb(orte.wurzel, join(wurzel, 'NMR')), null)
    assert.ok('fehler' in leseNmr(orte, '../NMR/ST201_1H_10'))
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Vorschau eines Spektrums: schmale Signale bleiben, Werte zwischen 0 und 1', () => {
  const werte = new Float32Array(10000)
  werte[1234] = 500 // ein einzelner schmaler Peak
  werte[8000] = 250
  const l = vorschauLinie(werte, 100)
  assert.equal(l.length, 100)
  assert.equal(Math.max(...l), 1)
  assert.equal(Math.min(...l), 0)
  assert.equal(l[12], 1)
  assert.equal(l[80], 0.5)
  assert.deepEqual(vorschauLinie([], 10), [])
  assert.deepEqual(vorschauLinie([3, 3], 10), [0, 0])
})

test('Daten aus anderen Programmen: Art nach der Endung, nur Daten öffnen, nichts Ausführbares', async () => {
  const { artVonDatei, mitProgrammOeffenbar } = await import('../src/shared/rohdaten.ts')
  assert.equal(artVonDatei('Rechnungen/ST201/opt.cml'), 'Rechnung')
  assert.equal(artVonDatei('Rechnungen/ST201/orca.inp'), 'Rechnung')
  // Zuordnung der Einrichtung gilt auch beim Verknüpfen von Hand (seit 10.11.2026)
  assert.equal(artVonDatei('Spektren/ST201_1H.zip', { spektren: 'NMR' }), 'NMR')
  assert.equal(artVonDatei('Spektren/ST201_1H.zip'), 'sonstiges')
  assert.equal(artVonDatei('NMR/ST201_1H/10'), 'NMR')
  for (const ja of ['a/opt.cml', 'a/b.cjson', 'a/orca.out', 'a/Auswertung.xlsx', 'a/Paper.PDF']) assert.ok(mitProgrammOeffenbar(ja), ja)
  for (const nein of ['a/setup.exe', 'a/gaussian.com', 'a/start.bat', 'a/x.ps1', 'a/x.js', 'a/x.lnk', 'a/seite.html', 'a/ohne_endung']) assert.ok(!mitProgrammOeffenbar(nein), nein)
})

test('Messung für MestReNova: fid aus dem Ordner, aus der ZIP nur die gewählte Messung ausgepackt', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lbmnova-'))
  const zwischen = join(wurzel, 'zwischen')
  try {
    mkdirSync(join(wurzel, 'NMR', 'ST-260_1H', '10'), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'ST-260_1H', '10', 'acqus'), 'x')
    writeFileSync(join(wurzel, 'NMR', 'ST-260_1H', '10', 'fid'), 'f')
    const orte = { wurzel, ordner: ['NMR'] }
    assert.deepEqual(nmrRohdatei(orte, 'NMR/ST-260_1H', '10', zwischen), { datei: join(wurzel, 'NMR', 'ST-260_1H', '10', 'fid') })
    writeFileSync(join(wurzel, 'NMR', 'ST-261.zip'), machZip({ 'ST-261/1/acqus': 'a', 'ST-261/1/fid': 'f1', 'ST-261/2/acqus': 'b', 'ST-261/2/ser': 's2', '../boese': 'x' }))
    const r = nmrRohdatei(orte, 'NMR/ST-261.zip', 'ST-261/2', zwischen)
    assert.ok('datei' in r, JSON.stringify(r))
    assert.equal(r.datei, join(zwischen, 'ST-261', 'ST-261', '2', 'ser'))
    assert.equal(readFileSync(r.datei, 'utf8'), 's2')
    assert.ok(!existsSync(join(zwischen, 'ST-261', 'ST-261', '1')), 'andere Messung nicht ausgepackt')
    assert.ok(!existsSync(join(zwischen, 'boese')) && !existsSync(join(wurzel, 'boese')))
    assert.ok('fehler' in nmrRohdatei(orte, '../ausserhalb', undefined, zwischen))
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})

test('In MestReNova gespeichert: das Dokument zur Messung wird gefunden, aus einem früheren Zwischenordner kopiert', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lbmnova-'))
  const jetzt = join(wurzel, 'app', 'nmr-ausgepackt')
  const frueher = join(wurzel, 'temp', 'laborbuch-nmr')
  const orte = { wurzel, ordner: ['NMR'] }
  const alt = (p: string, s: number) => utimesSync(p, new Date(Date.now() - s * 1000), new Date(Date.now() - s * 1000))
  try {
    // ZIP mit der Messung im Wurzelordner, ausgepackt; noch nichts gespeichert: nichts
    mkdirSync(join(wurzel, 'NMR'), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'ST-262_A_10.zip'), machZip({ acqus: 'a', fid: 'f' }))
    assert.ok('datei' in nmrRohdatei(orte, 'NMR/ST-262_A_10.zip', '', jetzt))
    assert.equal(gespeichertesNmrDokument(orte, 'NMR/ST-262_A_10.zip', '', [jetzt, frueher]), null)
    // früher unter %TEMP% gespeichert: Kopie in den jetzigen Ordner, die wird geöffnet
    mkdirSync(join(frueher, 'ST-262_A_10'), { recursive: true })
    writeFileSync(join(frueher, 'ST-262_A_10', 'Document 1.mnova'), 'alt gespeichert')
    const d = gespeichertesNmrDokument(orte, 'NMR/ST-262_A_10.zip', '', [jetzt, frueher])
    assert.equal(d, join(jetzt, 'ST-262_A_10', 'Document 1.mnova'))
    assert.equal(readFileSync(d!, 'utf8'), 'alt gespeichert')
    // neben der ZIP in der Nextcloud ein neueres mit dem Namen der Messung: das gewinnt; andere Namen zählen nicht
    alt(d!, 60)
    writeFileSync(join(wurzel, 'NMR', 'ST-262_A_10 integriert.mnova'), 'neu')
    writeFileSync(join(wurzel, 'NMR', 'ST-263.mnova'), 'fremd')
    assert.equal(gespeichertesNmrDokument(orte, 'NMR/ST-262_A_10.zip', '', [jetzt, frueher]), join(wurzel, 'NMR', 'ST-262_A_10 integriert.mnova'))
    // Ordner mit zwei Messungen: nur das Dokument im Ordner der gewählten
    for (const e of ['1', '2']) mkdirSync(join(wurzel, 'NMR', 'ST-264', e), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'ST-264', '2', 'Document 1.mnova'), 'zu 2')
    assert.equal(gespeichertesNmrDokument(orte, 'NMR/ST-264', '1', [jetzt]), null)
    assert.equal(gespeichertesNmrDokument(orte, 'NMR/ST-264', '2', [jetzt]), join(wurzel, 'NMR', 'ST-264', '2', 'Document 1.mnova'))
    assert.equal(gespeichertesNmrDokument(orte, '../ausserhalb', '', [jetzt]), null)
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})

test('LC-MS für ein verbundenes Programm: ZIP wird ausgepackt (.raw oder .D), anderes bleibt, wie es ist', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-lcms-'))
  const zwischen = join(wurzel, 'zwischen')
  try {
    mkdirSync(join(wurzel, 'MS Data', 'ST-262.D'), { recursive: true })
    const orte = { wurzel, ordner: ['MS Data'] }
    // Ordner und einzelne Dateien gehen unverändert an das Programm
    assert.deepEqual(lcmsRohdatei(orte, 'MS Data/ST-262.D', zwischen), { datei: join(wurzel, 'MS Data', 'ST-262.D') })
    writeFileSync(join(wurzel, 'MS Data', 'ST-263.raw'), 'roh')
    assert.deepEqual(lcmsRohdatei(orte, 'MS Data/ST-263.raw', zwischen), { datei: join(wurzel, 'MS Data', 'ST-263.raw') })
    // Thermo in einer ZIP: nur die .raw-Datei, nichts außerhalb des Zwischenordners
    writeFileSync(join(wurzel, 'MS Data', 'ST-264.zip'), machZip({ 'ST-264.raw': 'thermo', 'liesmich.txt': 'x', '../boese.raw': 'y' }))
    const r = lcmsRohdatei(orte, 'MS Data/ST-264.zip', zwischen)
    assert.ok('datei' in r, JSON.stringify(r))
    assert.equal(r.datei, join(zwischen, 'ST-264', 'ST-264.raw'))
    assert.equal(readFileSync(r.datei, 'utf8'), 'thermo')
    assert.ok(!existsSync(join(zwischen, 'ST-264', 'liesmich.txt')) && !existsSync(join(zwischen, 'boese.raw')))
    // Agilent in einer ZIP: der ganze .D-Ordner
    writeFileSync(join(wurzel, 'MS Data', 'ST-265.zip'), machZip({ 'Lauf/ST-265.D/AcqData/MSScan.bin': 'scan', 'Lauf/ST-265.D/DAD1.CH': 'uv', 'Lauf/andere.txt': 'z' }))
    const d = lcmsRohdatei(orte, 'MS Data/ST-265.zip', zwischen)
    assert.ok('datei' in d, JSON.stringify(d))
    assert.equal(d.datei, join(zwischen, 'ST-265', 'Lauf', 'ST-265.D'))
    assert.equal(readFileSync(join(d.datei, 'AcqData', 'MSScan.bin'), 'utf8'), 'scan')
    assert.ok(!existsSync(join(zwischen, 'ST-265', 'Lauf', 'andere.txt')))
    // ZIP ohne Messung und Pfade außerhalb
    writeFileSync(join(wurzel, 'MS Data', 'ST-266.zip'), machZip({ 'notiz.txt': 'n' }))
    assert.ok('fehler' in lcmsRohdatei(orte, 'MS Data/ST-266.zip', zwischen))
    assert.ok('fehler' in lcmsRohdatei(orte, '../ausserhalb.zip', zwischen))
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})

test('Hineingezogene Dateien und Ordner: Pfad ab dem Nextcloud-Hauptordner, nur was darin liegt', () => {
  const w = mkdtempSync(join(tmpdir(), 'lbnc-'))
  const nc = join(w, 'Nextcloud')
  mkdirSync(join(nc, 'MS Data', 'AB401 Test 1h'), { recursive: true })
  writeFileSync(join(nc, 'MS Data', 'AB-401_2_TFA.zip'), 'zip')
  writeFileSync(join(w, 'Desktop.txt'), 'außerhalb')
  assert.deepEqual(inDerNextcloud(nc, join(nc, 'MS Data', 'AB-401_2_TFA.zip')), { pfad: 'MS Data/AB-401_2_TFA.zip', ordner: false })
  assert.deepEqual(inDerNextcloud(nc, join(nc, 'MS Data', 'AB401 Test 1h')), { pfad: 'MS Data/AB401 Test 1h', ordner: true })
  assert.equal(inDerNextcloud(nc, join(w, 'Desktop.txt')), null)
  assert.equal(inDerNextcloud(nc, join(nc, 'gibt es nicht.zip')), null)
  assert.equal(inDerNextcloud(nc, 'MS Data/AB-401_2_TFA.zip'), null) // nur absolute Pfade
  assert.equal(inDerNextcloud(nc, nc), null)
  rmSync(w, { recursive: true, force: true })
})

test('Suche über alle NMR-Messungen: Name enthält den Text, ohne Rücksicht auf Striche und Großschreibung, nur NMR-Ordner', () => {
  const wurzel = mkdtempSync(join(tmpdir(), 'lb-nmrsuche-'))
  try {
    mkdirSync(join(wurzel, 'NMR', 'AB-207_18'), { recursive: true })
    mkdirSync(join(wurzel, 'NMR', 'AB207_13C'), { recursive: true })
    writeFileSync(join(wurzel, 'NMR', 'AB-208_1H.zip'), 'x')
    mkdirSync(join(wurzel, 'MS Data', 'AB-207_LCMS.D'), { recursive: true })
    mkdirSync(join(wurzel, 'Spektren', 'AB-207_extra'), { recursive: true })
    const orte = { wurzel, ordner: ['NMR', 'MS Data', 'Spektren'], arten: { Spektren: 'NMR' } }
    const namen = (text: unknown) => sucheNmrMessungen(orte, text).map((x) => x.pfad).sort()
    assert.deepEqual(namen('ab207'), ['NMR/AB-207_18', 'NMR/AB207_13C', 'Spektren/AB-207_extra'])
    assert.deepEqual(namen('AB 208'), ['NMR/AB-208_1H.zip'])
    assert.deepEqual(namen('13c'), ['NMR/AB207_13C'])
    // zu kurz oder kein Text: nichts
    assert.deepEqual(namen('a'), [])
    assert.deepEqual(namen(null), [])
    // höchstens max, mit Änderungszeit
    const eins = sucheNmrMessungen(orte, 'ab', 1)
    assert.equal(eins.length, 1)
    assert.match(eins[0].geaendert, /^\d{4}-\d{2}-\d{2}T/)
  } finally {
    rmSync(wurzel, { recursive: true, force: true })
  }
})
