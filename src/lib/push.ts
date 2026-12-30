/** Recordatorio diario por Web Push en este teléfono. */
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { VAPID_PUBLIC_KEY } from '@/lib/vapid'

export type EstadoRecordatorios =
  | 'no-disponible' // sin configurar, o el navegador no tiene notificaciones
  | 'instalar-ios' // en iPhone solo funcionan desde la pantalla de inicio
  | 'inactivo'
  | 'bloqueado'
  | 'activo'

const esIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  // iPadOS se presenta como Mac.
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

const estaInstalada = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

async function suscripcionActual(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const registro = await navigator.serviceWorker.getRegistration()
  return (await registro?.pushManager?.getSubscription()) ?? null
}

export async function estadoRecordatorios(): Promise<EstadoRecordatorios> {
  if (!VAPID_PUBLIC_KEY || !isSupabaseConfigured) return 'no-disponible'
  if (esIos() && !estaInstalada()) return 'instalar-ios'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'no-disponible'
  }
  if (Notification.permission === 'denied') return 'bloqueado'
  return Notification.permission === 'granted' && (await suscripcionActual()) ? 'activo' : 'inactivo'
}

const AUN_INSTALANDO = 'La app aún se está instalando. Espera un minuto con señal e intenta de nuevo.'

/** La primera vez, la app sigue instalándose un rato: no basta con que esté registrada. */
function registroActivo(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, rechazar) => setTimeout(() => rechazar(new Error(AUN_INSTALANDO)), 30_000)),
  ])
}

/** Debe llamarse desde un toque: el iPhone no muestra el permiso de otra forma. */
export async function activarRecordatorios(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') return
  const registro = await registroActivo()
  const suscripcion = await registro.pushManager
    .subscribe({ userVisibleOnly: true, applicationServerKey: VAPID_PUBLIC_KEY })
    .catch(() => {
      // El mensaje del navegador llega en inglés.
      throw new Error('El teléfono no permitió activarlos. Cierra la app, ábrela e intenta de nuevo.')
    })
  const { data } = await supabase.auth.getSession()
  const { error } = await supabase
    .from('suscripciones_push')
    .upsert(
      { user_id: data.session?.user.id, endpoint: suscripcion.endpoint },
      { onConflict: 'endpoint', ignoreDuplicates: true },
    )
  if (error) {
    await suscripcion.unsubscribe()
    throw new Error('No se pudieron activar. Revisa la señal e intenta de nuevo.')
  }
}

/** Antes de salir: quien entre después no debe recibir los avisos de otra persona. */
export async function desactivarRecordatorios(): Promise<void> {
  const suscripcion = await suscripcionActual()
  if (!suscripcion) return
  // Si no hay señal, el servidor borra la fila cuando el servicio diga que ya no existe.
  await supabase.from('suscripciones_push').delete().eq('endpoint', suscripcion.endpoint)
  await suscripcion.unsubscribe()
}
