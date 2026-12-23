import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type Etapa, type Obra, type ObraCompra } from '@/lib/db'
import { fechaBogota } from '@/lib/materiales'
import { formatearPresupuestoCOP } from '@/lib/obras'
import { encolar } from '@/lib/outbox'
import { syncOutbox } from '@/lib/sync'

export function ComprasCard({
  obra,
  etapas,
  compras,
  presupuesto,
  supervisa,
}: {
  obra: Obra
  etapas: Etapa[]
  compras: ObraCompra[]
  /** Presupuesto inicial más adicionales aprobados. */
  presupuesto: number
  supervisa: boolean
}) {
  const [modalCompraAbierto, setModalCompraAbierto] = useState(false)
  const [compraConcepto, setCompraConcepto] = useState('')
  const [compraCategoria, setCompraCategoria] = useState<ObraCompra['categoria']>('material')
  const [compraEtapaId, setCompraEtapaId] = useState('')
  const [compraProveedor, setCompraProveedor] = useState('')
  const [compraMonto, setCompraMonto] = useState('')
  const [compraFecha, setCompraFecha] = useState(() => fechaBogota())
  const [compraNotas, setCompraNotas] = useState('')
  const [guardandoCompra, setGuardandoCompra] = useState(false)

  const presupuestoTotalActualizado = presupuesto
  const totalGastadoReal = compras.reduce((sum, c) => sum + (Number(c.monto_cop) || 0), 0)
  const porcentajePresupuestoGastado =
    presupuesto > 0 ? Math.round((totalGastadoReal / presupuesto) * 100) : 0

  async function handleGuardarCompra() {
    if (!obra || !compraConcepto.trim()) return
    const monto = parseFloat(compraMonto)
    if (!Number.isFinite(monto) || monto <= 0) return

    setGuardandoCompra(true)
    const ahora = new Date().toISOString()
    const nuevaCompra: ObraCompra = {
      id: crypto.randomUUID(),
      obra_id: obra.id,
      etapa_id: compraEtapaId || null,
      concepto: compraConcepto.trim(),
      categoria: compraCategoria,
      proveedor_nombre: compraProveedor.trim() || null,
      monto_cop: monto,
      fecha: compraFecha || ahora.slice(0, 10),
      notas: compraNotas.trim() || null,
      created_at: ahora,
    }

    try {
      await db.transaction('rw', db.compras, db.outbox, async () => {
        await db.compras.add(nuevaCompra)
        await encolar('obra_compras', 'insert', nuevaCompra)
      })
      void syncOutbox()
      setModalCompraAbierto(false)
      setCompraConcepto('')
      setCompraProveedor('')
      setCompraMonto('')
      setCompraNotas('')
    } finally {
      setGuardandoCompra(false)
    }
  }

  async function handleEliminarCompra(compraId: string) {
    if (!confirm('¿Deseas eliminar esta compra?')) return
    await db.transaction('rw', db.compras, db.outbox, async () => {
      await db.compras.delete(compraId)
      await encolar('obra_compras', 'delete', { id: compraId })
    })
    void syncOutbox()
  }

  return (
    <>
      {/* COMPRAS Y COSTO REAL */}
      <Card className="shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div>
            <CardTitle className="text-base text-navy">Compras y Costo Real</CardTitle>
            <CardDescription className="text-xs">
              Control de gastos reales frente al presupuesto contratado.
            </CardDescription>
          </div>
          {supervisa && <Button
            onClick={() => setModalCompraAbierto(true)}
            variant="outline"
            className="h-8 gap-1.5 px-3 text-xs border-navy text-navy hover:bg-navy/5 font-bold"
          >
            <Plus className="size-3.5" /> Registrar Compra
          </Button>}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg bg-gray-50 p-3 text-center">
          <div>
            <span className="text-xs text-gray-500 font-bold uppercase">Presupuesto Actual</span>
            <p className="text-sm font-black text-navy mt-0.5">
              {formatearPresupuestoCOP(presupuestoTotalActualizado).formateado}
            </p>
          </div>
          <div className="border-x border-gray-200">
            <span className="text-xs text-orange font-bold uppercase">Gastado Real</span>
            <p className="text-sm font-black text-orange mt-0.5">
              {formatearPresupuestoCOP(totalGastadoReal).formateado}
            </p>
          </div>
          <div>
            <span className="text-xs text-navy font-bold uppercase">% Ejecutado</span>
            <p className={`text-sm font-black mt-0.5 ${porcentajePresupuestoGastado > 100 ? 'text-red-600' : 'text-navy'}`}>
              {porcentajePresupuestoGastado}%
            </p>
          </div>
        </div>

        {!compras || compras.length === 0 ? (
          <p className="text-center text-xs text-gray-400 py-3 italic">
            Aún no hay compras o gastos registrados en esta obra.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-gray-100">
            {compras.map((c) => {
              const faseNombre = etapas?.find((e) => e.id === c.etapa_id)?.nombre
              return (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-navy truncate">{c.concepto}</span>
                      <Badge variant="gray" className="text-xs capitalize">
                        {c.categoria.replace('_', ' ')}
                      </Badge>
                      {faseNombre && (
                        <Badge variant="blue" className="text-xs">
                          {faseNombre}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {c.fecha}
                      {c.proveedor_nombre ? ` · ${c.proveedor_nombre}` : ''}
                      {c.notas ? ` · ${c.notas}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-extrabold text-navy">
                      {formatearPresupuestoCOP(c.monto_cop).formateado}
                    </span>
                    {supervisa && <button
                      type="button"
                      aria-label="Eliminar compra"
                      onClick={() => handleEliminarCompra(c.id)}
                      className="p-1 text-gray-300 hover:text-red-500"
                      title="Eliminar compra"
                    >
                      <Trash2 className="size-3.5" />
                    </button>}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* MODAL PARA REGISTRAR COMPRA / GASTO REAL */}
      <Dialog
        open={modalCompraAbierto}
        onClose={() => setModalCompraAbierto(false)}
        title="Registrar Compra o Gasto"
        description="Registra facturas de materiales, mano de obra o subcontratos de esta obra."
      >
        <div className="grid gap-3">
          <Field label="Concepto" htmlFor="comp-concepto">
            <Input
              id="comp-concepto"
              placeholder="Ej: 40 bultos de cemento Argos"
              value={compraConcepto}
              onChange={(e) => setCompraConcepto(e.target.value)}
              className="text-xs"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría" htmlFor="comp-cat">
              <select
                id="comp-cat"
                value={compraCategoria}
                onChange={(e) => setCompraCategoria(e.target.value as ObraCompra['categoria'])}
                className="flex h-12 w-full rounded-sm border border-gray-300 bg-white px-3 text-xs font-medium text-navy"
              >
                <option value="material">Material</option>
                <option value="mano_obra">Mano de obra</option>
                <option value="subcontrato">Subcontrato</option>
                <option value="equipo">Equipo / Herramienta</option>
                <option value="otro">Otro</option>
              </select>
            </Field>

            <Field label="Fase (Opcional)" htmlFor="comp-etapa">
              <select
                id="comp-etapa"
                value={compraEtapaId}
                onChange={(e) => setCompraEtapaId(e.target.value)}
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
            <Field label="Monto COP" htmlFor="comp-monto">
              <Input
                id="comp-monto"
                type="number"
                placeholder="1200000"
                value={compraMonto}
                onChange={(e) => setCompraMonto(e.target.value)}
                className="text-xs font-bold text-navy"
              />
            </Field>

            <Field label="Fecha" htmlFor="comp-fecha">
              <Input
                id="comp-fecha"
                type="date"
                value={compraFecha}
                onChange={(e) => setCompraFecha(e.target.value)}
                className="text-xs"
              />
            </Field>
          </div>

          <Field label="Proveedor (Opcional)" htmlFor="comp-prov">
            <Input
              id="comp-prov"
              placeholder="Ej: Ferretería El Constructor"
              value={compraProveedor}
              onChange={(e) => setCompraProveedor(e.target.value)}
              className="text-xs"
            />
          </Field>

          <Field label="Notas / N° Factura (Opcional)" htmlFor="comp-notas">
            <Input
              id="comp-notas"
              placeholder="Ej: Factura FV-1042"
              value={compraNotas}
              onChange={(e) => setCompraNotas(e.target.value)}
              className="text-xs"
            />
          </Field>

          <div className="mt-2 flex gap-2">
            <Button variant="outline" className="w-1/3" onClick={() => setModalCompraAbierto(false)}>
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-navy text-white hover:bg-navy-hover font-bold"
              disabled={!compraConcepto.trim() || !(parseFloat(compraMonto) > 0) || guardandoCompra}
              onClick={handleGuardarCompra}
            >
              Guardar Compra
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
