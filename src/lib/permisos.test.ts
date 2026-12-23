import { describe, expect, it, vi } from 'vitest'
import { generarCsv } from '@/lib/exportar'
import { sumarAvance } from '@/lib/reportes'
import { permisosDe } from '@/lib/rol'

// El cliente real de Supabase no carga en Node 20 y aquí solo se prueban reglas puras.
vi.mock('@/lib/supabase', () => ({ supabase: {}, isSupabaseConfigured: false }))

describe('permisosDe', () => {
  it('el empleado de campo reporta, pero no ve dinero ni aprueba', () => {
    expect(permisosDe('campo')).toMatchObject({ reporta: true, veDinero: false, supervisa: false })
  })

  it('el auditor solo mira y el cliente no entra a la gestión', () => {
    expect(permisosDe('auditor')).toMatchObject({ reporta: false, veDinero: true, supervisa: false })
    expect(permisosDe('cliente')).toMatchObject({ reporta: false, veDinero: false, supervisa: false })
  })
})

describe('sumarAvance', () => {
  const etapa = { cantidad_acumulada: 70, cantidad_total: 80, porcentaje: 87.5 }

  it('topa el porcentaje en 100 aunque la cantidad supere la meta', () => {
    expect(sumarAvance(etapa, 20)).toMatchObject({ cantidad_acumulada: 90, porcentaje: 100, estado: 'completada' })
  })

  it('no baja de cero al descontar', () => {
    expect(sumarAvance(etapa, -100)).toMatchObject({ cantidad_acumulada: 0, porcentaje: 0, estado: 'pendiente' })
  })
})

describe('generarCsv', () => {
  it('escapa comillas y neutraliza fórmulas escritas como texto', () => {
    expect(generarCsv([['=1+1', 'Obra "A"', -5]])).toBe(`"'=1+1";"Obra ""A""";"-5"`)
  })
})
