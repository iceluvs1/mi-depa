import test from 'node:test'
import assert from 'node:assert/strict'
import { bookingAlerts, tomorrowAlerts } from '../avisos/events.mjs'
import { blankBooking } from '../src/bookings.ts'

const confirmed = {
  ...blankBooking('2027-01-01'), id: 'id-privado', name: 'Nombre privado',
  phone: '987654321', notes: 'Nota privada', paid: 50000, total: 100000, version: 1,
}
const pending = { ...confirmed, status: 'pending' }
const blocked = blankBooking('2027-01-01', true)
const eve = new Date('2027-01-01T02:30:00Z') // 31 de diciembre en Santiago

test('primera reserva, confirmación y cancelación generan avisos sin datos personales', () => {
  const [created] = bookingAlerts([], [confirmed])
  const [requested] = bookingAlerts([], [pending])
  const [accepted] = bookingAlerts([pending], [confirmed])
  const [canceled] = bookingAlerts([confirmed], [])
  const [arrival] = tomorrowAlerts([confirmed], eve)
  assert.equal(created.title, '✅ Nueva reserva confirmada')
  assert.equal(requested.title, 'Nueva reserva pendiente')
  assert.equal(accepted.title, '✅ Reserva confirmada')
  assert.equal(canceled.title, '❌ Reserva cancelada')
  assert.equal(arrival.title, '🔔 Mañana llegan 2 huéspedes')
  assert.equal(canceled.body, 'Se canceló una reserva para el 1 de enero por 1 noche.')
  const four = { ...confirmed, start: '2027-01-03', end: '2027-01-07' }
  assert.equal(bookingAlerts([], [four])[0].body, 'Se realizó una reserva para el 3 de enero por 4 noches.')
  assert.deepEqual(bookingAlerts([pending], []), [canceled])
  assert.deepEqual(bookingAlerts([], [confirmed]), [created])
  assert.deepEqual(tomorrowAlerts([confirmed], eve), [arrival])
  assert.equal(new Set([requested.tag, accepted.tag, canceled.tag, arrival.tag]).size, 4)
  for (const alert of [created, requested, accepted, canceled, arrival]) {
    assert.deepEqual(Object.keys(alert).sort(), ['body', 'tag', 'title'])
    assert.doesNotMatch(JSON.stringify(alert), /privad|987654321|50000|100000/i)
  }
})

test('bloquear o modificar fechas avisa una vez, sin publicar el motivo ni avisar al desbloquear', () => {
  const block = { ...blocked, name: 'Descanso privado', start: '2027-01-03', end: '2027-01-07' }
  const [alert] = bookingAlerts([], [block])
  assert.equal(alert.title, '🔒 Fechas bloqueadas')
  assert.equal(alert.body, 'Se bloquearon las reservas desde el 3 de enero por 4 noches.')
  assert.deepEqual(bookingAlerts([block], [{ ...block, notes: 'nota nueva' }]), [])
  assert.deepEqual(bookingAlerts([block], [{ ...block, end: '2027-01-04' }])[0].body,
    'Se bloquearon las reservas desde el 3 de enero por 1 noche.')
  assert.deepEqual(bookingAlerts([block], []), [])
})

test('editar o reordenar no cuenta como reservar ni cancelar', () => {
  const edited = { ...confirmed, version: 2, paid: 70000, start: '2026-12-31', guests: 3 }
  assert.deepEqual(bookingAlerts([blocked], []), [])
  assert.deepEqual(bookingAlerts([confirmed, blocked], [blocked, edited]), [])
  const replacement = { ...confirmed, id: 'otra' }
  assert.deepEqual(bookingAlerts([confirmed], [replacement]).map(a => a.title),
    ['❌ Reserva cancelada', '✅ Nueva reserva confirmada'])
})

test('solo se recuerda la entrada confirmada de mañana en Santiago, incluso en año nuevo', () => {
  const other = [pending, blocked, blankBooking('2026-12-31'), blankBooking('2027-01-02')]
  assert.deepEqual(tomorrowAlerts(other, eve), [])
  const one = { ...confirmed, guests: 1 }
  assert.equal(tomorrowAlerts([...other, one], eve)[0].title, '🔔 Mañana llega 1 huésped')
  assert.deepEqual(tomorrowAlerts([one], new Date('2027-01-01T03:30:00Z')), [])
})

test('la fecha de mañana se calcula por día civil al cambiar la hora en Chile', () => {
  for (const [now, tomorrow] of [
    ['2026-09-06T03:30:00Z', '2026-09-06'],
    ['2026-04-05T03:30:00Z', '2026-04-05'],
    ['2028-02-28T18:00:00Z', '2028-02-29'],
  ]) {
    assert.equal(tomorrowAlerts([blankBooking(tomorrow)], new Date(now)).length, 1)
  }
})

test('campos mal formados no se interpolan en un aviso ni interrumpen los avisos válidos', () => {
  const invalid = [null, { ...confirmed, guests: confirmed.name }, { ...confirmed, end: '2027-02-29' }]
  assert.deepEqual(bookingAlerts([], [...invalid, confirmed]), bookingAlerts([], [confirmed]))
  assert.deepEqual(tomorrowAlerts(invalid, eve), [])
})
