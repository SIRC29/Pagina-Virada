import { useEffect, useState } from 'react'
import {
  NOME_DA_FONTE,
  buscarLivros,
  fonteAtiva,
  obterDescricao,
} from '../services/biblioteca'
import { adicionarLivro, listarCategorias } from '../services/livros'
import './Importar.css'

/**
 * Busca títulos numa biblioteca externa e acrescenta ao acervo da livraria.
 *
 * É esta tela que evita o livreiro digitar título, autor, editora, ISBN e
 * sinopse à mão — e é dela que saem as capas reais do catálogo.
 */
export default function Importar() {
  const [termo, setTermo] = useState('')
  const [resultados, setResultados] = useState([])
  const [buscando, setBuscando] = useState(false)
  const [buscou, setBuscou] = useState(false)
  const [erro, setErro] = useState('')

  const [selecionado, setSelecionado] = useState(null)
  const [quantidade, setQuantidade] = useState(1)
  const [categorias, setCategorias] = useState([])
  const [categoriaId, setCategoriaId] = useState(null)
  const [lancamento, setLancamento] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [adicionado, setAdicionado] = useState(null)

  useEffect(() => {
    listarCategorias()
      .then((lista) => {
        setCategorias(lista)
        setCategoriaId(lista[0]?.id ?? null)
      })
      .catch((problema) => setErro(problema.message))
  }, [])

  async function buscar(evento) {
    evento.preventDefault()

    setErro('')
    setAdicionado(null)
    setSelecionado(null)
    setBuscando(true)

    try {
      setResultados(await buscarLivros(termo))
      setBuscou(true)
    } catch (problema) {
      setErro(problema.message)
      setResultados([])
    } finally {
      setBuscando(false)
    }
  }

  async function escolher(livro) {
    setAdicionado(null)
    setErro('')

    // A sinopse da Open Library só vem na página da obra, então buscamos
    // apenas para o título escolhido.
    const descricao = await obterDescricao(livro)

    setSelecionado({ ...livro, descricao })
    setQuantidade(1)
    setLancamento(false)
  }

  async function confirmar() {
    setErro('')
    setSalvando(true)

    try {
      const livro = await adicionarLivro({
        google_books_id: selecionado.google_books_id,
        titulo: selecionado.titulo,
        autor: selecionado.autor,
        editora: selecionado.editora,
        isbn: selecionado.isbn,
        ano_publicacao: selecionado.ano_publicacao,
        descricao: selecionado.descricao,
        capa_url: selecionado.capa_url,
        categoria_id: categoriaId,
        quantidade_total: Number(quantidade),
        lancamento,
      })

      setAdicionado(livro)
      setSelecionado(null)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <main className="importar">
      <h1 className="importar__titulo">Importar títulos</h1>

      <p className="importar__intro">
        Busque na {NOME_DA_FONTE[fonteAtiva]} para trazer título, autor, capa e
        sinopse prontos, sem digitação manual.
      </p>

      {fonteAtiva === 'openlibrary' && (
        <p className="importar__aviso">
          Usando a Open Library porque não há chave do Google Books no{' '}
          <code>.env</code>. Ela cobre capa, autor, editora e ISBN, mas as
          sinopses são irregulares e costumam vir em inglês.
        </p>
      )}

      <form className="importar__busca" onSubmit={buscar}>
        <input
          type="search"
          value={termo}
          onChange={(evento) => setTermo(evento.target.value)}
          placeholder="Título, autor ou ISBN"
          aria-label="Buscar na biblioteca externa"
          minLength={3}
          required
        />

        <button type="submit" disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {erro && (
        <p className="importar__mensagem importar__mensagem--erro" role="alert">
          {erro}
        </p>
      )}

      {adicionado && (
        <p className="importar__mensagem importar__mensagem--ok" role="status">
          <strong>{adicionado.titulo}</strong> entrou no acervo com{' '}
          {adicionado.quantidade_total}{' '}
          {adicionado.quantidade_total === 1 ? 'exemplar' : 'exemplares'}.
        </p>
      )}

      {/* Painel de confirmação do título escolhido. */}
      {selecionado && (
        <section className="importar__escolhido">
          <h2 className="importar__subtitulo">Adicionar ao acervo</h2>

          <div className="importar__escolhido-corpo">
            {selecionado.capa_url && (
              <img
                className="importar__capa"
                src={selecionado.capa_url}
                alt={`Capa de ${selecionado.titulo}`}
              />
            )}

            <div className="importar__escolhido-dados">
              <h3>{selecionado.titulo}</h3>

              <p className="importar__meta">
                {[
                  selecionado.autor,
                  selecionado.editora,
                  selecionado.ano_publicacao,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>

              {selecionado.isbn && (
                <p className="importar__meta">ISBN {selecionado.isbn}</p>
              )}

              {selecionado.descricao ? (
                <p className="importar__descricao">{selecionado.descricao}</p>
              ) : (
                <p className="importar__meta">
                  Esta obra não tem sinopse na biblioteca externa — dá para
                  escrever depois, no painel.
                </p>
              )}

              <div className="importar__campos">
                <label className="importar__campo">
                  Exemplares
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={quantidade}
                    onChange={(evento) => setQuantidade(evento.target.value)}
                  />
                </label>

                <label className="importar__campo">
                  Categoria
                  <select
                    value={categoriaId ?? ''}
                    onChange={(evento) =>
                      setCategoriaId(Number(evento.target.value))
                    }
                  >
                    {categorias.map((categoria) => (
                      <option key={categoria.id} value={categoria.id}>
                        {categoria.nome}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="importar__marcar">
                  <input
                    type="checkbox"
                    checked={lancamento}
                    onChange={(evento) => setLancamento(evento.target.checked)}
                  />
                  É lançamento
                </label>
              </div>

              <div className="importar__acoes">
                <button
                  type="button"
                  className="importar__confirmar"
                  onClick={confirmar}
                  disabled={salvando}
                >
                  {salvando ? 'Adicionando…' : 'Adicionar ao acervo'}
                </button>

                <button
                  type="button"
                  className="importar__cancelar"
                  onClick={() => setSelecionado(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {buscou && resultados.length === 0 && !buscando && !erro && (
        <p className="importar__vazio">
          Nenhum título encontrado para essa busca.
        </p>
      )}

      {resultados.length > 0 && (
        <ul className="importar__resultados">
          {resultados.map((livro, indice) => (
            <li
              key={livro.google_books_id ?? livro.chave_externa ?? indice}
              className="importar__resultado"
            >
              {livro.capa_url ? (
                <img
                  className="importar__capa"
                  src={livro.capa_url}
                  alt={`Capa de ${livro.titulo}`}
                  loading="lazy"
                />
              ) : (
                <span className="importar__capa importar__capa--vazia" />
              )}

              <div className="importar__resultado-dados">
                <h3>{livro.titulo}</h3>

                <p className="importar__meta">
                  {[livro.autor, livro.editora, livro.ano_publicacao]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>

              <button
                type="button"
                className="importar__escolher"
                onClick={() => escolher(livro)}
              >
                Escolher
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
