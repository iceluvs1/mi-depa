import { useState } from 'react'
import { CalendarDays, Check, Minus, Pencil, Phone, Plus, Trash2, UsersRound } from 'lucide-react'
import {
  BookingError, overlaps, statuses, validateBooking, type Booking, type SaveChange, type Status,
} from './bookings'
import { addDays, dateRange, guestText, money, nights, nightText, validDay } from './dates'
import { Modal, StatusBadge } from './ui'

type Props = {
  initial: Booking
  rows: Booking[]
  offline?: boolean
  save: SaveChange
  close: () => void
  finish: (message: string, day?: string) => void
}

function PriceField({ label, value, update }: { label: string; value: number; update: (value: number) => void }) {
  return <label>{label}
    <div className="amount-field">
      <span>$</span>
      <input type="text" inputMode="numeric" autoComplete="off" placeholder="0" maxLength={11}
        value={value ? value.toLocaleString('es-CL') : ''}
        onChange={e => update(Number(e.target.value.replace(/\D/g, '').slice(0, 9)))} />
    </div>
  </label>
}

export function BookingDialog({ initial, rows, offline, close, finish, save }: Props) {
  const exists = initial.version > 0
  const [step, setStep] = useState<'view' | 'edit' | 'remove'>(exists ? 'view' : 'edit')
  const [draft, setDraft] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const block = draft.status === 'blocked'
  const count = nights(draft.start, draft.end)
  const invalidAmount = !block && draft.paid > draft.total
  const conflict = rows.find(b => b.id !== draft.id && overlaps(b, draft.start, draft.end))
  const changed = exists && rows.find(b => b.id === initial.id)?.version !== initial.version
  const update = (values: Partial<Booking>) => {
    setError('')
    setDraft({ ...draft, ...values })
  }
  const returnToDetails = () => {
    setStep('view')
    setError('')
    setDraft(initial)
  }
  async function commit(data: Booking, remove = false) {
    if (busy || offline) return
    if (!remove) {
      const problem = validateBooking(data, rows)
      if (problem) { setError(problem); return }
    }
    setBusy(true)
    try {
      await save({ type: remove ? 'remove' : 'save', booking: data })
      const message = remove ? (block ? 'Fechas liberadas' : 'Reserva cancelada')
        : exists ? 'Cambios guardados' : block ? 'Fechas bloqueadas' : 'Reserva guardada'
      finish(message, remove || (exists && data.start === initial.start) ? undefined : data.start)
    } catch (e) {
      setError(e instanceof BookingError ? e.message : 'No se pudo guardar. Revisa la conexión y vuelve a intentarlo.')
      setBusy(false)
    }
  }

  const title = step === 'remove' ? (block ? '¿Liberar estas fechas?' : '¿Cancelar la reserva?')
    : step === 'view' ? (block ? 'Fechas bloqueadas' : 'Detalle de la reserva')
    : exists ? (block ? 'Editar bloqueo' : 'Editar reserva')
    : block ? 'Bloquear fechas' : 'Nueva reserva'
  const warning = changed && !busy
    ? 'Esta reserva cambió. Cierra y vuelve a abrirla para ver la última versión.'
    : offline ? 'Sin conexión. Espera a que se sincronice el calendario para guardar.' : error

  return <Modal title={title} close={close} busy={busy} small={step !== 'edit'}>
    {step === 'view' && <>
      <div className="booking-info">
        <StatusBadge status={initial.status} />
        <h3>{initial.name}</h3>
        <p><CalendarDays />{dateRange(initial.start, initial.end)} · {nightText(count)}</p>
        {!block && <p><UsersRound />{guestText(initial.guests)}</p>}
        {!block && initial.phone && <p><Phone /><a href={'tel:' + initial.phone.replace(/[^+\d]/g, '')}>{initial.phone}</a></p>}
        {!block && <dl className="payment-breakdown">
          <div><dt>Total</dt><dd>{money(initial.total)}</dd></div>
          <div><dt>Abonado</dt><dd>{money(initial.paid)}</dd></div>
          <div><dt>Por cobrar</dt><dd>{money(initial.total - initial.paid)}</dd></div>
        </dl>}
        {initial.notes && <p className="notes">{initial.notes}</p>}
      </div>
      {warning && <p role="alert" className="error">{warning}</p>}
      <div className="dialog-actions">
        <button className="btn danger-light" disabled={busy || changed} onClick={() => setStep('remove')}>
          <Trash2 />{block ? 'Liberar fechas' : 'Cancelar reserva'}
        </button>
        <button className={'btn' + (initial.status === 'pending' ? '' : ' primary')}
          disabled={busy || changed} onClick={() => setStep('edit')}><Pencil />Editar</button>
        {initial.status === 'pending' && <button className="btn primary" disabled={busy || changed || offline}
          onClick={() => commit({ ...initial, status: 'confirmed' })}><Check />Confirmar</button>}
      </div>
    </>}
    {step === 'remove' && <>
      <p className="prompt"><strong>{initial.name}</strong><br />
        {dateRange(initial.start, initial.end)}<br /><br />Las fechas volverán a estar disponibles. Esta acción no se puede deshacer.</p>
      {warning && <p role="alert" className="error">{warning}</p>}
      <div className="dialog-actions">
        <button className="btn" disabled={busy} onClick={returnToDetails}>Volver</button>
        <button className="btn danger" disabled={busy || changed || offline} onClick={() => commit(initial, true)}>
          {block ? 'Liberar fechas' : 'Sí, cancelar reserva'}</button>
      </div>
    </>}
    {step === 'edit' && <form onSubmit={e => {
      e.preventDefault()
      void commit(block ? { ...draft, phone: '', guests: 0, total: 0, paid: 0 } : draft)
    }}>
      <fieldset disabled={busy || changed} className="fields">
        {(!exists || !block) && <div className="choices" role="group" aria-label="Estado de la reserva">
          {(Object.keys(statuses) as Status[]).filter(s => !exists || s !== 'blocked').map(s =>
            <button key={s} className={s} type="button" aria-pressed={draft.status === s}
              onClick={() => update({ status: s, guests: draft.guests || 2 })}>
              <i className="dot" />{s === 'blocked' ? 'Bloquear' : statuses[s]}
            </button>)}
        </div>}
        <label>{block ? 'Motivo del bloqueo' : 'Nombre del huésped'}
          <input type="text" required maxLength={80} autoComplete="off" value={draft.name}
            placeholder={block ? 'Ej. Uso familiar o mantención' : 'Nombre y apellido'}
            onChange={e => update({ name: e.target.value })} />
        </label>
        <div className="field-pair dates">
          <label>{block ? 'Desde' : 'Entrada'}
            <input type="date" required min="1900-01-01" max="9999-12-30" value={draft.start}
              onChange={e => {
                const start = e.target.value
                const duration = count > 0 ? count : 1
                const moveEnd = validDay(start) && start >= '1900-01-01' && nights(start, '9999-12-31') >= duration
                update({ start, end: moveEnd ? addDays(start, duration) : draft.end })
              }} />
          </label>
          <label>{block ? 'Disponible desde' : 'Salida'}
            <input type="date" required min={validDay(draft.start) ? addDays(draft.start, 1) : '1900-01-02'}
              max="9999-12-31" value={draft.end} onChange={e => update({ end: e.target.value })} />
          </label>
        </div>
        {count > 0 && <div className="duration">
          <div className="stepper">
            <button type="button" aria-label="Quitar noche" disabled={count <= 1}
              onClick={() => update({ end: addDays(draft.end, -1) })}><Minus /></button>
            <output>{nightText(count)}</output>
            <button type="button" aria-label="Agregar noche" disabled={draft.end >= '9999-12-31'}
              onClick={() => update({ end: addDays(draft.end, 1) })}><Plus /></button>
          </div>
          <span className="hint">{block ? 'El último día ya está libre.' : 'El día de salida queda libre.'}</span>
        </div>}
        {conflict && count > 0 && <p className="hint error" role="alert">
          Coincide con «{conflict.name}» ({dateRange(conflict.start, conflict.end)}).
        </p>}
        {!block && <>
          <div className="field-pair">
            <label>Teléfono <span>(opcional)</span>
              <input type="tel" maxLength={32} autoComplete="off" placeholder="+56 9 1234 5678" value={draft.phone}
                onChange={e => update({ phone: e.target.value })} />
            </label>
            <div className="field-label">Huéspedes
              <div className="stepper">
                <button type="button" aria-label="Quitar huésped" onClick={() => update({ guests: draft.guests - 1 })}
                  disabled={draft.guests <= 1}><Minus /></button>
                <output>{draft.guests}</output>
                <button type="button" aria-label="Agregar huésped" onClick={() => update({ guests: draft.guests + 1 })}
                  disabled={draft.guests >= 99}><Plus /></button>
              </div>
            </div>
          </div>
          <div className="field-pair">
            <PriceField label="Total (CLP)" value={draft.total} update={total => update({ total })} />
            <PriceField label="Abono (CLP)" value={draft.paid} update={paid => update({ paid })} />
          </div>
          {(draft.total > 0 || draft.paid > 0) && <p className={'hint' + (draft.paid > draft.total ? ' error' : '')}>
            {draft.paid > draft.total ? 'El abono supera el total.' : 'Por cobrar ' + money(draft.total - draft.paid)}
          </p>}
        </>}
        <label>Notas <span>(opcional)</span>
          <textarea rows={2} maxLength={1000} value={draft.notes} placeholder="Algún detalle para recordar…"
            onChange={e => update({ notes: e.target.value })} />
        </label>
      </fieldset>
      {warning && <p role="alert" className="error">{warning}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={busy} onClick={exists ? returnToDetails : close}>Volver</button>
        <button className="btn primary" type="submit" disabled={busy || changed || offline || !!conflict || invalidAmount}>
          {busy ? 'Guardando…' : exists ? 'Guardar cambios' : block ? 'Bloquear fechas' : 'Guardar reserva'}
        </button>
      </div>
    </form>}
  </Modal>
}
