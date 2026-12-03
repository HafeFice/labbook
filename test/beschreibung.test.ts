import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beschreibungAus, ersetzeBeschreibung, gleicheBeschreibung } from '../src/shared/beschreibung.ts'

// wie die Vorlage für neue Einträge (ohne Kopfbereich)
const VORLAGE = '# ST201 · Testansatz\n\n## Durchführung\n\n## Ergebnis\n\n## Beobachtungen\n\n## Analytik\n\n```laborbuch-rohdaten\n```\n\n## Claude\n\n## Dateien\n'

// Aufbau wie ein aus der PowerPoint übertragener Eintrag, Inhalt erfunden
const UEBERTRAGEN =
  '# ST201 · Amidkupplung\n\n> [!info] Aus der PowerPoint übernommen\n> Erfundener Text.\n\n## Ansatz\n\n| **A** | 1.0 eq. | = **122 mg** |\n\n' +
  '## Durchführung\n\n- Alles zusammen gerührt\n\n## Ergebnis\n\n**183,8 mg**\n\n## Analytik\n\nRohdaten.\n\n## Claude\n\n### Karte\nText.\n\n## Dateien\n\nBilder.\n'

test('Alte Vorlage: leere Abschnitte Durchführung, Ergebnis, Beobachtungen sind keine Beschreibung', () => {
  assert.equal(beschreibungAus(VORLAGE), '')
  // mit Inhalt bleiben sie, eigene leere Überschriften auch
  assert.equal(beschreibungAus('# X\n\n## Durchführung\n\n- gerührt\n\n## Ergebnis\n\n## Notizen\n'), '## Durchführung\n\n- gerührt\n\n## Notizen')
})

test('Ersetzen in der Vorlage: Stichpunkte statt Abschnitten, feste Abschnitte bleiben gleich', () => {
  const neu = ersetzeBeschreibung(VORLAGE, '- Amin vorgelegt\n- DIPEA zugegeben')
  assert.equal(
    neu,
    '# ST201 · Testansatz\n\n- Amin vorgelegt\n- DIPEA zugegeben\n\n## Analytik\n\n```laborbuch-rohdaten\n```\n\n## Claude\n\n## Dateien\n'
  )
  assert.equal(beschreibungAus(neu), '- Amin vorgelegt\n- DIPEA zugegeben')
})

test('Übertragener Eintrag: Hinweiskasten, Durchführung und Ergebnis sind Beschreibung, Ansatz bleibt an seinem Platz', () => {
  assert.equal(
    beschreibungAus(UEBERTRAGEN),
    '> [!info] Aus der PowerPoint übernommen\n> Erfundener Text.\n\n## Durchführung\n\n- Alles zusammen gerührt\n\n## Ergebnis\n\n**183,8 mg**'
  )
  const neu = ersetzeBeschreibung(UEBERTRAGEN, beschreibungAus(UEBERTRAGEN) + '\n- später nachgewogen')
  // feste Abschnitte unverändert und in derselben Reihenfolge
  for (const teil of ['## Ansatz\n\n| **A** | 1.0 eq. | = **122 mg** |\n', '## Analytik\n\nRohdaten.\n', '## Claude\n\n### Karte\nText.\n', '## Dateien\n\nBilder.\n']) {
    assert.ok(neu.includes(teil), teil)
  }
  assert.ok(neu.indexOf('## Ansatz') < neu.indexOf('## Analytik'))
  assert.ok(gleicheBeschreibung(beschreibungAus(neu), beschreibungAus(UEBERTRAGEN) + '\n- später nachgewogen'))
})

test('Ersetzen mit demselben Text ändert die Beschreibung nicht', () => {
  for (const t of [VORLAGE, UEBERTRAGEN]) {
    const einmal = ersetzeBeschreibung(t, beschreibungAus(t))
    assert.equal(beschreibungAus(einmal), beschreibungAus(t))
    assert.equal(ersetzeBeschreibung(einmal, beschreibungAus(einmal)), einmal)
  }
})

test('Überschriften in Codeblöcken zählen nicht, CRLF bleibt CRLF', () => {
  const t = '# T\r\n\r\n```\r\n## Claude\r\n```\r\n\r\n## Claude\r\n\r\nKarte\r\n'
  assert.equal(beschreibungAus(t), '```\n## Claude\n```')
  const neu = ersetzeBeschreibung(t, 'Neu')
  assert.equal(neu, '# T\r\n\r\nNeu\r\n\r\n## Claude\r\n\r\nKarte\r\n')
})

test('Leere Beschreibung entfernt nur die freien Teile; ohne feste Abschnitte kommt der Text ans Ende', () => {
  assert.equal(ersetzeBeschreibung(VORLAGE, ''), '# ST201 · Testansatz\n\n## Analytik\n\n```laborbuch-rohdaten\n```\n\n## Claude\n\n## Dateien\n')
  assert.equal(ersetzeBeschreibung('# T\n', 'Erster Satz'), '# T\n\nErster Satz\n')
  assert.equal(ersetzeBeschreibung('', '- Punkt'), '\n- Punkt\n')
})
