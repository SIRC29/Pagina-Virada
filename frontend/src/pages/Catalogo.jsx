import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import LivroCard from '../components/LivroCard'
import { CATEGORIAS, listarLivros } from '../services/livros'
import './Catalogo.css'

export default function Catalogo() {
  const { autenticado } = useAuth()
  const navegar = useNavigate()

  const [livros, setLivros] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [busca, setBusca] = useState('')
  const [categoriaId, setCategoriaId] = useState(null)
  const [livroSelecionado, setLivroSelecionado] = useState(null)

  useEffect(() => {
    let cancelado = false

    setCarregando(true)

    listarLivros({ busca, categoriaId }).then((resultado) => {
      // Evita atualizar o estado se o componente já saiu da tela.
      if (cancelado) return

      setLivros(resultado)
      setCarregando(false)
    })

    return () => {
      cancelado = true
    }
  }, [busca, categoriaId])

  function reservar(livro) {
    // Sem login não há como gravar a reserva: reservas.usuario_id é
    // obrigatório e o RLS exige auth.uid() = usuario_id.
    if (!autenticado) {
      navegar('/login', { state: { de: '/' } })
      return
    }

    setLivroSelecionado(livro)
  }

  return (
    <main className="catalogo">
      <section className="catalogo__destaque">
        <h1 className="catalogo__titulo">Reserve seu próximo livro</h1>

        <p className="catalogo__subtitulo">
          Escolha um título da nossa vitrine, faça a reserva e retire no balcão
          da livraria na data que você preferir.
        </p>
      </section>

      <section className="catalogo__filtros">
        <label className="catalogo__busca">
          <span className="catalogo__busca-icone" aria-hidden="true">
            🔍
          </span>

          <input
            type="search"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar por título ou autor"
            aria-label="Buscar por título ou autor"
          />
        </label>

        <div className="catalogo__categorias" role="group" aria-label="Categorias">
          <button
            type="button"
            className={`catalogo__chip ${categoriaId === null ? 'catalogo__chip--ativo' : ''}`}
            onClick={() => setCategoriaId(null)}
          >
            Todas
          </button>

          {CATEGORIAS.map((categoria) => (
            <button
              key={categoria.id}
              type="button"
              className={`catalogo__chip ${categoriaId === categoria.id ? 'catalogo__chip--ativo' : ''}`}
              onClick={() => setCategoriaId(categoria.id)}
            >
              {categoria.nome}
            </button>
          ))}
        </div>
      </section>

      {/* Provisório: a tela de reserva será o próximo passo do projeto. */}
      {livroSelecionado && (
        <div className="catalogo__aviso" role="status">
          <span>
            Você escolheu <strong>{livroSelecionado.titulo}</strong>. O
            formulário de reserva será a próxima tela.
          </span>

          <button type="button" onClick={() => setLivroSelecionado(null)}>
            Fechar
          </button>
        </div>
      )}

      {carregando ? (
        <p className="catalogo__estado">Carregando o acervo…</p>
      ) : livros.length === 0 ? (
        <p className="catalogo__estado">
          Nenhum livro encontrado para essa busca.
        </p>
      ) : (
        <>
          <p className="catalogo__contagem">
            {livros.length} {livros.length === 1 ? 'título' : 'títulos'} na
            vitrine
          </p>

          <div className="catalogo__grade">
            {livros.map((livro) => (
              <LivroCard
                key={livro.id}
                livro={livro}
                onReservar={reservar}
              />
            ))}
          </div>
        </>
      )}
    </main>
  )
}
