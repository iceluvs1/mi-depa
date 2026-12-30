import { useEffect, useRef, useState } from 'react'
import {
  Bell, BellRing, BookOpen, CalendarDays, ChartColumn, ChevronDown, Download, LogOut, Trash2, UserRound,
} from 'lucide-react'
import { sample, type Booking } from './bookings'
import type { Profile } from './cloud'
import { addDays, dateRange } from './dates'
import { Brand, Empty } from './ui'

const pages = [
  { title: 'Calendario', Icon: CalendarDays },
  { title: 'Reservas', Icon: BookOpen },
  { title: 'Resumen', Icon: ChartColumn },
] as const

export type Page = typeof pages[number]['title']

type HeaderProps = {
  page: Page
  navigate: (page: Page) => void
  rows: Booking[]
  currentDay: string
  select: (booking: Booking) => void
  profile?: Profile
  logout?: () => void
  clearSamples: () => void
  install: () => void
  notifications: () => void
}

export function Header({ page, navigate, rows, currentDay, select, profile, logout, clearSamples, install, notifications }: HeaderProps) {
  const [menu, setMenu] = useState<'account' | 'alerts' | null>(null)
  const popup = useRef<HTMLDivElement>(null)
  const tomorrow = addDays(currentDay, 1)
  const alerts = rows.filter(b => b.status !== 'blocked' &&
    (b.start === currentDay || b.end === currentDay || b.start === tomorrow || (b.status === 'pending' && b.end > currentDay)))
  useEffect(() => {
    if (!menu) return
    const close = (e: Event) => { if (!popup.current?.contains(e.target as Node)) setMenu(null) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape)
    document.addEventListener('focusin', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('focusin', close)
    }
  }, [menu])

  return <header className="top">
    <div className="container top-inner">
      <button className="home" aria-label="MiDepa, volver al calendario" onClick={() => navigate('Calendario')}>
        <Brand />
      </button>
      <nav aria-label="Principal">
        {pages.map(({ title, Icon }) => <button key={title} onClick={() => navigate(title)}
          aria-current={page === title ? 'page' : undefined}>
          <Icon size={19} />{title}
        </button>)}
      </nav>
      <div ref={popup} className="header-tools">
        <button className="icon plain alert" aria-label={'Avisos (' + alerts.length + ')'} aria-expanded={menu === 'alerts'}
          onClick={() => setMenu(menu === 'alerts' ? null : 'alerts')}>
          <Bell />{alerts.length > 0 && <i />}
        </button>
        <span className="divider" />
        <button className="account" aria-label="Mi cuenta" aria-expanded={menu === 'account'}
          onClick={() => setMenu(menu === 'account' ? null : 'account')}>
          <span className="avatar">{profile ? profile.name.slice(0, 1) : <UserRound size={20} />}</span>
          <span className="account-name">{profile ? profile.name.split(' ')[0] : 'Modo local'}</span>
          <ChevronDown size={16} />
        </button>
        {menu === 'account' && <div className="popover account-menu">
          <strong>{profile?.name || 'Modo local'}</strong>
          <p>{profile?.email || 'Los datos de prueba solo se guardan en este navegador.'}</p>
          {!window.matchMedia('(display-mode: standalone)').matches &&
            <button onClick={() => { setMenu(null); install() }}><Download /> Instalar MiDepa</button>}
          {!profile && rows.some(sample) && <button onClick={() => { setMenu(null); clearSamples() }}>
            <Trash2 /> Quitar ejemplos
          </button>}
          {profile && <button onClick={logout}><LogOut /> Cerrar sesión</button>}
        </div>}
        {menu === 'alerts' && <div className="popover alert-menu">
          <strong>Avisos</strong>
          {profile && <button className="push-settings" onClick={() => { setMenu(null); notifications() }}>
            <BellRing /> Notificaciones del dispositivo
          </button>}
          {alerts.length === 0 && <Empty>No hay avisos por ahora.</Empty>}
          {alerts.map(b => <button key={b.id} onClick={() => { setMenu(null); select(b) }}>
            <i className={'dot ' + b.status} />
            <span>{b.name}<small>{b.end === currentDay ? 'Sale hoy' : b.start === currentDay ? 'Llega hoy'
              : b.start === tomorrow && b.status === 'confirmed' ? 'Llega mañana' : 'Por confirmar'}
              {' · '}{dateRange(b.start, b.end)}</small></span>
          </button>)}
        </div>}
      </div>
    </div>
  </header>
}
