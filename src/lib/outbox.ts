import { db, type OutboxOperation, type SyncTable } from '@/lib/db'

/** Encola un cambio local. Llamar dentro de la misma transacción que la escritura. */
export async function encolar(
  table: SyncTable,
  op: OutboxOperation,
  row: object,
): Promise<void> {
  await db.outbox.add({
    table,
    op,
    row: { ...row },
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  })
}
