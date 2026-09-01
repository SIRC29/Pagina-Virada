import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LivroCard from '../components/LivroCard'
import { useAuth } from '../contexts/AuthContext'
import useRevelar from '../hooks/useRevelar'
import { listarCategorias, listarLivros } from '../services/livros'
import { formatarDiaEMes } from '../utils/datas'
import { emPrevenda } from '../utils/venda'
import './Catalogo.css'

export default function Catalogo() {
  const { autenticado } = useAuth()
  const navegar = useNavigate()

  const [livros, setLivros] = useState([])
  const [categorias, setCategorias] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [categoriaId, setCategoriaId] = useState(null)

  /*
    Duas variáveis para a mesma busca: `busca` acompanha cada tecla, para o
    campo responder na hora; `buscaAtiva` só muda quando a pessoa para de
    digitar. Sem isso, escrever "machado" disparava sete consultas ao banco
    — e a resposta da terceira podia chegar depois da sétima, repintando a
    vitrine com o resultado errado.
  */
  const [buscaAtiva, setBuscaAtiva] = useState('')

  useEffect(() => {
    const relogio = setTimeout(() => setBuscaAtiva(busca), 280)

    return () => clearTimeout(relogio)
  }, [busca])

  const blocoPrevenda = useRevelar()
  const blocoAcervo = useRevelar()

  /*
    Contador que serve de gatilho manual: mudar seu valor faz os efeitos de
    carregamento rodarem de novo. É o que o botão "Tentar de novo" mexe.
  */
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    listarCategorias()
      .then(setCategorias)
      .catch((problema) => setErro(problema.message))
  }, [tentativa])

  useEffect(() => {
    let cancelado = false

    setCarregando(true)

    listarLivros({ busca: buscaAtiva, categoriaId })
      .then((resultado) => {
        // Evita atualizar o estado se o componente já saiu da tela.
        if (cancelado) return

        setLivros(resultado)
        setErro('')
      })
      .catch((problema) => {
        if (!cancelado) setErro(problema.message)
      })
      .finally(() => {
        if (!cancelado) setCarregando(false)
      })

    return () => {
      cancelado = true
    }
  }, [buscaAtiva, categoriaId, tentativa])

  // Separar aqui, e não no banco, evita uma segunda consulta: a vitrine já
  // trouxe todos os títulos, e o que muda é só como eles são agrupados.
  const { prevenda, acervo } = useMemo(() => {
    const emPreVenda = livros.filter(emPrevenda)

    return {
      prevenda: emPreVenda.sort((a, b) =>
        a.data_lancamento.localeCompare(b.data_lancamento),
      ),
      acervo: livros.filter((livro) => !emPrevenda(livro)),
    }
  }, [livros])

  const filtrando = Boolean(buscaAtiva || categoriaId)

  function reservar(livro) {
    const destino = `/reservar/${livro.id}`

    // Sem login não há como gravar a reserva: reservas.usuario_id é
    // obrigatório e o RLS exige auth.uid() = usuario_id. Guardamos o destino
    // para que a pessoa caia direto no formulário depois de entrar.
    if (!autenticado) {
      navegar('/login', { state: { de: destino } })
      return
    }

    navegar(destino)
  }

  return (
    <main className="catalogo">
      <Hero prevenda={prevenda} total={livros.length} />

      <div className="container">
        <section className="filtros" id="vitrine">
          <div className="filtros__linha">
            <label className="filtros__busca">
              <svg
                className="filtros__lupa"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  cx="11"
                  cy="11"
                  r="7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
                <line
                  x1="16.5"
                  y1="16.5"
                  x2="21"
                  y2="21"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>

              <input
                type="search"
                value={busca}
                onChange={(evento) => setBusca(evento.target.value)}
                placeholder="Buscar por título ou autor"
                aria-label="Buscar por título ou autor"
              />
            </label>

            {filtrando && (
              <button
                type="button"
                className="botao botao--fantasma"
                onClick={() => {
                  setBusca('')
                  setBuscaAtiva('')
                  setCategoriaId(null)
                }}
              >
                Limpar filtros
              </button>
            )}
          </div>

          <div className="filtros__chips" role="group" aria-label="Categorias">
            <button
              type="button"
              className={`chip ${categoriaId === null ? 'chip--ativo' : ''}`}
              onClick={() => setCategoriaId(null)}
            >
              Todas
            </button>

            {categorias.map((categoria) => (
              <button
                key={categoria.id}
                type="button"
                className={`chip ${categoriaId === categoria.id ? 'chip--ativo' : ''}`}
                onClick={() => setCategoriaId(categoria.id)}
              >
                {categoria.nome}
              </button>
            ))}
          </div>
        </section>

        {/*
          Erro com saída. Uma tela que só informa a falha deixa a pessoa sem
          nada a fazer além de recarregar tudo na mão — e o problema mais
          comum aqui (rede que oscilou) some numa segunda tentativa.
        */}
        {erro && (
          <div className="aviso aviso--erro catalogo__aviso" role="alert">
            <p>{erro}</p>

            <button
              type="button"
              className="botao botao--contorno catalogo__retentar"
              onClick={() => {
                setErro('')
                setTentativa((n) => n + 1)
              }}
            >
              Tentar de novo
            </button>
          </div>
        )}

        {carregando ? (
          <div className="catalogo__grade" aria-busy="true">
            {Array.from({ length: 4 }, (_, indice) => (
              <div key={indice} className="carregando-bloco catalogo__esqueleto" />
            ))}
          </div>
        ) : livros.length === 0 ? (
          <section className="catalogo__vazio">
            <p className="catalogo__vazio-icone" aria-hidden="true">
              📚
            </p>

            <h2 className="titulo-secao">
              {filtrando ? 'Nada encontrado por aqui' : 'A vitrine está sendo montada'}
            </h2>

            <p className="texto-suave">
              {filtrando
                ? 'Tente outro termo ou volte para todas as categorias.'
                : 'Nenhum título foi cadastrado ainda. Os livreiros montam o acervo pela tela de importação.'}
            </p>
          </section>
        ) : (
          <>
            {prevenda.length > 0 && (
              <section
                className="secao secao--prevenda"
                ref={blocoPrevenda}
              >
                <header className="secao__cabecalho">
                  <div>
                    <p className="olho">Chegando na livraria</p>
                    <h2 className="titulo-secao">
                      Em <span className="enfase">pré-venda</span>
                    </h2>
                  </div>

                  <p className="secao__nota">
                    Garanta agora, retire no balcão a partir do lançamento.
                  </p>
                </header>

                <div className="catalogo__grade">
                  {prevenda.map((livro) => (
                    <LivroCard
                      key={livro.id}
                      livro={livro}
                      onReservar={reservar}
                      autenticado={autenticado}
                    />
                  ))}
                </div>
              </section>
            )}

            {acervo.length > 0 && (
              <section className="secao" ref={blocoAcervo}>
                <header className="secao__cabecalho">
                  <div>
                    <p className="olho">Pronta-entrega</p>
                    <h2 className="titulo-secao">Na loja agora</h2>
                  </div>

                  <p className="secao__nota">
                    {acervo.length} {acervo.length === 1 ? 'título' : 'títulos'} com
                    exemplar na prateleira.
                  </p>
                </header>

                <div className="catalogo__grade">
                  {acervo.map((livro) => (
                    <LivroCard
                      key={livro.id}
                      livro={livro}
                      onReservar={reservar}
                      autenticado={autenticado}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <ComoFunciona />
      </div>
    </main>
  )
}

/* ------------------------------------------------------------------ HERO */

function Hero({ prevenda, total }) {
  // O rodízio mostra os próximos lançamentos, um de cada vez. Sem pré-venda,
  // a coluna some em vez de deixar um buraco no layout.
  const capas = prevenda.filter((livro) => livro.capa_url).slice(0, 5)

  return (
    <section className="hero">
      <div className="container hero__grade">
        <div className="hero__texto">
          <p className="olho hero__olho">Livraria Página Virada</p>

          <h1 className="titulo-hero">
            O próximo <span className="enfase">capítulo</span> já tem data
            marcada.
          </h1>

          <p className="hero__subtitulo">
            Reserve lançamentos antes de chegarem à loja, escolha o dia da
            retirada e pegue o seu exemplar no balcão — separado, no seu nome.
          </p>

          <div className="hero__acoes">
            <a href="#vitrine" className="botao botao--primario botao--grande">
              Ver a vitrine
            </a>

            <Link to="/minhas-reservas" className="botao botao--contorno botao--grande">
              Minhas reservas
            </Link>
          </div>

          <dl className="hero__numeros">
            <div>
              <dt>Títulos</dt>
              <dd>{total || '—'}</dd>
            </div>

            <div>
              <dt>Em pré-venda</dt>
              <dd>{prevenda.length || '—'}</dd>
            </div>

            <div>
              <dt>Retirada</dt>
              <dd>No balcão</dd>
            </div>
          </dl>
        </div>

        {capas.length > 0 && <Rodizio livros={capas} />}
      </div>
    </section>
  )
}

/* ---------------------------------------------------------------- RODÍZIO */

/** Tempo que cada capa fica em cena. */
const TEMPO_EM_CENA = 4500

/**
 * Passa os próximos lançamentos, um de cada vez.
 *
 * As capas ficam todas montadas e empilhadas no mesmo ponto; o que muda é
 * qual delas está opaca. Assim a troca é suave em vez de um pisca-pisca —
 * e, de quebra, o navegador já baixou todas as imagens antes da primeira
 * virada, então nenhuma capa entra em branco.
 *
 * Por isso guardamos também a capa **anterior**, e não só a atual. Livro é
 * imagem opaca: se as duas cruzarem meio transparentes, some a ilusão de
 * capa e aparecem as duas artes sobrepostas, como um fantasma. A anterior
 * fica inteira embaixo enquanto a nova surge por cima — nunca se vê através
 * de nenhuma das duas.
 *
 * O rodízio para sozinho em três situações: com o ponteiro em cima (a pessoa
 * está olhando), com o foco do teclado dentro (a pessoa está navegando) e com
 * a aba em segundo plano — neste último caso porque o navegador estrangula os
 * temporizadores de abas ocultas, e o que se ganha ao voltar é uma enxurrada
 * de trocas atrasadas de uma vez.
 */
function Rodizio({ livros }) {
  const [passo, setPasso] = useState({ atual: 0, anterior: 0 })
  const [pausado, setPausado] = useState(false)
  const [abaOculta, setAbaOculta] = useState(false)

  // A vitrine pode recarregar com menos títulos do que antes; o resto da
  // divisão impede que os índices apontem para o vazio nesse intervalo.
  const indice = passo.atual % livros.length
  const anterior = passo.anterior % livros.length
  const emCena = livros[indice]

  function irPara(destino) {
    setPasso((atual) => ({ atual: destino, anterior: atual.atual }))
  }

  useEffect(() => {
    const aoTrocarAba = () => setAbaOculta(document.hidden)

    document.addEventListener('visibilitychange', aoTrocarAba)

    return () => document.removeEventListener('visibilitychange', aoTrocarAba)
  }, [])

  useEffect(() => {
    if (livros.length < 2 || pausado || abaOculta) return

    // Quem pediu menos movimento não quer a página se mexendo sozinha. Os
    // pontos continuam ali para trocar de capa na mão.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const relogio = setTimeout(
      () => irPara((indice + 1) % livros.length),
      TEMPO_EM_CENA,
    )

    return () => clearTimeout(relogio)

    // `indice` entra aqui de propósito: clicar num ponto refaz o relógio, e a
    // capa escolhida ganha o tempo cheio em cena em vez do resto de um ciclo
    // que já estava correndo.
  }, [indice, livros.length, pausado, abaOculta])

  return (
    <div
      className="rodizio"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={() => setPausado(false)}
    >
      <div className="rodizio__palco">
        {livros.map((livro, posicao) => (
          <figure
            key={livro.id}
            className={`rodizio__capa ${
              posicao === indice
                ? 'rodizio__capa--ativa'
                : posicao === anterior
                  ? 'rodizio__capa--saindo'
                  : ''
            }`}
            aria-hidden={posicao !== indice}
          >
            <img src={livro.capa_url} alt={`Capa de ${livro.titulo}`} />

            <figcaption>{formatarDiaEMes(livro.data_lancamento)}</figcaption>
          </figure>
        ))}
      </div>

      <div className="rodizio__legenda" aria-live="polite">
        <p className="rodizio__titulo">{emCena.titulo}</p>
        <p className="rodizio__autor">{emCena.autor}</p>
      </div>

      {livros.length > 1 && (
        <div
          className="rodizio__pontos"
          role="group"
          aria-label="Escolher lançamento"
        >
          {livros.map((livro, posicao) => (
            <button
              key={livro.id}
              type="button"
              className={`rodizio__ponto ${posicao === indice ? 'rodizio__ponto--ativo' : ''}`}
              aria-label={livro.titulo}
              aria-current={posicao === indice}
              onClick={() => irPara(posicao)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/* --------------------------------------------------------- COMO FUNCIONA */

function ComoFunciona() {
  const bloco = useRevelar()

  const passos = [
    {
      numero: '01',
      titulo: 'Escolha o título',
      texto: 'Na vitrine, os lançamentos em pré-venda vêm com preço promocional.',
    },
    {
      numero: '02',
      titulo: 'Marque a retirada',
      texto: 'O calendário mostra os dias livres a partir da data de lançamento.',
    },
    {
      numero: '03',
      titulo: 'Pague o sinal',
      texto: 'Metade agora garante o exemplar. Pagando tudo, você ganha desconto.',
    },
    {
      numero: '04',
      titulo: 'Retire no balcão',
      texto: 'Apresente o código da reserva. O livro sai da loja com você.',
    },
  ]

  return (
    <section className="passos" ref={bloco}>
      <header className="secao__cabecalho">
        <div>
          <p className="olho">Sem complicação</p>
          <h2 className="titulo-secao">Como funciona</h2>
        </div>
      </header>

      <ol className="passos__lista">
        {passos.map((passo) => (
          <li key={passo.numero} className="passos__item">
            <span className="passos__numero">{passo.numero}</span>
            <h3 className="passos__titulo">{passo.titulo}</h3>
            <p className="passos__texto">{passo.texto}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
