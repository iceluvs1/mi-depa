import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { firestore } from '../avisos/firestore.mjs'

const project = 'demo-midepa'
const root = `projects/${project}/databases/(default)/documents`
const local = { PROJECT_ID: project, FIRESTORE_EMULATOR_HOST: '127.0.0.1:8188', TEST_ID_TOKEN: 'prueba' }
const auth = { PROJECT_ID: project, FIREBASE_API_KEY: 'ejemplo', FIREBASE_REFRESH_TOKEN: 'ejemplo+&' }
const updateTime = '2027-01-01T00:00:00.123456Z'

function mockApi(t: TestContext, ...responses: Response[]) {
  const calls: Request[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(new Request(url, init))
    const response = responses.shift()
    if (!response) throw new Error('Datos privados de la red')
    return response
  })
  return calls
}

test('renueva la sesión en Firebase Auth, reutiliza el token y lo reemplaza antes de que venza', async t => {
  const calls = mockApi(t,
    Response.json({ id_token: 'primero', expires_in: '3600' }),
    new Response(null, { status: 404 }),
    Response.json({ id_token: 'segundo', expires_in: '3600' }),
    Response.json({}),
  )
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await firestore(auth)
  const db = await firestore({ ...auth })
  assert.equal(await db.get('avisos/1'), null)
  assert.equal(calls[0].url, 'https://securetoken.googleapis.com/v1/token?key=ejemplo')
  assert.equal(calls[0].method, 'POST')
  const body = new URLSearchParams(await calls[0].text())
  assert.equal(body.get('refresh_token'), auth.FIREBASE_REFRESH_TOKEN)
  assert.equal(body.get('grant_type'), 'refresh_token')
  assert.equal(calls[1].url, 'https://firestore.googleapis.com/v1/' + root + '/avisos/1')
  assert.equal(calls[1].headers.get('authorization'), 'Bearer primero')
  now += 3590 * 1000
  assert.deepEqual(await (await firestore(auth)).list('avisos'), [])
  assert.equal(calls[3].headers.get('authorization'), 'Bearer segundo')
  assert.equal(new URL(calls[3].url).searchParams.get('pageSize'), '100')
})

test('el lote reemplaza campos y conserva las precondiciones de creación, edición y eliminación', async t => {
  const data = { fecha: new Date(updateTime), lista: [{ id: 'a', n: -2, ok: false }, null, 2.5], mapa: {}, vacia: [] }
  const name = root + '/avisos/1'
  const fields = {
    fecha: { timestampValue: data.fecha.toISOString() },
    lista: { arrayValue: { values: [
      { mapValue: { fields: { id: { stringValue: 'a' }, n: { integerValue: '-2' }, ok: { booleanValue: false } } } },
      { nullValue: null }, { doubleValue: 2.5 },
    ] } },
    mapa: { mapValue: { fields: {} } }, vacia: { arrayValue: { values: [] } },
  }
  const calls = mockApi(t, Response.json({ name, fields, updateTime }), Response.json({}))
  const db = await firestore(local)
  assert.deepEqual(await db.get('avisos/1'), { path: 'avisos/1', data, updateTime })
  await db.commit([
    { path: 'avisos/1', data, updateTime },
    { path: 'avisos/2', data: {}, create: true },
    { path: 'avisos/3', delete: true, updateTime },
  ])
  assert.equal(calls.length, 2)
  assert.equal(calls[1].url, 'http://127.0.0.1:8188/v1/' + root + ':commit')
  assert.equal(calls[1].method, 'POST')
  assert.equal(calls[1].headers.get('authorization'), 'Bearer prueba')
  assert.deepEqual(await calls[1].json(), { writes: [
    { update: { name, fields }, currentDocument: { updateTime } },
    { update: { name: root + '/avisos/2', fields: {} }, currentDocument: { exists: false } },
    { delete: root + '/avisos/3', currentDocument: { updateTime } },
  ] })
})

test('la lista pagina hasta el límite total y codifica la ruta y el cursor', async t => {
  const collection = 'avisos/a #1/cambios'
  const item = (n: number) => ({ name: root + '/' + collection + '/' + n, updateTime })
  const calls = mockApi(t,
    Response.json({ documents: [item(1)], nextPageToken: 'a&b' }),
    Response.json({ documents: [item(2)], nextPageToken: 'resto' }))
  const db = await firestore(local)
  const result = await db.list(collection, 2)
  assert.deepEqual(result.map(row => row.path), [collection + '/1', collection + '/2'])
  assert.equal(calls.length, 2)
  assert.ok(calls[1].url.endsWith('/avisos/a%20%231/cambios?pageSize=1&pageToken=a%26b'))
})

test('distingue conflictos de otros errores y no divulga información del servidor ni de red', async t => {
  const error = (status: string) => Response.json({ error: { status, message: 'Datos privados' } }, { status: 400 })
  const calls = mockApi(t, error('ALREADY_EXISTS'), error('FAILED_PRECONDITION'), error('PERMISSION_DENIED'))
  const db = await firestore(local)
  const save = () => db.commit([{ path: 'avisos/1', create: true, data: {} }])
  await assert.rejects(save, { conflict: true, message: 'Firebase rechazó la solicitud (HTTP 400).' })
  await assert.rejects(save, { conflict: true })
  await assert.rejects(save, err => err instanceof Error && !('conflict' in err) && !err.message.includes('privados'))
  await assert.rejects(save, { message: 'No se pudo comunicar con Firebase.' })
  await assert.rejects(firestore({ ...local, FIRESTORE_EMULATOR_HOST: 'example.org' }), /Emulador/)
  assert.equal(calls.length, 4)
})
