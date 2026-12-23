import { createClient } from '@supabase/supabase-js'
import { deriveOwnerToken, hashOwnerToken } from '../_shared/crypto.ts'
import { exigirCuentaActiva } from '../_shared/cuenta.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json, parseAllowedOrigins, readJson } from '../_shared/http.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))

Deno.serve(
  handler('owner-link', { allowedOrigins, methods: 'POST, OPTIONS' }, async (req) => {
    if (req.method !== 'POST') {
      throw new ApiError('invalid_request', { message: 'Método no permitido.' })
    }

    const authHeader = req.headers.get('authorization') ?? ''
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
    if (!token) throw new ApiError('unauthorized')

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const pepper = Deno.env.get('OWNER_TOKEN_PEPPER')

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !pepper) {
      throw new ApiError('internal', { message: 'Configuración incompleta del servidor.' })
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: userData, error: userErr } = await userClient.auth.getUser(token)
    if (userErr || !userData.user) throw new ApiError('unauthorized')

    const body = await readJson<{ obra_id?: unknown; rotate?: unknown }>(req)
    const obraId = typeof body.obra_id === 'string' ? body.obra_id.trim() : ''
    if (!UUID_RE.test(obraId)) {
      throw new ApiError('invalid_request', { message: 'obra_id inválido.' })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    await exigirCuentaActiva(adminClient, userData.user.id)

    const { data: obra, error: obraErr } = await adminClient
      .from('obras')
      .select('id, organizacion_id, token_version')
      .eq('id', obraId)
      .is('deleted_at', null)
      .maybeSingle()

    if (obraErr) throw new ApiError('internal')
    if (!obra) throw new ApiError('not_found')

    const { data: perfil } = await adminClient
      .from('usuarios_perfil')
      .select('is_super_admin')
      .eq('id', userData.user.id)
      .maybeSingle()

    if (!perfil?.is_super_admin) {
      const { data: miembro } = await adminClient
        .from('organizacion_miembros')
        .select('rol')
        .eq('organizacion_id', obra.organizacion_id)
        .eq('user_id', userData.user.id)
        .maybeSingle()

      if (!miembro || !['org_admin', 'ingeniero'].includes(miembro.rol)) {
        throw new ApiError('forbidden')
      }
    }

    const { data: org } = await adminClient
      .from('organizaciones')
      .select('estado')
      .eq('id', obra.organizacion_id)
      .maybeSingle()
    if (org?.estado === 'suspendida') throw new ApiError('subscription_inactive')

    // El enlace se deriva de la obra y su versión: compartirlo de nuevo no invalida
    // el anterior. `rotate: true` sube la versión y revoca los enlaces previos.
    const version = obra.token_version + (body.rotate === true ? 1 : 0)
    const ownerToken = await deriveOwnerToken(obra.id, version, pepper)
    const tokenHash = await hashOwnerToken(ownerToken, pepper)

    const { error: updateErr } = await adminClient
      .from('obras')
      .update({
        token_hash: tokenHash,
        token_version: version,
        token_cliente: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', obra.id)

    if (updateErr) throw new ApiError('internal')

    const appUrl = (Deno.env.get('APP_URL') || '').replace(/\/+$/, '')
    const path = `/v/${ownerToken}`
    return json({
      token: ownerToken,
      path,
      url: appUrl ? `${appUrl}${path}` : path,
    })
  }),
)
