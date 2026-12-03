// Auffangseite, wenn die Oberfläche bei einem Fehler abstürzt (Durchsicht vom 17.11.2026, Befund 2: sonst blieb das
// Fenster weiß). Die Dateien sind davon nicht betroffen: gespeichert wird jede Änderung sofort, ein Fehler beim
// Zeichnen löscht nichts.
import { Component, type ReactNode } from 'react'
import { t } from '../../shared/sprache'

export class Fehlergrenze extends Component<{ children: ReactNode }, { fehler: string | null }> {
  state = { fehler: null as string | null }
  static getDerivedStateFromError(e: unknown) {
    return { fehler: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }
  }
  componentDidCatch(e: unknown, info: { componentStack?: string | null }) {
    console.error('Absturz der Oberfläche', e, info.componentStack)
  }
  render() {
    if (!this.state.fehler) return this.props.children
    return (
      <div className="fehlergrenze" role="alert">
        <h1>{t('Hier ist etwas schiefgegangen.')}</h1>
        <p>{t('Die Oberfläche ist bei einem Fehler stehen geblieben. Gespeichertes ist davon nicht betroffen, das Laborbuch liegt unverändert in seinem Ordner.')}</p>
        <pre>{this.state.fehler}</pre>
        <button type="button" className="knopf" onClick={() => location.reload()}>
          {t('Neu laden')}
        </button>
      </div>
    )
  }
}
