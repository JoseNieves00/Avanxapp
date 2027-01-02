import { describe, expect, it } from 'vitest'
import { enlaceWhatsApp, mensajeInvitacion } from '@/lib/invitacion'

const origen = 'https://app.ejemplo.test'

describe('invitación', () => {
  it('incluye enlace, usuario y contraseña temporal', () => {
    const texto = mensajeInvitacion({ nombre: 'Ana', identifier: '300 000 0000', clave: 'Temporal-1' }, origen)
    expect(texto).toContain(`${origen}/login`)
    expect(texto).toContain('Usuario: 300 000 0000')
    expect(texto).toContain('Temporal-1')
  })

  it('no inventa una contraseña para quien ya tenía cuenta', () => {
    const texto = mensajeInvitacion({ nombre: 'Ana', identifier: 'ana@ejemplo.test', clave: null }, origen)
    expect(texto).toContain('contraseña de siempre')
    expect(texto).not.toContain('temporal')
  })

  it('abre el chat del teléfono invitado', () => {
    const url = enlaceWhatsApp({ nombre: 'Ana', identifier: '300 000 0000', clave: null }, origen)
    expect(url.startsWith('https://wa.me/573000000000?text=')).toBe(true)
  })

  it('con correo deja elegir el contacto', () => {
    const url = enlaceWhatsApp({ nombre: 'Ana', identifier: 'ana@ejemplo.test', clave: null }, origen)
    expect(url.startsWith('https://wa.me/?text=')).toBe(true)
  })
})
