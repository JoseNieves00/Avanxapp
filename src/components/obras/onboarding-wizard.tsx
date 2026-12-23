import { useEffect, useState } from 'react'
import { Building2, CheckCircle2, Plus, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { actualizarOrganizacionServidor, cargarCuentaEmpresa, invitarMiembroEquipo } from '@/lib/equipo'
import { isSupabaseConfigured } from '@/lib/supabase'

interface OnboardingWizardProps {
  onCrearPrimeraObra: () => void
}

export function OnboardingWizard({ onCrearPrimeraObra }: OnboardingWizardProps) {
  const [paso, setPaso] = useState<1 | 2 | 3>(1)
  const [orgId, setOrgId] = useState<string | null>(null)
  const [empresaNombre, setEmpresaNombre] = useState(
    () => localStorage.getItem('avanx_empresa_nombre') || 'Mi Constructora',
  )
  const [guardandoEmpresa, setGuardandoEmpresa] = useState(false)

  const [residenteNombre, setResidenteNombre] = useState('')
  const [residenteContacto, setResidenteContacto] = useState('')
  const [invitando, setInvitando] = useState(false)
  const [claveTemp, setClaveTemp] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    void cargarCuentaEmpresa().then((data) => {
      if (data) {
        setOrgId(data.organizacion.id)
        setEmpresaNombre(data.organizacion.nombre)
      }
    })
  }, [])

  async function handleGuardarEmpresa() {
    setError(null)
    if (!empresaNombre.trim()) {
      setError('Escribe el nombre de tu empresa.')
      return
    }
    setGuardandoEmpresa(true)
    try {
      if (isSupabaseConfigured && orgId) {
        await actualizarOrganizacionServidor(orgId, { nombre: empresaNombre.trim() })
      }
      localStorage.setItem('avanx_empresa_nombre', empresaNombre.trim())
      setPaso(2)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la empresa.')
    } finally {
      setGuardandoEmpresa(false)
    }
  }

  async function handleInvitarResidente() {
    setError(null)
    if (!residenteNombre.trim() || !residenteContacto.trim()) {
      setError('Escribe nombre y teléfono o correo del residente.')
      return
    }
    if (!isSupabaseConfigured || !orgId) {
      setPaso(3)
      return
    }
    setInvitando(true)
    try {
      const res = await invitarMiembroEquipo({
        organizacionId: orgId,
        nombre: residenteNombre.trim(),
        identifier: residenteContacto.trim(),
        rol: 'ingeniero',
      })
      if (res.temp_password) {
        setClaveTemp(res.temp_password)
      } else {
        setPaso(3)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo invitar al residente.')
    } finally {
      setInvitando(false)
    }
  }

  return (
    <div className="rounded-md border border-gray-200 bg-white p-5 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <p className="text-xs font-extrabold tracking-wider text-orange uppercase">
            Inicio guiado · 10 minutos
          </p>
          <h2 className="text-lg font-black text-navy">Configura Avanxapp para tu primera obra</h2>
        </div>
        <div className="flex gap-1.5 text-xs font-bold">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`rounded-full px-2.5 py-0.5 ${
                paso === n
                  ? 'bg-navy text-white'
                  : paso > n
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-gray-100 text-gray-500'
              }`}
            >
              Paso {n}
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {paso === 1 && (
        <div className="grid gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-navy">
            <Building2 className="size-4 text-orange" />
            1. Nombre de tu empresa o estudio
          </div>
          <Field label="Nombre visible en el portal del cliente" htmlFor="onb-emp">
            <Input
              id="onb-emp"
              value={empresaNombre}
              onChange={(e) => setEmpresaNombre(e.target.value)}
              placeholder="Ej: Constructora Hábitat S.A.S."
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPaso(2)}>
              Omitir
            </Button>
            <Button onClick={handleGuardarEmpresa} disabled={guardandoEmpresa}>
              {guardandoEmpresa ? 'Guardando...' : 'Continuar'}
            </Button>
          </div>
        </div>
      )}

      {paso === 2 && (
        <div className="grid gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-navy">
            <UserPlus className="size-4 text-orange" />
            2. Invita a tu primer residente o maestro (opcional)
          </div>
          {claveTemp ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="font-bold">Acceso creado para {residenteNombre}</p>
              <p className="mt-1">
                Clave temporal:{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-navy">
                  {claveTemp}
                </code>
              </p>
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => {
                    const msg = `Hola ${residenteNombre}, ingresa a Avanxapp:\nUsuario: ${residenteContacto}\nClave temporal: ${claveTemp}\nEnlace: ${window.location.origin}/login`
                    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
                  }}
                >
                  Enviar por WhatsApp
                </Button>
                <Button className="h-8 text-xs" onClick={() => setPaso(3)}>
                  Siguiente paso
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nombre completo" htmlFor="onb-res-nom">
                  <Input
                    id="onb-res-nom"
                    value={residenteNombre}
                    onChange={(e) => setResidenteNombre(e.target.value)}
                    placeholder="Ej: Ing. Carlos Mendoza"
                  />
                </Field>
                <Field label="Teléfono o correo" htmlFor="onb-res-tel">
                  <Input
                    id="onb-res-tel"
                    value={residenteContacto}
                    onChange={(e) => setResidenteContacto(e.target.value)}
                    placeholder="300 123 4567"
                  />
                </Field>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setPaso(3)}>
                  Hacerlo después
                </Button>
                <Button onClick={handleInvitarResidente} disabled={invitando}>
                  {invitando ? 'Invitando...' : 'Invitar y continuar'}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {paso === 3 && (
        <div className="grid gap-3 text-center py-2">
          <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
          <h3 className="text-base font-extrabold text-navy">
            ¡Todo listo para crear tu primera obra!
          </h3>
          <p className="mx-auto max-w-md text-xs text-gray-500">
            Elige una plantilla (remodelación, cocina, obra nueva) y obtén de inmediato el enlace del portal para tu cliente.
          </p>
          <div className="mt-1 flex justify-center">
            <Button onClick={onCrearPrimeraObra} className="gap-2 bg-orange text-white hover:brightness-95">
              <Plus className="size-4" />
              Crear mi primera obra
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
