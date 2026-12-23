import { createFileRoute, Link } from '@tanstack/react-router'
import { Logo } from '@/components/logo'

export const Route = createFileRoute('/privacidad')({
  component: PrivacidadPage,
})

function PrivacidadPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 text-sm text-gray-700">
      <Logo className="mb-6 text-2xl" />
      <h1 className="text-2xl font-black text-navy">
        Política de Tratamiento de Datos Personales (Ley 1581 de 2012)
      </h1>
      <p className="mt-1 text-xs text-gray-500">Última actualización: diciembre de 2026</p>

      <div className="mt-6 space-y-4 leading-relaxed">
        <section>
          <h2 className="font-bold text-navy">1. Finalidad del tratamiento</h2>
          <p>
            Avanxapp recolecta y procesa datos de identificación y contacto (nombre, teléfono,
            correo electrónico, dirección de obra, fotografías de avance y registros de aprobación)
            exclusivamente para gestionar proyectos de construcción, remitir informes de avance y
            dejar trazabilidad de aprobaciones de adicionales y actas de entrega.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-navy">2. Derechos del titular (ARCO)</h2>
          <p>
            De conformidad con la Ley 1581 de 2012 y el Decreto 1377 de 2013 de Colombia, el titular
            puede conocer, actualizar, rectificar y solicitar la supresión de sus datos personales,
            así como revocar la autorización otorgada, escribiendo al administrador de la empresa
            constructora responsable de su obra o al soporte de Avanxapp.
          </p>
        </section>

        <section>
          <h2 className="font-bold text-navy">3. Seguridad y almacenamiento</h2>
          <p>
            Los datos se almacenan con aislamiento lógico por empresa (Row Level Security), los
            enlaces del portal del cliente usan tokens criptográficos con HMAC y las fotografías de
            obra se resguardan en almacenamiento privado mediante URLs firmadas temporales.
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
