# Changelog

## 1.2.6 (2026-12-21)

- Chat: Opus 5.6 and Sonnet 5.6 are in the model menu. Opus 5.5 and Sonnet 5.5 moved to "More models". Your current
  choice stays as it is until you pick another model.
- Chat: Opus and Sonnet are now chosen by exact version, so the menu shows the model that really answers, even when the
  installed Claude Code does not know the newest one yet. New versions appear in the menu once Claude Code has used them
  on this computer.

## 1.2.5 (2026-12-18)

- Chat: Claude can now change the app settings in every conversation, not only in the setup conversation: raw data
  folders and their type of analysis (for example the NMR folder), inventory lists, your name, a new project. Each
  change needs your click on "Allow"; the card lists what would change. In the setup conversation nothing changes.

## 1.2.4 (2026-12-16)

- NMR window: after you set an integral to a number of protons, adding, removing or splitting another integral no
  longer resets all values to "smallest clear one = 1 H". The reference stays on the same integral; only if that
  integral itself is removed or split does the reference fall back.

## 1.2.3 (2026-12-11)

- LC-MS window: each run in the list has its own TIC (or BPC) row with a checkbox, so the MS trace can be shown or
  hidden per run. If the MS overlay is off, ticking one run turns it on for that run only; changing the overlay
  setting applies to all runs again.
- LC-MS window: clicking the header of a run selects it, so a click in the chromatogram shows the mass spectrum of
  that run. An open spectrum switches to the same time window of the newly selected run. The arrow collapses and
  expands the run.
- Data block: the row under the pointer is highlighted.

## 1.2.2 (2026-12-07)

- LC-MS window: dragging in the legend is now animated. The grabbed run follows the pointer, the other rows (traces
  and TIC alike) slide to the places they will take, and on release the run glides into its gap; Esc cancels. The
  runs in the list on the left also slide to their new places.
- Reaction schemes: generic structures with a residue R or an attachment point are no longer taken into the
  stoichiometry table or the product list. Before, the generic product of a series appeared as an extra product named
  after its partial formula.
- Guide for Claude: for a series with many samples, save one overview figure instead of figures per sample.

## 1.2.1 (2026-12-07)

- Chat: after a safeguards stop, "Rephrase" now turns the question above into an edit field instead of opening a new
  conversation. The edited question replaces the old one and the error; Claude Code continues from a copy of the
  session that ends before the old question, so the earlier conversation is kept. The old lines stay in the chat
  file and are only hidden.
- Claude Code conversations are looked up in `CLAUDE_CONFIG_DIR` when that variable is set.

## 1.2.0 (2026-12-07)

- LC-MS window: drag runs in the list on the left or in the legend to change their order. Stacked traces now follow
  that order from top to bottom, so list, legend and plot read the same way. Reordering can be undone.
- Chat: a text size setting in the model menu enlarges or reduces the messages only, independently of the zoom of the
  whole interface.
- Chat: when a model's safeguards stop an answer, "Try again with …" now offers a choice of all other models, not only
  the obvious alternative.
- Chat: the "More models" submenu no longer closes while the pointer moves over to it, and clicking the row keeps it
  open.
- Images: the "Copy" button on thumbnails is gone; copying and saving are in the right-click menu.

## 1.1.0 (2026-12-04)

- Images in an entry: right-click a thumbnail or the enlarged image to copy it or save it. Images with labels, a crop
  or a rotation are saved as shown (PNG), and the menu then also offers the unchanged original file.
- CITATION.cff now includes the author's ORCID iD.

## 1.0.0 (2026-12-02)

First public release.

- Entries as plain Markdown files with a YAML header in a folder you choose; works with any file sync. Safe writing
  with checksums, a recycle bin instead of deletion, daily backups and merging of changes made on two computers.
- Reaction schemes (built-in Ketcher drawer or ChemDraw), stoichiometry table that calculates amounts as you type,
  several batches and stages per entry, parallel variants for screenings, products with yields.
- Linked raw data: NMR viewer (Bruker, 1D and 2D with phasing) and LC-MS viewer (Agilent, Thermo, mzML), images,
  literature; overview with a synthesis tree, a compound list and a notebook canvas.
- Optional AI assistant: Claude through Claude Code, with tools to read and edit entries, evaluate NMR and LC-MS data
  and keep a memory of methods. Everything else works without it and without a network connection.
- Interface in English and German. Updates from GitHub releases (can be switched off in the setup).

Versions before 1.0.0 (0.1 to 0.99, October to December 2026) were developed and used daily in one research group;
their history is not part of this repository.
