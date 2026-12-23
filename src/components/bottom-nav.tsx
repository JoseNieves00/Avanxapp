import { Link, useRouterState } from '@tanstack/react-router'
import {
  Building2,
  Package,
  Truck,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { usePermisos } from '@/lib/rol'

const items: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Proyectos', icon: Building2 },
  { to: '/materiales', label: 'Suministros', icon: Package },
  { to: '/proveedores', label: 'Proveedores', icon: Truck },
  { to: '/cuenta', label: 'Cuenta', icon: UserRound },
]

export function BottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { supervisa } = usePermisos()
  const visibles = items.filter((item) => supervisa || item.to !== '/proveedores')

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-100 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto flex max-w-3xl">
        {visibles.map(({ to, label, icon: Icon }) => {
          const active = to === '/' ? pathname === '/' : pathname.startsWith(to)
          return (
            <li key={to} className="flex-1">
              <Link
                to={to}
                aria-current={active ? 'page' : undefined}
                className={
                  'flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-bold ' +
                  (active ? 'text-orange' : 'text-gray-500')
                }
              >
                <Icon className="size-6" aria-hidden="true" />
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
