import { applyChange, blankBooking, type Booking, type Change, type Status } from './bookings.ts'
import { addDays, firstDay, nights, shiftMonth, today } from './dates.ts'

const storageKey = 'midepa:demo:1' + (import.meta.env?.BASE_URL === '/mi-depa/' ? ':pages' : '')

export function samples(day: string): Booking[] {
  const m = firstDay(day)
  const next = shiftMonth(m, 1)
  const days = nights(m, next)
  function make(name: string, start: number, length: number, status: Status, guests: number, month = m) {
    const date = addDays(month, start - 1)
    const total = status === 'blocked' ? 0 : length * 55000
    return {
      ...blankBooking(date), id: 'demo-' + date, version: 1, name, end: addDays(date, length),
      guests, status, total, paid: status === 'pending' ? 0 : start % 2 ? total : total / 2,
    }
  }
  return [
    make('Camila Rojas', 2, 3, 'confirmed', 2),
    make('Diego Muñoz', 7, 3, 'pending', 3),
    make('Valentina Silva', 12, 3, 'confirmed', 4),
    make('Uso familiar', 16, 2, 'blocked', 0),
    make('Javier López', 19, 2, 'pending', 2),
    make('Paula Torres', 23, 4, 'confirmed', 3),
    make('Matías Díaz', days - 1, 2, 'confirmed', 2),
    make('Sofía Martínez', 3, 4, 'confirmed', 3, next),
    make('Lucas Pérez', 10, 3, 'pending', 2, next),
    make('Isidora Castro', 16, 5, 'confirmed', 4, next),
    make('Mantención', 23, 2, 'blocked', 0, next),
    make('Daniela Soto', 26, 3, 'confirmed', 2, next),
  ]
}

export function readLocal(): Booking[] {
  const stored = localStorage.getItem(storageKey)
  if (stored !== null) return JSON.parse(stored)
  const rows = samples(today())
  localStorage.setItem(storageKey, JSON.stringify(rows))
  return rows
}

export function subscribeLocal(display: (rows: Booking[]) => void) {
  const listener = (event: StorageEvent) => {
    if (event.key === storageKey) display(readLocal())
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

export async function writeLocal(change: Change, display: (rows: Booking[]) => void) {
  const commit = () => {
    const next = applyChange(readLocal(), change)
    localStorage.setItem(storageKey, JSON.stringify(next))
    display(next)
  }
  if (navigator.locks) await navigator.locks.request(storageKey, commit)
  else commit()
}
