// Text mit tiefgestellten Zahlen in Formeln (H₂O, aber 2,6-Lutidin), Regeln in shared/formel.ts
import { formelTeile } from '../../shared/formel'

// bezeichnung: Produktname (Fraktionen wie F3 bleiben ohne Tiefstellung)
export function Formel({ text, bezeichnung = false }: { text: string; bezeichnung?: boolean }) {
  return (
    <>
      {formelTeile(text, bezeichnung).map((t, i) =>
        t.tief ? (
          <sub key={i} className="formel-tief">
            {t.text}
          </sub>
        ) : (
          t.text
        )
      )}
    </>
  )
}
