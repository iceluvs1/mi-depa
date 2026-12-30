import { useEffect, useState } from 'react'
import { BellRing, BellOff } from 'lucide-react'
import { Modal } from './ui'
import type { Profile } from './cloud'
import { disableDevice, enableDevice, inspectDevice, pushSupport } from './push'

const guidance = {
  checking: 'Comprobando este dispositivo…',
  install: 'En Safari, toca Compartir y elige «Agregar a inicio». Abre MiDepa desde su ícono e inicia sesión. Vuelve a la campana para activar los avisos.',
  unsupported: 'Este navegador no admite notificaciones. En iPhone necesitas iOS 16.4 o posterior y abrir MiDepa desde la pantalla de inicio.',
  denied: 'Los avisos están bloqueados. En iPhone ve a Ajustes → Notificaciones → MiDepa y permite las notificaciones. Después vuelve a abrir la app.',
  setup: 'Falta configurar el servicio de envío de MiDepa. Mientras tanto, puedes consultar las próximas llegadas en la campana.',
  error: 'No pudimos comprobar los avisos. Revisa tu conexión y vuelve a abrir MiDepa.',
  off: 'Solo recibirás avisos en los dispositivos donde los actives. La fecha y la duración podrán verse en la pantalla bloqueada.',
  on: 'Las notificaciones están activadas en este dispositivo.',
}

export default function PushDialog({ profile, close }: { profile: Profile; close: () => void }) {
  const [state, setState] = useState<keyof typeof guidance>('checking')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const on = state === 'on'

  useEffect(() => {
    let active = true
    const support = pushSupport()
    if (support !== 'supported') { setState(support); return }
    void inspectDevice(profile).then(result => {
      if (!active) return
      setKey(result.key)
      setState(!result.key ? 'setup' : result.enabled ? 'on' : 'off')
    }).catch(() => { if (active) setState('error') })
    return () => { active = false }
  }, [profile.uid])

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (on) await disableDevice()
      else await enableDevice(profile, key)
      setState(on ? 'off' : 'on')
    } catch {
      if (pushSupport() === 'denied') setState('denied')
      else setError('No se pudo completar el cambio. Revisa la conexión y los permisos de notificación.')
    } finally { setBusy(false) }
  }

  return <Modal title="Notificaciones" small close={close} busy={busy}>
    <div className="prompt install">
      <p><strong>Reservas y bloqueos</strong><br />Te avisaremos cuando se registre, confirme o cancele una reserva y cuando se bloqueen fechas.</p>
      <p><strong>Llegadas de mañana</strong><br />A las 18:00, hora de Santiago, recibirás un aviso si hay una llegada confirmada para el día siguiente.</p>
      <p role="status" className="push-status">{guidance[state]}</p>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="dialog-actions">
      <button className="btn" disabled={busy} onClick={close}>Cerrar</button>
      {(state === 'off' || on) && <button className={on ? 'btn' : 'btn primary'} disabled={busy} onClick={toggle}>
        {on ? <BellOff /> : <BellRing />}{busy ? 'Guardando…' : on ? 'Desactivar avisos' : 'Activar avisos'}
      </button>}
    </div>
  </Modal>
}
