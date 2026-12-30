/**
 * Genera las claves de Web Push y el secreto del cron, y los guarda en Supabase.
 * Los valores privados no se imprimen ni quedan en el repositorio.
 *
 *   node scripts/configurar-recordatorios.mjs
 *
 * Requiere `npx supabase login`. Con --forzar reemplaza las claves existentes
 * (cada teléfono tendría que activar los recordatorios otra vez).
 */
import { execFileSync } from 'node:child_process'
import { randomBytes, webcrypto } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROYECTO = 'lvwfomibndlonierkccr'
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const archivoPublico = path.join(raiz, 'src/lib/vapid.ts')

const actual = readFileSync(archivoPublico, 'utf8')
if (!actual.includes("= ''") && !process.argv.includes('--forzar')) {
  console.error('Ya hay claves configuradas. Usa --forzar solo si quieres reemplazarlas.')
  process.exit(1)
}

const par = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const privada = await webcrypto.subtle.exportKey('jwk', par.privateKey)
const publica = Buffer.from(await webcrypto.subtle.exportKey('raw', par.publicKey)).toString('base64url')
const secreto = randomBytes(32).toString('hex')

const carpeta = mkdtempSync(path.join(tmpdir(), 'avanx-'))
const supabase = (...args) =>
  execFileSync('npx', ['--no-install', 'supabase', ...args], { cwd: raiz, stdio: 'pipe' })

try {
  const env = path.join(carpeta, 'secretos.env')
  writeFileSync(
    env,
    `VAPID_PRIVATE_JWK=${Buffer.from(JSON.stringify(privada)).toString('base64')}\nREMINDER_CRON_SECRET=${secreto}\n`,
    { mode: 0o600 },
  )
  supabase('secrets', 'set', '--env-file', env, `--remote=${PROYECTO}`, '--yes')

  const sql = path.join(carpeta, 'vault.sql')
  writeFileSync(
    sql,
    `DO $$
DECLARE existente UUID;
BEGIN
  SELECT id INTO existente FROM vault.secrets WHERE name = 'recordatorio_cron';
  IF existente IS NULL THEN
    PERFORM vault.create_secret('${secreto}', 'recordatorio_cron');
  ELSE
    PERFORM vault.update_secret(existente, '${secreto}');
  END IF;
END $$;
`,
    { mode: 0o600 },
  )
  supabase('db', 'query', `--remote=${PROYECTO}`, '--file', sql, '--yes')

  writeFileSync(archivoPublico, actual.replace(/(VAPID_PUBLIC_KEY: string = )'[^']*'/, `$1'${publica}'`))
  console.log('Listo: secretos guardados en Supabase y clave pública escrita en src/lib/vapid.ts.')
} catch (error) {
  const detalle = String(error.stderr ?? error.message).replaceAll(secreto, '[secreto]')
  console.error(`No se pudo configurar:\n${detalle}`)
  process.exitCode = 1
} finally {
  rmSync(carpeta, { recursive: true, force: true })
}
