import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import type { Etapa, Obra } from '@/lib/db'
import {
  actualizarObra,
  agregarConPeso,
  guardarFases,
  normalizarTelefono,
  redondear,
  repartirPesos,
  type FaseEditada,
} from '@/lib/obras'
import { generarEnlacePortal } from '@/lib/portal'
import { syncOutbox } from '@/lib/sync'

const claseSelect = 'h-12 w-full rounded-sm border border-gray-300 bg-white px-3 text-sm text-navy'
const UNIDADES_FASE = ['m2', 'm3', 'ml', 'und', 'pto', 'kg', 'gl']

export function EditarObraDialog({ obra, etapas, onClose }: { obra: Obra; etapas: Etapa[]; onClose: () => void }) {
  const [nombre, setNombre] = useState(obra.nombre)
  const [cliente, setCliente] = useState(obra.cliente_nombre)
  const [telefono, setTelefono] = useState(obra.cliente_telefono ?? '')
  const [direccion, setDireccion] = useState(obra.direccion ?? '')
  const [presupuesto, setPresupuesto] = useState(String(obra.presupuesto_estimado || ''))
  const [inicio, setInicio] = useState(obra.fecha_inicio ?? '')
  const [fin, setFin] = useState(obra.fecha_fin_estimada ?? '')
  const [estado, setEstado] = useState(obra.estado)
  const [verCantidades, setVerCantidades] = useState(obra.modulos_activos?.portal_cantidades !== false)
  const [verDinero, setVerDinero] = useState(obra.modulos_activos?.portal_dinero !== false)
  const [fases, setFases] = useState<(FaseEditada & { clave: string })[]>(() =>
    etapas.map((e) => ({
      clave: e.id,
      id: e.id,
      nombre: e.nombre,
      peso: Number(e.peso),
      cantidad_total: Number(e.cantidad_total),
      unidad_medida: e.unidad_medida,
    })),
  )
  const [error, setError] = useState<string | null>(null)
  const [avisoEnlace, setAvisoEnlace] = useState<string | null>(null)

  async function anularEnlace() {
    if (!confirm('El enlace que ya compartiste dejará de funcionar. ¿Crear uno nuevo?')) return
    setError(null)
    try {
      await generarEnlacePortal(obra.id, { rotar: true })
      setAvisoEnlace('Enlace anterior anulado. Comparte el nuevo con «Portal Cliente».')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo anular el enlace.')
    }
  }

  const totalPeso = redondear(fases.reduce((s, f) => s + (Number(f.peso) || 0), 0), 2)

  function cambiarFase(clave: string, cambios: Partial<FaseEditada>) {
    setFases((prev) => prev.map((f) => (f.clave === clave ? { ...f, ...cambios } : f)))
  }

  async function guardar() {
    setError(null)
    if (nombre.trim().length < 2) return setError('Escribe un nombre de al menos 2 caracteres.')
    const tel = telefono.trim() ? normalizarTelefono(telefono) : null
    if (telefono.trim() && !tel) return setError('Escribe un teléfono colombiano válido (10 dígitos).')
    if (inicio && fin && fin < inicio) return setError('La entrega no puede ser antes del inicio.')
    try {
      await guardarFases(obra.id, fases)
      await actualizarObra(obra.id, {
        nombre: nombre.trim(),
        cliente_nombre: cliente.trim() || 'Cliente General',
        cliente_telefono: tel,
        direccion: direccion.trim(),
        presupuesto_estimado: Math.max(0, parseFloat(presupuesto) || 0),
        fecha_inicio: inicio || null,
        fecha_fin_estimada: fin || null,
        estado,
        modulos_activos: { ...obra.modulos_activos, portal_cantidades: verCantidades, portal_dinero: verDinero },
      })
      void syncOutbox()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    }
  }

  return (
    <Dialog open onClose={onClose} title="Corregir obra">
      <div className="grid gap-3">
        <Field label="Nombre" htmlFor="ed-nombre">
          <Input id="ed-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cliente" htmlFor="ed-cliente">
            <Input id="ed-cliente" value={cliente} onChange={(e) => setCliente(e.target.value)} />
          </Field>
          <Field label="WhatsApp" htmlFor="ed-tel">
            <Input id="ed-tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          </Field>
        </div>
        <Field label="Dirección" htmlFor="ed-dir">
          <Input id="ed-dir" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Presupuesto (COP)" htmlFor="ed-pres">
            <Input id="ed-pres" type="number" min="0" value={presupuesto} onChange={(e) => setPresupuesto(e.target.value)} />
          </Field>
          <Field label="Estado" htmlFor="ed-estado">
            <select id="ed-estado" value={estado} onChange={(e) => setEstado(e.target.value as Obra['estado'])} className={claseSelect}>
              <option value="activa">Activa</option>
              <option value="pausada">Pausada</option>
              <option value="entregada">Entregada</option>
              <option value="archivada">Archivada</option>
            </select>
          </Field>
          <Field label="Inicio" htmlFor="ed-ini">
            <Input id="ed-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </Field>
          <Field label="Entrega pactada" htmlFor="ed-fin">
            <Input id="ed-fin" type="date" value={fin} onChange={(e) => setFin(e.target.value)} />
          </Field>
        </div>

        <fieldset className="grid gap-2 rounded-sm border border-gray-200 p-3">
          <legend className="px-1 text-xs font-bold text-gray-700">El cliente ve en su portal</legend>
          {[
            ['Cantidades ejecutadas', verCantidades, setVerCantidades] as const,
            ['Valores en pesos (lo que debe autorizar siempre se muestra)', verDinero, setVerDinero] as const,
          ].map(([texto, valor, cambiar]) => (
            <label key={texto} className="flex items-center gap-2 text-sm text-navy">
              <input type="checkbox" checked={valor} onChange={(e) => cambiar(e.target.checked)} className="size-5" />
              {texto}
            </label>
          ))}
          <Button variant="ghost" onClick={anularEnlace}>
            Anular el enlace del cliente y crear otro
          </Button>
          {avisoEnlace && <p className="text-xs text-gray-600">{avisoEnlace}</p>}
        </fieldset>

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-700">Fases</span>
            <span className={`text-xs font-bold ${Math.abs(totalPeso - 100) > 0.01 ? 'text-danger' : 'text-gray-600'}`}>
              Pesos: {totalPeso}%
            </span>
          </div>
          {fases.map((fase) => (
            <div key={fase.clave} className="grid gap-2 rounded-sm border border-gray-200 bg-gray-50 p-2">
              <div className="flex gap-2">
                <Input aria-label="Nombre de la fase" value={fase.nombre} onChange={(e) => cambiarFase(fase.clave, { nombre: e.target.value })} />
                <button
                  type="button"
                  aria-label={`Quitar ${fase.nombre}`}
                  onClick={() => setFases((prev) => repartirPesos(prev.filter((f) => f.clave !== fase.clave)))}
                  className="grid size-12 shrink-0 place-items-center text-gray-500"
                >
                  <Trash2 className="size-5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input aria-label="Meta" type="number" min="0" value={fase.cantidad_total || ''} onChange={(e) => cambiarFase(fase.clave, { cantidad_total: parseFloat(e.target.value) || 0 })} />
                <select aria-label="Unidad" value={fase.unidad_medida} onChange={(e) => cambiarFase(fase.clave, { unidad_medida: e.target.value })} className={claseSelect}>
                  {[...new Set([...UNIDADES_FASE, fase.unidad_medida])].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <Input aria-label="Peso en porcentaje" type="number" min="0" value={fase.peso || ''} onChange={(e) => cambiarFase(fase.clave, { peso: parseFloat(e.target.value) || 0 })} />
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              onClick={() =>
                setFases((prev) =>
                  agregarConPeso(prev, { clave: crypto.randomUUID(), id: null, nombre: '', peso: 0, cantidad_total: 1, unidad_medida: 'und' }),
                )
              }
            >
              <Plus className="size-4" /> Agregar fase
            </Button>
            <Button variant="ghost" onClick={() => setFases(repartirPesos)}>
              Ajustar pesos a 100%
            </Button>
          </div>
        </div>

        {error && <Alert variant="danger" title={error} />}
        <Button onClick={guardar}>Guardar cambios</Button>
      </div>
    </Dialog>
  )
}
