import { lazy, Suspense, useEffect, useState } from 'react'
import { CircleCheck, WifiOff } from 'lucide-react'
import { blankBooking, nextFreeDay, type Booking, type SaveChange } from './bookings'
import { firstDay, today } from './dates'
import { Header, type Page } from './Header'
import { Hero, Modal } from './ui'
import { Calendar } from './Calendar'
import { BookingDialog } from './BookingDialog'
import { Reservations, Summary } from './Reports'
import type { Profile } from './cloud'

const PushDialog = lazy(() => import('./PushDialog'))

type Props = {
  profile?: Profile
  offline?: boolean
  logout?: () => void
  rows: Booking[]
  save: SaveChange
}
interface InstallEvent extends Event { prompt: () => Promise<void> }
let installEvent: InstallEvent | undefined
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  installEvent = e as InstallEvent
})

export function App({ profile, offline, logout, rows, save }: Props) {
  const [page, setPage] = useState<Page>('Calendario')
  const [currentDay, setCurrentDay] = useState(today)
  const [month, setMonth] = useState(() => firstDay(currentDay))
  const [booking, setBooking] = useState<Booking>()
  const [utility, setUtility] = useState<'clear' | 'install' | 'push'>()
  const [notice, setNotice] = useState('')
  useEffect(() => {
    const interval = setInterval(() => setCurrentDay(today()), 30000)
    return () => clearInterval(interval)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(timer)
  }, [notice])
  const title = page === 'Calendario' ? 'Calendario de reservas' : page === 'Reservas' ? 'Reservas' : 'Resumen mensual'
  useEffect(() => { document.title = 'MiDepa · ' + title }, [title])
  function navigate(next: Page) {
    setPage(next)
    window.scrollTo(0, 0)
  }
  function create(block: boolean) {
    const start = page === 'Reservas' || firstDay(currentDay) === month ? currentDay : month
    setBooking(blankBooking(nextFreeDay(rows, start), block))
  }
  function finish(message: string, day?: string) {
    setBooking(undefined)
    setNotice(message)
    if (day) {
      setMonth(firstDay(day))
      if (page === 'Reservas') navigate('Calendario')
    }
  }
  async function install() {
    if (installEvent) {
      const event = installEvent
      installEvent = undefined
      try { await event.prompt(); return } catch { /* mostrar instrucciones manuales */ }
    }
    setUtility('install')
  }

  const controls = { month, setMonth, currentDay }
  const content = { rows, currentDay, select: setBooking }
  return <>
    <Header page={page} navigate={navigate} {...content} profile={profile} logout={logout} install={install}
      notifications={() => setUtility('push')} clearSamples={() => setUtility('clear')} />
    <main className="container main">
      {offline && <div className="offline"><WifiOff size={18} /> Sin conexión. Espera a que se sincronice el calendario para guardar.</div>}
      <Hero title={title} create={create} />
      {page === 'Calendario' && <Calendar {...controls} {...content}
        startBooking={day => setBooking(blankBooking(day))}
        seeAll={() => navigate('Reservas')} seeSummary={() => navigate('Resumen')} />}
      {page === 'Reservas' && <Reservations {...content} />}
      {page === 'Resumen' && <Summary {...controls} {...content} />}
    </main>
    {booking && <BookingDialog initial={booking} rows={rows} offline={offline} close={() => setBooking(undefined)}
      finish={finish} save={save} />}
    {utility === 'push' && profile && <Suspense fallback={<div className="toast" role="status">Cargando…</div>}>
      <PushDialog profile={profile} close={() => setUtility(undefined)} />
    </Suspense>}
    {utility === 'clear' && <Modal title="Quitar ejemplos" small close={() => setUtility(undefined)}>
      <p className="prompt">Se eliminarán las reservas y los bloqueos de ejemplo, incluso si los editaste. Tus propias reservas se mantendrán.</p>
      <div className="dialog-actions">
        <button className="btn" onClick={() => setUtility(undefined)}>Volver</button>
        <button className="btn danger" onClick={async () => {
          try {
            await save({ type: 'clearSamples' })
            setNotice('Ejemplos eliminados')
          } catch { setNotice('No se pudieron eliminar los ejemplos') }
          setUtility(undefined)
        }}>Quitar ejemplos</button>
      </div>
    </Modal>}
    {utility === 'install' && <Modal title="Instalar MiDepa" small close={() => setUtility(undefined)}>
      <div className="prompt install">
        <p><strong>iPhone o iPad</strong><br />En Safari toca Compartir y elige «Agregar a inicio».</p>
        <p><strong>Android o computador</strong><br />En el menú de Chrome o Edge elige «Instalar aplicación» o «Agregar a la pantalla principal».</p>
        <p className="hint">La opción de instalación requiere la versión compilada en HTTPS o localhost.</p>
      </div>
    </Modal>}
    {notice && <div role="status" className="toast"><CircleCheck size={19} />{notice}</div>}
  </>
}
