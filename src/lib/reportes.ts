import { db, type DiarioEntrada, type Etapa, type EstadoRevision } from '@/lib/db'
import { encolar } from '@/lib/outbox'
import { redondear } from '@/lib/obras'

export interface AvanceFase {
  etapaId: string | null
  cantidad: number
}

export interface NuevoReporte {
  obraId: string
  avances: AvanceFase[]
  nota: string
  resumenCliente: string
  clima: DiarioEntrada['clima']
  personal: number
  fotos: { id: string; blob: Blob }[]
  /** `false` cuando quien reporta necesita revisión (rol de campo). */
  aprobado: boolean
  /** Cuándo pasó en la obra, si se envía después. */
  capturedAt?: string
  /** Reporte por voz del que sale: se retira de la cola en la misma transacción. */
  vozId?: string
}

/** Cantidad y porcentaje de una fase tras sumar (o restar) un avance. */
export function sumarAvance(
  etapa: Pick<Etapa, 'cantidad_acumulada' | 'cantidad_total' | 'porcentaje'>,
  delta: number,
) {
  const acumulada = Math.max(0, redondear((etapa.cantidad_acumulada || 0) + delta, 3))
  const porcentaje =
    etapa.cantidad_total > 0
      ? Math.min(100, redondear((acumulada / etapa.cantidad_total) * 100))
      : etapa.porcentaje
  const estado: Etapa['estado'] =
    porcentaje >= 100 ? 'completada' : porcentaje > 0 ? 'en_progreso' : 'pendiente'
  return { cantidad_acumulada: acumulada, porcentaje, estado }
}

/**
 * Refleja en el dispositivo el efecto de un avance aprobado. El saldo oficial lo
 * calcula Postgres a partir de los reportes, por eso esto no se sincroniza.
 */
async function aplicarAFase(etapaId: string | null | undefined, delta: number): Promise<void> {
  if (!etapaId || !delta) return
  const etapa = await db.etapas.get(etapaId)
  if (etapa) await db.etapas.update(etapaId, sumarAvance(etapa, delta))
}

export async function guardarReporte(reporte: NuevoReporte): Promise<void> {
  const ahora = new Date().toISOString()
  const estado: EstadoRevision = reporte.aprobado ? 'aprobado' : 'pendiente'

  await db.transaction(
    'rw',
    [db.diario_entradas, db.diario_fotos, db.mediaQueue, db.etapas, db.outbox, db.reportesVoz],
    async () => {
      if (reporte.vozId) {
        // Otra pestaña ya lo envió, o se descartó mientras se transcribía.
        if (!(await db.reportesVoz.get(reporte.vozId))) return
        await db.reportesVoz.delete(reporte.vozId)
      }

      const avances = reporte.avances.length ? reporte.avances : [{ etapaId: null, cantidad: 0 }]
      let primeraId = ''

      for (const avance of avances) {
        const etapa = avance.etapaId ? await db.etapas.get(avance.etapaId) : undefined
        const entrada: DiarioEntrada = {
          id: crypto.randomUUID(),
          obra_id: reporte.obraId,
          etapa_id: avance.etapaId,
          tipo: avance.etapaId ? 'avance' : 'nota_general',
          cantidad_reportada: avance.cantidad,
          porcentaje_calculado: etapa ? sumarAvance(etapa, avance.cantidad).porcentaje : 0,
          nota_tecnica: reporte.nota.trim() || 'Avance de obra registrado.',
          resumen_cliente_ia: reporte.resumenCliente.trim() || null,
          clima: reporte.clima ?? null,
          personal_activo: reporte.personal,
          estado_revision: estado,
          captured_at: reporte.capturedAt ?? ahora,
          created_at: ahora,
        }
        primeraId ||= entrada.id
        await db.diario_entradas.add(entrada)
        await encolar('diario_obra_entradas', 'insert', entrada)
        if (reporte.aprobado) await aplicarAFase(avance.etapaId, avance.cantidad)
      }

      for (const foto of reporte.fotos) {
        await db.diario_fotos.add({
          id: foto.id,
          entrada_id: primeraId,
          obra_id: reporte.obraId,
          local_blob: foto.blob,
          captured_at: reporte.capturedAt ?? ahora,
        })
        await db.mediaQueue.add({
          entity: 'diario_foto',
          entityId: foto.id,
          blob: foto.blob,
          status: 'pending',
          attempts: 0,
          createdAt: ahora,
        })
      }
    },
  )
}

export interface CambioRevision {
  estado?: EstadoRevision
  cantidad?: number
  nota?: string
  resumenCliente?: string
  motivo?: string
}

/** Aprobar, devolver, corregir o anular. El servidor conserva la versión anterior. */
export async function revisarReporte(id: string, cambio: CambioRevision): Promise<void> {
  await db.transaction('rw', db.diario_entradas, db.etapas, db.outbox, async () => {
    const antes = await db.diario_entradas.get(id)
    if (!antes || antes.estado_revision === 'anulado') return

    const estadoAntes = antes.estado_revision ?? 'aprobado'
    const parche: Partial<DiarioEntrada> = {
      estado_revision: cambio.estado ?? estadoAntes,
      ...(cambio.cantidad !== undefined && { cantidad_reportada: Math.max(0, cambio.cantidad) }),
      ...(cambio.nota !== undefined && { nota_tecnica: cambio.nota.trim() || antes.nota_tecnica }),
      ...(cambio.resumenCliente !== undefined && { resumen_cliente_ia: cambio.resumenCliente.trim() || null }),
      ...(cambio.motivo !== undefined && { motivo_revision: cambio.motivo.trim() || null }),
    }
    const despues = { ...antes, ...parche }

    const sumaba = estadoAntes === 'aprobado' ? antes.cantidad_reportada : 0
    const suma = despues.estado_revision === 'aprobado' ? despues.cantidad_reportada : 0

    await db.diario_entradas.update(id, parche)
    await encolar('diario_obra_entradas', 'update', { id, ...parche })
    await aplicarAFase(antes.etapa_id, suma - sumaba)
  })
}
