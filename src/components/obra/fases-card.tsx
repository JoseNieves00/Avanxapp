import { Card, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { Etapa } from '@/lib/db'
import { actualizarFechasEtapa } from '@/lib/obras'
import { syncOutbox } from '@/lib/sync'

export function FasesCard({ etapas, supervisa }: { etapas: Etapa[]; supervisa: boolean }) {
  return (
      <Card className="shadow-soft">
        <CardTitle className="flex items-center justify-between text-base">
          <span>Fases y Metrados de Obra</span>
          <span className="text-xs font-normal text-gray-500">Cantidades reales ejecutadas</span>
        </CardTitle>

        <ul className="mt-3 grid gap-2">
          {etapas.map((etapa) => {
            const meta = etapa.cantidad_total || 100
            const acumulado = etapa.cantidad_acumulada || 0
            const unidad = etapa.unidad_medida || 'm2'
            return (
              <li key={etapa.id} className="rounded-sm border border-gray-100 bg-white p-3 shadow-2xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-navy">{etapa.nombre}</p>
                    <p className="text-xs text-gray-500">
                      Ejecutado: <strong className="text-navy">{acumulado}</strong> de {meta} {unidad}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-extrabold text-navy">{etapa.porcentaje}%</span>
                    <p className="text-xs text-gray-400">Peso {etapa.peso}%</p>
                  </div>
                </div>
                <Progress value={etapa.porcentaje} className="mt-2 h-1.5" />
                <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-gray-100 pt-2 text-xs text-gray-500">
                  <label className="flex items-center gap-1.5">
                    <span>Inicio:</span>
                    <input
                      type="date"
                      disabled={!supervisa}
                      value={etapa.fecha_inicio_estimada ?? ''}
                      onChange={async (e) => {
                        await actualizarFechasEtapa(
                          etapa.id,
                          e.target.value || null,
                          etapa.fecha_fin_estimada ?? null,
                        )
                        void syncOutbox()
                      }}
                      className="rounded border border-gray-200 px-1.5 py-0.5 text-xs text-navy"
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>Fin:</span>
                    <input
                      type="date"
                      disabled={!supervisa}
                      value={etapa.fecha_fin_estimada ?? ''}
                      onChange={async (e) => {
                        await actualizarFechasEtapa(
                          etapa.id,
                          etapa.fecha_inicio_estimada ?? null,
                          e.target.value || null,
                        )
                        void syncOutbox()
                      }}
                      className="rounded border border-gray-200 px-1.5 py-0.5 text-xs text-navy"
                    />
                  </label>
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
  )
}
