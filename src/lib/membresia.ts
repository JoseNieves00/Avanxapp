import { supabase } from '@/lib/supabase'

/** Lo lee la pantalla de entrada para explicar por qué se cerró la sesión. */
export const AVISO_RETIRADO = 'aviso_retirado'

/**
 * `true` solo cuando el servidor confirma que quien tenía rol en una empresa ya
 * no pertenece a ninguna. Ante cualquier duda (sin señal, error, sesión caída,
 * clave temporal) responde `false`, porque lo que sigue es borrar el teléfono.
 */
export async function fueRetirado(userId: string): Promise<boolean> {
  // `avanx_rol` solo existe si en este teléfono ya se vio una membresía.
  if (!localStorage.getItem('avanx_rol')) return false

  const [membresia, perfil, seguridad] = await Promise.all([
    supabase.from('organizacion_miembros').select('rol').eq('user_id', userId).limit(1),
    // Leer el perfil propio prueba que la consulta salió con la sesión de esta persona.
    supabase.from('usuarios_perfil').select('id').eq('id', userId).limit(1),
    // Con clave temporal el servidor oculta la membresía aunque siga vigente.
    supabase.from('seguridad_cuenta').select('debe_cambiar_clave').eq('user_id', userId).limit(1),
  ])
  if (membresia.error || perfil.error || seguridad.error) return false
  if (!membresia.data || !perfil.data?.length) return false
  if (seguridad.data?.[0]?.debe_cambiar_clave) return false
  return membresia.data.length === 0
}
