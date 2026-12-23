import { Link } from '@tanstack/react-router'
import { Building2, Calendar, ChevronRight, MapPin, Mic, UserRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import type { Obra } from '@/lib/db'
import { formatearPresupuestoCOP, type EstadoObraResumen } from '@/lib/obras'

export function ObraCard({
  obra,
  avance,
  pendientes,
  estadoResumen,
  presupuestoTotal = 0,
  gastadoTotal = 0,
  onReporteRapido,
}: {
  obra: Obra
  avance: number
  pendientes: number
  estadoResumen?: EstadoObraResumen
  presupuestoTotal?: number
  gastadoTotal?: number
  onReporteRapido?: (obraId: string) => void
}) {
  const entregada = obra.estado === 'entregada' || obra.entregado_a_conformidad
  const semaforo =
    estadoResumen?.alerta === 'en_riesgo' ? 'bg-red-600' : estadoResumen?.alerta === 'atencion' ? 'bg-orange' : 'bg-emerald-600'
  const porcentajeGastado =
    presupuestoTotal > 0 ? Math.round((gastadoTotal / presupuestoTotal) * 100) : null

  return (
    <div className="block rounded-md border border-gray-100 bg-white p-4 shadow-soft transition-colors hover:border-gray-300">
      <Link
        to="/obras/$id"
        params={{ id: obra.id }}
        className="block"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-full bg-navy/5 text-navy">
              <Building2 className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-base font-bold text-navy">
                  {obra.nombre}
                </p>
                {entregada ? (
                  <Badge variant="blue">Entregada</Badge>
                ) : obra.estado !== 'activa' ? (
                  <Badge variant="gray">{obra.estado === 'pausada' ? 'Pausada' : 'Archivada'}</Badge>
                ) : (
                  <span className={`size-3 shrink-0 rounded-full ${semaforo}`} aria-hidden="true" />
                )}
              </div>
              <p className="truncate text-xs text-gray-500">
                {obra.cliente_nombre || 'Sin cliente'}
                {presupuestoTotal > 0 ? ` · ${formatearPresupuestoCOP(presupuestoTotal).formateado}` : ''}
                {porcentajeGastado !== null && gastadoTotal > 0
                  ? ` (${porcentajeGastado}% gastado)`
                  : ''}
              </p>
            </div>
          </div>
          <ChevronRight
            className="mt-2 size-5 shrink-0 text-gray-300"
            aria-hidden="true"
          />
        </div>

        {!entregada && estadoResumen && (
          <p
            className={`mt-2 text-sm font-semibold ${
              estadoResumen.alerta === 'en_riesgo'
                ? 'text-red-700'
                : estadoResumen.alerta === 'atencion'
                  ? 'text-amber-800'
                  : 'text-emerald-700'
            }`}
          >
            {estadoResumen.motivos.slice(0, 2).join(' · ') || 'Al día'}
            {estadoResumen.motivos.length > 2 ? ` · y ${estadoResumen.motivos.length - 2} más` : ''}
          </p>
        )}

        <Progress value={avance} label="Avance" className="mt-4" />

        {estadoResumen && estadoResumen.avanceProgramado !== null && (
          <div className="mt-1.5 flex items-center justify-between text-xs text-gray-500">
            <span className="inline-flex items-center gap-1">
              <Calendar className="size-3 text-gray-400" aria-hidden="true" />
              Programado a hoy: <strong className="text-navy">{estadoResumen.avanceProgramado}%</strong>
            </span>
            {estadoResumen.desvioPorcentaje !== null && (
              <span
                className={
                  estadoResumen.desvioPorcentaje < -5
                    ? 'font-bold text-red-600'
                    : estadoResumen.desvioPorcentaje >= 0
                      ? 'font-bold text-emerald-700'
                      : 'font-semibold text-amber-700'
                }
              >
                {estadoResumen.desvioPorcentaje >= 0 ? `+${estadoResumen.desvioPorcentaje}%` : `${estadoResumen.desvioPorcentaje}%`} vs plan
              </span>
            )}
          </div>
        )}
      </Link>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-500">
        <div className="flex flex-wrap items-center gap-2">
          {obra.direccion ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" aria-hidden="true" />
              {obra.direccion}
            </span>
          ) : null}
          {obra.cliente_telefono ? (
            <span className="inline-flex items-center gap-1">
              <UserRound className="size-3.5" aria-hidden="true" />
              {obra.cliente_telefono}
            </span>
          ) : null}
          {pendientes > 0 ? (
            <Badge variant="orange">{pendientes} sin enviar</Badge>
          ) : (
            <Badge variant="green">Enviado</Badge>
          )}
        </div>

        {onReporteRapido && (
          <Button
            type="button"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation()
              onReporteRapido(obra.id)
            }}
            className="min-h-9 h-9 gap-1 px-3 text-xs font-bold text-orange border-orange/40 bg-orange/5 hover:bg-orange/10"
          >
            <Mic className="size-3.5" /> Reportar
          </Button>
        )}
      </div>
    </div>
  )
}
