import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './errors.ts'

/** Rechaza a quien todavía no cambió su contraseña temporal. */
export async function exigirCuentaActiva(client: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await client
    .from('seguridad_cuenta')
    .select('debe_cambiar_clave')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new ApiError('internal')
  if (data?.debe_cambiar_clave) throw new ApiError('password_change_required')
}
