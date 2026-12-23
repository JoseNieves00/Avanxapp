import { createClient } from '@supabase/supabase-js'
import { hashOwnerToken, OWNER_TOKEN_RE, sha256Hex } from '../_shared/crypto.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json, parseAllowedOrigins, readJson } from '../_shared/http.ts'
import {
  bloqueoConformidad,
  ocultarCantidades,
  ocultarDinero,
  opcionesPortal,
} from '../_shared/portal.ts'

const LEGACY_HEX_RE = /^[0-9a-f]{24}$/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))

function getAdminClient() {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    throw new ApiError('internal', { message: 'Configuración incompleta del servidor.' })
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

async function resolveObraByToken(adminClient: ReturnType<typeof getAdminClient>, rawToken: string) {
  const token = rawToken.trim()
  const pepper = Deno.env.get('OWNER_TOKEN_PEPPER')

  const selectCols =
    'id, organizacion_id, nombre, tipo_proyecto, cliente_nombre, direccion, fecha_inicio, fecha_fin_estimada, estado, modelo_visual_tipo, modelo_visual_url, modulos_activos, entregado_a_conformidad, entregado_cliente_nombre, entregado_at, entregado_notas'

  if (OWNER_TOKEN_RE.test(token)) {
    if (!pepper) throw new ApiError('internal', { message: 'Falta OWNER_TOKEN_PEPPER.' })
    const tokenHash = await hashOwnerToken(token, pepper)
    const { data, error } = await adminClient
      .from('obras')
      .select(selectCols)
      .eq('token_hash', tokenHash)
      .is('deleted_at', null)
      .maybeSingle()
    if (error) throw new ApiError('internal')
    if (!data) throw new ApiError('token_invalid')
    return data
  }

  // Compatibilidad temporal con tokens hexadecimales legados de 24 caracteres
  if (LEGACY_HEX_RE.test(token)) {
    const { data, error } = await adminClient
      .from('obras')
      .select(selectCols)
      .eq('token_cliente', token)
      .is('deleted_at', null)
      .maybeSingle()
    if (error) throw new ApiError('internal')
    if (!data) throw new ApiError('token_invalid')
    return data
  }

  throw new ApiError('token_invalid')
}

function extractClientMeta(req: Request) {
  const forwarded = req.headers.get('x-forwarded-for')
  const ip = forwarded?.split(',')[0]?.trim() || req.headers.get('cf-connecting-ip') || null
  const userAgent = req.headers.get('user-agent')?.slice(0, 512) || null
  return { ip, userAgent }
}

Deno.serve(
  handler('owner-view', { allowedOrigins, methods: 'GET, POST, OPTIONS' }, async (req) => {
    const adminClient = getAdminClient()

    if (req.method === 'GET') {
      const url = new URL(req.url)
      const token = req.headers.get('x-owner-token') ?? url.searchParams.get('token') ?? ''
      const obra = await resolveObraByToken(adminClient, token)

      const [{ data: org }, { data: etapas }, { data: reportes }, { data: adicionales }, { data: fotosRows }] =
        await Promise.all([
          adminClient
            .from('organizaciones')
            .select('nombre, logo_url, color_primario, color_secundario')
            .eq('id', obra.organizacion_id)
            .maybeSingle(),
          adminClient
            .from('obra_etapas')
            .select(
              'id, obra_id, nombre, descripcion, orden, peso, tipo_medicion, cantidad_total, cantidad_acumulada, unidad_medida, checklists_items, porcentaje, estado, fecha_inicio_estimada, fecha_fin_estimada',
            )
            .eq('obra_id', obra.id)
            .is('deleted_at', null)
            .order('orden', { ascending: true }),
          adminClient
            .from('diario_obra_entradas')
            .select(
              'id, obra_id, etapa_id, tipo, cantidad_reportada, nota_tecnica, resumen_cliente_ia, clima, captured_at',
            )
            .eq('obra_id', obra.id)
            .eq('estado_revision', 'aprobado')
            .order('captured_at', { ascending: false })
            .limit(50),
          adminClient
            .from('obra_adicionales')
            .select(
              'id, obra_id, titulo, descripcion, costo_adicional, tiempo_adicional_dias, foto_url, estado, aprobado_at, aprobado_por_nombre, created_at',
            )
            .eq('obra_id', obra.id)
            .order('created_at', { ascending: false }),
          adminClient
            .from('diario_fotos')
            // Solo fotos de reportes aprobados.
            .select('id, entrada_id, obra_id, storage_path, captured_at, diario_obra_entradas!inner(estado_revision)')
            .eq('obra_id', obra.id)
            .eq('diario_obra_entradas.estado_revision', 'aprobado')
            .order('captured_at', { ascending: false })
            .limit(100),
        ])

      const paths = (fotosRows ?? []).map((f) => f.storage_path).filter(Boolean)
      const signedMap = new Map<string, string>()
      if (paths.length > 0) {
        const { data: signedList } = await adminClient.storage
          .from('obra-fotos')
          .createSignedUrls(paths, 3600)
        for (const item of signedList ?? []) {
          if (item.path && item.signedUrl) {
            signedMap.set(item.path, item.signedUrl)
          }
        }
      }

      const fotos = (fotosRows ?? [])
        .map((f) => ({
          id: f.id,
          entrada_id: f.entrada_id,
          obra_id: f.obra_id,
          url: signedMap.get(f.storage_path) ?? null,
          captured_at: f.captured_at,
        }))
        .filter((f) => f.url !== null)

      const opciones = opcionesPortal(obra.modulos_activos)
      const { data: finanzas, error: finanzasErr } = opciones.dinero
        ? await adminClient.from('obra_finanzas').select('presupuesto_estimado').eq('obra_id', obra.id).maybeSingle()
        : { data: null, error: null }
      if (finanzasErr) throw new ApiError('internal')

      const obraPublica: Record<string, unknown> = { ...obra }
      // Datos internos que no salen al portal.
      delete obraPublica.organizacion_id
      delete obraPublica.modulos_activos

      return json({
        empresa: org ?? {
          nombre: 'Constructora / Estudio',
          logo_url: null,
          color_primario: '#0B2D5B',
          color_secundario: '#FF6600',
        },
        obra: obraPublica,
        opciones,
        presupuesto: opciones.dinero ? Number(finanzas?.presupuesto_estimado) || 0 : null,
        etapas: ocultarCantidades(etapas ?? [], opciones),
        // La nota técnica solo llega si no hay texto para el cliente.
        reportes: (reportes ?? []).map(({ nota_tecnica, resumen_cliente_ia, cantidad_reportada, ...r }) => ({
          ...r,
          texto: resumen_cliente_ia || nota_tecnica,
          cantidad_reportada: opciones.cantidades ? cantidad_reportada : null,
        })),
        adicionales: ocultarDinero(adicionales ?? [], opciones),
        fotos,
      })
    }

    if (req.method === 'POST') {
      const body = await readJson<Record<string, unknown>>(req)
      const token = typeof body.token === 'string' ? body.token : req.headers.get('x-owner-token') ?? ''
      const action = typeof body.action === 'string' ? body.action : ''
      const obra = await resolveObraByToken(adminClient, token)
      const { ip, userAgent } = extractClientMeta(req)
      const now = new Date().toISOString()

      if (action === 'responder_adicional') {
        const adicionalId = typeof body.adicional_id === 'string' ? body.adicional_id.trim() : ''
        const decision = body.decision === 'aprobado' || body.decision === 'rechazado' ? body.decision : null
        const actorNombre = typeof body.actor_nombre === 'string' ? body.actor_nombre.trim().slice(0, 120) : ''

        if (!UUID_RE.test(adicionalId) || !decision || actorNombre.length < 3) {
          throw new ApiError('invalid_request', { message: 'Datos de aprobación inválidos.' })
        }

        const { data: adicional, error: adErr } = await adminClient
          .from('obra_adicionales')
          .select('id, obra_id, titulo, costo_adicional, tiempo_adicional_dias, estado')
          .eq('id', adicionalId)
          .eq('obra_id', obra.id)
          .maybeSingle()

        if (adErr) throw new ApiError('internal')
        if (!adicional) throw new ApiError('not_found')
        if (adicional.estado !== 'pendiente') {
          throw new ApiError('invalid_request', { message: 'Este adicional ya fue respondido.' })
        }

        const { data: updated, error: updErr } = await adminClient
          .from('obra_adicionales')
          .update({
            estado: decision,
            aprobado_at: now,
            aprobado_por_nombre: actorNombre,
            updated_at: now,
          })
          .eq('id', adicional.id)
          .eq('estado', 'pendiente')
          .select(
            'id, obra_id, titulo, descripcion, costo_adicional, tiempo_adicional_dias, estado, aprobado_at, aprobado_por_nombre, created_at',
          )
          .maybeSingle()

        if (updErr) throw new ApiError('internal')
        if (!updated) throw new ApiError('invalid_request', { message: 'Este adicional ya fue respondido.' })

        const payloadHash = await sha256Hex(
          JSON.stringify({
            adicional_id: adicional.id,
            titulo: adicional.titulo,
            costo_adicional: adicional.costo_adicional,
            tiempo_adicional_dias: adicional.tiempo_adicional_dias,
            decision,
            actor_nombre: actorNombre,
            at: now,
          }),
        )

        const { error: evErr } = await adminClient.from('obra_portal_eventos').insert({
          obra_id: obra.id,
          tipo: decision === 'aprobado' ? 'adicional_aprobado' : 'adicional_rechazado',
          referencia_id: adicional.id,
          actor_nombre: actorNombre,
          ip_address: ip,
          user_agent: userAgent,
          payload_hash: payloadHash,
        })
        if (evErr) {
          // Sin constancia no hay respuesta: se deshace para que el cliente reintente.
          await adminClient
            .from('obra_adicionales')
            .update({ estado: 'pendiente', aprobado_at: null, aprobado_por_nombre: null })
            .eq('id', adicional.id)
          throw new ApiError('internal')
        }

        return json({ ok: true, adicional: updated })
      }

      if (action === 'aceptar_conformidad') {
        const actorNombre = typeof body.actor_nombre === 'string' ? body.actor_nombre.trim().slice(0, 120) : ''
        const notas = typeof body.notas === 'string' ? body.notas.trim().slice(0, 1000) : null

        if (!actorNombre) {
          throw new ApiError('invalid_request', { message: 'El nombre de quien recibe a conformidad es requerido.' })
        }
        if (obra.entregado_a_conformidad) {
          throw new ApiError('invalid_request', { message: 'La obra ya cuenta con acta de conformidad.' })
        }

        const [{ data: etapas, error: etErr }, { count, error: adErr }] = await Promise.all([
          adminClient.from('obra_etapas').select('peso, porcentaje').eq('obra_id', obra.id).is('deleted_at', null),
          adminClient
            .from('obra_adicionales')
            .select('id', { count: 'exact', head: true })
            .eq('obra_id', obra.id)
            .eq('estado', 'pendiente'),
        ])
        if (etErr || adErr) throw new ApiError('internal')
        const bloqueo = bloqueoConformidad(etapas ?? [], count ?? 0)
        if (bloqueo) throw new ApiError('invalid_request', { message: bloqueo })

        const { data: updatedObra, error: updErr } = await adminClient
          .from('obras')
          .update({
            estado: 'entregada',
            entregado_a_conformidad: true,
            entregado_cliente_nombre: actorNombre,
            entregado_at: now,
            entregado_notas: notas,
            updated_at: now,
          })
          .eq('id', obra.id)
          .select('estado, entregado_a_conformidad, entregado_cliente_nombre, entregado_at, entregado_notas')
          .single()

        if (updErr) throw new ApiError('internal')

        const payloadHash = await sha256Hex(
          JSON.stringify({
            obra_id: obra.id,
            actor_nombre: actorNombre,
            notas,
            at: now,
          }),
        )

        const { error: evErr } = await adminClient.from('obra_portal_eventos').insert({
          obra_id: obra.id,
          tipo: 'conformidad_entrega',
          referencia_id: obra.id,
          actor_nombre: actorNombre,
          ip_address: ip,
          user_agent: userAgent,
          payload_hash: payloadHash,
        })
        if (evErr) {
          await adminClient
            .from('obras')
            .update({
              estado: obra.estado,
              entregado_a_conformidad: false,
              entregado_cliente_nombre: null,
              entregado_at: null,
              entregado_notas: null,
            })
            .eq('id', obra.id)
          throw new ApiError('internal')
        }

        return json({ ok: true, obra: updatedObra })
      }

      throw new ApiError('invalid_request', { message: 'Acción no soportada.' })
    }

    throw new ApiError('invalid_request', { message: 'Método no permitido.' })
  }),
)
