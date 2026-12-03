// Schnelle Fourier-Transformation (Radix 2, an Ort und Stelle) für Laborbuch NMR. Länge eine Zweierpotenz.

export function fft(re: Float64Array, im: Float64Array, invers = false): void {
  const n = re.length
  if (n !== im.length || n & (n - 1)) throw new Error('FFT: Länge muss eine Zweierpotenz sein.')
  // Bitumkehr
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  const vz = invers ? 1 : -1
  for (let laenge = 2; laenge <= n; laenge <<= 1) {
    const winkel = (vz * 2 * Math.PI) / laenge
    const wr = Math.cos(winkel)
    const wi = Math.sin(winkel)
    const halb = laenge >> 1
    for (let i = 0; i < n; i += laenge) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < halb; k++) {
        const a = i + k
        const b = a + halb
        const tr = re[b] * cr - im[b] * ci
        const ti = re[b] * ci + im[b] * cr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
        const ncr = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = ncr
      }
    }
  }
  if (invers) {
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
  }
}

// nächste Zweierpotenz ab n
export function zweierpotenz(n: number): number {
  let p = 1
  while (p < n) p <<= 1
  return p
}
