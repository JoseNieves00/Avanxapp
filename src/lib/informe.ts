import type { DiarioEntrada, Etapa, Obra, ObraAdicional, ObraCompra, ObraIncidencia } from '@/lib/db'
import { evaluarEstadoObra, formatearFecha, formatearPresupuestoCOP } from '@/lib/obras'

export interface DatosInformeSemanal {
  obra: Obra
  etapas: Etapa[]
  reportes: DiarioEntrada[]
  adicionales: ObraAdicional[]
  compras: ObraCompra[]
  incidencias: ObraIncidencia[]
  portalUrl?: string
  incluirCostosInternos?: boolean
  hoy?: Date
}

export function generarTextoInformeSemanal(datos: DatosInformeSemanal): string {
  const hoy = datos.hoy ?? new Date()
  const fechaTexto = hoy.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

  const adsPendientes = datos.adicionales.filter((a) => a.estado === 'pendiente')
  const adsAprobados = datos.adicionales.filter((a) => a.estado === 'aprobado')
  const totalAdsAprobados = adsAprobados.reduce((s, a) => s + (Number(a.costo_adicional) || 0), 0)
  const presupuestoTotal = (Number(datos.obra.presupuesto_estimado) || 0) + totalAdsAprobados
  const totalGastado = datos.compras.reduce((s, c) => s + (Number(c.monto_cop) || 0), 0)
  const incidenciasAbiertas = datos.incidencias.filter((i) => i.estado !== 'cerrada')

  const estado = evaluarEstadoObra(datos.obra, datos.etapas, { adicionales: datos.adicionales }, hoy)

  const lineas: string[] = [
    `*INFORME SEMANAL DE OBRA* · ${fechaTexto}`,
    `🏗️ *${datos.obra.nombre}*`,
    `👤 Cliente: ${datos.obra.cliente_nombre || 'Por definir'}`,
    '',
    `📊 *Avance general:* ${estado.avanceReal}%`,
  ]

  if (estado.avanceProgramado !== null) {
    const desvio = estado.desvioPorcentaje ?? 0
    const signo = desvio >= 0 ? `+${desvio}%` : `${desvio}%`
    lineas.push(`📅 *Programado a hoy:* ${estado.avanceProgramado}% (${signo} vs plan)`)
  }
  if (estado.diasAtraso > 0) {
    lineas.push(`⚠️ *Atraso detectado:* ${estado.diasAtraso} día(s)`)
  }

  const aprobados = datos.reportes.filter((r) => (r.estado_revision ?? 'aprobado') === 'aprobado')
  if (aprobados.length > 0) {
    lineas.push('', '📝 *Actividades recientes:*')
    for (const r of aprobados.slice(0, 4)) {
      const texto = r.resumen_cliente_ia || r.nota_tecnica
      lineas.push(`• ${formatearFecha(r.captured_at)}: ${texto}`)
    }
  }

  if (adsPendientes.length > 0 || totalAdsAprobados > 0) {
    lineas.push('', '💼 *Adicionales:*')
    if (totalAdsAprobados > 0) {
      lineas.push(`• Aprobados: ${formatearPresupuestoCOP(totalAdsAprobados).formateado}`)
    }
    if (adsPendientes.length > 0) {
      lineas.push(`• Pendientes por aprobar: ${adsPendientes.length}`)
    }
  }

  if (datos.incluirCostosInternos && incidenciasAbiertas.length > 0) {
    lineas.push('', `🚧 *Incidencias abiertas (${incidenciasAbiertas.length}):*`)
    for (const inc of incidenciasAbiertas.slice(0, 4)) {
      const resp = inc.responsable_nombre ? ` (${inc.responsable_nombre})` : ''
      lineas.push(`• [${inc.severidad.toUpperCase()}] ${inc.titulo}${resp}`)
    }
  }

  if (datos.incluirCostosInternos && presupuestoTotal > 0) {
    const pctGastado = Math.round((totalGastado / presupuestoTotal) * 100)
    lineas.push(
      '',
      '💰 *Control financiero interno:*',
      `• Presupuesto: ${formatearPresupuestoCOP(presupuestoTotal).formateado}`,
      `• Gastado real: ${formatearPresupuestoCOP(totalGastado).formateado} (${pctGastado}%)`,
    )
  }

  if (datos.portalUrl) {
    lineas.push('', `🔗 *Ver avance y fotos en vivo:*`, datos.portalUrl)
  }

  lineas.push('', '_Hecho con Avanxapp_')
  return lineas.join('\n')
}
