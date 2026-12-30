import { assert, assertEquals } from '@std/assert'
import { autorizacionVapid, destinatarios, endpointPermitido, inicioDelDiaBogota } from './recordatorio.ts'

const sus = (user_id: string, extra = {}) => ({
  id: user_id,
  user_id,
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  ultimo_envio: null,
  ...extra,
})

Deno.test('avisa solo a quien puede reportar y no lo ha hecho hoy', () => {
  const miembro = (user_id: string, rol = 'campo', organizacion_id = 'o1') => ({ user_id, rol, organizacion_id })
  const lista = destinatarios(
    [sus('falta'), sus('reporto'), sus('avisado', { ultimo_envio: '2026-12-28' }), sus('cliente'), sus('sinObra')],
    {
      miembros: [miembro('falta'), miembro('reporto'), miembro('avisado'), miembro('cliente', 'cliente'), miembro('sinObra', 'campo', 'o2')],
      organizacionesConObra: new Set(['o1']),
      yaReportaron: new Set(['reporto']),
      hoy: '2026-12-28',
    },
  )
  assertEquals(lista.map((s) => s.user_id), ['falta'])
})

Deno.test('solo acepta los servicios de push de los navegadores', () => {
  assert(endpointPermitido('https://web.push.apple.com/abc'))
  assert(!endpointPermitido('https://fcm.googleapis.com.ejemplo.test/abc'))
  assert(!endpointPermitido('https://169.254.169.254/latest'))
})

Deno.test('el día empieza a medianoche de Bogotá', () => {
  assertEquals(inicioDelDiaBogota(new Date('2026-12-29T03:00:00Z')), '2026-12-28T05:00:00.000Z')
})

Deno.test('firma un JWT VAPID que el servicio puede verificar', async () => {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const cabecera = await autorizacionVapid(
    'https://web.push.apple.com/abc',
    await crypto.subtle.exportKey('jwk', par.privateKey),
    'https://ejemplo.test',
  )
  const [, jwt] = cabecera.match(/^vapid t=([^,]+), k=.+$/)!
  const [h, p, f] = jwt.split('.')
  const bytes = (t: string) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  assert(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      par.publicKey,
      bytes(f),
      new TextEncoder().encode(`${h}.${p}`),
    ),
  )
  assertEquals(JSON.parse(new TextDecoder().decode(bytes(p))).aud, 'https://web.push.apple.com')
})
