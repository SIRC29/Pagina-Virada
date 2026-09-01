import { useCallback, useEffect, useMemo, useState } from 'react'
import { atualizarCapa, listarCapasExternas } from '../services/livros'
import { hospedarCapa } from '../services/capas'
import Modal from '../components/Modal'
import { useAuth } from '../contexts/AuthContext'
import {
  cancelarReserva,
  confirmarRecebimento,
  destravarEntrega,
  entregarLivro,
  listarPorPeriodo,
} from '../services/reservas'
import Equipe from './painel/Equipe'
import {
  diasDoMes,
  formatarData,
  hoje,
  nomeDoMes,
  primeiroDiaDaSemana,
} from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import { ROTULO_PAGAMENTO, STATUS_RESERVA, numeroDaReserva } from '../utils/venda'
import './Painel.css'

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

const MEIO = {
  pix: 'PIX',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro no balcão',
}

/**
 * Agenda do balcão.
 *
 * O mês inteiro vem numa consulta só e o agrupamento por dia acontece aqui,
 * na memória: trocar de dia no calendário passa a ser instantâneo, sem nova
 * ida ao banco. Com o índice em data_retirada, essa consulta é barata mesmo
 * com o acervo crescendo.
 *
 * Quem enxerga reserva de outra pessoa é decidido pelo RLS, não por esta
 * tela — a rota já exige papel de livreiro, mas a policy é a fronteira real.
 */
export default function Painel() {
  const agora = new Date()
  const { perfil } = useAuth()

  const ehAdministrador = perfil?.role === 'administrador'

  const [aba, setAba] = useState('agenda')
  const [ano, setAno] = useState(agora.getFullYear())
  const [mes, setMes] = useState(agora.getMonth())
  const [reservas, setReservas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const [diaEscolhido, setDiaEscolhido] = useState(hoje())
  const [aberta, setAberta] = useState(null)
  const [agindo, setAgindo] = useState(false)

  /** Reserva cujo código está sendo conferido no balcão. */
  const [entregando, setEntregando] = useState(null)

  const carregar = useCallback(() => {
    const dias = diasDoMes(ano, mes)

    setCarregando(true)

    listarPorPeriodo(dias[0], dias[dias.length - 1])
      .then((resultado) => {
        setReservas(resultado)
        setErro('')
      })
      .catch((problema) => setErro(problema.message))
      .finally(() => setCarregando(false))
  }, [ano, mes])

  useEffect(() => {
    carregar()
  }, [carregar])

  /** Reservas agrupadas por dia, com os totais que o topo mostra. */
  const porDia = useMemo(() => {
    const mapa = {}

    for (const reserva of reservas) {
      const dia = reserva.data_retirada

      mapa[dia] = mapa[dia] ?? {
        lista: [],
        exemplares: 0,
        total: 0,
        recebido: 0,
        pendentes: 0,
      }

      mapa[dia].lista.push(reserva)

      // Cancelada não conta como movimento do dia, mas continua na lista
      // para o livreiro entender o que aconteceu.
      if (reserva.status === 'cancelada') continue

      mapa[dia].exemplares += reserva.quantidade ?? 1
      mapa[dia].total += Number(reserva.valor_total ?? 0)
      mapa[dia].recebido += Number(reserva.valor_pago ?? 0)

      if (reserva.status === 'aguardando_pagamento') mapa[dia].pendentes += 1
    }

    return mapa
  }, [reservas])

  const doDia = porDia[diaEscolhido]
  const dias = diasDoMes(ano, mes)
  const vazios = primeiroDiaDaSemana(ano, mes)
  const hojeIso = hoje()

  function mudarMes(passo) {
    const data = new Date(ano, mes + passo, 1)

    setAno(data.getFullYear())
    setMes(data.getMonth())
    setAberta(null)
  }

  /** Aplica uma ação do balcão e troca só a reserva afetada na lista. */
  async function agir(acao) {
    setAgindo(true)
    setErro('')

    try {
      const atualizada = await acao()

      setReservas((atuais) =>
        atuais.map((r) => (r.id === atualizada.id ? atualizada : r)),
      )
      setAberta(atualizada)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setAgindo(false)
    }
  }

  return (
    <main className="container painel">
      <header className="painel__topo">
        <div>
          <p className="olho">
            {aba === 'agenda' ? 'Agenda do balcão' : 'Quem trabalha na livraria'}
          </p>
          <h1 className="titulo-pagina">
            {aba === 'agenda' ? 'Reservas' : 'Equipe'}
          </h1>
        </div>

        {aba === 'agenda' && (
          <div className="painel__mes">
            <button
              type="button"
              className="painel__seta"
              onClick={() => mudarMes(-1)}
              aria-label="Mês anterior"
            >
              ‹
            </button>

            <span className="painel__mes-nome">{nomeDoMes(ano, mes)}</span>

            <button
              type="button"
              className="painel__seta"
              onClick={() => mudarMes(1)}
              aria-label="Próximo mês"
            >
              ›
            </button>
          </div>
        )}
      </header>

      {/*
        A aba de equipe só existe para administrador. O bibliotecário atende
        o balcão; conceder poder a outras contas é decisão de quem responde
        pela livraria. E esconder não protege nada sozinho — quem manda é o
        backend, que exige o papel em cada chamada.
      */}
      {ehAdministrador && (
        <div className="painel__abas" role="tablist">
          {[
            ['agenda', 'Agenda'],
            ['equipe', 'Equipe'],
          ].map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={aba === id}
              className={`painel__aba ${aba === id ? 'painel__aba--ativa' : ''}`}
              onClick={() => setAba(id)}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}

      {aba === 'equipe' && ehAdministrador && <Equipe />}

      {erro && (
        <p className="aviso aviso--erro" role="alert">
          {erro}
        </p>
      )}

      {aba === 'agenda' && (
        <>
        <div className="painel__grade">
          {/* -------------------------------------------------- CALENDÁRIO */}
          <section className="agenda" aria-label="Calendário de retiradas">
            <div className="agenda__semana" aria-hidden="true">
              {DIAS_DA_SEMANA.map((dia) => (
                <span key={dia}>{dia}</span>
              ))}
            </div>

            <div className="agenda__grade">
              {Array.from({ length: vazios }, (_, i) => (
                <span key={`vazio-${i}`} />
              ))}

              {dias.map((dia) => {
                const info = porDia[dia]
                const numero = Number(dia.slice(8))

                return (
                  <button
                    key={dia}
                    type="button"
                    onClick={() => {
                      setDiaEscolhido(dia)
                      setAberta(null)
                    }}
                    className={[
                      'agenda__dia',
                      dia === diaEscolhido ? 'agenda__dia--escolhido' : '',
                      dia === hojeIso ? 'agenda__dia--hoje' : '',
                      info ? 'agenda__dia--tem' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={`${formatarData(dia)}: ${info ? info.lista.length : 0} reservas`}
                    aria-pressed={dia === diaEscolhido}
                  >
                    <span className="agenda__numero">{numero}</span>

                    {info && (
                      <span className="agenda__contagem">
                        {info.lista.length}
                      </span>
                    )}

                    {info?.pendentes > 0 && (
                      <span className="agenda__pendente" title="Há pendências" />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="agenda__legenda">
              <span>
                <i className="agenda__amostra agenda__amostra--tem" /> com reservas
              </span>
              <span>
                <i className="agenda__amostra agenda__amostra--pendente" /> tem
                pagamento pendente
              </span>
            </div>
          </section>

          {/* ------------------------------------------------------- DIA */}
          <section className="dia">
            <header className="dia__cabecalho">
              <div>
                <p className="olho">{formatarData(diaEscolhido)}</p>

                <h2 className="dia__contagem">
                  {carregando
                    ? '…'
                    : `${doDia?.lista.length ?? 0} ${
                        (doDia?.lista.length ?? 0) === 1 ? 'reserva' : 'reservas'
                      }`}
                </h2>
              </div>

              {doDia && (
                <dl className="dia__totais">
                  <div>
                    <dt>Exemplares</dt>
                    <dd>{doDia.exemplares}</dd>
                  </div>

                  <div>
                    <dt>Total do dia</dt>
                    <dd>{formatarMoeda(doDia.total)}</dd>
                  </div>

                  <div>
                    <dt>Já recebido</dt>
                    <dd className="dia__recebido">
                      {formatarMoeda(doDia.recebido)}
                    </dd>
                  </div>

                  <div>
                    <dt>A receber</dt>
                    <dd className="dia__aberto">
                      {formatarMoeda(doDia.total - doDia.recebido)}
                    </dd>
                  </div>
                </dl>
              )}
            </header>

            {carregando ? (
              <div className="carregando-bloco dia__esqueleto" />
            ) : !doDia ? (
              <p className="dia__vazio">
                Nenhuma retirada marcada para este dia.
              </p>
            ) : (
              <ul className="dia__lista">
                {doDia.lista.map((reserva) => {
                  const status = STATUS_RESERVA[reserva.status] ?? {
                    rotulo: reserva.status,
                    classe: 'selo--esgotado',
                  }

                  return (
                    <li key={reserva.id}>
                      <button
                        type="button"
                        className={`linha ${aberta?.id === reserva.id ? 'linha--aberta' : ''}`}
                        onClick={() =>
                          setAberta(aberta?.id === reserva.id ? null : reserva)
                        }
                        aria-expanded={aberta?.id === reserva.id}
                      >
                        {/*
                          Quem chega no balcão diz o nome, não o número.
                          Por isso o nome lidera a linha, e o número da
                          reserva vira legenda embaixo dele.

                          O que NÃO aparece aqui é o código de retirada —
                          nem poderia: ele está cifrado no banco e a chave
                          fica no servidor. É o cliente que diz o código.
                        */}
                        <span className="linha__quem">
                          <span className="linha__cliente">
                            {reserva.nome_contato ?? 'Sem nome'}
                          </span>
                          <span className="linha__numero">
                            {numeroDaReserva(reserva)}
                          </span>
                        </span>

                        <span className="linha__meio">
                          <span className="linha__livro">
                            {reserva.livros?.titulo}
                            {reserva.quantidade > 1 && ` · ${reserva.quantidade}x`}
                          </span>
                          {reserva.livros?.autor && (
                            <span className="linha__autor">
                              {reserva.livros.autor}
                            </span>
                          )}
                        </span>

                        <span className="linha__valor">
                          {formatarMoeda(reserva.valor_total)}
                          {Number(reserva.valor_pago) > 0 && (
                            <small>
                              pago {formatarMoeda(reserva.valor_pago)}
                            </small>
                          )}
                        </span>

                        <span className={`selo ${status.classe}`}>
                          {status.rotulo}
                        </span>
                      </button>

                      {aberta?.id === reserva.id && (
                        <Detalhe
                          reserva={aberta}
                          agindo={agindo}
                          onAgir={agir}
                          ehAdministrador={ehAdministrador}
                          onEntregar={() => setEntregando(aberta)}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        <MigrarCapas />
        </>
      )}

      {/*
        `key` pela reserva: trocar de cliente remonta o modal do zero, e o
        campo nasce vazio sem precisar de um efeito para limpá-lo. Sem isso,
        o código digitado para um cliente apareceria na tela do próximo.
      */}
      <ModalEntrega
        key={entregando?.id}
        reserva={entregando}
        aoFechar={() => setEntregando(null)}
        aoEntregar={(atualizada) => {
          setReservas((atuais) =>
            atuais.map((r) => (r.id === atualizada.id ? atualizada : r)),
          )
          setAberta(atualizada)
          setEntregando(null)
        }}
      />
    </main>
  )
}

/* ---------------------------------------------------------------- CAPAS */

/**
 * Traz para o Storage as capas que ainda são servidas por outro site.
 *
 * Medindo do navegador, uma capa da Open Library levou de 2,4 a mais de 10
 * segundos, enquanto a consulta que traz o catálogo inteiro leva 0,3. Os
 * títulos importados pela tela já nascem com a capa hospedada aqui; este
 * botão acerta os que entraram antes — inclusive os da carga inicial.
 *
 * A cópia é feita um por vez, de propósito: doze downloads simultâneos de
 * um servidor já lento é o caminho mais curto para ele derrubar todos.
 */
function MigrarCapas() {
  const [pendentes, setPendentes] = useState(null)
  const [rodando, setRodando] = useState(false)
  const [feitos, setFeitos] = useState(0)
  const [recado, setRecado] = useState('')

  const conferir = useCallback(() => {
    listarCapasExternas()
      .then(setPendentes)
      .catch((problema) => setRecado(problema.message))
  }, [])

  useEffect(() => {
    conferir()
  }, [conferir])

  async function migrar() {
    setRodando(true)
    setFeitos(0)
    setRecado('')

    let trocadas = 0

    for (const livro of pendentes) {
      try {
        const nova = await hospedarCapa(livro.capa_url, livro.titulo)

        // hospedarCapa devolve a URL original quando não consegue copiar;
        // gravar de novo o mesmo endereço seria escrita à toa.
        if (nova && nova !== livro.capa_url) {
          await atualizarCapa(livro.id, nova)
          trocadas += 1
        }
      } catch (problema) {
        console.warn(`Capa de ${livro.titulo}:`, problema.message)
      } finally {
        setFeitos((n) => n + 1)
      }
    }

    setRodando(false)
    setRecado(
      trocadas === 0
        ? 'Nenhuma capa pôde ser copiada. Confira se database/instalacao_completa.sql foi executado.'
        : `${trocadas} ${trocadas === 1 ? 'capa trazida' : 'capas trazidas'} para o Storage. Recarregue a vitrine para sentir a diferença.`,
    )

    conferir()
  }

  if (pendentes === null) return null

  return (
    <section className="capas">
      <div className="capas__texto">
        <h2 className="capas__titulo">Capas</h2>

        <p className="texto-suave">
          {pendentes.length === 0
            ? 'Todas as capas já são servidas pela livraria. É isso que mantém a vitrine rápida.'
            : `${pendentes.length} ${pendentes.length === 1 ? 'capa vem' : 'capas vêm'} de outro site e deixam a vitrine lenta. Traga para cá.`}
        </p>

        {recado && <p className="campo__dica">{recado}</p>}
      </div>

      {pendentes.length > 0 && (
        <button
          type="button"
          className="botao botao--contorno"
          onClick={migrar}
          disabled={rodando}
        >
          {rodando
            ? `Copiando ${feitos}/${pendentes.length}…`
            : `Trazer ${pendentes.length} para cá`}
        </button>
      )}
    </section>
  )
}

/* --------------------------------------------------------------- DETALHE */

function Detalhe({ reserva, agindo, onAgir, ehAdministrador, onEntregar }) {
  const restante =
    Number(reserva.valor_total ?? 0) - Number(reserva.valor_pago ?? 0)

  // Cliente que se atrasou continua podendo retirar: a partir do dia, não
  // só no dia.
  const chegouODia = reserva.data_retirada <= hoje()
  const travada = (reserva.tentativas_entrega ?? 0) >= 10

  // O que decide se a entrega abre é o saldo, não o status.
  const emAberto = restante > 0
  const naoPagouNada = Number(reserva.valor_pago ?? 0) <= 0
  const encerrada = ['retirada', 'cancelada', 'expirada'].includes(reserva.status)

  return (
    <div className="detalhe">
      <dl className="detalhe__dados">
        <div>
          <dt>Cliente</dt>
          <dd>{reserva.nome_contato}</dd>
        </div>

        <div>
          <dt>E-mail</dt>
          <dd>
            <a href={`mailto:${reserva.email_contato}`}>
              {reserva.email_contato}
            </a>
          </dd>
        </div>

        <div>
          <dt>Telefone</dt>
          <dd>
            <a href={`tel:${reserva.telefone_contato}`}>
              {reserva.telefone_contato}
            </a>
          </dd>
        </div>

        <div>
          <dt>Título</dt>
          <dd>{reserva.livros?.titulo}</dd>
        </div>

        <div>
          <dt>Exemplares</dt>
          <dd>{reserva.quantidade}</dd>
        </div>

        <div>
          <dt>Unitário</dt>
          <dd>{formatarMoeda(reserva.preco_unitario)}</dd>
        </div>

        <div>
          <dt>Total</dt>
          <dd>{formatarMoeda(reserva.valor_total)}</dd>
        </div>

        <div>
          <dt>Combinado</dt>
          <dd>{ROTULO_PAGAMENTO[reserva.forma_pagamento] ?? '—'}</dd>
        </div>

        <div>
          <dt>Pago</dt>
          <dd>
            {formatarMoeda(reserva.valor_pago)}
            {reserva.meio_pagamento && (
              <>
                {' '}
                · {MEIO[reserva.meio_pagamento] ?? reserva.meio_pagamento}
                {reserva.parcelas > 1 && ` ${reserva.parcelas}x`}
              </>
            )}
          </dd>
        </div>

        <div>
          <dt>Em aberto</dt>
          <dd className={restante > 0 ? 'dia__aberto' : undefined}>
            {formatarMoeda(restante)}
          </dd>
        </div>

        {reserva.observacao && (
          <div className="detalhe__largo">
            <dt>Observação</dt>
            <dd>“{reserva.observacao}”</dd>
          </div>
        )}
      </dl>

      <div className="detalhe__acoes">
        {/*
          Livro não sai da loja meio pago.

          "Confirmada" garante o exemplar, não quer dizer quitada: quem
          adiantou só o sinal fica exatamente nesse estado. Por isso o que
          libera a entrega é o SALDO, não o status — e o aviso abaixo diz
          qual dos dois casos é, para o livreiro saber o que cobrar.
        */}
        {emAberto && !encerrada && (
          <p className="aviso aviso--alerta detalhe__pendencia">
            <strong>
              {naoPagouNada ? 'Pagamento pendente.' : 'Pagamento parcial.'}
            </strong>{' '}
            {naoPagouNada
              ? `Esta reserva ainda não recebeu nada dos ${formatarMoeda(reserva.valor_total)}.`
              : `Faltam ${formatarMoeda(restante)} dos ${formatarMoeda(reserva.valor_total)}.`}{' '}
            Receba antes de entregar o livro.
          </p>
        )}

        {emAberto && !encerrada && (
          <button
            type="button"
            className="botao botao--primario"
            disabled={agindo}
            onClick={() => onAgir(() => confirmarRecebimento(reserva.id))}
          >
            Recebi {formatarMoeda(restante)} no balcão
          </button>
        )}

        {/*
          A entrega só abre a partir do dia marcado. Antes disso o exemplar
          pode nem ter chegado à loja — é uma pré-venda.
        */}
        {!encerrada &&
          (chegouODia ? (
            <button
              type="button"
              className="botao botao--primario"
              disabled={agindo || travada || emAberto}
              onClick={onEntregar}
              title={
                emAberto
                  ? 'Receba o pagamento antes de entregar.'
                  : travada
                    ? 'Reserva travada por excesso de tentativas.'
                    : undefined
              }
            >
              Livro entregue
            </button>
          ) : (
            <p className="detalhe__final">
              Retirada marcada para {formatarData(reserva.data_retirada)}.
            </p>
          ))}

        {travada && (
          <p className="aviso aviso--erro detalhe__travada">
            Esta reserva travou depois de {reserva.tentativas_entrega}{' '}
            tentativas com código errado.
            {ehAdministrador
              ? ' Confirme a identidade do cliente antes de destravar.'
              : ' Chame um administrador para destravar.'}
          </p>
        )}

        {travada && ehAdministrador && (
          <button
            type="button"
            className="botao botao--contorno"
            disabled={agindo}
            onClick={() => onAgir(() => destravarEntrega(reserva.id))}
          >
            Destravar entrega
          </button>
        )}

        {['aguardando_pagamento', 'confirmada'].includes(reserva.status) && (
          <button
            type="button"
            className="botao botao--contorno detalhe__cancelar"
            disabled={agindo}
            onClick={() => {
              if (window.confirm('Cancelar esta reserva?')) {
                onAgir(() => cancelarReserva(reserva.id))
              }
            }}
          >
            Cancelar reserva
          </button>
        )}

        {reserva.status === 'retirada' && (
          <p className="detalhe__final">
            Livro entregue
            {reserva.entregue_em
              ? ` em ${formatarData(reserva.entregue_em.slice(0, 10))}`
              : ''}
            .
          </p>
        )}
      </div>
    </div>
  )
}

/* -------------------------------------------------------- MODAL DE ENTREGA */

/**
 * Confere o código antes de o livro sair da loja.
 *
 * A pergunta que este modal responde é: como o livreiro tem certeza de que
 * quem está no balcão é mesmo quem comprou? Não pelo nome — qualquer um
 * sabe o nome de outra pessoa —, mas pelo código que só o cliente tem.
 *
 * Por isso o livreiro NÃO consegue consultá-lo: no banco existem apenas a
 * cifra e o hash, e a chave que decifra vive no servidor. Quem digita é o
 * cliente, no aparelho do balcão.
 *
 * O erro é contado. Cinco em quinze minutos param por tempo; dez travam a
 * reserva até um administrador liberar.
 */
function ModalEntrega({ reserva, aoFechar, aoEntregar }) {
  const [codigo, setCodigo] = useState('')
  const [erro, setErro] = useState('')
  const [restantes, setRestantes] = useState(null)
  const [enviando, setEnviando] = useState(false)

  if (!reserva) return null

  async function confirmar(evento) {
    evento.preventDefault()

    setEnviando(true)
    setErro('')

    try {
      aoEntregar(await entregarLivro(reserva.id, codigo))
    } catch (problema) {
      setErro(problema.message)
      setRestantes(problema.extras?.tentativas_restantes ?? null)
      setCodigo('')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Conferir código de retirada" largura="440px">
      <form className="entrega" onSubmit={confirmar}>
        <header className="entrega__topo">
          <p className="olho">Entrega no balcão</p>
          <h2 className="entrega__titulo">{reserva.livros?.titulo}</h2>

          <p className="texto-suave">
            {reserva.nome_contato} · {reserva.quantidade}{' '}
            {reserva.quantidade === 1 ? 'exemplar' : 'exemplares'} ·{' '}
            {numeroDaReserva(reserva)}
          </p>
        </header>

        <p className="entrega__instrucao">
          Peça ao cliente para <strong>ditar ou digitar</strong> o código que
          está em “Minhas reservas”. Você não tem como consultá-lo — é essa a
          garantia de que o exemplar sai com a pessoa certa.
        </p>

        <label className="campo entrega__campo">
          <span className="campo__rotulo">Código de retirada</span>

          <input
            className="campo__entrada entrega__entrada"
            value={codigo}
            onChange={(evento) => setCodigo(evento.target.value)}
            placeholder="PV-0000-0000"
            autoComplete="off"
            spellCheck="false"
            maxLength={20}
            required
          />
        </label>

        {erro && (
          <p className="aviso aviso--erro" role="alert">
            {erro}
            {restantes != null && restantes > 0 && (
              <>
                {' '}
                Restam {restantes} tentativa{restantes === 1 ? '' : 's'} antes
                de a reserva travar.
              </>
            )}
          </p>
        )}

        <div className="entrega__acoes">
          <button
            type="submit"
            className="botao botao--primario"
            disabled={enviando || codigo.trim().length < 4}
          >
            {enviando ? 'Conferindo…' : 'Confirmar entrega'}
          </button>

          <button type="button" className="botao botao--contorno" onClick={aoFechar}>
            Cancelar
          </button>
        </div>
      </form>
    </Modal>
  )
}
