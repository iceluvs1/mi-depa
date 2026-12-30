import { ArrowRight, ChevronRight, LockKeyhole } from 'lucide-react'
import { coversDay, monthStats, overlaps, statuses, type Booking, type MonthStats } from './bookings'
import {
  addDays, calendarWeeks, dateLabel, dayNumber, firstDay, guestText, nights, nightText,
  shortMonth, weekdays,
} from './dates'
import { Empty, MonthBar, type MonthControls } from './ui'

type CalendarProps = MonthControls & {
  rows: Booking[]
  select: (booking: Booking) => void
  startBooking: (day: string) => void
  seeAll: () => void
  seeSummary: () => void
}

export function Calendar({ rows, select, startBooking, seeAll, seeSummary, ...controls }: CalendarProps) {
  const { month, currentDay } = controls
  const nextArrivals = rows.filter(b => b.start >= currentDay && b.status !== 'blocked').slice(0, 3)
  return <div className="dashboard">
    <section className="surface calendar">
      <MonthBar {...controls} />
      <div className="weekdays">{weekdays.map(label => <span key={label}>{label}</span>)}</div>
      <div className="calendar-grid">
        {calendarWeeks(month).map(week => {
          const start = week[0]
          const end = addDays(week[6], 1)
          const entries = rows.filter(b => overlaps(b, start, end))
          return <div className="week" key={start}>
            {week.map((day, index) => {
              const b = entries.find(entry => coversDay(entry, day))
              const isToday = currentDay === day
              const label = b ? `${b.name}, ${statuses[b.status]}` : 'Libre, crear reserva'
              return <button key={day} style={{ gridColumn: index + 1 }}
                className={'day' + (firstDay(day) !== month ? ' adjacent' : '')}
                aria-label={dateLabel(day) + ', ' + label} aria-current={isToday ? 'date' : undefined}
                onClick={() => b ? select(b) : startBooking(day)}>
                <span>{dayNumber(day)}</span>
              </button>
            })}
            {entries.map(b => {
              const from = Math.max(nights(start, b.start), 0)
              const to = Math.min(nights(start, b.end), 7)
              const stripe = [
                'stripe', b.status, b.start < start && 'continued', b.end > end && 'continues',
                to - from === 1 && 'one-night',
              ].filter(Boolean).join(' ')
              return <button key={b.id} className={stripe} style={{ gridColumn: `${from + 1} / ${to + 1}` }}
                tabIndex={-1} onClick={() => select(b)} aria-label={b.name + ', ' + statuses[b.status]}>
                {b.status === 'blocked' ? <LockKeyhole size={13} /> : <i className="dot" />}
                <span className="full-name">{b.name}</span>
                <span className="short-name">{b.status === 'blocked' ? 'Bloqueo' : b.name.split(' ')[0]}</span>
              </button>
            })}
          </div>
        })}
      </div>
      <div className="legend">
        <span><i className="dot confirmed" />Confirmada</span>
        <span><i className="dot pending" />Pendiente</span>
        <span><i className="dot blocked" />Bloqueada</span>
      </div>
    </section>
    <aside className="sidebar">
      <section className="surface overview">
        <div className="section-header">
          <h2>Resumen del mes</h2>
          <button className="icon plain" onClick={seeSummary} aria-label="Ver resumen del mes"><ArrowRight size={20} /></button>
        </div>
        <Occupancy stats={monthStats(rows, month)} />
      </section>
      <section className="surface arrivals">
        <div className="section-header">
          <h2>Próximas llegadas</h2>
        </div>
        {nextArrivals.length ? <div className="next-rows">
          {nextArrivals.map(b => <button key={b.id} className="arrival" onClick={() => select(b)}>
            <span className="date-tile">{dayNumber(b.start)}<small>{shortMonth(b.start)}</small></span>
            <span className="arrival-info">
              <strong>{b.name}</strong>
              <span>{nightText(nights(b.start, b.end))} · {guestText(b.guests)}</span>
            </span>
            <i className={'dot ' + b.status} role="img" aria-label={statuses[b.status]} title={statuses[b.status]} />
            <ChevronRight size={18} />
          </button>)}
        </div> : <Empty>Sin próximas llegadas</Empty>}
        <button className="text-link" onClick={seeAll}>Ver todas las reservas <ArrowRight size={16} /></button>
      </section>
    </aside>
  </div>
}

export function Occupancy({ stats }: { stats: MonthStats }) {
  const items = [
    { key: 'confirmed', label: 'Reservadas', amount: stats.confirmed },
    { key: 'pending', label: 'Pendientes', amount: stats.pending },
    { key: 'blocked', label: 'Bloqueadas', amount: stats.blocked },
    { key: 'free', label: 'Libres', amount: stats.free },
  ]
  return <div className="occupancy">
    <div className="donut">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {items.map(({ key, amount }, index) => {
          if (!amount) return null
          const part = 100 * amount / stats.days
          const offset = items.slice(0, index).reduce((sum, row) => sum + row.amount, 0)
          const gap = amount === stats.days ? 0 : 0.72
          return <circle key={key} className={key} cx="60" cy="60" r="52" fill="none"
            strokeWidth="12" pathLength="100" stroke="var(--dot)"
            strokeDasharray={`${part - gap} ${100 - part + gap}`}
            strokeDashoffset={-100 * offset / stats.days} transform="rotate(-90 60 60)" />
        })}
      </svg>
      <strong>{stats.occupied}%</strong><small>Ocupación</small>
    </div>
    <dl className="night-counts">
      {items.map(({ key, amount, label }) => <div key={key}>
        <dt><i className={'dot ' + key} />{label}</dt>
        <dd>{amount}<span className="sr-only"> noches</span></dd>
      </div>)}
    </dl>
  </div>
}
