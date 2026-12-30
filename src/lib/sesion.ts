import { db } from '@/lib/db'
import { desactivarRecordatorios } from '@/lib/push'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'

/** Cambios que todavía no han llegado al servidor. */
export async function contarPendientes(): Promise<number> {
  const [cambios, voz, fotos] = await Promise.all([
    db.outbox.count(),
    db.reportesVoz.count(),
    db.mediaQueue.where('status').anyOf(['pending', 'error', 'uploading']).count(),
  ])
  return cambios + voz + fotos
}

/**
 * Cierra la sesión y borra los datos del dispositivo, para que la siguiente
 * persona que entre en este teléfono no vea los de otra empresa.
 */
export async function cerrarSesion(): Promise<void> {
  // Con la sesión abierta, para poder borrar la suscripción. Nunca impide salir.
  await desactivarRecordatorios().catch(() => {})
  if (isSupabaseConfigured) await supabase.auth.signOut()
  await borrarDatosLocales()
}

async function borrarDatosLocales(): Promise<void> {
  // Cubre a quien dejó la sesión vencida sin salir.
  await desactivarRecordatorios().catch(() => {})
  await Promise.all(db.tables.map((tabla) => tabla.clear()))
  for (const clave of Object.keys(localStorage)) {
    if (clave.startsWith('avanx_')) localStorage.removeItem(clave)
  }
}

const CLAVE_USUARIO = 'avanx_usuario'

/**
 * Se llama al entrar. Si en el teléfono quedaron datos de otra persona (su sesión
 * venció sin salir), se borran antes de mostrar o enviar nada. Devuelve `false`
 * si había cambios sin enviar y se decidió no borrarlos.
 */
export async function prepararDispositivo(userId: string): Promise<boolean> {
  const anterior = localStorage.getItem(CLAVE_USUARIO)
  if (anterior && anterior !== userId) {
    const pendientes = await contarPendientes()
    if (
      pendientes > 0 &&
      !confirm(`Otra persona dejó ${pendientes} cambio(s) sin enviar en este teléfono. ¿Borrarlos y continuar?`)
    ) {
      return false
    }
    await borrarDatosLocales()
  }
  localStorage.setItem(CLAVE_USUARIO, userId)
  return true
}
