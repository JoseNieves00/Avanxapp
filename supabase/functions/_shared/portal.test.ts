import { assertEquals } from '@std/assert'
import { avancePonderado, bloqueoConformidad, ocultarCantidades, ocultarDinero, opcionesPortal } from './portal.ts'

const etapas = [
  { peso: 60, porcentaje: 100, cantidad_total: 10, cantidad_acumulada: 10 },
  { peso: 40, porcentaje: 50, cantidad_total: 8, cantidad_acumulada: 4 },
]

Deno.test('opciones del portal: visibles salvo que la empresa las apague', () => {
  assertEquals(opcionesPortal(null), { cantidades: true, dinero: true })
  assertEquals(opcionesPortal({ portal_dinero: false }), { cantidades: true, dinero: false })
})

Deno.test('avance ponderado por peso', () => {
  assertEquals(avancePonderado(etapas), 80)
  assertEquals(avancePonderado([]), 0)
})

Deno.test('ocultar cantidades y dinero', () => {
  assertEquals(ocultarCantidades(etapas, { cantidades: false, dinero: true })[0].cantidad_total, null)
  const ads = ocultarDinero(
    [{ estado: 'aprobado', costo_adicional: 5 }, { estado: 'pendiente', costo_adicional: 7 }],
    { cantidades: true, dinero: false },
  )
  assertEquals(ads.map((a) => a.costo_adicional), [null, 7])
})

Deno.test('la conformidad exige 100% y cero adicionales pendientes', () => {
  assertEquals(bloqueoConformidad(etapas, 0), 'La obra todavía no está al 100%.')
  const listas = [{ peso: 100, porcentaje: 100 }]
  assertEquals(bloqueoConformidad(listas, 1), 'Hay adicionales pendientes por responder.')
  assertEquals(bloqueoConformidad(listas, 0), null)
})
