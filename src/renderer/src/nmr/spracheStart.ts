// Sprache setzen, bevor ein anderes Modul des NMR-Fensters ausgewertet wird (als erster Import in main.tsx)
import { nmr } from './api'
import { setzeSprache, sprache } from '../../../shared/sprache'

setzeSprache(nmr?.sprache)
document.documentElement.lang = sprache()
