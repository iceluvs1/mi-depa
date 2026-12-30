import { initializeApp, type FirebaseOptions } from 'firebase/app'
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut,
} from 'firebase/auth'
import type { Booking, Change } from './bookings.ts'

export type Profile = { uid: string; name: string; email: string }
export type Session =
  | { state: 'loading' }
  | { state: 'login'; error?: string }
  | { state: 'denied'; error: string }
  | { state: 'ready'; profile: Profile; rows: Booking[]; offline: boolean }

export function connect(config: FirebaseOptions) {
  const app = initializeApp(config)
  const auth = getAuth(app)
  auth.languageCode = 'es'
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  async function database() {
    const { getFirestore, listen, saveToCalendar } = await import('./database')
    return { db: getFirestore(app), listen, saveToCalendar }
  }

  async function login() {
    if (config.authDomain === location.hostname && matchMedia('(pointer: coarse)').matches) {
      await signInWithRedirect(auth, provider)
    } else {
      await signInWithPopup(auth, provider)
    }
  }

  function observe(display: (session: Session) => void) {
    let unsubscribe: (() => void) | undefined
    let generation = 0
    let redirectError = ''
    void getRedirectResult(auth).catch(() => {
      redirectError = 'No fue posible completar el inicio de sesión. Inténtalo otra vez.'
      if (!auth.currentUser) display({ state: 'login', error: redirectError })
    })
    const stopAuth = onAuthStateChanged(auth, user => {
      const current = ++generation
      unsubscribe?.()
      if (!user) {
        display({ state: 'login', error: redirectError })
        redirectError = ''
        return
      }
      display({ state: 'loading' })
      const profile = { uid: user.uid, name: user.displayName || 'Administrador', email: user.email || '' }
      const active = () => current === generation && auth.currentUser?.uid === user.uid
      const fail = (error: string) => { if (active()) display({ state: 'denied', error }) }
      void database().then(({ db, listen }) => {
        if (!active()) return
        unsubscribe = listen(db, (rows, offline) => {
          if (active()) display({ state: 'ready', profile, rows, offline })
        }, fail)
      }).catch(() => fail('No se pudo abrir Firestore. Revisa la conexión.'))
    })
    return () => { generation++; unsubscribe?.(); stopAuth() }
  }

  async function save(change: Change) {
    const { db, saveToCalendar } = await database()
    await saveToCalendar(db, change)
  }

  async function logout() {
    try {
      const { disableDevice } = await import('./push')
      await disableDevice()
    } catch { /* El cierre de sesión debe funcionar también sin conexión. */ }
    await signOut(auth)
  }
  return { observe, login, logout, save }
}
