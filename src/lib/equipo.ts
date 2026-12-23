import type { Organizacion } from '@/lib/db'
import { db } from '@/lib/db'
import type { PlantillaPersonalizada } from '@/lib/obras'
import { supabase } from '@/lib/supabase'

export type RolOrganizacion = 'org_admin' | 'ingeniero' | 'campo' | 'cliente' | 'auditor'

export interface MiembroEquipo {
  id: string
  organizacion_id: string
  user_id: string
  rol: RolOrganizacion
  nombre_completo: string
  email: string
  telefono: string | null
  created_at: string
}

export interface CuentaEmpresaData {
  userId: string
  rolActual: RolOrganizacion
  organizacion: Organizacion
  miembros: MiembroEquipo[]
  plantillas: PlantillaPersonalizada[]
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export function etiquetaRol(rol: RolOrganizacion): string {
  switch (rol) {
    case 'org_admin':
      return 'Administrador'
    case 'ingeniero':
      return 'Ingeniero / Residente'
    case 'campo':
      return 'Empleado de campo'
    case 'cliente':
      return 'Cliente'
    case 'auditor':
      return 'Auditor'
  }
}

export async function cargarCuentaEmpresa(): Promise<CuentaEmpresaData | null> {
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id
  if (!userId) return null

  const { data: miMembresia, error: memErr } = await supabase
    .from('organizacion_miembros')
    .select('organizacion_id, rol')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()

  if (memErr || !miMembresia) return null

  const [{ data: org }, { data: miembrosRows }, { data: plantillasRows }] = await Promise.all([
    supabase
      .from('organizaciones')
      .select('*')
      .eq('id', miMembresia.organizacion_id)
      .single(),
    supabase
      .from('organizacion_miembros')
      .select('id, organizacion_id, user_id, rol, created_at, usuarios_perfil(nombre_completo, email, telefono)')
      .eq('organizacion_id', miMembresia.organizacion_id)
      .order('created_at', { ascending: true }),
    supabase
      .from('plantillas_proyecto')
      .select('id, nombre, tipo, descripcion, etapas')
      .eq('organizacion_id', miMembresia.organizacion_id)
      .order('created_at', { ascending: true }),
  ])

  if (!org) return null

  const miembros: MiembroEquipo[] = (miembrosRows ?? []).map((row) => {
    const perfilRaw = row.usuarios_perfil as unknown
    const perfil = (Array.isArray(perfilRaw) ? perfilRaw[0] : perfilRaw) as
      | { nombre_completo?: string; email?: string; telefono?: string | null }
      | null
    return {
      id: row.id as string,
      organizacion_id: row.organizacion_id as string,
      user_id: row.user_id as string,
      rol: row.rol as RolOrganizacion,
      nombre_completo: perfil?.nombre_completo || 'Usuario',
      email: perfil?.email || '',
      telefono: perfil?.telefono ?? null,
      created_at: row.created_at as string,
    }
  })

  await db.organizaciones.put(org as Organizacion)

  const plantillas: PlantillaPersonalizada[] = (plantillasRows ?? []).map((p) => ({
    id: p.id as string,
    nombre: p.nombre as string,
    tipo: (p.tipo as 'remodelacion' | 'obra_nueva') || 'remodelacion',
    descripcion: (p.descripcion as string) || '',
    etapas: Array.isArray(p.etapas) ? p.etapas : [],
  }))

  return {
    userId,
    rolActual: miMembresia.rol as RolOrganizacion,
    organizacion: org as Organizacion,
    miembros,
    plantillas,
  }
}

export async function guardarPlantillaServidor(
  orgId: string,
  plantilla: PlantillaPersonalizada,
): Promise<void> {
  const { error } = await supabase.from('plantillas_proyecto').upsert(
    {
      id: plantilla.id,
      organizacion_id: orgId,
      nombre: plantilla.nombre,
      tipo: plantilla.tipo,
      descripcion: plantilla.descripcion || null,
      etapas: plantilla.etapas,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  )
  if (error) throw new Error(error.message)
}

export async function eliminarPlantillaServidor(plantillaId: string): Promise<void> {
  const { error } = await supabase.from('plantillas_proyecto').delete().eq('id', plantillaId)
  if (error) throw new Error(error.message)
}

export async function actualizarOrganizacionServidor(
  orgId: string,
  patch: Partial<Pick<Organizacion, 'nombre' | 'nit_rut' | 'color_primario' | 'logo_url'>>,
): Promise<Organizacion> {
  const { data, error } = await supabase
    .from('organizaciones')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', orgId)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'No se pudo guardar la configuración de la empresa.')
  }

  await db.organizaciones.put(data as Organizacion)
  return data as Organizacion
}

async function callOrgTeam<T>(payload: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const accessToken = data.session?.access_token
  if (!accessToken) throw new Error('Inicia sesión para gestionar el equipo.')

  const res = await fetch(`${SUPABASE_URL}/functions/v1/org-team`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY ?? '',
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { message?: string }).message || 'No se pudo completar la operación.')
  }
  return (await res.json()) as T
}

export async function invitarMiembroEquipo(params: {
  organizacionId: string
  nombre: string
  identifier: string
  rol: RolOrganizacion
}): Promise<{ miembro: MiembroEquipo; temp_password: string | null }> {
  return callOrgTeam({
    action: 'invite',
    organizacion_id: params.organizacionId,
    nombre: params.nombre,
    identifier: params.identifier,
    rol: params.rol,
  })
}

export async function eliminarMiembroEquipo(organizacionId: string, miembroId: string): Promise<void> {
  await callOrgTeam({
    action: 'remove',
    organizacion_id: organizacionId,
    miembro_id: miembroId,
  })
}
