// Nunca propagar las URL de autenticación, los cuerpos ni los mensajes del servidor.
async function request(url, options, allowMissing = false) {
  let response, result
  try {
    response = await fetch(url, { ...options, redirect: 'error' })
    if (allowMissing && response.status === 404) return null
    result = await response.json()
  } catch {
    throw new Error('No se pudo comunicar con Firebase.')
  }
  if (!response.ok) {
    const error = new Error(`Firebase rechazó la solicitud (HTTP ${response.status}).`)
    if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(result?.error?.status))
      error.conflict = true
    throw error
  }
  return result
}

let cache
async function idToken({ PROJECT_ID: project, FIREBASE_API_KEY: key, FIREBASE_REFRESH_TOKEN: refresh }) {
  if (!key || !refresh) throw new Error('Faltan las credenciales de Firebase.')
  if (cache?.project === project && cache.key === key && cache.refresh === refresh && Date.now() < cache.until)
    return cache.token
  const session = await request('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }).toString(),
  })
  if (!session?.id_token) throw new Error('Firebase no devolvió una sesión.')
  const until = Date.now() + (Number(session.expires_in) - 60) * 1000
  cache = { project, key, refresh, token: session.id_token, until }
  return session.id_token
}

const fields = (object, convert) => Object.fromEntries(
  Object.entries(object).map(([key, value]) => [key, convert(value)]))

function encode(value) {
  if (value === null) return { nullValue: null }
  if (value instanceof Date) return { timestampValue: value.toISOString() }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } }
  if (typeof value === 'object') return { mapValue: { fields: fields(value, encode) } }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'string') return { stringValue: value }
  if (Number.isSafeInteger(value)) return { integerValue: String(value) }
  if (Number.isFinite(value)) return { doubleValue: value }
  throw new Error('Tipo de dato no admitido en Firestore.')
}

function decode(value) {
  if ('nullValue' in value) return null
  if ('timestampValue' in value) return new Date(value.timestampValue)
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decode)
  if ('mapValue' in value) return fields(value.mapValue.fields ?? {}, decode)
  if ('booleanValue' in value) return value.booleanValue
  if ('stringValue' in value) return value.stringValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return Number(value.doubleValue)
  throw new Error('Tipo de dato desconocido en Firestore.')
}

function route(path) {
  const parts = path.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('Ruta no válida.')
  return parts.map(encodeURIComponent).join('/')
}

export async function firestore(env) {
  const { PROJECT_ID: project, FIRESTORE_EMULATOR_HOST: emulator } = env
  if (!project || !/^[a-z0-9-]+$/.test(project)) throw new Error('Proyecto de Firebase no válido.')
  if (emulator && emulator !== '127.0.0.1:8188') throw new Error('Emulador no permitido.')
  const host = emulator ? 'http://' + emulator : 'https://firestore.googleapis.com'
  const token = emulator ? env.TEST_ID_TOKEN : await idToken(env)
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const root = `projects/${project}/databases/(default)/documents`
  const url = host + '/v1/' + root
  function document({ name, fields: data = {}, updateTime }) {
    // Mantener los microsegundos originales de updateTime para las precondiciones.
    return { path: name.slice(root.length + 1), data: fields(data, decode), updateTime }
  }
  return {
    async get(path) {
      const result = await request(url + '/' + route(path), { headers }, true)
      return result && document(result)
    },
    async list(collection, limit = 100) {
      const rows = []
      let next
      while (rows.length < limit) {
        const params = new URLSearchParams({ pageSize: String(limit - rows.length) })
        if (next) params.set('pageToken', next)
        const page = await request(url + '/' + route(collection) + '?' + params, { headers })
        rows.push(...(page.documents ?? []).map(document))
        next = page.nextPageToken
        if (!next) break
      }
      return rows.slice(0, limit)
    },
    async commit(operations) {
      if (!operations.length) return
      const writes = operations.map(op => {
        const name = root + '/' + op.path
        const write = op.delete ? { delete: name } : { update: { name, fields: fields(op.data, encode) } }
        if (op.create) write.currentDocument = { exists: false }
        else if (op.updateTime) write.currentDocument = { updateTime: op.updateTime }
        return write
      })
      await request(url + ':commit', { headers, method: 'POST', body: JSON.stringify({ writes }) })
    },
  }
}
