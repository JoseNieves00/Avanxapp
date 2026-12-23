/** Reglas puras del portal del cliente (sin Deno ni red, para poder probarlas). */

export interface EtapaPortal {
  peso: number | string | null
  porcentaje: number | string | null
  cantidad_total?: number | string | null
  cantidad_acumulada?: number | string | null
}

export interface OpcionesPortal {
  cantidades: boolean
  dinero: boolean
}

export function opcionesPortal(modulos: unknown): OpcionesPortal {
  const m = (modulos && typeof modulos === 'object' ? modulos : {}) as Record<string, unknown>
  return { cantidades: m.portal_cantidades !== false, dinero: m.portal_dinero !== false }
}

export function avancePonderado(etapas: EtapaPortal[]): number {
  const total = etapas.reduce((s, e) => s + (Number(e.peso) || 0), 0)
  if (!total) return 0
  const hecho = etapas.reduce((s, e) => s + (Number(e.peso) || 0) * ((Number(e.porcentaje) || 0) / 100), 0)
  return Math.round((hecho / total) * 1000) / 10
}

export function ocultarCantidades<T extends EtapaPortal>(etapas: T[], opciones: OpcionesPortal): T[] {
  if (opciones.cantidades) return etapas
  return etapas.map((e) => ({ ...e, cantidad_total: null, cantidad_acumulada: null }))
}

/** Sin vista de dinero, el cliente solo ve el valor de lo que todavía debe autorizar. */
export function ocultarDinero<T extends { estado: string; costo_adicional: number | string | null }>(
  adicionales: T[],
  opciones: OpcionesPortal,
): T[] {
  if (opciones.dinero) return adicionales
  return adicionales.map((a) => (a.estado === 'pendiente' ? a : { ...a, costo_adicional: null }))
}

/** Motivo por el que aún no se puede firmar la entrega, o `null` si se puede. */
export function bloqueoConformidad(etapas: EtapaPortal[], adicionalesPendientes: number): string | null {
  if (avancePonderado(etapas) < 100) return 'La obra todavía no está al 100%.'
  if (adicionalesPendientes > 0) return 'Hay adicionales pendientes por responder.'
  return null
}
