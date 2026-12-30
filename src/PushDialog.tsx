import { useEffect, useState } from 'react'
import { BellRing, BellOff } from 'lucide-react'
import { Modal } from './ui'
import type { Profile } from './cloud'
import { disableDevice, enableDevice, inspectDevice } from './push'
import { pushSupport, rememberPushInvite } from './pushInvite'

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

type Props = { profile: Profile; inviteKey?: string; close: () => void; activated: () => void }

export default function PushDialog({ profile, inviteKey, close, activated }: Props) {
  const [state, setState] = useState<keyof typeof guidance>(inviteKey ? 'off' : 'checking')
  const [key, setKey] = useState(inviteKey ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const on = state === 'on'

  useEffect(() => {
    if (inviteKey) {
      rememberPushInvite()
      return
    }
    let active = true
    const support = pushSupport()
    if (support !== 'supported') { setState(support); return }
    void inspectDevice(profile).then(result => {
      if (!active) return
      if (result.key) rememberPushInvite()
      setKey(result.key)
      setState(!result.key ? 'setup' : result.enabled ? 'on' : 'off')
    }).catch(() => { if (active) setState('error') })
    return () => { active = false }
  }, [profile.uid, inviteKey])

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (on) await disableDevice()
      else await enableDevice(profile, key)
      if (inviteKey) { activated(); return }
      setState(on ? 'off' : 'on')
    } catch {
      if (pushSupport() === 'denied') setState('denied')
      else setError('No se pudo completar el cambio. Revisa la conexión y los permisos de notificación.')
    } finally { setBusy(false) }
  }

  if (inviteKey && state === 'off') return <Modal small close={close} busy={busy} title={<>
    <span className="invite-bell" aria-hidden="true"><BellRing size={29} /></span>
    ¿Quieres recibir notificaciones?
  </>}>
    <div className="push-invite">
      <p className="prompt">Te avisaremos de nuevas reservas, cancelaciones y bloqueos de fechas. También te recordaremos las llegadas del día siguiente.</p>
      <p className="hint">Las fechas y la duración de la estadía pueden verse en la pantalla bloqueada.</p>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy} onClick={toggle}>
        {busy ? 'Activando…' : 'Activar notificaciones'}
      </button>
      <button className="btn" disabled={busy} onClick={close}>Ahora no</button>
    </div>
  </Modal>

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
