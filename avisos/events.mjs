const santiago = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
})
const dates = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'UTC', day: 'numeric', month: 'long',
})

function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day
}

function reservation(row) {
  return (row?.status === 'confirmed' || row?.status === 'pending' || row?.status === 'blocked') &&
    typeof row.id === 'string' && row.id && validDay(row.start) && validDay(row.end) &&
    row.end > row.start && Number.isInteger(row.guests) &&
    (row.status === 'blocked' ? row.guests === 0 : row.guests >= 1 && row.guests <= 99)
}

// En la pantalla bloqueada solo se muestran fechas y cantidades.
function alertFor({ start, end, guests }, kind, title, action) {
  const date = dates.format(new Date(start))
  const nights = (Date.parse(end) - Date.parse(start)) / 86400000
  const stay = nights === 1 ? '1 noche' : `${nights} noches`
  const count = guests === 1 ? '1 huésped' : `${guests} huéspedes`
  const tag = `${kind}-${start}`
  if (kind === 'bloqueo') {
    return { title: '🔒 Fechas bloqueadas', body: `Se bloquearon las reservas desde el ${date} por ${stay}.`, tag }
  }
  if (kind === 'llegada') {
    const verb = guests === 1 ? 'llega' : 'llegan'
    return { title: `🔔 Mañana ${verb} ${count}`, body: `La reserva empieza el ${date} y dura ${stay}.`, tag }
  }
  return { title, body: `${action} para el ${date} por ${stay}.`, tag }
}

export function bookingAlerts(before = [], after = []) {
  const previous = new Map(before.map(row => [row?.id, row]))
  const current = new Set(after.map(row => row?.id))
  const alerts = []
  for (const row of before) {
    if (reservation(row) && row.status !== 'blocked' && !current.has(row.id))
      alerts.push(alertFor(row, 'cancelada', '❌ Reserva cancelada', 'Se canceló una reserva'))
  }
  for (const row of after) {
    if (!reservation(row)) continue
    const old = previous.get(row.id)
    if (row.status === 'blocked') {
      if (old?.start !== row.start || old.end !== row.end) alerts.push(alertFor(row, 'bloqueo'))
    } else if (!old) {
      const title = row.status === 'pending' ? 'Nueva reserva pendiente' : '✅ Nueva reserva confirmada'
      alerts.push(alertFor(row, 'nueva', title, row.status === 'pending'
        ? 'Se registró una reserva pendiente' : 'Se realizó una reserva'))
    } else if (old.status === 'pending' && row.status === 'confirmed') {
      alerts.push(alertFor(row, 'confirmada', '✅ Reserva confirmada', 'Se confirmó una reserva'))
    }
  }
  return alerts
}

export function tomorrowAlerts(rows, now = new Date()) {
  // Avanzar un día de calendario en Santiago incluso en noches de 23 o 25 horas.
  const day = new Date(santiago.format(now))
  day.setUTCDate(day.getUTCDate() + 1)
  const tomorrow = day.toISOString().slice(0, 10)
  return rows.filter(row => reservation(row) && row.status === 'confirmed' && row.start === tomorrow)
    .map(row => alertFor(row, 'llegada'))
}
