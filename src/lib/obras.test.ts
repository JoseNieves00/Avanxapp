import { describe, expect, it } from 'vitest'
import {
  PLANTILLA_METALISTERIA,
  PLANTILLA_REMODELACION,
  agregarConPeso,
  fechaEntregaAjustada,
  programarFases,
  repartirPesos,
  calcularAvance,
  calcularAvanceProgramado,
  calcularDiasAtraso,
  evaluarEstadoObra,
  normalizarTelefono,
  validarNuevaObra,
  type NuevaObraInput,
} from '@/lib/obras'
import type { Etapa } from '@/lib/db'

const base: NuevaObraInput = {
  nombre: 'Casa Gómez',
  cliente_nombre: 'Ana Gómez',
  cliente_telefono: '300 123 4567',
  direccion: '',
  notas: '',
  etapas: PLANTILLA_REMODELACION,
}

describe('normalizarTelefono', () => {
  it('normaliza un celular con espacios a E.164', () => {
    expect(normalizarTelefono('300 123 4567')).toBe('+573001234567')
  })

  it('acepta el prefijo 57 y lo deja una sola vez', () => {
    expect(normalizarTelefono('+57 300 123 4567')).toBe('+573001234567')
    expect(normalizarTelefono('573001234567')).toBe('+573001234567')
  })

  it('acepta teléfonos fijos colombianos', () => {
    expect(normalizarTelefono('601 123 4567')).toBe('+576011234567')
  })

  it('rechaza números inválidos o vacíos', () => {
    expect(normalizarTelefono('12345')).toBeNull()
    expect(normalizarTelefono('4001234567')).toBeNull()
    expect(normalizarTelefono('')).toBeNull()
  })
})

describe('validarNuevaObra', () => {
  it('acepta la plantilla por defecto', () => {
    expect(validarNuevaObra(base)).toEqual([])
  })

  it('exige nombre', () => {
    const errores = validarNuevaObra({ ...base, nombre: ' ' })
    expect(errores.some((error) => error.campo === 'nombre')).toBe(true)
  })

  it('valida el teléfono del cliente si viene', () => {
    const errores = validarNuevaObra({
      ...base,
      cliente_telefono: '123',
    })
    expect(errores.some((error) => error.campo === 'cliente_telefono')).toBe(true)
  })

  it('exige que los pesos sumen 100', () => {
    const errores = validarNuevaObra({
      ...base,
      etapas: [{ nombre: 'Solo una', peso: 80 }],
    })
    expect(errores.some((error) => error.campo === 'etapas')).toBe(true)
  })
})

describe('pesos y fechas de fases', () => {
  const suma = (fases: { peso: number }[]) => Math.round(fases.reduce((t, f) => t + f.peso, 0) * 100) / 100

  it('siempre deja los pesos en 100 al repartir, agregar o quitar', () => {
    expect(suma(repartirPesos([{ peso: 1 }, { peso: 1 }, { peso: 1 }]))).toBe(100)
    expect(suma(repartirPesos(PLANTILLA_REMODELACION.slice(1)))).toBe(100)
    expect(suma(agregarConPeso(PLANTILLA_METALISTERIA, { nombre: 'Extra', peso: 0 }))).toBe(100)
    expect(repartirPesos([])).toEqual([])
  })

  it('reparte el plazo de la obra entre las fases según su peso', () => {
    expect(programarFases('2026-12-01', '2026-12-11', [70, 30])).toEqual([
      { inicio: '2026-12-01', fin: '2026-12-08' },
      { inicio: '2026-12-08', fin: '2026-12-11' },
    ])
    expect(programarFases('2026-12-11', '2026-12-01', [100])).toEqual([])
  })

  it('corre la entrega solo con los adicionales aprobados', () => {
    const adicionales = [
      { estado: 'aprobado', tiempo_adicional_dias: 3 },
      { estado: 'pendiente', tiempo_adicional_dias: 10 },
    ]
    expect(fechaEntregaAjustada('2026-12-30', adicionales)).toBe('2027-01-02')
    expect(fechaEntregaAjustada(null, adicionales)).toBeNull()
  })

  it('rechaza una entrega anterior al inicio', () => {
    const errores = validarNuevaObra({ ...base, fecha_inicio: '2026-12-10', fecha_fin_estimada: '2026-12-01' })
    expect(errores.map((e) => e.campo)).toContain('fechas')
  })
})

describe('calcularAvance', () => {  const etapa = (peso: number, porcentaje: number): Etapa => ({
    id: crypto.randomUUID(),
    obra_id: 'obra',
    nombre: `Etapa ${peso}`,
    orden: 1,
    peso,
    tipo_medicion: 'cantidad',
    cantidad_total: 100,
    cantidad_acumulada: porcentaje,
    unidad_medida: 'm2',
    checklists_items: [],
    porcentaje,
    estado: porcentaje >= 100 ? 'completada' : 'en_progreso',
    deleted_at: null,
    client_updated_at: '2026-11-05T00:00:00.000Z',
  })

  it('calcula el promedio ponderado', () => {
    expect(calcularAvance([etapa(60, 100), etapa(40, 0)])).toBe(60)
    expect(calcularAvance([etapa(50, 50), etapa(50, 100)])).toBe(75)
  })

  it('devuelve 0 sin etapas o con peso total 0', () => {
    expect(calcularAvance([])).toBe(0)
    expect(calcularAvance([etapa(0, 50)])).toBe(0)
  })

  it('ignora etapas eliminadas', () => {
    const eliminada = { ...etapa(50, 100), deleted_at: '2026-11-05' }
    expect(calcularAvance([etapa(50, 100), eliminada])).toBe(100)
  })
})

describe('cronograma y atrasos', () => {
  const etapaConFechas = (
    peso: number,
    porcentaje: number,
    inicio: string,
    fin: string,
  ): Etapa => ({
    id: crypto.randomUUID(),
    obra_id: 'obra',
    nombre: `Etapa ${peso}`,
    orden: 1,
    peso,
    tipo_medicion: 'cantidad',
    cantidad_total: 100,
    cantidad_acumulada: porcentaje,
    unidad_medida: 'm2',
    checklists_items: [],
    porcentaje,
    estado: porcentaje >= 100 ? 'completada' : 'en_progreso',
    fecha_inicio_estimada: inicio,
    fecha_fin_estimada: fin,
    deleted_at: null,
    client_updated_at: '2026-11-05T00:00:00.000Z',
  })

  it('calcula avance programado ponderado por fase', () => {
    const hoy = new Date(2026, 11, 11) // 2026-12-11
    const etapas = [
      etapaConFechas(50, 100, '2026-12-01', '2026-12-11'), // 100% programado
      etapaConFechas(50, 0, '2026-12-11', '2026-12-21'), // 0% programado
    ]
    expect(calcularAvanceProgramado({ fecha_inicio: null, fecha_fin_estimada: null }, etapas, hoy)).toBe(50)
  })

  it('detecta días de atraso cuando hay una fase vencida sin completar', () => {
    const hoy = new Date(2026, 11, 15) // 2026-12-15
    const etapas = [etapaConFechas(100, 60, '2026-12-01', '2026-12-10')]
    expect(calcularDiasAtraso({ fecha_fin_estimada: null, estado: 'activa' }, etapas, hoy)).toBe(5)
  })

  it('no marca atraso si la obra ya fue entregada', () => {
    const hoy = new Date(2026, 11, 15)
    const etapas = [etapaConFechas(100, 60, '2026-12-01', '2026-12-10')]
    expect(calcularDiasAtraso({ fecha_fin_estimada: '2026-12-10', estado: 'entregada' }, etapas, hoy)).toBe(0)
  })

  it('evalúa estado en_riesgo cuando hay atraso o desvío >= 15%', () => {
    const hoy = new Date(2026, 11, 15)
    const etapas = [etapaConFechas(100, 40, '2026-12-01', '2026-12-10')]
    const res = evaluarEstadoObra({ fecha_inicio: null, fecha_fin_estimada: null, estado: 'activa' }, etapas, {}, hoy)
    expect(res.alerta).toBe('en_riesgo')
    expect(res.diasAtraso).toBe(5)
    expect(res.desvioPorcentaje).toBe(-60)
    expect(res.motivos).toEqual(['5 días de atraso en Etapa 100'])
  })

  it('explica por qué una obra necesita atención', () => {
    const hoy = new Date(2026, 11, 15, 12)
    const res = evaluarEstadoObra(
      { fecha_inicio: null, fecha_fin_estimada: null, estado: 'activa' },
      [],
      {
        reportes: [{ captured_at: '2026-12-10T12:00:00', estado_revision: 'pendiente' }],
        adicionales: [{ estado: 'pendiente', created_at: '2026-12-11T12:00:00', tiempo_adicional_dias: 0 }],
        incidenciasAbiertas: 1,
      },
      hoy,
    )
    expect(res.alerta).toBe('atencion')
    expect(res.motivos).toEqual([
      'Sin reporte hace 5 días',
      '1 reporte por revisar',
      'Adicional sin respuesta hace 4 días',
      '1 incidencia abierta',
    ])
  })
})
