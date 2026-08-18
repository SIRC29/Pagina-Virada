import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * Libera a rota apenas para determinados papéis do profiles.role.
 *
 * Como o RotaProtegida, isto é proteção de interface. Quem realmente precisa
 * barrar um cliente que tente inserir livros é a policy do banco — que ainda
 * não existe para a tabela livros.
 */
export default function RotaPorPapel({ papeis }) {
  const { autenticado, perfil, carregando } = useAuth()
  const localizacao = useLocation()

  if (carregando || (autenticado && !perfil)) {
    return <p style={{ padding: '3rem', textAlign: 'center' }}>Carregando…</p>
  }

  if (!autenticado) {
    return <Navigate to="/login" state={{ de: localizacao.pathname }} replace />
  }

  if (!papeis.includes(perfil.role)) {
    return (
      <div style={{ padding: '3rem 1.25rem', textAlign: 'center' }}>
        <p>Esta área é restrita aos livreiros da Página Virada.</p>

        <Link to="/">Voltar para a vitrine</Link>
      </div>
    )
  }

  return <Outlet />
}
