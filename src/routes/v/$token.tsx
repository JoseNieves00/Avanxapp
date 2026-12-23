import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Building2, CheckCircle2 } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import {
  calcularAvance,
  fechaEntregaAjustada,
  formatearDia,
  formatearFecha,
  formatearPresupuestoCOP,
} from '@/lib/obras'
import {
  aceptarConformidadPortal,
  fetchOwnerView,
  responderAdicionalPortal,
  type PortalAdicional,
  type PortalViewData,
} from '@/lib/portal'
import { isSupabaseConfigured } from '@/lib/supabase'

const VisualViewer = lazy(() =>
  import('@/components/viewer/visual-viewer').then((m) => ({ default: m.VisualViewer })),
)

export const Route = createFileRoute('/v/$token')({
  component: VistaDuenoPage,
})

function Aviso({ titulo, texto, children }: { titulo: string; texto: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-4 py-8 text-center">
      <Building2 className="mx-auto size-12 text-gray-300" />
      <h1 className="mt-3 text-lg font-bold text-navy">{titulo}</h1>
      <p className="mt-1 text-sm text-gray-500">{texto}</p>
      {children}
    </div>
  )
}

function VistaDuenoPage() {
  const { token } = Route.useParams()
  const [datos, setDatos] = useState<PortalViewData | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    if (!isSupabaseConfigured) return
    setError(null)
    try {
      setDatos(await fetchOwnerView(token))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el proyecto.')
    }
  }, [token])

  useEffect(() => {
    void cargar()
  }, [cargar])

  if (!isSupabaseConfigured) {
    return <Aviso titulo="Portal no disponible" texto="Esta instalación aún no está conectada a un servidor." />
  }
  if (error) {
    return (
      <Aviso titulo="No se pudo abrir" texto={`${error} Revisa tu conexión.`}>
        <Button className="mx-auto mt-4" onClick={() => void cargar()}>
          Reintentar
        </Button>
      </Aviso>
    )
  }
  if (datos === undefined) return <Aviso titulo="Cargando tu proyecto…" texto="Un momento." />
  if (datos === null) return <Aviso titulo="Proyecto no encontrado" texto="El enlace ya no es válido. Pide uno nuevo." />

  return <Portal token={token} datos={datos} onCambio={setDatos} />
}

function Portal({
  token,
  datos,
  onCambio,
}: {
  token: string
  datos: PortalViewData
  onCambio: (datos: PortalViewData) => void
}) {
  const { empresa, obra, etapas, reportes, adicionales, fotos, presupuesto } = datos
  const avance = calcularAvance(etapas as Parameters<typeof calcularAvance>[0])
  const pendientes = adicionales.filter((a) => a.estado === 'pendiente')
  const respondidos = adicionales.filter((a) => a.estado !== 'pendiente')
  const aprobados = adicionales.filter((a) => a.estado === 'aprobado')
  const diasExtra = aprobados.reduce((s, a) => s + (Number(a.tiempo_adicional_dias) || 0), 0)
  const entrega = fechaEntregaAjustada(obra.fecha_fin_estimada, adicionales)
  const total = (presupuesto ?? 0) + aprobados.reduce((s, a) => s + (Number(a.costo_adicional) || 0), 0)
  const nombreFase = new Map(etapas.map((e) => [e.id, e.nombre]))
  const faseDeReporte = new Map(reportes.map((r) => [r.id, r.etapa_id ? nombreFase.get(r.etapa_id) : undefined]))
  const siguiente =
    etapas.find((e) => e.porcentaje > 0 && e.porcentaje < 100) ?? etapas.find((e) => e.porcentaje === 0)

  return (
    <div className="min-h-dvh bg-slate-50 pb-12 antialiased">
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {empresa.logo_url && <img src={empresa.logo_url} alt="" className="h-8 max-w-36 object-contain" />}
            <span className="truncate text-sm font-extrabold text-navy">{empresa.nombre}</span>
          </div>
          <Badge variant={obra.entregado_a_conformidad ? 'blue' : 'green'}>
            {obra.entregado_a_conformidad ? 'Entregado' : obra.estado === 'pausada' ? 'En pausa' : 'En curso'}
          </Badge>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 pt-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-navy">{obra.nombre}</h1>
          {obra.direccion && <p className="text-sm text-gray-500">{obra.direccion}</p>}
        </div>

        {fotos.length > 0 && (
          <Card>
            <CardTitle className="text-base text-navy">Fotos recientes</CardTitle>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {fotos.slice(0, 6).map((f) => (
                <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="block">
                  <img src={f.url} alt="Foto de la obra" className="h-32 w-full rounded-md border object-cover" />
                  <span className="mt-1 block text-xs text-gray-500">
                    {formatearDia(f.captured_at)}
                    {faseDeReporte.get(f.entrada_id) ? ` · ${faseDeReporte.get(f.entrada_id)}` : ''}
                  </span>
                </a>
              ))}
            </div>
          </Card>
        )}

        <Card className="space-y-3">
          <div>
            <h2 className="text-xs font-bold tracking-wide text-gray-500 uppercase">Lo que se hizo</h2>
            <p className="text-sm text-gray-800">{reportes[0]?.texto || 'Todavía no hay reportes publicados.'}</p>
          </div>
          <div>
            <h2 className="text-xs font-bold tracking-wide text-gray-500 uppercase">Lo que sigue</h2>
            <p className="text-sm text-gray-800">{siguiente?.nombre ?? 'No quedan fases por ejecutar.'}</p>
          </div>
          <div>
            <h2 className="text-xs font-bold tracking-wide text-gray-500 uppercase">Lo que necesitamos de ti</h2>
            <p className={`text-sm ${pendientes.length ? 'font-bold text-orange' : 'text-gray-800'}`}>
              {pendientes.length
                ? `Responder ${pendientes.length} trabajo${pendientes.length === 1 ? '' : 's'} adicional${pendientes.length === 1 ? '' : 'es'}.`
                : 'Nada por ahora.'}
            </p>
          </div>
        </Card>

        {pendientes.map((a) => (
          <AdicionalPendiente
            key={a.id}
            token={token}
            adicional={a}
            nombreSugerido={obra.cliente_nombre}
            onRespondido={(actualizado) =>
              onCambio({
                ...datos,
                adicionales: adicionales.map((x) => (x.id === actualizado.id ? { ...x, ...actualizado } : x)),
              })
            }
          />
        ))}

        <Card>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base text-navy">Avance general</CardTitle>
            <span className="text-3xl font-black text-orange">{avance}%</span>
          </div>
          <Progress value={avance} className="mt-2 h-3" />
          {entrega && !obra.entregado_a_conformidad && (
            <p className="mt-3 text-sm text-gray-700">
              Entrega estimada: <strong>{formatearDia(entrega)}</strong>
              {diasExtra > 0 && obra.fecha_fin_estimada && (
                <span className="block text-xs text-gray-500">
                  Antes era {formatearDia(obra.fecha_fin_estimada)}. Se corrió {diasExtra} día
                  {diasExtra === 1 ? '' : 's'} por los adicionales autorizados.
                </span>
              )}
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {etapas.map((e) => (
              <li key={e.id}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="font-semibold text-navy">{e.nombre}</span>
                  <span className="shrink-0 text-gray-600">
                    {e.porcentaje >= 100 ? 'Terminada' : e.porcentaje > 0 ? `${e.porcentaje}%` : 'Por iniciar'}
                  </span>
                </div>
                <Progress value={e.porcentaje} className="mt-1 h-2" />
                {e.cantidad_total !== null && (
                  <p className="mt-1 text-xs text-gray-500">
                    {e.cantidad_acumulada ?? 0} de {e.cantidad_total} {e.unidad_medida}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>

        {(presupuesto !== null && total > 0) || respondidos.length > 0 ? (
          <Card>
            <CardTitle className="text-base text-navy">
              {presupuesto !== null ? 'Valor y adicionales' : 'Adicionales'}
            </CardTitle>
            {presupuesto !== null && total > 0 && (
              <p className="mt-2 text-sm text-gray-700">
                Contrato {formatearPresupuestoCOP(presupuesto).formateado} · Total con adicionales autorizados{' '}
                <strong>{formatearPresupuestoCOP(total).formateado}</strong>
              </p>
            )}
            <ul className="mt-2 divide-y divide-gray-100">
              {respondidos.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 py-2 text-sm">
                  <div>
                    <p className="font-semibold text-navy">{a.titulo}</p>
                    <p className="text-xs text-gray-500">
                      {a.estado === 'aprobado' ? 'Autorizado' : 'Rechazado'}
                      {a.aprobado_por_nombre ? ` por ${a.aprobado_por_nombre}` : ''}
                      {a.aprobado_at ? ` el ${formatearDia(a.aprobado_at)}` : ''}
                    </p>
                  </div>
                  {a.costo_adicional !== null && (
                    <span className={a.estado === 'aprobado' ? 'font-bold text-navy' : 'text-gray-400 line-through'}>
                      {formatearPresupuestoCOP(a.costo_adicional).formateado}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {reportes.length > 0 && (
          <Card>
            <CardTitle className="text-base text-navy">Historial de la obra</CardTitle>
            <ul className="mt-2 space-y-2">
              {reportes.slice(0, 10).map((r) => (
                <li key={r.id} className="rounded-md border-l-4 border-navy bg-gray-50 p-3">
                  <p className="text-xs font-bold text-gray-500">
                    {formatearFecha(r.captured_at)}
                    {faseDeReporte.get(r.id) ? ` · ${faseDeReporte.get(r.id)}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-gray-800">{r.texto}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {obra.modelo_visual_tipo !== 'ninguno' && obra.modelo_visual_url && (
          <Card className="overflow-hidden p-0">
            <Suspense fallback={<div className="h-64 animate-pulse bg-gray-100" />}>
              <VisualViewer tipo={obra.modelo_visual_tipo} url={obra.modelo_visual_url} titulo={`Diseño: ${obra.nombre}`} />
            </Suspense>
          </Card>
        )}

        <Entrega
          token={token}
          datos={datos}
          puedeFirmar={avance >= 100 && pendientes.length === 0}
          onFirmada={(cambios) => onCambio({ ...datos, obra: { ...obra, ...cambios } })}
        />

        <footer className="pt-4 text-center">
          <p className="text-sm text-gray-500">¿Preguntas? Escríbele al equipo de {empresa.nombre}.</p>
          <div className="mt-3 flex justify-center">
            <Logo className="text-xs text-gray-300 opacity-60" />
          </div>
        </footer>
      </main>
    </div>
  )
}

/** Autorizar pide confirmación con nombre: un toque accidental no compromete dinero. */
function AdicionalPendiente({
  token,
  adicional,
  nombreSugerido,
  onRespondido,
}: {
  token: string
  adicional: PortalAdicional
  nombreSugerido: string
  onRespondido: (a: PortalAdicional) => void
}) {
  const [decision, setDecision] = useState<'aprobado' | 'rechazado' | null>(null)
  const [nombre, setNombre] = useState(nombreSugerido)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valor = formatearPresupuestoCOP(adicional.costo_adicional ?? 0).formateado
  const dias = adicional.tiempo_adicional_dias

  async function confirmar() {
    if (!decision) return
    setEnviando(true)
    setError(null)
    try {
      onRespondido(await responderAdicionalPortal({ token, adicionalId: adicional.id, decision, actorNombre: nombre.trim() }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar tu respuesta.')
      setEnviando(false)
    }
  }

  return (
    <Card className="border-2 border-orange bg-orange/5">
      <CardTitle className="text-base text-navy">{adicional.titulo}</CardTitle>
      {adicional.descripcion && <p className="mt-1 text-sm text-gray-600">{adicional.descripcion}</p>}
      <p className="mt-2 text-lg font-black text-navy">
        {valor}
        {dias > 0 && <span className="text-sm font-semibold text-gray-600"> · +{dias} días</span>}
      </p>
      {error && <Alert variant="danger" title={error} />}
      {decision === null ? (
        <div className="mt-3 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setDecision('rechazado')}>
            Rechazar
          </Button>
          <Button className="flex-1" onClick={() => setDecision('aprobado')}>
            Autorizar
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3 border-t border-orange/30 pt-3">
          <p className="text-sm text-gray-800">
            {decision === 'aprobado'
              ? `Vas a autorizar este trabajo por ${valor}${dias > 0 ? ` y ${dias} días más` : ''}.`
              : 'Vas a rechazar este trabajo.'}{' '}
            Queda registrado con tu nombre, fecha y hora, y no se puede cambiar.
          </p>
          <Field label="Tu nombre completo" htmlFor={`nombre-${adicional.id}`}>
            <Input id={`nombre-${adicional.id}`} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" disabled={enviando} onClick={() => setDecision(null)}>
              Volver
            </Button>
            <Button className="flex-1" disabled={enviando || nombre.trim().length < 3} onClick={confirmar}>
              {enviando ? 'Enviando…' : decision === 'aprobado' ? 'Confirmar autorización' : 'Confirmar rechazo'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

function Entrega({
  token,
  datos,
  puedeFirmar,
  onFirmada,
}: {
  token: string
  datos: PortalViewData
  puedeFirmar: boolean
  onFirmada: (cambios: Partial<PortalViewData['obra']>) => void
}) {
  const { obra } = datos
  const [abierto, setAbierto] = useState(false)
  const [nombre, setNombre] = useState(obra.cliente_nombre)
  const [notas, setNotas] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (obra.entregado_a_conformidad) {
    return (
      <Card className="border-emerald-500 bg-emerald-50">
        <CardTitle className="flex items-center gap-2 text-base text-emerald-950">
          <CheckCircle2 className="size-5 text-emerald-600" /> Obra recibida a conformidad
        </CardTitle>
        <p className="mt-1 text-sm text-emerald-900">
          Firmada por {obra.entregado_cliente_nombre}
          {obra.entregado_at ? ` el ${formatearDia(obra.entregado_at)}` : ''}.
        </p>
        {obra.entregado_notas && <p className="mt-1 text-xs text-emerald-900">Nota: {obra.entregado_notas}</p>}
      </Card>
    )
  }
  if (!puedeFirmar) return null

  async function firmar() {
    setEnviando(true)
    setError(null)
    try {
      onFirmada(
        await aceptarConformidadPortal({ token, actorNombre: nombre.trim(), notas: notas.trim() || undefined }),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la conformidad.')
      setEnviando(false)
    }
  }

  return (
    <Card>
      <CardTitle className="text-base text-navy">La obra está al 100%</CardTitle>
      {!abierto ? (
        <Button className="mt-3 w-full" onClick={() => setAbierto(true)}>
          Recibir la obra
        </Button>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm text-gray-700">
            Al confirmar declaras que recibiste la obra a satisfacción. Queda registrado y no se puede deshacer.
          </p>
          {error && <Alert variant="danger" title={error} />}
          <Field label="Tu nombre completo" htmlFor="conf-nombre">
            <Input id="conf-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </Field>
          <Field label="Observaciones (opcional)" htmlFor="conf-notas">
            <Input id="conf-notas" value={notas} onChange={(e) => setNotas(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" disabled={enviando} onClick={() => setAbierto(false)}>
              Volver
            </Button>
            <Button className="flex-1" disabled={enviando || nombre.trim().length < 3} onClick={firmar}>
              {enviando ? 'Registrando…' : 'Confirmar entrega'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
