import type { Api } from '../../shared/typen'
import { beispielApi } from './beispiel'

declare global {
  interface Window {
    laborbuch?: Api
  }
}

// In Electron kommt die Brücke aus dem Preload. Im normalen Browser (Vorschau beim Entwickeln)
// gibt es sie nicht, dann zeigt die Oberfläche erfundene Beispieldaten.
export const istBeispiel = !window.laborbuch
export const api: Api = window.laborbuch ?? beispielApi
