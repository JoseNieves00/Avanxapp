/** Recordatorio diario por Web Push a quien no ha enviado reporte. Solo lo llama el cron. */
import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from '../_shared/crypto.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json } from '../_shared/http.ts'
import { logError, logEvent } from '../_shared/log.ts'
import { autorizacionVapid, destinatarios, fechaBogota, inicioDelDiaBogota, type Suscripcion } from '../_shared/recordatorio.ts'

const CONTACTO = 'https://avanxapp-d9p9.vercel.app'

Deno.serve(
  handler('daily-reminder', { allowedOrigins: [], methods: 'POST, OPTIONS' }, async (req) => {
    if (req.method !== 'POST') throw new ApiError('invalid_request', { message: 'Método no permitido.' })

    const esperado = Deno.env.get('REMINDER_CRON_SECRET') ?? ''
    if (!esperado || !timingSafeEqual(esperado, req.headers.get('x-cron-secret') ?? '')) {
      throw new ApiError('unauthorized')
    }

    const url = Deno.env.get('SUPABASE_URL')
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const vapid = Deno.env.get('VAPID_PRIVATE_JWK')
    if (!url || !serviceRole || !vapid) {
      throw new ApiError('internal', { message: 'Configuración incompleta del servidor.' })
    }
    const privada = JSON.parse(atob(vapid)) as JsonWebKey
    const db = createClient(url, serviceRole, { auth: { persistSession: false, autoRefreshToken: false } })

    const ahora = new Date()
    const hoy = fechaBogota(ahora)

    const { data: suscripciones, error } = await db
      .from('suscripciones_push')
      .select('id, user_id, endpoint, ultimo_envio')
    if (error) throw new ApiError('internal')
    if (!suscripciones?.length) return json({ ok: true, enviados: 0 })

    const usuarios = [...new Set(suscripciones.map((s) => s.user_id))]
    const [miembros, obras, reportes] = await Promise.all([
      db.from('organizacion_miembros').select('user_id, organizacion_id, rol').in('user_id', usuarios),
      db.from('obras').select('organizacion_id, organizaciones!inner(estado)').eq('estado', 'activa')
        .is('deleted_at', null).neq('organizaciones.estado', 'suspendida'),
      db.from('diario_obra_entradas').select('ingeniero_id').in('ingeniero_id', usuarios)
        .neq('estado_revision', 'anulado').gte('captured_at', inicioDelDiaBogota(ahora)),
    ])
    if (miembros.error || obras.error || reportes.error) throw new ApiError('internal')

    const lista = destinatarios(suscripciones as Suscripcion[], {
      miembros: miembros.data,
      organizacionesConObra: new Set(obras.data.map((o) => o.organizacion_id as string)),
      yaReportaron: new Set(reportes.data.map((r) => r.ingeniero_id as string)),
      hoy,
    })

    let enviados = 0
    let fallidos = 0
    for (const s of lista) {
      try {
        const res = await fetch(s.endpoint, {
          method: 'POST',
          // Si el teléfono no tiene señal, el servicio lo guarda hasta 6 horas: nada de avisos a medianoche.
          headers: { Authorization: await autorizacionVapid(s.endpoint, privada, CONTACTO), TTL: '21600' },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        })
        if (res.ok) {
          enviados += 1
          await db.from('suscripciones_push').update({ ultimo_envio: hoy }).eq('id', s.id)
        } else if (res.status === 404 || res.status === 410) {
          // El teléfono ya no existe para el servicio.
          await db.from('suscripciones_push').delete().eq('id', s.id)
        } else {
          fallidos += 1
          logEvent('daily-reminder', 'push_rechazado', { status: res.status })
        }
      } catch (err) {
        fallidos += 1
        logError('daily-reminder', err)
      }
    }

    logEvent('daily-reminder', 'enviado', { enviados, fallidos, candidatos: lista.length })
    return json({ ok: true, enviados, fallidos })
  }),
)
