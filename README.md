# Labbook (Laborbuch)

An electronic lab notebook for synthetic chemistry, for Windows. Each experiment is one entry with a reaction scheme,
a stoichiometry table that calculates amounts as you type, a description with images, linked NMR and LC-MS data and
literature. Entries are plain Markdown files with a YAML header in a folder you choose, so they stay readable without
the app and can be synced with OneDrive, Nextcloud or any other file sync.

![Planning a reaction in the stoichiometry table, then stacking and reordering LC-MS runs](docs/bilder/demo.gif)

[![Full demo, 1:32, with sound: stoichiometry, parallel runs, overview, NMR, LC-MS and Claude](docs/bilder/demo_video.png)](https://github.com/HafeFice/labbook/raw/main/docs/bilder/demo.mp4)

*Full demo (MP4, 1:32, with sound, 4.5 MB): click the picture to download it. All entries, spectra and runs in the
demo are invented.*

An AI assistant (Claude, by Anthropic) can be connected through Claude Code. It is optional; everything else works
without it and without any network connection.

*Status: in daily use in one research group since October 2026; first public release 1.0.0. In the German interface
the app is called Laborbuch. Deutsch: [Anleitung](docs/ANLEITUNG.md).*

![An entry: reaction scheme, stoichiometry table and the Claude panel](docs/bilder/eintrag.png)

*All screenshots show the invented example lab book used by the interface test (German interface; English is
available).*

## What it does

- **Entries** with a fixed header (number, title, project, date), reaction scheme, stoichiometry, products,
  description, images, measurement data, literature, timers and more, arranged as modules.
- **Stoichiometry** with equivalents as the reference: masses, volumes and amounts follow from the reference substance;
  content (%), density and concentration are taken into account. Several runs of the same reaction appear as tabs;
  most modules (description, images, literature, timer, material) can be shared by all runs or kept per run. Screenings with variants and multi-step entries are
  supported.
- **Reaction schemes** in the built-in structure editor (Ketcher, runs offline with Indigo compiled to WebAssembly) or
  in ChemDraw if it is installed. Substances from the scheme can be taken into the table with formula and molar mass.
- **Measurement data** is found by entry number in your raw data folders and only read. Built-in NMR window (Bruker
  TopSpin, Varian/Agilent, JEOL, JCAMP-DX; processing, peak picking, integration, figure export) and LC-MS viewer
  (Agilent `.D`, Thermo `.raw`, mzML/mzXML). Details in [Getting started](docs/GETTING_STARTED.md#measurement-formats).
- **Overview**: a synthesis tree that links compounds across entries by structure, a substance list with amounts made,
  used and left, structure search, and a map of the notes Claude keeps.
- **Inventory lists**: any Excel or CSV list of your chemical stock; the app suggests storage location and amount when
  you type a substance.
- **Safe with files**: writes through a temporary file and checks that nothing changed in between, merges changes from
  two computers field by field, moves deleted items to a trash folder, keeps a daily local backup.
- **Export** of entries to PDF and PowerPoint. **Notebook** pages for ideas and drawings. Interface in German and
  English.
- **Claude** (optional): a chat panel that reads the open entry, checks calculations, fills in rows on request, draws
  schemes and evaluates NMR and LC-MS measurements through local tools. What Claude enters is marked as such; values
  a person entered are changed only on request.

| Several runs as tabs | Synthesis tree |
|---|---|
| ![Two runs of one reaction as tabs](docs/bilder/ansaetze.png) | ![Synthesis tree in the overview](docs/bilder/stammbaum.png) |
| **Substances with storage location** | **Assigning the columns of an inventory list** |
| ![Substance list of the overview](docs/bilder/stoffe.png) | ![Dialog for an inventory list](docs/bilder/bestandsliste.png) |

## Install and use

Download `Laborbuch-Setup-<version>.exe` from the [releases](https://github.com/HafeFice/labbook/releases) and run it.
It installs for the current user without administrator rights and starts a setup assistant (language, lab book
folder, projects, measurement folders, optional programs, Claude). The installer is not code-signed yet, so Windows
SmartScreen may ask for confirmation ("More info", "Run anyway").

**Updates:** the installed app checks the latest release on GitHub at most once an hour, downloads a newer installer
in the background, verifies its size and SHA-512 checksum and then offers it with one click. The check sends no data
from your lab book. It can be switched off in the setup (gear icon, "Updates").

- English guide: [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md)
- Deutsche Anleitung: [docs/ANLEITUNG.md](docs/ANLEITUNG.md)
- Security and privacy: [docs/SECURITY.md](docs/SECURITY.md)
- File format of the entries: [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md)

Requirements: Windows 10 or 11, 64 bit. Optional: Claude Code with your own paid Claude account (for the chat),
Python 3 with `numpy`, `scipy`, `matplotlib`, `rainbow-api` and `fisher-py` (for the evaluation figures Claude
produces; the setup can install them), ChemDraw, MestReNova, ProteoWizard.

## Your data and privacy

The app itself opens only one network connection: the update check on GitHub described above (switchable off).
Entries, images and settings stay in your lab book folder; measurement data stays where it is. Nothing leaves your
computer unless you use the Claude chat: then Claude Code sends what Claude reads to Anthropic under the terms of
your own account. See [docs/SECURITY.md](docs/SECURITY.md) for what is isolated
how and which points are still open.

## Build from source

Prerequisites: Windows 10 or 11 (x64), Node.js 24 (developed with 24.18) and npm, git.

```
npm install
npm run dev
```

If Electron has not downloaded its binary after `npm install`, run `node node_modules/electron/install.js` once.
`start.ps1` does both and starts the development version. `npx vite src/renderer` shows the interface alone in a
browser, with invented example data and without saving to disk.

| Command | What it does |
|---|---|
| `npm run typecheck` | Type check of main process, preload and interface |
| `npm test` | Unit tests (Node's built-in test runner, about 590 tests, invented data only) |
| `npm run oberflaechentest` | Builds the app and drives it with an invented lab book in a temporary folder: 16 workflows from opening an entry to the NMR window, about 10 s. `--bilder docs/bilder` also writes the screenshots used here |
| `npm run selbsttest` | Builds the app and checks the bridge, writing (only in a folder marked as test folder), terminal, chat and Claude tools without a window |
| `npm run installer` | Builds `dist\Laborbuch-Setup-<version>.exe` (electron-builder, NSIS, per user), with the list of third-party licenses |
| `npm run github-release` | Shows what a release of the current version would upload; with `-- --los` creates the GitHub release (installer and `aktualisierung.json` for the update check, notes from `CHANGELOG.md`) |

Nothing in these commands touches a real lab book: tests use temporary folders, and writing is only allowed in a
folder that contains the marker file `.laborbuch-testvault`.

### Layout

| Folder | Content |
|---|---|
| `src/main` | Electron main process: file access, merging, raw data search, NMR and LC-MS readers, Claude chat, the local tool server for Claude (MCP), backup, updates |
| `src/preload` | The bridge between the windows and the main process (one per window type) |
| `src/renderer` | The interface (React): lab book, notebook, overview, NMR window |
| `src/shared` | Code used by both sides: data format, stoichiometry, scheme parts, translations |
| `src/anschluss` | The connector that makes the lab book tools available in the Claude desktop app |
| `resources` | Shipped with the app: guide for Claude, evaluation script (Python), example scheme, LC-MS viewer |
| `test` | Unit tests and the template lab book of the interface test |
| `scripts` | Interface test, installer image, icon, publishing, connector build |
| `docs` | Guides, security notes, file format, screenshots |

Identifiers, comments and commit messages are in German.

## Contributing

Bug reports and suggestions are welcome as [issues](https://github.com/HafeFice/labbook/issues). Some rules for
changes: only invented example data goes into the
repository (no real entries, structures, spectra or project names); every change keeps `npm run typecheck`,
`npm test` and `npm run oberflaechentest` passing.

## License

[MIT](LICENSE), © 2026 Sebastian Trunschke. Third-party components keep their own licenses (for example Electron,
React and node-pty under MIT, Ketcher and Indigo under Apache-2.0). The installer ships the complete list with all
license texts (`resources\lizenzen\THIRD_PARTY_LICENSES.txt` in the installation folder; `npm run lizenzen` writes it
from a source checkout). Citing: see [CITATION.cff](CITATION.cff).
