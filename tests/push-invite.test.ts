import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'

function device(t: TestContext) {
  const storage = new Map<string, string>()
  const permission = { permission: 'default', requestPermission: t.mock.fn() }
  const worker = { active: {}, scope: 'https://example.org/', pushManager: {} }
  const navigator = { userAgent: 'iPhone', standalone: true, serviceWorker: { ready: Promise.resolve(worker) } }
  const globals = {
    window: { Notification: permission, PushManager: {} }, Notification: permission, navigator,
    matchMedia: () => ({ matches: false }), isSecureContext: true, location: { origin: 'https://example.org' },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return { worker, navigator, permission, storage, localStorage: globals.localStorage }
}

test('espera a la PWA instalada, sin solicitar permiso ni marcar la invitación antes de mostrarla', async t => {
  const { navigator, permission, storage, worker } = device(t)
  const { preparePushInvite } = await import('../src/pushInvite.ts?first')
  const load = t.mock.fn(async () => 'clave')
  navigator.standalone = false
  assert.equal(await preparePushInvite(load), '')
  navigator.standalone = true
  worker.scope = 'https://example.org/otra-app/'
  assert.equal(await preparePushInvite(load), '')
  assert.equal(load.mock.callCount(), 0)
  worker.scope = 'https://example.org/'
  assert.equal(await preparePushInvite(async () => ''), '')
  assert.equal(await preparePushInvite(load), 'clave')
  assert.equal(permission.requestPermission.mock.callCount(), 0)
  assert.equal(storage.size, 0)
})

test('tras ver el aviso se recuerda la elección al reabrir la app sin guardar datos de la cuenta', async t => {
  const { storage } = device(t)
  const first = await import('../src/pushInvite.ts?open')
  first.rememberPushInvite()
  const next = await import('../src/pushInvite.ts?reopen')
  const load = t.mock.fn(async () => 'clave')
  assert.equal(await next.preparePushInvite(load), '')
  assert.equal(load.mock.callCount(), 0)
  assert.deepEqual([...storage.values()], ['1'])
})

test('respeta los permisos existentes y los cambios mientras consulta Firebase', async t => {
  const { permission } = device(t)
  const { preparePushInvite } = await import('../src/pushInvite.ts?permissions')
  const load = t.mock.fn(async () => 'clave')
  for (const value of ['denied', 'granted']) {
    permission.permission = value
    assert.equal(await preparePushInvite(load), '')
  }
  assert.equal(load.mock.callCount(), 0)
  permission.permission = 'default'
  assert.equal(await preparePushInvite(async () => { permission.permission = 'denied'; return 'clave' }), '')
})

test('si se bloquea el almacenamiento, no vuelve a preguntar en la misma sesión', async t => {
  const { localStorage } = device(t)
  const { preparePushInvite, rememberPushInvite } = await import('../src/pushInvite.ts?restricted')
  localStorage.getItem = localStorage.setItem = () => { throw new Error('Acceso bloqueado') }
  const load = async () => 'clave'
  assert.equal(await preparePushInvite(load), 'clave')
  rememberPushInvite()
  assert.equal(await preparePushInvite(load), '')
})
