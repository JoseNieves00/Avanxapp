import { useState } from 'react'
import { MessageCircle, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type Obra, type ObraAdicional } from '@/lib/db'
import { formatearPresupuestoCOP } from '@/lib/obras'
import { encolar } from '@/lib/outbox'
import { syncOutbox } from '@/lib/sync'

export function AdicionalesCard({
  obra,
  adicionales,
  supervisa,
  onNotificar,
}: {
  obra: Obra
  adicionales: ObraAdicional[]
  supervisa: boolean
  onNotificar: (adicional: ObraAdicional) => void
}) {
  const [modalAdicionalAbierto, setModalAdicionalAbierto] = useState(false)
  const [adicionalTitulo, setAdicionalTitulo] = useState('')
  const [adicionalDesc, setAdicionalDesc] = useState('')
  const [adicionalCosto, setAdicionalCosto] = useState('')
  const [adicionalDias, setAdicionalDias] = useState('0')
  const [guardandoAdicional, setGuardandoAdicional] = useState(false)

  const presupuestoBase = obra.presupuesto_estimado || 0
  const totalAdicionalesAprobados = adicionales
    .filter((a) => a.estado === 'aprobado')
    .reduce((sum, a) => sum + (Number(a.costo_adicional) || 0), 0)
  const presupuestoTotalActualizado = presupuestoBase + totalAdicionalesAprobados
  const adicionalesPendientes = adicionales.filter((a) => a.estado === 'pendiente')

  async function handleGuardarAdicional() {
    if (!obra || !adicionalTitulo.trim()) return
    setGuardandoAdicional(true)
    const ahora = new Date().toISOString()

    const nuevo: ObraAdicional = {
      id: crypto.randomUUID(),
      obra_id: obra.id,
      titulo: adicionalTitulo.trim(),
      descripcion: adicionalDesc.trim(),
      costo_adicional: Math.max(0, parseFloat(adicionalCosto) || 0),
      tiempo_adicional_dias: parseInt(adicionalDias, 10) || 0,
      estado: 'pendiente',
      created_at: ahora,
    }

    try {
      await db.transaction('rw', db.adicionales, db.outbox, async () => {
        await db.adicionales.add(nuevo)
        await encolar('obra_adicionales', 'insert', nuevo)
      })
      void syncOutbox()
      setModalAdicionalAbierto(false)
      setAdicionalTitulo('')
      setAdicionalDesc('')
      setAdicionalCosto('')
      setAdicionalDias('0')

      // Abrir opción de notificar al cliente inmediatamente por WhatsApp
      if (confirm('¿Deseas enviar la notificación del adicional al WhatsApp del cliente ahora?')) {
        onNotificar(nuevo)
      }
    } finally {
      setGuardandoAdicional(false)
    }
  }

  async function handleEliminarAdicional(adicionalId: string) {
    if (!confirm('¿Deseas eliminar este adicional? El cliente todavía no lo ha respondido.')) return
    await db.transaction('rw', db.adicionales, db.outbox, async () => {
      await db.adicionales.delete(adicionalId)
      await encolar('obra_adicionales', 'delete', { id: adicionalId })
    })
    void syncOutbox()
  }

  return (
    <>
      <Card className="shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <div>
            <CardTitle className="text-base font-bold text-navy flex items-center gap-2">
              Cobros Adicionales & Extras Solicitados
              {adicionalesPendientes.length > 0 && (
                <Badge variant="orange" className="text-xs animate-pulse">
                  {adicionalesPendientes.length} por confirmar por el cliente
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-xs">
              Registra trabajos extras solicitados durante la obra para que el cliente los apruebe desde su portal.
            </CardDescription>
          </div>

          {supervisa && (
            <Button
              onClick={() => setModalAdicionalAbierto(true)}
              className="h-8 gap-1.5 bg-orange px-3 text-xs text-white hover:brightness-95 shadow-2xs font-bold"
            >
              <Plus className="size-3.5" /> Agregar Adicional
            </Button>
          )}
        </div>

        {/* Resumen de Presupuesto con Adicionales */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
            <span className="text-xs text-gray-500 font-bold uppercase">Presupuesto Inicial</span>
            <p className="text-sm font-extrabold text-navy mt-0.5">
              {formatearPresupuestoCOP(presupuestoBase).formateado}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
            <span className="text-xs text-emerald-800 font-bold uppercase">Extras Aprobados</span>
            <p className="text-sm font-extrabold text-emerald-900 mt-0.5">
              +{formatearPresupuestoCOP(totalAdicionalesAprobados).formateado}
            </p>
          </div>
          <div className="rounded-lg border border-navy/20 bg-navy/5 p-2.5">
            <span className="text-xs text-navy font-bold uppercase">Presupuesto Actual</span>
            <p className="text-sm font-black text-navy mt-0.5">
              {formatearPresupuestoCOP(presupuestoTotalActualizado).formateado}
            </p>
          </div>
        </div>

        {/* Lista de Adicionales */}
        {!adicionales || adicionales.length === 0 ? (
          <p className="text-center text-xs text-gray-400 py-3 italic">
            No hay cobros adicionales registrados. Todo se ejecuta según contrato original.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-gray-100">
            {adicionales.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-navy truncate">{a.titulo}</span>
                    <Badge
                      variant={
                        a.estado === 'aprobado'
                          ? 'green'
                          : a.estado === 'rechazado'
                            ? 'gray'
                            : 'orange'
                      }
                      className="text-xs font-bold"
                    >
                      {a.estado === 'aprobado'
                        ? '✓ Aprobado por Cliente'
                        : a.estado === 'rechazado'
                          ? 'Rechazado'
                          : '⏳ Pendiente de Aprobación'}
                    </Badge>
                  </div>
                  {a.descripcion && <p className="text-xs text-gray-500 mt-0.5">{a.descripcion}</p>}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="font-extrabold text-navy">
                      {formatearPresupuestoCOP(a.costo_adicional).formateado}
                    </p>
                    {a.tiempo_adicional_dias > 0 && (
                      <span className="text-xs text-gray-400">+{a.tiempo_adicional_dias} días</span>
                    )}
                  </div>

                  {a.estado === 'pendiente' && (
                    <Button
                      variant="outline"
                      onClick={() => onNotificar(a)}
                      className="h-7 px-2 text-xs font-bold text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                      title="Enviar recordatorio a WhatsApp"
                    >
                      <MessageCircle className="size-3 mr-1" /> Notificar
                    </Button>
                  )}

                  {supervisa && a.estado === 'pendiente' && (
                  <button
                    type="button"
                    aria-label="Eliminar adicional"
                    onClick={() => handleEliminarAdicional(a.id)}
                    className="p-1 text-gray-300 hover:text-red-500"
                    title="Eliminar adicional"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* MODAL CREAR COBRO ADICIONAL */}
      <Dialog
        open={modalAdicionalAbierto}
        onClose={() => setModalAdicionalAbierto(false)}
        title="Registrar Trabajo Adicional / Extra"
        description="Ingresa el trabajo extra solicitado por el cliente con su costo estimado para enviarlo a aprobación."
      >
        <div className="grid gap-3">
          <Field label="Título del Adicional" htmlFor="adi-tit">
            <Input
              id="adi-tit"
              placeholder="Ej. Punto de gas adicional para isla / Enchape salpicadero alto"
              value={adicionalTitulo}
              onChange={(e) => setAdicionalTitulo(e.target.value)}
              className="text-xs font-bold"
            />
          </Field>

          <Field label="Descripción del Trabajo o Materiales" htmlFor="adi-desc">
            <Input
              id="adi-desc"
              placeholder="Ej. Incluye tubería certificada, accesorios y mano de obra de instalación."
              value={adicionalDesc}
              onChange={(e) => setAdicionalDesc(e.target.value)}
              className="text-xs"
            />
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Costo Estimado (COP)" htmlFor="adi-costo">
              <Input
                id="adi-costo"
                type="number"
                placeholder="Ej. 450000"
                value={adicionalCosto}
                onChange={(e) => setAdicionalCosto(e.target.value)}
                className="text-xs font-bold"
              />
            </Field>

            <Field label="Días Adicionales a la Obra" htmlFor="adi-dias">
              <Input
                id="adi-dias"
                type="number"
                placeholder="0"
                value={adicionalDias}
                onChange={(e) => setAdicionalDias(e.target.value)}
                className="text-xs"
              />
            </Field>
          </div>

          {parseFloat(adicionalCosto) > 0 && (
            <p className="text-xs font-bold text-navy">
              Valor: {formatearPresupuestoCOP(parseFloat(adicionalCosto)).formateado} ({formatearPresupuestoCOP(parseFloat(adicionalCosto)).textoMillones})
            </p>
          )}

          <div className="mt-2 flex gap-2">
            <Button variant="outline" className="w-1/3" onClick={() => setModalAdicionalAbierto(false)}>
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-navy text-white hover:bg-navy-hover font-bold"
              disabled={!adicionalTitulo.trim() || guardandoAdicional}
              onClick={handleGuardarAdicional}
            >
              Guardar y Notificar al Cliente
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
