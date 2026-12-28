import { afterEach, describe, expect, it, vi } from 'vitest'
import { estructurarReporteConGroq } from './groq'

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'prueba' } } }) } },
}))

const responder = (cuerpo: unknown) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(cuerpo), { status: 200 }))

describe('estructurarReporteConGroq', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('conserva lo dictado si la IA devuelve la nota vacía', async () => {
    responder({ avances: [{ etapa_id: 'e1', cantidad_reportada: 10 }], nota_tecnica: '  ', resumen_cliente: '' })

    const datos = await estructurarReporteConGroq('diez metros de demolición', [{ id: 'e1', nombre: 'Demoliciones' }])

    expect(datos.nota_tecnica).toBe('diez metros de demolición')
    expect(datos.avances).toHaveLength(1)
  })
})
