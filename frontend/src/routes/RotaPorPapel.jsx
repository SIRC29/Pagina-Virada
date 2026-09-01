import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * Libera a rota apenas para determinados papéis do profiles.role.
 *
 * Como o RotaProtegida, isto é conforto visual: evita mostrar uma tela que a
 * pessoa não pode usar. Quem barra de verdade são as policies do banco e o
 * `exigirPapel` do backend, que conferem o papel a cada operação — esconder
 * um botão nunca impediu ninguém de chamar a mesma rota à mão.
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
