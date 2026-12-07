# Changelog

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
