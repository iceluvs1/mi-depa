import { buildPushPayload } from '@block65/webcrypto-web-push'
import { firestore } from './firestore.mjs'
import { bookingAlerts, tomorrowAlerts } from './events.mjs'

const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
})
const minute = 60000
const marker = 'avisosSistema/recordatorio'
const config = 'avisosSistema/config'
const agenda = 'avisosSistema/agenda'

async function commit(db, writes) {
  try {
    await db.commit(writes)
    return true
  } catch (error) {
    if (error.conflict) return false
    throw error
  }
}

function local(now) {
  const fields = Object.fromEntries(localTime.formatToParts(now).map(p => [p.type, p.value]))
  return { date: [fields.year, fields.month, fields.day].join('-'), hour: Number(fields.hour) }
}

async function reminders(db, now) {
  const { date, hour } = local(now)
  if (hour !== 18) return
  const sent = await db.get(marker)
  if (sent?.data.date === date) return
  const rows = (await db.get(agenda))?.data.reservas ?? []
  // Registrar el día y su aviso en una sola operación. Si falla, se reintenta en el minuto siguiente.
  const writes = [{ path: marker, data: { date }, create: !sent, updateTime: sent?.updateTime }]
  const arrival = rows.find(row => tomorrowAlerts([row], now).length)
  if (arrival) writes.push({
    path: 'avisosCola/llegada-' + date, create: true,
    data: { tipo: 'llegada', reserva: arrival, creado: now },
  })
  await commit(db, writes)
}

export function allowedEndpoint(endpoint) {
  try {
    const url = new URL(endpoint)
    const host = url.hostname
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (host === 'web.push.apple.com' || host.endsWith('.push.apple.com') ||
       host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' ||
       host.endsWith('.notify.windows.com'))
  } catch { return false }
}

export async function deliver(subscription, data, keys, ttl) {
  if (!allowedEndpoint(subscription?.endpoint)) return 'expired'
  try {
    const payload = await buildPushPayload({
      data, options: { ttl, urgency: 'high' },
    }, subscription, keys)
    const response = await fetch(subscription.endpoint, {
      ...payload, redirect: 'error', signal: AbortSignal.timeout(10000),
    })
    await response.body?.cancel()
    if (response.ok) return 'ok'
    if (response.status === 404 || response.status === 410) return 'expired'
  } catch { /* No registrar direcciones de suscripción ni claves. */ }
  return 'retry'
}

async function message(db, { tipo, reserva }, now) {
  if (tipo === 'nueva' || tipo === 'bloqueo') return bookingAlerts([], [reserva])[0]
  if (tipo === 'confirmada') return bookingAlerts([{ ...reserva, status: 'pending' }], [reserva])[0]
  if (tipo === 'cancelada') return bookingAlerts([reserva], [])[0]
  if (tipo === 'llegada') {
    // Si la reserva cambió o se canceló antes del reintento, usar la agenda actual.
    const latest = (await db.get(agenda))?.data.reservas ?? []
    return tomorrowAlerts(latest.filter(b => b.id === reserva.id), now)[0]
  }
}

function authorizedEmails(doc) {
  const list = doc?.data.correos
  if (!Array.isArray(list) || ![2, 3].includes(list.length) ||
    !list.every(email => typeof email === 'string' && /^[^@ ]+@[^@ ]+$/.test(email))) return new Set()
  const emails = new Set(list.map(email => email.toLowerCase()))
  return emails.size === list.length ? emails : new Set()
}

// Cada marca de entrega corresponde a un dispositivo, no a toda la familia.
async function processEvent(db, job, devices, now, send) {
  const { path, data, updateTime } = job
  const age = now - data.creado
  if (age < 0 || data.hasta > now) return
  const arrival = data.tipo === 'llegada'
  const ttl = Math.floor(((arrival ? 300 : 720) * minute - age) / 1000)
  const payload = ttl > 0 && await message(db, data, now)
  if (!payload) {
    await commit(db, [{ path, delete: true, updateTime }])
    return
  }

  // Evitar que dos ejecuciones del cron procesen el mismo evento al mismo tiempo.
  const claimed = { ...data, hasta: new Date(now.getTime() + 2 * minute) }
  if (!await commit(db, [{ path, data: claimed, updateTime }])) return
  const lease = await db.get(path)
  if (lease?.data.hasta?.getTime() !== claimed.hasta.getTime()) return
  const sent = new Set(data.enviados ?? [])
  const pending = devices.filter(d => d.data.creado <= data.creado && !sent.has(d.path))
  // Mantener el trabajo por ejecución acotado en el plan gratuito.
  const batch = pending.slice(0, 5)
  let retry = pending.length > batch.length
  for (const device of batch) {
    const result = await send(device.data.subscription, payload, ttl)
    if (result === 'retry') { retry = true; continue }
    sent.add(device.path)
    if (result === 'expired') await commit(db, [{ path: device.path, updateTime: device.updateTime, delete: true }])
  }
  const attempts = (data.intentos ?? 0) + 1
  if (retry && attempts < 8) {
    const hasta = new Date(now.getTime() + Math.min(15, 2 ** (attempts - 1)) * minute)
    await commit(db, [{ path, updateTime: lease.updateTime, data: {
      ...data, enviados: [...sent], intentos: attempts, hasta,
    } }])
  } else {
    if (retry) console.warn('Se agotaron los reintentos para un aviso de MiDepa.')
    await commit(db, [{ path, delete: true, updateTime: lease.updateTime }])
  }
}

export async function processQueue(db, now, send) {
  await reminders(db, now)
  const jobs = (await db.list('avisosCola', 50)).filter(job => !(job.data.hasta > now))
    .sort((a, b) => a.data.creado - b.data.creado).slice(0, 2)
  if (!jobs.length) return
  const authorized = authorizedEmails(await db.get('privado/administradores'))
  if (!authorized.size) throw new Error('Revisa la lista de administradores de MiDepa.')
  const devices = await db.list('dispositivosPush')
  const active = devices.filter(d => authorized.has(d.data.email?.toLowerCase()))
  const revoked = devices.filter(d => !active.includes(d))
  if (revoked.length) await commit(db, revoked.map(d => ({ path: d.path, updateTime: d.updateTime, delete: true })))
  for (const job of jobs) await processEvent(db, job, active, now, send)
}

export default {
  async scheduled(_event, env) {
    const db = await firestore(env)
    const now = new Date()
    const keys = {
      subject: 'https://iceluvs1.github.io/mi-depa/',
      publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY,
    }
    if (!keys.publicKey || !keys.privateKey) throw new Error('Faltan las claves de envío.')
    if ((await db.get(config))?.data.publicKey !== keys.publicKey) {
      await db.commit([{ path: config, data: { publicKey: keys.publicKey } }])
    }
    await processQueue(db, now, (subscription, payload, ttl) => deliver(subscription, payload, keys, ttl))
  },
}
