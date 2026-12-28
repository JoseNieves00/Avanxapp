import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { RefreshCw } from 'lucide-react'
import { PendientesDialog } from '@/components/pendientes-dialog'
import { useOnlineStatus } from '@/hooks/use-online-status'
import { db } from '@/lib/db'
import { syncOutbox } from '@/lib/sync'

export function ConnectionBadge() {
  const online = useOnlineStatus()
  const [syncing, setSyncing] = useState(false)
  const [verPendientes, setVerPendientes] = useState(false)
  const pendingCount = useLiveQuery(
    async () => {
      const [outboxCount, mediaCount] = await Promise.all([
        db.outbox.count(),
        db.mediaQueue.where('status').anyOf(['pending', 'error', 'uploading']).count(),
      ])
      return outboxCount + mediaCount
    },
    [],
  ) ?? 0

  async function sincronizar() {
    if (!online || syncing) return
    setSyncing(true)
    try {
      await syncOutbox({ pull: true })
    } finally {
      setSyncing(false)
    }
  }

  function alTocar() {
    if (pendingCount > 0) setVerPendientes(true)
    void sincronizar()
  }

  return (
    <>
      {verPendientes && (
        <PendientesDialog onClose={() => setVerPendientes(false)} onReintentar={() => void sincronizar()} />
      )}
      <button
        type="button"
        onClick={alTocar}
        title={pendingCount > 0 ? 'Ver lo pendiente por enviar' : undefined}
        className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-extrabold text-gray-700"
      >
        <span
          className={online ? 'size-2 rounded-full bg-success' : 'size-2 rounded-full bg-warning'}
          aria-hidden="true"
        />
        <span>{online ? 'En línea' : 'Sin conexión'}</span>
        {pendingCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-orange/15 px-1.5 py-0.5 text-xs font-black text-orange">
            <RefreshCw className={`size-2.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {pendingCount}
          </span>
        )}
      </button>
    </>
  )
}
