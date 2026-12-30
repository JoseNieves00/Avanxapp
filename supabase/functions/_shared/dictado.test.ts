import { assertEquals } from '@std/assert'
import { sinEcoDelVocabulario, VOCABULARIO_OBRA } from './dictado.ts'

Deno.test('descarta la pista devuelta como dictado', () => {
  assertEquals(sinEcoDelVocabulario(VOCABULARIO_OBRA), '')
})

Deno.test('conserva lo que sí se pudo decir', () => {
  for (const texto of ['Dos personas en obra.', 'Hoy instalamos seis metros de enchape en el baño.']) {
    assertEquals(sinEcoDelVocabulario(texto), texto)
  }
})
