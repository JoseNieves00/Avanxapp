import type { Etapa, Obra, ObraAdicional } from '@/lib/db'
import { supabase } from '@/lib/supabase'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export interface PortalEmpresa {
  nombre: string
  logo_url: string | null
  color_primario: string | null
  color_secundario: string | null
}

export interface PortalFoto {
  id: string
  entrada_id: string
  obra_id: string
  url: string
  captured_at: string
}

export type PortalObra = Pick<
  Obra,
  | 'id'
  | 'nombre'
  | 'tipo_proyecto'
  | 'cliente_nombre'
  | 'direccion'
  | 'fecha_inicio'
  | 'fecha_fin_estimada'
  | 'estado'
  | 'modelo_visual_tipo'
  | 'modelo_visual_url'
  | 'entregado_a_conformidad'
  | 'entregado_cliente_nombre'
  | 'entregado_at'
  | 'entregado_notas'
>

/** La empresa puede ocultar cantidades: en ese caso llegan en `null`. */
export type PortalEtapa = Omit<Etapa, 'cantidad_total' | 'cantidad_acumulada'> & {
  cantidad_total: number | null
  cantidad_acumulada: number | null
}

export interface PortalReporte {
  id: string
  etapa_id: string | null
  clima: string | null
  captured_at: string
  texto: string
  cantidad_reportada: number | null
}

/** `costo_adicional` es `null` cuando la empresa oculta el dinero ya respondido. */
export type PortalAdicional = Omit<ObraAdicional, 'costo_adicional'> & { costo_adicional: number | null }

export interface PortalViewData {
  empresa: PortalEmpresa
  obra: PortalObra
  opciones: { cantidades: boolean; dinero: boolean }
  presupuesto: number | null
  etapas: PortalEtapa[]
  reportes: PortalReporte[]
  adicionales: PortalAdicional[]
  fotos: PortalFoto[]
}

function ownerViewHeaders(): Record<string, string> {
  return {
    apikey: SUPABASE_ANON_KEY ?? '',
    'Content-Type': 'application/json',
  }
}

export async function fetchOwnerView(token: string): Promise<PortalViewData | null> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/owner-view`, {
    method: 'GET',
    headers: {
      ...ownerViewHeaders(),
      'x-owner-token': token,
    },
  })

  if (res.status === 404) return null
  if (!res.ok) {
    throw new Error('No se pudo cargar el portal del proyecto.')
  }
  return (await res.json()) as PortalViewData
}

export async function responderAdicionalPortal(params: {
  token: string
  adicionalId: string
  decision: 'aprobado' | 'rechazado'
  actorNombre: string
}): Promise<PortalAdicional> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/owner-view`, {
    method: 'POST',
    headers: ownerViewHeaders(),
    body: JSON.stringify({
      token: params.token,
      action: 'responder_adicional',
      adicional_id: params.adicionalId,
      decision: params.decision,
      actor_nombre: params.actorNombre,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { message?: string }).message || 'No se pudo registrar tu respuesta.')
  }
  const data = (await res.json()) as { adicional: PortalAdicional }
  return data.adicional
}

export async function aceptarConformidadPortal(params: {
  token: string
  actorNombre: string
  notas?: string
}): Promise<Partial<PortalObra>> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/owner-view`, {
    method: 'POST',
    headers: ownerViewHeaders(),
    body: JSON.stringify({
      token: params.token,
      action: 'aceptar_conformidad',
      actor_nombre: params.actorNombre,
      notas: params.notas,
    }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { message?: string }).message || 'No se pudo registrar la conformidad.')
  }
  const data = (await res.json()) as { obra: Partial<PortalObra> }
  return data.obra
}

/** El enlace es estable por obra; `rotar` anula el anterior y crea uno nuevo. */
export async function generarEnlacePortal(
  obraId: string,
  { rotar = false }: { rotar?: boolean } = {},
): Promise<{ token: string; path: string; url: string }> {
  const { data } = await supabase.auth.getSession()
  const accessToken = data.session?.access_token
  if (!accessToken) {
    throw new Error('Inicia sesión para generar el enlace del cliente.')
  }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/owner-link`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY ?? '',
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ obra_id: obraId, rotate: rotar }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { message?: string }).message || 'No se pudo generar el enlace del cliente.')
  }

  return (await res.json()) as { token: string; path: string; url: string }
}
