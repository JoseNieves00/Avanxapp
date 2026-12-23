import { createFileRoute, Link } from '@tanstack/react-router'
import { Logo } from '@/components/logo'

export const Route = createFileRoute('/terminos')({
  component: TerminosPage,
})

function TerminosPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 text-sm text-gray-700">
      <Logo className="mb-6 text-2xl" />
      <h1 className="text-2xl font-black text-navy">Términos y Condiciones de Uso</h1>
      <p className="mt-1 text-xs text-gray-500">Última actualización: diciembre de 2026</p>

      <div className="mt-6 space-y-4 leading-relaxed">
        <section>
          <h2 className="font-bold text-navy">1. Objeto del servicio</h2>
          <p>
            Avanxapp es una herramienta digital para el control de avance, bitácora fotográfica,
            gastos y comunicación con clientes en proyectos de construcción y remodelación.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-navy">2. Responsabilidad sobre la información</h2>
          <p>
            Cada empresa cliente es responsable de la veracidad de los reportes, presupuestos,
            adicionales e imágenes registradas por su equipo, así como del uso autorizado de los
            datos de sus clientes finales.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-navy">3. Aprobaciones y actas digitales</h2>
          <p>
            Las aprobaciones de adicionales y actas de conformidad registradas en el portal del
            cliente generan un registro inmutable con fecha, hora, nombre del titular y huella
            criptográfica del contenido aprobado.
          </p>
        </section>
      </div>

      <div className="mt-8 border-t pt-4">
        <Link to="/login" className="text-xs font-bold text-orange hover:underline">
          ← Volver a iniciar sesión
        </Link>
      </div>
    </div>
  )
}
