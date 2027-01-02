import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import {
  Building2,
  Check,
  Eye,
  FileSpreadsheet,
  Hammer,
  HardHat,
  ImageIcon,
  Lock,
  LogOut,
  Palette,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react'
import { RecordatorioGuia } from '@/components/recordatorio-guia'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import {
  PLANTILLA_ACABADOS,
  PLANTILLA_ADECUACIONES,
  PLANTILLA_COCINA_PREMIUM,
  PLANTILLA_OBRA_NUEVA,
  PLANTILLA_REMODELACION,
  type EtapaPlantilla,
  type PlantillaPersonalizada,
} from '@/lib/obras'
import {
  actualizarOrganizacionServidor,
  cargarCuentaEmpresa,
  eliminarMiembroEquipo,
  eliminarPlantillaServidor,
  etiquetaRol,
  guardarPlantillaServidor,
  invitarMiembroEquipo,
  type MiembroEquipo,
  type RolOrganizacion,
} from '@/lib/equipo'
import { usePermisos } from '@/lib/rol'
import { enlaceWhatsApp } from '@/lib/invitacion'
import { cerrarSesion, contarPendientes } from '@/lib/sesion'
import { isSupabaseConfigured } from '@/lib/supabase'

export const Route = createFileRoute('/cuenta')({
  component: CuentaPage,
})

export type EspecialidadEmpresa =
  | 'remodelacion'
  | 'construccion'
  | 'adecuaciones'
  | 'acabados'

export interface Colaborador {
  id: string
  nombre: string
  email: string
  rol: string
}

function CuentaPage() {
  const [orgId, setOrgId] = useState<string | null>(null)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const permisos = usePermisos()
  const [rolServidor, setRolActual] = useState<RolOrganizacion | null>(null)
  const rolActual = rolServidor ?? permisos.rol
  const [cargandoCuenta, setCargandoCuenta] = useState(isSupabaseConfigured)
  const [errorCuenta, setErrorCuenta] = useState<string | null>(null)
  // Aparte: los errores del equipo se muestran junto al formulario, no arriba de la página.
  const [errorEquipo, setErrorEquipo] = useState<string | null>(null)
  const [limiteUsuarios, setLimiteUsuarios] = useState<number | null>(null)

  const esAdmin = rolActual === 'org_admin'

  // Datos de la empresa
  const [razonSocial, setRazonSocial] = useState(() => {
    return localStorage.getItem('avanx_empresa_nombre') || ''
  })
  const [nit, setNit] = useState(() => {
    return localStorage.getItem('avanx_empresa_nit') || ''
  })
  const [telefono, setTelefono] = useState(() => {
    return localStorage.getItem('avanx_empresa_tel') || ''
  })
  const [especialidad, setEspecialidad] = useState<EspecialidadEmpresa>(() => {
    return (localStorage.getItem('avanx_empresa_esp') as EspecialidadEmpresa) || 'remodelacion'
  })
  const [colorMarca, setColorMarca] = useState(() => {
    return localStorage.getItem('avanx_empresa_color') || '#0B2D5B'
  })
  const [logoEmpresa, setLogoEmpresa] = useState<string>(() => {
    return localStorage.getItem('avanx_empresa_logo') || ''
  })
  const [mostrarNombreJuntoALogo, setMostrarNombreJuntoALogo] = useState<boolean>(() => {
    const val = localStorage.getItem('avanx_empresa_mostrar_nombre_logo')
    return val !== null ? val === 'true' : true
  })

  // Plantillas personalizadas de proyectos
  const [plantillas, setPlantillas] = useState<PlantillaPersonalizada[]>(() => {
    const guardado = localStorage.getItem('avanx_empresa_plantillas')
    if (guardado) {
      try {
        return JSON.parse(guardado)
      } catch {
        // fallback
      }
    }
    return [
      {
        id: 'p-cocina-1',
        nombre: 'Cocina Integral de Lujo',
        tipo: 'remodelacion',
        descripcion: 'Para carpintería arquitectónica, mesón de cuarzo y puntos de gas/agua.',
        etapas: PLANTILLA_COCINA_PREMIUM,
      },
      {
        id: 'p-remod-1',
        nombre: 'Remodelación Apartamento Completo',
        tipo: 'remodelacion',
        descripcion: 'Demolición, adecuación de redes, drywall, enchape y pintura general.',
        etapas: PLANTILLA_REMODELACION,
      },
      {
        id: 'p-obra-1',
        nombre: 'Construcción Obra Nueva / Casa',
        tipo: 'obra_nueva',
        descripcion: 'Cimentación, estructura, mampostería e instalaciones técnicas.',
        etapas: PLANTILLA_OBRA_NUEVA,
      },
    ]
  })

  // Modal para ver y editar plantilla completa
  const [plantillaDetalle, setPlantillaDetalle] = useState<PlantillaPersonalizada | null>(null)
  const [editandoFases, setEditandoFases] = useState<EtapaPlantilla[]>([])
  const [nombrePlantillaEdit, setNombrePlantillaEdit] = useState('')
  const [descPlantillaEdit, setDescPlantillaEdit] = useState('')

  // Formulario nueva plantilla rápida
  const [creandoPlantilla, setCreandoPlantilla] = useState(false)
  const [nombreNuevaPlantilla, setNombreNuevaPlantilla] = useState('')
  const [descNuevaPlantilla, setDescNuevaPlantilla] = useState('')
  const [tipoNuevaPlantilla, setTipoNuevaPlantilla] = useState<'remodelacion' | 'obra_nueva'>('remodelacion')

  // Miembros de equipo (reales desde servidor cuando Supabase está activo)
  const [equipo, setEquipo] = useState<Colaborador[]>(() => {
    if (isSupabaseConfigured) return []
    const guardado = localStorage.getItem('avanx_empresa_equipo')
    if (guardado) {
      try {
        return JSON.parse(guardado)
      } catch {
        // fallback
      }
    }
    return []
  })
  const [miembrosServidor, setMiembrosServidor] = useState<MiembroEquipo[]>([])
  const [nuevoNombre, setNuevoNombre] = useState('')
  const [nuevoEmail, setNuevoEmail] = useState('')
  const [nuevoRolServidor, setNuevoRolServidor] = useState<RolOrganizacion>('ingeniero')
  const [invitando, setInvitando] = useState(false)
  const [claveTemporalCreada, setClaveTemporalCreada] = useState<{
    nombre: string
    identifier: string
    password: string
  } | null>(null)
  const [guardadoExitoso, setGuardadoExitoso] = useState(false)

  useEffect(() => {
    if (!isSupabaseConfigured) return
    let activo = true
    async function cargar() {
      try {
        const data = await cargarCuentaEmpresa()
        if (!activo) return
        if (data) {
          setOrgId(data.organizacion.id)
          setCurrentUserId(data.userId)
          setRolActual(data.rolActual)
          setRazonSocial(data.organizacion.nombre)
          if (data.organizacion.nit_rut) setNit(data.organizacion.nit_rut)
          if (data.organizacion.color_primario) setColorMarca(data.organizacion.color_primario)
          if (data.organizacion.logo_url) setLogoEmpresa(data.organizacion.logo_url)
          setMiembrosServidor(data.miembros)
          setLimiteUsuarios(data.organizacion.limite_usuarios ?? null)
          if (data.plantillas.length > 0) {
            setPlantillas(data.plantillas)
            localStorage.setItem('avanx_empresa_plantillas', JSON.stringify(data.plantillas))
          }
        }
      } catch (err) {
        if (activo) {
          setErrorCuenta(err instanceof Error ? err.message : 'No se pudo cargar tu empresa.')
        }
      } finally {
        if (activo) setCargandoCuenta(false)
      }
    }
    void cargar()
    return () => {
      activo = false
    }
  }, [])

  // Manejador del logo
  function handleLogoSubido(e: React.ChangeEvent<HTMLInputElement>) {
    if (!esAdmin) return
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoEmpresa(reader.result)
        localStorage.setItem('avanx_empresa_logo', reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  // Guardar configuración completa
  async function handleGuardarConfiguracion() {
    if (!esAdmin) {
      alert('Solo el Administrador tiene permisos para modificar la configuración corporativa.')
      return
    }
    setErrorCuenta(null)

    if (isSupabaseConfigured && orgId) {
      try {
        await actualizarOrganizacionServidor(orgId, {
          nombre: razonSocial.trim(),
          nit_rut: nit.trim() || undefined,
          color_primario: colorMarca,
          logo_url: logoEmpresa || undefined,
        })
      } catch (err) {
        setErrorCuenta(err instanceof Error ? err.message : 'No se pudo guardar en el servidor.')
        return
      }
    }

    localStorage.setItem('avanx_empresa_nombre', razonSocial)
    localStorage.setItem('avanx_empresa_nit', nit)
    localStorage.setItem('avanx_empresa_tel', telefono)
    localStorage.setItem('avanx_empresa_esp', especialidad)
    localStorage.setItem('avanx_empresa_color', colorMarca)
    localStorage.setItem('avanx_empresa_logo', logoEmpresa)
    localStorage.setItem('avanx_empresa_mostrar_nombre_logo', String(mostrarNombreJuntoALogo))
    localStorage.setItem('avanx_empresa_plantillas', JSON.stringify(plantillas))
    localStorage.setItem('avanx_empresa_equipo', JSON.stringify(equipo))

    setGuardadoExitoso(true)
    setTimeout(() => setGuardadoExitoso(false), 2500)
  }

  function avisarErrorPlantilla() {
    setErrorCuenta('La plantilla se guardó en este teléfono, pero no en el servidor. Intenta de nuevo con señal.')
  }

  // Abrir visor / editor de plantilla al hacer clic
  function abrirVisorPlantilla(p: PlantillaPersonalizada) {
    setPlantillaDetalle(p)
    setNombrePlantillaEdit(p.nombre)
    setDescPlantillaEdit(p.descripcion || '')
    setEditandoFases(JSON.parse(JSON.stringify(p.etapas)))
  }

  // Guardar cambios dentro del modal de la plantilla
  async function handleGuardarEdicionPlantilla() {
    if (!plantillaDetalle) return
    const editada: PlantillaPersonalizada = {
      ...plantillaDetalle,
      nombre: nombrePlantillaEdit.trim() || plantillaDetalle.nombre,
      descripcion: descPlantillaEdit.trim(),
      etapas: editandoFases,
    }
    const actualizadas = plantillas.map((p) => (p.id === plantillaDetalle.id ? editada : p))
    setPlantillas(actualizadas)
    localStorage.setItem('avanx_empresa_plantillas', JSON.stringify(actualizadas))
    if (isSupabaseConfigured && orgId && esAdmin) {
      await guardarPlantillaServidor(orgId, editada).catch(avisarErrorPlantilla)
    }
    setPlantillaDetalle(null)
  }

  async function handleCrearPlantilla() {
    if (!nombreNuevaPlantilla.trim()) return
    const baseEtapas =
      tipoNuevaPlantilla === 'remodelacion'
        ? especialidad === 'acabados'
          ? PLANTILLA_ACABADOS
          : especialidad === 'adecuaciones'
            ? PLANTILLA_ADECUACIONES
            : PLANTILLA_REMODELACION
        : PLANTILLA_OBRA_NUEVA

    const nueva: PlantillaPersonalizada = {
      id: crypto.randomUUID(),
      nombre: nombreNuevaPlantilla.trim(),
      tipo: tipoNuevaPlantilla,
      descripcion: descNuevaPlantilla.trim() || 'Plantilla estandarizada de fases y suministros.',
      etapas: baseEtapas,
    }

    const actualizadas = [...plantillas, nueva]
    setPlantillas(actualizadas)
    localStorage.setItem('avanx_empresa_plantillas', JSON.stringify(actualizadas))
    if (isSupabaseConfigured && orgId && esAdmin) {
      await guardarPlantillaServidor(orgId, nueva).catch(avisarErrorPlantilla)
    }
    setNombreNuevaPlantilla('')
    setDescNuevaPlantilla('')
    setCreandoPlantilla(false)
  }

  async function handleEliminarPlantilla(id: string) {
    const actualizadas = plantillas.filter((p) => p.id !== id)
    setPlantillas(actualizadas)
    localStorage.setItem('avanx_empresa_plantillas', JSON.stringify(actualizadas))
    if (isSupabaseConfigured && orgId && esAdmin) {
      await eliminarPlantillaServidor(id).catch(avisarErrorPlantilla)
    }
  }

  async function handleAgregarMiembro() {
    if (!esAdmin) {
      alert('Solo el Administrador puede agregar miembros y gestionar roles.')
      return
    }
    if (!nuevoNombre.trim() || !nuevoEmail.trim()) return
    setErrorEquipo(null)

    if (isSupabaseConfigured && orgId) {
      setInvitando(true)
      try {
        const res = await invitarMiembroEquipo({
          organizacionId: orgId,
          nombre: nuevoNombre.trim(),
          identifier: nuevoEmail.trim(),
          rol: nuevoRolServidor,
        })
        setMiembrosServidor((prev) => [...prev.filter((m) => m.id !== res.miembro.id), res.miembro])
        if (res.temp_password) {
          setClaveTemporalCreada({
            nombre: res.miembro.nombre_completo,
            identifier: nuevoEmail.trim(),
            password: res.temp_password,
          })
        }
        setNuevoNombre('')
        setNuevoEmail('')
      } catch (err) {
        setErrorEquipo(err instanceof Error ? err.message : 'No se pudo invitar al colaborador.')
      } finally {
        setInvitando(false)
      }
      return
    }

    const rolLocal = etiquetaRol(nuevoRolServidor)
    const nuevo: Colaborador = {
      id: crypto.randomUUID(),
      nombre: nuevoNombre.trim(),
      email: nuevoEmail.trim(),
      rol: rolLocal,
    }
    const nuevoEquipo = [...equipo, nuevo]
    setEquipo(nuevoEquipo)
    localStorage.setItem('avanx_empresa_equipo', JSON.stringify(nuevoEquipo))
    setNuevoNombre('')
    setNuevoEmail('')
  }

  async function handleEliminarMiembro(id: string) {
    if (!esAdmin) {
      alert('Solo el Administrador puede eliminar miembros.')
      return
    }
    if (isSupabaseConfigured && orgId) {
      setErrorEquipo(null)
      try {
        await eliminarMiembroEquipo(orgId, id)
        setMiembrosServidor((prev) => prev.filter((m) => m.id !== id))
      } catch (err) {
        setErrorEquipo(err instanceof Error ? err.message : 'No se pudo eliminar al miembro.')
      }
      return
    }
    const nuevoEquipo = equipo.filter((m) => m.id !== id)
    setEquipo(nuevoEquipo)
    localStorage.setItem('avanx_empresa_equipo', JSON.stringify(nuevoEquipo))
  }

  async function handleCerrarSesion() {
    const pendientes = await contarPendientes()
    if (
      pendientes > 0 &&
      !confirm(`Hay ${pendientes} cambio(s) sin enviar y se van a perder. ¿Salir de todas formas?`)
    ) {
      return
    }
    await cerrarSesion()
    window.location.href = '/login'
  }

  if (rolActual === 'campo' || rolActual === 'cliente') {
    return (
      <div className="grid gap-6">
        {permisos.reporta && <RecordatorioGuia />}
        <Card className="grid gap-3">
          <CardTitle className="text-base text-navy">Mi cuenta</CardTitle>
          <CardDescription>
            Rol: {etiquetaRol(rolActual)}. La empresa y el equipo los configura el administrador.
          </CardDescription>
          <Button variant="outline" onClick={handleCerrarSesion}>
            <LogOut className="size-4" /> Salir de la cuenta
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="grid gap-6">
      {/* Encabezado y Switch de Rol para Pruebas RBAC */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold tracking-wider text-orange uppercase">
              Centro de Control Corporativo
            </span>
            <Badge
              variant={esAdmin ? 'blue' : 'gray'}
              className="text-xs font-bold"
            >
              {esAdmin ? <ShieldCheck className="size-3 mr-1 inline" /> : <Lock className="size-3 mr-1 inline" />}
              Rol: {etiquetaRol(rolActual)}
            </Badge>
          </div>
          <h1 className="text-2xl font-black tracking-tight text-navy">
            Configuración & Marca de Empresa
          </h1>
          <p className="text-xs text-gray-500">
            {esAdmin
              ? 'Control total sobre marca blanca, permisos de equipo y plantillas de trabajo.'
              : 'Modo lectura: Solo los administradores pueden alterar la configuración o el equipo.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {esAdmin && (
            <Button
              onClick={handleGuardarConfiguracion}
              className="h-10 gap-2 bg-navy px-4 text-xs font-bold text-white hover:bg-navy-hover shadow-xs"
            >
              {guardadoExitoso ? <Check className="size-4 text-emerald-400" /> : <Save className="size-4" />}
              {guardadoExitoso ? 'Configuración Guardada' : 'Guardar Cambios'}
            </Button>
          )}
        </div>
      </div>

      {errorCuenta && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {errorCuenta}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* TARJETA 1: IDENTIDAD Y ESPECIALIDAD */}
        <Card className="space-y-4 shadow-soft">
          <CardTitle className="flex items-center gap-2 text-base text-navy font-bold">
            <Building2 className="size-4 text-orange" />
            Perfil & Especialidad del Negocio
          </CardTitle>
          <CardDescription className="text-xs">
            Ajusta los datos contractuales y el tipo de proyectos que realizas.
          </CardDescription>

          <Field label="Razón Social / Nombre Comercial" htmlFor="empresa-nombre">
            <Input
              id="empresa-nombre"
              disabled={!esAdmin}
              value={razonSocial}
              onChange={(e) => setRazonSocial(e.target.value)}
              placeholder="Ej. Espacios & Cocinas Modernas SAS"
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="NIT / Documento" htmlFor="empresa-nit">
              <Input
                id="empresa-nit"
                disabled={!esAdmin}
                value={nit}
                onChange={(e) => setNit(e.target.value)}
                placeholder="901.123.456-7"
              />
            </Field>
            <Field label="Teléfono de Contacto" htmlFor="empresa-tel">
              <Input
                id="empresa-tel"
                disabled={!esAdmin}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="300 123 4567"
              />
            </Field>
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700">Especialidad Principal</label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                {
                  id: 'remodelacion',
                  label: 'Remodelaciones & Cocinas',
                  desc: 'Cocinas, baños, acabados e interiores',
                  icon: Hammer,
                },
                {
                  id: 'construccion',
                  label: 'Construcción / Obra Nueva',
                  desc: 'Cimentación, estructura y obra gris',
                  icon: HardHat,
                },
                {
                  id: 'adecuaciones',
                  label: 'Adecuación Comercial',
                  desc: 'Locales comerciales y oficinas',
                  icon: Building2,
                },
                {
                  id: 'acabados',
                  label: 'Acabados & Drywall',
                  desc: 'Pintura, cielo rasos y pisos',
                  icon: Palette,
                },
              ].map(({ id, label, desc, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!esAdmin}
                  onClick={() => setEspecialidad(id as EspecialidadEmpresa)}
                  className={`flex flex-col items-start rounded-lg border p-3 text-left transition-all ${
                    especialidad === id
                      ? 'border-orange bg-orange/5 ring-1 ring-orange'
                      : 'border-gray-200 bg-white hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs text-navy">
                    <Icon className="size-3.5 text-orange" />
                    {label}
                  </div>
                  <span className="mt-1 text-xs text-gray-500 leading-tight">{desc}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* TARJETA 2: MARCA BLANCA (LOGO Y VISUALIZACIÓN EN PORTAL) */}
        <Card className="space-y-4 shadow-soft">
          <CardTitle className="flex items-center gap-2 text-base text-navy font-bold">
            <Palette className="size-4 text-orange" />
            Marca Blanca para tus Clientes
          </CardTitle>
          <CardDescription className="text-xs">
            Personaliza cómo verán el portal web tus clientes (logo, color y cabecera).
          </CardDescription>

          {/* Subida de Logo */}
          <div>
            <label className="text-xs font-bold text-gray-700">Logo Oficial de tu Empresa</label>
            <div className="mt-1.5 flex items-center gap-3">
              {logoEmpresa ? (
                <div className="relative size-16 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-white p-1 shadow-2xs">
                  <img src={logoEmpresa} alt="Logo Empresa" className="size-full object-contain" />
                </div>
              ) : (
                <div className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-gray-300 bg-gray-50 text-gray-400">
                  <ImageIcon className="size-6" />
                </div>
              )}

              <div className="flex-1">
                {esAdmin && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-xs hover:bg-gray-50">
                    <UploadCloud className="size-4 text-orange" />
                    {logoEmpresa ? 'Cambiar Logo' : 'Subir Logo (PNG/JPG)'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleLogoSubido}
                    />
                  </label>
                )}
                {logoEmpresa && esAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoEmpresa('')
                      localStorage.removeItem('avanx_empresa_logo')
                    }}
                    className="ml-2 text-xs text-red-600 hover:underline"
                  >
                    Eliminar
                  </button>
                )}
                <p className="mt-1 text-xs text-gray-500">
                  Formato horizontal o cuadrado con fondo transparente o blanco.
                </p>
              </div>
            </div>
          </div>

          {/* Opción: Mostrar o no el nombre junto al logo */}
          <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-2.5">
            <div>
              <p className="text-xs font-bold text-navy">Mostrar Nombre junto al Logo</p>
              <p className="text-xs text-gray-500">
                Si tu logo ya incluye el texto de tu empresa, puedes apagar esto para que solo se vea el logo.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={!esAdmin}
              checked={mostrarNombreJuntoALogo}
              onChange={(e) => setMostrarNombreJuntoALogo(e.target.checked)}
              className="size-4 rounded-sm border-gray-300 text-navy cursor-pointer"
            />
          </div>

          {/* Selector de Color Corporativo */}
          <div>
            <label className="text-xs font-bold text-gray-700">Color Primario Corporativo</label>
            <div className="mt-2 flex items-center gap-3">
              <input
                type="color"
                disabled={!esAdmin}
                value={colorMarca}
                onChange={(e) => setColorMarca(e.target.value)}
                className="size-10 cursor-pointer rounded-lg border border-gray-300"
              />
              <span className="font-mono text-xs font-bold text-navy uppercase">{colorMarca}</span>

              {esAdmin && (
                <div className="flex gap-1.5">
                  {['#0B2D5B', '#0F172A', '#1E3A8A', '#065F46', '#991B1B'].map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setColorMarca(col)}
                      className="size-6 rounded-full border border-gray-300 transition-transform hover:scale-110"
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Vista Previa de la cabecera del portal cliente */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3.5">
            <span className="text-xs font-bold text-gray-400 uppercase">
              Vista Previa en el Portal del Cliente:
            </span>
            <div
              className="mt-2 rounded-lg p-3 text-white shadow-2xs transition-colors"
              style={{ backgroundColor: colorMarca }}
            >
              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2">
                  {logoEmpresa && (
                    <img src={logoEmpresa} alt="Logo" className="h-6 w-auto rounded-xs bg-white/90 p-0.5 object-contain" />
                  )}
                  {(!logoEmpresa || mostrarNombreJuntoALogo) && (
                    <span className="font-extrabold">{razonSocial || 'Tu Empresa'}</span>
                  )}
                </div>
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold">● Portal en Vivo</span>
              </div>
              <p className="mt-2 text-sm font-bold">Avance de tu Proyecto: 65%</p>
            </div>
          </div>
        </Card>
      </div>

      {/* TARJETA 3: GESTOR DE PLANTILLAS PROPIAS ESTANDARIZADAS */}
      <Card className="space-y-4 shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-navy font-bold">
              <FileSpreadsheet className="size-4 text-orange" />
              Gestor de Plantillas Estandarizadas de Proyectos
            </CardTitle>
            <CardDescription className="text-xs">
              Haz clic en cualquier plantilla para ver sus fases, metas y suministros asociados, o editarla.
            </CardDescription>
          </div>
          {esAdmin && (
            <Button
              onClick={() => setCreandoPlantilla(true)}
              className="h-8 gap-1.5 bg-orange px-3 text-xs text-white hover:brightness-95"
            >
              <Plus className="size-3.5" /> Nueva Plantilla
            </Button>
          )}
        </div>

        {/* Modal / Formulario para crear plantilla rápida */}
        {creandoPlantilla && (
          <div className="rounded-lg border border-orange/30 bg-orange/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-navy">Crear Nueva Plantilla de Trabajo</h4>
              <button
                type="button"
                onClick={() => setCreandoPlantilla(false)}
                className="text-xs text-gray-400 hover:text-gray-600"
              >
                Cancelar
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="Nombre (ej. Remodelación Cocina Tipo Isla)"
                value={nombreNuevaPlantilla}
                onChange={(e) => setNombreNuevaPlantilla(e.target.value)}
                className="h-8 text-xs bg-white"
              />
              <select
                value={tipoNuevaPlantilla}
                onChange={(e) => setTipoNuevaPlantilla(e.target.value as 'remodelacion' | 'obra_nueva')}
                className="h-8 rounded-sm border border-gray-300 bg-white text-xs px-2"
              >
                <option value="remodelacion">Especialidad: Remodelación / Acabados</option>
                <option value="obra_nueva">Especialidad: Obra Nueva / Construcción</option>
              </select>
            </div>
            <Input
              placeholder="Descripción breve (ej. Incluye desmonte, mesón de cuarzo y carpintería)"
              value={descNuevaPlantilla}
              onChange={(e) => setDescNuevaPlantilla(e.target.value)}
              className="h-8 text-xs bg-white"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" className="h-8 text-xs" onClick={() => setCreandoPlantilla(false)}>
                Cancelar
              </Button>
              <Button className="h-8 bg-navy text-xs text-white" onClick={handleCrearPlantilla}>
                Guardar Plantilla
              </Button>
            </div>
          </div>
        )}

        {/* Listado de Plantillas con CLIC para ver y editar */}
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {plantillas.map((p) => (
            <div
              key={p.id}
              onClick={() => abrirVisorPlantilla(p)}
              className="group cursor-pointer relative flex flex-col justify-between rounded-lg border border-gray-200 bg-white p-3.5 shadow-soft transition-all hover:border-orange hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-orange">
                    {p.tipo.replace('_', ' ')}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-gray-400 group-hover:text-navy text-xs font-bold flex items-center gap-1">
                      <Eye className="size-3" /> Ver / Editar
                    </span>
                    {esAdmin && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleEliminarPlantilla(p.id)
                        }}
                        className="text-gray-300 hover:text-red-500 p-1"
                        title="Eliminar plantilla"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <h4 className="mt-1 font-bold text-navy text-sm group-hover:text-orange transition-colors">
                  {p.nombre}
                </h4>
                <p className="mt-1 text-xs text-gray-500 leading-tight">
                  {p.descripcion || 'Sin descripción'}
                </p>
              </div>

              <div className="mt-3 border-t border-gray-100 pt-2 text-xs text-gray-500">
                <span className="font-bold text-navy">{p.etapas.length} fases configuradas</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {p.etapas.slice(0, 3).map((fase, i) => (
                    <span key={i} className="rounded-xs bg-gray-100 px-1 py-0.5 text-xs text-gray-600 truncate max-w-28">
                      {fase.nombre}
                    </span>
                  ))}
                  {p.etapas.length > 3 && (
                    <span className="rounded-xs bg-gray-100 px-1 py-0.5 text-xs text-gray-600">
                      +{p.etapas.length - 3} más
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* TARJETA 4: GESTIÓN DE ROLES Y EQUIPO DE TRABAJO (SOLO ADMIN) */}
      <Card className="shadow-soft">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-navy font-bold">
              <Users className="size-4 text-orange" />
              Equipo & Gestión de Accesos (Control Administrativo)
            </CardTitle>
            <CardDescription className="text-xs">
              {esAdmin
                ? 'Como Administrador, puedes autorizar o remover miembros y asignarles su rol de campo.'
                : 'Solo los Administradores de la empresa tienen permiso para conceder o retirar accesos.'}
            </CardDescription>
          </div>
        </div>

        {/* Lista de Miembros */}
        <div className="mt-3 divide-y divide-gray-100">
          {cargandoCuenta ? (
            <p className="py-4 text-center text-xs text-gray-400">Cargando equipo...</p>
          ) : isSupabaseConfigured && orgId ? (
            miembrosServidor.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-3">
                  <div className="grid size-8 place-items-center rounded-full bg-navy/5 text-navy font-bold text-xs">
                    {m.nombre_completo.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-navy">
                      {m.nombre_completo}
                      {m.user_id === currentUserId ? ' (Tú)' : ''}
                    </p>
                    <p className="text-xs text-gray-500">{m.telefono || m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant={m.rol === 'org_admin' ? 'blue' : 'gray'}
                    className="text-xs font-bold"
                  >
                    {etiquetaRol(m.rol)}
                  </Badge>

                  {esAdmin && m.user_id !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => handleEliminarMiembro(m.id)}
                      className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                      title="Eliminar del equipo"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          ) : (
            equipo.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-3">
                  <div className="grid size-8 place-items-center rounded-full bg-navy/5 text-navy font-bold text-xs">
                    {m.nombre.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-navy">{m.nombre}</p>
                    <p className="text-xs text-gray-500">{m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge
                    variant={m.rol === 'Administrador' ? 'blue' : 'gray'}
                    className="text-xs font-bold"
                  >
                    {m.rol}
                  </Badge>

                  {esAdmin && (
                    <button
                      type="button"
                      onClick={() => handleEliminarMiembro(m.id)}
                      className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                      title="Eliminar del equipo"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {claveTemporalCreada && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
            <p className="font-bold">
              Acceso creado para {claveTemporalCreada.nombre} ({claveTemporalCreada.identifier})
            </p>
            <p className="mt-1">
              Contraseña temporal (se pedirá cambiarla al entrar):{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-navy">
                {claveTemporalCreada.password}
              </code>
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={() => {
                  const { nombre, identifier, password } = claveTemporalCreada
                  window.open(enlaceWhatsApp({ nombre, identifier, clave: password }, window.location.origin), '_blank')
                }}
              >
                Enviar por WhatsApp
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-7 px-2.5 text-xs"
                onClick={() => setClaveTemporalCreada(null)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        )}

        {errorEquipo && (
          <Alert variant="danger" title={errorEquipo} className="mt-4">
            {errorEquipo.includes('límite de usuarios') &&
              'Para invitar a alguien más, quita a una persona del equipo o pide ampliar tu plan.'}
          </Alert>
        )}
        {esAdmin && isSupabaseConfigured && limiteUsuarios !== null && (
          <p className="mt-4 text-xs font-semibold text-gray-500">
            {miembrosServidor.length} de {limiteUsuarios} usuarios de tu plan
            {miembrosServidor.length >= limiteUsuarios ? ' · No quedan cupos' : ''}
          </p>
        )}

        {/* Agregar Miembro - Solo visible para Administrador */}
        {esAdmin ? (
          <div className="mt-4 flex flex-wrap gap-2 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-3">
            <Input
              placeholder="Nombre del colaborador"
              value={nuevoNombre}
              onChange={(e) => setNuevoNombre(e.target.value)}
              className="h-8 flex-1 text-xs bg-white"
            />
            <Input
              placeholder="Teléfono (300...) o correo"
              value={nuevoEmail}
              onChange={(e) => setNuevoEmail(e.target.value)}
              className="h-8 flex-1 text-xs bg-white"
            />
            <select
              value={nuevoRolServidor}
              onChange={(e) => setNuevoRolServidor(e.target.value as RolOrganizacion)}
              className="h-8 rounded-sm border border-gray-300 bg-white text-xs px-2 font-semibold"
            >
              <option value="campo">Empleado de campo (solo reporta)</option>
              <option value="ingeniero">Ingeniero / Residente</option>
              <option value="org_admin">Administrador</option>
              <option value="auditor">Auditor (solo lectura)</option>
            </select>
            <Button
              onClick={handleAgregarMiembro}
              disabled={invitando}
              className="h-8 gap-1 bg-navy px-3 text-xs text-white hover:bg-navy-hover"
            >
              <Plus className="size-3.5" /> {invitando ? 'Invitando...' : 'Invitar al equipo'}
            </Button>
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-500 flex items-center gap-2">
            <Lock className="size-4 text-gray-400 shrink-0" />
            <span>Zona protegida: Solo el Gerente o Administrador puede invitar y gestionar colaboradores.</span>
          </div>
        )}
      </Card>

      {/* TARJETA 5: SESIÓN Y SEGURIDAD */}
      {permisos.reporta && <RecordatorioGuia />}

      <Card className="flex items-center justify-between border-red-100 bg-red-50/30 p-4 shadow-soft">
        <div>
          <CardTitle className="text-sm font-bold text-navy">Cierre de Sesión</CardTitle>
          <CardDescription className="text-xs text-gray-500">
            Finaliza la sesión actual de trabajo en este dispositivo.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          onClick={handleCerrarSesion}
          className="h-9 gap-1.5 border-red-200 px-3 text-xs text-red-600 hover:bg-red-50 font-bold"
        >
          <LogOut className="size-3.5" /> Salir de la Cuenta
        </Button>
      </Card>

      {/* MODAL DETALLE Y EDICIÓN COMPLETA DE PLANTILLA */}
      <Dialog
        open={!!plantillaDetalle}
        onClose={() => setPlantillaDetalle(null)}
        title={`Plantilla: ${nombrePlantillaEdit}`}
        description="Visualiza todas las fases, unidades, ponderación y suministros incluidos. Puedes editar antes de guardar."
      >
        <div className="grid gap-3">
          <Field label="Nombre de la Plantilla" htmlFor="plantilla-nom">
            <Input
              id="plantilla-nom"
              value={nombrePlantillaEdit}
              onChange={(e) => setNombrePlantillaEdit(e.target.value)}
              className="text-sm font-bold"
            />
          </Field>

          <Field label="Descripción de la Plantilla" htmlFor="plantilla-desc">
            <Input
              id="plantilla-desc"
              value={descPlantillaEdit}
              onChange={(e) => setDescPlantillaEdit(e.target.value)}
              className="text-xs"
            />
          </Field>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-navy">
                Fases Configuradas ({editandoFases.length})
              </label>
              <span className="text-xs font-bold text-orange">
                Peso Total: {editandoFases.reduce((s, f) => s + (Number(f.peso) || 0), 0)}%
              </span>
            </div>

            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {editandoFases.map((fase, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-gray-200 bg-gray-50 p-2.5 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={fase.nombre}
                      onChange={(e) => {
                        const val = e.target.value
                        setEditandoFases((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, nombre: val } : f)),
                        )
                      }}
                      className="h-7 text-xs font-bold bg-white flex-1"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditandoFases((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-gray-400 hover:text-red-500"
                      title="Eliminar fase"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-500 font-medium">Meta:</span>
                    <Input
                      type="number"
                      value={fase.cantidad_total || 100}
                      onChange={(e) => {
                        const cant = parseFloat(e.target.value) || 0
                        setEditandoFases((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, cantidad_total: cant } : f)),
                        )
                      }}
                      className="h-6 w-16 text-xs bg-white px-1.5"
                    />
                    <select
                      value={fase.unidad_medida || 'm2'}
                      onChange={(e) => {
                        const und = e.target.value
                        setEditandoFases((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, unidad_medida: und } : f)),
                        )
                      }}
                      className="h-6 rounded-xs border border-gray-300 bg-white text-xs px-1 font-bold"
                    >
                      <option value="m2">m²</option>
                      <option value="m3">m³</option>
                      <option value="ml">ml</option>
                      <option value="und">und</option>
                      <option value="pto">pto</option>
                      <option value="kg">kg</option>
                      <option value="gl">gl</option>
                    </select>

                    <span className="text-gray-500 font-medium ml-auto">Ponderación:</span>
                    <Input
                      type="number"
                      value={fase.peso}
                      onChange={(e) => {
                        const peso = parseFloat(e.target.value) || 0
                        setEditandoFases((prev) =>
                          prev.map((f, i) => (i === idx ? { ...f, peso } : f)),
                        )
                      }}
                      className="h-6 w-14 text-xs bg-white px-1.5 font-bold text-navy"
                    />
                    <span className="text-navy font-bold">%</span>
                  </div>

                  {/* Suministros predeterminados de la fase */}
                  {fase.materiales && fase.materiales.length > 0 && (
                    <div className="mt-1 border-t border-gray-200 pt-1.5 text-xs text-gray-600">
                      <span className="font-bold text-navy">Suministros asociados: </span>
                      {fase.materiales.map((m, mi) => (
                        <span key={mi} className="mr-1.5 inline-block rounded-xs bg-white px-1 border border-gray-200">
                          {m.nombre} ({m.cantidad_estimada} {m.unidad})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-2 flex gap-2">
            <Button
              variant="outline"
              className="w-1/3"
              onClick={() => setPlantillaDetalle(null)}
            >
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-navy text-white hover:bg-navy-hover"
              onClick={handleGuardarEdicionPlantilla}
            >
              <Check className="mr-1.5 size-4" /> Guardar Cambios en Plantilla
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
