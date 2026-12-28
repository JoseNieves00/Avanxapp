import { useLiveQuery } from 'dexie-react-hooks'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { db, type SyncTable } from '@/lib/db'

const NOMBRES: Partial<Record<SyncTable, string>> = {
  organizaciones: 'Datos de la empresa',
  obras: 'Obra',
  obra_etapas: 'Fase de obra',
  diario_obra_entradas: 'Reporte',
  obra_adicionales: 'Adicional',
  obra_compras: 'Compra',
  obra_incidencias: 'Incidencia',
  solicitudes_material: 'Solicitud de material',
  proveedores: 'Proveedor',
  materiales: 'Material',
  consumos: 'Consumo',
}

/** Qué falta por llegar al servidor y por qué. Sin esto solo se ve un número. */
export function PendientesDialog({ onClose, onReintentar }: { onClose: () => void; onReintentar: () => void }) {
  const pendientes = useLiveQuery(async () => {
    const voces = await db.reportesVoz.orderBy('createdAt').toArray()
    const cambios = await db.outbox.toArray()
    const fotos = await db.mediaQueue.where('status').anyOf(['pending', 'error', 'uploading']).toArray()
    return [
      ...voces.map((v) => ({
        clave: `v${v.id}`,
        vozId: v.id,
        nombre: `Reporte por voz (${new Date(v.createdAt).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })})`,
        intentos: v.intentos,
        error: v.lastError,
      })),
      ...cambios.map((c) => ({ clave: `c${c.id}`, vozId: null, nombre: NOMBRES[c.table] ?? c.table, intentos: c.attempts, error: c.lastError })),
      ...fotos.map((f) => ({ clave: `f${f.id}`, vozId: null, nombre: 'Foto', intentos: f.attempts, error: f.lastError })),
    ]
  }, [])

  async function reintentar() {
    await db.reportesVoz.toCollection().modify({ intentos: 0 })
    onReintentar()
  }

  async function descartar(id: string) {
    if (confirm('¿Descartar este reporte? La grabación se pierde.')) await db.reportesVoz.delete(id)
  }

  return (
    <Dialog open onClose={onClose} title="Pendiente por enviar" description="Sigue guardado en este teléfono.">
      <div className="grid gap-3">
        {pendientes?.length === 0 && <p className="text-sm text-gray-600">Ya se envió todo.</p>}
        {pendientes?.map((p) => (
          <div key={p.clave} className="rounded-sm border border-gray-200 bg-gray-50 p-3 text-sm">
            <p className="font-bold text-navy">{p.nombre}</p>
            <p className="break-words text-gray-600">
              {p.vozId
                ? (p.error ?? 'Se transcribe y se envía cuando haya señal.')
                : p.error
                  ? `No se pudo enviar (${p.intentos} intentos): ${p.error}`
                  : 'En espera de envío.'}
            </p>
            {p.vozId && (
              <Button variant="outline" className="mt-2" onClick={() => void descartar(p.vozId)}>
                Descartar
              </Button>
            )}
          </div>
        ))}
        <Button onClick={() => void reintentar()}>Reintentar</Button>
      </div>
    </Dialog>
  )
}
