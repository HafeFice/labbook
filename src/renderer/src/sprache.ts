// Mikrofon im Chat: aufnehmen, auf 16 kHz mono bringen (das braucht Whisper), im Worker in Text wandeln (siehe
// sprache.worker.ts). Nichts verlässt den Rechner.
import type { SpracheAntwort } from './sprache.worker'

let worker: Worker | null = null
let naechste = 1
const warten = new Map<number, { fertig: (t: string) => void; fehler: (f: Error) => void; laedt?: () => void }>()

function holeWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./sprache.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SpracheAntwort>) => {
    const w = warten.get(e.data.id)
    if (!w) return
    if (e.data.laedt) return w.laedt?.()
    warten.delete(e.data.id)
    if (e.data.fehler !== undefined) w.fehler(new Error(e.data.fehler))
    else w.fertig(e.data.text ?? '')
  }
  return worker
}

// Ton (z. B. aus MediaRecorder) in Text; laedt: das Modell wird zum ersten Mal geladen (dauert einige Sekunden)
export async function inText(ton: Blob, sprache: 'de' | 'en', laedt?: () => void): Promise<string> {
  const ctx = new AudioContext({ sampleRate: 16000 })
  let audio: Float32Array
  try {
    const b = await ctx.decodeAudioData(await ton.arrayBuffer())
    audio = new Float32Array(b.length)
    for (let k = 0; k < b.numberOfChannels; k++) {
      const c = b.getChannelData(k)
      for (let i = 0; i < c.length; i++) audio[i] += c[i] / b.numberOfChannels
    }
  } finally {
    void ctx.close()
  }
  const id = naechste++
  return new Promise((fertig, fehler) => {
    warten.set(id, { fertig, fehler, laedt })
    holeWorker().postMessage({ id, audio, sprache }, [audio.buffer])
  })
}

// Modell schon laden, während gesprochen wird (beim ersten Mal einige Sekunden); Fehler zeigt dann inText
export function vorladen(sprache: 'de' | 'en'): void {
  holeWorker().postMessage({ id: 0, sprache, vorladen: true })
}

// Aufnahme: start() fragt nach dem Mikrofon, stopp() gibt den Ton
export async function nimmAuf(): Promise<{ stopp: () => Promise<Blob>; abbrechen: () => void }> {
  const strom = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  const rec = new MediaRecorder(strom)
  const teile: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && teile.push(e.data)
  rec.start()
  const aus = () => strom.getTracks().forEach((t) => t.stop())
  return {
    stopp: () =>
      new Promise((fertig) => {
        rec.onstop = () => {
          aus()
          fertig(new Blob(teile, { type: rec.mimeType || 'audio/webm' }))
        }
        rec.stop()
      }),
    abbrechen: () => {
      rec.onstop = aus
      rec.stop()
    }
  }
}
