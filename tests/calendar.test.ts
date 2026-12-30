import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, calendarWeeks, nights, validDay, shiftMonth } from '../src/dates.ts'
import {
  applyChange, blankBooking, coversDay, monthStats, nextFreeDay, validateBooking,
} from '../src/bookings.ts'
import { samples } from '../src/local.ts'

const visit = {
  ...blankBooking('2027-01-29'), name: 'A', total: 50000, paid: 23000, end: '2027-02-02',
}
const saved = applyChange([], { type: 'save', booking: visit })
const second = { ...blankBooking('2027-02-02'), name: 'B' }

test('el calendario parte en lunes y contiene semanas completas de 4 a 6 filas', () => {
  assert.equal(calendarWeeks('2027-02-01').length, 4)
  assert.equal(calendarWeeks('2026-12-01')[0][0], '2026-11-30')
  assert.equal(calendarWeeks('2027-05-01').length, 6)
  for (const row of calendarWeeks('2027-05-01')) assert.equal(row.length, 7)
})

test('las fechas de año nuevo, febrero bisiesto y cambios de hora cuentan noches enteras', () => {
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01')
  assert.equal(shiftMonth('2026-01-01', -1), '2025-12-01')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(nights('2028-02-28', '2028-03-01'), 2)
  assert.equal(nights('2026-09-05', '2026-09-07'), 2)
  assert.ok(!validDay('2027-02-29'))
})

test('el mismo día puede salir un huésped y entrar otro', () => {
  assert.equal(coversDay(visit, second.start), false)
  const rows = applyChange(saved, { type: 'save', booking: second })
  assert.equal(rows.length, 2)
  assert.equal(nextFreeDay(rows, visit.start), second.end)
})

test('confirmadas, pendientes y bloqueos evitan cruces, incluso al editar', () => {
  for (const status of ['confirmed', 'pending', 'blocked'] as const) {
    const rows = [{ ...saved[0], status }]
    for (const [start, end] of [['2027-01-28','2027-01-30'], ['2027-01-29','2027-02-02'],
      ['2027-01-28','2027-02-04'], ['2027-02-01','2027-02-02']]) {
      assert.throws(() => applyChange(rows, { type: 'save', booking: { ...second, start, end } }), /coinciden/)
    }
    const both = applyChange(rows, { type: 'save', booking: second })
    assert.throws(() => applyChange(both, { type: 'save', booking: { ...both[1], start: visit.start } }), /coinciden/)
  }
})

test('un borrador antiguo no pisa ni elimina cambios de la otra persona', () => {
  const newer = applyChange(saved, { type: 'save', booking: { ...saved[0], paid: 30000 } })
  assert.equal(newer[0].version, 2)
  for (const type of ['save','remove'] as const) {
    assert.throws(() => applyChange(newer, { type, booking: saved[0] }), /modificó/)
  }
  const empty = applyChange(newer, { type: 'remove', booking: newer[0] })
  assert.equal(empty.length, 0)
  assert.throws(() => applyChange(empty, { type: 'save', booking: newer[0] }), /modificó/)
})

test('no se aceptan fechas vacías, cero noches, montos erróneos ni nombres vacíos', () => {
  for (const change of [{ start: '' }, { end: visit.start }, { paid: 60000 }, { guests: 0 },
    { paid: -3 }, { total: 1.5 }, { name: '  ' }]) {
    assert.notEqual(validateBooking({ ...visit, ...change }, []), '')
  }
})

test('las noches se reparten entre meses y los pagos se contabilizan solo el mes de entrada', () => {
  const rows = [visit, { ...second, status: 'pending' as const, total: 90000 }]
  const jan = monthStats(rows, visit.start)
  const feb = monthStats(rows, second.start)
  assert.equal(jan.confirmed, 3)
  assert.equal(jan.total, 50000)
  assert.equal(jan.paid, 23000)
  assert.equal(feb.confirmed, 1)
  assert.equal(feb.pending, 1)
  assert.equal(feb.free, 26)
  assert.equal(feb.total, 0)
})

test('los ejemplos no se superponen y quitarlos conserva los datos propios', () => {
  for (let i = 0; i < 24; i++) {
    const rows = samples(shiftMonth('2027-01-01', i))
    for (const b of rows) assert.equal(validateBooking(b, rows), '')
    assert.deepEqual(applyChange([...rows, ...saved], { type: 'clearSamples' }), saved)
  }
})
