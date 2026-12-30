import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { activarRecordatorios, estadoRecordatorios, type EstadoRecordatorios } from '@/lib/push'

const CLAVE_CERRADA = 'avanx_guia_recordatorio'

const Pasos = ({ pasos }: { pasos: string[] }) => (
  <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
    {pasos.map((paso) => (
      <li key={paso}>{paso}</li>
    ))}
  </ol>
)

/**
 * Explica cómo trabajar sin señal y activa el recordatorio. Con `descartable`
 * (tablero) desaparece al cerrarla o al quedar activada.
 */
export function RecordatorioGuia({ descartable = false }: { descartable?: boolean }) {
  const [estado, setEstado] = useState<EstadoRecordatorios | null>(null)
  const [cerrada, setCerrada] = useState(() => descartable && localStorage.getItem(CLAVE_CERRADA) === '1')
  const [activando, setActivando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [recienActivada, setRecienActivada] = useState(false)

  useEffect(() => {
    void estadoRecordatorios().then(setEstado)
  }, [])

  if (cerrada || !estado || estado === 'no-disponible') return null
  if (descartable && estado === 'activo' && !recienActivada) return null

  async function activar() {
    setError(null)
    setActivando(true)
    try {
      await activarRecordatorios()
      const nuevo = await estadoRecordatorios()
      setEstado(nuevo)
      setRecienActivada(nuevo === 'activo')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron activar.')
    } finally {
      setActivando(false)
    }
  }

  function cerrar() {
    localStorage.setItem(CLAVE_CERRADA, '1')
    setCerrada(true)
  }

  return (
    <Card className="grid gap-3 border-orange/30 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <CardTitle className="flex items-center gap-2 text-base font-bold text-navy">
          <BellRing className="size-4 text-orange" aria-hidden="true" /> Que no se te quede un reporte
        </CardTitle>
        {descartable && (
          <button type="button" onClick={cerrar} aria-label="Cerrar guía" className="-m-2 p-2 text-gray-500">
            <X className="size-5" />
          </button>
        )}
      </div>

      <Pasos
        pasos={[
          'Sin señal, graba o escribe tu reporte y toca Guardar.',
          'Cuando vuelva la señal, abre Avanxapp: se envía solo.',
          'A las 5 p. m. (lunes a sábado) te avisamos si hoy no ha llegado ninguno.',
        ]}
      />

      {estado === 'instalar-ios' && (
        <div className="grid gap-2 rounded-sm bg-gray-50 p-3">
          <p className="text-sm font-bold text-navy">En iPhone, primero instala la app:</p>
          <Pasos
            pasos={[
              'Si tienes algo pendiente por enviar, envíalo antes.',
              'En Safari toca el botón Compartir.',
              'Elige "Agregar a pantalla de inicio".',
              'Abre Avanxapp desde su ícono, entra con tu cuenta y activa los recordatorios allí.',
            ]}
          />
        </div>
      )}

      {estado === 'inactivo' && (
        <>
          <Button onClick={() => void activar()} disabled={activando}>
            {activando ? 'Activando…' : 'Activar recordatorios'}
          </Button>
          <p className="text-xs text-gray-600">El teléfono te pedirá permiso: toca Permitir.</p>
        </>
      )}

      {estado === 'bloqueado' && (
        <Alert
          variant="warning"
          title="Las notificaciones están bloqueadas. Actívalas en los ajustes del teléfono para Avanxapp (o para este sitio en el navegador) y vuelve a abrir la app."
        />
      )}

      {estado === 'activo' && <Alert variant="success" title="Recordatorios activados en este teléfono." />}
      {error && <Alert variant="warning" title={error} />}
    </Card>
  )
}
