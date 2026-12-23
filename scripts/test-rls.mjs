/**
 * Pruebas de integración RLS con dos organizaciones (org_a vs org_b) + rol cliente + anon.
 * Uso: SUPABASE_SERVICE_ROLE_KEY=... npm run test:rls
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx === -1) continue
    const key = trimmed.slice(0, idx).trim()
    const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '')
    if (!(key in process.env)) process.env[key] = val
  }
}

loadEnv()

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !anonKey || !serviceKey) {
  console.error(
    'Faltan variables de entorno: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY.',
  )
  process.exit(1)
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

const suffix = randomUUID().slice(0, 8)
const orgA = randomUUID()
const orgB = randomUUID()
const obraA = randomUUID()
const password = `RlsTest!${suffix}`

const createdUsers = []

async function createTestUser(label, orgId, rol) {
  const email = `rls-${label}-${suffix}@avanxapp.invalid`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre_completo: `Test ${label}` },
  })
  assert.ifError(error)
  createdUsers.push(data.user.id)

  const { error: profErr } = await admin.from('usuarios_perfil').insert({
    id: data.user.id,
    email,
    nombre_completo: `Test ${label}`,
    is_super_admin: false,
  })
  assert.ifError(profErr)

  const { error: memErr } = await admin.from('organizacion_miembros').insert({
    organizacion_id: orgId,
    user_id: data.user.id,
    rol,
  })
  assert.ifError(memErr)

  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: signErr } = await client.auth.signInWithPassword({ email, password })
  assert.ifError(signErr)
  return { id: data.user.id, client }
}

async function main() {
  try {
    // 1. Anon no debe poder leer ninguna obra ni tabla sensible
    for (const tabla of ['obras', 'organizaciones', 'obra_etapas', 'obra_adicionales']) {
      const { data, error } = await anon.from(tabla).select('id').limit(5)
      if (!error) {
        assert.equal(data?.length ?? 0, 0, `Anon no debería ver filas en ${tabla}`)
      }
    }
    console.log('✓ 1. Cliente anónimo bloqueado en todas las tablas')

    // 2. Crear dos organizaciones y una obra en Org A
    const { error: orgErr } = await admin.from('organizaciones').insert([
      { id: orgA, nombre: `Org A ${suffix}`, slug: `org-a-${suffix}` },
      { id: orgB, nombre: `Org B ${suffix}`, slug: `org-b-${suffix}` },
    ])
    assert.ifError(orgErr)

    const { error: obraErr } = await admin.from('obras').insert({
      id: obraA,
      organizacion_id: orgA,
      nombre: `Obra Privada A ${suffix}`,
      cliente_nombre: 'Cliente A',
    })
    assert.ifError(obraErr)

    const userA = await createTestUser('ing-a', orgA, 'ingeniero')
    const userB = await createTestUser('ing-b', orgB, 'ingeniero')
    const clienteA = await createTestUser('cli-a', orgA, 'cliente')

    // 3. Ingeniero A ve su obra y puede crear incidencia
    const { data: obrasA, error: readAErr } = await userA.client.from('obras').select('id').eq('id', obraA)
    assert.ifError(readAErr)
    assert.equal(obrasA?.length, 1, 'Ingeniero A debe ver la obra de Org A')
    console.log('✓ 2. Ingeniero A accede a su propia organización')

    // 4. Ingeniero B NO ve la obra de Org A ni puede insertar en ella
    const { data: obrasB } = await userB.client.from('obras').select('id').eq('id', obraA)
    assert.equal(obrasB?.length ?? 0, 0, 'Ingeniero B NO debe ver obras de Org A')

    const { error: insertBErr } = await userB.client.from('obra_etapas').insert({
      id: randomUUID(),
      obra_id: obraA,
      nombre: 'Intento cruzado',
      peso: 10,
    })
    assert.ok(insertBErr, 'Ingeniero B NO debe poder escribir en obras de Org A')
    console.log('✓ 3. Aislamiento entre Org A y Org B verificado')

    // 5. Cliente A puede leer su obra, pero NO puede crear/modificar obras
    const { data: obrasCli } = await clienteA.client.from('obras').select('id').eq('id', obraA)
    assert.equal(obrasCli?.length, 1, 'Cliente A debe poder leer su obra')

    const { error: insertCliErr } = await clienteA.client.from('obras').insert({
      id: randomUUID(),
      organizacion_id: orgA,
      nombre: 'Intento cliente',
      cliente_nombre: 'X',
    })
    assert.ok(insertCliErr, 'Rol cliente NO debe poder crear obras')
    console.log('✓ 4. Rol cliente restringido a solo lectura')

    console.log('\nTodas las pruebas de aislamiento RLS pasaron.')
  } finally {
    await admin.from('obras').delete().eq('id', obraA)
    await admin.from('organizaciones').delete().in('id', [orgA, orgB])
    for (const uid of createdUsers) {
      await admin.auth.admin.deleteUser(uid)
    }
  }
}

main().catch((err) => {
  console.error('Fallo en pruebas RLS:', err)
  process.exit(1)
})
