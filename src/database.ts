import {
  collection, doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp, type Firestore,
} from 'firebase/firestore'
import { applyChange, byDate, type Booking, type Change } from './bookings.ts'
export { getFirestore } from 'firebase/firestore'

function readRows(data: { reservas?: Booking[] } | undefined) {
  if (!data) return []
  if (!Array.isArray(data.reservas)) throw new Error('Formato de calendario incorrecto.')
  return data.reservas.sort(byDate)
}

export function listen(db: Firestore, show: (rows: Booking[], offline: boolean) => void, fail: (message: string) => void) {
  // Esperar la autorización del servidor antes de mostrar la caché a un usuario nuevo.
  let authorized = false
  return onSnapshot(doc(db, 'calendarios/depa'), { includeMetadataChanges: true }, snapshot => {
    const offline = snapshot.metadata.fromCache
    if (!offline) authorized = true
    if (!authorized) return
    try {
      show(readRows(snapshot.data()), offline)
    } catch {
      fail('Revisa el formato del calendario en Firestore.')
    }
  }, error => {
    fail(error.code === 'permission-denied'
      ? 'Esta cuenta no tiene acceso al departamento. Usa una cuenta autorizada.'
      : 'No se pudo cargar el calendario. Revisa la conexión y la configuración de Firestore.')
  })
}

// El emisor solo recibe los datos necesarios para redactar el aviso.
const summary = ({ id, start, end, status, guests }: Booking) => ({ id, start, end, status, guests })
const agenda = (rows: Booking[]) => ({ reservas: rows.filter(b => b.status === 'confirmed').map(summary) })

export async function notificationKey(db: Firestore): Promise<string> {
  try {
    const config = await getDocFromServer(doc(db, 'avisosSistema/config'))
    return config.data()?.publicKey || ''
  } catch (error) {
    // Las instalaciones anteriores aún no tienen las reglas para avisos.
    if ((error as {code?: string}).code === 'permission-denied') return ''
    throw error
  }
}

export async function registerDevice(db: Firestore, id: string, uid: string, email: string, subscription: PushSubscriptionJSON) {
  await runTransaction(db, async transaction => {
    const current = await transaction.get(doc(db, 'calendarios/depa'))
    transaction.set(doc(db, 'dispositivosPush', id), { uid, email, subscription, creado: serverTimestamp() })
    // Incluye también las reservas realizadas antes de activar los avisos.
    transaction.set(doc(db, 'avisosSistema/agenda'), agenda(readRows(current.data())))
  })
}

// Todas las reservas comparten un documento para que dos escrituras sobre la
// misma noche se comparen siempre con la última versión del calendario.
export async function saveToCalendar(db: Firestore, change: Change) {
  if (change.type === 'clearSamples') throw new Error('Operación solo disponible en modo local.')
  const calendar = doc(db, 'calendarios/depa')
  const enabled = await notificationKey(db)
  const event = doc(collection(db, 'avisosCola'))
  await runTransaction(db, async transaction => {
    const current = await transaction.get(calendar)
    const rows = readRows(current.data())
    const reservas = applyChange(rows, change)
    transaction.set(calendar, { reservas })
    if (!enabled) return
    const previous = rows.find(row => row.id === change.booking.id)
    if (change.booking.status === 'blocked') {
      if (change.type === 'save' && (previous?.start !== change.booking.start || previous.end !== change.booking.end))
        transaction.set(event, { tipo: 'bloqueo', reserva: summary(change.booking), creado: serverTimestamp() })
      return
    }
    transaction.set(doc(db, 'avisosSistema/agenda'), agenda(reservas))
    const tipo = change.type === 'remove' ? 'cancelada' : !previous ? 'nueva'
      : previous.status === 'pending' && change.booking.status === 'confirmed' ? 'confirmada' : null
    if (tipo) transaction.set(event, {
      tipo, reserva: summary(change.type === 'remove' ? previous! : change.booking), creado: serverTimestamp(),
    })
  })
}
