import { useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle, Building2, CheckCircle2, DollarSign, Download, Mic, Plus, Search, TrendingUp } from 'lucide-react'
import { CrearObraDialog } from '@/components/obras/crear-obra-dialog'
import { ObraCard } from '@/components/obras/obra-card'
import { OnboardingWizard } from '@/components/obras/onboarding-wizard'
import { ReporteRapidoDialog } from '@/components/obras/reporte-rapido-dialog'
import { RecordatorioGuia } from '@/components/recordatorio-guia'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { db, type DiarioEntrada, type Etapa, type ObraAdicional, type ObraCompra, type ObraIncidencia } from '@/lib/db'
import { descargarCsv } from '@/lib/exportar'
import { fechaBogota } from '@/lib/materiales'
import { evaluarEstadoObra, fechaEntregaAjustada, formatearPresupuestoCOP } from '@/lib/obras'
import { usePermisos } from '@/lib/rol'

export const Route = createFileRoute('/')({ component: ObrasPage })

type FiltroTablero = 'todas' | 'atencion' | 'al_dia' | 'entregadas'

function ObrasPage() {
  const navigate = useNavigate()
  const { supervisa, veDinero, reporta } = usePermisos()
  const [dialogoAbierto, setDialogoAbierto] = useState(false)
  const [reporteRapidoObraId, setReporteRapidoObraId] = useState<string | null>(null)
  const [obraReporteRapidoDefault, setObraReporteRapidoDefault] = useState<string>('')
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<FiltroTablero>('todas')

  const obras = useLiveQuery(
    async () =>
      (await db.obras.toArray())
        .filter((obra) => !obra.deleted_at)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [],
  )
  const etapas = useLiveQuery(async () => (await db.etapas.toArray()).filter((e) => !e.deleted_at), [])
  const reportes = useLiveQuery(() => db.diario_entradas.toArray(), [])
  const adicionales = useLiveQuery(() => db.adicionales.toArray(), [])
  const compras = useLiveQuery(() => db.compras.toArray(), [])
  const incidencias = useLiveQuery(() => db.incidencias.toArray(), [])
  const outbox = useLiveQuery(() => db.outbox.toArray(), [])

  const etapasPorObra = useMemo(() => {
    const mapa = new Map<string, Etapa[]>()
    for (const etapa of etapas ?? []) {
      const lista = mapa.get(etapa.obra_id) ?? []
      lista.push(etapa)
      mapa.set(etapa.obra_id, lista)
    }
    return mapa
  }, [etapas])

  const adicionalesPorObra = useMemo(() => {
    const mapa = new Map<string, ObraAdicional[]>()
    for (const item of adicionales ?? []) {
      const lista = mapa.get(item.obra_id) ?? []
      lista.push(item)
      mapa.set(item.obra_id, lista)
    }
    return mapa
  }, [adicionales])

  const gastadoPorObra = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const c of (compras ?? []) as ObraCompra[]) {
      mapa.set(c.obra_id, (mapa.get(c.obra_id) ?? 0) + (Number(c.monto_cop) || 0))
    }
    return mapa
  }, [compras])

  const incidenciasAbiertasPorObra = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const inc of (incidencias ?? []) as ObraIncidencia[]) {
      if (inc.estado === 'cerrada') continue
      mapa.set(inc.obra_id, (mapa.get(inc.obra_id) ?? 0) + 1)
    }
    return mapa
  }, [incidencias])

  const reportesPorObra = useMemo(() => {
    const mapa = new Map<string, DiarioEntrada[]>()
    for (const reporte of reportes ?? []) {
      const lista = mapa.get(reporte.obra_id) ?? []
      lista.push(reporte)
      mapa.set(reporte.obra_id, lista)
    }
    return mapa
  }, [reportes])

  const pendientesPorObra = useMemo(() => {
    // Las ediciones viajan solo con el id, así que se busca a qué obra pertenecen.
    const obraDe = new Map<string, string>()
    for (const lista of [etapas, adicionales, compras, incidencias, reportes]) {
      for (const item of lista ?? []) obraDe.set(item.id, item.obra_id)
    }
    const mapa = new Map<string, number>()
    for (const item of outbox ?? []) {
      const obraId =
        item.table === 'obras'
          ? (item.row.id as string)
          : ((item.row.obra_id as string | undefined) ?? obraDe.get(item.row.id as string))
      if (!obraId) continue
      mapa.set(obraId, (mapa.get(obraId) ?? 0) + 1)
    }
    return mapa
  }, [outbox, etapas, adicionales, compras, incidencias, reportes])

  const obrasConMetricas = useMemo(() => {
    return (obras ?? []).map((obra) => {
      const fases = etapasPorObra.get(obra.id) ?? []
      const ads = adicionalesPorObra.get(obra.id) ?? []
      const adsPendientes = ads.filter((a) => a.estado === 'pendiente').length
      const adsAprobadosValor = ads
        .filter((a) => a.estado === 'aprobado')
        .reduce((sum, a) => sum + (Number(a.costo_adicional) || 0), 0)
      const presupuestoTotal = (Number(obra.presupuesto_estimado) || 0) + adsAprobadosValor
      const gastadoTotal = gastadoPorObra.get(obra.id) ?? 0
      const incidenciasAbiertas = incidenciasAbiertasPorObra.get(obra.id) ?? 0
      const estadoResumen = evaluarEstadoObra(obra, fases, {
        adicionales: ads,
        incidenciasAbiertas,
        reportes: reportesPorObra.get(obra.id) ?? [],
      })

      return {
        obra,
        fases,
        entrega: fechaEntregaAjustada(obra.fecha_fin_estimada, ads),
        adsPendientes,
        incidenciasAbiertas,
        presupuestoTotal,
        gastadoTotal,
        estadoResumen,
      }
    })
  }, [obras, etapasPorObra, adicionalesPorObra, gastadoPorObra, incidenciasAbiertasPorObra, reportesPorObra])

  const kpis = useMemo(() => {
    const activas = obrasConMetricas.filter(
      (x) => x.obra.estado !== 'entregada' && !x.obra.entregado_a_conformidad,
    )
    const entregadas = obrasConMetricas.length - activas.length
    const avancePromedio =
      activas.length > 0
        ? Math.round(activas.reduce((sum, x) => sum + x.estadoResumen.avanceReal, 0) / activas.length)
        : 0
    const conRiesgo = activas.filter(
      (x) => x.estadoResumen.alerta === 'en_riesgo' || x.estadoResumen.alerta === 'atencion',
    ).length
    const presupuestoTotal = obrasConMetricas.reduce((sum, x) => sum + x.presupuestoTotal, 0)
    const gastadoTotal = obrasConMetricas.reduce((sum, x) => sum + x.gastadoTotal, 0)
    const totalAdsPendientes = obrasConMetricas.reduce((sum, x) => sum + x.adsPendientes, 0)

    return {
      activas: activas.length,
      entregadas,
      avancePromedio,
      conRiesgo,
      presupuestoTotal,
      gastadoTotal,
      totalAdsPendientes,
    }
  }, [obrasConMetricas])

  const obrasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return obrasConMetricas.filter(({ obra, estadoResumen }) => {
      const esEntregada = obra.estado === 'entregada' || obra.entregado_a_conformidad
      if (filtro === 'entregadas' && !esEntregada) return false
      if (filtro === 'atencion' && (esEntregada || estadoResumen.alerta === 'al_dia')) return false
      if (filtro === 'al_dia' && (esEntregada || estadoResumen.alerta !== 'al_dia')) return false

      if (!q) return true
      return (
        obra.nombre.toLowerCase().includes(q) ||
        obra.cliente_nombre.toLowerCase().includes(q) ||
        (obra.direccion ?? '').toLowerCase().includes(q)
      )
    })
  }, [obrasConMetricas, filtro, busqueda])

  function exportarExcel() {
    descargarCsv(`avanxapp-obras-${fechaBogota()}.csv`, [
      ['Obra', 'Cliente', 'Estado', 'Avance %', 'Programado %', 'Días de atraso', 'Entrega estimada', 'Presupuesto COP', 'Gastado COP', 'Motivos'],
      ...obrasConMetricas.map((x) => [
        x.obra.nombre,
        x.obra.cliente_nombre,
        x.obra.estado,
        x.estadoResumen.avanceReal,
        x.estadoResumen.avanceProgramado ?? '',
        x.estadoResumen.diasAtraso,
        x.entrega ?? '',
        veDinero ? x.presupuestoTotal : '',
        veDinero ? x.gastadoTotal : '',
        x.estadoResumen.motivos.join(' | '),
      ]),
    ])
  }

  const cargando =
    obras === undefined ||
    reportes === undefined ||
    etapas === undefined ||
    adicionales === undefined ||
    outbox === undefined

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold tracking-[2px] text-orange uppercase">
            {supervisa ? 'Tablero' : 'Mi trabajo'}
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-navy">
            Mis proyectos
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {obras && obras.length > 0 ? (
            <Badge variant="blue">
              {kpis.activas} activa{kpis.activas === 1 ? '' : 's'}
            </Badge>
          ) : null}
          {supervisa && obras && obras.length > 0 && (
            <Button variant="outline" className="h-9 px-3 text-xs" onClick={exportarExcel}>
              <Download className="size-4" aria-hidden="true" />
              Excel
            </Button>
          )}
          {supervisa && (
            <Button className="h-9 px-3 text-xs" onClick={() => setDialogoAbierto(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Nueva obra
            </Button>
          )}
        </div>
      </div>

      {!cargando && obras.length > 0 && (
        <>
          {reporta && <RecordatorioGuia descartable />}

          {/* Acción rápida de campo: Reportar hoy en 1 toque */}
          {(() => {
            const obrasActivas = obras.filter(
              (o) => o.estado !== 'entregada' && !o.entregado_a_conformidad,
            )
            if (!reporta || obrasActivas.length === 0) return null
            const obraElegidaId =
              obrasActivas.some((o) => o.id === obraReporteRapidoDefault)
                ? obraReporteRapidoDefault
                : obrasActivas[0].id
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-orange/30 bg-orange/5 p-3.5 shadow-2xs">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-navy">Reporte rápido de campo</p>
                  <p className="text-xs text-gray-600">
                    Dicta por voz con IA o sube fotos de avance en menos de 2 minutos.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {obrasActivas.length > 1 && (
                    <select
                      aria-label="Obra para reportar hoy"
                      value={obraElegidaId}
                      onChange={(e) => setObraReporteRapidoDefault(e.target.value)}
                      className="h-10 max-w-48 rounded-sm border border-orange/30 bg-white px-2.5 text-xs font-bold text-navy"
                    >
                      {obrasActivas.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.nombre}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    type="button"
                    onClick={() => setReporteRapidoObraId(obraElegidaId)}
                    className="h-10 gap-2 bg-orange px-4 text-xs font-extrabold text-white hover:brightness-95"
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    Reportar hoy
                  </Button>
                </div>
              </div>
            )
          })()}

          {/* KPIs ejecutivos multiobra */}
          {supervisa && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-md border border-gray-100 bg-white p-3.5 shadow-soft">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                <span>Obras activas</span>
                <Building2 className="size-4 text-navy" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-2xl font-black text-navy">{kpis.activas}</p>
              <p className="text-xs text-gray-500">{kpis.entregadas} entregada(s)</p>
            </div>

            <div className="rounded-md border border-gray-100 bg-white p-3.5 shadow-soft">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                <span>Avance promedio</span>
                <TrendingUp className="size-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-1.5 text-2xl font-black text-navy">{kpis.avancePromedio}%</p>
              <p className="text-xs text-gray-500">En obras activas</p>
            </div>

            <div className="rounded-md border border-gray-100 bg-white p-3.5 shadow-soft">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                <span>Requieren atención</span>
                {kpis.conRiesgo > 0 ? (
                  <AlertTriangle className="size-4 text-orange" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                )}
              </div>
              <p className={`mt-1.5 text-2xl font-black ${kpis.conRiesgo > 0 ? 'text-orange' : 'text-emerald-700'}`}>
                {kpis.conRiesgo}
              </p>
              <p className="text-xs text-gray-500">Atrasos, desvíos o pendientes</p>
            </div>

            {veDinero && <div className="rounded-md border border-gray-100 bg-white p-3.5 shadow-soft">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-500">
                <span>Cartera contratada</span>
                <DollarSign className="size-4 text-navy" aria-hidden="true" />
              </div>
              <p className="mt-1.5 truncate text-lg font-black text-navy">
                {formatearPresupuestoCOP(kpis.presupuestoTotal).formateado}
              </p>
              <p className="text-xs text-gray-500">
                {kpis.gastadoTotal > 0
                  ? `Gastado: ${formatearPresupuestoCOP(kpis.gastadoTotal).formateado}`
                  : kpis.totalAdsPendientes > 0
                    ? `${kpis.totalAdsPendientes} adicional(es) por aprobar`
                    : 'Incluye adicionales aprobados'}
              </p>
            </div>}
          </div>}

          {/* Filtros y búsqueda */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400" />
              <Input
                type="search"
                placeholder="Buscar obra, cliente o dirección..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="h-9 pl-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todas', label: `Todas (${obrasConMetricas.length})` },
                  { id: 'atencion', label: `Atención (${kpis.conRiesgo})` },
                  { id: 'al_dia', label: 'Al día' },
                  { id: 'entregadas', label: `Entregadas (${kpis.entregadas})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltro(tab.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                    filtro === tab.id
                      ? 'bg-navy text-white'
                      : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {cargando ? (
        <div className="grid gap-3" aria-busy="true" aria-live="polite">
          <div className="h-36 animate-pulse rounded-md bg-gray-100" />
          <div className="h-36 animate-pulse rounded-md bg-gray-100" />
        </div>
      ) : obras.length === 0 ? (
        supervisa ? (
          <OnboardingWizard onCrearPrimeraObra={() => setDialogoAbierto(true)} />
        ) : (
          <EmptyState title="Sin obras asignadas" description="Cuando tu empresa cree una obra la verás aquí." />
        )
      ) : obrasFiltradas.length === 0 ? (
        <EmptyState
          icon={<Search className="size-6" aria-hidden="true" />}
          title="Sin coincidencias"
          description="Prueba cambiando el filtro o el término de búsqueda."
        />
      ) : (
        <div className="grid gap-3">
          {obrasFiltradas.map(({ obra, presupuestoTotal, gastadoTotal, estadoResumen }) => (
            <ObraCard
              key={obra.id}
              obra={obra}
              avance={estadoResumen.avanceReal}
              pendientes={pendientesPorObra.get(obra.id) ?? 0}
              estadoResumen={estadoResumen}
              presupuestoTotal={veDinero ? presupuestoTotal : 0}
              gastadoTotal={veDinero ? gastadoTotal : 0}
              onReporteRapido={reporta ? setReporteRapidoObraId : undefined}
            />
          ))}
        </div>
      )}

      {reporteRapidoObraId && (
        <ReporteRapidoDialog
          open={!!reporteRapidoObraId}
          onClose={() => setReporteRapidoObraId(null)}
          obraId={reporteRapidoObraId}
          etapas={etapasPorObra.get(reporteRapidoObraId) ?? []}
        />
      )}

      <CrearObraDialog
        open={dialogoAbierto}
        onClose={() => setDialogoAbierto(false)}
        onCreated={(obra) => {
          setDialogoAbierto(false)
          void navigate({ to: '/obras/$id', params: { id: obra.id } })
        }}
      />
    </div>
  )
}
