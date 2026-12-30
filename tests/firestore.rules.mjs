import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { once, EventEmitter } from 'node:events'
import { blankBooking } from '../src/bookings.ts'
import { listen, saveToCalendar } from '../src/database.ts'
import { after, before, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc, updateDoc, collection, getDocs } from 'firebase/firestore'

let env
const members = ['ana@example.com', 'juan@example.com']
const access = 'privado/administradores'
const path = 'calendarios/depa'
const data = { reservas: [] }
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

test('la lista de acceso exige exactamente dos cuentas distintas', async () => {
  for (const accounts of [[members[0]], [members[0], members[0]], [...members, 'otra@example.com']]) {
    await configure(accounts)
    await assertFails(getDoc(doc(account(members[0]), path)))
  }
  await configure(members)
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
