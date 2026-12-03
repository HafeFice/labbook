// ZIP-Dateien lesen, ohne sie auszupacken: Verzeichnis am Ende der Datei, dann nur die gebrauchten Einträge.
// Reicht für die ZIP-Dateien aus TopSpin (gespeichert oder Deflate, ohne ZIP64). Dazu Schreiben (Deflate, Namen in
// UTF-8) für den Anschluss an die Claude-App (Laborbuch.mcpb).
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import { t } from '../shared/sprache.ts'

export type ZipEintrag = { name: string; methode: number; komprimiert: number; groesse: number; offset: number }

export function zipVerzeichnis(buf: Buffer): ZipEintrag[] {
  // Ende des Verzeichnisses: Signatur 50 4B 05 06, danach höchstens 64 KB Kommentar
  let ende = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      ende = i
      break
    }
  }
  if (ende < 0) throw new Error(t('Keine ZIP-Datei.'))
  const anzahl = buf.readUInt16LE(ende + 10)
  let p = buf.readUInt32LE(ende + 16)
  if (anzahl === 0xffff || p === 0xffffffff) throw new Error(t('ZIP64 wird nicht unterstützt.'))
  const liste: ZipEintrag[] = []
  for (let n = 0; n < anzahl; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error(t('Das Verzeichnis der ZIP-Datei ist beschädigt.'))
    const laengeName = buf.readUInt16LE(p + 28)
    liste.push({
      name: buf.toString('utf8', p + 46, p + 46 + laengeName).replace(/\\/g, '/'),
      methode: buf.readUInt16LE(p + 10),
      komprimiert: buf.readUInt32LE(p + 20),
      groesse: buf.readUInt32LE(p + 24),
      offset: buf.readUInt32LE(p + 42)
    })
    p += 46 + laengeName + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
  }
  return liste
}

export function zipLies(buf: Buffer, e: ZipEintrag): Buffer {
  const p = e.offset
  if (p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) throw new Error(t('{name}: Eintrag in der ZIP-Datei beschädigt.', { name: e.name }))
  const start = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28)
  const roh = buf.subarray(start, start + e.komprimiert)
  if (e.methode === 0) return roh
  if (e.methode === 8) return inflateRawSync(roh)
  throw new Error(t('{name}: Packverfahren {methode} wird nicht unterstützt.', { name: e.name, methode: e.methode }))
}

// ZIP ohne fremdes Werkzeug: je Datei ein lokaler Kopf, die gepackten Daten, am Ende das Verzeichnis
export function zipSchreiben(dateien: { name: string; daten: Buffer }[]): Buffer {
  const teile: Buffer[] = []
  const verzeichnis: Buffer[] = []
  let stelle = 0
  for (const { name, daten } of dateien) {
    const gepackt = deflateRawSync(daten)
    const n = Buffer.from(name, 'utf8')
    const pruef = crc32(daten) >>> 0
    const kopf = Buffer.alloc(30)
    kopf.writeUInt32LE(0x04034b50, 0)
    kopf.writeUInt16LE(20, 4)
    kopf.writeUInt16LE(0x0800, 6) // Namen in UTF-8
    kopf.writeUInt16LE(8, 8) // deflate
    kopf.writeUInt32LE(pruef, 14)
    kopf.writeUInt32LE(gepackt.length, 18)
    kopf.writeUInt32LE(daten.length, 22)
    kopf.writeUInt16LE(n.length, 26)
    teile.push(kopf, n, gepackt)
    const z = Buffer.alloc(46)
    z.writeUInt32LE(0x02014b50, 0)
    z.writeUInt16LE(20, 4)
    z.writeUInt16LE(20, 6)
    z.writeUInt16LE(0x0800, 8)
    z.writeUInt16LE(8, 10)
    z.writeUInt32LE(pruef, 16)
    z.writeUInt32LE(gepackt.length, 20)
    z.writeUInt32LE(daten.length, 24)
    z.writeUInt16LE(n.length, 28)
    z.writeUInt32LE(stelle, 42)
    verzeichnis.push(z, n)
    stelle += kopf.length + n.length + gepackt.length
  }
  const vz = Buffer.concat(verzeichnis)
  const ende = Buffer.alloc(22)
  ende.writeUInt32LE(0x06054b50, 0)
  ende.writeUInt16LE(dateien.length, 8)
  ende.writeUInt16LE(dateien.length, 10)
  ende.writeUInt32LE(vz.length, 12)
  ende.writeUInt32LE(stelle, 16)
  return Buffer.concat([...teile, vz, ende])
}
