// Knopf „Rückmeldung“ unten links (Wunsch vom 03.11.2026, nur für die Testphase): nimmt ein Bild vom Fenster
// auf, wie es gerade aussieht, und öffnet ein kleines Fenster für ein paar Sätze. Abgelegt wird im geteilten Ordner
// Rückmeldungen (main/rueckmeldung.ts); den Knopf gibt es nur, wenn es diesen Ordner gibt.
import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { t } from '../../shared/sprache'

export function RueckmeldungKnopf({ eintrag }: { eintrag: string | null }) {
  const [moeglich, setMoeglich] = useState(false)
  const [offen, setOffen] = useState<{ bild: string | null } | null>(null)
  const [nimmtAuf, setNimmtAuf] = useState(false)
  useEffect(() => {
    const pruefe = () =>
      void api.rueckmeldung
        ?.moeglich()
        .then(setMoeglich)
        .catch(() => undefined)
    pruefe()
    window.addEventListener('focus', pruefe)
    return () => window.removeEventListener('focus', pruefe)
  }, [])
  if (!moeglich) return null
  const oeffnen = async () => {
    setNimmtAuf(true)
    const bild = await api.rueckmeldung.bild().catch(() => null)
    setNimmtAuf(false)
    setOffen({ bild })
  }
  return (
    <>
      <button type="button" className="ppt-knopf" disabled={nimmtAuf} onClick={() => void oeffnen()} aria-label={t('Rückmeldung')} title={t('Rückmeldung zur App senden')}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z" />
          <path d="M12.5 7v4M12.5 13.5v.01" />
        </svg>
      </button>
      {offen && <RueckmeldungFenster bild={offen.bild} eintrag={eintrag} zu={() => setOffen(null)} />}
    </>
  )
}

// eigene Bildschirmfotos (Wunsch vom 03.11.2026): mit Strg+V oder hineingezogen, als kleine Bilder mit ×
const BILDER_MAX = 10
const BILD_GROESSE = 20_000_000
type EigenesBild = { id: number; url: string; daten: Uint8Array }
let naechsteId = 1

function RueckmeldungFenster({ bild, eintrag, zu }: { bild: string | null; eintrag: string | null; zu: () => void }) {
  const [text, setText] = useState('')
  const [mitBild, setMitBild] = useState(!!bild)
  const [eigene, setEigene] = useState<EigenesBild[]>([])
  const [zieht, setZieht] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [fertig, setFertig] = useState(false)
  const [meldung, setMeldung] = useState('')
  const feld = useRef<HTMLTextAreaElement>(null)
  useEffect(() => feld.current?.focus(), [])
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const eigeneJetzt = useRef(eigene)
  eigeneJetzt.current = eigene
  const dazu = async (dateien: File[]) => {
    const neu: EigenesBild[] = []
    let platz = BILDER_MAX - eigeneJetzt.current.length
    for (const f of dateien) {
      if (platz <= 0) {
        setMeldung(t('Höchstens {n} Bilder.', { n: BILDER_MAX }))
        break
      }
      if (!f.type.startsWith('image/')) {
        setMeldung(t('{name}: nur Bilder.', { name: f.name }))
        continue
      }
      if (f.size > BILD_GROESSE) {
        setMeldung(t('{name} ist zu groß.', { name: f.name }))
        continue
      }
      const url = URL.createObjectURL(f)
      urls.current.push(url)
      neu.push({ id: naechsteId++, url, daten: new Uint8Array(await f.arrayBuffer()) })
      platz--
    }
    setEigene((alt) => [...alt, ...neu].slice(0, BILDER_MAX))
  }

  // Strg+V überall im Fenster, solange es offen ist; vor den anderen Stellen der App, die Bilder oder Strukturen
  // einfügen. Text in der Zwischenablage geht weiter ins Textfeld.
  useEffect(() => {
    const einfuegen = (e: ClipboardEvent) => {
      const dateien = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (!dateien.length) return
      e.stopImmediatePropagation()
      if (!e.clipboardData?.getData('text/plain')) e.preventDefault()
      void dazu(dateien)
    }
    window.addEventListener('paste', einfuegen, true)
    return () => window.removeEventListener('paste', einfuegen, true)
  })
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !laeuft) zu()
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [laeuft, zu])
  // nach dem Senden kurz „Gesendet“, dann zu
  useEffect(() => {
    if (!fertig) return
    const u = window.setTimeout(zu, 1200)
    return () => window.clearTimeout(u)
  }, [fertig, zu])
  const senden = async () => {
    if (laeuft || fertig) return
    setLaeuft(true)
    setMeldung('')
    const r = await api.rueckmeldung.senden({ text, mitBild: mitBild && !!bild, eintrag, bilder: eigene.map((b) => b.daten) }).catch((x: Error) => ({ fehler: x.message }))
    setLaeuft(false)
    if ('fehler' in r) setMeldung(r.fehler)
    else setFertig(true)
  }
  return (
    <div
      className="apps-huelle"
      onMouseDown={(e) => e.target === e.currentTarget && !laeuft && zu()}
      onDragOver={(e) => {
        e.preventDefault()
        if (!zieht) setZieht(true)
      }}
      onDragLeave={(e) => e.relatedTarget === null && setZieht(false)}
      onDrop={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setZieht(false)
        void dazu([...e.dataTransfer.files])
      }}
    >
      <div className={'apps-dialog rueckmeldung' + (zieht ? ' zieht' : '')} role="dialog" aria-modal="true" aria-label={t('Rückmeldung')}>
        <h2>{t('Rückmeldung')}</h2>
        <textarea
          ref={feld}
          value={text}
          rows={5}
          placeholder={t('Was ist dir aufgefallen? Bildschirmfotos mit Strg+V einfügen oder hierher ziehen.')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.ctrlKey) void senden()
          }}
        />
        {bild && (
          <label className="rueckmeldung-bild" title={t('Bildschirmfoto des Fensters mit dem offenen Eintrag')}>
            <span>
              <input type="checkbox" checked={mitBild} onChange={(e) => setMitBild(e.target.checked)} /> {t('Bild vom Fenster mitschicken')}
            </span>
            <img src={bild} alt="" className={mitBild ? '' : 'aus'} />
          </label>
        )}
        {eigene.length > 0 && (
          <div className="rueckmeldung-eigene">
            {eigene.map((b) => (
              <span key={b.id} className="rueckmeldung-eigenes">
                <img src={b.url} alt="" />
                <button type="button" aria-label={t('Bild entfernen')} title={t('Bild entfernen')} onClick={() => setEigene((alt) => alt.filter((x) => x.id !== b.id))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {meldung && <p className="apps-meldung">{meldung}</p>}
        <div className="rueckmeldung-knoepfe">
          <button type="button" className="knopf zweit" onClick={zu} disabled={laeuft}>
            {t('Abbrechen')}
          </button>
          <button type="button" className="knopf" onClick={() => void senden()} disabled={laeuft || fertig} title={t('Senden · Strg+Enter')}>
            {fertig ? t('Gesendet') : t('Senden')}
          </button>
        </div>
      </div>
    </div>
  )
}
