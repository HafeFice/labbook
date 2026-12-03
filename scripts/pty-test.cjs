// Prüft, ob node-pty in der Laufzeitumgebung von Electron lädt und eine Shell starten kann.
// Aufruf: ELECTRON_RUN_AS_NODE=1 electron scripts/pty-test.cjs
const pty = require('node-pty')

const p = pty.spawn('powershell.exe', ['-NoProfile', '-NoLogo', '-Command', 'Write-Output "pty-test ok"; exit 0'], {
  name: 'xterm-256color',
  cols: 80,
  rows: 10,
  cwd: process.cwd(),
  env: process.env
})
let ausgabe = ''
p.onData((d) => (ausgabe += d))
p.onExit(({ exitCode }) => {
  const gefunden = ausgabe.includes('pty-test ok')
  console.log(`node-pty unter ${process.versions.electron ? 'Electron ' + process.versions.electron : 'Node ' + process.version}: Ausgabe gefunden = ${gefunden}, Exitcode ${exitCode}`)
  process.exit(gefunden ? 0 : 1)
})
setTimeout(() => {
  console.log('Zeitüberschreitung, Ausgabe bisher: ' + JSON.stringify(ausgabe.slice(0, 200)))
  process.exit(1)
}, 20000)
