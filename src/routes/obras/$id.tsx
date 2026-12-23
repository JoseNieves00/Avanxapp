import { lazy, Suspense, useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Pencil,
  Printer,
  Share2,
  Sparkles,
} from 'lucide-react'
import { AdicionalesCard } from '@/components/obra/adicionales-card'
import { BitacoraCard } from '@/components/obra/bitacora-card'
import { ComprasCard } from '@/components/obra/compras-card'
import { EditarObraDialog } from '@/components/obra/editar-obra-dialog'
import { FasesCard } from '@/components/obra/fases-card'
import { IncidenciasCard } from '@/components/obra/incidencias-card'
import { ReporteRapidoDialog } from '@/components/obras/reporte-rapido-dialog'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Progress } from '@/components/ui/progress'
import { db, type ObraAdicional } from '@/lib/db'
import { generarTextoInformeSemanal } from '@/lib/informe'
import { calcularAvance, fechaEntregaAjustada, formatearDia, formatearPresupuestoCOP } from '@/lib/obras'
import { generarEnlacePortal } from '@/lib/portal'
import { usePermisos } from '@/lib/rol'
import { isSupabaseConfigured } from '@/lib/supabase'
import { syncOutbox } from '@/lib/sync'

const VisualViewer = lazy(() =>
  import('@/components/viewer/visual-viewer').then((m) => ({ default: m.VisualViewer })),
)

export const Route = createFileRoute('/obras/$id')({
  component: ObraPage,
})

function ObraPage() {
  const { id } = Route.useParams()
  const { supervisa, veDinero, reporta } = usePermisos()
  const [reporteAbierto, setReporteAbierto] = useState(false)
  const [editando, setEditando] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null)
  const [modalInformeAbierto, setModalInformeAbierto] = useState(false)
  const [informeTexto, setInformeTexto] = useState('')
  const [informeConCostos, setInformeConCostos] = useState(false)
  const [informeCopiado, setInformeCopiado] = useState(false)

  // `null` = consultado y no existe; `undefined` = todavía cargando.
  const obra = useLiveQuery(async () => (await db.obras.get(id)) ?? null, [id])
  const etapas = useLiveQuery(
    async () =>
      (await db.etapas.where('obra_id').equals(id).toArray())
        .filter((etapa) => !etapa.deleted_at)
        .sort((a, b) => a.orden - b.orden),
    [id],
  )
  const reportes = useLiveQuery(
    async () =>
      (await db.diario_entradas.where('obra_id').equals(id).toArray()).sort((a, b) =>
        b.captured_at.localeCompare(a.captured_at),
      ),
    [id],
  )
  const adicionales = useLiveQuery(
    async () =>
      (await db.adicionales.where('obra_id').equals(id).toArray()).sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
    [id],
  )
  const compras = useLiveQuery(
    async () =>
      (await db.compras.where('obra_id').equals(id).toArray()).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [id],
  )
  const incidencias = useLiveQuery(
    async () =>
      (await db.incidencias.where('obra_id').equals(id).toArray()).sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
    [id],
  )

  const avance = useMemo(() => calcularAvance(etapas ?? []), [etapas])
  const presupuestoActual =
    (Number(obra?.presupuesto_estimado) || 0) +
    (adicionales ?? [])
      .filter((a) => a.estado === 'aprobado')
      .reduce((sum, a) => sum + (Number(a.costo_adicional) || 0), 0)

  /** El enlace lo genera el servidor y es estable: compartirlo de nuevo no invalida el anterior. */
  async function obtenerEnlacePortal(): Promise<string> {
    setErrorEnlace(null)
    if (!obra) return ''
    if (!isSupabaseConfigured || !navigator.onLine) {
      setErrorEnlace('Para generar el enlace del cliente necesitas conexión.')
      return ''
    }
    try {
      await syncOutbox()
      const res = await generarEnlacePortal(obra.id)
      return res.url.startsWith('http') ? res.url : `${window.location.origin}${res.path}`
    } catch (err) {
      setErrorEnlace(err instanceof Error ? err.message : 'No se pudo generar el enlace del cliente.')
      return ''
    }
  }

  async function copiarEnlaceCliente() {
    const url = await obtenerEnlacePortal()
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setErrorEnlace(`Copia el enlace a mano: ${url}`)
    }
  }

  async function compartirWhatsApp(tipo: 'general' | 'adicional', adicionalItem?: ObraAdicional) {
    if (!obra) return
    const url = await obtenerEnlacePortal()
    if (!url) return
    const telLimpio = obra.cliente_telefono ? obra.cliente_telefono.replace(/\D/g, '') : ''

    let mensaje = ''
    if (tipo === 'adicional' && adicionalItem) {
      const costoFormateado = formatearPresupuestoCOP(adicionalItem.costo_adicional).formateado
      mensaje = `Hola ${obra.cliente_nombre || ''}, te compartimos un trabajo adicional solicitado en tu proyecto "${obra.nombre}":\n\n📌 *${adicionalItem.titulo}*\n💰 Valor: ${costoFormateado}\n⏱️ Tiempo estimado: +${adicionalItem.tiempo_adicional_dias} días\n\nPuedes revisar los detalles y confirmar la aprobación desde tu portal en vivo:\n👉 ${url}`
    } else {
      mensaje = `Hola ${obra.cliente_nombre || ''}, te compartimos el avance de tu proyecto "${obra.nombre}":\n\n👉 ${url}`
    }

    const waUrl = telLimpio
      ? `https://wa.me/${telLimpio}?text=${encodeURIComponent(mensaje)}`
      : `https://wa.me/?text=${encodeURIComponent(mensaje)}`

    window.open(waUrl, '_blank')
  }

  async function abrirInformeSemanal(conCostos = informeConCostos) {
    if (!obra) return
    const url = supervisa ? await obtenerEnlacePortal() : ''
    setInformeTexto(
      generarTextoInformeSemanal({
        obra,
        etapas: etapas ?? [],
        reportes: reportes ?? [],
        adicionales: adicionales ?? [],
        compras: compras ?? [],
        incidencias: incidencias ?? [],
        portalUrl: url || undefined,
        incluirCostosInternos: conCostos,
      }),
    )
    setModalInformeAbierto(true)
  }

  function imprimirInforme() {
    if (!obra) return
    const tituloPrevio = document.title
    const clienteStr = obra.cliente_nombre ? obra.cliente_nombre.trim() : 'Cliente'
    const fechaStr = new Date().toLocaleDateString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).replace(/\//g, '-')

    document.title = `${obra.nombre.toUpperCase()} / ${clienteStr.toUpperCase()} - Avanxapp (${fechaStr})`
    window.print()
    setTimeout(() => {
      document.title = tituloPrevio
    }, 1000)
  }

  if (obra === undefined) {
    return (
      <div className="grid gap-3" aria-busy="true" aria-live="polite">
        <div className="h-8 w-2/3 animate-pulse rounded-sm bg-gray-100" />
        <div className="h-28 animate-pulse rounded-md bg-gray-100" />
        <div className="h-48 animate-pulse rounded-md bg-gray-100" />
      </div>
    )
  }

  if (obra === null || obra.deleted_at) {
    return (
      <EmptyState
        title="Proyecto no encontrado"
        description="Puede que se haya archivado o eliminado en este dispositivo."
        action={
          <Link
            to="/"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-navy px-5 text-sm font-bold text-white"
          >
            Volver a mis proyectos
          </Link>
        }
      />
    )
  }

  const entrega = fechaEntregaAjustada(obra.fecha_fin_estimada, adicionales ?? [])

  return (
    <div className="grid gap-4 print:p-0">
      {/* Barra de navegación superior */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-bold text-navy">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Mis proyectos
        </Link>
        {supervisa && <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEditando(true)} className="h-9 gap-1.5 px-3 text-xs font-bold text-navy">
            <Pencil className="size-3.5" /> Corregir obra
          </Button>
          <Button
            onClick={() => compartirWhatsApp('general')}
            className="h-9 gap-1.5 bg-emerald-600 px-3 text-xs text-white hover:bg-emerald-700 shadow-2xs font-bold"
          >
            <MessageCircle className="size-3.5" /> Enviar por WhatsApp
          </Button>
          <Button variant="outline" onClick={() => abrirInformeSemanal()} className="h-9 gap-1.5 px-3 text-xs font-bold text-navy">
            <Printer className="size-3.5" /> Informe semanal
          </Button>
          <Button
            className="h-9 gap-1.5 bg-orange px-3 text-xs text-white hover:brightness-95 shadow-2xs font-bold"
            onClick={copiarEnlaceCliente}
          >
            {copiado ? <CheckCircle2 className="size-3.5" /> : <Share2 className="size-3.5" />}
            {copiado ? 'Enlace Copiado' : 'Portal Cliente'}
          </Button>
        </div>}
      </div>

      {/* Cabecera del Proyecto */}
      <div className="flex items-start justify-between gap-3 border-b pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold tracking-wider text-orange uppercase">
              {obra.tipo_proyecto.replace('_', ' ')}
            </span>
            <span className="text-xs text-gray-400">·</span>
            <span className="text-xs font-semibold text-gray-500">
              Cliente: {obra.cliente_nombre || 'Sin cliente'}
            </span>
          </div>
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-navy">
            {obra.nombre}
          </h1>
          {obra.direccion && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
              <MapPin className="size-3.5 text-gray-400" /> {obra.direccion}
            </p>
          )}
        </div>
        <Badge
          variant={
            obra.entregado_a_conformidad
              ? 'blue'
              : obra.estado === 'activa'
                ? 'green'
                : 'gray'
          }
          className="font-bold text-xs"
        >
          {obra.entregado_a_conformidad ? '✓ ENTREGADO A CONFORMIDAD' : obra.estado.toUpperCase()}
        </Badge>
      </div>

      {/* Alerta de Cierre y Conformidad Digital */}
      {obra.entregado_a_conformidad && (
        <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50/80 p-3.5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-xs font-black uppercase text-emerald-800 tracking-wider">
              Acta Digital de Cierre Verificada
            </span>
            <p className="text-xs font-bold text-emerald-950 mt-0.5">
              Recibido formalmente por el cliente: <strong className="text-navy">{obra.entregado_cliente_nombre}</strong>
            </p>
            <p className="text-xs text-emerald-800">
              Fecha de firma digital: {obra.entregado_at ? new Date(obra.entregado_at).toLocaleString('es-CO') : ''}
              {obra.entregado_notas && ` · "${obra.entregado_notas}"`}
            </p>
          </div>
        </div>
      )}

      {errorEnlace && <Alert variant="danger" title={errorEnlace} />}

      {/* Avance general: lo primero en el teléfono es poder reportar. */}
      <Card className="border-navy/10 shadow-soft">
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-navy">Avance físico</CardTitle>
            <p className="mt-0.5 text-xs text-gray-500">
              {etapas?.length ?? 0} fases
              {entrega ? ` · Entrega ${formatearDia(entrega)}` : ' · Sin fecha de entrega'}
              {entrega && entrega !== obra.fecha_fin_estimada ? ' (movida por adicionales)' : ''}
            </p>
          </div>
          <span className="text-3xl font-black text-navy">{avance}%</span>
        </div>
        <Progress value={avance} className="mt-3 h-3" />
        {reporta && (
          <Button
            size="lg"
            className="mt-4 w-full gap-2 print:hidden"
            onClick={() => setReporteAbierto(true)}
            disabled={!etapas?.length}
          >
            <Sparkles className="size-4 text-orange" />
            Reportar el día
          </Button>
        )}
      </Card>

      <BitacoraCard obraId={obra.id} reportes={reportes ?? []} etapas={etapas ?? []} supervisa={supervisa} />

      <FasesCard etapas={etapas ?? []} supervisa={supervisa} />

      <IncidenciasCard obra={obra} etapas={etapas ?? []} incidencias={incidencias ?? []} supervisa={supervisa} />

      {veDinero && (
        <>
          <AdicionalesCard
            obra={obra}
            adicionales={adicionales ?? []}
            supervisa={supervisa}
            onNotificar={(a) => void compartirWhatsApp('adicional', a)}
          />
          <ComprasCard
            obra={obra}
            etapas={etapas ?? []}
            compras={compras ?? []}
            presupuesto={presupuestoActual}
            supervisa={supervisa}
          />
        </>
      )}

      {obra.modelo_visual_tipo !== 'ninguno' && obra.modelo_visual_url && (
        <Card className="overflow-hidden p-0 print:hidden">
          <Suspense
            fallback={<div className="h-64 animate-pulse bg-gray-100" />}
          >
            <VisualViewer tipo={obra.modelo_visual_tipo} url={obra.modelo_visual_url} titulo={`Diseño: ${obra.nombre}`} />
          </Suspense>
        </Card>
      )}

      <ReporteRapidoDialog
        open={reporteAbierto}
        onClose={() => setReporteAbierto(false)}
        obraId={obra.id}
        etapas={etapas ?? []}
      />

      {editando && <EditarObraDialog obra={obra} etapas={etapas ?? []} onClose={() => setEditando(false)} />}

      {/* MODAL DE INFORME SEMANAL CONSOLIDADO */}
      <Dialog
        open={modalInformeAbierto}
        onClose={() => setModalInformeAbierto(false)}
        title="Informe Semanal Consolidado"
        description="Resumen listo para compartir con el cliente o gerencia."
      >
        <div className="grid gap-3">
          {veDinero && <label className="flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer">
            <input
              type="checkbox"
              checked={informeConCostos}
              onChange={(e) => {
                const next = e.target.checked
                setInformeConCostos(next)
                void abrirInformeSemanal(next)
              }}
              className="size-4 rounded border-gray-300 text-navy"
            />
            Versión interna (incidencias, presupuesto y gasto). No la envíes al cliente.
          </label>}

          <textarea
            readOnly
            rows={12}
            value={informeTexto}
            className="w-full rounded-sm border border-gray-200 bg-gray-50 p-3 font-mono text-xs text-navy"
          />

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="flex-1 text-xs font-bold"
              onClick={async () => {
                await navigator.clipboard.writeText(informeTexto)
                setInformeCopiado(true)
                setTimeout(() => setInformeCopiado(false), 2000)
              }}
            >
              {informeCopiado ? '✓ Copiado' : 'Copiar texto'}
            </Button>
            <Button
              variant="outline"
              className="flex-1 text-xs font-bold"
              onClick={() => {
                setModalInformeAbierto(false)
                imprimirInforme()
              }}
            >
              <Printer className="size-3.5 mr-1" /> Imprimir / PDF
            </Button>
            <Button
              className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold"
              onClick={() => {
                const telLimpio = obra?.cliente_telefono ? obra.cliente_telefono.replace(/\D/g, '') : ''
                const waUrl = telLimpio
                  ? `https://wa.me/${telLimpio}?text=${encodeURIComponent(informeTexto)}`
                  : `https://wa.me/?text=${encodeURIComponent(informeTexto)}`
                window.open(waUrl, '_blank')
              }}
            >
              <MessageCircle className="size-3.5 mr-1" /> WhatsApp
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
