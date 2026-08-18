import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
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
  const localizacao = useLocation()

  const [menuAberto, setMenuAberto] = useState(false)

  // Até o perfil carregar, mostramos o e-mail para a barra não ficar vazia.
  const nomeExibido = perfil?.nome ?? usuario?.email ?? ''

  function fecharMenu() {
    setMenuAberto(false)
  }

  const links = [
    { para: '/', rotulo: 'Vitrine' },
    ...(autenticado
      ? [
          { para: '/minhas-reservas', rotulo: 'Minhas reservas' },
          { para: '/perfil', rotulo: 'Perfil' },
        ]
      : []),
    ...(perfil?.role === 'bibliotecario' || perfil?.role === 'administrador'
      ? [{ para: '/importar', rotulo: 'Importar' }]
      : []),
  ]

  return (
    <header className="navbar">
      <div className="navbar__conteudo">
        <Link to="/" className="navbar__marca" onClick={fecharMenu}>
          <span className="navbar__logo" aria-hidden="true">
            📖
          </span>

          <span>
            <span className="navbar__nome">Página Virada</span>
            <span className="navbar__slogan">Livraria &amp; vitrine literária</span>
          </span>
        </Link>

        <nav className="navbar__links" aria-label="Navegação principal">
          {links.map((link) => (
            <NavLink
              key={link.para}
              to={link.para}
              className={({ isActive }) =>
                `navbar__link ${isActive ? 'navbar__link--ativo' : ''}`
              }
              end={link.para === '/'}
            >
              {link.rotulo}
            </NavLink>
          ))}
        </nav>

        <div className="navbar__acoes">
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
              <Link to="/perfil" className="navbar__avatar-link" title="Meu perfil">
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
              </Link>

              <span className="navbar__usuario-nome">{nomeExibido}</span>

              {perfil?.role && perfil.role !== 'cliente' && (
                <span className="navbar__papel">{perfil.role}</span>
              )}

              <button type="button" className="navbar__sair" onClick={sair}>
                Sair
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              state={{ de: localizacao.pathname }}
              className="navbar__entrar"
            >
              Entrar
            </Link>
          )}

          <button
            type="button"
            className="navbar__menu"
            onClick={() => setMenuAberto((aberto) => !aberto)}
            aria-expanded={menuAberto}
            aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
          >
            {menuAberto ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {/* Menu do celular: os mesmos links, empilhados. */}
      {menuAberto && (
        <nav className="navbar__gaveta" aria-label="Navegação">
          {links.map((link) => (
            <NavLink
              key={link.para}
              to={link.para}
              className={({ isActive }) =>
                `navbar__gaveta-link ${isActive ? 'navbar__gaveta-link--ativo' : ''}`
              }
              end={link.para === '/'}
              onClick={fecharMenu}
            >
              {link.rotulo}
            </NavLink>
          ))}

          {autenticado && (
            <button
              type="button"
              className="navbar__gaveta-link navbar__gaveta-sair"
              onClick={() => {
                fecharMenu()
                sair()
              }}
            >
              Sair
            </button>
          )}
        </nav>
      )}
    </header>
  )
}
