import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/input'
import type { Organizacion } from '@/lib/db'
import { invitarMiembroEquipo } from '@/lib/equipo'

/** Primer acceso de una empresa: después, su administrador invita al resto desde Cuenta. */
export function InvitarAdminDialog({ empresa, onClose }: { empresa: Organizacion; onClose: () => void }) {
  const [nombre, setNombre] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creado, setCreado] = useState<{ clave: string | null } | null>(null)
  const [copiada, setCopiada] = useState(false)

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
    if (creado?.clave && !copiada && !confirm('¿Ya anotaste la contraseña temporal? No se vuelve a mostrar.')) return
    onClose()
  }

  return (
    <Dialog open onClose={cerrar} title="Invitar administrador" description={empresa.nombre}>
      {creado ? (
        <div className="grid gap-3">
          <Alert variant="success" title={`${nombre.trim()} ya administra esta empresa.`} />
          {creado.clave ? (
            <>
              <p className="text-sm text-gray-600">
                Entrégale esta contraseña temporal. Deberá cambiarla al entrar y no se vuelve a mostrar.
              </p>
              <p className="rounded-sm border border-gray-200 bg-gray-50 p-3 text-center font-mono text-lg font-bold text-navy select-all">
                {creado.clave}
              </p>
              <Button
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(creado.clave!)
                  setCopiada(true)
                }}
              >
                {copiada ? '✓ Copiada' : 'Copiar contraseña'}
              </Button>
            </>
          ) : (
            <p className="text-sm text-gray-600">Ya tenía cuenta: entra con su contraseña de siempre.</p>
          )}
          <Button onClick={cerrar}>Listo</Button>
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
