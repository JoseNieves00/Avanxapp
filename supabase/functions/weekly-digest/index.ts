import { createClient } from '@supabase/supabase-js'
import { timingSafeEqual } from '../_shared/crypto.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json, parseAllowedOrigins, readJson } from '../_shared/http.ts'

const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))

Deno.serve(
  handler('weekly-digest', { allowedOrigins, methods: 'POST, OPTIONS' }, async (req) => {
    if (req.method !== 'POST') {
      throw new ApiError('invalid_request', { message: 'Método no permitido.' })
    }

    const expectedSecret = Deno.env.get('CRON_SECRET') ?? ''
    const providedSecret = req.headers.get('x-cron-secret') ?? ''
    if (!expectedSecret || !timingSafeEqual(expectedSecret, providedSecret)) {
      throw new ApiError('unauthorized')
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !serviceRoleKey) {
      throw new ApiError('internal', { message: 'Configuración incompleta del servidor.' })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const body = await readJson<{ mode?: unknown }>(req)
    const mode = body.mode === 'daily_reminder' ? 'daily_reminder' : 'weekly_digest'

    const { data: obras, error: obrasErr } = await adminClient
      .from('obras')
      .select('id, organizacion_id, nombre, cliente_nombre, estado')
      .eq('estado', 'activa')
      .is('deleted_at', null)

    if (obrasErr) throw new ApiError('internal')

    if (mode === 'daily_reminder') {
      const hace24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const { data: recientes } = await adminClient
        .from('diario_obra_entradas')
        .select('obra_id')
        .neq('estado_revision', 'anulado')
        .gte('captured_at', hace24h)

      const conReporte = new Set((recientes ?? []).map((r) => r.obra_id))
      const sinReporte = (obras ?? []).filter((o) => !conReporte.has(o.id))

      return json({
        ok: true,
        mode,
        total_activas: obras?.length ?? 0,
        sin_reporte_24h: sinReporte.map((o) => ({
          id: o.id,
          organizacion_id: o.organizacion_id,
          nombre: o.nombre,
        })),
      })
    }

    // Resumen semanal consolidado por organización
    const hace7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const [{ data: reportes7d }, { data: incidenciasAbiertas }] = await Promise.all([
      adminClient
        .from('diario_obra_entradas')
        .select('obra_id')
        .eq('estado_revision', 'aprobado')
        .gte('captured_at', hace7d),
      adminClient.from('obra_incidencias').select('obra_id').neq('estado', 'cerrada'),
    ])

    const reportesPorObra = new Map<string, number>()
    for (const r of reportes7d ?? []) {
      reportesPorObra.set(r.obra_id, (reportesPorObra.get(r.obra_id) ?? 0) + 1)
    }

    const incPorObra = new Map<string, number>()
    for (const inc of incidenciasAbiertas ?? []) {
      incPorObra.set(inc.obra_id, (incPorObra.get(inc.obra_id) ?? 0) + 1)
    }

    const resumen = (obras ?? []).map((o) => ({
      obra_id: o.id,
      organizacion_id: o.organizacion_id,
      nombre: o.nombre,
      reportes_ultimos_7_dias: reportesPorObra.get(o.id) ?? 0,
      incidencias_abiertas: incPorObra.get(o.id) ?? 0,
    }))

    return json({ ok: true, mode, resumen })
  }),
)
