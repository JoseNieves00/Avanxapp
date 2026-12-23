import { encolar } from '@/lib/outbox'
import {
  db,
  type Etapa,
  type ModeloVisualTipo,
  type ModulosActivos,
  type Obra,
  type TipoProyecto,
} from '@/lib/db'

export interface MaterialPlantilla {
  nombre: string
  cantidad_estimada: number
  unidad: string
}

export interface EtapaPlantilla {
  nombre: string
  peso: number
  cantidad_total?: number
  unidad_medida?: string
  materiales?: MaterialPlantilla[]
}

export interface PlantillaPersonalizada {
  id: string
  nombre: string
  tipo: TipoProyecto
  descripcion?: string
  etapas: EtapaPlantilla[]
}

export const PLANTILLA_COCINA_PREMIUM: EtapaPlantilla[] = [
  {
    nombre: 'Desmonte y adecuaciones hidrosanitarias y de gas',
    peso: 15,
    cantidad_total: 12,
    unidad_medida: 'ml',
    materiales: [
      { nombre: 'Tubería y accesorios PVC/CPVC', cantidad_estimada: 6, unidad: 'ml' },
      { nombre: 'Puntos de gas y manguera certificada', cantidad_estimada: 1, unidad: 'und' },
    ],
  },
  {
    nombre: 'Adecuación de puntos eléctricos (isla, horno, campana)',
    peso: 15,
    cantidad_total: 8,
    unidad_medida: 'pto',
    materiales: [
      { nombre: 'Cableado calibre 12 y tomas GFCI', cantidad_estimada: 8, unidad: 'und' },
    ],
  },
  {
    nombre: 'Enchape de muros y salpicadero (Splashback)',
    peso: 20,
    cantidad_total: 18,
    unidad_medida: 'm2',
    materiales: [
      { nombre: 'Porcelanato / Cerámica rectificada', cantidad_estimada: 20, unidad: 'm2' },
      { nombre: 'Pega enchape blanco flexible', cantidad_estimada: 4, unidad: 'bultos' },
    ],
  },
  {
    nombre: 'Fabricación e instalación de mueble bajo y alto',
    peso: 25,
    cantidad_total: 9,
    unidad_medida: 'ml',
    materiales: [
      { nombre: 'Módulos en melamina RH hidrófuga 15mm', cantidad_estimada: 9, unidad: 'ml' },
      { nombre: 'Bisagras y rieles de cierre lento', cantidad_estimada: 24, unidad: 'und' },
    ],
  },
  {
    nombre: 'Suministro e instalación de mesón en cuarzo / granito',
    peso: 15,
    cantidad_total: 6,
    unidad_medida: 'ml',
    materiales: [
      { nombre: 'Plancha de cuarzo blanco calacatta', cantidad_estimada: 6, unidad: 'ml' },
      { nombre: 'Lavaplatos submontar en acero inoxidable', cantidad_estimada: 1, unidad: 'und' },
    ],
  },
  {
    nombre: 'Instalación de grifería, electrodomésticos y aseo',
    peso: 10,
    cantidad_total: 1,
    unidad_medida: 'gl',
    materiales: [
      { nombre: 'Grifería monocontrol extensible', cantidad_estimada: 1, unidad: 'und' },
      { nombre: 'Campana extractora y cubierta', cantidad_estimada: 2, unidad: 'und' },
    ],
  },
]

export const PLANTILLA_REMODELACION: EtapaPlantilla[] = [
  {
    nombre: 'Demoliciones y desmontes',
    peso: 15,
    cantidad_total: 80,
    unidad_medida: 'm2',
    materiales: [{ nombre: 'Costales de escombros y lonas', cantidad_estimada: 40, unidad: 'und' }],
  },
  {
    nombre: 'Redes hidrosanitarias y eléctricas',
    peso: 20,
    cantidad_total: 45,
    unidad_medida: 'ml',
    materiales: [
      { nombre: 'Tubería hidráulica 1/2" RDE 9', cantidad_estimada: 10, unidad: 'tubos' },
      { nombre: 'Tubería sanitaria 3" y 2"', cantidad_estimada: 6, unidad: 'tubos' },
    ],
  },
  {
    nombre: 'Muros drywall y pañetes',
    peso: 15,
    cantidad_total: 90,
    unidad_medida: 'm2',
    materiales: [
      { nombre: 'Placas de yeso Drywall standard', cantidad_estimada: 30, unidad: 'und' },
      { nombre: 'Perfiles canal y parante', cantidad_estimada: 45, unidad: 'und' },
    ],
  },
  {
    nombre: 'Pisos y enchapes',
    peso: 20,
    cantidad_total: 75,
    unidad_medida: 'm2',
    materiales: [
      { nombre: 'Piso porcelanato rectificado', cantidad_estimada: 85, unidad: 'm2' },
      { nombre: 'Pegante para porcelanato', cantidad_estimada: 18, unidad: 'bultos' },
    ],
  },
  {
    nombre: 'Pintura y carpintería',
    peso: 20,
    cantidad_total: 120,
    unidad_medida: 'm2',
    materiales: [
      { nombre: 'Pintura tipo 1 lavable', cantidad_estimada: 3, unidad: 'cuñetes' },
      { nombre: 'Puertas entableradas con marco', cantidad_estimada: 4, unidad: 'und' },
    ],
  },
  {
    nombre: 'Aseo y entrega final',
    peso: 10,
    cantidad_total: 1,
    unidad_medida: 'gl',
    materiales: [{ nombre: 'Kit de protección y limpieza profunda', cantidad_estimada: 1, unidad: 'gl' }],
  },
]

export const PLANTILLA_OBRA_NUEVA: EtapaPlantilla[] = [
  { nombre: 'Preliminares y excavación', peso: 10, cantidad_total: 150, unidad_medida: 'm3' },
  { nombre: 'Cimentación', peso: 15, cantidad_total: 60, unidad_medida: 'm3' },
  { nombre: 'Estructura en concreto', peso: 25, cantidad_total: 200, unidad_medida: 'm2' },
  { nombre: 'Mampostería y muros', peso: 15, cantidad_total: 280, unidad_medida: 'm2' },
  { nombre: 'Instalaciones técnicas', peso: 15, cantidad_total: 120, unidad_medida: 'ml' },
  { nombre: 'Acabados y carpintería', peso: 15, cantidad_total: 200, unidad_medida: 'm2' },
  { nombre: 'Limpieza y entrega', peso: 5, cantidad_total: 1, unidad_medida: 'global' },
]

export const PLANTILLA_ADECUACIONES: EtapaPlantilla[] = [
  { nombre: 'Desmonte y retiro de instalaciones previas', peso: 15, cantidad_total: 60, unidad_medida: 'm2' },
  { nombre: 'Adecuación de redes y canalizaciones', peso: 25, cantidad_total: 40, unidad_medida: 'ml' },
  { nombre: 'Divisiones ligeras, tabiquería y techos', peso: 25, cantidad_total: 75, unidad_medida: 'm2' },
  { nombre: 'Pintura, enchapes y pisos', peso: 20, cantidad_total: 100, unidad_medida: 'm2' },
  { nombre: 'Iluminación, tomas y remates finales', peso: 15, cantidad_total: 25, unidad_medida: 'pto' },
]

export const PLANTILLA_ACABADOS: EtapaPlantilla[] = [
  { nombre: 'Resanes, estucos y preparación de muros', peso: 20, cantidad_total: 150, unidad_medida: 'm2' },
  { nombre: 'Pisos porcelanato / vinílico / madera', peso: 25, cantidad_total: 80, unidad_medida: 'm2' },
  { nombre: 'Enchapes baños y cocina', peso: 20, cantidad_total: 40, unidad_medida: 'm2' },
  { nombre: 'Pintura general lavable de primera', peso: 15, cantidad_total: 180, unidad_medida: 'm2' },
  { nombre: 'Carpintería arquitectónica y griferías', peso: 20, cantidad_total: 12, unidad_medida: 'und' },
]

export const PLANTILLA_METALISTERIA: EtapaPlantilla[] = [
  { nombre: 'Visita y medidas', peso: 10, cantidad_total: 1, unidad_medida: 'und' },
  { nombre: 'Cotización, anticipo y diseño aprobado', peso: 10, cantidad_total: 1, unidad_medida: 'und' },
  { nombre: 'Corte y soldadura en taller', peso: 35, cantidad_total: 1, unidad_medida: 'und' },
  { nombre: 'Pintura y acabado', peso: 20, cantidad_total: 1, unidad_medida: 'und' },
  { nombre: 'Instalación y entrega', peso: 25, cantidad_total: 1, unidad_medida: 'und' },
]

/**
 * Reparte 100 % entre las fases en proporción a su peso actual (o por igual si
 * no tienen). El último absorbe el redondeo para que la suma sea exacta.
 */
export function repartirPesos<T extends { peso: number }>(fases: T[]): T[] {
  if (fases.length === 0) return []
  const total = fases.reduce((s, f) => s + Math.max(0, Number(f.peso) || 0), 0)
  let asignado = 0
  return fases.map((fase, i) => {
    const peso =
      i === fases.length - 1
        ? redondear(100 - asignado, 2)
        : redondear(total > 0 ? (Math.max(0, Number(fase.peso) || 0) / total) * 100 : 100 / fases.length, 2)
    asignado += peso
    return { ...fase, peso }
  })
}

/** Agrega una fase con una parte justa del peso y ajusta las demás. */
export function agregarConPeso<T extends { peso: number }>(fases: T[], nueva: T): T[] {
  const promedio = fases.length ? fases.reduce((s, f) => s + (Number(f.peso) || 0), 0) / fases.length : 100
  return repartirPesos([...fases, { ...nueva, peso: promedio || 1 }])
}

export function sumarDias(fecha: string, dias: number): string {
  const ms = parseUtcDay(fecha)
  if (ms === null) return fecha
  return new Date(ms + dias * MS_POR_DIA).toISOString().slice(0, 10)
}

/** Reparte el plazo de la obra entre las fases, en orden y según su peso. */
export function programarFases(
  inicio: string,
  fin: string,
  pesos: number[],
): { inicio: string; fin: string }[] {
  const ini = parseUtcDay(inicio)
  const final = parseUtcDay(fin)
  const total = pesos.reduce((s, p) => s + p, 0)
  if (ini === null || final === null || final < ini || !total) return []
  const dias = (final - ini) / MS_POR_DIA
  let acumulado = 0
  return pesos.map((peso) => {
    const desde = sumarDias(inicio, Math.round((acumulado / total) * dias))
    acumulado += peso
    return { inicio: desde, fin: sumarDias(inicio, Math.round((acumulado / total) * dias)) }
  })
}

export function formatearPresupuestoCOP(valor: number): { formateado: string; textoMillones: string } {
  if (!valor || isNaN(valor) || valor <= 0) {
    return { formateado: '$ 0', textoMillones: '' }
  }

  const formateado = `$ ${valor.toLocaleString('es-CO')}`

  let textoMillones = ''
  if (valor >= 1_000_000_000) {
    const milesDeMillones = valor / 1_000_000_000
    textoMillones = `${milesDeMillones % 1 === 0 ? milesDeMillones : milesDeMillones.toFixed(1)} mil millones de pesos COP`
  } else if (valor >= 1_000_000) {
    const millones = valor / 1_000_000
    textoMillones = `${millones % 1 === 0 ? millones : millones.toFixed(1)} millones de pesos COP`
  } else if (valor >= 1_000) {
    const miles = valor / 1_000
    textoMillones = `${miles % 1 === 0 ? miles : miles.toFixed(0)} mil pesos COP`
  }

  return { formateado, textoMillones }
}

export interface NuevaObraInput {
  nombre: string
  tipo_proyecto?: TipoProyecto
  cliente_nombre: string
  cliente_telefono?: string
  cliente_email?: string
  direccion?: string
  notas?: string
  presupuesto_estimado?: number
  fecha_inicio?: string
  fecha_fin_estimada?: string
  modelo_visual_tipo?: ModeloVisualTipo
  modelo_visual_url?: string | null
  modulos_activos?: ModulosActivos
  etapas: EtapaPlantilla[]
}

export interface ObraError {
  campo: string
  mensaje: string
}

export function normalizarTelefono(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (!digits) return null
  const national = digits.startsWith('57') && digits.length > 10 ? digits.slice(2) : digits
  if (!/^[36]\d{9}$/.test(national)) return null
  return `+57${national}`
}

export function redondear(valor: number, decimales = 1): number {
  const factor = 10 ** decimales
  return Math.round(valor * factor) / factor
}

export function parsearFasesCSV(csvTexto: string): EtapaPlantilla[] {
  const lineas = csvTexto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lineas.length <= 1) return []

  const resultado: EtapaPlantilla[] = []
  const inicio = lineas[0].toLowerCase().includes('nombre') || lineas[0].toLowerCase().includes('fase') ? 1 : 0

  for (let i = inicio; i < lineas.length; i++) {
    const partes = lineas[i].split(/[,;\t]/).map((p) => p.trim())
    if (partes[0]) {
      const nombre = partes[0]
      const cantidad = parseFloat(partes[1]) || 100
      const unidad = partes[2] || 'm2'
      const peso = parseFloat(partes[3]) || 0
      resultado.push({
        nombre,
        cantidad_total: cantidad,
        unidad_medida: unidad,
        peso,
      })
    }
  }

  const tienePesos = resultado.some((r) => r.peso > 0)
  if (!tienePesos && resultado.length > 0) {
    const pesoPorFase = redondear(100 / resultado.length)
    resultado.forEach((r) => (r.peso = pesoPorFase))
  }

  return resultado
}

export function validarNuevaObra(input: NuevaObraInput): ObraError[] {
  const errores: ObraError[] = []

  if (!input.nombre || input.nombre.trim().length < 2) {
    errores.push({
      campo: 'nombre',
      mensaje: 'Escribe un nombre de al menos 2 caracteres.',
    })
  }

  if (input.fecha_fin_estimada && input.fecha_inicio && input.fecha_fin_estimada < input.fecha_inicio) {
    errores.push({ campo: 'fechas', mensaje: 'La entrega no puede ser antes del inicio.' })
  }

  if (input.cliente_telefono?.trim() && !normalizarTelefono(input.cliente_telefono)) {
    errores.push({
      campo: 'cliente_telefono',
      mensaje: 'Escribe un teléfono colombiano válido (10 dígitos).',
    })
  }

  const etapasValidas = input.etapas.filter((e) => e.nombre.trim())
  if (etapasValidas.length === 0) {
    errores.push({
      campo: 'etapas',
      mensaje: 'Agrega al menos una fase de trabajo.',
    })
  } else {
    const total = etapasValidas.reduce((sum, etapa) => sum + (Number(etapa.peso) || 0), 0)
    if (Math.abs(total - 100) > 0.01) {
      errores.push({
        campo: 'etapas',
        mensaje: `Los pesos deben sumar 100% (van ${redondear(total)}%).`,
      })
    }
    if (etapasValidas.some((etapa) => (etapa.peso || 0) <= 0)) {
      errores.push({
        campo: 'etapas',
        mensaje: 'Cada etapa necesita un peso mayor que 0.',
      })
    }
  }

  return errores
}

export async function crearObra(input: NuevaObraInput): Promise<Obra> {
  const ahora = new Date().toISOString()
  const telefono = input.cliente_telefono ? normalizarTelefono(input.cliente_telefono) : null

  const modulosDefault: ModulosActivos = {
    fotos: true,
    materiales: false,
    portal_cliente: true,
    adicionales: true,
    visor_3d: true,
  }

  const obra: Obra = {
    id: crypto.randomUUID(),
    nombre: input.nombre.trim(),
    tipo_proyecto: input.tipo_proyecto || 'remodelacion',
    cliente_nombre: input.cliente_nombre?.trim() || 'Cliente General',
    cliente_telefono: telefono,
    cliente_email: input.cliente_email?.trim() || null,
    direccion: input.direccion?.trim() || '',
    presupuesto_estimado: input.presupuesto_estimado || 0,
    fecha_inicio: input.fecha_inicio || ahora.slice(0, 10),
    fecha_fin_estimada: input.fecha_fin_estimada || null,
    estado: 'activa',
    modelo_visual_tipo: input.modelo_visual_url ? input.modelo_visual_tipo || '3d_glb' : 'ninguno',
    modelo_visual_url: input.modelo_visual_url || null,
    modulos_activos: input.modulos_activos || modulosDefault,
    token_cliente: null,
    notas: input.notas?.trim() || '',
    deleted_at: null,
    client_updated_at: ahora,
    created_at: ahora,
  }

  const validas = input.etapas.filter((etapa) => etapa.nombre.trim())
  const fechas = obra.fecha_fin_estimada
    ? programarFases(obra.fecha_inicio!, obra.fecha_fin_estimada, validas.map((e) => e.peso))
    : []

  const etapas: Etapa[] = validas.map((etapa, index) => ({
      id: crypto.randomUUID(),
      obra_id: obra.id,
      nombre: etapa.nombre.trim(),
      orden: index + 1,
      peso: etapa.peso,
      fecha_inicio_estimada: fechas[index]?.inicio ?? null,
      fecha_fin_estimada: fechas[index]?.fin ?? null,
      tipo_medicion: 'cantidad',
      cantidad_total: etapa.cantidad_total || 100,
      cantidad_acumulada: 0,
      unidad_medida: etapa.unidad_medida || 'm2',
      checklists_items: [],
      materiales_suministros: etapa.materiales?.map((m) => ({
        id: crypto.randomUUID(),
        nombre: m.nombre,
        cantidad_estimada: m.cantidad_estimada,
        unidad: m.unidad,
        estado: 'pendiente' as const,
      })) || [],
      porcentaje: 0,
      estado: 'pendiente',
      deleted_at: null,
      client_updated_at: ahora,
    }))

  await db.transaction('rw', db.obras, db.etapas, db.outbox, async () => {
    await db.obras.add(obra)
    await db.etapas.bulkAdd(etapas)
    await encolar('obras', 'upsert', obra)
    for (const etapa of etapas) await encolar('obra_etapas', 'upsert', etapa)
  })

  return obra
}

/** Avance ponderado de las etapas (0–100) */
export function calcularAvance(etapas: Etapa[]): number {
  const activas = etapas.filter((etapa) => !etapa.deleted_at)
  const pesoTotal = activas.reduce((sum, etapa) => sum + (Number(etapa.peso) || 0), 0)
  if (!pesoTotal) return 0
  const avance = activas.reduce(
    (sum, etapa) => sum + (Number(etapa.peso) || 0) * (etapa.porcentaje / 100),
    0,
  )
  return redondear((avance / pesoTotal) * 100)
}

/** «15 de enero de 2027». Las fechas sin hora se leen a mediodía para no retroceder un día. */
export function formatearDia(iso: string): string {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function formatearFecha(iso: string): string {
  try {
    const fecha = new Date(iso)
    return new Intl.DateTimeFormat('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(fecha)
  } catch {
    return iso
  }
}

const MS_POR_DIA = 86_400_000

function parseUtcDay(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return null
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

function todayUtcDay(hoy: Date): number {
  return Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
}

function progresoLineal(inicioMs: number, finMs: number, hoyMs: number): number {
  if (hoyMs <= inicioMs) return 0
  if (hoyMs >= finMs || finMs <= inicioMs) return 100
  return redondear(((hoyMs - inicioMs) / (finMs - inicioMs)) * 100)
}

/**
 * Calcula el porcentaje de avance programado (0–100) a la fecha `hoy`.
 * Prioriza fechas por fase; si no existen, usa las fechas generales de la obra.
 */
export function calcularAvanceProgramado(
  obra: Pick<Obra, 'fecha_inicio' | 'fecha_fin_estimada'>,
  etapas: Etapa[],
  hoy: Date = new Date(),
): number | null {
  const hoyMs = todayUtcDay(hoy)
  const activas = etapas.filter((e) => !e.deleted_at)

  const fasesConFechas = activas.filter(
    (e) => parseUtcDay(e.fecha_inicio_estimada) !== null && parseUtcDay(e.fecha_fin_estimada) !== null,
  )

  if (fasesConFechas.length > 0) {
    const pesoTotal = fasesConFechas.reduce((sum, e) => sum + (Number(e.peso) || 0), 0)
    if (!pesoTotal) return null
    const acumulado = fasesConFechas.reduce((sum, e) => {
      const ini = parseUtcDay(e.fecha_inicio_estimada)!
      const fin = parseUtcDay(e.fecha_fin_estimada)!
      return sum + (Number(e.peso) || 0) * (progresoLineal(ini, fin, hoyMs) / 100)
    }, 0)
    return redondear((acumulado / pesoTotal) * 100)
  }

  const obraIni = parseUtcDay(obra.fecha_inicio)
  const obraFin = parseUtcDay(obra.fecha_fin_estimada)
  if (obraIni === null || obraFin === null) return null
  return progresoLineal(obraIni, obraFin, hoyMs)
}

/**
 * Calcula los días calendario de atraso según fases vencidas sin completar o
 * fecha fin estimada de la obra vencida.
 */
export function calcularDiasAtraso(
  obra: Pick<Obra, 'fecha_fin_estimada' | 'estado'>,
  etapas: Etapa[],
  hoy: Date = new Date(),
): number {
  if (obra.estado === 'entregada' || obra.estado === 'archivada') return 0
  const hoyMs = todayUtcDay(hoy)
  const activas = etapas.filter((e) => !e.deleted_at)
  let maxAtraso = 0

  for (const etapa of activas) {
    if (etapa.porcentaje >= 100) continue
    const finMs = parseUtcDay(etapa.fecha_fin_estimada)
    if (finMs !== null && hoyMs > finMs) {
      const dias = Math.floor((hoyMs - finMs) / MS_POR_DIA)
      if (dias > maxAtraso) maxAtraso = dias
    }
  }

  const avanceReal = calcularAvance(activas)
  if (avanceReal < 100) {
    const obraFinMs = parseUtcDay(obra.fecha_fin_estimada)
    if (obraFinMs !== null && hoyMs > obraFinMs) {
      const dias = Math.floor((hoyMs - obraFinMs) / MS_POR_DIA)
      if (dias > maxAtraso) maxAtraso = dias
    }
  }

  return maxAtraso
}

export interface EstadoObraResumen {
  avanceReal: number
  avanceProgramado: number | null
  diasAtraso: number
  desvioPorcentaje: number | null
  alerta: 'en_riesgo' | 'atencion' | 'al_dia'
  /** Por qué la obra necesita atención, del motivo más grave al menor. */
  motivos: string[]
}

export interface SenalesObra {
  adicionales?: { estado: string; created_at: string; tiempo_adicional_dias: number }[]
  incidenciasAbiertas?: number
  /** `captured_at` de los reportes de la obra. */
  reportes?: { captured_at: string; estado_revision?: string }[]
}

const DIAS_SIN_REPORTE = 3

function diasDesde(iso: string, hoy: Date): number {
  return Math.floor((todayUtcDay(hoy) - todayUtcDay(new Date(iso))) / MS_POR_DIA)
}

/** Los días de los adicionales aprobados corren la entrega, sin editar la fecha pactada. */
export function fechaEntregaAjustada(
  fechaFin: string | null | undefined,
  adicionales: { estado: string; tiempo_adicional_dias: number }[],
): string | null {
  if (!fechaFin) return null
  const dias = adicionales
    .filter((a) => a.estado === 'aprobado')
    .reduce((s, a) => s + (Number(a.tiempo_adicional_dias) || 0), 0)
  return dias ? sumarDias(fechaFin, dias) : fechaFin
}

export function evaluarEstadoObra(
  obra: Pick<Obra, 'fecha_inicio' | 'fecha_fin_estimada' | 'estado'>,
  etapas: Etapa[],
  senales: SenalesObra = {},
  hoy: Date = new Date(),
): EstadoObraResumen {
  const adicionales = senales.adicionales ?? []
  const ajustada = { ...obra, fecha_fin_estimada: fechaEntregaAjustada(obra.fecha_fin_estimada, adicionales) }
  const avanceReal = calcularAvance(etapas)
  const avanceProgramado = calcularAvanceProgramado(ajustada, etapas, hoy)
  const diasAtraso = calcularDiasAtraso(ajustada, etapas, hoy)
  const desvioPorcentaje =
    avanceProgramado !== null ? redondear(avanceReal - avanceProgramado) : null

  const graves: string[] = []
  const leves: string[] = []

  if (obra.estado === 'activa') {
    if (diasAtraso > 0) {
      const atrasada = etapas
        .filter((e) => !e.deleted_at && e.porcentaje < 100 && e.fecha_fin_estimada)
        .sort((a, b) => a.fecha_fin_estimada!.localeCompare(b.fecha_fin_estimada!))[0]
      const dias = `${diasAtraso} día${diasAtraso === 1 ? '' : 's'} de atraso`
      graves.push(atrasada ? `${dias} en ${atrasada.nombre}` : dias)
    } else if (desvioPorcentaje !== null && desvioPorcentaje <= -15) {
      graves.push(`${Math.abs(desvioPorcentaje)} puntos por debajo del plan`)
    } else if (desvioPorcentaje !== null && desvioPorcentaje <= -5) {
      leves.push(`${Math.abs(desvioPorcentaje)} puntos por debajo del plan`)
    }

    const reportes = senales.reportes
    if (reportes) {
      const fechas = reportes.map((r) => r.captured_at).sort()
      const ultimo = fechas[fechas.length - 1]
      if (ultimo && diasDesde(ultimo, hoy) >= DIAS_SIN_REPORTE) {
        leves.push(`Sin reporte hace ${diasDesde(ultimo, hoy)} días`)
      }
    }
  }

  const porRevisar = (senales.reportes ?? []).filter((r) => r.estado_revision === 'pendiente').length
  if (porRevisar) leves.push(`${porRevisar} reporte${porRevisar === 1 ? '' : 's'} por revisar`)

  const sinRespuesta = adicionales.filter((a) => a.estado === 'pendiente')
  if (sinRespuesta.length) {
    const dias = Math.max(...sinRespuesta.map((a) => diasDesde(a.created_at, hoy)))
    leves.push(dias > 0 ? `Adicional sin respuesta hace ${dias} día${dias === 1 ? '' : 's'}` : 'Adicional esperando respuesta')
  }

  const incidencias = senales.incidenciasAbiertas ?? 0
  if (incidencias) leves.push(`${incidencias} incidencia${incidencias === 1 ? '' : 's'} abierta${incidencias === 1 ? '' : 's'}`)

  const alerta = graves.length ? 'en_riesgo' : leves.length ? 'atencion' : 'al_dia'
  return { avanceReal, avanceProgramado, diasAtraso, desvioPorcentaje, alerta, motivos: [...graves, ...leves] }
}

export async function actualizarFechasEtapa(
  etapaId: string,
  fechaInicio: string | null,
  fechaFin: string | null,
): Promise<void> {
  const cambios = {
    fecha_inicio_estimada: fechaInicio || null,
    fecha_fin_estimada: fechaFin || null,
    client_updated_at: new Date().toISOString(),
  }
  await db.transaction('rw', db.etapas, db.outbox, async () => {
    if (!(await db.etapas.update(etapaId, cambios))) return
    await encolar('obra_etapas', 'update', { id: etapaId, ...cambios })
  })
}

/** Corrige los datos de una obra; envía solo lo que cambió. */
export async function actualizarObra(id: string, cambios: Partial<Obra>): Promise<void> {
  const parche = { ...cambios, client_updated_at: new Date().toISOString() }
  await db.transaction('rw', db.obras, db.outbox, async () => {
    if (!(await db.obras.update(id, parche))) return
    await encolar('obras', 'update', { id, ...parche })
  })
}

export interface FaseEditada {
  id: string | null
  nombre: string
  peso: number
  cantidad_total: number
  unidad_medida: string
}

/** Cambia, agrega o retira (borrado suave) las fases de una obra en curso. */
export async function guardarFases(obraId: string, fases: FaseEditada[]): Promise<void> {
  const validas = fases.filter((f) => f.nombre.trim())
  const total = validas.reduce((s, f) => s + (Number(f.peso) || 0), 0)
  if (!validas.length) throw new Error('Deja al menos una fase.')
  if (Math.abs(total - 100) > 0.01) throw new Error(`Los pesos deben sumar 100% (van ${redondear(total)}%).`)
  if (validas.some((f) => !(f.peso > 0) || !(f.cantidad_total > 0))) {
    throw new Error('Cada fase necesita peso y meta mayores que 0.')
  }

  const ahora = new Date().toISOString()
  await db.transaction('rw', db.etapas, db.outbox, async () => {
    const actuales = await db.etapas.where('obra_id').equals(obraId).toArray()
    const conservadas = new Set(validas.map((f) => f.id))

    for (const etapa of actuales) {
      if (etapa.deleted_at || conservadas.has(etapa.id)) continue
      await db.etapas.update(etapa.id, { deleted_at: ahora, client_updated_at: ahora })
      await encolar('obra_etapas', 'update', { id: etapa.id, deleted_at: ahora })
    }

    for (const [i, fase] of validas.entries()) {
      const datos = {
        nombre: fase.nombre.trim(),
        orden: i + 1,
        peso: fase.peso,
        cantidad_total: fase.cantidad_total,
        unidad_medida: fase.unidad_medida,
        client_updated_at: ahora,
      }
      const previa = actuales.find((e) => e.id === fase.id)
      if (previa) {
        const porcentaje = Math.min(100, redondear(((previa.cantidad_acumulada || 0) / fase.cantidad_total) * 100))
        const estado: Etapa['estado'] = porcentaje >= 100 ? 'completada' : porcentaje > 0 ? 'en_progreso' : 'pendiente'
        await db.etapas.update(previa.id, { ...datos, porcentaje, estado })
        await encolar('obra_etapas', 'update', { id: previa.id, ...datos })
      } else {
        const nueva: Etapa = {
          ...datos,
          id: crypto.randomUUID(),
          obra_id: obraId,
          tipo_medicion: 'cantidad',
          cantidad_acumulada: 0,
          checklists_items: [],
          porcentaje: 0,
          estado: 'pendiente',
          deleted_at: null,
        }
        await db.etapas.add(nueva)
        await encolar('obra_etapas', 'upsert', nueva)
      }
    }
  })
}
