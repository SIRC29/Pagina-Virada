import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * Bloqueia rotas que exigem usuário autenticado.
 *
 * Isso é uma proteção de interface, para o usuário não ver uma tela vazia.
 * A proteção real dos dados continua sendo o RLS no Supabase: mesmo que
 * alguém burle a tela, o banco recusa a operação.
 */
export default function RotaProtegida() {
  const { autenticado, carregando } = useAuth()
  const localizacao = useLocation()

  if (carregando) {
    return <p style={{ padding: '3rem', textAlign: 'center' }}>Carregando…</p>
  }

  if (!autenticado) {
    // Guardamos de onde a pessoa veio para devolvê-la ao lugar após o login.
    return <Navigate to="/login" state={{ de: localizacao.pathname }} replace />
  }

  return <Outlet />
}
