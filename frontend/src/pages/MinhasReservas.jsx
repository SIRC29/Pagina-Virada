import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Comprovante from '../components/Comprovante'
import Modal from '../components/Modal'
import { obterConfiguracoes } from '../services/configuracoes'
import { cancelarReserva, listarMinhasReservas, obterCodigo } from '../services/reservas'
import { formatarData } from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import { ROTULO_PAGAMENTO, STATUS_RESERVA, podeCancelar } from '../utils/venda'
import './MinhasReservas.css'

export default function MinhasReservas() {
  const [reservas, setReservas] = useState([])
  const [configuracoes, setConfiguracoes] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [cancelando, setCancelando] = useState(null)

  /** Qual reserva está aberta no modal (o objeto inteiro, não só o id). */
  const [aberta, setAberta] = useState(null)

  const carregar = useCallback(() => {
    setCarregando(true)

    Promise.all([listarMinhasReservas(), obterConfiguracoes()])
      .then(([lista, config]) => {
        setReservas(lista)
        setConfiguracoes(config)
        setErro('')
      })
      .catch((problema) => setErro(problema.message))
      .finally(() => setCarregando(false))
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  /** Troca só a reserva mexida — menos uma ida ao banco, e a lista não pisca. */
  function substituir(atualizada) {
    setReservas((atuais) =>
      atuais.map((reserva) => (reserva.id === atualizada.id ? atualizada : reserva)),
    )

    setAberta((atual) => (atual?.id === atualizada.id ? atualizada : atual))
  }

  async function cancelar(id) {
    if (!window.confirm('Cancelar esta reserva? O exemplar volta para a vitrine.')) {
      return
    }

    setCancelando(id)

    try {
      substituir(await cancelarReserva(id))
      setAberta(null)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setCancelando(null)
    }
  }

  return (
    <main className="container minhas">
      <header className="minhas__topo">
        <p className="olho">Suas compras antecipadas</p>
        <h1 className="titulo-pagina">Minhas reservas</h1>

        <p className="texto-suave minhas__intro">
          Toque em uma reserva para ver o comprovante, o código de retirada e
          quanto ainda falta pagar.
        </p>
      </header>

      {erro && (
        <p className="aviso aviso--erro" role="alert">
          {erro}
        </p>
      )}

      {carregando ? (
        <div className="minhas__lista">
          {Array.from({ length: 2 }, (_, indice) => (
            <div key={indice} className="carregando-bloco minhas__esqueleto" />
          ))}
        </div>
      ) : reservas.length === 0 ? (
        <section className="minhas__vazio">
          <p className="minhas__vazio-icone" aria-hidden="true">
            🔖
          </p>

          <h2 className="titulo-secao">Nenhuma reserva ainda</h2>

          <p className="texto-suave">
            Quando você garantir um título, ele aparece aqui com o código de
            retirada.
          </p>

          <Link to="/" className="botao botao--primario">
            Ver a vitrine
          </Link>
        </section>
      ) : (
        <ul className="minhas__lista">
          {reservas.map((reserva) => (
            <ItemReserva
              key={reserva.id}
              reserva={reserva}
              cancelando={cancelando === reserva.id}
              onAbrir={() => setAberta(reserva)}
              onCancelar={() => cancelar(reserva.id)}
            />
          ))}
        </ul>
      )}

      {/*
        `key` pela reserva: abrir outra remonta o modal, então o código da
        anterior não fica na tela enquanto o novo é buscado.
      */}
      <ModalReserva
        key={aberta?.id}
        reserva={aberta}
        configuracoes={configuracoes}
        cancelando={cancelando === aberta?.id}
        aoFechar={() => setAberta(null)}
        aoCancelar={() => cancelar(aberta.id)}
      />
    </main>
  )
}

/* ---------------------------------------------------------------- ITEM */

/**
 * Um cartão da lista.
 *
 * O cartão inteiro abre o comprovante, mas os botões dentro dele não podem
 * abrir junto — daí o `stopPropagation` nas ações. Sem isso, cancelar a
 * reserva abriria o modal por baixo do diálogo de confirmação.
 */
function ItemReserva({ reserva, cancelando, onAbrir, onCancelar }) {
  const status = STATUS_RESERVA[reserva.status] ?? {
    rotulo: reserva.status,
    classe: 'selo--esgotado',
    explicacao: '',
  }

  const restante =
    Number(reserva.valor_total ?? 0) - Number(reserva.valor_pago ?? 0)

  const naoInterromper = (evento) => evento.stopPropagation()

  return (
    <li className="reserva-item">
      {/*
        Um botão, e não uma div com onClick: é o que dá foco pelo teclado,
        resposta ao Enter e o anúncio certo no leitor de tela — de graça.
      */}
      <button
        type="button"
        className="reserva-item__abrir"
        onClick={onAbrir}
        aria-label={`Ver comprovante de ${reserva.livros?.titulo ?? 'reserva'}`}
      >
        <div className="reserva-item__capa">
          {reserva.livros?.capa_url ? (
            <img
              src={reserva.livros.capa_url}
              alt=""
              loading="lazy"
            />
          ) : (
            <span aria-hidden="true">📕</span>
          )}
        </div>

        <div className="reserva-item__corpo">
          <div className="reserva-item__cabecalho">
            <div>
              <h2 className="reserva-item__livro">
                {reserva.livros?.titulo ?? 'Título removido'}
              </h2>

              {reserva.livros?.autor && (
                <p className="texto-suave reserva-item__autor">
                  {reserva.livros.autor}
                </p>
              )}
            </div>

            <span className={`selo ${status.classe}`}>{status.rotulo}</span>
          </div>

          {status.explicacao && (
            <p className="reserva-item__explicacao">{status.explicacao}</p>
          )}

          <dl className="reserva-item__dados">
            <div>
              <dt>Retirada</dt>
              <dd>{formatarData(reserva.data_retirada)}</dd>
            </div>

            <div>
              <dt>Exemplares</dt>
              <dd>{reserva.quantidade ?? 1}</dd>
            </div>

            <div>
              <dt>Total</dt>
              <dd>{formatarMoeda(reserva.valor_total)}</dd>
            </div>

            <div>
              <dt>Pagamento</dt>
              <dd>{ROTULO_PAGAMENTO[reserva.forma_pagamento] ?? '—'}</dd>
            </div>

            {restante > 0 && reserva.status !== 'cancelada' && (
              <div>
                <dt>Em aberto</dt>
                <dd className="reserva-item__aberto">{formatarMoeda(restante)}</dd>
              </div>
            )}
          </dl>

          <span className="reserva-item__dica">Ver comprovante e código →</span>
        </div>
      </button>

      {/*
        Reserva sem pagamento é reserva frágil, e o cliente precisa saber
        disso antes de perder o exemplar — não depois. O aviso vem junto do
        caminho para resolver.
      */}
      {reserva.status === 'aguardando_pagamento' && (
        <div className="pendencia" onClick={naoInterromper}>
          <p className="pendencia__texto">
            <strong>Pagamento ainda não confirmado.</strong> Sua reserva não
            está garantida: se a livraria precisar do exemplar, ele pode ser
            liberado para outro leitor.
          </p>

          <Link
            to={`/pagamento/${reserva.id}`}
            className="botao botao--primario pendencia__botao"
          >
            Pagar agora
          </Link>
        </div>
      )}

      {podeCancelar(reserva) && (
        <div className="reserva-item__acoes" onClick={naoInterromper}>
          <button
            type="button"
            className="botao botao--contorno reserva-item__cancelar"
            onClick={onCancelar}
            disabled={cancelando}
          >
            {cancelando ? 'Cancelando…' : 'Cancelar reserva'}
          </button>
        </div>
      )}
    </li>
  )
}

/* --------------------------------------------------------------- MODAL */

/**
 * O comprovante de novo — o mesmo que apareceu ao reservar.
 *
 * A diferença é o dinheiro: aqui as linhas mostram **já pago** e **falta
 * pagar**, que é o que a pessoa vem procurar ao reabrir.
 *
 * O código de retirada não vem junto da lista de reservas: ele está cifrado
 * no banco e só o servidor decifra, para o dono. Por isso é buscado ao
 * abrir, e não antes — cinco reservas na tela não precisam de cinco
 * decifragens que ninguém pediu.
 */
function ModalReserva({ reserva, configuracoes, cancelando, aoFechar, aoCancelar }) {
  const [codigo, setCodigo] = useState(null)
  const [estadoCodigo, setEstadoCodigo] = useState('carregando')

  useEffect(() => {
    if (!reserva) return undefined

    let cancelado = false

    obterCodigo(reserva.id)
      .then((resultado) => {
        if (cancelado) return

        setCodigo(resultado)
        setEstadoCodigo('pronto')
      })
      .catch(() => {
        if (!cancelado) setEstadoCodigo('erro')
      })

    return () => {
      cancelado = true
    }
  }, [reserva])

  if (!reserva) return null

  const falta =
    Number(reserva.valor_total ?? 0) - Number(reserva.valor_pago ?? 0)

  const emAndamento = ['aguardando_pagamento', 'confirmada'].includes(reserva.status)

  return (
    <Modal aberto aoFechar={aoFechar} titulo="Sua reserva">
      <Comprovante
        variante="modal"
        reserva={reserva}
        configuracoes={configuracoes}
        codigo={codigo}
        estadoCodigo={estadoCodigo}
        titulo={reserva.livros?.titulo ?? 'Sua reserva'}
        subtitulo="Apresente este código no balcão. Só você o conhece — nem a equipe da livraria consegue vê-lo."
      >
        {falta > 0 && emAndamento && (
          <Link
            to={`/pagamento/${reserva.id}`}
            className="botao botao--primario"
          >
            Pagar {formatarMoeda(falta)}
          </Link>
        )}

        {podeCancelar(reserva) && (
          <button
            type="button"
            className="botao botao--contorno"
            onClick={aoCancelar}
            disabled={cancelando}
          >
            {cancelando ? 'Cancelando…' : 'Cancelar reserva'}
          </button>
        )}
      </Comprovante>
    </Modal>
  )
}
