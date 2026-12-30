import { deleteDoc, doc, getDocFromServer } from 'firebase/firestore'
import { getFirestore, notificationKey, registerDevice } from './database'
import type { Profile } from './cloud'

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

async function registration() {
  const scope = new URL(import.meta.env.BASE_URL, location.origin).href
  const worker = await navigator.serviceWorker.getRegistration(scope)
  // Otras PWA en la misma cuenta de GitHub Pages pueden compartir origen.
  if (!worker?.active || worker.scope !== scope) throw new Error('worker')
  return worker
}

async function deviceId(subscription: PushSubscription) {
  const bytes = new TextEncoder().encode(subscription.endpoint)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
}

function applicationKey(key: string) {
  const data = key.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(data), c => c.charCodeAt(0))
}

export async function inspectDevice(profile: Profile) {
  const db = getFirestore()
  const key = await notificationKey(db)
  if (!key) return { key: '', enabled: false }
  const subscription = await (await registration()).pushManager.getSubscription()
  if (!subscription || Notification.permission !== 'granted') return { key, enabled: false }
  const device = await getDocFromServer(doc(db, 'dispositivosPush', await deviceId(subscription)))
  const activeKey = subscription.options?.applicationServerKey
  const bytes = applicationKey(key)
  const sameKey = !activeKey || (activeKey.byteLength === bytes.length &&
    new Uint8Array(activeKey).every((byte, index) => byte === bytes[index]))
  return { key, enabled: sameKey && device.data()?.uid === profile.uid }
}

export async function enableDevice(profile: Profile, key: string) {
  // iOS exige pedir permiso directamente desde el toque en «Activar».
  if (await Notification.requestPermission() !== 'granted') throw new Error('permission')
  const manager = (await registration()).pushManager
  const previous = await manager.getSubscription()
  if (previous) await disableDevice()
  const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(key) })
  try {
    await registerDevice(getFirestore(), await deviceId(subscription), profile.uid, profile.email, subscription.toJSON())
  } catch (error) {
    await subscription.unsubscribe().catch(() => {})
    throw error
  }
}

export async function disableDevice() {
  if (!('serviceWorker' in navigator && 'PushManager' in window)) return
  const subscription = await (await registration()).pushManager.getSubscription()
  if (!subscription) return
  const id = await deviceId(subscription)
  // Revocar también en el navegador, aunque no haya conexión con Firestore.
  const remove = deleteDoc(doc(getFirestore(), 'dispositivosPush', id))
  const [local, remote] = await Promise.allSettled([
    subscription.unsubscribe(),
    Promise.race([remove, new Promise<false>(resolve => setTimeout(() => resolve(false), 2500))]),
  ])
  if ((local.status === 'rejected' || !local.value) && (remote.status === 'rejected' || remote.value === false))
    throw new Error('unsubscribe')
}
