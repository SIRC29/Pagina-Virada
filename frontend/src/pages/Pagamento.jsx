import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { obterConfiguracoes } from '../services/configuracoes'
import { obterReserva, registrarPagamento } from '../services/reservas'
import { formatarData } from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import { numeroDaReserva } from '../utils/venda'
import './Pagamento.css'

/**
 * Pagamento simulado.
 *
 * IMPORTANTE: nada aqui movimenta dinheiro. Não há adquirente, não se pede
 * número de cartão, senha ou CPF, e nenhuma cobrança acontece. A tela existe
 * para o projeto ter o fluxo completo — o que fica gravado é a escolha do
 * cliente e a data.
 *
 * O QR code é de verdade no sentido de que aponta para esta mesma tela: quem
 * apontar o celular abre o pagamento no aparelho. Não é um QR de PIX, e a
 * tela diz isso.
 */

const MEIOS = [
  {
    id: 'pix',
    nome: 'PIX',
    icone: '⚡',
    detalhe: 'Cai na hora, sem taxa.',
    parcelavel: false,
  },
  {
    id: 'credito',
    nome: 'Cartão de crédito',
    icone: '💳',
    detalhe: 'À vista ou em até 2 vezes sem juros.',
    parcelavel: true,
  },
  {
    id: 'debito',
    nome: 'Cartão de débito',
    icone: '🏦',
    detalhe: 'Débito imediato em conta.',
    parcelavel: false,
  },
  {
    id: 'dinheiro',
    nome: 'Dinheiro no balcão',
    icone: '💵',
    detalhe: 'Você paga na retirada. A reserva fica pendente até lá.',
    parcelavel: false,
  },
]

export default function Pagamento() {
  const { reservaId } = useParams()
  const navegar = useNavigate()

  const [reserva, setReserva] = useState(null)
  const [configuracoes, setConfiguracoes] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')

  const [etapa, setEtapa] = useState('meio') // 'meio' | 'processando' | 'pronto'
  const [meio, setMeio] = useState('pix')
  const [parcelas, setParcelas] = useState(1)
  const [qr, setQr] = useState('')

  useEffect(() => {
    Promise.all([obterReserva(reservaId), obterConfiguracoes()])
      .then(([r, c]) => {
        setReserva(r)
        setConfiguracoes(c)
      })
      .catch((problema) => setErro(problema.message))
      .finally(() => setCarregando(false))
  }, [reservaId])

  // O QR aponta para esta própria tela: apontando o celular, a pessoa abre
  // o pagamento no aparelho e conclui por lá.
  useEffect(() => {
    QRCode.toDataURL(window.location.href, {
      width: 320,
      margin: 1,
      color: { dark: '#221c17', light: '#fffdf9' },
    })
      .then(setQr)
      .catch(() => setQr(''))
  }, [])

  /*
    Quanto se cobra agora.

    Quem já adiantou o sinal e voltou para quitar não paga o sinal de novo:
    paga o que falta. Este número é só para a pessoa ver — quem decide o
    valor cobrado é o servidor, que refaz a mesma conta antes de gravar.
    Se os dois discordarem, vale o servidor.
  */
  const valorAgora = useMemo(() => {
    if (!reserva) return 0

    const total = Number(reserva.valor_total ?? 0)
    const jaPago = Number(reserva.valor_pago ?? 0)

    if (jaPago > 0) return Math.round((total - jaPago) * 100) / 100

    // Primeira vez: 'na_retirada' não combinou adiantamento, então quem
    // resolve pagar antes paga tudo; os outros adiantam o sinal.
    return reserva.forma_pagamento === 'na_retirada'
      ? total
      : Number(reserva.valor_sinal ?? 0)
  }, [reserva])

  if (carregando) {
    return (
      <main className="container pagamento">
        <div className="carregando-bloco pagamento__esqueleto" />
      </main>
    )
  }

  if (erro || !reserva) {
    return (
      <main className="container pagamento pagamento--aviso">
        <p className="aviso aviso--erro" role="alert">
          {erro || 'Reserva não encontrada.'}
        </p>

        <Link to="/minhas-reservas" className="botao botao--contorno">
          Voltar para minhas reservas
        </Link>
      </main>
    )
  }

  /*
    Nada a cobrar.

    Antes bastava o status sair de 'aguardando_pagamento' para esta tela se
    fechar — o que barrava justamente quem pagou só o sinal e voltou para
    quitar: a reserva já estava 'confirmada'. O que encerra a cobrança é o
    saldo zerado, não o status.
  */
  const encerrada = ['retirada', 'cancelada', 'expirada'].includes(reserva.status)
  const quitada = valorAgora <= 0 || encerrada
  const escolhido = MEIOS.find((m) => m.id === meio)

  async function pagar() {
    setErro('')
    setEtapa('processando')

    try {
      // A espera é encenação — sem ela o "processando" pisca e não se lê.
      await new Promise((resolver) => setTimeout(resolver, 1600))

      if (meio === 'dinheiro') {
        // Escolher pagar no balcão não confirma nada: a reserva continua
        // pendente até o livreiro receber. É o caminho que o cliente
        // escolhe sabendo que pode perder o exemplar.
        navegar('/minhas-reservas')
        return
      }

      // Sem `valor`: o servidor calcula o que cobrar. Mandar o número daqui
      // era o buraco — bastava alterar o pedido para pagar um centavo.
      await registrarPagamento(reserva.id, { meio, parcelas })
      setEtapa('pronto')
    } catch (problema) {
      setErro(problema.message)
      setEtapa('meio')
    }
  }

  if (etapa === 'pronto') {
    return (
      <main className="container pagamento pagamento--aviso">
        <div className="recibo">
          <span className="recibo__marca" aria-hidden="true">
            ✓
          </span>

          <h1 className="recibo__titulo">Pagamento confirmado</h1>

          <p className="texto-suave">
            Sua reserva <strong>{numeroDaReserva(reserva)}</strong> está garantida. É só
            aparecer no balcão em {formatarData(reserva.data_retirada)}.
          </p>

          <dl className="recibo__linhas">
            <div>
              <dt>Pago agora</dt>
              <dd>{formatarMoeda(valorAgora)}</dd>
            </div>

            <div>
              <dt>Meio</dt>
              <dd>
                {escolhido.nome}
                {meio === 'credito' && parcelas > 1 && ` · ${parcelas}x`}
              </dd>
            </div>

            {Number(reserva.valor_total) - valorAgora > 0 && (
              <div>
                <dt>Na retirada</dt>
                <dd>
                  {formatarMoeda(Number(reserva.valor_total) - valorAgora)}
                </dd>
              </div>
            )}
          </dl>

          <p className="pagamento__simulacao">
            Simulação — nenhum valor foi realmente cobrado.
          </p>

          <div className="recibo__acoes">
            <Link to="/minhas-reservas" className="botao botao--primario">
              Ver minhas reservas
            </Link>

            <Link to="/" className="botao botao--contorno">
              Voltar à vitrine
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="container pagamento">
      <nav className="pagamento__caminho">
        <Link to="/minhas-reservas">Minhas reservas</Link>
        <span aria-hidden="true">›</span>
        <span>Pagamento</span>
      </nav>

      <div className="pagamento__grade">
        {/* ------------------------------------------------ RESUMO E QR */}
        <aside className="pagamento__resumo">
          <p className="olho">Reserva</p>
          <p className="pagamento__codigo">{numeroDaReserva(reserva)}</p>

          <h1 className="pagamento__livro">{reserva.livros?.titulo}</h1>

          <p className="texto-suave">
            {reserva.quantidade}{' '}
            {reserva.quantidade === 1 ? 'exemplar' : 'exemplares'} · retirada em{' '}
            {formatarData(reserva.data_retirada)}
          </p>

          <div className="pagamento__valor">
            <span className="pagamento__valor-rotulo">A pagar agora</span>
            <span className="pagamento__valor-numero">
              {formatarMoeda(valorAgora)}
            </span>

            {Number(reserva.valor_total) - valorAgora > 0 && (
              <span className="texto-suave">
                e {formatarMoeda(Number(reserva.valor_total) - valorAgora)} na
                retirada
              </span>
            )}
          </div>

          {qr && (
            <figure className="pagamento__qr">
              <img src={qr} alt="QR code para abrir este pagamento no celular" />

              <figcaption>
                Aponte a câmera para continuar o pagamento no celular.
              </figcaption>
            </figure>
          )}

          {configuracoes?.chave_pix && (
            <p className="pagamento__pix">
              Chave PIX da livraria: <strong>{configuracoes.chave_pix}</strong>
            </p>
          )}
        </aside>

        {/* ---------------------------------------------------- ESCOLHA */}
        <section className="pagamento__meios">
          <h2 className="titulo-secao">Como você prefere pagar?</h2>

          <p className="pagamento__simulacao">
            Esta é uma <strong>simulação</strong>. Nenhum número de cartão,
            senha ou CPF é pedido, e nenhuma cobrança acontece.
          </p>

          {quitada && (
            <p className="aviso aviso--sucesso">
              {encerrada
                ? `Esta reserva está ${reserva.status}. Não há cobrança pendente.`
                : 'Esta reserva já está totalmente paga. Não é preciso pagar de novo.'}
            </p>
          )}

          <div className="meios">
            {MEIOS.map((opcao) => (
              <label
                key={opcao.id}
                className={`meio ${meio === opcao.id ? 'meio--ativo' : ''}`}
              >
                <input
                  type="radio"
                  name="meio"
                  value={opcao.id}
                  checked={meio === opcao.id}
                  onChange={() => {
                    setMeio(opcao.id)
                    setParcelas(1)
                  }}
                  disabled={etapa === 'processando'}
                />

                <span className="meio__icone" aria-hidden="true">
                  {opcao.icone}
                </span>

                <span className="meio__texto">
                  <span className="meio__nome">{opcao.nome}</span>
                  <span className="meio__detalhe">{opcao.detalhe}</span>
                </span>
              </label>
            ))}
          </div>

          {escolhido.parcelavel && (
            <div className="parcelas">
              <span className="campo__rotulo">Parcelamento</span>

              <div className="parcelas__opcoes">
                {[1, 2].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`parcelas__botao ${parcelas === n ? 'parcelas__botao--ativo' : ''}`}
                    onClick={() => setParcelas(n)}
                    disabled={etapa === 'processando'}
                  >
                    <strong>
                      {n}x de {formatarMoeda(valorAgora / n)}
                    </strong>
                    <span>{n === 1 ? 'à vista' : 'sem juros'}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {meio === 'dinheiro' && (
            <p className="aviso aviso--alerta">
              Pagando só no balcão, sua reserva fica{' '}
              <strong>aguardando pagamento</strong> — e um exemplar pendente
              pode ser liberado para outro leitor se a livraria precisar.
            </p>
          )}

          {erro && (
            <p className="aviso aviso--erro" role="alert">
              {erro}
            </p>
          )}

          <button
            type="button"
            className="botao botao--primario botao--grande botao--largo"
            onClick={pagar}
            disabled={etapa === 'processando' || quitada}
          >
            {etapa === 'processando'
              ? 'Processando…'
              : meio === 'dinheiro'
                ? 'Deixar para pagar no balcão'
                : `Pagar ${formatarMoeda(valorAgora)}`}
          </button>

          <Link to="/minhas-reservas" className="pagamento__depois">
            Pagar depois
          </Link>
        </section>
      </div>
    </main>
  )
}
