import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { once, EventEmitter } from 'node:events'
import { blankBooking } from '../src/bookings.ts'
import { listen, registerDevice, saveToCalendar } from '../src/database.ts'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc, updateDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore'

let env
const members = ['ana@example.com', 'juan@example.com']
const access = 'privado/administradores'
const path = 'calendarios/depa'
const data = { reservas: [] }
const config = 'avisosSistema/config'
const schedule = 'avisosSistema/agenda'
const reminder = 'avisosSistema/recordatorio'
const senderId = 'midepa-avisos-v1'
const reservation = { id: 'prueba', start: '2027-01-01', end: '2027-01-03', guests: 2, status: 'confirmed' }
const event = { tipo: 'nueva', reserva: reservation, creado: serverTimestamp() }
const subscription = {
  endpoint: 'https://web.push.apple.com/prueba',
  keys: { auth: 'autorizacion', p256dh: 'clave' },
}
const device = { uid: members[0], email: members[0], subscription, creado: serverTimestamp() }

function sender(uid = senderId, provider = 'custom') {
  const claims = provider === 'google.com' ? { email: 'ajena@example.com', email_verified: true } : {}
  return env.authenticatedContext(uid, { ...claims, firebase: { sign_in_provider: provider } }).firestore()
}
function account(email, provider = 'google.com', verified = true) {
  return env.authenticatedContext(email, {
    email, email_verified: verified, firebase: { sign_in_provider: provider },
  }).firestore()
}
async function configure(correos) {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), access), { correos })
  })
}

before(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Inicia el emulador de Firestore para esta prueba.')
  env = await initializeTestEnvironment({
    projectId: 'demo-midepa',
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  })
  await env.clearFirestore()
  await configure(members)
})
after(async () => { await env?.cleanup() })

test('ambos administradores pueden abrir, crear y editar el calendario', async () => {
  for (const email of [members[0].toUpperCase(), members[1]]) {
    const ref = doc(account(email), path)
    await assertSucceeds(getDoc(ref))
    await assertSucceeds(setDoc(ref, data))
    await assertSucceeds(updateDoc(ref, { reservas: [{ name: 'Prueba' }] }))
  }
})

test('sesión anónima, otro correo, otro proveedor o email sin verificar no acceden', async () => {
  for (const db of [
    env.unauthenticatedContext().firestore(), account('otra@example.com'),
    account(members[0], 'password'), account(members[0], 'google.com', false),
  ]) {
    await assertFails(getDoc(doc(db, path)))
    await assertFails(setDoc(doc(db, path), data))
  }
})

test('ni un administrador puede cambiar permisos ni acceder a otros documentos', async () => {
  const db = account(members[0])
  await assertFails(getDoc(doc(db, access)))
  await assertFails(setDoc(doc(db, access), { correos: members }))
  await assertFails(getDocs(collection(db, 'calendarios')))
  await assertFails(setDoc(doc(db, 'calendarios/otro'), data))
  await assertFails(setDoc(doc(db, path), { reservas: 'inválido' }))
  await assertFails(setDoc(doc(db, path), { ...data, role: 'admin' }))
  await assertFails(deleteDoc(doc(db, path)))
})

test('se comprueba el correo de Google en minúsculas sin exigir una cantidad fija de administradores', async () => {
  const four = [...members, 'otra@example.com', 'cuarta@example.com']
  try {
    for (const count of [1, 2, 3, 4]) {
      await configure(four.slice(0, count))
      const db = account(four[count - 1].toUpperCase())
      await assertSucceeds(getDoc(doc(db, path)))
      await assertSucceeds(getDoc(doc(db, config)))
      await assertFails(getDoc(doc(account('ajena@example.com'), path)))
    }
    for (const accounts of [[], members[0], [members[1]], [members[0].toUpperCase()], [123]]) {
      await configure(accounts)
      await assertFails(getDoc(doc(account(members[0]), path)))
      await assertFails(getDoc(doc(account(members[0]), config)))
    }
  } finally { await configure(members) }
})

test('solo el emisor gestiona la configuración y lee la agenda sin acceder al calendario', async () => {
  const admin = account(members[0])
  const worker = sender()
  for (const target of [config, reminder]) {
    await assertSucceeds(setDoc(doc(worker, target), { valor: 'prueba' }))
    await assertSucceeds(updateDoc(doc(worker, target), { valor: 'otro' }))
    await assertSucceeds(getDoc(doc(worker, target)))
    await assertFails(deleteDoc(doc(worker, target)))
    await assertFails(setDoc(doc(admin, target), {}))
  }
  await assertSucceeds(getDoc(doc(admin, config)))
  await assertFails(getDoc(doc(admin, reminder)))
  await assertSucceeds(setDoc(doc(admin, schedule), { reservas: [reservation] }))
  await assertSucceeds(updateDoc(doc(admin, schedule), data))
  await assertFails(setDoc(doc(admin, schedule), { ...data, nombre: 'extra' }))
  await assertFails(setDoc(doc(admin, schedule), { reservas: {} }))
  await assertFails(getDoc(doc(admin, schedule)))
  await assertFails(deleteDoc(doc(admin, schedule)))
  await assertSucceeds(getDoc(doc(worker, schedule)))
  await assertFails(setDoc(doc(worker, schedule), data))
  await assertSucceeds(getDoc(doc(worker, access)))
  await assertFails(setDoc(doc(worker, access), { correos: [] }))
  await assertFails(getDoc(doc(worker, path)))
  await assertFails(setDoc(doc(worker, path), data))
  await assertFails(getDocs(collection(worker, 'avisosSistema')))
  await assertFails(getDocs(collection(worker, 'privado')))
})

test('una cuenta ajena, revocada o con un proveedor o UID incorrecto no tiene permisos de avisos', async () => {
  for (const db of [
    env.unauthenticatedContext().firestore(), account('exadmin@example.com'),
    sender('otro-emisor'), sender(senderId, 'google.com'), account(members[0], 'custom'),
    account(members[0], 'google.com', false),
  ]) {
    await assertFails(getDoc(doc(db, config)))
    await assertFails(getDoc(doc(db, access)))
    await assertFails(getDocs(collection(db, 'dispositivosPush')))
    await assertFails(setDoc(doc(db, 'avisosCola/ajena'), event))
  }
})

test('un administrador solo puede añadir eventos válidos y el emisor puede procesarlos', async () => {
  const db = account(members[1])
  const worker = sender()
  for (const tipo of ['nueva', 'confirmada', 'cancelada']) {
    const ref = doc(db, 'avisosCola', tipo)
    await assertSucceeds(setDoc(ref, { ...event, tipo }))
    await assertFails(getDoc(ref))
    await assertFails(updateDoc(ref, { ...event, tipo: 'cancelada' }))
    await assertFails(deleteDoc(ref))
    const queued = doc(worker, ref.path)
    await assertSucceeds(getDoc(queued))
    await assertSucceeds(updateDoc(queued, { intentos: 1 }))
    await assertSucceeds(deleteDoc(queued))
  }
  await assertFails(getDocs(collection(db, 'avisosCola')))
  const arrival = doc(worker, 'avisosCola/recordatorio')
  await assertFails(setDoc(arrival, event))
  await assertSucceeds(setDoc(arrival, { ...event, tipo: 'llegada' }))
  await assertSucceeds(getDocs(collection(worker, 'avisosCola')))
  await assertSucceeds(deleteDoc(arrival))
  for (const change of [
    { tipo: 'llegada' }, { creado: new Date(0) }, { destino: 'ajeno' },
    { reserva: { ...reservation, phone: 'privado' } },
    { reserva: { ...reservation, status: 'blocked' } },
    { reserva: { ...reservation, guests: 0 } },
    { reserva: { ...reservation, end: reservation.start } },
  ]) {
    await assertFails(setDoc(doc(db, 'avisosCola/invalido'), { ...event, ...change }))
  }
})

test('cada cuenta solo gestiona sus propias suscripciones y el emisor puede retirarlas', async () => {
  const db = account(members[0])
  const mine = doc(db, 'dispositivosPush/movil')
  const other = doc(account(members[1]), mine.path)
  const worker = sender()
  const workerRef = doc(worker, mine.path)
  const stolen = { ...device, uid: members[1], email: members[1] }
  assert.equal((await assertSucceeds(getDoc(mine))).exists(), false)
  await assertFails(setDoc(workerRef, device))
  await assertFails(setDoc(mine, stolen))
  await assertSucceeds(setDoc(mine, device))
  await assertSucceeds(getDoc(mine))
  await assertSucceeds(setDoc(mine, { ...device, subscription: { ...subscription, expirationTime: null } }))
  await assertFails(getDocs(collection(db, 'dispositivosPush')))
  await assertFails(getDoc(other))
  await assertFails(setDoc(other, stolen))
  await assertFails(deleteDoc(other))
  for (const change of [
    { uid: members[1] }, { email: members[1] }, { creado: new Date(0) }, { extra: true },
    { subscription: { ...subscription, endpoint: 'http://ejemplo.org' } },
    { subscription: { ...subscription, keys: { auth: 'incompleta' } } },
    { subscription: { ...subscription, privado: true } },
  ]) {
    await assertFails(setDoc(mine, { ...device, ...change }))
  }
  await assertSucceeds(getDoc(workerRef))
  await assertSucceeds(getDocs(collection(worker, 'dispositivosPush')))
  await assertFails(setDoc(workerRef, device))
  await assertSucceeds(deleteDoc(workerRef))
  await assertSucceeds(setDoc(mine, device))
  await assertSucceeds(deleteDoc(mine))
})

test('la segunda cuenta recibe altas, ediciones y cancelaciones en tiempo real', { timeout: 15000 }, async () => {
  const [db, viewer] = members.map(email => account(email))
  await setDoc(doc(db, path), data)
  const changes = new EventEmitter()
  const wait = () => once(changes, 'rows').then(([rows]) => rows)
  const stop = listen(viewer, (rows, offline) => {
    if (!offline) changes.emit('rows', rows)
  }, reason => changes.emit('error', new Error(reason)))
  async function change(type, booking) {
    const [rows] = await Promise.all([wait(), saveToCalendar(db, { type, booking })])
    return rows
  }
  try {
    assert.deepEqual(await wait(), [])
    const [created] = await change('save', { ...blankBooking('2027-01-10'), name: 'Prueba' })
    assert.equal(created.version, 1)
    const [updated] = await change('save', { ...created, guests: 3 })
    assert.equal(updated.guests, 3)
    assert.deepEqual(await change('remove', updated), [])
  } finally { stop() }
})

test('dos intentos simultáneos de tomar la misma noche dejan una sola reserva', async () => {
  const [one, two] = members.map(email => account(email))
  await setDoc(doc(one, path), data)
  const results = await Promise.allSettled([one, two].map((db, i) =>
    saveToCalendar(db, { type: 'save', booking: { ...blankBooking('2027-01-22'), name: 'Visita ' + i } })))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(results.find(r => r.status === 'rejected').reason.message, /coinciden/)
  assert.equal((await getDoc(doc(one, path))).data().reservas.length, 1)
})

test('la app sincroniza la agenda y encola altas, confirmaciones, cancelaciones y bloqueos sin datos personales', async () => {
  const admin = account(members[0])
  const worker = sender()
  const calendar = doc(admin, path)
  const agenda = async () => (await getDoc(doc(worker, schedule))).data().reservas
  const events = async () => (await getDocs(collection(worker, 'avisosCola'))).docs.map(d => d.data())
  const save = async booking => {
    await saveToCalendar(admin, { type: 'save', booking })
    return (await getDoc(calendar)).data().reservas.find(row => row.id === booking.id)
  }
  await setDoc(calendar, data)
  await setDoc(doc(worker, config), {})
  await save({ ...blankBooking(reservation.start), ...reservation, name: 'Visita anterior' })
  assert.deepEqual(await events(), [])
  await setDoc(doc(worker, config), { publicKey: 'clave-de-prueba' })
  await registerDevice(admin, 'iphone', device.uid, device.email, subscription)
  assert.deepEqual(await agenda(), [reservation])
  assert.deepEqual(await events(), [])

  const next = { ...reservation, id: 'otra', start: '2027-01-03', end: '2027-01-04', status: 'pending' }
  const pending = await save({
    ...blankBooking(next.start), ...next, name: 'Visita nueva', phone: 'privado', notes: 'privada',
  })
  assert.deepEqual(await agenda(), [reservation])
  const confirmed = await save({ ...pending, status: 'confirmed' })
  const projection = { ...next, status: 'confirmed' }
  assert.deepEqual(await agenda(), [reservation, projection])
  const edited = await save({ ...confirmed, guests: 3 })
  assert.deepEqual(await agenda(), [reservation, { ...projection, guests: 3 }])
  await saveToCalendar(admin, { type: 'remove', booking: edited })
  const blocked = await save({ ...blankBooking(next.start, true), name: 'Uso familiar' })
  const renamed = await save({ ...blocked, name: 'Mantención' })
  const extended = await save({ ...renamed, end: '2027-01-07' })
  await saveToCalendar(admin, { type: 'remove', booking: extended })
  assert.deepEqual(await agenda(), [reservation])

  const queued = await events()
  assert.equal(queued.length, 5)
  const blocks = queued.filter(e => e.tipo === 'bloqueo').map(e => e.reserva)
  assert.deepEqual(blocks.map(b => b.end).sort(), ['2027-01-04', '2027-01-07'])
  assert.ok(blocks.every(b => b.status === 'blocked' && b.guests === 0 && !('name' in b)))
  assert.deepEqual(Object.fromEntries(queued.filter(e => e.tipo !== 'bloqueo').map(e => [e.tipo, e.reserva])), {
    nueva: next, confirmada: projection, cancelada: { ...projection, guests: 3 },
  })
})
