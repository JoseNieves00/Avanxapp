import { useEffect } from 'react'
import type { EntityTable } from 'dexie'
import { db, type OutboxItem, type SyncTable } from '@/lib/db'
import { AVISO_RETIRADO, fueRetirado } from '@/lib/membresia'
import { cerrarSesion } from '@/lib/sesion'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { useOnlineStatus } from '@/hooks/use-online-status'
import { procesarReportesDeVoz } from '@/lib/voz'

export interface SyncResult {
  synced: number
  failed: number
  skipped: boolean
}

const TABLE_COLUMNS: Partial<Record<SyncTable, readonly string[]>> = {
  organizaciones: [
    'id',
    'nombre',
    'slug',
    'nit_rut',
    'logo_url',
    'color_primario',
    'color_secundario',
    'plan_id',
    'estado',
    'limite_obras_activas',
    'limite_usuarios',
    'storage_usado_mb',
    'created_at',
    'updated_at',
  ],
  obras: [
    'id',
    'organizacion_id',
    'nombre',
    'tipo_proyecto',
    'cliente_nombre',
    'cliente_telefono',
    'cliente_email',
    'direccion',
    'fecha_inicio',
    'fecha_fin_estimada',
    'estado',
    'modelo_visual_tipo',
    'modelo_visual_url',
    'config_visual',
    'modulos_activos',
    'token_cliente',
    'notas',
    'entregado_a_conformidad',
    'entregado_cliente_nombre',
    'entregado_at',
    'entregado_notas',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  obra_etapas: [
    'id',
    'obra_id',
    'nombre',
    'descripcion',
    'orden',
    'peso',
    'tipo_medicion',
    'cantidad_total',
    'cantidad_acumulada',
    'unidad_medida',
    'checklists_items',
    'porcentaje',
    'estado',
    'fecha_inicio_estimada',
    'fecha_fin_estimada',
    'materiales_suministros',
    'deleted_at',
    'created_at',
    'updated_at',
  ],
  diario_obra_entradas: [
    'id',
    'obra_id',
    'etapa_id',
    'ingeniero_id',
    'tipo',
    'cantidad_reportada',
    'porcentaje_calculado',
    'nota_tecnica',
    'resumen_cliente_ia',
    'clima',
    'personal_activo',
    'latitud',
    'longitud',
    'estado_revision',
    'motivo_revision',
    'captured_at',
    'created_at',
  ],
  diario_fotos: [
    'id',
    'entrada_id',
    'obra_id',
    'storage_path',
    'thumb_path',
    'anotaciones',
    'captured_at',
  ],
  obra_adicionales: [
    'id',
    'obra_id',
    'titulo',
    'descripcion',
    'costo_adicional',
    'tiempo_adicional_dias',
    'foto_url',
    'estado',
    'aprobado_at',
    'aprobado_por_nombre',
    'created_at',
    'updated_at',
  ],
  obra_compras: [
    'id',
    'obra_id',
    'etapa_id',
    'registrado_por',
    'concepto',
    'categoria',
    'proveedor_nombre',
    'monto_cop',
    'fecha',
    'factura_url',
    'notas',
    'created_at',
  ],
  obra_incidencias: [
    'id',
    'obra_id',
    'etapa_id',
    'titulo',
    'descripcion',
    'severidad',
    'estado',
    'responsable_nombre',
    'fecha_limite',
    'cerrada_at',
    'created_at',
    'updated_at',
  ],
  solicitudes_material: [
    'id',
    'obra_id',
    'etapa_id',
    'proveedor_id',
    'solicitante_id',
    'material_nombre',
    'cantidad',
    'unidad',
    'estado',
    'notas',
    'aprobado_por',
    'aprobado_at',
    'created_at',
    'updated_at',
  ],
  materiales: [
    'id',
    'organizacion_id',
    'nombre',
    'unidad',
    'stock_minimo',
    'categoria',
    'created_at',
    'deleted_at',
  ],
  consumos: [
    'id',
    'obra_id',
    'material_id',
    'etapa_id',
    'cantidad',
    'fecha',
    'nota',
    'captured_at',
    'device_id',
    'idempotency_key',
  ],
  proveedores: [
    'id',
    'organizacion_id',
    'nombre',
    'especialidad',
    'contacto',
    'telefono',
    'direccion',
    'notas',
    'created_at',
    'deleted_at',
  ],
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let cola: Promise<unknown> = Promise.resolve()

function pickColumns(table: SyncTable, row: Record<string, unknown>): Record<string, unknown> {
  const allowed = TABLE_COLUMNS[table]
  if (!allowed) return row
  const out: Record<string, unknown> = {}
  for (const key of allowed) {
    if (key in row && row[key] !== undefined) {
      out[key] = row[key]
    }
  }
  return out
}

async function resolveUserOrgId(userId: string): Promise<string | null> {
  const { data } = await supabase
    .from('organizacion_miembros')
    .select('organizacion_id')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()
  return data?.organizacion_id ?? null
}

async function pushItem(
  item: OutboxItem,
  userId: string,
  userOrgId: string | null,
): Promise<void> {
  const allowedCols = TABLE_COLUMNS[item.table]
  if (!allowedCols) {
    throw new Error(`La tabla "${item.table}" aún no existe en el servidor.`)
  }

  const row = pickColumns(item.table, item.row)

  if (item.table === 'obras' || item.table === 'materiales' || item.table === 'proveedores') {
    const orgId = typeof row.organizacion_id === 'string' ? row.organizacion_id : ''
    if (!UUID_RE.test(orgId) && userOrgId) {
      row.organizacion_id = userOrgId
    }
  }

  if (item.table === 'diario_obra_entradas' && item.op === 'insert' && !row.ingeniero_id) {
    row.ingeniero_id = userId
  }

  if (item.table === 'obra_compras' && !row.registrado_por) {
    row.registrado_por = userId
  }

  if (item.table === 'solicitudes_material' && !row.solicitante_id) {
    row.solicitante_id = userId
  }

  if (item.op === 'delete') {
    const id = typeof row.id === 'string' ? row.id : ''
    if (!id) throw new Error('Registro sin id para eliminar.')
    const { error } = await supabase.from(item.table).delete().eq('id', id)
    if (error) throw new Error(error.message)
    return
  }

  if (item.op === 'update') {
    const { id, ...cambios } = row
    const { error } = await supabase.from(item.table).update(cambios).eq('id', String(id))
    if (error) throw new Error(error.message)
  } else {
    const { error } = await supabase
      .from(item.table)
      .upsert(row, { onConflict: 'id', ignoreDuplicates: item.op === 'insert' })
    if (error) throw new Error(error.message)
  }

  if (item.table === 'obras') await pushPresupuesto(item)
}

/** El presupuesto vive en `obra_finanzas`, que el rol de campo no puede leer. */
async function pushPresupuesto(item: OutboxItem): Promise<void> {
  const { id, presupuesto_estimado } = item.row
  if (presupuesto_estimado === undefined) return
  const { error } = await supabase
    .from('obra_finanzas')
    .upsert(
      { obra_id: id, presupuesto_estimado, updated_at: new Date().toISOString() },
      { onConflict: 'obra_id', ignoreDuplicates: item.op === 'insert' },
    )
  if (error) throw new Error(error.message)
}

async function syncMediaQueue(userOrgId: string | null): Promise<{ synced: number; failed: number }> {
  const pending = await db.mediaQueue.where('status').anyOf(['pending', 'error', 'uploading']).toArray()
  let synced = 0
  let failed = 0

  for (const item of pending) {
    if (item.id === undefined || item.entity !== 'diario_foto') continue
    try {
      await db.mediaQueue.update(item.id, { status: 'uploading' })
      const foto = await db.diario_fotos.get(item.entityId)
      if (!foto) {
        await db.mediaQueue.update(item.id, { status: 'done' })
        continue
      }

      const obra = await db.obras.get(foto.obra_id)
      const orgId = obra?.organizacion_id && UUID_RE.test(obra.organizacion_id)
        ? obra.organizacion_id
        : userOrgId

      if (!orgId) {
        throw new Error('Sin organizacion_id para subir la foto.')
      }

      const ext = item.blob.type.includes('png') ? 'png' : item.blob.type.includes('webp') ? 'webp' : 'jpg'
      const storagePath = foto.storage_path || `${orgId}/${foto.obra_id}/${foto.id}.${ext}`

      const { error: uploadErr } = await supabase.storage
        .from('obra-fotos')
        .upload(storagePath, item.blob, {
          contentType: item.blob.type || 'image/jpeg',
        })
      // Un reintento puede encontrar el archivo ya subido: no es un error.
      if (uploadErr && !/exists|duplicate/i.test(uploadErr.message)) throw new Error(uploadErr.message)

      const { error: dbErr } = await supabase.from('diario_fotos').upsert(
        {
          id: foto.id,
          entrada_id: foto.entrada_id,
          obra_id: foto.obra_id,
          storage_path: storagePath,
          thumb_path: foto.thumb_path ?? null,
          anotaciones: foto.anotaciones ?? [],
          captured_at: foto.captured_at,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      if (dbErr) throw new Error(dbErr.message)

      await db.diario_fotos.update(foto.id, { storage_path: storagePath })
      await db.mediaQueue.update(item.id, { status: 'done' })
      synced += 1
    } catch (err) {
      failed += 1
      await db.mediaQueue.update(item.id, {
        status: 'error',
        attempts: (item.attempts ?? 0) + 1,
        lastError: err instanceof Error ? err.message : 'No se pudo subir la foto',
      })
    }
  }

  return { synced, failed }
}

/**
 * Mezcla lo del servidor sobre lo local sin borrar campos que solo existen en el
 * dispositivo (fotos sin subir) y sin pisar registros con cambios pendientes.
 */
async function mezclar(
  tabla: EntityTable<{ id: string }, 'id'>,
  filas: { id: string }[],
  bloqueados: Set<string> | undefined,
): Promise<void> {
  const nuevas = bloqueados ? filas.filter((f) => !bloqueados.has(f.id)) : filas
  if (nuevas.length === 0) return
  const locales = await tabla.bulkGet(nuevas.map((f) => f.id))
  await tabla.bulkPut(nuevas.map((fila, i) => ({ ...locales[i], ...fila })))
}

async function pullFromServer(): Promise<void> {
  const pendientes = new Map<SyncTable, Set<string>>()
  for (const item of await db.outbox.toArray()) {
    const id = typeof item.row.id === 'string' ? item.row.id : null
    if (!id) continue
    const set = pendientes.get(item.table) ?? new Set<string>()
    set.add(id)
    pendientes.set(item.table, set)
  }

  // Sin filtrar `deleted_at`: así los borrados suaves llegan a los demás dispositivos.
  const consultas = [
    ['organizaciones', db.organizaciones, supabase.from('organizaciones').select('*')],
    ['obras', db.obras, supabase.from('obras').select('*')],
    ['obra_etapas', db.etapas, supabase.from('obra_etapas').select('*')],
    ['diario_obra_entradas', db.diario_entradas, supabase.from('diario_obra_entradas').select('*').order('captured_at', { ascending: false }).limit(500)],
    ['diario_fotos', db.diario_fotos, supabase.from('diario_fotos').select('*').order('captured_at', { ascending: false }).limit(500)],
    ['obra_adicionales', db.adicionales, supabase.from('obra_adicionales').select('*')],
    ['obra_compras', db.compras, supabase.from('obra_compras').select('*').order('fecha', { ascending: false }).limit(1000)],
    ['obra_incidencias', db.incidencias, supabase.from('obra_incidencias').select('*').order('created_at', { ascending: false }).limit(500)],
    ['solicitudes_material', db.solicitudesMaterial, supabase.from('solicitudes_material').select('*').order('created_at', { ascending: false }).limit(500)],
    ['proveedores', db.proveedores, supabase.from('proveedores').select('*')],
    ['materiales', db.materiales, supabase.from('materiales').select('*')],
    ['consumos', db.consumos, supabase.from('consumos').select('*').order('captured_at', { ascending: false }).limit(1000)],
  ] as const

  const respuestas = await Promise.all(consultas.map(([, , consulta]) => consulta))

  for (const [i, [nombre, tabla]] of consultas.entries()) {
    let filas = (respuestas[i].data ?? []) as { id: string; captured_at?: string; created_at?: string }[]
    // El servidor no guarda `created_at` en consumos; la app ordena por ese campo.
    if (nombre === 'consumos') filas = filas.map((f) => ({ ...f, created_at: f.created_at ?? f.captured_at }))
    await mezclar(tabla as unknown as EntityTable<{ id: string }, 'id'>, filas, pendientes.get(nombre))
  }

  const { data: finanzas } = await supabase.from('obra_finanzas').select('obra_id, presupuesto_estimado')
  for (const fila of finanzas ?? []) {
    if (pendientes.get('obras')?.has(fila.obra_id)) continue
    await db.obras.update(fila.obra_id, { presupuesto_estimado: Number(fila.presupuesto_estimado) })
  }
}

async function ejecutarSync(options: { pull?: boolean }): Promise<SyncResult> {
  if (!isSupabaseConfigured || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, failed: 0, skipped: true }
  }

  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id
  if (!userId) {
    return { synced: 0, failed: 0, skipped: true }
  }

  // Sacado del equipo: lo guardado aquí ya no le corresponde y el servidor no lo recibiría.
  if (await fueRetirado(userId)) {
    sessionStorage.setItem(AVISO_RETIRADO, '1')
    await cerrarSesion()
    return { synced: 0, failed: 0, skipped: true }
  }

  const items = await db.outbox.orderBy('id').toArray()
  const userOrgId = await resolveUserOrgId(userId)
  let synced = 0
  let failed = 0

  for (const item of items) {
    if (item.id === undefined) continue
    try {
      await pushItem(item, userId, userOrgId)
      await db.outbox.delete(item.id)
      synced += 1
    } catch (err) {
      failed += 1
      await db.outbox.update(item.id, {
        attempts: (item.attempts ?? 0) + 1,
        lastError: err instanceof Error ? err.message : 'Error de sincronización',
      })
    }
  }

  const mediaResult = await syncMediaQueue(userOrgId)
  synced += mediaResult.synced
  failed += mediaResult.failed

  if (options.pull) {
    await pullFromServer()
  }

  // Aparte: transcribir puede tardar y no debe frenar lo demás.
  void procesarReportesDeVoz().then((listos) => {
    if (listos > 0) void syncOutbox()
  })

  return { synced, failed, skipped: false }
}

/** Las llamadas se encadenan: lo guardado durante un envío no se queda esperando. */
export function syncOutbox(options: { pull?: boolean } = {}): Promise<SyncResult> {
  const turno = cola.then(() => ejecutarSync(options))
  cola = turno.catch(() => {})
  return turno
}

export function useAutoSync(enabled: boolean) {
  const online = useOnlineStatus()

  useEffect(() => {
    if (!enabled || !online || !isSupabaseConfigured) return

    void syncOutbox({ pull: true })
    const interval = setInterval(() => {
      void syncOutbox({ pull: true })
    }, 30_000)

    return () => clearInterval(interval)
  }, [enabled, online])
}
