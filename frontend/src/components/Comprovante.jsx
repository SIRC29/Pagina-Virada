import { formatarData } from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import { ROTULO_PAGAMENTO, STATUS_RESERVA, numeroDaReserva } from '../utils/venda'
import './Comprovante.css'

/**
 * O comprovante da reserva.
 *
 * O mesmo componente serve a dois momentos, e essa é a razão de ele existir
 * separado: logo depois de reservar, como confirmação; e sempre que a
 * pessoa reabrir a reserva em "Minhas reservas". Ver a mesma folha nas duas
 * horas é o que faz o cliente reconhecer a compra dele — duas telas
 * diferentes para a mesma informação obrigam a reaprender onde está o quê.
 *
 * O bloco de dinheiro muda conforme o que já foi pago:
 *
 *   nada pago ainda  → "A pagar agora" e "Na retirada"
 *   algo pago        → "Já pago" e "Falta pagar"
 *
 * A segunda forma é a que a pessoa procura quando volta: quanto ainda devo.
 */
export default function Comprovante({
  reserva,
  configuracoes,
  codigo,
  estadoCodigo = 'pronto',
  titulo = 'Reserva registrada',
  subtitulo = 'Guarde o código abaixo — é ele que identifica você no balcão.',
  variante,
  children,
}) {
  const livro = reserva.livros ?? {}

  const total = Number(reserva.valor_total ?? 0)
  const jaPago = Number(reserva.valor_pago ?? 0)
  const sinal = Number(reserva.valor_sinal ?? 0)
  const falta = Math.max(Math.round((total - jaPago) * 100) / 100, 0)

  const comecou = jaPago > 0
  const semAdiantamento = reserva.forma_pagamento === 'na_retirada'
  const encerrada = ['cancelada', 'expirada'].includes(reserva.status)

  const status = STATUS_RESERVA[reserva.status] ?? {
    rotulo: reserva.status,
    classe: 'selo--esgotado',
  }

  return (
    <div className={`comprovante ${variante === 'modal' ? 'comprovante--modal' : ''}`}>
      <div className="comprovante__topo">
        <span className={`selo ${status.classe}`}>{status.rotulo}</span>

        <h2 className="comprovante__titulo">{titulo}</h2>

        {subtitulo && <p className="texto-suave">{subtitulo}</p>}
      </div>

      {/*
        O código não vem junto da reserva: ele é decifrado pelo servidor e
        só para o dono. Enquanto chega, mostramos o lugar dele em vez de
        deixar a folha pular quando aparecer.
      */}
      <p
        className={`comprovante__codigo ${
          estadoCodigo !== 'pronto' ? 'comprovante__codigo--aguardando' : ''
        }`}
        aria-live="polite"
      >
        {estadoCodigo === 'carregando'
          ? '· · · ·'
          : estadoCodigo === 'erro'
            ? 'código indisponível'
            : (codigo ?? '—')}
      </p>

      {/*
        O número da reserva serve para falar com a livraria por telefone ou
        e-mail sem precisar dizer o código — que é o segredo que autoriza a
        retirada e não deve circular.
      */}
      <p className="comprovante__numero">
        Reserva {numeroDaReserva(reserva)}
      </p>

      <dl className="comprovante__dados">
        <div>
          <dt>Título</dt>
          <dd>{livro.titulo ?? 'Título removido'}</dd>
        </div>

        {livro.autor && (
          <div>
            <dt>Autor</dt>
            <dd>{livro.autor}</dd>
          </div>
        )}

        <div>
          <dt>Exemplares</dt>
          <dd>{reserva.quantidade ?? 1}</dd>
        </div>

        <div>
          <dt>Retirada</dt>
          <dd>{formatarData(reserva.data_retirada)}</dd>
        </div>

        <div>
          <dt>Combinado</dt>
          <dd>{ROTULO_PAGAMENTO[reserva.forma_pagamento] ?? '—'}</dd>
        </div>

        <div>
          <dt>Total</dt>
          <dd>{formatarMoeda(total)}</dd>
        </div>

        {comecou ? (
          <>
            <div className="comprovante__pago">
              <dt>Já pago</dt>
              <dd>{formatarMoeda(jaPago)}</dd>
            </div>

            {falta > 0 && (
              <div className="comprovante__falta">
                <dt>Falta pagar</dt>
                <dd>{formatarMoeda(falta)}</dd>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="comprovante__falta">
              <dt>{semAdiantamento ? 'A pagar no balcão' : 'A pagar agora'}</dt>
              <dd>{formatarMoeda(semAdiantamento ? total : sinal)}</dd>
            </div>

            {!semAdiantamento && total - sinal > 0 && (
              <div>
                <dt>Na retirada</dt>
                <dd>{formatarMoeda(total - sinal)}</dd>
              </div>
            )}
          </>
        )}
      </dl>

      {reserva.observacao && (
        <p className="comprovante__observacao">“{reserva.observacao}”</p>
      )}

      {/*
        A chave PIX só faz sentido enquanto ainda há o que pagar. Depois de
        quitado, deixá-la na tela é convite para pagar duas vezes.
      */}
      {falta > 0 && !encerrada && configuracoes?.chave_pix && (
        <section className="comprovante__pagamento">
          <h3 className="comprovante__subtitulo">Para quitar por PIX</h3>

          <p>
            Faça um PIX de <strong>{formatarMoeda(falta)}</strong> para a chave
            abaixo e envie o comprovante para a livraria.
          </p>

          <p className="comprovante__pix">{configuracoes.chave_pix}</p>
        </section>
      )}

      {children && <div className="comprovante__acoes">{children}</div>}
    </div>
  )
}
