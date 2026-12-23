import { createClient } from '@supabase/supabase-js'
import { generateTempPassword } from '../_shared/crypto.ts'
import { exigirCuentaActiva } from '../_shared/cuenta.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json, parseAllowedOrigins, readJson } from '../_shared/http.ts'
import { normalizePhone, phoneToAuthEmail } from '../_shared/phone.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const VALID_ROLES = new Set(['org_admin', 'ingeniero', 'campo', 'cliente', 'auditor'])
const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))

Deno.serve(
  handler('org-team', { allowedOrigins, methods: 'POST, OPTIONS' }, async (req) => {
    if (req.method !== 'POST') {
      throw new ApiError('invalid_request', { message: 'Método no permitido.' })
    }

    const authHeader = req.headers.get('authorization') ?? ''
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
    if (!jwt) throw new ApiError('unauthorized')

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      throw new ApiError('internal', { message: 'Configuración incompleta del servidor.' })
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: userData, error: userErr } = await userClient.auth.getUser(jwt)
    if (userErr || !userData.user) throw new ApiError('unauthorized')

    const body = await readJson<Record<string, unknown>>(req)
    const action = typeof body.action === 'string' ? body.action : ''
    const orgId = typeof body.organizacion_id === 'string' ? body.organizacion_id.trim() : ''
    if (!UUID_RE.test(orgId)) {
      throw new ApiError('invalid_request', { message: 'organizacion_id inválido.' })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    await exigirCuentaActiva(adminClient, userData.user.id)

    // Verificar que el solicitante es org_admin o super_admin
    const { data: perfil } = await adminClient
      .from('usuarios_perfil')
      .select('is_super_admin')
      .eq('id', userData.user.id)
      .maybeSingle()

    if (!perfil?.is_super_admin) {
      const { data: callerMember } = await adminClient
        .from('organizacion_miembros')
        .select('rol')
        .eq('organizacion_id', orgId)
        .eq('user_id', userData.user.id)
        .maybeSingle()

      if (callerMember?.rol !== 'org_admin') {
        throw new ApiError('forbidden')
      }
    }

    if (action === 'invite') {
      const nombre = typeof body.nombre === 'string' ? body.nombre.trim().slice(0, 120) : ''
      const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : ''
      const rol = typeof body.rol === 'string' ? body.rol.trim() : 'ingeniero'

      if (!nombre || !identifier || !VALID_ROLES.has(rol)) {
        throw new ApiError('invalid_request', { message: 'Nombre, teléfono/correo y rol son obligatorios.' })
      }

      const isEmail = identifier.includes('@')
      const phoneE164 = isEmail ? null : normalizePhone(identifier)
      const authEmail = isEmail
        ? identifier.toLowerCase()
        : phoneToAuthEmail(identifier, Deno.env.get('AUTH_EMAIL_DOMAIN') || undefined)

      if (!authEmail) {
        throw new ApiError('invalid_phone', { message: 'Ingresa un teléfono colombiano o correo válido.' })
      }

      // Buscar si ya existe en usuarios_perfil
      const { data: existingProfile } = await adminClient
        .from('usuarios_perfil')
        .select('id, email, nombre_completo, telefono')
        .eq('email', authEmail)
        .maybeSingle()

      let targetUserId = existingProfile?.id
      let tempPassword: string | null = null

      if (targetUserId === userData.user.id) {
        throw new ApiError('invalid_request', { message: 'No puedes cambiar tu propio rol.' })
      }

      // Se valida antes de crear la cuenta para no dejar usuarios sueltos.
      // Postgres (`validar_miembro`) vuelve a aplicar las mismas reglas.
      const { data: org } = await adminClient
        .from('organizaciones')
        .select('estado, limite_usuarios')
        .eq('id', orgId)
        .maybeSingle()
      if (!org) throw new ApiError('not_found')
      if (org.estado === 'suspendida') throw new ApiError('subscription_inactive')

      const { data: actuales, error: actualesErr } = await adminClient
        .from('organizacion_miembros')
        .select('user_id')
        .eq('organizacion_id', orgId)
      if (actualesErr) throw new ApiError('internal')
      const yaEsDelEquipo = actuales.some((m) => m.user_id === targetUserId)

      if (targetUserId && !yaEsDelEquipo) {
        const { data: otras, error: otrasErr } = await adminClient
          .from('organizacion_miembros')
          .select('id')
          .eq('user_id', targetUserId)
          .limit(1)
        if (otrasErr) throw new ApiError('internal')
        if (otras.length > 0) {
          throw new ApiError('phone_taken', { message: 'Esa cuenta ya pertenece a otra empresa.' })
        }
      }
      if (!yaEsDelEquipo && actuales.length >= org.limite_usuarios) {
        throw new ApiError('user_limit_reached')
      }

      if (!targetUserId) {
        tempPassword = generateTempPassword()
        const { data: createdAuth, error: createErr } = await adminClient.auth.admin.createUser({
          email: authEmail,
          password: tempPassword,
          email_confirm: true,
          user_metadata: {
            nombre_completo: nombre,
            must_change_password: true,
          },
        })

        if (createErr || !createdAuth.user) {
          throw new ApiError('internal', { message: createErr?.message || 'No se pudo crear el usuario.' })
        }

        targetUserId = createdAuth.user.id

        const { error: profErr } = await adminClient.from('usuarios_perfil').upsert({
          id: targetUserId,
          email: authEmail,
          nombre_completo: nombre,
          telefono: phoneE164,
        })
        if (profErr) throw new ApiError('internal')

        const { error: segErr } = await adminClient.from('seguridad_cuenta').upsert({ user_id: targetUserId })
        if (segErr) throw new ApiError('internal')
      }

      const { data: membership, error: memErr } = await adminClient
        .from('organizacion_miembros')
        .upsert(
          {
            organizacion_id: orgId,
            user_id: targetUserId,
            rol,
          },
          { onConflict: 'organizacion_id,user_id' },
        )
        .select('id, organizacion_id, user_id, rol, created_at')
        .single()

      if (memErr) throw new ApiError('internal')

      return json({
        ok: true,
        miembro: {
          ...membership,
          nombre_completo: existingProfile?.nombre_completo ?? nombre,
          email: authEmail,
          telefono: existingProfile?.telefono ?? phoneE164,
        },
        temp_password: tempPassword,
      })
    }

    if (action === 'update_role') {
      const miembroId = typeof body.miembro_id === 'string' ? body.miembro_id.trim() : ''
      const rol = typeof body.rol === 'string' ? body.rol.trim() : ''
      if (!UUID_RE.test(miembroId) || !VALID_ROLES.has(rol)) {
        throw new ApiError('invalid_request', { message: 'Datos de rol inválidos.' })
      }

      const { error: updErr } = await adminClient
        .from('organizacion_miembros')
        .update({ rol })
        .eq('id', miembroId)
        .eq('organizacion_id', orgId)
        .neq('user_id', userData.user.id)

      if (updErr) throw new ApiError('internal')
      return json({ ok: true })
    }

    if (action === 'remove') {
      const miembroId = typeof body.miembro_id === 'string' ? body.miembro_id.trim() : ''
      if (!UUID_RE.test(miembroId)) {
        throw new ApiError('invalid_request', { message: 'miembro_id inválido.' })
      }

      const { data: target } = await adminClient
        .from('organizacion_miembros')
        .select('user_id')
        .eq('id', miembroId)
        .eq('organizacion_id', orgId)
        .maybeSingle()

      if (!target) throw new ApiError('not_found')
      if (target.user_id === userData.user.id) {
        throw new ApiError('invalid_request', { message: 'No puedes eliminarte a ti mismo del equipo.' })
      }

      const { error: delErr } = await adminClient
        .from('organizacion_miembros')
        .delete()
        .eq('id', miembroId)
        .eq('organizacion_id', orgId)

      if (delErr) throw new ApiError('internal')
      return json({ ok: true })
    }

    throw new ApiError('invalid_request', { message: 'Acción no soportada.' })
  }),
)
