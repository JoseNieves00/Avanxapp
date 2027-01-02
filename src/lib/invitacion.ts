import { normalizePhone } from '../../supabase/functions/_shared/phone.ts'

export interface Invitacion {
  nombre: string
  /** Teléfono o correo con el que se invitó. */
  identifier: string
  /** `null` si la persona ya tenía cuenta. */
  clave: string | null
}

export function mensajeInvitacion({ nombre, identifier, clave }: Invitacion, origen: string): string {
  return [
    `Hola ${nombre}, ya tienes acceso a Avanxapp.`,
    '',
    `1. Entra a ${origen}/login`,
    `2. Usuario: ${identifier}`,
    clave ? `3. Contraseña temporal: ${clave}` : '3. Usa tu contraseña de siempre.',
    ...(clave ? ['', 'Al entrar vas a crear tu propia contraseña.'] : []),
  ].join('\n')
}

/** Abre el chat de la persona si se invitó con teléfono; si no, deja elegir el contacto. */
export function enlaceWhatsApp(invitacion: Invitacion, origen: string): string {
  const telefono = invitacion.identifier.includes('@') ? null : normalizePhone(invitacion.identifier)
  const texto = encodeURIComponent(mensajeInvitacion(invitacion, origen))
  return `https://wa.me/${telefono?.slice(1) ?? ''}?text=${texto}`
}
