import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ImagePlus, Mic, MicOff, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type BorradorAudio, type DiarioEntrada, type Etapa } from '@/lib/db'
import { comprimirFoto } from '@/lib/fotos'
import { estructurarReporteConGroq, transcribirAudioConGroq } from '@/lib/groq'
import { guardarReporte, sumarAvance } from '@/lib/reportes'
import { usePermisos } from '@/lib/rol'
import { syncOutbox } from '@/lib/sync'

interface ReporteRapidoDialogProps {
  open: boolean
  onClose: () => void
  obraId: string
  etapas: Etapa[]
}

/** Se monta de cero en cada apertura para no arrastrar el reporte anterior. */
export function ReporteRapidoDialog(props: ReporteRapidoDialogProps) {
  return props.open ? <Formulario {...props} /> : null
}

interface Fila {
  clave: string
  etapaId: string
  cantidad: string
}

const nuevaFila = (etapaId: string): Fila => ({ clave: crypto.randomUUID(), etapaId, cantidad: '' })

const CLIMAS = [
  ['soleado', 'Soleado'],
  ['nublado', 'Nublado'],
  ['lluvia', 'Lluvia'],
] as const

// Lo que salió bien no puede verse como una advertencia: la gente creía que había fallado.
const DICTADO_LISTO = 'Listo, tu dictado quedó anotado. Revisa fases y cantidades y toca Guardar.'
const DICTADO_SIN_FASE = 'Tu dictado quedó en la nota. Elige abajo la fase y la cantidad.'
const DICTADO_PENDIENTE = 'Grabación lista. Toca Guardar: se transcribe y se envía sola cuando haya señal.'

const claseSelect = 'h-12 w-full rounded-sm border border-gray-300 bg-white px-3 text-sm text-navy'

function Formulario({ onClose, obraId, etapas }: ReporteRapidoDialogProps) {
  const { supervisa } = usePermisos()
  const [filas, setFilas] = useState<Fila[]>(() => [nuevaFila('')])
  const [nota, setNota] = useState('')
  const [resumenCliente, setResumenCliente] = useState('')
  const [personal, setPersonal] = useState('')
  const [clima, setClima] = useState<NonNullable<DiarioEntrada['clima']> | ''>('')
  const [fotos, setFotos] = useState<{ id: string; url: string; blob: Blob }[]>([])
  const [grabando, setGrabando] = useState(false)
  const [segundos, setSegundos] = useState(0)
  const [procesando, setProcesando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [guardado, setGuardado] = useState<'listo' | 'voz' | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [audioPendiente, setAudioPendiente] = useState<BorradorAudio | null>(null)
  const grabadora = useRef<MediaRecorder | null>(null)
  const urls = useRef<string[]>([])

  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  useEffect(() => {
    void db.borradoresAudio.get(obraId).then((borrador) => {
      if (borrador) setAudioPendiente((actual) => actual ?? borrador)
    })
  }, [obraId])

  useEffect(() => {
    if (!grabando) return
    setSegundos(0)
    const reloj = window.setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => window.clearInterval(reloj)
  }, [grabando])

  // Si se cierra mientras graba, se suelta el micrófono.
  useEffect(
    () => () => {
      const actual = grabadora.current
      if (actual && actual.state !== 'inactive') {
        actual.onstop = null
        actual.stop()
        actual.stream.getTracks().forEach((t) => t.stop())
      }
    },
    [],
  )

  const avances = filas
    .map((f) => ({ etapaId: f.etapaId, cantidad: parseFloat(f.cantidad) || 0 }))
    .filter((a) => a.etapaId && a.cantidad > 0)
  const vacio = !avances.length && !nota.trim() && !fotos.length && !audioPendiente
  const hayCambios =
    grabando || !!avances.length || !!nota.trim() || !!fotos.length || !!personal || !!clima || filas.some((f) => f.etapaId || f.cantidad)

  /** Un toque fuera del formulario no puede borrar lo que ya se llenó. */
  function cerrar() {
    if (hayCambios && !confirm('¿Descartar este reporte? Lo que llenaste se pierde.')) return
    onClose()
  }

  async function alternarGrabacion() {
    if (grabando) {
      grabadora.current?.stop()
      setGrabando(false)
      return
    }
    if (audioPendiente && !confirm('Hay una grabación sin transcribir. ¿Reemplazarla?')) return
    setAviso(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const trozos: Blob[] = []
      grabadora.current = recorder
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) trozos.push(e.data)
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        void guardarYProcesar(new Blob(trozos, { type: recorder.mimeType || 'audio/webm' }))
      }
      recorder.start()
      setGrabando(true)
    } catch {
      setAviso('No se pudo usar el micrófono. Escribe el reporte.')
    }
  }

  /** La grabación queda en el teléfono antes de enviarla: sin señal no se pierde. */
  async function guardarYProcesar(audio: Blob) {
    const borrador = { obraId, audio, createdAt: new Date().toISOString() }
    setAudioPendiente(borrador)
    try {
      await db.borradoresAudio.put(borrador)
    } catch {
      // Sin espacio en el teléfono: queda en memoria mientras el formulario siga abierto.
    }
    await procesarAudio(audio)
  }

  async function borrarAudio() {
    setAudioPendiente(null)
    await db.borradoresAudio.delete(obraId)
  }

  function reintentarAudio() {
    if (!audioPendiente) return
    if ((avances.length || nota.trim()) && !confirm('El dictado reemplaza las cantidades y la nota que escribiste. ¿Continuar?')) {
      return
    }
    setAviso(null)
    void procesarAudio(audioPendiente.audio)
  }

  async function procesarAudio(audio: Blob) {
    setProcesando(true)
    let texto = ''
    try {
      texto = await transcribirAudioConGroq(audio)
      if (!texto.trim()) {
        setAviso('No se entendió la grabación. Quedó guardada en este teléfono: reinténtalo o escribe el reporte.')
        return
      }
      await borrarAudio()
      const datos = await estructurarReporteConGroq(
        texto,
        etapas.map(({ id, nombre, unidad_medida, cantidad_total, cantidad_acumulada }) => ({
          id,
          nombre,
          unidad_medida,
          cantidad_total,
          cantidad_acumulada,
        })),
      )
      if (datos.avances.length) {
        setFilas(
          datos.avances.map((a) => ({
            ...nuevaFila(a.etapa_id),
            cantidad: a.cantidad_reportada ? String(a.cantidad_reportada) : '',
          })),
        )
      }
      setNota([datos.nota_tecnica, datos.incidencia && `Novedad: ${datos.incidencia}`].filter(Boolean).join('\n'))
      setResumenCliente(datos.resumen_cliente)
      if (datos.personal_activo) setPersonal(String(datos.personal_activo))
      if (datos.clima) setClima(datos.clima)
      setAviso(datos.avances.length ? DICTADO_LISTO : DICTADO_SIN_FASE)
    } catch (err) {
      // Lo dictado no se pierde si solo falla la organización por IA.
      if (texto) {
        setNota(texto)
        setAviso(err instanceof Error ? err.message : 'No se pudo organizar el reporte. Revisa la nota.')
      } else {
        setAviso(DICTADO_PENDIENTE)
      }
    } finally {
      setProcesando(false)
    }
  }

  async function agregarFotos(e: React.ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    for (const archivo of archivos) {
      const blob = await comprimirFoto(archivo)
      const url = URL.createObjectURL(blob)
      urls.current.push(url)
      setFotos((prev) => [...prev, { id: crypto.randomUUID(), url, blob }])
    }
  }

  async function guardar() {
    const excedidas = avances.flatMap((a) => {
      const etapa = etapas.find((e) => e.id === a.etapaId)
      const total = (etapa?.cantidad_acumulada || 0) + a.cantidad
      return etapa && total > etapa.cantidad_total
        ? [`${etapa.nombre}: quedaría en ${total} de ${etapa.cantidad_total} ${etapa.unidad_medida}`]
        : []
    })
    if (excedidas.length && !confirm(`La cantidad supera la meta.\n\n${excedidas.join('\n')}\n\n¿Guardar así?`)) {
      return
    }

    setGuardando(true)
    try {
      const comun = { obraId, nota, clima: clima || null, personal: parseInt(personal, 10) || 0, fotos }
      if (audioPendiente) {
        await db.transaction('rw', db.reportesVoz, db.borradoresAudio, async () => {
          await db.reportesVoz.add({
            ...comun,
            id: crypto.randomUUID(),
            audio: audioPendiente.audio,
            createdAt: audioPendiente.createdAt,
            avances,
            fotos: fotos.map(({ id, blob }) => ({ id, blob })),
            intentos: 0,
            lastError: null,
          })
          await db.borradoresAudio.delete(obraId)
        })
      } else {
        await guardarReporte({ ...comun, avances, resumenCliente, aprobado: supervisa })
      }
      void syncOutbox()
      setGuardado(audioPendiente ? 'voz' : 'listo')
    } catch {
      setAviso('No se pudo guardar en el teléfono. Revisa el espacio disponible e intenta de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  if (guardado) {
    return (
      <Dialog open onClose={onClose} title="Guardado en el teléfono">
        <p className="text-sm text-gray-600">
          {guardado === 'voz'
            ? 'La grabación se transcribe y se envía cuando haya señal y la app esté abierta. Queda por revisar: no suma al avance hasta que se apruebe.'
            : `Se enviará solo cuando haya señal; el contador de arriba llega a cero cuando ya salió.${supervisa ? '' : ' Un ingeniero debe aprobarlo antes de que sume al avance.'}`}
        </p>
        <Button className="mt-4 w-full" onClick={onClose}>
          Listo
        </Button>
      </Dialog>
    )
  }

  return (
    <Dialog open onClose={cerrar} title="¿Qué se hizo hoy?" description="Dicta todo junto o llena los campos.">
      <div className="grid gap-4">
        <div className="rounded-md border border-orange/20 bg-orange/5 p-3 text-center">
          <button
            type="button"
            onClick={alternarGrabacion}
            disabled={procesando}
            aria-label={grabando ? 'Terminar grabación' : 'Grabar reporte'}
            className={`mx-auto flex size-16 items-center justify-center rounded-full text-white shadow-md disabled:bg-gray-300 ${
              grabando ? 'animate-pulse bg-red-600' : 'bg-orange'
            }`}
          >
            {grabando ? <MicOff className="size-7" /> : <Mic className="size-7" />}
          </button>
          <p className="mt-2 text-sm text-gray-700" aria-live="polite">
            {grabando
              ? `Grabando ${segundos}s. Toca para terminar.`
              : procesando
                ? 'Organizando el reporte…'
                : 'Ejemplo: “25 metros de pañete y 4 puntos eléctricos”.'}
          </p>
        </div>

        {aviso && (
          <Alert
            variant={aviso === DICTADO_LISTO ? 'success' : aviso === DICTADO_SIN_FASE || aviso === DICTADO_PENDIENTE ? 'info' : 'warning'}
            title={aviso}
          />
        )}

        {audioPendiente && !procesando && !grabando && (
          <div className="grid gap-2 rounded-sm border border-gray-200 bg-gray-50 p-3">
            <p className="text-sm font-bold text-navy">
              Grabación sin transcribir ({new Date(audioPendiente.createdAt).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })})
            </p>
            <p className="text-xs text-gray-600">Si tocas Guardar, se envía con el reporte y se transcribe sola.</p>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => void borrarAudio()}>
                Borrar
              </Button>
              <Button className="flex-1" onClick={reintentarAudio}>
                Reintentar
              </Button>
            </div>
          </div>
        )}

        <div className="grid gap-2">
          <span className="text-xs font-bold text-gray-700">Avance por fase</span>
          {filas.map((fila) => {
            const etapa = etapas.find((e) => e.id === fila.etapaId)
            const cantidad = parseFloat(fila.cantidad) || 0
            const cambiar = (cambios: Partial<Fila>) =>
              setFilas((prev) => prev.map((f) => (f.clave === fila.clave ? { ...f, ...cambios } : f)))
            return (
              <div key={fila.clave} className="grid gap-2 rounded-sm border border-gray-200 bg-gray-50 p-2">
                <div className="flex gap-2">
                  <select
                    aria-label="Fase"
                    value={fila.etapaId}
                    onChange={(e) => cambiar({ etapaId: e.target.value })}
                    className={claseSelect}
                  >
                    <option value="">Elige la fase…</option>
                    {etapas.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre}
                      </option>
                    ))}
                  </select>
                  {filas.length > 1 && (
                    <button
                      type="button"
                      aria-label="Quitar fase"
                      onClick={() => setFilas((prev) => prev.filter((f) => f.clave !== fila.clave))}
                      className="grid size-12 shrink-0 place-items-center text-gray-500"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    aria-label="Cantidad ejecutada"
                    placeholder={etapa ? `Cantidad en ${etapa.unidad_medida}` : 'Cantidad'}
                    value={fila.cantidad}
                    onChange={(e) => cambiar({ cantidad: e.target.value })}
                  />
                  {etapa && (
                    <p
                      className={`shrink-0 text-right text-xs ${
                        (etapa.cantidad_acumulada || 0) + cantidad > etapa.cantidad_total
                          ? 'font-bold text-danger'
                          : 'text-gray-600'
                      }`}
                    >
                      Meta {etapa.cantidad_total} {etapa.unidad_medida}
                      <br />
                      Quedaría en {sumarAvance(etapa, cantidad).porcentaje}%
                    </p>
                  )}
                </div>
              </div>
            )
          })}
          <Button variant="ghost" onClick={() => setFilas((prev) => [...prev, nuevaFila('')])}>
            <Plus className="size-4" /> Otra fase
          </Button>
        </div>

        <div>
          <span className="text-xs font-bold text-gray-700">Fotos</span>
          <div className="mt-1 flex flex-wrap gap-2">
            {fotos.map((foto, i) => (
              <div key={foto.id} className="relative size-20 overflow-hidden rounded-sm border">
                <img src={foto.url} alt={`Foto ${i + 1}`} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`Quitar foto ${i + 1}`}
                  onClick={() => setFotos((prev) => prev.filter((f) => f.id !== foto.id))}
                  className="absolute top-0 right-0 bg-black/60 p-1 text-white"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
            {[
              { texto: 'Cámara', Icono: Camera, camara: true },
              { texto: 'Galería', Icono: ImagePlus, camara: false },
            ].map(({ texto, Icono, camara }) => (
              <label
                key={texto}
                className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-sm border-2 border-dashed border-gray-300 bg-gray-50 text-xs font-bold text-gray-600"
              >
                <Icono className="size-6" />
                {texto}
                <input
                  type="file"
                  accept="image/*"
                  capture={camara ? 'environment' : undefined}
                  multiple={!camara}
                  className="sr-only"
                  onChange={agregarFotos}
                />
              </label>
            ))}
          </div>
        </div>

        <Field label="Nota de obra" htmlFor="rep-nota">
          <textarea
            id="rep-nota"
            rows={3}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Qué se hizo, problemas, pendientes…"
            className="w-full rounded-sm border border-gray-300 p-2 text-base text-gray-800"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Clima" htmlFor="rep-clima">
            <select id="rep-clima" value={clima} onChange={(e) => setClima(e.target.value as typeof clima)} className={claseSelect}>
              <option value="">Sin indicar</option>
              {CLIMAS.map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Personas en obra" htmlFor="rep-personal">
            <Input
              id="rep-personal"
              type="number"
              inputMode="numeric"
              min="0"
              value={personal}
              onChange={(e) => setPersonal(e.target.value)}
            />
          </Field>
        </div>

        {resumenCliente && (
          <Field label="Texto para el cliente" htmlFor="rep-resumen" hint="Lo redactó la IA. Corrígelo si hace falta.">
            <div className="flex gap-2">
              <Sparkles className="mt-2 size-4 shrink-0 text-orange" />
              <textarea
                id="rep-resumen"
                rows={3}
                value={resumenCliente}
                onChange={(e) => setResumenCliente(e.target.value)}
                className="w-full rounded-sm border border-gray-300 p-2 text-sm text-gray-800"
              />
            </div>
          </Field>
        )}

        <div className="flex gap-2">
          <Button variant="outline" className="w-1/3" onClick={cerrar}>
            Cancelar
          </Button>
          <Button className="w-2/3" disabled={vacio || guardando || grabando || procesando} onClick={guardar}>
            <Check className="size-4" /> {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
