import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTema } from '../contexts/ThemeContext'
import './Navbar.css'

/** Primeira letra do nome, usada quando o usuário não tem foto. */
function inicial(nome) {
  return (nome ?? '?').trim().charAt(0).toUpperCase()
}

/** Marca da livraria: um livro aberto desenhado, para não depender de emoji. */
function Logotipo() {
  return (
    <svg className="navbar__logo" viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M4 7.5c3.6-1.6 7.2-1.6 10.8 0v18c-3.6-1.6-7.2-1.6-10.8 0v-18Z"
        fill="currentColor"
        opacity="0.9"
      />
      <path
        d="M28 7.5c-3.6-1.6-7.2-1.6-10.8 0v18c3.6-1.6 7.2-1.6 10.8 0v-18Z"
        fill="currentColor"
        opacity="0.55"
      />
      <path
        d="M16 6.4v19.8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function IconeTema({ escuro }) {
  return escuro ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <line x1="12" y1="2.5" x2="12" y2="5" />
        <line x1="12" y1="19" x2="12" y2="21.5" />
        <line x1="2.5" y1="12" x2="5" y2="12" />
        <line x1="19" y1="12" x2="21.5" y2="12" />
        <line x1="5.2" y1="5.2" x2="7" y2="7" />
        <line x1="17" y1="17" x2="18.8" y2="18.8" />
        <line x1="18.8" y1="5.2" x2="17" y2="7" />
        <line x1="7" y1="17" x2="5.2" y2="18.8" />
      </g>
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M20 14.2A8.4 8.4 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z"
        fill="currentColor"
      />
    </svg>
  )
}

export default function Navbar() {
  const { tema, alternarTema } = useTema()
  const { autenticado, perfil, usuario, sair } = useAuth()
  const localizacao = useLocation()

  const [menuAberto, setMenuAberto] = useState(false)

  // O valor inicial é lido na primeira renderização — quem chega por um link
  // com âncora já entra com a página rolada, e a barra precisa saber disso.
  const [rolou, setRolou] = useState(() => window.scrollY > 12)

  // A barra fica transparente no topo e ganha fundo ao rolar, para não
  // cortar o hero com uma faixa sólida logo na abertura.
  useEffect(() => {
    function aoRolar() {
      setRolou(window.scrollY > 12)
    }

    window.addEventListener('scroll', aoRolar, { passive: true })

    return () => window.removeEventListener('scroll', aoRolar)
  }, [])

  // Trocar de página com a gaveta aberta deixaria o menu sobre a tela nova,
  // então cada link dela fecha o menu ao ser tocado.
  function fecharMenu() {
    setMenuAberto(false)
  }

  // Até o perfil carregar, mostramos o e-mail para a barra não ficar vazia.
  const nomeExibido = perfil?.nome ?? usuario?.email ?? ''

  const livreiro =
    perfil?.role === 'bibliotecario' || perfil?.role === 'administrador'

  /*
    O mesmo lugar na barra muda de significado conforme quem olha.

    Cliente vê "Minhas reservas" e vai para a própria lista de compras.
    Livreiro vê "Reservas" e vai para a agenda do balcão — a loja inteira,
    em calendário. Quem atende não trabalha na própria lista, e ter os dois
    itens lado a lado só criava dúvida sobre qual era qual.

    A rota /minhas-reservas continua de pé para o livreiro que tiver uma
    compra pessoal; ela só sai da barra.
  */
  const links = [
    { para: '/', rotulo: 'Vitrine' },
    ...(autenticado && !livreiro
      ? [{ para: '/minhas-reservas', rotulo: 'Minhas reservas' }]
      : []),
    ...(livreiro
      ? [
          { para: '/painel', rotulo: 'Reservas' },
          { para: '/importar', rotulo: 'Importar' },
        ]
      : []),
    ...(autenticado ? [{ para: '/perfil', rotulo: 'Perfil' }] : []),
  ]

  return (
    <header className={`navbar ${rolou ? 'navbar--rolou' : ''}`}>
      <div className="container navbar__conteudo">
        <Link to="/" className="navbar__marca">
          <Logotipo />

          <span className="navbar__textos">
            <span className="navbar__nome">Página Virada</span>
            <span className="navbar__slogan">Livraria &amp; pré-venda</span>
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
            className="navbar__icone"
            onClick={alternarTema}
            aria-label={
              tema === 'claro' ? 'Ativar tema escuro' : 'Ativar tema claro'
            }
            title={tema === 'claro' ? 'Tema escuro' : 'Tema claro'}
          >
            <IconeTema escuro={tema === 'claro'} />
          </button>

          {autenticado ? (
            <div className="navbar__usuario">
              <Link to="/perfil" className="navbar__avatar-link" title={nomeExibido}>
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

                {perfil?.role && perfil.role !== 'cliente' && (
                  <span className="navbar__papel">{perfil.role}</span>
                )}
              </Link>

              <button type="button" className="navbar__sair" onClick={sair}>
                Sair
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              state={{ de: localizacao.pathname }}
              className="botao botao--primario navbar__entrar"
            >
              Entrar
            </Link>
          )}

          <button
            type="button"
            className="navbar__icone navbar__menu"
            onClick={() => setMenuAberto((aberto) => !aberto)}
            aria-expanded={menuAberto}
            aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
          >
            <span className={`navbar__hamburguer ${menuAberto ? 'navbar__hamburguer--x' : ''}`}>
              <span />
              <span />
              <span />
            </span>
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

          {autenticado ? (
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
          ) : (
            <Link
              to="/login"
              state={{ de: localizacao.pathname }}
              className="navbar__gaveta-link"
              onClick={fecharMenu}
            >
              Entrar
            </Link>
          )}
        </nav>
      )}
    </header>
  )
}
