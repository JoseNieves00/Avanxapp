import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
  },
}))

import { mustChangePassword, resolveLoginEmail } from './auth'

describe('resolveLoginEmail', () => {
  it('acepta correos válidos y los normaliza a minúsculas', () => {
    expect(resolveLoginEmail('  Ingeniero@Constructora.COM ')).toBe('ingeniero@constructora.com')
  })

  it('rechaza correos mal formados', () => {
    expect(resolveLoginEmail('no-es-correo@')).toBeNull()
    expect(resolveLoginEmail('')).toBeNull()
  })

  it('convierte teléfonos colombianos a correo sintético', () => {
    expect(resolveLoginEmail('300 123 4567')).toBe('573001234567@tel.avanxapp.invalid')
    expect(resolveLoginEmail('+57 3109876543')).toBe('573109876543@tel.avanxapp.invalid')
  })

  it('rechaza teléfonos inválidos', () => {
    expect(resolveLoginEmail('12345')).toBeNull()
    expect(resolveLoginEmail('2001234567')).toBeNull()
  })
})

describe('mustChangePassword', () => {
  it('retorna false sin sesión', () => {
    expect(mustChangePassword(null)).toBe(false)
  })

  it('detecta must_change_password en user_metadata', () => {
    const fakeSession = {
      user: { user_metadata: { must_change_password: true } },
    } as unknown as Parameters<typeof mustChangePassword>[0]
    expect(mustChangePassword(fakeSession)).toBe(true)

    const okSession = {
      user: { user_metadata: { must_change_password: false } },
    } as unknown as Parameters<typeof mustChangePassword>[0]
    expect(mustChangePassword(okSession)).toBe(false)
  })
})
