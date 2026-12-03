import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import { rendererEinstellungen } from './vite.renderer'

export default defineConfig({
  main: {},
  // drei Preloads: das Hauptfenster, das Chrompotato-Fenster (Laborbuch LC-MS) und Laborbuch NMR
  preload: {
    build: { rolldownOptions: { input: { index: 'src/preload/index.ts', chrompotato: 'src/preload/chrompotato.ts', nmr: 'src/preload/nmr.ts' } } }
  },
  // zwei Seiten: die App und Laborbuch NMR
  renderer: {
    ...rendererEinstellungen,
    build: { rolldownOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html'), nmr: resolve(__dirname, 'src/renderer/nmr.html') } } }
  }
})
