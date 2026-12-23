import { describe, expect, it } from 'vitest'
import type { DiarioEntrada, Etapa, Obra, ObraAdicional, ObraCompra, ObraIncidencia } from '@/lib/db'
import { generarTextoInformeSemanal } from './informe'

const obraBase: Obra = {
  id: 'obra-1',
  organizacion_id: 'org-1',
  nombre: 'Remodelación Apto 502',
  tipo_proyecto: 'remodelacion',
  cliente_nombre: 'Ana Gómez',
  cliente_telefono: '',
  direccion: '',
  notas: '',
  presupuesto_estimado: 10_000_000,
  estado: 'activa',
  modelo_visual_tipo: 'ninguno',
  modulos_activos: {
    fotos: true,
    materiales: false,
    portal_cliente: true,
    adicionales: true,
    visor_3d: false,
  },
  token_cliente: 'abc',
  created_at: '2026-12-01T00:00:00.000Z',
  client_updated_at: '2026-12-01T00:00:00.000Z',
  deleted_at: null,
}

const etapasBase: Etapa[] = [
  {
    id: 'et-1',
    obra_id: 'obra-1',
    nombre: 'Enchape',
    orden: 1,
    peso: 100,
    tipo_medicion: 'cantidad',
    cantidad_total: 100,
    cantidad_acumulada: 50,
    unidad_medida: 'm2',
    checklists_items: [],
    porcentaje: 50,
    estado: 'en_progreso',
    fecha_inicio_estimada: '2026-12-01',
    fecha_fin_estimada: '2026-12-11',
    deleted_at: null,
    client_updated_at: '2026-12-01T00:00:00.000Z',
  },
]

describe('generarTextoInformeSemanal', () => {
  it('incluye avance, programado, actividades, incidencias y enlace', () => {
    const reportes: DiarioEntrada[] = [
      {
        id: 'rep-1',
        obra_id: 'obra-1',
        tipo: 'avance',
        cantidad_reportada: 20,
        porcentaje_calculado: 50,
        nota_tecnica: 'Se instaló cerámica',
        resumen_cliente_ia: 'Avanzamos con la cerámica del baño principal.',
        captured_at: '2026-12-05T15:00:00.000Z',
        created_at: '2026-12-05T15:00:00.000Z',
      },
    ]
    const adicionales: ObraAdicional[] = [
      {
        id: 'ad-1',
        obra_id: 'obra-1',
        titulo: 'Punto eléctrico',
        descripcion: '',
        costo_adicional: 500_000,
        tiempo_adicional_dias: 1,
        estado: 'pendiente',
        created_at: '2026-12-05T15:00:00.000Z',
      },
    ]
    const compras: ObraCompra[] = [
      {
        id: 'c-1',
        obra_id: 'obra-1',
        concepto: 'Pegante',
        categoria: 'material',
        monto_cop: 2_000_000,
        fecha: '2026-12-05',
        created_at: '2026-12-05T15:00:00.000Z',
      },
    ]
    const incidencias: ObraIncidencia[] = [
      {
        id: 'inc-1',
        obra_id: 'obra-1',
        titulo: 'Falta llave de paso',
        severidad: 'alta',
        estado: 'abierta',
        responsable_nombre: 'Ing. Carlos',
        created_at: '2026-12-05T15:00:00.000Z',
      },
    ]

    const texto = generarTextoInformeSemanal({
      obra: obraBase,
      etapas: etapasBase,
      reportes,
      adicionales,
      compras,
      incidencias,
      portalUrl: 'https://avanxapp.com/v/token',
      incluirCostosInternos: true,
      hoy: new Date(2026, 11, 6),
    })

    expect(texto).toContain('Remodelación Apto 502')
    expect(texto).toContain('*Avance general:* 50%')
    expect(texto).toContain('*Programado a hoy:* 50%')
    expect(texto).toContain('Avanzamos con la cerámica del baño principal.')
    expect(texto).toContain('Pendientes por aprobar: 1')
    expect(texto).toContain('Falta llave de paso (Ing. Carlos)')
    expect(texto).toContain('20%')
    expect(texto).toContain('https://avanxapp.com/v/token')
    expect(texto).toContain('Hecho con Avanxapp')
  })
})
