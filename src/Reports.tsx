import { useState } from 'react'
import { ChevronRight, Search, X } from 'lucide-react'
import { monthStats, statuses, type Booking } from './bookings'
import { dateRange, guestText, money, nights, nightText } from './dates'
import { Empty, MonthBar, StatusBadge, type MonthControls } from './ui'
import { Occupancy } from './Calendar'

type ReportProps = {
  rows: Booking[]
  currentDay: string
  select: (b: Booking) => void
}

const searchable = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

export function Reservations({ rows, currentDay, select }: ReportProps) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [period, setPeriod] = useState('all')
  const matches = rows.filter(b =>
    (status === 'all' || b.status === status) &&
    searchable([b.name, b.phone, b.notes].join(' ')).includes(searchable(search.trim())))
  const future = matches.filter(b => b.end > currentDay)
  const past = matches.filter(b => b.end <= currentDay).reverse()
  const visible = period === 'future' ? future : period === 'past' ? past : [...future, ...past]
  return <section className="surface report">
    <div className="filters">
      <div className="search">
        <Search size={18} />
        <input type="search" placeholder="Buscar por nombre, teléfono o nota" aria-label="Buscar reservas"
          value={search} onChange={e => setSearch(e.target.value)} />
        {search && <button className="icon plain" onClick={() => setSearch('')} aria-label="Limpiar búsqueda"><X size={17} /></button>}
      </div>
      <select aria-label="Período" value={period} onChange={e => setPeriod(e.target.value)}>
        <option value="all">Todas las fechas</option>
        <option value="future">En curso y próximas</option>
        <option value="past">Pasadas</option>
      </select>
      <select aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="all">Todos los estados</option>
        <option value="confirmed">Confirmadas</option>
        <option value="pending">Pendientes</option>
        <option value="blocked">Bloqueadas</option>
      </select>
    </div>
    {visible.length > 0 ? <div className="list">
      {visible.map(b => <button className="reservation-row" key={b.id} onClick={() => select(b)}>
        <span className="list-name"><strong>{b.name}</strong><small>
          {b.guests ? guestText(b.guests) : 'Bloqueo'}
        </small></span>
        <span className="list-date">{dateRange(b.start, b.end)}<small>{nightText(nights(b.start, b.end))}</small></span>
        <StatusBadge status={b.status} />
        <span className="list-cost">{b.status === 'blocked' ? '—' : money(b.total)}
          {b.total > 0 && <small>{b.total === b.paid ? 'Pagado' : 'Falta ' + money(b.total - b.paid)}</small>}
        </span>
        <ChevronRight size={18} />
      </button>)}
    </div> : <Empty>No hay reservas que coincidan con estos filtros.</Empty>}
  </section>
}

export function Summary({ rows, select, ...controls }: ReportProps & MonthControls) {
  const stats = monthStats(rows, controls.month)
  return <section className="surface report">
    <MonthBar {...controls} />
    <div className="summary-column">
      <div><Occupancy stats={stats} />
        <p className="hint">La ocupación cuenta las noches confirmadas de las {stats.days} del mes.</p>
      </div>
      <div className="totals">
        <h2>Pagos de reservas confirmadas</h2>
        <dl>
          <div><dt>Total acordado</dt><dd>{money(stats.total)}</dd></div>
          <div><dt>Recibido</dt><dd>{money(stats.paid)}</dd></div>
          <div><dt>Por cobrar</dt><dd>{money(stats.total - stats.paid)}</dd></div>
        </dl>
        <p className="hint">Montos en pesos chilenos según el mes de entrada.</p>
      </div>
    </div>
    <h2>Llegadas del mes</h2>
    {stats.arrivals.length > 0 ? <div className="list">
      {stats.arrivals.map(b => <button className="reservation-row" key={b.id} onClick={() => select(b)}>
        <span className="list-name"><strong>{b.name}</strong><small>{statuses[b.status]}</small></span>
        <span className="list-date">{dateRange(b.start, b.end)}<small>{nightText(nights(b.start, b.end))}</small></span>
        <span className="list-money">{money(b.paid)}<small>Recibido</small></span>
        <span className="list-cost">{money(b.total - b.paid)}<small>Por cobrar</small></span>
        <ChevronRight size={18} />
      </button>)}
    </div> : <Empty>No hay entradas este mes.</Empty>}
  </section>
}
