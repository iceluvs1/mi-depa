// Ejecutar solo en el computador del dueño. El Worker recibe una sesión
// exclusiva de avisos. Nunca se sube la clave de la cuenta de servicio.
import { readFile, mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { spawnSync } from 'node:child_process'
import { SignJWT, importPKCS8 } from 'jose'
import { firestore } from './firestore.mjs'

async function activate() {
  const { vars: { PROJECT_ID } } = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
  const input = createInterface({ input: process.stdin, output: process.stdout })
  let config, key
  try {
    const path = (await input.question('Ruta del JSON de la cuenta de servicio de avisos → ')).trim().replace(/^["']|["']$/g, '')
    config = JSON.parse(await readFile(resolve(path), 'utf8'))
    if (config.type !== 'service_account' || config.project_id !== PROJECT_ID ||
      !config.client_email?.endsWith('@' + PROJECT_ID + '.iam.gserviceaccount.com'))
      throw new Error('Usa una cuenta de servicio del proyecto ' + PROJECT_ID)
    key = (await input.question('apiKey de la aplicación web en Firebase → ')).trim()
    if (!/^AIza[\w-]{35}$/.test(key)) throw new Error('Revisa el valor de apiKey en Firebase.')
  } finally { input.close() }

  const signer = await importPKCS8(config.private_key, 'RS256')
  const token = await new SignJWT({ uid: 'midepa-avisos-v1' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: config.private_key_id })
    .setIssuer(config.client_email).setSubject(config.client_email)
    .setAudience('https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit')
    .setIssuedAt().setExpirationTime('5m').sign(signer)
  const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + key, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
    body: JSON.stringify({ token, returnSecureToken: true }),
  })
  const session = await response.json()
  if (!response.ok || !session.refreshToken) throw new Error('Firebase rechazó la cuenta de servicio o la apiKey.')
  const auth = { FIREBASE_API_KEY: key, FIREBASE_REFRESH_TOKEN: session.refreshToken }
  const db = await firestore({ ...auth, PROJECT_ID })
  const configDoc = await db.get('avisosSistema/config')
  if (configDoc?.data.publicKey && !process.argv.includes('--renovar')) {
    console.log('Ya hay una clave de avisos. Para actualizar el código usa pnpm exec wrangler deploy.')
    return
  }

  const vapid = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const { d } = await crypto.subtle.exportKey('jwk', vapid.privateKey)
  const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', vapid.publicKey)).toString('base64url')
  const temp = await mkdtemp(join(tmpdir(), 'midepa-'))
  const file = join(temp, 'secrets.json')
  try {
    await writeFile(file, JSON.stringify({ ...auth, VAPID_PRIVATE_KEY: d, VAPID_PUBLIC_KEY: publicKey }),
      { mode: 0o600, flag: 'wx' })
    const result = spawnSync(process.execPath, [
      resolve('node_modules/wrangler/bin/wrangler.js'), 'deploy', '--secrets-file', file,
    ], { stdio: 'inherit' })
    if (result.status !== 0) throw new Error('Revisa el inicio de sesión de Cloudflare y vuelve a intentarlo.')
  } finally {
    await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error })
    await rmdir(temp)
  }
  console.log('Servicio publicado. Cuando se ejecute por primera vez, podrás activar los avisos desde la campana.')
  console.log('Revoca la clave JSON temporal en Google Cloud y elimina la copia descargada.')
}

activate().catch(error => {
  // No imprimir el error completo, que podría incluir parte del JSON.
  console.error(/^(Usa una cuenta|Revisa el |Firebase rechazó)/.test(error.message)
    ? error.message : 'No se pudo activar. Comprueba la ruta del archivo, las reglas de Firestore y la conexión.')
  process.exitCode = 1
})
