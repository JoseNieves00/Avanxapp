import { db, type ReporteVoz } from '@/lib/db'
import { estructurarReporteConGroq, transcribirAudioConGroq } from '@/lib/groq'
import { guardarReporte } from '@/lib/reportes'

/** Fallos del servidor antes de dejar de insistir solo. Quedarse sin señal no cuenta. */
export const MAX_INTENTOS = 3

const NO_SE_ENTENDIO = 'No se entendió la grabación. Descártala y vuelve a reportar.'

let enCurso: Promise<number> | null = null

/** Transcribe lo dictado sin señal y lo convierte en reportes. Devuelve cuántos salieron. */
export function procesarReportesDeVoz(): Promise<number> {
  enCurso ??= procesar().finally(() => {
    enCurso = null
  })
  return enCurso
}

async function procesar(): Promise<number> {
  let listos = 0
  for (const voz of await db.reportesVoz.orderBy('createdAt').toArray()) {
    if (voz.intentos >= MAX_INTENTOS) continue
    try {
      await convertir(voz)
      listos += 1
    } catch (err) {
      // `fetch` lanza TypeError sin red y DOMException cuando se agota el tiempo.
      const sinRed = err instanceof TypeError || err instanceof DOMException
      await db.reportesVoz.update(voz.id, {
        intentos:
          err instanceof Error && err.message === NO_SE_ENTENDIO ? MAX_INTENTOS : voz.intentos + (sinRed ? 0 : 1),
        lastError: sinRed ? 'Sin buena señal.' : err instanceof Error ? err.message : 'No se pudo transcribir.',
      })
    }
  }
  return listos
}

async function convertir(voz: ReporteVoz): Promise<void> {
  const texto = (await transcribirAudioConGroq(voz.audio)).trim()
  if (!texto) throw new Error(NO_SE_ENTENDIO)

  const etapas = (await db.etapas.where('obra_id').equals(voz.obraId).toArray()).filter((e) => !e.deleted_at)
  let datos: Awaited<ReturnType<typeof estructurarReporteConGroq>> | null = null
  try {
    datos = await estructurarReporteConGroq(texto, etapas)
  } catch (err) {
    // En el último intento sale solo con lo dictado, antes que quedarse en el teléfono.
    if (voz.intentos < MAX_INTENTOS - 1) throw err
  }

  const dictados = (datos?.avances ?? [])
    .map((a) => ({ etapaId: a.etapa_id, cantidad: a.cantidad_reportada }))
    .filter((a) => a.cantidad > 0)
  const nota = datos
    ? [datos.nota_tecnica, datos.incidencia && `Novedad: ${datos.incidencia}`]
    : [texto]

  await guardarReporte({
    vozId: voz.id,
    capturedAt: voz.createdAt,
    obraId: voz.obraId,
    // Lo que la persona llenó a mano manda sobre lo que entendió la IA.
    avances: voz.avances.length ? voz.avances : dictados,
    nota: [voz.nota.trim(), ...nota].filter(Boolean).join('\n'),
    resumenCliente: datos?.resumen_cliente ?? '',
    clima: voz.clima ?? datos?.clima ?? null,
    personal: voz.personal || datos?.personal_activo || 0,
    fotos: voz.fotos,
    // Nadie ha visto lo que entendió la IA: siempre queda por revisar.
    aprobado: false,
  })
}
