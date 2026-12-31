import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { History } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type DiarioEntrada, type DiarioFoto, type Etapa, type EstadoRevision } from '@/lib/db'
import { formatearFecha } from '@/lib/obras'
import { revisarReporte } from '@/lib/reportes'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { syncOutbox } from '@/lib/sync'

const ESTADOS: Record<EstadoRevision, { texto: string; color: 'green' | 'orange' | 'gray' | 'danger' }> = {
  pendiente: { texto: 'Por revisar', color: 'orange' },
  aprobado: { texto: 'Aprobado', color: 'green' },
  devuelto: { texto: 'Devuelto', color: 'danger' },
  anulado: { texto: 'Anulado', color: 'gray' },
}

/**
 * URL visible de cada foto: la copia del teléfono y, si no hay o no abre, una firmada
 * del servidor. Cada URL se crea una sola vez: la sincronización cambia la lista cada
 * pocos segundos y revocarlas ahí dejaba las fotos en blanco.
 */
function useUrlsDeFotos(fotos: DiarioFoto[] | undefined) {
  const [urls, setUrls] = useState(new Map<string, string>())
  const [fallidas, setFallidas] = useState(new Set<string>())
  const locales = useRef(new Map<string, string>())

  useEffect(() => {
    const creadas = locales.current
    return () => {
      creadas.forEach((url) => URL.revokeObjectURL(url))
      creadas.clear()
    }
  }, [])

  useEffect(() => {
    let activo = true
    const mapa = new Map<string, string>()
    const remotas: DiarioFoto[] = []
    for (const foto of fotos ?? []) {
      if (foto.local_blob && !fallidas.has(foto.id)) {
        const url = locales.current.get(foto.id) ?? URL.createObjectURL(foto.local_blob)
        locales.current.set(foto.id, url)
        mapa.set(foto.id, url)
      } else if (foto.storage_path) {
        remotas.push(foto)
      }
    }
    // Las del teléfono se muestran sin esperar a la red.
    setUrls(new Map(mapa))
    if (remotas.length && isSupabaseConfigured && navigator.onLine) {
      void supabase.storage
        .from('obra-fotos')
        .createSignedUrls(remotas.map((f) => f.storage_path!), 3600)
        .then(({ data }) => {
          data?.forEach((firmada, i) => {
            if (firmada.signedUrl) mapa.set(remotas[i].id, firmada.signedUrl)
          })
          if (activo) setUrls(new Map(mapa))
        })
    }
    return () => {
      activo = false
    }
  }, [fotos, fallidas])

  const marcarFallida = (id: string) => setFallidas((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))

  return { urls, marcarFallida }
}

export function BitacoraCard({
  obraId,
  reportes,
  etapas,
  supervisa,
}: {
  obraId: string
  reportes: DiarioEntrada[]
  etapas: Etapa[]
  supervisa: boolean
}) {
  const fotos = useLiveQuery(() => db.diario_fotos.where('obra_id').equals(obraId).toArray(), [obraId])
  const { urls, marcarFallida } = useUrlsDeFotos(fotos)
  const [editando, setEditando] = useState<DiarioEntrada | null>(null)
  const [visibles, setVisibles] = useState(10)
  const [confirmando, setConfirmando] = useState<{ reporte: DiarioEntrada; estado: 'devuelto' | 'anulado' } | null>(null)

  const porRevisar = reportes.filter((r) => r.estado_revision === 'pendiente')
  // Arriba lo que espera algo de quien mira: revisar, o (a quien reporta) lo devuelto.
  const primero: EstadoRevision[] = supervisa ? ['pendiente'] : ['devuelto', 'pendiente']
  const turno = (r: DiarioEntrada) => {
    const i = primero.indexOf(r.estado_revision ?? 'aprobado')
    return i < 0 ? primero.length : i
  }
  const ordenados = [...reportes].sort((a, b) => turno(a) - turno(b))

  async function cambiarEstado(reporte: DiarioEntrada, estado: EstadoRevision, motivo?: string) {
    await revisarReporte(reporte.id, { estado, motivo })
    void syncOutbox()
  }

  return (
    <Card className="shadow-soft">
      <CardTitle className="flex items-center gap-2 text-base text-navy">
        <History className="size-4 text-orange" />
        Registro diario en obra
        {porRevisar.length > 0 && <Badge variant="orange">{porRevisar.length} por revisar</Badge>}
      </CardTitle>
      <CardDescription className="mb-3 text-xs">
        El cliente solo ve los reportes aprobados.
      </CardDescription>

      {ordenados.length === 0 ? (
        <p className="rounded-sm border border-dashed border-gray-200 bg-gray-50 p-6 text-center text-sm text-gray-500">
          Aún no hay reportes en esta obra.
        </p>
      ) : (
        <div className="space-y-3">
          {ordenados.slice(0, visibles).map((r) => {
            const estado = r.estado_revision ?? 'aprobado'
            const etapa = etapas.find((e) => e.id === r.etapa_id)
            const imagenes = (fotos ?? []).filter((f) => f.entrada_id === r.id && urls.has(f.id))
            return (
              <article
                key={r.id}
                className={`rounded-sm border bg-white p-3 ${estado === 'anulado' ? 'opacity-60' : ''}`}
              >
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-navy">
                    {formatearFecha(r.captured_at)}
                    {r.autor_nombre ? ` · ${r.autor_nombre}` : ''}
                  </span>
                  <Badge variant={ESTADOS[estado].color}>{ESTADOS[estado].texto}</Badge>
                </header>
                <p className="mt-1 text-xs text-gray-500">
                  {etapa ? `${etapa.nombre}: ${r.cantidad_reportada} ${etapa.unidad_medida}` : 'Nota general'}
                  {r.clima ? ` · ${r.clima}` : ''}
                  {r.personal_activo ? ` · ${r.personal_activo} personas` : ''}
                </p>
                <p className="mt-2 text-sm whitespace-pre-line text-gray-800">{r.nota_tecnica}</p>
                {r.resumen_cliente_ia && (
                  <p className="mt-2 border-l-2 border-orange bg-orange/5 p-2 text-xs text-gray-700">
                    <strong>Texto para el cliente:</strong> {r.resumen_cliente_ia}
                  </p>
                )}
                {estado === 'devuelto' && r.motivo_revision && (
                  <p className="mt-2 text-xs font-semibold text-danger">Corregir: {r.motivo_revision}</p>
                )}
                {imagenes.length > 0 && (
                  <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {imagenes.map((f, i) => (
                      <a key={f.id} href={urls.get(f.id)} target="_blank" rel="noreferrer">
                        <img
                          src={urls.get(f.id)}
                          onError={() => marcarFallida(f.id)}
                          alt={`Foto ${i + 1} del reporte`}
                          className="h-24 w-full rounded-sm border object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}

                {supervisa && estado !== 'anulado' && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-2 print:hidden">
                    {estado !== 'aprobado' && (
                      <Button className="min-h-9 h-9 text-xs" onClick={() => cambiarEstado(r, 'aprobado')}>
                        Aprobar
                      </Button>
                    )}
                    {estado === 'pendiente' && (
                      <Button variant="ghost" className="min-h-9 h-9 text-xs" onClick={() => setConfirmando({ reporte: r, estado: 'devuelto' })}>
                        Devolver
                      </Button>
                    )}
                    <Button variant="ghost" className="min-h-9 h-9 text-xs" onClick={() => setEditando(r)}>
                      Corregir
                    </Button>
                    <Button
                      variant="ghost"
                      className="min-h-9 h-9 text-xs text-danger"
                      onClick={() => setConfirmando({ reporte: r, estado: 'anulado' })}
                    >
                      Anular
                    </Button>
                  </div>
                )}
              </article>
            )
          })}
          {ordenados.length > visibles && (
            <Button variant="ghost" className="w-full" onClick={() => setVisibles((v) => v + 20)}>
              Ver más reportes ({ordenados.length - visibles})
            </Button>
          )}
        </div>
      )}

      {editando && <CorregirDialog reporte={editando} onClose={() => setEditando(null)} />}
      {confirmando?.estado === 'devuelto' && (
        <DevolverDialog
          onClose={() => setConfirmando(null)}
          onDevolver={(motivo) => {
            setConfirmando(null)
            void cambiarEstado(confirmando.reporte, 'devuelto', motivo)
          }}
        />
      )}
      {confirmando?.estado === 'anulado' && (
        <Dialog
          open
          onClose={() => setConfirmando(null)}
          title="¿Anular este reporte?"
          description="Deja de contar en el avance y no se puede deshacer."
        >
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" onClick={() => setConfirmando(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmando(null)
                void cambiarEstado(confirmando.reporte, 'anulado')
              }}
            >
              Anular
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  )
}

const MOTIVOS_FRECUENTES = ['Falta la foto', 'Revisa la cantidad', 'La nota está incompleta']

function DevolverDialog({ onClose, onDevolver }: { onClose: () => void; onDevolver: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('')

  return (
    <Dialog open onClose={onClose} title="Devolver reporte" description="Quien reportó verá este motivo.">
      <div className="grid gap-3">
        <div className="flex flex-wrap gap-2">
          {MOTIVOS_FRECUENTES.map((texto) => (
            <button
              key={texto}
              type="button"
              aria-pressed={motivo === texto}
              onClick={() => setMotivo(texto)}
              className={`min-h-9 rounded-full border px-3 text-xs font-bold ${
                motivo === texto ? 'border-navy bg-navy text-white' : 'border-gray-300 text-navy hover:bg-gray-100'
              }`}
            >
              {texto}
            </button>
          ))}
        </div>
        <Field label="¿Qué debe corregir?" htmlFor="dev-motivo">
          <textarea id="dev-motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="w-full rounded-sm border border-gray-300 p-2 text-sm" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => onDevolver(motivo)} disabled={!motivo.trim()}>
            Devolver
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

function CorregirDialog({ reporte, onClose }: { reporte: DiarioEntrada; onClose: () => void }) {
  const [cantidad, setCantidad] = useState(String(reporte.cantidad_reportada))
  const [nota, setNota] = useState(reporte.nota_tecnica)
  const [resumen, setResumen] = useState(reporte.resumen_cliente_ia ?? '')

  const hayCambios =
    cantidad !== String(reporte.cantidad_reportada) ||
    nota !== reporte.nota_tecnica ||
    resumen !== (reporte.resumen_cliente_ia ?? '')

  /** Un toque fuera no puede botar la corrección sin avisar. */
  function cerrar() {
    if (hayCambios && !confirm('¿Descartar los cambios? La corrección no se ha guardado.')) return
    onClose()
  }

  async function guardar() {
    await revisarReporte(reporte.id, {
      cantidad: reporte.etapa_id ? parseFloat(cantidad) || 0 : undefined,
      nota,
      resumenCliente: resumen,
    })
    void syncOutbox()
    onClose()
  }

  return (
    <Dialog open onClose={cerrar} title="Corregir reporte" description="La versión anterior queda en el historial.">
      <div className="grid gap-3">
        {reporte.etapa_id && (
          <Field label="Cantidad ejecutada" htmlFor="cor-cant">
            <Input id="cor-cant" type="number" min="0" step="0.1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </Field>
        )}
        <Field label="Nota de obra" htmlFor="cor-nota">
          <textarea id="cor-nota" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} className="w-full rounded-sm border border-gray-300 p-2 text-sm" />
        </Field>
        <Field label="Texto para el cliente" htmlFor="cor-res" hint="Si lo dejas vacío, el cliente lee la nota de obra.">
          <textarea id="cor-res" rows={3} value={resumen} onChange={(e) => setResumen(e.target.value)} className="w-full rounded-sm border border-gray-300 p-2 text-sm" />
        </Field>
        <Button onClick={guardar}>Guardar corrección</Button>
      </div>
    </Dialog>
  )
}
