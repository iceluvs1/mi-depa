// Workbox carga este archivo en el mismo service worker que mantiene la PWA sin conexión.
self.addEventListener('push', event => {
  let message
  try {
    message = event.data?.json()
  } catch {
    // Incluso si el contenido está dañado, el aviso debe ser visible.
  }
  const text = value => typeof value === 'string' ? value.trim() : ''
  event.waitUntil(self.registration.showNotification(text(message?.title) || 'MiDepa', {
    body: text(message?.body) || 'Revisa el calendario de reservas.',
    tag: text(message?.tag),
    icon: new URL('icon-192.png', self.registration.scope).href,
    lang: 'es-CL',
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(openMiDepa())
})

async function openMiDepa() {
  const home = new URL(self.registration.scope)
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const app = windows.find(client => {
    const url = new URL(client.url)
    return url.origin === home.origin && (url.pathname === home.pathname || url.pathname === home.pathname + 'index.html')
  })
  if (app) {
    try { return await app.focus() } catch { /* La ventana pudo cerrarse mientras se buscaba. */ }
  }
  return self.clients.openWindow(home.href)
}
