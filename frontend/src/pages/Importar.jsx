import { useEffect, useState } from 'react'
import {
  NOME_DA_FONTE,
  buscarLivros,
  fonteAtiva,
  obterDescricao,
} from '../services/biblioteca'
import { adicionarLivro, listarCategorias } from '../services/livros'
import { hospedarCapa } from '../services/capas'
import { buscarTrecho } from '../services/trechos'
import { formatarMoeda } from '../utils/moeda'
import { hoje } from '../utils/datas'
import './Importar.css'

/** O mesmo teto do serviço de trechos, para a tela avisar antes de cortar. */
const LIMITE_TRECHO = 1800

/**
 * Busca títulos numa biblioteca externa e acrescenta ao acervo da livraria.
 *
 * É esta tela que evita o livreiro digitar título, autor, editora, ISBN e
 * sinopse à mão — e é dela que saem as capas reais da vitrine. O que a
 * biblioteca externa não sabe é o que a livraria cobra: preço, estoque e
 * data de lançamento são decisão da loja, e ficam nos campos abaixo.
 */
export default function Importar() {
  const [termo, setTermo] = useState('')
  const [resultados, setResultados] = useState([])
  const [fonteUsada, setFonteUsada] = useState(fonteAtiva)
  const [avisoFonte, setAvisoFonte] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [buscou, setBuscou] = useState(false)
  const [erro, setErro] = useState('')

  const [selecionado, setSelecionado] = useState(null)
  const [categorias, setCategorias] = useState([])
  const [adicionado, setAdicionado] = useState(null)
  const [salvando, setSalvando] = useState(false)

  // Os campos que a livraria preenche sobre o título escolhido.
  const [formulario, setFormulario] = useState({
    quantidade: 10,
    categoriaId: null,
    preco: '',
    precoPrevenda: '',
    dataLancamento: '',
    novidade: false,
    trecho: '',
    fonteTrecho: null,
  })

  // Estado do trecho de degustação.
  const [autorizado, setAutorizado] = useState(false)
  const [buscandoTrecho, setBuscandoTrecho] = useState(false)
  const [recadoTrecho, setRecadoTrecho] = useState('')
  const [alertaDireitos, setAlertaDireitos] = useState(false)

  useEffect(() => {
    listarCategorias()
      .then((lista) => {
        setCategorias(lista)
        setFormulario((atual) => ({
          ...atual,
          categoriaId: atual.categoriaId ?? lista[0]?.id ?? null,
        }))
      })
      .catch((problema) => setErro(problema.message))
  }, [])

  function alterar(campo, valor) {
    setFormulario((atual) => ({ ...atual, [campo]: valor }))
  }

  async function buscar(evento) {
    evento.preventDefault()

    setErro('')
    setAdicionado(null)
    setSelecionado(null)
    setBuscando(true)

    try {
      const { itens, fonte, aviso } = await buscarLivros(termo)

      setResultados(itens)
      setFonteUsada(fonte)
      setAvisoFonte(aviso)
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

    setFormulario((atual) => ({
      ...atual,
      quantidade: 10,
      // O Google às vezes traz preço; quando traz, entra já preenchido.
      preco: livro.preco != null ? String(livro.preco) : '',
      precoPrevenda: '',
      dataLancamento: '',
      novidade: false,
      trecho: '',
      fonteTrecho: null,
    }))

    // A declaração de direitos é por título: trocar de livro zera tudo.
    setAutorizado(false)
    setRecadoTrecho('')
    setAlertaDireitos(false)
  }

  /**
   * Vai atrás das primeiras páginas no Internet Archive.
   *
   * O resultado NÃO é salvo direto: cai na caixa de texto para o livreiro
   * conferir. O texto vem de OCR, costuma começar no prefácio em vez do
   * capítulo um, e é ele quem sabe onde o livro realmente começa.
   */
  async function procurarTrecho() {
    setRecadoTrecho('')
    setAlertaDireitos(false)
    setBuscandoTrecho(true)

    try {
      const achado = await buscarTrecho({
        titulo: selecionado.titulo,
        autor: selecionado.autor,
      })

      if (!achado) {
        setRecadoTrecho(
          'Nada digitalizado com texto para este título. Peça o trecho à editora e cole aqui.',
        )
        return
      }

      setFormulario((atual) => ({
        ...atual,
        trecho: achado.texto,
        fonteTrecho: achado.fonte,
      }))

      setAlertaDireitos(achado.avisoDireitos)
      setRecadoTrecho(`Trecho de: ${achado.fonte}. Confira antes de salvar.`)
    } catch (problema) {
      setRecadoTrecho(problema.message)
    } finally {
      setBuscandoTrecho(false)
    }
  }

  async function confirmar(evento) {
    evento.preventDefault()
    setErro('')

    const preco = Number(formulario.preco.replace(',', '.'))

    if (!preco || preco <= 0) {
      setErro('Informe o preço de capa — sem ele o título não pode ser reservado.')
      return
    }

    const precoPrevenda = formulario.precoPrevenda
      ? Number(formulario.precoPrevenda.replace(',', '.'))
      : null

    if (precoPrevenda !== null && precoPrevenda > preco) {
      setErro('O preço de pré-venda não pode ser maior que o preço de capa.')
      return
    }

    setSalvando(true)

    try {
      // A capa é copiada para o nosso Storage ANTES de gravar o livro, para
      // o acervo já nascer apontando para um endereço rápido. Se a cópia
      // falhar, hospedarCapa devolve a URL original e o título entra assim
      // mesmo — capa lenta não pode impedir a venda.
      const capa = await hospedarCapa(selecionado.capa_url, selecionado.titulo)

      const livro = await adicionarLivro({
        google_books_id: selecionado.google_books_id,
        titulo: selecionado.titulo,
        autor: selecionado.autor,
        editora: selecionado.editora,
        isbn: selecionado.isbn,
        ano_publicacao: selecionado.ano_publicacao,
        paginas: selecionado.paginas,
        descricao: selecionado.descricao,
        capa_url: capa,
        categoria_id: formulario.categoriaId,
        quantidade_total: Number(formulario.quantidade),
        preco,
        preco_prevenda: precoPrevenda,
        data_lancamento: formulario.dataLancamento || null,
        lancamento: formulario.novidade,
        trecho: formulario.trecho.trim() || null,
        fonte_trecho: formulario.trecho.trim() ? formulario.fonteTrecho : null,
      })

      setAdicionado(livro)
      setSelecionado(null)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setSalvando(false)
    }
  }

  const emPreVenda = Boolean(
    formulario.dataLancamento && formulario.dataLancamento > hoje(),
  )

  return (
    <main className="container importar">
      <header className="importar__topo">
        <p className="olho">Área do livreiro</p>
        <h1 className="titulo-pagina">Importar títulos</h1>

        <p className="texto-suave importar__intro">
          Busque na {NOME_DA_FONTE[fonteUsada]} para trazer título, autor, capa,
          páginas e sinopse prontos. Preço, estoque e data de lançamento são
          da livraria — você define abaixo.
        </p>
      </header>

      {fonteAtiva === 'openlibrary' && (
        <p className="aviso aviso--alerta importar__nota">
          Sem <code>VITE_GOOGLE_BOOKS_API_KEY</code> no <code>.env</code>, a
          busca usa a Open Library. Ela cobre capa, autor, editora, páginas e
          ISBN, mas não tem preço e as sinopses costumam vir em inglês.
        </p>
      )}

      {avisoFonte && (
        <p className="aviso aviso--alerta importar__nota">{avisoFonte}</p>
      )}

      <form className="importar__busca" onSubmit={buscar}>
        <input
          className="campo__entrada"
          type="search"
          value={termo}
          onChange={(evento) => setTermo(evento.target.value)}
          placeholder="Título, autor ou ISBN"
          aria-label="Buscar na biblioteca externa"
          minLength={3}
          required
        />

        <button type="submit" className="botao botao--primario" disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {erro && (
        <p className="aviso aviso--erro importar__nota" role="alert">
          {erro}
        </p>
      )}

      {adicionado && (
        <p className="aviso aviso--sucesso importar__nota" role="status">
          <strong>{adicionado.titulo}</strong> entrou no acervo com{' '}
          {adicionado.quantidade_total}{' '}
          {adicionado.quantidade_total === 1 ? 'exemplar' : 'exemplares'} a{' '}
          {formatarMoeda(adicionado.preco)}.
        </p>
      )}

      {/* ------------------------------------------- PAINEL DE CONFIRMAÇÃO */}
      {selecionado && (
        <form className="escolhido" onSubmit={confirmar}>
          <h2 className="escolhido__titulo">Adicionar ao acervo</h2>

          <div className="escolhido__corpo">
            {selecionado.capa_url && (
              <img
                className="escolhido__capa"
                src={selecionado.capa_url}
                alt={`Capa de ${selecionado.titulo}`}
              />
            )}

            <div className="escolhido__dados">
              <h3 className="escolhido__livro">{selecionado.titulo}</h3>

              <p className="texto-suave escolhido__meta">
                {[
                  selecionado.autor,
                  selecionado.editora,
                  selecionado.ano_publicacao,
                  selecionado.paginas && `${selecionado.paginas} páginas`,
                  selecionado.isbn && `ISBN ${selecionado.isbn}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>

              {selecionado.descricao ? (
                <p className="escolhido__sinopse">{selecionado.descricao}</p>
              ) : (
                <p className="campo__dica">
                  Esta obra não tem sinopse na biblioteca externa — dá para
                  escrever depois, direto no banco.
                </p>
              )}

              <div className="escolhido__campos">
                <label className="campo">
                  <span className="campo__rotulo">Preço de capa (R$)</span>
                  <input
                    className="campo__entrada"
                    type="text"
                    inputMode="decimal"
                    value={formulario.preco}
                    onChange={(evento) => alterar('preco', evento.target.value)}
                    placeholder="59,90"
                    required
                  />
                </label>

                <label className="campo">
                  <span className="campo__rotulo">Preço de pré-venda (R$)</span>
                  <input
                    className="campo__entrada"
                    type="text"
                    inputMode="decimal"
                    value={formulario.precoPrevenda}
                    onChange={(evento) =>
                      alterar('precoPrevenda', evento.target.value)
                    }
                    placeholder="opcional"
                  />
                </label>

                <label className="campo">
                  <span className="campo__rotulo">Data de lançamento</span>
                  <input
                    className="campo__entrada"
                    type="date"
                    value={formulario.dataLancamento}
                    onChange={(evento) =>
                      alterar('dataLancamento', evento.target.value)
                    }
                  />
                  <span className="campo__dica">
                    {emPreVenda
                      ? 'No futuro: o título entra na vitrine como pré-venda.'
                      : 'Vazia ou no passado: pronta-entrega.'}
                  </span>
                </label>

                <label className="campo">
                  <span className="campo__rotulo">Exemplares</span>
                  <input
                    className="campo__entrada"
                    type="number"
                    min={1}
                    max={999}
                    value={formulario.quantidade}
                    onChange={(evento) =>
                      alterar('quantidade', evento.target.value)
                    }
                    required
                  />
                </label>

                <label className="campo">
                  <span className="campo__rotulo">Categoria</span>
                  <select
                    className="campo__entrada"
                    value={formulario.categoriaId ?? ''}
                    onChange={(evento) =>
                      alterar('categoriaId', Number(evento.target.value))
                    }
                  >
                    {categorias.map((categoria) => (
                      <option key={categoria.id} value={categoria.id}>
                        {categoria.nome}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="escolhido__marcar">
                  <input
                    type="checkbox"
                    checked={formulario.novidade}
                    onChange={(evento) =>
                      alterar('novidade', evento.target.checked)
                    }
                  />
                  Marcar como novidade na vitrine
                </label>
              </div>

              {/* ------------------------------- TRECHO DE DEGUSTAÇÃO */}
              <section className="trecho">
                <div className="trecho__topo">
                  <h4 className="trecho__titulo">Primeiras páginas</h4>

                  {formulario.trecho && (
                    <span className="trecho__contador">
                      {formulario.trecho.length}/{LIMITE_TRECHO}
                    </span>
                  )}
                </div>

                <p className="campo__dica">
                  Aparece na página do livro como amostra de leitura. Deixe
                  vazio se não quiser mostrar nenhum.
                </p>

                <label className="trecho__declaracao">
                  <input
                    type="checkbox"
                    checked={autorizado}
                    onChange={(evento) => setAutorizado(evento.target.checked)}
                  />

                  <span>
                    Declaro que este título está em <strong>domínio
                    público</strong> ou que a livraria tem autorização da
                    editora para publicar um trecho.
                  </span>
                </label>

                <div className="trecho__acoes">
                  <button
                    type="button"
                    className="botao botao--contorno"
                    onClick={procurarTrecho}
                    disabled={!autorizado || buscandoTrecho}
                  >
                    {buscandoTrecho
                      ? 'Procurando…'
                      : 'Buscar no Internet Archive'}
                  </button>

                  <span className="campo__dica">
                    Pode levar até 20 segundos.
                  </span>
                </div>

                {alertaDireitos && (
                  <p className="aviso aviso--alerta" role="alert">
                    O arquivo traz aviso de direitos autorais. Isso é comum em
                    reedição de clássico (o copyright é da edição), mas
                    confira antes de publicar.
                  </p>
                )}

                {recadoTrecho && !alertaDireitos && (
                  <p className="campo__dica trecho__recado">{recadoTrecho}</p>
                )}

                <textarea
                  className="campo__entrada trecho__caixa"
                  value={formulario.trecho}
                  onChange={(evento) =>
                    alterar('trecho', evento.target.value.slice(0, LIMITE_TRECHO))
                  }
                  rows={8}
                  placeholder="Cole aqui as primeiras linhas, ou use o botão acima e depois apare o começo até o capítulo um."
                />
              </section>

              <div className="escolhido__acoes">
                <button
                  type="submit"
                  className="botao botao--primario"
                  disabled={salvando}
                >
                  {salvando ? 'Adicionando…' : 'Adicionar ao acervo'}
                </button>

                <button
                  type="button"
                  className="botao botao--contorno"
                  onClick={() => setSelecionado(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* ------------------------------------------------------ RESULTADOS */}
      {buscou && resultados.length === 0 && !buscando && !erro && (
        <p className="importar__vazio">
          Nenhum título com capa encontrado para essa busca.
        </p>
      )}

      {resultados.length > 0 && (
        <ul className="importar__resultados">
          {resultados.map((livro, indice) => (
            <li
              key={livro.google_books_id ?? livro.chave_externa ?? indice}
              className="resultado"
            >
              <img
                className="resultado__capa"
                src={livro.capa_url}
                alt={`Capa de ${livro.titulo}`}
                loading="lazy"
              />

              <div className="resultado__dados">
                <h3 className="resultado__titulo">{livro.titulo}</h3>

                <p className="texto-suave resultado__meta">
                  {[livro.autor, livro.editora, livro.ano_publicacao]
                    .filter(Boolean)
                    .join(' · ')}
                </p>

                {livro.preco != null && (
                  <p className="resultado__preco">
                    {formatarMoeda(livro.preco)} na fonte
                  </p>
                )}
              </div>

              <button
                type="button"
                className="botao botao--contorno resultado__botao"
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
