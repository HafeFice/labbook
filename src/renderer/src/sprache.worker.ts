// Spracherkennung für das Mikrofon im Chat (Wunsch vom 02.11.2026, „keine externen Dienste“): Whisper small
// (OpenAI, MIT-Lizenz) als ONNX, ganz auf diesem Rechner, in einem eigenen Worker, damit das Fenster nicht stockt.
// Das Modell liegt im Laborbuch unter _Werkzeuge\Sprache\whisper-small und kommt über lbdatei:, der Rechenkern
// (onnxruntime-web) liegt in der App. Nichts geht ins Netz: Modelle nur lokal, und der Rechenkern, den die Bibliothek
// sonst von cdn.jsdelivr.net holte, ist auf die Datei in der App umgestellt.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import kernMjs from 'ort-kern/ort-wasm-simd-threaded.asyncify.mjs?url'
import kernWasm from 'ort-kern/ort-wasm-simd-threaded.asyncify.wasm?url'

env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = 'lbdatei://vault/Laborbuch/_Werkzeuge/Sprache/'
env.useBrowserCache = false
env.useWasmCache = false
if (env.backends.onnx?.wasm) env.backends.onnx.wasm.wasmPaths = { mjs: new URL(kernMjs, self.location.href).href, wasm: new URL(kernWasm, self.location.href).href }

export const MODELL = 'whisper-small'

// geraet: Prozessor (Vorgabe) oder Grafikkarte; vorladen: nur das Modell laden (beim Start der Aufnahme)
export type SpracheAnfrage = { id: number; audio?: Float32Array; sprache: 'de' | 'en'; geraet?: 'webgpu' | 'wasm'; vorladen?: boolean }
export type SpracheAntwort = { id: number; text?: string; fehler?: string; laedt?: boolean; geraet?: string }

let erkenner: Promise<{ asr: AutomaticSpeechRecognitionPipeline; geraet: string }> | null = null
// auf dem Prozessor, int8-Fassung (die Datei *_quantized.onnx). Am 02.11.2026 gemessen (10 s Sprache, Laptop mit
// Intel-Grafik): Prozessor 11 s, Grafikkarte (WebGPU) 23 s, weil sie die int8-Rechnung schlecht kann; daher nur auf Wunsch
const lade = async (wahl: 'webgpu' | 'wasm' = 'wasm'): Promise<{ asr: AutomaticSpeechRecognitionPipeline; geraet: string }> => {
  const gpu = typeof navigator !== 'undefined' && 'gpu' in navigator
  if (wahl === 'webgpu' && gpu)
    try {
      return { asr: (await pipeline('automatic-speech-recognition', MODELL, { device: 'webgpu', dtype: 'q8' })) as AutomaticSpeechRecognitionPipeline, geraet: 'webgpu' }
    } catch {
      /* dann ohne Grafikkarte */
    }
  return { asr: (await pipeline('automatic-speech-recognition', MODELL, { device: 'wasm', dtype: 'q8' })) as AutomaticSpeechRecognitionPipeline, geraet: 'wasm' }
}

self.onmessage = async (e: MessageEvent<SpracheAnfrage>) => {
  const { id, audio, sprache, geraet: wahl, vorladen } = e.data
  try {
    if (!erkenner) {
      if (!vorladen) self.postMessage({ id, laedt: true } satisfies SpracheAntwort)
      erkenner = lade(wahl)
    }
    const { asr, geraet } = await erkenner
    if (vorladen || !audio) return
    const r = await asr(audio, { language: sprache === 'en' ? 'english' : 'german', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 })
    const text = (Array.isArray(r) ? r.map((x) => x.text).join(' ') : r.text) ?? ''
    self.postMessage({ id, text: text.trim(), geraet } satisfies SpracheAntwort)
  } catch (x) {
    erkenner = null
    self.postMessage({ id, fehler: x instanceof Error ? x.message : String(x) } satisfies SpracheAntwort)
  }
}
