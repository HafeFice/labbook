// Indigo als WebAssembly ohne Zeichnen (Paket indigo-ketcher, kommt mit ketcher-standalone); im Hauptprozess für den
// Abgleich von Strukturen (strukturIndex.ts)
declare module 'indigo-ketcher/jsNoRender' {
  const fabrik: () => Promise<unknown>
  export default fabrik
}
