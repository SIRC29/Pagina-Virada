import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTema } from '../contexts/ThemeContext'
import './Navbar.css'

/** Primeira letra do nome, usada quando o usuário não tem foto. */
function inicial(nome) {
  return (nome ?? '?').trim().charAt(0).toUpperCase()
}

export default function Navbar() {
  const { tema, alternarTema } = useTema()
  const { autenticado, perfil, usuario, sair } = useAuth()

  // Até o perfil carregar, mostramos o e-mail para a barra não ficar vazia.
  const nomeExibido = perfil?.nome ?? usuario?.email ?? ''

  return (
    <header className="navbar">
      <div className="navbar__conteudo">
        <Link to="/" className="navbar__marca">
          <span className="navbar__logo" aria-hidden="true">
            📖
          </span>

          <span>
            <span className="navbar__nome">Página Virada</span>
            <span className="navbar__slogan">Livraria &amp; vitrine literária</span>
          </span>
        </Link>

        <nav className="navbar__acoes">
          <button
            type="button"
            className="navbar__tema"
            onClick={alternarTema}
            aria-label={
              tema === 'claro' ? 'Ativar tema escuro' : 'Ativar tema claro'
            }
            title={tema === 'claro' ? 'Tema escuro' : 'Tema claro'}
          >
            {tema === 'claro' ? '🌙' : '☀️'}
          </button>

          {autenticado ? (
            <div className="navbar__usuario">
              {perfil?.foto_url ? (
                <img
                  className="navbar__avatar"
                  src={perfil.foto_url}
                  alt={`Foto de ${nomeExibido}`}
                />
              ) : (
                <span className="navbar__avatar navbar__avatar--letra">
                  {inicial(nomeExibido)}
                </span>
              )}

              <span className="navbar__usuario-nome">{nomeExibido}</span>

              {perfil?.role && perfil.role !== 'cliente' && (
                <span className="navbar__papel">{perfil.role}</span>
              )}

              <button type="button" className="navbar__sair" onClick={sair}>
                Sair
              </button>
            </div>
          ) : (
            <Link to="/login" className="navbar__entrar">
              Entrar
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}
