/** Palabras de obra que se le dan a Whisper como pista, para que no las cambie por otras parecidas. */
export const VOCABULARIO_OBRA =
  'Reporte de obra en Colombia: demolición, mampostería, pañete, drywall, estuco, enchape, pintura, carpintería, ' +
  'plomería, puntos eléctricos, baño, cocina, alcoba, metros, bultos de cemento, dos personas en obra.'

const simplificar = (texto: string) => texto.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Con silencio o puro ruido, Whisper puede devolver la pista como si alguien la hubiera dicho. */
export function sinEcoDelVocabulario(texto: string): string {
  const dicho = simplificar(texto)
  // Una frase corta como "dos personas en obra" sí se puede haber dictado.
  return dicho.length > 40 && simplificar(VOCABULARIO_OBRA).includes(dicho) ? '' : texto
}
