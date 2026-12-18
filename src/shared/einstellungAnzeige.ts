// Was Claude mit einrichtung_setzen einstellen will, in lesbaren Zeilen für die Rückfrage im Chat. Seit 18.12.2026 darf
// Claude die Einstellungen der App in jedem Gespräch ändern (Wunsch vom 18.12.2026, z. B. den Ordner der NMR-Daten),
// außerhalb des Gesprächs der Einrichtung aber nur nach einem Klick auf „Erlauben“; die Karte zeigt dazu, was genau
// sich ändert, statt der rohen Eingabe.
import { t } from './sprache.ts'

type Roh = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const objekt = (v: unknown): Roh | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Roh) : null)

export function einstellungZeilen(eingabe: unknown): string[] {
  const e = objekt(eingabe) ?? {}
  const z: string[] = []
  if (e.person !== undefined) z.push(t('Name: {name}', { name: s(e.person) }))
  if (e.kuerzel !== undefined) z.push(t('Kürzel der Nummern: {kuerzel}', { kuerzel: s(e.kuerzel) }))
  const r = objekt(e.rohdaten)
  if (r) {
    if (s(r.hauptordner)) z.push(t('Hauptordner der Rohdaten: {pfad}', { pfad: s(r.hauptordner) }))
    if (Array.isArray(r.ordner)) z.push(t('Rohdatenordner: {ordner}', { ordner: r.ordner.map(s).filter(Boolean).join(', ') }))
    const arten = objekt(r.arten)
    if (arten) z.push(t('Art der Analytik: {arten}', { arten: Object.entries(arten).map(([k, v]) => `${k} = ${s(v)}`).join(', ') }))
  }
  if (e.kataster === null) z.push(t('Bestandslisten: Spalten wieder von der App erkennen lassen'))
  else if (Array.isArray(e.kataster)) for (const k of e.kataster) z.push(t('Bestandsliste: {datei}', { datei: s(objekt(k)?.datei) }))
  const p = objekt(e.projekt)
  if (p) z.push(t('Neues Projekt: {name}', { name: s(p.name) }))
  if (e.gedaechtnis !== undefined) z.push(t('Gedächtnis anlegen (nur was fehlt)'))
  return z
}
