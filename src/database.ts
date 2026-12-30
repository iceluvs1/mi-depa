import { doc, onSnapshot, runTransaction, type Firestore } from 'firebase/firestore'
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
      ? 'Esta cuenta no tiene acceso al departamento. Usa una de las dos cuentas autorizadas.'
      : 'No se pudo cargar el calendario. Revisa la conexión y la configuración de Firestore.')
  })
}

// Todas las reservas comparten un documento para que dos escrituras sobre la
// misma noche se comparen siempre con la última versión del calendario.
export async function saveToCalendar(db: Firestore, change: Change) {
  if (change.type === 'clearSamples') throw new Error('Operación solo disponible en modo local.')
  const calendar = doc(db, 'calendarios/depa')
  await runTransaction(db, async transaction => {
    const current = await transaction.get(calendar)
    const reservas = applyChange(readRows(current.data()), change)
    transaction.set(calendar, { reservas })
  })
}
