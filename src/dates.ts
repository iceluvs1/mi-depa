export const months = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]
export const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const dayMillis = 86400000
const localCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
})

export const today = () => localCalendar.format(new Date())
export const firstDay = (day: string) => day.slice(0, 7) + '-01'
export const dayNumber = (day: string) => Number(day.slice(8))
export const monthIndex = (day: string) => Number(day.slice(5, 7)) - 1
export const monthName = (day: string) => months[monthIndex(day)]
export const monthTitle = (day: string) => `${monthName(day)} ${day.slice(0, 4)}`
export const shortMonth = (day: string) => monthName(day).slice(0, 3).toLowerCase()
export const shortDate = (day: string) => `${dayNumber(day)} ${shortMonth(day)}`
export const dateLabel = (day: string) =>
  `${dayNumber(day)} de ${monthName(day).toLowerCase()} de ${day.slice(0, 4)}`

// Las fechas representan días del calendario. UTC evita noches de 23 o 25 horas.
const iso = (value: number) => new Date(value).toISOString().slice(0, 10)
export const addDays = (day: string, count: number) => iso(Date.parse(day) + dayMillis * count)
export const shiftMonth = (day: string, offset: number) =>
  iso(Date.UTC(Number(day.slice(0, 4)), monthIndex(day) + offset, 1))
export const nights = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / dayMillis
export const validDay = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && iso(Date.parse(day)) === day

export function calendarWeeks(month: string): string[][] {
  const start = firstDay(month)
  const offset = (new Date(start).getUTCDay() + 6) % 7
  const count = Math.ceil((offset + nights(start, shiftMonth(start, 1))) / 7)
  return Array.from({ length: count }, (_, week) =>
    Array.from({ length: 7 }, (_, index) => addDays(start, week * 7 + index - offset)))
}

export function dateRange(start: string, end: string) {
  const differentYears = start.slice(0, 4) !== end.slice(0, 4)
  const left = firstDay(start) === firstDay(end) ? dayNumber(start) : shortDate(start)
  return `${left}${differentYears ? ' ' + start.slice(0, 4) : ''} – ${shortDate(end)} ${end.slice(0, 4)}`
}

export const nightText = (n: number) => n === 1 ? '1 noche' : `${n} noches`
export const guestText = (n: number) => n === 1 ? '1 huésped' : `${n} huéspedes`
const pesos = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' })
export const money = (n: number) => pesos.format(n)
