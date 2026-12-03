# Startet die Laborbuch-App im Entwicklungsmodus.
# Lädt den PATH frisch, damit Node.js und Claude Code auch in einem Fenster gefunden werden,
# das vor deren Installation geöffnet wurde.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
Set-Location $PSScriptRoot
# Pakete installieren, wenn sie fehlen oder package-lock.json neuer ist als die letzte Installation (z. B. nach git pull)
$installiert = 'node_modules\.package-lock.json'
if (-not (Test-Path $installiert) -or (Get-Item 'package-lock.json').LastWriteTime -gt (Get-Item $installiert).LastWriteTime) { npm install }
if (-not (Test-Path 'node_modules\electron\path.txt')) { node node_modules/electron/install.js }
npm run dev
