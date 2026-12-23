import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { phoneToAuthEmail } from '../../supabase/functions/_shared/phone.ts'

/**
 * Convierte un identificador de login (teléfono colombiano o correo)
 * al correo usado por Supabase Auth. Devuelve `null` si no es válido.
 */
export function resolveLoginEmail(identifier: string): string | null {
  const trimmed = identifier.trim()
  if (!trimmed) return null

  if (trimmed.includes('@')) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
    return emailOk ? trimmed.toLowerCase() : null
  }

  const domain = import.meta.env.VITE_AUTH_EMAIL_DOMAIN || undefined
  return phoneToAuthEmail(trimmed, domain)
}

export function mustChangePassword(session: Session | null): boolean {
  if (!session) return false
  return Boolean(session.user.user_metadata?.must_change_password)
}

export function useAuthSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false)
      return
    }

    let active = true

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session ?? null)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  return { session, loading }
}
