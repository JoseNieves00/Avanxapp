import { isSupabaseConfigured, supabase } from '@/lib/supabase'

/** Dictado por voz e IA a través de la Edge Function `groq-ia`. Sin servidor no hay dictado. */

export interface EtapaContexto {
  id: string
  nombre: string
  unidad_medida?: string
  cantidad_total?: number
  cantidad_acumulada?: number
}

export interface EstructuraReporteIA {
  avances: { etapa_id: string; cantidad_reportada: number }[]
  nota_tecnica: string
  resumen_cliente: string
  clima: 'soleado' | 'lluvia' | 'nublado' | null
  personal_activo: number | null
  incidencia: string | null
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Con señal débil una petición puede quedar colgada y bloquear el reporte. */
const limiteDeTiempo = () => AbortSignal.timeout?.(45_000)

async function getSessionHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const accessToken = data.session?.access_token
  if (!accessToken) {
    throw new Error('Inicia sesión para usar el asistente de voz con IA.')
  }
  return {
    apikey: SUPABASE_ANON_KEY ?? '',
    Authorization: `Bearer ${accessToken}`,
  }
}

function exigirServidor(): void {
  if (!isSupabaseConfigured) throw new Error('El dictado necesita conexión con el servidor. Escribe el reporte.')
}

async function mensajeDeError(res: Response, respaldo: string): Promise<string> {
  const cuerpo = (await res.json().catch(() => null)) as { message?: string } | null
  return cuerpo?.message ?? respaldo
}

export async function transcribirAudioConGroq(audioBlob: Blob): Promise<string> {
  exigirServidor()
  const headers = await getSessionHeaders()
  const formData = new FormData()
  formData.append('file', audioBlob, 'audio.webm')

  const res = await fetch(`${SUPABASE_URL}/functions/v1/groq-ia/transcribe`, {
    method: 'POST',
    headers,
    body: formData,
    signal: limiteDeTiempo(),
  })
  if (!res.ok) throw new Error(await mensajeDeError(res, 'No se pudo transcribir el audio.'))
  return ((await res.json()) as { text: string }).text
}

/** Reparte lo dictado entre las fases y redacta la nota para el cliente. */
export async function estructurarReporteConGroq(
  transcript: string,
  etapas: EtapaContexto[],
): Promise<EstructuraReporteIA> {
  exigirServidor()
  const headers = await getSessionHeaders()
  const res = await fetch(`${SUPABASE_URL}/functions/v1/groq-ia`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript, etapas }),
    signal: limiteDeTiempo(),
  })
  if (!res.ok) throw new Error(await mensajeDeError(res, 'No se pudo organizar el reporte.'))

  const datos = (await res.json()) as Partial<EstructuraReporteIA>
  // La IA puede devolver fases que no existen o números inválidos.
  const ids = new Set(etapas.map((e) => e.id))
  return {
    avances: (Array.isArray(datos.avances) ? datos.avances : []).filter(
      (a) => ids.has(a.etapa_id) && Number.isFinite(a.cantidad_reportada) && a.cantidad_reportada >= 0,
    ),
    // La IA puede llenar las cantidades y dejar la nota vacía: lo dictado no se pierde.
    nota_tecnica: datos.nota_tecnica?.trim() || transcript,
    resumen_cliente: datos.resumen_cliente ?? '',
    clima: datos.clima === 'soleado' || datos.clima === 'lluvia' || datos.clima === 'nublado' ? datos.clima : null,
    personal_activo: Number(datos.personal_activo) > 0 ? Number(datos.personal_activo) : null,
    incidencia: datos.incidencia || null,
  }
}
