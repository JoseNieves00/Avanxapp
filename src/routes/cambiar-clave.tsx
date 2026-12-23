import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { KeyRound } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { useAuthSession } from '@/lib/auth'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export const Route = createFileRoute('/cambiar-clave')({
  component: CambiarClavePage,
})

function CambiarClavePage() {
  const navigate = useNavigate()
  const { session, loading: sessionLoading } = useAuthSession()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isSupabaseConfigured || sessionLoading) return
    if (!session) {
      void navigate({ to: '/login', replace: true })
    }
  }, [session, sessionLoading, navigate])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!isSupabaseConfigured) {
      setError('Falta configurar Supabase en las variables de entorno.')
      return
    }
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
        data: { must_change_password: false },
      })

      if (updateError) {
        setError(updateError.message || 'No se pudo actualizar la contraseña.')
        return
      }

      void navigate({ to: '/', replace: true })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Logo className="mb-8 text-3xl" />

      <h1 className="text-2xl font-extrabold tracking-tight text-navy">
        Cambia tu contraseña
      </h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">
        Es tu primer ingreso. Elige una contraseña nueva para continuar.
      </p>

      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        <Field
          label="Contraseña nueva"
          htmlFor="new-password"
          hint="Mínimo 8 caracteres."
        >
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={submitting}
          />
        </Field>

        <Field label="Repite la contraseña" htmlFor="confirm-password">
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            disabled={submitting}
          />
        </Field>

        {error ? <Alert variant="danger" title={error} /> : null}

        <Button type="submit" size="lg" disabled={submitting}>
          <KeyRound className="size-5" aria-hidden="true" />
          {submitting ? 'Guardando...' : 'Guardar y continuar'}
        </Button>
      </form>
    </div>
  )
}
