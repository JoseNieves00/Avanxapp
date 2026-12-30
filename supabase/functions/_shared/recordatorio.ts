/** A quién recordarle el reporte del día y cómo firmar el aviso (Web Push sin contenido). */

export const ROLES_QUE_REPORTAN = ['org_admin', 'ingeniero', 'campo']

const SERVICIOS_PUSH =
  /^https:\/\/([a-z0-9-]+\.)*(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//

export const endpointPermitido = (endpoint: string) => SERVICIOS_PUSH.test(endpoint)

/** `YYYY-MM-DD` en Colombia. */
export const fechaBogota = (ahora: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora)

/** Colombia no cambia de hora: el día empieza siempre a las 05:00 UTC. */
export const inicioDelDiaBogota = (ahora: Date) => new Date(`${fechaBogota(ahora)}T00:00:00-05:00`).toISOString()

export interface Suscripcion {
  id: string
  user_id: string
  endpoint: string
  ultimo_envio: string | null
}

export interface Contexto {
  miembros: { user_id: string; organizacion_id: string; rol: string }[]
  /** Organizaciones que no están suspendidas y tienen alguna obra activa. */
  organizacionesConObra: Set<string>
  /** Quienes ya enviaron un reporte hoy. */
  yaReportaron: Set<string>
  hoy: string
}

export function destinatarios(suscripciones: Suscripcion[], ctx: Contexto): Suscripcion[] {
  const habilitados = new Set(
    ctx.miembros
      .filter((m) => ROLES_QUE_REPORTAN.includes(m.rol) && ctx.organizacionesConObra.has(m.organizacion_id))
      .map((m) => m.user_id),
  )
  return suscripciones.filter(
    (s) =>
      habilitados.has(s.user_id) &&
      !ctx.yaReportaron.has(s.user_id) &&
      s.ultimo_envio !== ctx.hoy &&
      endpointPermitido(s.endpoint),
  )
}

const aBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

const desdeBase64Url = (texto: string) =>
  Uint8Array.from(atob(texto.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** Cabecera `Authorization` VAPID (RFC 8292) para el servicio dueño del endpoint. */
export async function autorizacionVapid(
  endpoint: string,
  privada: JsonWebKey,
  contacto: string,
  ahora = new Date(),
): Promise<string> {
  const codificar = (valor: unknown) => aBase64Url(new TextEncoder().encode(JSON.stringify(valor)))
  const datos = `${codificar({ typ: 'JWT', alg: 'ES256' })}.${codificar({
    aud: new URL(endpoint).origin,
    exp: Math.floor(ahora.getTime() / 1000) + 12 * 60 * 60,
    sub: contacto,
  })}`
  const clave = await crypto.subtle.importKey('jwk', privada, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clave, new TextEncoder().encode(datos))
  const publica = new Uint8Array([4, ...desdeBase64Url(privada.x!), ...desdeBase64Url(privada.y!)])
  return `vapid t=${datos}.${aBase64Url(new Uint8Array(firma))}, k=${aBase64Url(publica)}`
}
