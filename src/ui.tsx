import { useEffect, useRef, type ReactNode } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, LockKeyhole, Plus, X } from 'lucide-react'
import { statuses, type Status } from './bookings'
import { firstDay, monthTitle, shiftMonth } from './dates'

export function Brand() {
  return <span className="brand"><img src={import.meta.env.BASE_URL + 'depa.svg'} alt="" width="42" height="42" />MiDepa</span>
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={'badge ' + status}>
    {status === 'blocked' ? <LockKeyhole size={13} /> : <i className="dot" />}{statuses[status]}
  </span>
}

export function Modal({ title, close, children, busy = false, small = false }: {
  title: ReactNode; close: () => void; children: ReactNode; busy?: boolean; small?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const current = dialog.current!
    current.showModal()
    return () => current.close()
  }, [])
  return <dialog ref={dialog} className={small ? 'small' : ''} aria-labelledby="dialog-title"
    onCancel={e => { e.preventDefault(); if (!busy) close() }}
    onClick={e => { if (e.target === dialog.current && !busy) close() }}>
    <div className="dialog-content">
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon plain" aria-label="Cerrar" disabled={busy} onClick={close}><X /></button>
      </div>
      {children}
    </div>
  </dialog>
}

export function Hero({ title, create }: { title: string; create: (block: boolean) => void }) {
  return <section className="hero">
    <h1>{title}</h1>
    <div className="actions">
      <button className="btn primary" onClick={() => create(false)}><Plus /> Nueva reserva</button>
      <button className="btn" onClick={() => create(true)}><LockKeyhole /> Bloquear fechas</button>
    </div>
  </section>
}

export type MonthControls = {
  month: string; setMonth: (day: string) => void; currentDay: string
}

export function MonthBar({ month, setMonth, currentDay }: MonthControls) {
  return <div className="month-bar">
    <h2 aria-live="polite">{monthTitle(month)}</h2>
    <div className="arrows">
      <button className="btn today" onClick={() => setMonth(firstDay(currentDay))}>
        <CalendarDays size={16} /> Hoy
      </button>
      <button className="icon" aria-label="Mes anterior" disabled={month <= '1900-01-01'}
        onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></button>
      <button className="icon" aria-label="Mes siguiente" disabled={month >= '9998-12-01'}
        onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></button>
    </div>
  </div>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><CalendarDays size={28} />{children}</div>
}
