import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cancelarReserva, listarMinhasReservas } from '../services/reservas'
import { formatarData, hoje } from '../utils/datas'
import './MinhasReservas.css'

const ROTULOS_DE_STATUS = {
  reservado: 'Reservado',
  retirado: 'Retirado',
  devolvido: 'Devolvido',
  cancelada: 'Cancelada',
}

export default function MinhasReservas() {
  const [reservas, setReservas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [cancelando, setCancelando] = useState(null)

  useEffect(() => {
    carregar()
  }, [])

  function carregar() {
    setCarregando(true)

    listarMinhasReservas().then((resultado) => {
      setReservas(resultado)
      setCarregando(false)
    })
  }

  async function cancelar(id) {
    setCancelando(id)

    try {
      await cancelarReserva(id)
      carregar()
    } finally {
      setCancelando(null)
    }
  }

  if (carregando) {
    return <p className="minhas__estado">Carregando suas reservas…</p>
  }

  return (
    <main className="minhas">
      <h1 className="minhas__titulo">Minhas reservas</h1>

      <p className="minhas__intro">
        Apresente o número do protocolo no balcão da livraria para retirar o
        exemplar.
      </p>

      {reservas.length === 0 ? (
        <div className="minhas__vazio">
          <p>Você ainda não tem reservas.</p>

          <Link to="/" className="minhas__botao">
            Ver a vitrine
          </Link>
        </div>
      ) : (
        <ul className="minhas__lista">
          {reservas.map((reserva) => {
            const cancelavel =
              reserva.status === 'reservado' && reserva.data_retirada >= hoje()

            return (
              <li key={reserva.id} className="minhas__item">
                <div className="minhas__cabecalho">
                  <div>
                    <h2 className="minhas__livro">{reserva.livros.titulo}</h2>

                    {reserva.livros.autor && (
                      <p className="minhas__autor">{reserva.livros.autor}</p>
                    )}
                  </div>

                  <span
                    className={`minhas__status minhas__status--${reserva.status}`}
                  >
                    {ROTULOS_DE_STATUS[reserva.status] ?? reserva.status}
                  </span>
                </div>

                <dl className="minhas__dados">
                  <div>
                    <dt>Protocolo</dt>
                    <dd>Nº {String(reserva.id).padStart(6, '0')}</dd>
                  </div>

                  <div>
                    <dt>Retirada</dt>
                    <dd>{formatarData(reserva.data_retirada)}</dd>
                  </div>

                  <div>
                    <dt>Devolução</dt>
                    <dd>{formatarData(reserva.data_devolucao)}</dd>
                  </div>
                </dl>

                {reserva.observacao && (
                  <p className="minhas__observacao">{reserva.observacao}</p>
                )}

                {cancelavel && (
                  <button
                    type="button"
                    className="minhas__cancelar"
                    onClick={() => cancelar(reserva.id)}
                    disabled={cancelando === reserva.id}
                  >
                    {cancelando === reserva.id
                      ? 'Cancelando…'
                      : 'Cancelar reserva'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
