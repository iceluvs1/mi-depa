import { addDays, firstDay, nights, shiftMonth, validDay } from './dates.ts'

export const statuses = {
  confirmed: 'Confirmada',
  pending: 'Pendiente',
  blocked: 'Bloqueada',
}
export type Status = keyof typeof statuses

export type Booking = {
  id: string
  version: number
  name: string
  start: string
  end: string
  status: Status
  guests: number
  phone: string
  total: number
  paid: number
  notes: string
}

export type Change =
  | { type: 'save'; booking: Booking }
  | { type: 'remove'; booking: Booking }
  | { type: 'clearSamples' }

export type SaveChange = (change: Change) => Promise<void>

export function blankBooking(start: string, block = false): Booking {
  return {
    id: crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-'), version: 0,
    name: '', start, end: addDays(start, 1), status: block ? 'blocked' : 'confirmed',
    guests: block ? 0 : 2, phone: '', total: 0, paid: 0, notes: '',
  }
}

export const byDate = (a: Booking, b: Booking) => a.start.localeCompare(b.start)
export const overlaps = (b: Booking, start: string, end: string) => b.start < end && start < b.end
export const coversDay = (b: Booking, day: string) => b.start <= day && day < b.end
export const sample = (b: Booking) => b.id.startsWith('demo-')

export function nextFreeDay(rows: Booking[], date: string) {
  let day = date
  for (const b of [...rows].sort(byDate)) {
    if (coversDay(b, day)) day = b.end
  }
  return day
}

export function validateBooking(booking: Booking, rows: Booking[]) {
  const { name, start, end, status, guests, total, paid, phone, notes } = booking
  if (!validDay(start) || !validDay(end) || start < '1900-01-01' || end > '9999-12-31')
    return 'Revisa las fechas de entrada y salida.'
  if (end <= start) return 'La salida debe ser posterior a la entrada.'
  if (!name.trim()) return status === 'blocked' ? 'Escribe un motivo.' : 'Escribe el nombre del huésped.'
  if (name.length > 80 || phone.length > 32 || notes.length > 1000) return 'Revisa el largo de los campos.'
  if (!Object.hasOwn(statuses, status)) return 'Estado no válido.'
  if (status !== 'blocked' && (!Number.isInteger(guests) || guests < 1 || guests > 99))
    return 'Ingresa entre 1 y 99 huéspedes.'
  if (![total, paid].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 999999999))
    return 'Revisa los montos en pesos.'
  if (paid > total) return 'El abono no puede superar el total.'
  const conflict = rows.find(b => b.id !== booking.id && overlaps(b, start, end))
  if (conflict) return `Estas fechas coinciden con «${conflict.name}». Elige otras fechas.`
  return ''
}

export class BookingError extends Error {}

// Esta función se vuelve a ejecutar al reintentar una transacción de Firestore.
export function applyChange(rows: Booking[], change: Change) {
  if (change.type === 'clearSamples') return rows.filter(b => !sample(b))
  const entry = change.booking
  const current = rows.find(b => b.id === entry.id)
  if ((current?.version ?? 0) !== entry.version || (change.type === 'remove' && !current)) {
    throw new BookingError('Otra persona modificó esta reserva. Vuelve a abrirla para ver los cambios.')
  }
  const remaining = rows.filter(b => b.id !== entry.id)
  if (change.type === 'remove') return remaining
  const error = validateBooking(entry, rows)
  if (error) throw new BookingError(error)
  return [...remaining, { ...entry, name: entry.name.trim(), version: entry.version + 1 }].sort(byDate)
}

export function monthStats(rows: Booking[], month: string) {
  const start = firstDay(month)
  const end = shiftMonth(start, 1)
  const days = nights(start, end)
  const count = { confirmed: 0, pending: 0, blocked: 0 }
  const arrivals: Booking[] = []
  for (const b of rows) {
    if (!overlaps(b, start, end)) continue
    count[b.status] += nights(b.start < start ? start : b.start, b.end > end ? end : b.end)
    if (b.start >= start && b.status !== 'blocked') arrivals.push(b)
  }
  const free = days - count.confirmed - count.pending - count.blocked
  const occupied = Math.round((100 * count.confirmed) / days)
  const confirmed = arrivals.filter(b => b.status === 'confirmed')
  const total = confirmed.reduce((sum, b) => sum + b.total, 0)
  const paid = confirmed.reduce((sum, b) => sum + b.paid, 0)
  return { days, ...count, free, occupied, arrivals, total, paid }
}

export type MonthStats = ReturnType<typeof monthStats>
