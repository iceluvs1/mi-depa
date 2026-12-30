import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../public/push.js', import.meta.url), 'utf8')
const pages = 'https://example.org/mi-depa/'

function worker(scope = pages, windows: string[] = []) {
  const listeners = new Map()
  const actions: string[] = []
  const self = {
    addEventListener: (name: string, listener: Function) => listeners.set(name, listener),
    registration: {
      scope,
      showNotification: async (title: string, options: object) => actions.push(JSON.stringify({ title, ...options })),
    },
    clients: {
      matchAll: async () => windows.map(url => ({ url, focus: async () => actions.push('focus ' + url) })),
      openWindow: async (url: string) => actions.push('open ' + url),
    },
  }
  runInNewContext(source, { self, URL })
  return async (name: string, payload?: string) => {
    const tasks: Promise<unknown>[] = []
    listeners.get(name)({
      data: payload === undefined ? null : { json: () => JSON.parse(payload) },
      notification: { close: () => actions.push('close'), data: { url: 'https://external.example/' } },
      waitUntil: (promise: Promise<unknown>) => tasks.push(promise),
    })
    assert.equal(tasks.length, 1)
    await Promise.all(tasks)
    return actions
  }
}

test('el service worker muestra un único aviso con el icono de MiDepa aunque la app esté cerrada', async () => {
  const payload = { title: 'Nueva reserva', body: 'Llega mañana.', tag: 'alta-1' }
  const actions = await worker()('push', JSON.stringify({ ...payload, icon: 'https://external.example/' }))
  assert.equal(actions.length, 1)
  assert.deepEqual(JSON.parse(actions[0]), { ...payload, icon: pages + 'icon-192.png', lang: 'es-CL' })
})

test('los mensajes vacíos o dañados producen un aviso visible', async () => {
  for (const payload of [undefined, '{', 'null', '{"title":42,"body":""}']) {
    const actions = await worker()('push', payload)
    assert.equal(actions.length, 1)
    assert.equal(JSON.parse(actions[0]).title, 'MiDepa')
    assert.ok(JSON.parse(actions[0]).body)
  }
})

test('al tocar el aviso se enfoca MiDepa o se abre su inicio sin salir de la aplicación', async () => {
  for (const scope of [pages, 'http://localhost:4173/']) {
    const other = new URL('/otra-app/', scope).href
    const app = scope + '?v=123'
    assert.deepEqual(await worker(scope, [other, app])('notificationclick'), ['close', 'focus ' + app])
    assert.deepEqual(await worker(scope, [other])('notificationclick'), ['close', 'open ' + scope])
  }
})
