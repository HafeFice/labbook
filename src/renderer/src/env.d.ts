/// <reference types="vite/client" />

// Ketcher mit Indigo als WASM-Datei neben dem Worker; das Paket liefert für diesen Unterpfad keine Typen
declare module 'ketcher-standalone/dist/binaryWasm' {
  export { StandaloneStructServiceProvider } from 'ketcher-standalone'
}
