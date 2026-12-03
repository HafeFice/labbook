import { test } from 'node:test'
import assert from 'node:assert/strict'
import { naechsteSortierung, sortiert } from '../src/renderer/src/datenSortierung.ts'

// erfundene Zeilen wie in der Datentabelle
type Z = { datei: string; datum: string; zeit: string; notiz: string }
const zeilen: Z[] = [
  { datei: 'ST-201_2_TFA_Start', datum: '2026-11-02', zeit: '2026-11-02T09:10:00Z', notiz: '' },
  { datei: 'ST-201_10', datum: '2026-11-03', zeit: '2026-11-03T08:00:00Z', notiz: '1H, CDCl3' },
  { datei: 'ST-201_1_11', datum: '2026-11-02', zeit: '2026-11-02T08:30:00Z', notiz: '' },
  { datei: 'ST-201_Stufe4', datum: '', zeit: '', notiz: 'a' }
]
const wert = (z: Z, s: string) => (s === 'datum' ? z.datum : s === 'notiz' ? z.notiz : z.datei)
const namen = (l: Z[]) => l.map((z) => z.datei)

test('Datentabelle: nach Datum, am selben Tag nach der Zeit der Datei, Leeres unten', () => {
  assert.deepEqual(namen(sortiert(zeilen, { spalte: 'datum', ab: false }, wert, (z) => z.zeit)), ['ST-201_1_11', 'ST-201_2_TFA_Start', 'ST-201_10', 'ST-201_Stufe4'])
  assert.deepEqual(namen(sortiert(zeilen, { spalte: 'datum', ab: true }, wert, (z) => z.zeit)), ['ST-201_10', 'ST-201_2_TFA_Start', 'ST-201_1_11', 'ST-201_Stufe4'])
  // ohne Sortierung: wie die Liste
  assert.deepEqual(sortiert(zeilen, null, wert), zeilen)
})

test('Datentabelle: Namen mit Zahlen als Zahlen, leere Notiz unten; Klickfolge auf, ab, aus', () => {
  assert.deepEqual(namen(sortiert(zeilen, { spalte: 'datei', ab: false }, wert)), ['ST-201_1_11', 'ST-201_2_TFA_Start', 'ST-201_10', 'ST-201_Stufe4'])
  assert.deepEqual(namen(sortiert(zeilen, { spalte: 'notiz', ab: true }, wert)), ['ST-201_Stufe4', 'ST-201_10', 'ST-201_2_TFA_Start', 'ST-201_1_11'])
  assert.deepEqual(naechsteSortierung(null, 'datum'), { spalte: 'datum', ab: false })
  assert.deepEqual(naechsteSortierung({ spalte: 'datum', ab: false }, 'datum'), { spalte: 'datum', ab: true })
  assert.equal(naechsteSortierung({ spalte: 'datum', ab: true }, 'datum'), null)
  assert.deepEqual(naechsteSortierung({ spalte: 'datum', ab: true }, 'art'), { spalte: 'art', ab: false })
})
