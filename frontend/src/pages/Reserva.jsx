import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Calendario from '../components/Calendario'
import { useAuth } from '../contexts/AuthContext'
import { obterConfiguracoes } from '../services/configuracoes'
import { obterLivro } from '../services/livros'
import { criarReserva, obterAgenda } from '../services/reservas'
import { diasDoMes, formatarData, formatarDiaEMes } from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import {
  ROTULO_PAGAMENTO,
  calcularValores,
  diasParaLancamento,
  emPrevenda,
  formasDisponiveis,
  janelaDeRetirada,
  precoVigente,
} from '../utils/venda'
import './Reserva.css'

/** Aplica a máscara (00) 00000-0000 conforme a pessoa digita. */
function formatarTelefone(valor) {
  const digitos = valor.replace(/\D/g, '').slice(0, 11)

  if (digitos.length <= 2) return digitos

  if (digitos.length <= 6) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`
  }

  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`
  }

  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`
}

export default function Reserva() {
  const { livroId } = useParams()
  const { usuario, perfil, atualizarPerfil } = useAuth()

  const [livro, setLivro] = useState(null)
  const [configuracoes, setConfiguracoes] = useState(null)
  const [carregando, setCarregando] = useState(true)

  const [quantidade, setQuantidade] = useState(1)
  const [forma, setForma] = useState('sinal')
  const [dataRetirada, setDataRetirada] = useState(null)
  const [telefone, setTelefone] = useState('')
  const [observacao, setObservacao] = useState('')

  const [ano, setAno] = useState(new Date().getFullYear())
  const [mes, setMes] = useState(new Date().getMonth())
  const [agenda, setAgenda] = useState({})

  const [erro, setErro] = useState('')
  const [erroCarregamento, setErroCarregamento] = useState('')
  const [erroAgenda, setErroAgenda] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [comprovante, setComprovante] = useState(null)

  useEffect(() => {
    Promise.all([obterLivro(livroId), obterConfiguracoes()])
      .then(([livroEncontrado, config]) => {
        setLivro(livroEncontrado)
        setConfiguracoes(config)

        if (livroEncontrado) {
          // O calendário abre no mês em que a retirada já é possível, e não
          // no mês corrente: numa pré-venda de outubro, abrir em agosto
          // mostraria uma grade inteira de dias bloqueados.
          const janela = janelaDeRetirada(livroEncontrado, config)
          const [anoJanela, mesJanela] = janela.minimo.split('-')

          setAno(Number(anoJanela))
          setMes(Number(mesJanela) - 1)

          // Pronta-entrega aceita pagar no balcão; pré-venda, não.
          if (!emPrevenda(livroEncontrado)) setForma('na_retirada')
        }
      })
      .catch((problema) => setErroCarregamento(problema.message))
      .finally(() => setCarregando(false))
  }, [livroId])

  // O telefone do perfil entra no campo assim que o perfil chega.
  useEffect(() => {
    if (perfil?.telefone) setTelefone(formatarTelefone(perfil.telefone))
  }, [perfil?.telefone])

  // A agenda é buscada por mês visível: trocar de mês pede a contagem nova.
  useEffect(() => {
    const dias = diasDoMes(ano, mes)

    obterAgenda(dias[0], dias[dias.length - 1])
      .then((resultado) => {
        setAgenda(resultado)
        setErroAgenda('')
      })
      .catch((problema) => setErroAgenda(problema.message))
  }, [ano, mes])

  const janela = useMemo(
    () => (livro ? janelaDeRetirada(livro, configuracoes) : null),
    [livro, configuracoes],
  )

  const valores = useMemo(
    () =>
      livro
        ? calcularValores({ livro, quantidade, forma, configuracoes })
        : null,
    [livro, quantidade, forma, configuracoes],
  )

  if (carregando) {
    return (
      <main className="container reserva">
        <div className="carregando-bloco reserva__esqueleto" />
      </main>
    )
  }

  if (erroCarregamento) {
    return (
      <main className="container reserva reserva--aviso">
        <p className="aviso aviso--erro" role="alert">
          {erroCarregamento}
        </p>

        <Link to="/" className="botao botao--contorno">
          Voltar para a vitrine
        </Link>
      </main>
    )
  }

  if (!livro) {
    return (
      <main className="container reserva reserva--aviso">
        <h1 className="titulo-pagina">Título não encontrado</h1>

        <p className="texto-suave">
          Este livro pode ter saído da vitrine enquanto você navegava.
        </p>

        <Link to="/" className="botao botao--primario">
          Voltar para a vitrine
        </Link>
      </main>
    )
  }

  if (comprovante) {
    return (
      <Comprovante
        reserva={comprovante}
        livro={livro}
        configuracoes={configuracoes}
      />
    )
  }

  const preVenda = emPrevenda(livro)
  const preco = precoVigente(livro)
  const maximo = Math.min(10, livro.quantidade_disponivel)
  const reservasSuspensas = configuracoes && !configuracoes.reservas_ativas

  const nome = perfil?.nome ?? ''
  const email = usuario?.email ?? ''

  async function enviar(evento) {
    evento.preventDefault()
    setErro('')

    if (!dataRetirada) {
      setErro('Escolha o dia da retirada no calendário.')
      return
    }

    const telefoneLimpo = telefone.replace(/\D/g, '')

    if (telefoneLimpo.length < 10) {
      setErro('Informe um telefone com DDD para a livraria falar com você.')
      return
    }

    setEnviando(true)

    try {
      // O telefone fica guardado no perfil para não ser pedido de novo na
      // próxima compra — mas continua copiado para dentro da reserva.
      if (perfil && perfil.telefone !== telefoneLimpo) {
        await atualizarPerfil({ telefone: telefoneLimpo })
      }

      const reserva = await criarReserva({
        livro_id: livro.id,
        data_retirada: dataRetirada,
        quantidade,
        preco_unitario: valores.unitario,
        valor_total: valores.total,
        valor_sinal: valores.sinal,
        forma_pagamento: forma,
        nome_contato: nome,
        email_contato: email,
        telefone_contato: telefoneLimpo,
        observacao: observacao.trim() || null,
      })

      setComprovante(reserva)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="container reserva">
      <nav className="reserva__caminho">
        <Link to="/">Vitrine</Link>
        <span aria-hidden="true">›</span>
        <span>{livro.titulo}</span>
      </nav>

      <div className="reserva__grade">
        {/* ------------------------------------------------ COLUNA DO LIVRO */}
        <aside className="reserva__livro">
          <div className="reserva__capa">
            {livro.capa_url ? (
              <img src={livro.capa_url} alt={`Capa de ${livro.titulo}`} />
            ) : (
              <div className="reserva__capa-vazia">{livro.titulo}</div>
            )}
          </div>

          <div className="reserva__livro-texto">
            {preVenda && (
              <span className="selo selo--prevenda">Pré-venda</span>
            )}

            <h1 className="reserva__titulo">{livro.titulo}</h1>

            <p className="texto-suave">
              {[livro.autor, livro.editora, livro.ano_publicacao]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {livro.descricao && (
              <p className="reserva__sinopse">{livro.descricao}</p>
            )}

            <dl className="reserva__ficha">
              {livro.paginas && (
                <div>
                  <dt>Páginas</dt>
                  <dd>{livro.paginas}</dd>
                </div>
              )}

              {livro.isbn && (
                <div>
                  <dt>ISBN</dt>
                  <dd>{livro.isbn}</dd>
                </div>
              )}

              {livro.data_lancamento && (
                <div>
                  <dt>Lançamento</dt>
                  <dd>{formatarData(livro.data_lancamento)}</dd>
                </div>
              )}

              <div>
                <dt>Disponíveis</dt>
                <dd>{livro.quantidade_disponivel}</dd>
              </div>
            </dl>
          </div>
        </aside>

        {/* ------------------------------------------------- COLUNA DO FORM */}
        <form className="reserva__form" onSubmit={enviar}>
          {preVenda && (
            <p className="reserva__destaque">
              <strong>Faltam {diasParaLancamento(livro)} dias</strong> para o
              lançamento. Reservando agora você paga{' '}
              {formatarMoeda(preco)}
              {livro.preco_prevenda != null && (
                <> em vez de {formatarMoeda(livro.preco)}</>
              )}
              .
            </p>
          )}

          {reservasSuspensas && (
            <p className="aviso aviso--alerta" role="alert">
              As reservas estão temporariamente suspensas pela livraria.
            </p>
          )}

          {/* 1. QUANTIDADE ------------------------------------------------ */}
          <section className="bloco">
            <header className="bloco__cabecalho">
              <span className="bloco__numero">1</span>
              <h2 className="bloco__titulo">Quantos exemplares</h2>
            </header>

            <div className="contador">
              <button
                type="button"
                className="contador__botao"
                onClick={() => setQuantidade((atual) => Math.max(1, atual - 1))}
                disabled={quantidade <= 1}
                aria-label="Diminuir quantidade"
              >
                −
              </button>

              <span className="contador__valor" aria-live="polite">
                {quantidade}
              </span>

              <button
                type="button"
                className="contador__botao"
                onClick={() =>
                  setQuantidade((atual) => Math.min(maximo, atual + 1))
                }
                disabled={quantidade >= maximo}
                aria-label="Aumentar quantidade"
              >
                +
              </button>

              <span className="contador__nota">
                {maximo} no máximo por reserva
              </span>
            </div>
          </section>

          {/* 2. PAGAMENTO ------------------------------------------------- */}
          <section className="bloco">
            <header className="bloco__cabecalho">
              <span className="bloco__numero">2</span>
              <h2 className="bloco__titulo">Como você quer pagar</h2>
            </header>

            <div className="pagamento">
              {formasDisponiveis(livro).map((opcao) => {
                const simulacao = calcularValores({
                  livro,
                  quantidade,
                  forma: opcao,
                  configuracoes,
                })

                return (
                  <label
                    key={opcao}
                    className={`pagamento__opcao ${
                      forma === opcao ? 'pagamento__opcao--ativa' : ''
                    }`}
                  >
                    <input
                      type="radio"
                      name="forma"
                      value={opcao}
                      checked={forma === opcao}
                      onChange={() => setForma(opcao)}
                    />

                    <span className="pagamento__conteudo">
                      <span className="pagamento__topo">
                        <span className="pagamento__rotulo">
                          {ROTULO_PAGAMENTO[opcao]}
                        </span>

                        {opcao === 'integral' && simulacao.desconto > 0 && (
                          <span className="selo selo--disponivel">
                            −{simulacao.percentualDesconto}%
                          </span>
                        )}
                      </span>

                      <span className="pagamento__detalhe">
                        {opcao === 'integral' && (
                          <>
                            {formatarMoeda(simulacao.total)} agora
                            {simulacao.desconto > 0 && (
                              <>
                                {' '}
                                — você economiza{' '}
                                {formatarMoeda(simulacao.desconto)}
                              </>
                            )}
                          </>
                        )}

                        {opcao === 'sinal' && (
                          <>
                            {formatarMoeda(simulacao.sinal)} agora (
                            {simulacao.percentualSinal}%) e{' '}
                            {formatarMoeda(simulacao.restante)} na retirada
                          </>
                        )}

                        {opcao === 'na_retirada' && (
                          <>{formatarMoeda(simulacao.total)} no balcão, na hora</>
                        )}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>

            {preVenda && (
              <p className="campo__dica">
                Em pré-venda a livraria encomenda o exemplar antes de vendê-lo,
                por isso não há a opção de pagar só na retirada.
              </p>
            )}
          </section>

          {/* 3. DATA ------------------------------------------------------ */}
          <section className="bloco">
            <header className="bloco__cabecalho">
              <span className="bloco__numero">3</span>
              <h2 className="bloco__titulo">Quando você vem buscar</h2>
            </header>

            <p className="bloco__texto">
              {preVenda ? (
                <>
                  A retirada começa em{' '}
                  <strong>{formatarDiaEMes(janela.minimo)}</strong>, dia do
                  lançamento, e vai até{' '}
                  <strong>{formatarData(janela.maximo)}</strong>.
                </>
              ) : (
                <>
                  Escolha qualquer dia até{' '}
                  <strong>{formatarData(janela.maximo)}</strong>.
                </>
              )}{' '}
              Arraste o dedo ou o mouse pelos dias — a barrinha mostra o quanto
              o balcão já está cheio.
            </p>

            {erroAgenda && (
              <p className="aviso aviso--alerta" role="alert">
                {erroAgenda}
              </p>
            )}

            <Calendario
              ano={ano}
              mes={mes}
              onMudarMes={(novoAno, novoMes) => {
                setAno(novoAno)
                setMes(novoMes)
              }}
              selecionado={dataRetirada}
              onSelecionar={setDataRetirada}
              agenda={agenda}
              capacidade={configuracoes?.capacidade_balcao ?? 12}
              minimo={janela.minimo}
              maximo={janela.maximo}
            />

            <p className="reserva__data-escolhida" aria-live="polite">
              {dataRetirada ? (
                <>
                  Retirada marcada para{' '}
                  <strong>{formatarData(dataRetirada)}</strong>
                </>
              ) : (
                'Nenhum dia escolhido ainda.'
              )}
            </p>
          </section>

          {/* 4. CONTATO --------------------------------------------------- */}
          <section className="bloco">
            <header className="bloco__cabecalho">
              <span className="bloco__numero">4</span>
              <h2 className="bloco__titulo">Seus dados</h2>
            </header>

            <p className="bloco__texto">
              Vêm da sua conta. Para mudar nome ou e-mail, use o{' '}
              <Link to="/perfil">seu perfil</Link>.
            </p>

            <div className="reserva__contato">
              <div className="campo">
                <span className="campo__rotulo">Nome</span>
                <input className="campo__entrada" value={nome} disabled />
              </div>

              <div className="campo">
                <span className="campo__rotulo">E-mail</span>
                <input className="campo__entrada" value={email} disabled />
              </div>

              <div className="campo">
                <label className="campo__rotulo" htmlFor="telefone">
                  Telefone com DDD
                </label>

                <input
                  id="telefone"
                  className="campo__entrada"
                  value={telefone}
                  onChange={(evento) =>
                    setTelefone(formatarTelefone(evento.target.value))
                  }
                  placeholder="(48) 99999-0000"
                  inputMode="tel"
                  required
                />

                <span className="campo__dica">
                  A livraria avisa por aqui quando o exemplar chegar.
                </span>
              </div>

              <div className="campo">
                <label className="campo__rotulo" htmlFor="observacao">
                  Observação (opcional)
                </label>

                <input
                  id="observacao"
                  className="campo__entrada"
                  value={observacao}
                  onChange={(evento) => setObservacao(evento.target.value)}
                  placeholder="Ex.: é presente, pode embrulhar?"
                  maxLength={200}
                />
              </div>
            </div>
          </section>

          {/* RESUMO ------------------------------------------------------- */}
          <section className="resumo">
            <h2 className="resumo__titulo">Resumo</h2>

            <dl className="resumo__linhas">
              <div>
                <dt>
                  {quantidade} × {formatarMoeda(valores.unitario)}
                </dt>
                <dd>{formatarMoeda(valores.subtotal)}</dd>
              </div>

              {valores.desconto > 0 && (
                <div className="resumo__desconto">
                  <dt>Desconto por pagar tudo agora</dt>
                  <dd>−{formatarMoeda(valores.desconto)}</dd>
                </div>
              )}

              <div className="resumo__total">
                <dt>Total</dt>
                <dd>{formatarMoeda(valores.total)}</dd>
              </div>

              <div className="resumo__agora">
                <dt>Você paga agora</dt>
                <dd>{formatarMoeda(valores.sinal)}</dd>
              </div>

              {valores.restante > 0 && (
                <div>
                  <dt>Na retirada</dt>
                  <dd>{formatarMoeda(valores.restante)}</dd>
                </div>
              )}
            </dl>

            {erro && (
              <p className="aviso aviso--erro" role="alert">
                {erro}
              </p>
            )}

            <button
              type="submit"
              className="botao botao--primario botao--grande botao--largo"
              disabled={enviando || reservasSuspensas}
            >
              {enviando ? 'Registrando…' : 'Confirmar reserva'}
            </button>

            <p className="resumo__aviso">
              A reserva fica registrada na hora. O pagamento é conferido pela
              livraria — nenhum dado de cartão é pedido neste site.
            </p>
          </section>
        </form>
      </div>

      {livro.trecho && <Degustacao livro={livro} />}
    </main>
  )
}

/* ------------------------------------------------------------ DEGUSTAÇÃO */

/**
 * As primeiras páginas do livro.
 *
 * Vem da coluna livros.trecho, gravada na importação — não é buscada aqui.
 * Fosse buscada, a página esperaria um site de terceiro para renderizar, e
 * um trecho de amostra não vale esse risco.
 */
function Degustacao({ livro }) {
  const paragrafos = livro.trecho.split('\n\n').filter(Boolean)

  return (
    <section className="degustacao">
      <header className="degustacao__cabecalho">
        <p className="olho">Antes de decidir</p>
        <h2 className="titulo-secao">
          Leia as <span className="enfase">primeiras páginas</span>
        </h2>
      </header>

      <div className="degustacao__pagina">
        {paragrafos.map((paragrafo, indice) => (
          <p
            key={indice}
            className={indice === 0 ? 'degustacao__abertura' : undefined}
          >
            {paragrafo}
          </p>
        ))}

        {livro.fonte_trecho && (
          <p className="degustacao__fonte">
            Texto: {livro.fonte_trecho}. Trecho de amostra — a obra completa
            está no exemplar.
          </p>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ COMPROVANTE */

function Comprovante({ reserva, livro, configuracoes }) {
  const pagouTudo = reserva.forma_pagamento === 'integral'
  const semAdiantamento = reserva.forma_pagamento === 'na_retirada'

  return (
    <main className="container reserva reserva--comprovante">
      <div className="comprovante">
        <div className="comprovante__topo">
          <span className="comprovante__marca" aria-hidden="true">
            ✓
          </span>

          <h1 className="comprovante__titulo">Reserva registrada</h1>

          <p className="texto-suave">
            Guarde o código abaixo — é ele que identifica você no balcão.
          </p>
        </div>

        <p className="comprovante__codigo">{reserva.codigo}</p>

        <dl className="comprovante__dados">
          <div>
            <dt>Título</dt>
            <dd>{livro.titulo}</dd>
          </div>

          <div>
            <dt>Exemplares</dt>
            <dd>{reserva.quantidade}</dd>
          </div>

          <div>
            <dt>Retirada</dt>
            <dd>{formatarData(reserva.data_retirada)}</dd>
          </div>

          <div>
            <dt>Total</dt>
            <dd>{formatarMoeda(reserva.valor_total)}</dd>
          </div>

          <div>
            <dt>{semAdiantamento ? 'A pagar no balcão' : 'A pagar agora'}</dt>
            <dd>
              {formatarMoeda(
                semAdiantamento ? reserva.valor_total : reserva.valor_sinal,
              )}
            </dd>
          </div>

          {!pagouTudo && !semAdiantamento && (
            <div>
              <dt>Na retirada</dt>
              <dd>
                {formatarMoeda(
                  Number(reserva.valor_total) - Number(reserva.valor_sinal),
                )}
              </dd>
            </div>
          )}
        </dl>

        {!semAdiantamento && configuracoes?.chave_pix && (
          <section className="comprovante__pagamento">
            <h2 className="comprovante__subtitulo">Para confirmar</h2>

            <p>
              Faça um PIX de{' '}
              <strong>{formatarMoeda(reserva.valor_sinal)}</strong> para a chave
              abaixo e envie o comprovante para a livraria. Assim que o
              pagamento for conferido, sua reserva passa para{' '}
              <em>confirmada</em>.
            </p>

            <p className="comprovante__pix">{configuracoes.chave_pix}</p>
          </section>
        )}

        <div className="comprovante__acoes">
          {/*
            Quem combinou adiantar valor sai daqui direto para o pagamento:
            é o passo que transforma a reserva em exemplar garantido, e
            enterrá-lo atrás de "minhas reservas" só aumenta a chance de a
            pessoa esquecer e perder o livro.
          */}
          {semAdiantamento ? (
            <Link to="/minhas-reservas" className="botao botao--primario">
              Ver minhas reservas
            </Link>
          ) : (
            <Link
              to={`/pagamento/${reserva.id}`}
              className="botao botao--primario"
            >
              Pagar {formatarMoeda(reserva.valor_sinal)}
            </Link>
          )}

          <Link to="/" className="botao botao--contorno">
            Continuar navegando
          </Link>
        </div>
      </div>
    </main>
  )
}
