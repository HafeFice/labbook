// Englisches Wörterbuch, je Bereich eine Datei (deutscher Text → englischer Text). Ein deutscher Text steht nur in
// einer Datei; der Test test/sprache.test.ts prüft, dass jeder Text in t('…') hier eine Übersetzung hat.
import { allgemein } from './allgemein.ts'
import { claude } from './claude.ts'
import { hauptprozess } from './hauptprozess.ts'
import { nmr } from './nmr.ts'
import { notizbuch } from './notizbuch.ts'
import { oberflaeche } from './oberflaeche.ts'
import { stoechiometrie } from './stoechiometrie.ts'

export const EN: Record<string, string> = {
  ...allgemein,
  ...hauptprozess,
  ...oberflaeche,
  ...stoechiometrie,
  ...nmr,
  ...claude,
  ...notizbuch
}
