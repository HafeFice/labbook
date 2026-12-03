// Prüft ohne Fenster, ob das Laborbuch gefunden und gelesen wird. Gibt nur Anzahl und Nummern aus.
import { findeVault, ladeEintrag, ladeListe, ladeProjekte, sichererPfad } from '../src/main/laborbuch.ts'

const vault = findeVault()
if (!vault) {
  console.log('Vault nicht gefunden')
  process.exit(1)
}
const liste = ladeListe(vault)
console.log(`Vault: ${vault}`)
console.log(`Projekte: ${ladeProjekte(vault).map((p) => p.name).join(', ')}`)
console.log(`Einträge: ${liste.length} (${liste.map((e) => e.nr).join(', ')})`)
for (const k of liste) {
  const e = ladeEintrag(vault, k.ordner)
  const edukte = Array.isArray(e?.felder.edukte) ? (e?.felder.edukte as unknown[]).length : 0
  const produkte = Array.isArray(e?.felder.produkte) ? (e?.felder.produkte as unknown[]).length : 0
  console.log(`  ${k.nr}: ${edukte} Edukte, ${produkte} Produkte, Text ${e?.text.length ?? 0} Zeichen`)
}
console.log(`Pfadschutz: ..\\ abgelehnt = ${sichererPfad(vault, '..\\NMR') === null}, Ordner abgelehnt = ${sichererPfad(vault, 'Laborbuch') === null}`)
console.log(`Ungültiger Ordnername abgelehnt = ${ladeEintrag(vault, '..\\Laborbuch') === null}`)
