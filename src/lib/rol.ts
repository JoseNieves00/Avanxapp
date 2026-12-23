import { useEffect, useState } from 'react'
import type { RolOrganizacion } from '@/lib/equipo'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

const CLAVE = 'avanx_rol'

export interface Permisos {
  rol: RolOrganizacion
  /** Ve presupuesto, compras y adicionales. */
  veDinero: boolean
  /** Crea y edita obras, aprueba reportes. */
  supervisa: boolean
  /** Puede registrar avances. */
  reporta: boolean
}

export function permisosDe(rol: RolOrganizacion): Permisos {
  return {
    rol,
    veDinero: rol === 'org_admin' || rol === 'ingeniero' || rol === 'auditor',
    supervisa: rol === 'org_admin' || rol === 'ingeniero',
    reporta: rol === 'org_admin' || rol === 'ingeniero' || rol === 'campo',
  }
}

/**
 * Rol del usuario en su empresa, guardado para usarlo sin señal. Mientras no se
 * conozca se asume el de menos permisos. Postgres aplica las reglas reales.
 */
export function usePermisos(): Permisos {
  const [rol, setRol] = useState<RolOrganizacion>(() =>
    isSupabaseConfigured ? ((localStorage.getItem(CLAVE) as RolOrganizacion) || 'campo') : 'org_admin',
  )

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let activo = true
    void (async () => {
      const { data: sesion } = await supabase.auth.getSession()
      const userId = sesion.session?.user?.id
      if (!userId) return
      const { data } = await supabase
        .from('organizacion_miembros')
        .select('rol')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle()
      if (!data) return
      localStorage.setItem(CLAVE, data.rol)
      if (activo) setRol(data.rol as RolOrganizacion)
    })()
    return () => {
      activo = false
    }
  }, [])

  return permisosDe(rol)
}
