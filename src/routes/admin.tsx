import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Building,
  Check,
  CreditCard,
  DollarSign,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Plus,
  Power,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react'
import { InvitarAdminDialog } from '@/components/admin/invitar-admin-dialog'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import { db, type Organizacion, type PlanSuscripcion } from '@/lib/db'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export const Route = createFileRoute('/admin')({
  component: AdminPage,
})

// Planes comerciales iniciales por defecto
const PLANES_BASE: PlanSuscripcion[] = [
  {
    id: 'plan_starter',
    nombre: 'Starter (Contratistas)',
    precio_cop_mes: 99000,
    limite_obras: 3,
    limite_usuarios: 2,
    limite_storage_gb: 5,
    soporte_3d: true,
    soporte_ia: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'plan_pro',
    nombre: 'Profesional (Remodelación)',
    precio_cop_mes: 199000,
    limite_obras: 10,
    limite_usuarios: 5,
    limite_storage_gb: 25,
    soporte_3d: true,
    soporte_ia: true,
    created_at: new Date().toISOString(),
  },
  {
    id: 'plan_enterprise',
    nombre: 'Constructora Enterprise',
    precio_cop_mes: 399000,
    limite_obras: 50,
    limite_usuarios: 20,
    limite_storage_gb: 100,
    soporte_3d: true,
    soporte_ia: true,
    created_at: new Date().toISOString(),
  },
]

function validarEmail(email: string): boolean {
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(email)
}

function formatearCOP(valor: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(valor)
}

function AdminPage() {
  // 1. Identidad dinámica del Super Admin ERP
  useEffect(() => {
    const iconLink = document.querySelector<HTMLLinkElement>("link[rel*='icon']")
    const appleIconLink = document.querySelector<HTMLLinkElement>("link[rel='apple-touch-icon']")
    const manifestLink = document.querySelector<HTMLLinkElement>("link[rel='manifest']")
    const themeColorMeta = document.querySelector<HTMLMetaElement>("meta[name='theme-color']")

    const iconOrig = iconLink?.href
    const appleOrig = appleIconLink?.href
    const manifestOrig = manifestLink?.href
    const themeColorOrig = themeColorMeta?.content
    const titleOrig = document.title

    if (iconLink) iconLink.href = '/admin-favicon.png'
    if (appleIconLink) appleIconLink.href = '/icons/admin-apple-touch-icon.png'
    if (manifestLink) manifestLink.href = '/admin-manifest.webmanifest'
    if (themeColorMeta) themeColorMeta.content = '#0F172A'
    document.title = 'Avanxapp ERP — Super Admin Gateway'

    return () => {
      if (iconLink && iconOrig) iconLink.href = iconOrig
      if (appleIconLink && appleOrig) appleIconLink.href = appleOrig
      if (manifestLink && manifestOrig) manifestLink.href = manifestOrig
      if (themeColorMeta && themeColorOrig) themeColorMeta.content = themeColorOrig
      document.title = titleOrig || 'Avanxapp'
    }
  }, [])

  // 2. Control de Acceso vía Supabase Auth + verificación is_super_admin en servidor
  const [autenticado, setAutenticado] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [verificandoSesion, setVerificandoSesion] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorLogin, setErrorLogin] = useState<string | null>(null)
  const [cargandoLogin, setCargandoLogin] = useState(false)

  useEffect(() => {
    let activo = true
    async function verificarSesionSuperAdmin() {
      if (!isSupabaseConfigured) {
        if (activo) setVerificandoSesion(false)
        return
      }
      const { data: sessionData } = await supabase.auth.getSession()
      const user = sessionData.session?.user
      if (!user) {
        if (activo) setVerificandoSesion(false)
        return
      }
      const { data: perfil } = await supabase
        .from('usuarios_perfil')
        .select('email, is_super_admin')
        .eq('id', user.id)
        .maybeSingle()

      if (activo) {
        if (perfil?.is_super_admin) {
          setAdminEmail(perfil.email || user.email || '')
          setAutenticado(true)
        }
        setVerificandoSesion(false)
      }
    }
    void verificarSesionSuperAdmin()
    return () => {
      activo = false
    }
  }, [])

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrorLogin(null)

    if (!isSupabaseConfigured) {
      setErrorLogin('Supabase no está configurado. Conecta el proyecto para autenticar Super Admins.')
      return
    }

    const emailLimpio = email.trim()
    const passLimpio = password

    if (!validarEmail(emailLimpio)) {
      setErrorLogin('Formato de correo inválido.')
      return
    }
    if (passLimpio.length < 8) {
      setErrorLogin('La contraseña debe tener al menos 8 caracteres.')
      return
    }

    setCargandoLogin(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailLimpio,
        password: passLimpio,
      })

      if (error || !data.user) {
        setErrorLogin('Credenciales inválidas.')
        return
      }

      const { data: perfil } = await supabase
        .from('usuarios_perfil')
        .select('email, is_super_admin')
        .eq('id', data.user.id)
        .maybeSingle()

      if (!perfil?.is_super_admin) {
        await supabase.auth.signOut()
        setErrorLogin('Tu cuenta no tiene permisos de Super Admin.')
        return
      }

      setAdminEmail(perfil.email || data.user.email || emailLimpio)
      setAutenticado(true)
    } finally {
      setCargandoLogin(false)
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    setAutenticado(false)
    setAdminEmail('')
  }

  // --------------------------------------------------------------------------
  // 3. DATOS DE TENANTS (EMPRESAS) Y PLANES SUSCRIPCIÓN
  // --------------------------------------------------------------------------
  const [pestana, setPestana] = useState<'empresas' | 'planes'>('empresas')

  // Modales
  const [modalEmpresa, setModalEmpresa] = useState(false)
  const [modalPlan, setModalPlan] = useState(false)
  const [empresaInvitar, setEmpresaInvitar] = useState<Organizacion | null>(null)

  // Formulario Empresa
  const [nombreEmpresa, setNombreEmpresa] = useState('')
  const [slugEmpresa, setSlugEmpresa] = useState('')
  const [nitEmpresa, setNitEmpresa] = useState('')
  const [planParaEmpresa, setPlanParaEmpresa] = useState('plan_pro')

  // Formulario Plan
  const [nuevoPlanNombre, setNuevoPlanNombre] = useState('')
  const [nuevoPlanPrecio, setNuevoPlanPrecio] = useState('149000')
  const [nuevoPlanObras, setNuevoPlanObras] = useState('5')
  const [nuevoPlanUsuarios, setNuevoPlanUsuarios] = useState('3')
  const [nuevoPlanStorage, setNuevoPlanStorage] = useState('15')
  const [nuevoPlan3D, setNuevoPlan3D] = useState(true)
  const [nuevoPlanIA, setNuevoPlanIA] = useState(true)

  // Filtros de empresas
  const [busqueda, setBusqueda] = useState('')
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'activa' | 'en_prueba' | 'suspendida'>('todos')

  // Carga de datos (Supabase en servidor cuando está autenticado; Dexie fallback)
  const [empresasSrv, setEmpresasSrv] = useState<Organizacion[] | null>(null)
  const [planesSrv, setPlanesSrv] = useState<PlanSuscripcion[] | null>(null)
  const [errorAdmin, setErrorAdmin] = useState<string | null>(null)

  const empresasDb = useLiveQuery(() => db.organizaciones.toArray(), [])
  const planesDb = useLiveQuery(() => db.planes.toArray(), [])

  useEffect(() => {
    if (!autenticado || !isSupabaseConfigured) return
    let activo = true
    async function cargarAdminDatos() {
      const [orgsRes, planesRes] = await Promise.all([
        supabase.from('organizaciones').select('*').order('created_at', { ascending: false }),
        supabase.from('planes_suscripcion').select('*').order('precio_cop_mes', { ascending: true }),
      ])
      if (!activo) return
      if (orgsRes.data) setEmpresasSrv(orgsRes.data as Organizacion[])
      if (planesRes.data) setPlanesSrv(planesRes.data as PlanSuscripcion[])
    }
    void cargarAdminDatos()
    return () => {
      activo = false
    }
  }, [autenticado])

  const planes: PlanSuscripcion[] = isSupabaseConfigured && planesSrv !== null
    ? planesSrv
    : planesDb && planesDb.length > 0
      ? planesDb
      : PLANES_BASE
  const empresas = useMemo<Organizacion[]>(
    () => (isSupabaseConfigured && empresasSrv !== null ? empresasSrv : (empresasDb ?? [])),
    [empresasSrv, empresasDb],
  )

  // Cálculo de MRR (Ingresos Recurrentes Mensuales)
  const mrrEstimado = useMemo(() => {
    const mapaPrecios = new Map<string, number>()
    planes.forEach((p) => mapaPrecios.set(p.id, p.precio_cop_mes))
    return empresas
      .filter((e) => e.estado === 'activa')
      .reduce((sum, e) => sum + (mapaPrecios.get(e.plan_id) ?? 0), 0)
  }, [empresas, planes])

  const empresasFiltradas = useMemo(() => {
    return empresas.filter((org) => {
      const cumpleFiltro = filtroEstado === 'todos' || org.estado === filtroEstado
      const cumpleBusqueda =
        org.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
        org.slug.toLowerCase().includes(busqueda.toLowerCase()) ||
        (org.nit_rut && org.nit_rut.includes(busqueda))
      return cumpleFiltro && cumpleBusqueda
    })
  }, [empresas, filtroEstado, busqueda])

  // Crear Empresa
  async function handleCrearEmpresa() {
    if (!nombreEmpresa.trim()) return
    setErrorAdmin(null)

    const planElegido = planes.find((p) => p.id === planParaEmpresa)
    const nuevaOrg: Organizacion = {
      id: crypto.randomUUID(),
      nombre: nombreEmpresa.trim(),
      slug: slugEmpresa.trim() || nombreEmpresa.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      nit_rut: nitEmpresa.trim() || undefined,
      plan_id: planParaEmpresa,
      estado: 'activa',
      limite_obras_activas: planElegido?.limite_obras || 10,
      limite_usuarios: planElegido?.limite_usuarios || 5,
      storage_usado_mb: 0,
      created_at: new Date().toISOString(),
    }

    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('organizaciones')
        .insert({
          id: nuevaOrg.id,
          nombre: nuevaOrg.nombre,
          slug: nuevaOrg.slug,
          nit_rut: nuevaOrg.nit_rut ?? null,
          plan_id: nuevaOrg.plan_id,
          estado: nuevaOrg.estado,
          limite_obras_activas: nuevaOrg.limite_obras_activas,
          limite_usuarios: nuevaOrg.limite_usuarios,
        })
        .select('*')
        .single()

      if (error || !data) {
        setErrorAdmin(error?.message || 'No se pudo crear la empresa en Supabase.')
        return
      }
      setEmpresasSrv((prev) => [data as Organizacion, ...(prev ?? [])])
    } else {
      await db.organizaciones.add(nuevaOrg)
    }

    setNombreEmpresa('')
    setSlugEmpresa('')
    setNitEmpresa('')
    setModalEmpresa(false)
  }

  // Crear Nuevo Plan Comercial
  async function handleCrearPlan() {
    if (!nuevoPlanNombre.trim()) return
    setErrorAdmin(null)

    const nuevoPlan: PlanSuscripcion = {
      id: `plan_${nuevoPlanNombre.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}`,
      nombre: nuevoPlanNombre.trim(),
      precio_cop_mes: parseFloat(nuevoPlanPrecio) || 0,
      limite_obras: parseInt(nuevoPlanObras, 10) || 5,
      limite_usuarios: parseInt(nuevoPlanUsuarios, 10) || 2,
      limite_storage_gb: parseFloat(nuevoPlanStorage) || 10,
      soporte_3d: nuevoPlan3D,
      soporte_ia: nuevoPlanIA,
      created_at: new Date().toISOString(),
    }

    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('planes_suscripcion')
        .insert(nuevoPlan)
        .select('*')
        .single()

      if (error || !data) {
        setErrorAdmin(error?.message || 'No se pudo crear el plan en Supabase.')
        return
      }
      setPlanesSrv((prev) => [...(prev ?? []), data as PlanSuscripcion])
    } else {
      await db.planes.add(nuevoPlan)
    }

    setNuevoPlanNombre('')
    setModalPlan(false)
  }

  // Conmutar estado de servicio de una empresa
  async function toggleEstado(org: Organizacion) {
    const nuevoEstado = org.estado === 'activa' ? 'suspendida' : 'activa'
    setErrorAdmin(null)

    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('organizaciones')
        .update({ estado: nuevoEstado, updated_at: new Date().toISOString() })
        .eq('id', org.id)

      if (error) {
        setErrorAdmin(error.message)
        return
      }
      setEmpresasSrv((prev) =>
        (prev ?? []).map((item) => (item.id === org.id ? { ...item, estado: nuevoEstado } : item)),
      )
      return
    }

    await db.organizaciones.update(org.id, { estado: nuevoEstado })
  }

  // --------------------------------------------------------------------------
  // GATEWAY DE ACCESO BLINDADO
  // --------------------------------------------------------------------------
  if (!autenticado) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 antialiased">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl backdrop-blur-xl">
          <div className="text-center">
            <div className="relative mx-auto flex size-20 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950 p-3 shadow-2xl">
              <img src="/admin-favicon.png" alt="Avanxapp ERP" className="size-full object-contain" />
              <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-orange text-xs font-black text-white ring-2 ring-slate-900">
                ★
              </span>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-orange/10 px-3 py-1 text-xs font-extrabold tracking-wider text-orange uppercase">
              <ShieldCheck className="size-3.5" /> Super Admin Gateway
            </span>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-white">
              Avanxapp Platform ERP
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Entorno administrativo exclusivo para el control de empresas clientes y licencias.
            </p>
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleLoginSubmit} noValidate>
            <div>
              <label className="text-xs font-bold text-slate-300">Correo Electrónico de Super Admin</label>
              <Input
                type="email"
                placeholder="tu-correo@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={cargandoLogin || verificandoSesion}
                className="mt-1 border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-600 focus:border-orange"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300">Contraseña</label>
              <div className="relative mt-1">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={cargandoLogin || verificandoSesion}
                  className="border-slate-700 bg-slate-950 pr-10 text-sm text-white placeholder:text-slate-600 focus:border-orange"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center text-slate-500 hover:text-slate-300"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {errorLogin && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-300">
                <ShieldAlert className="size-4 shrink-0 text-red-400" />
                <p>{errorLogin}</p>
              </div>
            )}

            <Button
              type="submit"
              disabled={cargandoLogin || verificandoSesion}
              className="w-full bg-orange text-sm font-bold text-white hover:brightness-95"
            >
              <KeyRound className="mr-2 size-4" />
              {verificandoSesion ? 'Verificando sesión...' : cargandoLogin ? 'Autenticando...' : 'Autenticar y Acceder'}
            </Button>
          </form>

          <div className="mt-6 border-t border-slate-800 pt-4 text-center">
            <div className="flex items-center justify-center text-xs text-slate-400">
              <span className="flex items-center gap-1 text-emerald-400">
                <ShieldCheck className="size-3.5" /> Autenticación verificada en servidor
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // --------------------------------------------------------------------------
  // INTERFAZ DE SUPER ADMIN ERP AISLADA E INDEPENDIENTE
  // --------------------------------------------------------------------------
  return (
    <div className="flex min-h-dvh bg-slate-950 text-slate-100">
      {/* SIDEBAR FIJO DESKTOP */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-800/80 bg-slate-900/95 p-5 md:flex">
        <div className="space-y-6">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <div className="flex size-10 items-center justify-center rounded-xl border border-slate-700 bg-slate-950 p-1.5 shadow-md">
              <img src="/admin-favicon.png" alt="Avanxapp ERP" className="size-full object-contain" />
            </div>
            <div>
              <p className="text-xs font-extrabold tracking-widest text-orange uppercase">
                Avanxapp Platform
              </p>
              <h2 className="text-base font-black tracking-tight text-white">Super Admin ERP</h2>
            </div>
          </div>

          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => setPestana('empresas')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-bold transition-all ${
                pestana === 'empresas'
                  ? 'bg-orange text-white shadow-md'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Building className="size-4" />
              Empresas Clientes ({empresas.length})
            </button>

            <button
              type="button"
              onClick={() => setPestana('planes')}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-bold transition-all ${
                pestana === 'planes'
                  ? 'bg-orange text-white shadow-md'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <CreditCard className="size-4" />
              Planes & Suscripciones ({planes.length})
            </button>
          </nav>
        </div>

        <div className="border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <div className="truncate">
              <p className="font-bold text-white">{adminEmail || 'Super Admin'}</p>
              <p className="text-xs text-emerald-400">Super Admin Activo</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg p-2 text-slate-400 hover:bg-red-950/40 hover:text-red-400"
              title="Cerrar sesión"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ÁREA DE TRABAJO PRINCIPAL */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-8">
        {/* Cabecera Superior */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-slate-400">
              <span>Avanxapp SaaS</span>
              <span>/</span>
              <span className="text-orange capitalize">
                {pestana === 'empresas' ? 'Empresas Clientes' : 'Planes & Precios'}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {pestana === 'empresas'
                ? 'Gestión de Empresas & Licencias'
                : 'Configurador de Planes & Oferta Comercial'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {pestana === 'empresas' ? (
              <Button
                onClick={() => setModalEmpresa(true)}
                className="h-10 gap-2 bg-orange px-4 text-xs font-bold text-white shadow-lg hover:brightness-95"
              >
                <Plus className="size-4" />
                Dar de Alta Empresa
              </Button>
            ) : (
              <Button
                onClick={() => setModalPlan(true)}
                className="h-10 gap-2 bg-orange px-4 text-xs font-bold text-white shadow-lg hover:brightness-95"
              >
                <Plus className="size-4" />
                Crear Nuevo Plan
              </Button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="flex size-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-red-400 md:hidden"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </header>

        {errorAdmin && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-950/40 px-4 py-2.5 text-xs text-red-300">
            {errorAdmin}
          </div>
        )}

        {/* METRICAS DE FACTURACIÓN & NEGOCIO */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-sm backdrop-blur-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-bold">Empresas Activas</span>
              <Building className="size-4 text-orange" />
            </div>
            <p className="mt-2 text-2xl font-black text-white sm:text-3xl">
              {empresas.filter((e) => e.estado === 'activa').length}
              <span className="text-xs font-medium text-slate-500"> / {empresas.length}</span>
            </p>
            <span className="mt-1 text-xs text-emerald-400 font-bold">Clientes con servicio ON</span>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-sm backdrop-blur-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-bold">MRR Proyectado (COP)</span>
              <DollarSign className="size-4 text-emerald-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-emerald-400 sm:text-3xl">
              {formatearCOP(mrrEstimado)}
            </p>
            <span className="mt-1 text-xs text-slate-400">Ingresos mensuales recurrentes</span>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-sm backdrop-blur-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-bold">Empresas en Prueba</span>
              <Sparkles className="size-4 text-cyan-400" />
            </div>
            <p className="mt-2 text-2xl font-black text-white sm:text-3xl">
              {empresas.filter((e) => e.estado === 'en_prueba').length}
            </p>
            <span className="mt-1 text-xs text-cyan-400">Trials activos</span>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-sm backdrop-blur-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-xs font-bold">Planes Disponibles</span>
              <CreditCard className="size-4 text-orange" />
            </div>
            <p className="mt-2 text-2xl font-black text-white sm:text-3xl">{planes.length}</p>
            <span className="mt-1 text-xs text-slate-400">Ofertas comerciales activas</span>
          </div>
        </div>

        {/* ------------------------------------------------------------------ */}
        {/* PESTAÑA 1: GESTIÓN DE EMPRESAS CLIENTES                            */}
        {/* ------------------------------------------------------------------ */}
        {pestana === 'empresas' && (
          <div className="mt-8 space-y-4">
            {/* Buscador y Filtros */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/40 p-3">
              <div className="relative min-w-[260px] flex-1 sm:max-w-md">
                <Search className="absolute left-3 top-2.5 size-4 text-slate-500" />
                <Input
                  placeholder="Buscar por constructora, NIT o identificador..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="h-9 border-slate-800 bg-slate-950 pl-9 text-xs text-white placeholder:text-slate-500 focus:border-orange"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {(['todos', 'activa', 'en_prueba', 'suspendida'] as const).map((estado) => (
                  <button
                    key={estado}
                    type="button"
                    onClick={() => setFiltroEstado(estado)}
                    className={`rounded-lg px-3 py-1.5 capitalize transition-all ${
                      filtroEstado === estado
                        ? 'bg-slate-800 text-white font-bold ring-1 ring-slate-700'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {estado === 'todos' ? 'Todas' : estado.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {/* Tabla de Empresas */}
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/80 text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5">Empresa Cliente</th>
                      <th className="px-4 py-3.5">Plan de Servicio</th>
                      <th className="px-4 py-3.5">Cupo de Obras</th>
                      <th className="px-4 py-3.5">Identificador (Slug)</th>
                      <th className="px-4 py-3.5">Estado</th>
                      <th className="px-5 py-3.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-medium">
                    {empresasFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          No se encontraron empresas con los criterios seleccionados.
                        </td>
                      </tr>
                    ) : (
                      empresasFiltradas.map((org) => {
                        const planActual = planes.find((p) => p.id === org.plan_id)
                        return (
                          <tr key={org.id} className="transition-colors hover:bg-slate-800/40">
                            <td className="px-5 py-3.5">
                              <div className="font-bold text-white">{org.nombre}</div>
                              <span className="text-xs text-slate-400">
                                {org.nit_rut ? `NIT: ${org.nit_rut}` : 'Sin NIT'}
                              </span>
                            </td>

                            <td className="px-4 py-3.5">
                              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200">
                                {planActual?.nombre || org.plan_id.replace('plan_', '')}
                              </span>
                              <p className="mt-0.5 text-xs text-emerald-400">
                                {formatearCOP(planActual?.precio_cop_mes || 199000)}/mes
                              </p>
                            </td>

                            <td className="px-4 py-3.5 text-slate-300">
                              Hasta {org.limite_obras_activas || planActual?.limite_obras || 5} obras
                            </td>

                            <td className="px-4 py-3.5 font-mono text-slate-400">{org.slug}</td>

                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-extrabold uppercase ${
                                  org.estado === 'activa'
                                    ? 'bg-emerald-950/60 text-emerald-400 ring-1 ring-emerald-500/30'
                                    : org.estado === 'en_prueba'
                                      ? 'bg-cyan-950/60 text-cyan-400 ring-1 ring-cyan-500/30'
                                      : 'bg-red-950/60 text-red-400 ring-1 ring-red-500/30'
                                }`}
                              >
                                <span
                                  className={`size-1.5 rounded-full ${
                                    org.estado === 'activa'
                                      ? 'bg-emerald-400'
                                      : org.estado === 'en_prueba'
                                        ? 'bg-cyan-400'
                                        : 'bg-red-400'
                                  }`}
                                />
                                {org.estado.replace('_', ' ')}
                              </span>
                            </td>

                            <td className="px-5 py-3.5 text-right">
                              <div className="flex justify-end gap-2">
                              {isSupabaseConfigured && (
                                <Button
                                  variant="outline"
                                  onClick={() => setEmpresaInvitar(org)}
                                  className="h-8 min-h-8 gap-1.5 border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-300 hover:border-orange hover:text-orange"
                                >
                                  <UserPlus className="size-3.5" /> Invitar administrador
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                onClick={() => toggleEstado(org)}
                                className={`h-8 gap-1.5 px-3 text-xs font-bold transition-all ${
                                  org.estado === 'activa'
                                    ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-red-500 hover:text-red-400'
                                    : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40'
                                }`}
                              >
                                <Power className="size-3.5" />
                                {org.estado === 'activa' ? 'Suspender Servicio' : 'Activar Servicio'}
                              </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* PESTAÑA 2: CONFIGURADOR DE PLANES Y OFERTA COMERCIAL               */}
        {/* ------------------------------------------------------------------ */}
        {pestana === 'planes' && (
          <div className="mt-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Planes Comerciales de Avanxapp</h3>
                <p className="text-xs text-slate-400">
                  Define los precios, límites y características que podrán contratar las constructoras.
                </p>
              </div>
              <Button
                onClick={() => setModalPlan(true)}
                className="h-9 gap-1.5 bg-orange px-3 text-xs font-bold text-white hover:brightness-95"
              >
                <Plus className="size-4" /> Crear Nuevo Plan
              </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {planes.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg backdrop-blur-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <h4 className="text-base font-bold text-white">{p.nombre}</h4>
                      <span className="rounded-full bg-orange/10 px-2 py-0.5 text-xs font-extrabold text-orange uppercase">
                        Activo
                      </span>
                    </div>

                    <div className="mt-3">
                      <span className="text-2xl font-black text-white">{formatearCOP(p.precio_cop_mes)}</span>
                      <span className="text-xs text-slate-400 font-medium"> / mes</span>
                    </div>

                    <ul className="mt-4 space-y-2 border-t border-slate-800/80 pt-4 text-xs text-slate-300">
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-emerald-400" />
                        Hasta <strong className="text-white">{p.limite_obras} obras</strong> activas
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-emerald-400" />
                        Hasta <strong className="text-white">{p.limite_usuarios} ingenieros</strong> / miembros
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="size-3.5 text-emerald-400" />
                        <strong className="text-white">{p.limite_storage_gb} GB</strong> de almacenamiento en la nube
                      </li>
                      <li className="flex items-center gap-2">
                        {p.soporte_3d ? (
                          <Check className="size-3.5 text-emerald-400" />
                        ) : (
                          <X className="size-3.5 text-slate-500" />
                        )}
                        Visor 3D y Renders 360° incluidos
                      </li>
                      <li className="flex items-center gap-2">
                        {p.soporte_ia ? (
                          <Check className="size-3.5 text-emerald-400" />
                        ) : (
                          <X className="size-3.5 text-slate-500" />
                        )}
                        Groq IA (Whisper LPU + Llama 3)
                      </li>
                    </ul>
                  </div>

                  <p className="mt-5 text-xs text-slate-500 border-t border-slate-800/60 pt-3">
                    ID Plan: {p.id}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {empresaInvitar && (
        <InvitarAdminDialog empresa={empresaInvitar} onClose={() => setEmpresaInvitar(null)} />
      )}

      {/* MODAL 1: DAR DE ALTA EMPRESA */}
      <Dialog
        open={modalEmpresa}
        onClose={() => setModalEmpresa(false)}
        title="Dar de Alta Nueva Constructora / Empresa"
        description="Aprovisiona una nueva organización para otorgarle acceso a Avanxapp."
      >
        <div className="grid gap-3">
          <Field label="Razón Social / Nombre Comercial" htmlFor="org-nombre">
            <Input
              id="org-nombre"
              placeholder="Ej. Constructora Hábitat S.A.S."
              value={nombreEmpresa}
              onChange={(e) => setNombreEmpresa(e.target.value)}
            />
          </Field>

          <Field label="NIT / RUT de la Empresa" htmlFor="org-nit">
            <Input
              id="org-nit"
              placeholder="Ej. 901.458.120-1"
              value={nitEmpresa}
              onChange={(e) => setNitEmpresa(e.target.value)}
            />
          </Field>

          <Field label="Identificador Único (Slug)" htmlFor="org-slug">
            <Input
              id="org-slug"
              placeholder="constructora-habitat"
              value={slugEmpresa}
              onChange={(e) => setSlugEmpresa(e.target.value)}
            />
          </Field>

          <Field label="Plan Comercial Asignado" htmlFor="org-plan">
            <select
              id="org-plan"
              value={planParaEmpresa}
              onChange={(e) => setPlanParaEmpresa(e.target.value)}
              className="w-full rounded-sm border border-gray-300 p-2 text-sm text-navy"
            >
              {planes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} — {formatearCOP(p.precio_cop_mes)}/mes (Hasta {p.limite_obras} obras)
                </option>
              ))}
            </select>
          </Field>

          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="w-1/3" onClick={() => setModalEmpresa(false)}>
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-orange text-white hover:brightness-95"
              onClick={handleCrearEmpresa}
            >
              Aprovisionar Empresa
            </Button>
          </div>
        </div>
      </Dialog>

      {/* MODAL 2: CREAR NUEVO PLAN COMERCIAL */}
      <Dialog
        open={modalPlan}
        onClose={() => setModalPlan(false)}
        title="Crear Nuevo Plan de Suscripción"
        description="Configura una nueva tarifa y límites para ofrecer a tus clientes B2B."
      >
        <div className="grid gap-3">
          <Field label="Nombre Comercial del Plan" htmlFor="plan-nom">
            <Input
              id="plan-nom"
              placeholder="Ej. Plan Arquitectos & Diseñadores"
              value={nuevoPlanNombre}
              onChange={(e) => setNuevoPlanNombre(e.target.value)}
            />
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Precio Mensual (COP)" htmlFor="plan-pre">
              <Input
                id="plan-pre"
                type="number"
                placeholder="199000"
                value={nuevoPlanPrecio}
                onChange={(e) => setNuevoPlanPrecio(e.target.value)}
              />
            </Field>

            <Field label="Límite Obras Activas" htmlFor="plan-obr">
              <Input
                id="plan-obr"
                type="number"
                placeholder="10"
                value={nuevoPlanObras}
                onChange={(e) => setNuevoPlanObras(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Límite Usuarios / Ing." htmlFor="plan-usr">
              <Input
                id="plan-usr"
                type="number"
                placeholder="5"
                value={nuevoPlanUsuarios}
                onChange={(e) => setNuevoPlanUsuarios(e.target.value)}
              />
            </Field>

            <Field label="Almacenamiento (GB)" htmlFor="plan-sto">
              <Input
                id="plan-sto"
                type="number"
                placeholder="20"
                value={nuevoPlanStorage}
                onChange={(e) => setNuevoPlanStorage(e.target.value)}
              />
            </Field>
          </div>

          <div className="rounded-sm border border-gray-200 bg-gray-50 p-2.5 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={nuevoPlan3D}
                onChange={(e) => setNuevoPlan3D(e.target.checked)}
                className="size-4 rounded text-orange"
              />
              Habilitar Visor 3D y Renders 360°
            </label>

            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                checked={nuevoPlanIA}
                onChange={(e) => setNuevoPlanIA(e.target.checked)}
                className="size-4 rounded text-orange"
              />
              Habilitar Copiloto Groq IA (Whisper + Llama 3)
            </label>
          </div>

          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="w-1/3" onClick={() => setModalPlan(false)}>
              Cancelar
            </Button>
            <Button
              className="w-2/3 bg-orange text-white hover:brightness-95"
              onClick={handleCrearPlan}
            >
              Publicar Nuevo Plan
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
