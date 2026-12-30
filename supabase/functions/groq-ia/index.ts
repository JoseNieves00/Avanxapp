import { createClient } from '@supabase/supabase-js'
import { exigirCuentaActiva } from '../_shared/cuenta.ts'
import { sinEcoDelVocabulario, VOCABULARIO_OBRA } from '../_shared/dictado.ts'
import { ApiError } from '../_shared/errors.ts'
import { handler, json, parseAllowedOrigins, readJson } from '../_shared/http.ts'
import { logError } from '../_shared/log.ts'

const MAX_AUDIO_BYTES = 10 * 1024 * 1024 // 10 MB
const MAX_TRANSCRIPT_CHARS = 8000
// Groq retira modelos: ver https://console.groq.com/docs/deprecations
const MODELO_TRANSCRIPCION = 'whisper-large-v3-turbo'
const MODELO_REPORTE = 'openai/gpt-oss-120b'
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 20

/** Solo estado y código de Groq: nunca el dictado ni la clave. */
async function registrarFallo(paso: string, res: Response): Promise<void> {
  const cuerpo = (await res.json().catch(() => null)) as { error?: { code?: string } } | null
  logError('groq-ia', 'Groq rechazó la solicitud', { paso, estado: res.status, codigo: cuerpo?.error?.code })
}

const userBuckets = new Map<string, { count: number; resetAt: number }>()

function checkRateLimit(userId: string): void {
  const now = Date.now()
  const entry = userBuckets.get(userId)
  if (!entry || now >= entry.resetAt) {
    userBuckets.set(userId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    return
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    throw new ApiError('rate_limited', {
      headers: { 'Retry-After': String(Math.ceil((entry.resetAt - now) / 1000)) },
    })
  }
  entry.count += 1
}

async function requireAuthenticatedUser(req: Request): Promise<string> {
  const authHeader = req.headers.get('authorization') ?? ''
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  const token = match?.[1]?.trim()
  if (!token) throw new ApiError('unauthorized')

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new ApiError('internal', { message: 'Configuración de Supabase incompleta.' })
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) throw new ApiError('unauthorized')
  await exigirCuentaActiva(supabase, data.user.id)
  return data.user.id
}

const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'))

Deno.serve(
  handler('groq-ia', { allowedOrigins, methods: 'POST, OPTIONS' }, async (req) => {
    if (req.method !== 'POST') {
      throw new ApiError('invalid_request', { message: 'Método no permitido.' })
    }

    const userId = await requireAuthenticatedUser(req)
    checkRateLimit(userId)

    const groqApiKey = Deno.env.get('GROQ_API_KEY')
    if (!groqApiKey) {
      throw new ApiError('internal', { message: 'Falta la variable de entorno GROQ_API_KEY en Supabase.' })
    }

    const url = new URL(req.url)
    const action = url.pathname.split('/').pop()
    const contentType = req.headers.get('content-type') ?? ''

    // --------------------------------------------------------------------------
    // 1. TRANSCRIPCIÓN DE AUDIO (Whisper LPU)
    // --------------------------------------------------------------------------
    if (action === 'transcribe' || contentType.includes('multipart/form-data')) {
      const contentLength = Number(req.headers.get('content-length') ?? 0)
      if (contentLength > MAX_AUDIO_BYTES + 64 * 1024) {
        throw new ApiError('invalid_request', { message: 'El archivo de audio supera el límite de 10 MB.' })
      }

      const formData = await req.formData()
      const audioFile = formData.get('file')
      if (!(audioFile instanceof File)) {
        throw new ApiError('invalid_request', { message: 'No se envió ningún archivo de audio en el campo "file".' })
      }
      if (audioFile.size === 0 || audioFile.size > MAX_AUDIO_BYTES) {
        throw new ApiError('invalid_request', { message: 'El audio debe pesar entre 1 byte y 10 MB.' })
      }

      const groqFormData = new FormData()
      groqFormData.append('file', audioFile)
      groqFormData.append('model', MODELO_TRANSCRIPCION)
      groqFormData.append('language', 'es')
      groqFormData.append('prompt', VOCABULARIO_OBRA)
      groqFormData.append('response_format', 'json')

      const whisperRes = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqApiKey}` },
        body: groqFormData,
      })

      if (!whisperRes.ok) {
        await registrarFallo('transcripción', whisperRes)
        throw new ApiError('internal', { message: 'No se pudo transcribir el audio.' })
      }

      const whisperData = await whisperRes.json()
      return json({ text: sinEcoDelVocabulario(String(whisperData.text ?? '')) })
    }

    // --------------------------------------------------------------------------
    // 2. ESTRUCTURACIÓN DE REPORTE Y RESUMEN PARA CLIENTE (Llama 3.3 70B)
    // --------------------------------------------------------------------------
    const body = await readJson<{ transcript?: unknown; etapas?: unknown }>(req, 128 * 1024)
    const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : ''
    const etapas = Array.isArray(body.etapas) ? body.etapas.slice(0, 100) : []

    if (!transcript) {
      throw new ApiError('invalid_request', { message: 'El campo "transcript" es requerido.' })
    }
    if (transcript.length > MAX_TRANSCRIPT_CHARS) {
      throw new ApiError('invalid_request', { message: 'La transcripción supera el máximo permitido.' })
    }

    const systemPrompt = `Organizas el dictado de obra de un trabajador colombiano en un JSON.

Las etapas activas del proyecto son:
${JSON.stringify(etapas, null, 2)}

Reglas:
1. "avances": una entrada por cada etapa mencionada, con "etapa_id" (un ID de la lista) y "cantidad_reportada" (número ejecutado hoy en esa etapa; 0 si no dijo un número). Nunca inventes cantidades ni etapas. Si nada coincide, devuelve [].
2. "resumen_cliente": lo mismo que se dictó, para el dueño de la obra, en una o dos frases sencillas y con las palabras del dictado. Solo corrige ortografía, puntuación y muletillas. No agregues causas, consecuencias, soluciones, promesas, tranquilizaciones, adjetivos ni unidades que no se dijeron (si dijo "metros", no escribas "metros cuadrados").
3. "clima": solo si lo mencionó ('soleado', 'lluvia', 'nublado'), si no null.
4. "personal_activo": número de operarios o ayudantes presentes si se mencionó, si no null.

Ejemplo de dictado: "eh hoy pegamos como tres metros de enchape en el baño y se acabó el pegante"
"resumen_cliente" correcto: "Hoy pegamos como tres metros de enchape en el baño y se acabó el pegante."
"resumen_cliente" incorrecto: "Instalamos 3 m² de enchape; ya estamos gestionando el material faltante."

Devuelve ÚNICAMENTE un objeto JSON válido con estas claves:
{
  "avances": [{ "etapa_id": string, "cantidad_reportada": number }],
  "resumen_cliente": string,
  "clima": string | null,
  "personal_activo": number | null
}`

    const chatRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODELO_REPORTE,
        // Modelo con razonamiento: poco esfuerzo y sin devolverlo, el reporte es corto.
        reasoning_effort: 'low',
        include_reasoning: false,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: transcript },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.1,
      }),
    })

    if (!chatRes.ok) {
      await registrarFallo('estructuración', chatRes)
      throw new ApiError('internal', { message: 'No se pudo estructurar el reporte.' })
    }

    const chatData = await chatRes.json()
    const content = JSON.parse(chatData.choices[0].message.content)
    // La nota de obra es lo que dijo la persona: la IA no la reescribe. Las
    // novedades ya van dentro del dictado, así que no se repiten aparte.
    return json({ ...content, nota_tecnica: transcript, incidencia: null })
  }),
)
