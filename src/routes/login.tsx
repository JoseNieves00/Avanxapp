import { useEffect, useState } from 'react'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { mustChangePassword, resolveLoginEmail, useAuthSession } from '@/lib/auth'
import { AVISO_RETIRADO } from '@/lib/membresia'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'

export const Route = createFileRoute('/login')({
  component: LoginPage,
})

function LoginPage() {
  const navigate = useNavigate()
  const { session, loading: sessionLoading } = useAuthSession()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retirado, setRetirado] = useState(() => sessionStorage.getItem(AVISO_RETIRADO) === '1')

  useEffect(() => {
    if (sessionLoading || !session) return
    if (mustChangePassword(session)) {
      void navigate({ to: '/cambiar-clave', replace: true })
    } else {
      void navigate({ to: '/', replace: true })
    }
  }, [session, sessionLoading, navigate])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!isSupabaseConfigured) {
      setError('Falta configurar Supabase en las variables de entorno.')
      return
    }

    const email = resolveLoginEmail(identifier)
    if (!email) {
      setError('Escribe un teléfono colombiano válido o tu correo.')
      return
    }
    if (!password) {
      setError('Escribe tu contraseña.')
      return
    }

    setError(null)
    sessionStorage.removeItem(AVISO_RETIRADO)
    setRetirado(false)
    setSubmitting(true)
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (authError || !data.session) {
        setError('Teléfono/correo o contraseña incorrectos.')
        return
      }

      if (mustChangePassword(data.session)) {
        void navigate({ to: '/cambiar-clave', replace: true })
      } else {
        void navigate({ to: '/', replace: true })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 grid gap-2">
        <Logo className="text-3xl" />
        <p className="text-sm text-gray-500">
          Tecnología que avanza contigo.
        </p>
      </div>

      <h1 className="text-2xl font-extrabold tracking-tight text-navy">
        Entrar a tu cuenta
      </h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">
        Usa el teléfono o correo con el que te registró el administrador.
      </p>

      {retirado && (
        <Alert
          variant="danger"
          title="Ya no haces parte del equipo de esa empresa. Borramos sus datos de este teléfono."
          className="mb-4"
        />
      )}

      <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
        <Field label="Teléfono o correo" htmlFor="phone">
          <Input
            id="phone"
            name="phone"
            type="text"
            inputMode="email"
            autoComplete="username"
            placeholder="300 000 0000 o correo@empresa.com"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            disabled={submitting}
          />
        </Field>

        <Field label="Contraseña" htmlFor="password">
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Tu contraseña"
              className="pr-12"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={submitting}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-0 grid w-12 place-items-center text-gray-500"
              aria-label={
                showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
              }
            >
              {showPassword ? (
                <EyeOff className="size-5" aria-hidden="true" />
              ) : (
                <Eye className="size-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </Field>

        {error ? <Alert variant="danger" title={error} /> : null}

        <Button type="submit" size="lg" disabled={submitting}>
          <LogIn className="size-5" aria-hidden="true" />
          {submitting ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-gray-500">
        ¿No puedes entrar? Pídele al administrador que restablezca tu
        contraseña.
      </p>
      <p className="mt-3 text-center text-xs text-gray-400">
        Al ingresar aceptas los{' '}
        <Link to="/terminos" className="underline hover:text-navy">
          Términos
        </Link>{' '}
        y la{' '}
        <Link to="/privacidad" className="underline hover:text-navy">
          Política de Datos (Ley 1581)
        </Link>
        .
      </p>
    </div>
  )
}
