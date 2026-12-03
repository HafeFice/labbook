// Einstellungen für die Oberfläche, gemeinsam für die App (electron.vite.config.ts) und die Browser-Vorschau
// (src/renderer/vite.config.ts)
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import type { UserConfig } from 'vite'

// Rechenkern der Spracherkennung (onnxruntime-web): seine Dateien gibt das Paket nicht einzeln frei; der Name ort-kern
// zeigt auf seinen Ordner dist, damit die WASM-Datei als Teil der App mitkommt (sonst lüde die Bibliothek sie aus dem Netz)
const ortKern = dirname(createRequire(import.meta.url).resolve('onnxruntime-web/webgpu'))

export const rendererEinstellungen: UserConfig = {
  // JSX ohne React-Refresh-Plugin: so braucht die Seite kein Inline-Skript und die strenge CSP bleibt
  oxc: { jsx: { runtime: 'automatic' } },
  // Der Molekülzeichner (Ketcher) startet Indigo als Worker mit WASM-Datei neben seinem Code; beim Vorbündeln
  // ginge dieser relative Pfad verloren. Seine CommonJS-Abhängigkeiten werden dafür einzeln vorgebündelt.
  optimizeDeps: {
    exclude: ['ketcher-standalone'],
    include: [
      'ketcher-standalone > @babel/runtime/regenerator',
      'ketcher-standalone > @babel/runtime/helpers/asyncToGenerator',
      'ketcher-standalone > @babel/runtime/helpers/classCallCheck',
      'ketcher-standalone > @babel/runtime/helpers/createClass',
      'ketcher-standalone > @babel/runtime/helpers/defineProperty',
      'ketcher-standalone > @babel/runtime/helpers/objectWithoutProperties',
      'ketcher-standalone > @babel/runtime/helpers/slicedToArray',
      'ketcher-core'
    ]
  },
  worker: { format: 'es' },
  // Ketcher zeichnet mit paper.js; dessen "full"-Fassung bringt einen Parser für PaperScript mit, der beim Laden
  // new Function aufruft, was die CSP verbietet. Ketcher braucht PaperScript nicht.
  // Außerdem nutzt Ketcher das Node-Modul events; im Browser dafür das gleichnamige Paket (Schrägstrich am Ende).
  resolve: {
    alias: [
      { find: /^paper$/, replacement: 'paper/dist/paper-core.js' },
      { find: /^events$/, replacement: 'events/' },
      { find: /^ort-kern\//, replacement: `${ortKern.split('\\').join('/')}/` }
    ]
  },
  // Ketcher stammt aus der Webpack-Welt und erwartet Node-Namen: process.env.NODE_DEBUG und global
  define: { 'process.env.NODE_DEBUG': 'undefined', global: 'globalThis' }
}
