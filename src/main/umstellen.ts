// Umstellung eines alten Eintrags auf Format 2 in der Datei: format: 2 vorn in den Kopf, ansaetze dazu, edukte
// und produkte heraus. Alle anderen Kopffelder und der ganze Text bleiben Zeichen für Zeichen gleich.
import type { Aenderung, UmstellungsVorschau } from '../shared/typen'
import { stelleUm } from '../shared/umstellen.ts'
import { istFormat2, pruefeEintrag } from '../shared/pruefeEintrag.ts'
import { aendereKopf, kopfWerte, KopfFehler, setzeNotiz, zerlegeNotiz } from './kopfAendern.ts'
import { t } from '../shared/sprache.ts'

export function umgestellt(roh: string): Omit<UmstellungsVorschau, 'stempel'> & { text: string } {
  const notiz = zerlegeNotiz(roh)
  const alt = kopfWerte(notiz.kopf)
  if (istFormat2(alt)) throw new KopfFehler(t('Der Eintrag ist schon im Format 2.'))
  if (alt.format !== undefined) throw new KopfFehler(t('Unbekanntes Format {format}. Umgestellt wird nur das alte Format ohne Feld format.', { format: String(alt.format) }))
  if (alt.ansaetze !== undefined) throw new KopfFehler(t('Der Eintrag hat schon ein Feld ansaetze, aber kein format: 2. Bitte von Hand prüfen.'))
  const u = stelleUm(alt, notiz.rest)
  const aenderungen: Aenderung[] = [{ art: 'setze', pfad: ['ansaetze'], wert: u.ansaetze }]
  if (alt.edukte !== undefined) aenderungen.push({ art: 'entferne', pfad: ['edukte'] })
  if (alt.produkte !== undefined) aenderungen.push({ art: 'entferne', pfad: ['produkte'] })
  const kopfNeu = aendereKopf(`format: 2\n${notiz.kopf}`, aenderungen)
  const befunde = pruefeEintrag(kopfWerte(kopfNeu)).map((b) => (b.art === 'fehler' ? t('Fehler: {meldung}', { meldung: b.meldung }) : t('Hinweis: {meldung}', { meldung: b.meldung })))
  return { ...u, kopfAlt: notiz.kopf, kopfNeu, befunde, text: setzeNotiz(notiz, kopfNeu) }
}
