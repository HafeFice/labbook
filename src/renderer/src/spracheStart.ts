// Sprache setzen, bevor irgendein anderes Modul der Oberfläche ausgewertet wird (als erster Import in main.tsx);
// Texte sollten trotzdem erst beim Zeichnen übersetzt werden, nicht beim Laden eines Moduls
import { api } from './api'
import { setzeSprache, sprache } from '../../shared/sprache'

setzeSprache(api.sprache)
document.documentElement.lang = sprache()
