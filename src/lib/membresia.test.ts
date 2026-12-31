import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fueRetirado } from '@/lib/membresia'

const respuestas: Record<string, { data: unknown; error: unknown }> = {}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (tabla: string) => ({
      select: () => ({ eq: () => ({ limit: async () => respuestas[tabla] }) }),
    }),
  },
}))

const ok = (data: unknown) => ({ data, error: null })

describe('fueRetirado', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', { getItem: () => 'campo' })
    respuestas.organizacion_miembros = ok([])
    respuestas.usuarios_perfil = ok([{ id: 'u' }])
    respuestas.seguridad_cuenta = ok([])
  })

  it('reconoce a quien ya no está en el equipo', async () => {
    expect(await fueRetirado('u')).toBe(true)
  })

  it('no borra si sigue en el equipo', async () => {
    respuestas.organizacion_miembros = ok([{ rol: 'campo' }])
    expect(await fueRetirado('u')).toBe(false)
  })

  it('no borra si falla la consulta', async () => {
    respuestas.organizacion_miembros = { data: null, error: { message: 'sin señal' } }
    expect(await fueRetirado('u')).toBe(false)
  })

  it('no borra si la sesión ya no identifica a la persona', async () => {
    respuestas.usuarios_perfil = ok([])
    expect(await fueRetirado('u')).toBe(false)
  })

  it('no borra con clave temporal pendiente', async () => {
    respuestas.seguridad_cuenta = ok([{ debe_cambiar_clave: true }])
    expect(await fueRetirado('u')).toBe(false)
  })

  it('no borra a quien nunca tuvo empresa en este teléfono', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(await fueRetirado('u')).toBe(false)
  })
})
