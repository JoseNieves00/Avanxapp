import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type Etapa, type Obra, type ObraIncidencia } from '@/lib/db'
import { encolar } from '@/lib/outbox'
import { syncOutbox } from '@/lib/sync'

export function IncidenciasCard({
  obra,
  etapas,
  incidencias,
  supervisa,
}: {
  obra: Obra
  etapas: Etapa[]
  incidencias: ObraIncidencia[]
  supervisa: boolean
}) {
  const [modalIncidenciaAbierto, setModalIncidenciaAbierto] = useState(false)
  const [incTitulo, setIncTitulo] = useState('')
  const [incDesc, setIncDesc] = useState('')
  const [incSeveridad, setIncSeveridad] = useState<ObraIncidencia['severidad']>('media')
  const [incResponsable, setIncResponsable] = useState('')
  const [incFechaLimite, setIncFechaLimite] = useState('')
  const [incEtapaId, setIncEtapaId] = useState('')
  const [guardandoIncidencia, setGuardandoIncidencia] = useState(false)
  const [filtroIncidencias, setFiltroIncidencias] = useState<'abiertas' | 'todas'>('abiertas')

  async function handleGuardarIncidencia() {
    if (!obra || !incTitulo.trim()) return
    setGuardandoIncidencia(true)
    const ahora = new Date().toISOString()
    const nueva: ObraIncidencia = {
      id: crypto.randomUUID(),
      obra_id: obra.id,
      etapa_id: incEtapaId || null,
      titulo: incTitulo.trim(),
      descripcion: incDesc.trim() || null,
      severidad: incSeveridad,
      estado: 'abierta',
      responsable_nombre: incResponsable.trim() || null,
      fecha_limite: incFechaLimite || null,
      cerrada_at: null,
      created_at: ahora,
      updated_at: ahora,
    }

    try {
      await db.transaction('rw', db.incidencias, db.outbox, async () => {
        await db.incidencias.add(nueva)
        await encolar('obra_incidencias', 'insert', nueva)
      })
      void syncOutbox()
      setModalIncidenciaAbierto(false)
      setIncTitulo('')
      setIncDesc('')
      setIncResponsable('')
      setIncFechaLimite('')
      setIncEtapaId('')
    } finally {
      setGuardandoIncidencia(false)
    }
  }

  async function handleCambiarEstadoIncidencia(
    incidencia: ObraIncidencia,
    nuevoEstado: ObraIncidencia['estado'],
  ) {
    const ahora = new Date().toISOString()
    const cerradaAt = nuevoEstado === 'cerrada' ? ahora : null
    const cambios = { estado: nuevoEstado, cerrada_at: cerradaAt, updated_at: ahora }
    await db.transaction('rw', db.incidencias, db.outbox, async () => {
      await db.incidencias.update(incidencia.id, cambios)
      await encolar('obra_incidencias', 'update', { id: incidencia.id, ...cambios })
    })
    void syncOutbox()
  }

  return (
    <>
      {/* INCIDENCIAS Y PROBLEMAS ABIERTOS */}
      <Card className="shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div>
            <CardTitle className="text-base text-navy">Incidencias en Obra</CardTitle>
            <CardDescription className="text-xs">
              Problemas, bloqueos o pendientes con responsable y fecha límite.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-full border border-gray-200 bg-gray-50 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setFiltroIncidencias('abiertas')}
                className={`rounded-full px-2.5 py-0.5 ${
                  filtroIncidencias === 'abiertas' ? 'bg-navy text-white' : 'text-gray-600'
                }`}
              >
                Abiertas ({incidencias.filter((i) => i.estado !== 'cerrada').length})
              </button>
              <button
                type="button"
                onClick={() => setFiltroIncidencias('todas')}
                className={`rounded-full px-2.5 py-0.5 ${
                  filtroIncidencias === 'todas' ? 'bg-navy text-white' : 'text-gray-600'
                }`}
              >
                Todas
              </button>
            </div>
            <Button
              onClick={() => setModalIncidenciaAbierto(true)}
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs border-orange text-orange hover:bg-orange/5 font-bold"
            >
              <Plus className="size-3.5" /> Reportar Incidencia
            </Button>
          </div>
        </div>

        {(() => {
          const visibles = incidencias.filter((i) =>
            filtroIncidencias === 'abiertas' ? i.estado !== 'cerrada' : true,
          )
          if (visibles.length === 0) {
            return (
              <p className="text-center text-xs text-gray-400 py-4 italic">
                {filtroIncidencias === 'abiertas'
                  ? 'No hay incidencias abiertas en esta obra.'
                  : 'No se han registrado incidencias.'}
              </p>
            )
          }
          return (
            <div className="mt-3 divide-y divide-gray-100">
              {visibles.map((inc) => {
                const faseNombre = etapas?.find((e) => e.id === inc.etapa_id)?.nombre
                return (
                  <div key={inc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-navy">{inc.titulo}</span>
                        <Badge
                          variant={
                            inc.severidad === 'alta'
                              ? 'danger'
                              : inc.severidad === 'media'
                                ? 'orange'
                                : 'gray'
                          }
                          className="text-xs uppercase"
                        >
                          {inc.severidad}
                        </Badge>
                        <Badge
                          variant={
                            inc.estado === 'cerrada'
                              ? 'green'
                              : inc.estado === 'en_progreso'
                                ? 'blue'
                                : 'orange'
                          }
                          className="text-xs"
                        >
                          {inc.estado === 'cerrada'
                            ? 'Cerrada'
                            : inc.estado === 'en_progreso'
                              ? 'En progreso'
                              : 'Abierta'}
                        </Badge>
                        {faseNombre && (
                          <Badge variant="gray" className="text-xs">
                            {faseNombre}
                          </Badge>
                        )}
                      </div>
                      {inc.descripcion && (
                        <p className="text-xs text-gray-600 mt-0.5">{inc.descripcion}</p>
                      )}
                      <p className="text-xs text-gray-500 mt-0.5">
                        {inc.responsable_nombre ? `Responsable: ${inc.responsable_nombre}` : 'Sin responsable'}
                        {inc.fecha_limite ? ` · Límite: ${inc.fecha_limite}` : ''}
                      </p>
                    </div>

                    {supervisa && <div className="flex items-center gap-1.5 shrink-0">
                      {inc.estado === 'abierta' && (
                        <Button
                          variant="outline"
                          onClick={() => handleCambiarEstadoIncidencia(inc, 'en_progreso')}
                          className="h-7 px-2 text-xs font-bold"
                        >
                          En progreso
                        </Button>
                      )}
                      {inc.estado !== 'cerrada' ? (
                        <Button
                          variant="outline"
                          onClick={() => handleCambiarEstadoIncidencia(inc, 'cerrada')}
                          className="h-7 px-2 text-xs font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                        >
                          Cerrar
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          onClick={() => handleCambiarEstadoIncidencia(inc, 'abierta')}
                          className="h-7 px-2 text-xs font-bold"
                        >
                          Reabrir
                        </Button>
                      )}
                    </div>}
                  </div>
                )
              })}
            </div>
          )
        })()}
      </Card>

      {/* MODAL PARA REPORTAR INCIDENCIA */}
      <Dialog
        open={modalIncidenciaAbierto}
        onClose={() => setModalIncidenciaAbierto(false)}
        title="Reportar Incidencia en Obra"
        description="Registra un problema o bloqueo con su responsable y fecha límite."
      >
        <div className="grid gap-3">
          <Field label="Título del problema" htmlFor="inc-titulo">
            <Input
              id="inc-titulo"
              placeholder="Ej: Retraso en entrega de cerámica baño"
              value={incTitulo}
              onChange={(e) => setIncTitulo(e.target.value)}
              className="text-xs"
            />
          </Field>

          <Field label="Descripción (Opcional)" htmlFor="inc-desc">
            <Input
              id="inc-desc"
              placeholder="Detalle del impacto o acción requerida"
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              className="text-xs"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Severidad" htmlFor="inc-sev">
              <select
                id="inc-sev"
                value={incSeveridad}
                onChange={(e) => setIncSeveridad(e.target.value as ObraIncidencia['severidad'])}
                className="flex h-12 w-full rounded-sm border border-gray-300 bg-white px-3 text-xs font-medium text-navy"
              >
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
              </select>
            </Field>

            <Field label="Fase (Opcional)" htmlFor="inc-etapa">
              <select
                id="inc-etapa"
                value={incEtapaId}
                onChange={(e) => setIncEtapaId(e.target.value)}
                className="flex h-12 w-full rounded-sm border border-gray-300 bg-white px-3 text-xs font-medium text-navy"
              >
                <option value="">General de la obra</option>
                {(etapas ?? []).map((etapa) => (
                  <option key={etapa.id} value={etapa.id}>
                    {etapa.nombre}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Responsable" htmlFor="inc-resp">
              <Input
                id="inc-resp"
                placeholder="Ej: Ing. Carlos"
                value={incResponsable}
                onChange={(e) => setIncResponsable(e.target.value)}
                className="text-xs"
              />
            </Field>

            <Field label="Fecha límite" htmlFor="inc-fecha">
              <Input
                id="inc-fecha"
                type="date"
                value={incFechaLimite}
                onChange={(e) => setIncFechaLimite(e.target.value)}
                className="text-xs"
              />
            </Field>
          </div>

          <div className="mt-2 flex gap-2">
            <Button variant="outline" className="w-1/3" onClick={() => setModalIncidenciaAbierto(false)}>
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-orange text-white hover:brightness-95 font-bold"
              disabled={!incTitulo.trim() || guardandoIncidencia}
              onClick={handleGuardarIncidencia}
            >
              Guardar Incidencia
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
