import assert from 'node:assert/strict'
import test from 'node:test'
import { processQueue, allowedEndpoint, deliver } from '../avisos/worker.mjs'

const evening = new Date('2027-01-02T21:00:00Z')
const later = (minutes: number) => new Date(+evening + minutes * 60000)
const row = { id: 'a', start: '2027-01-03', end: '2027-01-07', status: 'confirmed', guests: 4 }
const job = 'avisosCola/uno'
const queue = (tipo: string, reserva = row) => ({ tipo, reserva, creado: later(-3) })
const emails = ['a@example.org', 'b@example.org']

function memory() {
  const records = new Map()
  let revision = 0
  function put(path: string, data: object) { records.set(path, { path, data, updateTime: String(++revision) }) }
  put('privado/administradores', { correos: emails })
  for (const email of [...emails, 'revocado@example.org']) {
    put('dispositivosPush/' + email, { email, subscription: { endpoint: email }, creado: later(-5) })
  }
  return {
    put,
    get: async (path: string) => records.get(path) ?? null,
    list: async (path: string) => [...records.values()].filter(d => d.path.startsWith(path + '/')),
    async commit(changes: any[]) {
      for (const op of changes) {
        if ((op.create && records.has(op.path)) || (op.updateTime && op.updateTime !== records.get(op.path)?.updateTime))
          throw Object.assign(new Error(), { conflict: true })
      }
      for (const op of changes) op.delete ? records.delete(op.path) : put(op.path, op.data)
    },
  }
}

test('se envía a los administradores vigentes y solo se reintenta en el dispositivo que falló', async () => {
  const db = memory()
  db.put(job, queue('bloqueo', { ...row, status: 'blocked', guests: 0 }))
  const sent: string[] = []
  const send = async (sub: any, data: any) => {
    sent.push(sub.endpoint)
    assert.equal(data.body, 'Se bloquearon las reservas desde el 3 de enero por 4 noches.')
    return sub.endpoint === emails[1] && sent.length === 2 ? 'retry' : 'ok'
  }
  await Promise.all([0, 1].map(() => processQueue(db, evening, send)))
  assert.deepEqual(sent, emails)
  assert.equal((await db.list('dispositivosPush')).length, 2)
  await processQueue(db, later(2), send)
  assert.deepEqual(sent, [...emails, emails[1]])
  assert.equal(await db.get(job), null)
})

test('los avisos siguen la lista de Firestore sin exigir dos o tres direcciones', async () => {
  for (const list of [[emails[0]], [...emails, 'c@example.org', 'd@example.org']]) {
    const db = memory()
    db.put('privado/administradores', { correos: list })
    for (const email of list) db.put('dispositivosPush/' + email, {
      email: email.toUpperCase(), subscription: { endpoint: email }, creado: later(-5),
    })
    db.put(job, queue('nueva'))
    const sent: string[] = []
    await processQueue(db, evening, async (sub: any) => { sent.push(sub.endpoint); return 'ok' })
    assert.deepEqual(sent, list)
  }
})

test('sin correos autorizados en minúsculas se interrumpe el envío', async () => {
  for (const list of [[], [emails[0].toUpperCase()], null, emails[0]]) {
    const db = memory()
    db.put('privado/administradores', { correos: list })
    db.put(job, queue('nueva'))
    await assert.rejects(processQueue(db, evening, async () => assert.fail('sin autorización')), /administradores/)
  }
})

test('la llegada solo se anuncia una vez a las 18 de Santiago, incluso con ejecuciones simultáneas', async () => {
  const db = memory()
  db.put('avisosSistema/agenda', { reservas: [row] })
  const messages: string[] = []
  const send = async (_sub: any, data: any) => { messages.push(data.title); return 'ok' }
  await processQueue(db, later(-1), send)
  assert.equal(messages.length, 0)
  await Promise.all([0, 1].map(() => processQueue(db, evening, send)))
  await processQueue(db, later(1), send)
  assert.deepEqual(messages, emails.map(() => '🔔 Mañana llegan 4 huéspedes'))
})

test('un recordatorio pendiente de reintento se descarta si se cancela la reserva', async () => {
  const db = memory()
  db.put('avisosSistema/agenda', { reservas: [row] })
  await processQueue(db, evening, async () => 'retry')
  db.put('avisosSistema/agenda', { reservas: [] })
  await processQueue(db, later(2), async () => assert.fail('ya no hay llegada'))
  assert.deepEqual(await db.list('avisosCola'), [])
})

test('elimina suscripciones caducadas y no manda avisos antiguos a dispositivos nuevos', async () => {
  const db = memory()
  db.put(job, queue('cancelada'))
  db.put('dispositivosPush/nuevo', { creado: evening, email: emails[0] })
  let count = 0
  await processQueue(db, evening, async () => { count++; return 'expired' })
  assert.equal(count, 2)
  assert.equal((await db.list('dispositivosPush')).length, 1)
  assert.equal(await db.get(job), null)
})

test('solo se envían mensajes Web Push cifrados a proveedores permitidos y sin redirecciones', async t => {
  const endpoint = 'https://web.push.apple.com/ejemplo'
  for (const bad of ['https://web.push.apple.com.example.org/', 'https://localhost/', 'http://web.push.apple.com/', 'https://usuario@web.push.apple.com/'])
    assert.equal(allowedEndpoint(bad), false)
  const vapid = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const recipient = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const key = async (publicKey: CryptoKey) => Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url')
  const keys = { subject: 'https://example.org', publicKey: await key(vapid.publicKey),
    privateKey: (await crypto.subtle.exportKey('jwk', vapid.privateKey)).d }
  const subscription = { endpoint, keys: { auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
    p256dh: await key(recipient.publicKey) } }
  const requests: Request[] = []
  const statuses = [201, 410, 503]
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init))
    return new Response(null, { status: statuses.shift() })
  })
  const send = () => deliver(subscription, { title: '🔒 Fechas bloqueadas' }, keys, 300)
  assert.equal(await send(), 'ok')
  assert.equal(await send(), 'expired')
  assert.equal(await send(), 'retry')
  for (const r of requests) {
    assert.equal(r.url, endpoint)
    assert.equal(r.redirect, 'error')
    assert.equal(r.headers.get('content-encoding'), 'aes128gcm')
    assert.match(r.headers.get('authorization')!, /^vapid t=/)
    assert.doesNotMatch(await r.text(), /bloqueadas/)
  }
})
