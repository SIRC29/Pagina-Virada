import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cancelarReserva, listarMinhasReservas } from '../services/reservas'
import { formatarData } from '../utils/datas'
import { formatarMoeda } from '../utils/moeda'
import { ROTULO_PAGAMENTO, STATUS_RESERVA, podeCancelar } from '../utils/venda'
import './MinhasReservas.css'

export default function MinhasReservas() {
  const [reservas, setReservas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [cancelando, setCancelando] = useState(null)

  const carregar = useCallback(() => {
    setCarregando(true)

    listarMinhasReservas()
      .then((resultado) => {
        setReservas(resultado)
        setErro('')
      })
      .catch((problema) => setErro(problema.message))
      .finally(() => setCarregando(false))
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  async function cancelar(id) {
    // Cancelar libera o exemplar para outra pessoa; vale confirmar antes.
    if (!window.confirm('Cancelar esta reserva? O exemplar volta para a vitrine.')) {
      return
    }

    setCancelando(id)

    try {
      const atualizada = await cancelarReserva(id)

      // Trocamos só a reserva afetada em vez de recarregar a lista inteira:
      // menos uma ida ao banco e a página não pisca.
      setReservas((atuais) =>
        atuais.map((reserva) => (reserva.id === id ? atualizada : reserva)),
      )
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
          Apresente o código da reserva no balcão da livraria para retirar o
          exemplar.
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
          {reservas.map((reserva) => {
            const status = STATUS_RESERVA[reserva.status] ?? {
              rotulo: reserva.status,
              classe: 'selo--esgotado',
              explicacao: '',
            }

            const restante =
              Number(reserva.valor_total ?? 0) - Number(reserva.valor_pago ?? 0)

            return (
              <li key={reserva.id} className="reserva-item">
                <div className="reserva-item__capa">
                  {reserva.livros?.capa_url ? (
                    <img
                      src={reserva.livros.capa_url}
                      alt={`Capa de ${reserva.livros.titulo}`}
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

                    <span className={`selo ${status.classe}`}>
                      {status.rotulo}
                    </span>
                  </div>

                  {status.explicacao && (
                    <p className="reserva-item__explicacao">
                      {status.explicacao}
                    </p>
                  )}

                  <dl className="reserva-item__dados">
                    <div>
                      <dt>Código</dt>
                      <dd className="reserva-item__codigo">
                        {reserva.codigo ?? `Nº ${String(reserva.id).padStart(6, '0')}`}
                      </dd>
                    </div>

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
                      <dd>
                        {ROTULO_PAGAMENTO[reserva.forma_pagamento] ?? '—'}
                      </dd>
                    </div>

                    {restante > 0 && reserva.status !== 'cancelada' && (
                      <div>
                        <dt>Em aberto</dt>
                        <dd className="reserva-item__aberto">
                          {formatarMoeda(restante)}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {reserva.observacao && (
                    <p className="reserva-item__observacao">
                      “{reserva.observacao}”
                    </p>
                  )}

                  {/*
                    Reserva sem pagamento é reserva frágil, e o cliente
                    precisa saber disso antes de perder o exemplar — não
                    depois. O aviso vem junto do caminho para resolver.
                  */}
                  {reserva.status === 'aguardando_pagamento' && (
                    <div className="pendencia">
                      <p className="pendencia__texto">
                        <strong>Pagamento ainda não confirmado.</strong> Sua
                        reserva não está garantida: se a livraria precisar do
                        exemplar, ele pode ser liberado para outro leitor.
                      </p>

                      <Link
                        to={`/pagamento/${reserva.id}`}
                        className="botao botao--primario pendencia__botao"
                      >
                        Pagar agora
                      </Link>
                    </div>
                  )}

                  <div className="reserva-item__acoes">
                    {podeCancelar(reserva) && (
                      <button
                        type="button"
                        className="botao botao--contorno reserva-item__cancelar"
                        onClick={() => cancelar(reserva.id)}
                        disabled={cancelando === reserva.id}
                      >
                        {cancelando === reserva.id
                          ? 'Cancelando…'
                          : 'Cancelar reserva'}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
