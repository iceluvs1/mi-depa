const seenKey = 'midepa:push-invite:v1'
let seenThisSession = false

export function pushSupport() {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const installed = matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone
  if (appleMobile && !installed) return 'install'
  if (!isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window) ||
    !('PushManager' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return 'supported'
}

export function pushScope() {
  return new URL(import.meta.env?.BASE_URL ?? '/', location.origin).href
}

// La invitación pertenece a la instalación, aunque cambie el administrador.
export function rememberPushInvite() {
  seenThisSession = true
  try { localStorage.setItem(seenKey, '1') } catch { /* Almacenamiento restringido. */ }
}

function canInvite() {
  if (seenThisSession || pushSupport() !== 'supported' || Notification.permission !== 'default') return false
  try { return localStorage.getItem(seenKey) === null } catch { return true }
}

export async function preparePushInvite(loadKey: () => Promise<string>) {
  if (!canInvite()) return ''
  // En la primera visita el registro de la PWA puede terminar después del inicio de sesión.
  const worker = await navigator.serviceWorker.ready
  if (!worker.active || worker.scope !== pushScope() || !worker.pushManager) return ''
  const key = await loadKey()
  return key && canInvite() ? key : ''
}
