// Etikett mit QR-Code für ein Gläschen (Rückmeldung vom 07.11.2026: „QR als kleinen Button mit Symbol, ich benutz aber keine
// QR, also als Zusatzfeature mit reinnehmen“ und „Den QR Code Button kann man in der Stoffliste unter Lagerort
// hinzufügen“). Der QR-Code enthält nur die Nummer des Eintrags (z. B. ST201): ein Handscanner tippt sie in die Suche
// der App, eine Handykamera zeigt sie an. Keine Struktur und kein Name im Code; erzeugt wird er in der App
// (shared/qr.ts), nichts geht ins Netz. Größe 62 × 29 mm (übliche kleine Etiketten für Etikettendrucker), gespeichert
// als PDF zum Drucken. Die Molmasse ist aus der Summenformel berechnet und so beschriftet.
import { useEffect, useState } from 'react'
import { qrCode, qrSvg } from '../../shared/qr'
import { api } from './api'
import { t } from '../../shared/sprache'

export type EtikettStoff = { name: string; formel: string; mw: string | null; nummern: { nr: string; datum: string }[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const formelHtml = (f: string) => esc(f).replace(/(\d+)/g, '<sub>$1</sub>')
export const datumText = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('.') : d)

// Aussehen des Etiketts; vorne ein Präfix für die Vorschau in der App, damit nichts anderes davon betroffen ist
function etikettCss(vor: string): string {
  return `${vor} .etikett { width: 62mm; height: 29mm; box-sizing: border-box; padding: 2mm 2.5mm 2mm 1.5mm; display: flex; gap: 1.8mm; align-items: center; overflow: hidden; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
${vor} .etikett-qr { width: 25mm; height: 25mm; flex: none; }
${vor} .etikett-text { min-width: 0; display: flex; flex-direction: column; gap: 0.7mm; }
${vor} .etikett-name { font-size: 9pt; font-weight: bold; line-height: 1.12; max-height: 3.4em; overflow: hidden; overflow-wrap: anywhere; }
${vor} .etikett-zeile { font-size: 7.5pt; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${vor} .etikett-klein { font-size: 6.5pt; }
${vor} .etikett sub { font-size: 70%; line-height: 0; vertical-align: -0.25em; }`
}

export function etikettKoerper(d: { name: string; formel: string; mw: string | null; nr: string; datum: string }): string {
  const q = qrCode(d.nr)
  const svg = q
    ? (() => {
        const { pfad, groesse } = qrSvg(q.matrix)
        return `<svg class="etikett-qr" viewBox="0 0 ${groesse} ${groesse}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect width="${groesse}" height="${groesse}" fill="#fff"/><path d="${pfad}" fill="#000"/></svg>`
      })()
    : ''
  const titel = d.name ? esc(d.name) : formelHtml(d.formel)
  const zeilen = [
    `<div class="etikett-zeile"><b>${esc(d.nr)}</b>${d.datum ? ' · ' + esc(datumText(d.datum)) : ''}</div>`,
    d.name && d.formel ? `<div class="etikett-zeile">${formelHtml(d.formel)}</div>` : '',
    d.mw ? `<div class="etikett-zeile etikett-klein">${esc(t('M (ber.) {mw} g/mol', { mw: d.mw }))}</div>` : ''
  ]
  return `<div class="etikett">${svg}<div class="etikett-text"><div class="etikett-name">${titel}</div>${zeilen.join('')}</div></div>`
}

// ganze Seite für den PDF-Druck (unsichtbares Fenster ohne JavaScript, siehe laborbuch:pdfSpeichern)
export function etikettSeite(d: Parameters<typeof etikettKoerper>[0]): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page { size: 62mm 29mm; margin: 0; } html, body { margin: 0; padding: 0; }
${etikettCss('')}</style></head><body>${etikettKoerper(d)}</body></html>`
}

export function Etikett({ stoff, schliessen }: { stoff: EtikettStoff; schliessen: () => void }) {
  // die jüngste Nummer zuerst (meist das Gläschen, das gerade beschriftet wird)
  const nummern = [...stoff.nummern].sort((a, b) => b.datum.localeCompare(a.datum))
  const [nr, setNr] = useState(nummern[0]?.nr ?? '')
  const [meldung, setMeldung] = useState<{ text: string; pfad?: string; fehler?: boolean } | null>(null)
  // Esc schließt nur das Etikett, nicht auch die Karte darunter (vor deren Hörer abgefangen)
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      schliessen()
    }
    document.addEventListener('keydown', taste, true)
    return () => document.removeEventListener('keydown', taste, true)
  }, [schliessen])
  const daten = { name: stoff.name, formel: stoff.formel, mw: stoff.mw, nr, datum: nummern.find((x) => x.nr === nr)?.datum ?? '' }
  const speichern = async () => {
    setMeldung(null)
    const r = await api.pdfSpeichern(etikettSeite(daten), `Etikett_${nr}`)
    if ('fehler' in r) setMeldung({ text: r.fehler, fehler: true })
    else if ('pfad' in r) setMeldung({ text: t('Gespeichert: {pfad}', { pfad: r.pfad }), pfad: r.pfad })
  }
  return (
    <div className="etikett-huelle" onMouseDown={(e) => e.target === e.currentTarget && schliessen()}>
      <div className="etikett-dialog" role="dialog" aria-modal="true" aria-label={t('Etikett mit QR-Code')}>
        <div className="etikett-kopf">
          <strong>{t('Etikett mit QR-Code')}</strong>
          <button type="button" className="mengen-zu" onClick={schliessen} aria-label={t('Schließen')} title={t('Schließen')}>
            ✕
          </button>
        </div>
        {nummern.length > 1 && (
          <label className="etikett-wahl">
            {t('Aus Eintrag')}{' '}
            <select value={nr} onChange={(e) => setNr(e.target.value)}>
              {nummern.map((x) => (
                <option key={x.nr} value={x.nr}>
                  {x.nr}
                  {x.datum ? ` · ${datumText(x.datum)}` : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <div
          className="etikett-vorschau"
          title={t('QR-Code mit der Nummer {nr}, Etikett 62 × 29 mm', { nr })}
          dangerouslySetInnerHTML={{ __html: `<style>${etikettCss('.etikett-vorschau')}</style>${etikettKoerper(daten)}` }}
        />
        <div className="etikett-knoepfe">
          <button type="button" className="knopf" onClick={() => void speichern()} disabled={!nr}>
            {t('Als PDF speichern')}
          </button>
          {meldung?.pfad && (
            <button type="button" className="knopf zweit" onClick={() => void api.exportOeffnen(meldung.pfad!)}>
              {t('Öffnen')}
            </button>
          )}
        </div>
        {meldung && <p className={meldung.fehler ? 'fehler-text' : 'klein'}>{meldung.text}</p>}
      </div>
    </div>
  )
}
