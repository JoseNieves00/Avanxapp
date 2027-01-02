import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import type { Organizacion } from '@/lib/db'
import { invitarMiembroEquipo } from '@/lib/equipo'
import { enlaceWhatsApp, mensajeInvitacion } from '@/lib/invitacion'

/** Primer acceso de una empresa: después, su administrador invita al resto desde Cuenta. */
export function InvitarAdminDialog({ empresa, onClose }: { empresa: Organizacion; onClose: () => void }) {
  const [nombre, setNombre] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creado, setCreado] = useState<{ clave: string | null } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [entregada, setEntregada] = useState(false)

  const invitacion = () => ({ nombre: nombre.trim(), identifier: identifier.trim(), clave: creado?.clave ?? null })

  async function invitar(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setEnviando(true)
    try {
      const { temp_password } = await invitarMiembroEquipo({
        organizacionId: empresa.id,
        nombre: nombre.trim(),
        identifier: identifier.trim(),
        rol: 'org_admin',
      })
      setCreado({ clave: temp_password })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo invitar al administrador.')
    } finally {
      setEnviando(false)
    }
  }

  /** La contraseña temporal se muestra una sola vez: un toque fuera no puede botarla. */
  function cerrar() {
    if (creado?.clave && !entregada && !confirm('¿Cerrar sin enviar el acceso? La contraseña temporal no se vuelve a mostrar.')) return
    onClose()
  }

  return (
    <Dialog open onClose={cerrar} title="Invitar administrador" description={empresa.nombre}>
      {creado ? (
        <div className="grid gap-3">
          <Alert variant="success" title={`${nombre.trim()} ya administra esta empresa.`} />
          <p className="text-sm text-gray-600">
            {creado.clave
              ? 'Envíale el acceso ahora: la contraseña temporal no se vuelve a mostrar.'
              : 'Ya tenía cuenta: entra con su contraseña de siempre.'}
          </p>
          {creado.clave && (
            <p className="rounded-sm border border-gray-200 bg-gray-50 p-3 text-center font-mono text-lg font-bold text-navy select-all">
              {creado.clave}
            </p>
          )}
          <Button
            className="bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => {
              window.open(enlaceWhatsApp(invitacion(), window.location.origin), '_blank')
              setEntregada(true)
            }}
          >
            <MessageCircle className="size-4" /> Enviar por WhatsApp
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(mensajeInvitacion(invitacion(), window.location.origin))
              setEntregada(true)
              setCopiado(true)
            }}
          >
            {copiado ? '✓ Copiado' : 'Copiar mensaje'}
          </Button>
          <Button variant="ghost" onClick={cerrar}>Listo</Button>
        </div>
      ) : (
        <form className="grid gap-3" onSubmit={invitar}>
          <Field label="Nombre completo" htmlFor="adm-nombre">
            <Input id="adm-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Teléfono o correo" htmlFor="adm-id">
            <Input
              id="adm-id"
              placeholder="300 000 0000 o correo@empresa.com"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              autoComplete="off"
            />
          </Field>
          {error && <Alert variant="danger" title={error} />}
          <Button type="submit" disabled={enviando || !nombre.trim() || !identifier.trim()}>
            {enviando ? 'Invitando...' : 'Invitar administrador'}
          </Button>
        </form>
      )}
    </Dialog>
  )
}
