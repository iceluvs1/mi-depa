import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Brand } from './ui'
import { readLocal, subscribeLocal, writeLocal } from './local'
import type { Session, connect } from './cloud'
import '@fontsource-variable/dm-sans'
import './styles.css'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim(),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim(),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim(),
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim(),
}

function Access({ children }: { children: ReactNode }) {
  return <main className="access"><div className="surface access-card">
    <div className="access-art" />
    <div className="access-body"><Brand />{children}</div>
  </div></main>
}

function Demo({ initial }: { initial: ReturnType<typeof readLocal> }) {
  const [rows, setRows] = useState(initial)
  useEffect(() => subscribeLocal(setRows), [])
  return <App rows={rows} save={change => writeLocal(change, setRows)} />
}

function Cloud() {
  const [client, setClient] = useState<ReturnType<typeof connect>>()
  const [session, setSession] = useState<Session>({ state: 'loading' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    let stop: (() => void) | undefined
    import('./cloud').then(module => {
      const service = module.connect(config)
      setClient(service)
      stop = service.observe(setSession)
    }).catch(() => setError('Revisa los datos de configuración de Firebase y recarga la página.'))
    return () => stop?.()
  }, [])
  useEffect(() => {
    if (session.state !== 'loading') return
    const timer = setTimeout(() => setSlow(true), 9000)
    return () => { clearTimeout(timer); setSlow(false) }
  }, [session.state])
  async function login() {
    setBusy(true)
    setError('')
    try {
      await client?.login()
    } catch (e) {
      const code = (e as { code: string }).code
      if (code === 'auth/popup-blocked') setError('Habilita las ventanas emergentes para entrar con Google.')
      else if (code === 'auth/unauthorized-domain') setError('Agrega este dominio en Firebase Authentication.')
      else if (code !== 'auth/popup-closed-by-user') setError('No se pudo iniciar sesión. Verifica la conexión e inténtalo otra vez.')
    } finally { setBusy(false) }
  }
  function logout() {
    setError('')
    void client?.logout()
  }
  if (session.state === 'ready')
    return client ? <App key={session.profile.email} profile={session.profile} rows={session.rows}
      offline={session.offline} logout={logout} save={client.save} /> : null
  if (session.state === 'loading') return <Access>
    {error || slow ? <>
      <p role="alert">{error || 'Sin respuesta de Firebase. Revisa la conexión a internet.'}</p>
      <button className="btn" onClick={() => location.reload()}>Reintentar</button>
      {client && <button className="text-link" onClick={logout}>Cerrar sesión</button>}
    </> : <p role="status">Cargando calendario…</p>}
  </Access>
  if (session.state === 'denied') return <Access>
    <h1>Acceso restringido</h1>
    <p role="alert">{session.error}</p>
    <button className="btn primary" onClick={logout}>Cambiar de cuenta</button>
  </Access>
  return <Access>
    <h1>Calendario de reservas</h1>
    <p>Ingresa con tu cuenta de administrador para ver el calendario compartido.</p>
    {(error || session.error) && <p className="error" role="alert">{error || session.error}</p>}
    <button className="btn google" onClick={login} disabled={busy}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.6 12.3c0-.8-.07-1.55-.2-2.3H12v4.35h5.96a5.15 5.15 0 0 1-2.2 3.3v2.79h3.58c2.1-1.94 3.26-4.79 3.26-8.14Z"/>
        <path fill="#34A853" d="M12 23c2.98 0 5.48-.98 7.34-2.56l-3.58-2.79A6.7 6.7 0 0 1 5.7 14.1H2v2.85A11.1 11.1 0 0 0 12 23Z"/>
        <path fill="#FBBC05" d="M5.7 14.1a6.8 6.8 0 0 1 0-4.2V7.05H2a11.2 11.2 0 0 0 0 9.9Z"/>
        <path fill="#EA4335" d="M12 5.3a6 6 0 0 1 4.25 1.66l3.16-3.09A10.67 10.67 0 0 0 12 1 11.1 11.1 0 0 0 2 7.05L5.7 9.9A6.67 6.67 0 0 1 12 5.3Z"/>
      </svg>
      {busy ? 'Iniciando sesión…' : 'Continuar con Google'}
    </button>
  </Access>
}

function Root() {
  const values = Object.values(config)
  if (!values.some(Boolean)) {
    try {
      return <Demo initial={readLocal()} />
    } catch {
      return <Access><p>Para probar MiDepa, permite el almacenamiento local en este navegador y recarga la página.</p></Access>
    }
  }
  if (!values.every(Boolean)) return <Access><p>Faltan datos de Firebase. Completa las cuatro variables del archivo .env.local.</p></Access>
  return <Cloud />
}

createRoot(document.getElementById('root')!).render(<Root />)
