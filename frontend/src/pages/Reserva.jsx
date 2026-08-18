import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Calendario from '../components/Calendario'
import { useAuth } from '../contexts/AuthContext'
import { obterConfiguracoes } from '../services/configuracoes'
import { obterLivro } from '../services/livros'
import { criarReserva, obterOcupacao } from '../services/reservas'
import { formatarData, formatarDiaEMes } from '../utils/datas'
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

  const agora = new Date()
  const [ano, setAno] = useState(agora.getFullYear())
  const [mes, setMes] = useState(agora.getMonth())
  const [ocupacao, setOcupacao] = useState({})

  const [inicio, setInicio] = useState(null)
  const [fim, setFim] = useState(null)
  const [telefone, setTelefone] = useState('')
  const [observacao, setObservacao] = useState('')

  const [erro, setErro] = useState('')
  const [erroCarregamento, setErroCarregamento] = useState('')
  const [erroOcupacao, setErroOcupacao] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [comprovante, setComprovante] = useState(null)

  useEffect(() => {
    Promise.all([obterLivro(livroId), obterConfiguracoes()])
      .then(([livroEncontrado, config]) => {
        setLivro(livroEncontrado)
        setConfiguracoes(config)
      })
      .catch((problema) => setErroCarregamento(problema.message))
      .finally(() => setCarregando(false))
  }, [livroId])

  // Recarrega a ocupação a cada mês visitado no calendário.
  useEffect(() => {
    let cancelado = false

    obterOcupacao(livroId, ano, mes)
      .then((resultado) => {
        if (cancelado) return

        setOcupacao(resultado)
        setErroOcupacao('')
      })
      .catch((problema) => {
        if (!cancelado) setErroOcupacao(problema.message)
      })

    return () => {
      cancelado = true
    }
  }, [livroId, ano, mes])

  useEffect(() => {
    if (perfil?.telefone) setTelefone(formatarTelefone(perfil.telefone))
  }, [perfil])

  if (carregando) {
    return <p className="reserva__estado">Carregando…</p>
  }

  if (erroCarregamento || !livro) {
    return (
      <div className="reserva__estado">
        <p>{erroCarregamento || 'Não encontramos esse título no catálogo.'}</p>

        <Link to="/">Voltar para a vitrine</Link>
      </div>
    )
  }

  const esgotado = livro.quantidade_disponivel === 0
  const bloqueado = esgotado || !configuracoes.reservas_ativas
  const telefoneNoPerfil = Boolean(perfil?.telefone)

  function selecionar(novoInicio, novoFim) {
    setInicio(novoInicio)
    setFim(novoFim)
    setErro('')
  }

  function mudarMes(novoAno, novoMes) {
    setAno(novoAno)
    setMes(novoMes)
  }

  function validar() {
    if (!configuracoes.reservas_ativas) {
      return 'As reservas estão temporariamente suspensas.'
    }

    if (esgotado) {
      return 'Este título está sem exemplares disponíveis no momento.'
    }

    if (!inicio || !fim) {
      return 'Escolha o período no calendário abaixo.'
    }

    if (telefone.replace(/\D/g, '').length < 10) {
      return 'Informe um telefone com DDD para contato.'
    }

    return ''
  }

  async function confirmar() {
    const problema = validar()

    if (problema) {
      setErro(problema)
      return
    }

    setErro('')
    setEnviando(true)

    try {
      // Guarda o telefone no perfil para as próximas reservas não perguntarem.
      if (!telefoneNoPerfil) {
        await atualizarPerfil({ telefone })
      }

      const reserva = await criarReserva({
        livro_id: livro.id,
        nome_contato: perfil?.nome ?? '',
        email_contato: usuario?.email ?? '',
        telefone_contato: telefone,
        data_retirada: inicio,
        data_devolucao: fim,
        observacao: observacao.trim() || null,
      })

      setComprovante(reserva)
    } catch (problemaAoSalvar) {
      setErro(problemaAoSalvar.message)
    } finally {
      setEnviando(false)
    }
  }

  // ---------- comprovante ----------

  if (comprovante) {
    return (
      <main className="reserva">
        <div className="reserva__comprovante">
          <p className="reserva__selo-ok">✓ Reserva confirmada</p>

          <h1 className="reserva__titulo">Guarde este protocolo</h1>

          <p className="reserva__protocolo">
            Nº {String(comprovante.id).padStart(6, '0')}
          </p>

          <dl className="reserva__resumo">
            <div>
              <dt>Título</dt>
              <dd>{livro.titulo}</dd>
            </div>

            <div>
              <dt>Retirada</dt>
              <dd>{formatarData(comprovante.data_retirada)}</dd>
            </div>

            <div>
              <dt>Devolução</dt>
              <dd>{formatarData(comprovante.data_devolucao)}</dd>
            </div>

            <div>
              <dt>Em nome de</dt>
              <dd>{comprovante.nome_contato}</dd>
            </div>

            <div>
              <dt>Contato</dt>
              <dd>
                {comprovante.telefone_contato}
                <br />
                {comprovante.email_contato}
              </dd>
            </div>
          </dl>

          <p className="reserva__instrucao">
            O exemplar ficará separado no balcão da {configuracoes.nome_livraria}.
            Apresente este protocolo na retirada.
          </p>

          <div className="reserva__acoes-comprovante">
            <Link to="/minhas-reservas" className="reserva__enviar">
              Ver minhas reservas
            </Link>

            <Link to="/" className="reserva__secundario">
              Voltar para a vitrine
            </Link>
          </div>
        </div>
      </main>
    )
  }

  // ---------- formulário ----------

  return (
    <main className="reserva">
      <Link to="/" className="reserva__voltar">
        ← Vitrine
      </Link>

      <div className="reserva__topo">
        <aside className="reserva__livro">
          {livro.capa_url && (
            <img
              className="reserva__capa"
              src={livro.capa_url}
              alt={`Capa de ${livro.titulo}`}
            />
          )}

          <p className="reserva__livro-categoria">{livro.categorias?.nome}</p>

          <h1 className="reserva__livro-titulo">{livro.titulo}</h1>

          <p className="reserva__livro-autor">
            {[livro.autor, livro.editora].filter(Boolean).join(' · ')}
          </p>

          <p className="reserva__livro-descricao">{livro.descricao}</p>

          <p className="reserva__livro-estoque">
            {esgotado
              ? 'Sem exemplares disponíveis'
              : `${livro.quantidade_disponivel} de ${livro.quantidade_total} exemplares disponíveis`}
          </p>
        </aside>

        <section className="reserva__leitor">
          <h2 className="reserva__subtitulo">Reserva em nome de</h2>

          <dl className="reserva__dados">
            <div>
              <dt>Nome</dt>
              <dd>{perfil?.nome ?? '—'}</dd>
            </div>

            <div>
              <dt>E-mail</dt>
              <dd>{usuario?.email ?? '—'}</dd>
            </div>

            {telefoneNoPerfil && (
              <div>
                <dt>Telefone</dt>
                <dd>{formatarTelefone(perfil.telefone)}</dd>
              </div>
            )}
          </dl>

          {telefoneNoPerfil ? (
            <p className="reserva__dica">
              Dados da sua conta. <Link to="/perfil">Editar perfil</Link>
            </p>
          ) : (
            <label className="reserva__campo">
              Telefone para contato
              <input
                type="tel"
                value={telefone}
                onChange={(evento) =>
                  setTelefone(formatarTelefone(evento.target.value))
                }
                placeholder="(00) 00000-0000"
                autoComplete="tel"
                required
              />
              <span className="reserva__dica">
                Vamos guardar no seu perfil — só pedimos uma vez.
              </span>
            </label>
          )}
        </section>
      </div>

      <section className="reserva__periodo">
        <h2 className="reserva__subtitulo">Escolha o período</h2>

        <p className="reserva__intro">
          Arraste sobre os dias para marcar a retirada e a devolução. Os números
          mostram quantos exemplares já estão reservados em cada data.
        </p>

        {!configuracoes.reservas_ativas && (
          <p className="reserva__mensagem reserva__mensagem--erro">
            As reservas estão temporariamente suspensas pela livraria.
          </p>
        )}

        {erroOcupacao && (
          <p className="reserva__mensagem reserva__mensagem--erro" role="alert">
            {erroOcupacao}
          </p>
        )}

        <Calendario
          ano={ano}
          mes={mes}
          onMudarMes={mudarMes}
          ocupacao={ocupacao}
          capacidade={livro.quantidade_total}
          inicio={inicio}
          fim={fim}
          onSelecionar={selecionar}
          maxIntervalo={configuracoes.dias_maximos_reserva}
        />

        <div className="reserva__confirmacao">
          {inicio && fim ? (
            <p className="reserva__selecao">
              Retirada em <strong>{formatarDiaEMes(inicio)}</strong> e devolução
              em <strong>{formatarDiaEMes(fim)}</strong>.
            </p>
          ) : (
            <p className="reserva__selecao reserva__selecao--vazia">
              Nenhum período selecionado.
            </p>
          )}

          <label className="reserva__campo">
            Observação (opcional)
            <textarea
              value={observacao}
              onChange={(evento) => setObservacao(evento.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Ex.: retiro no fim da tarde"
            />
          </label>

          {erro && (
            <p className="reserva__mensagem reserva__mensagem--erro" role="alert">
              {erro}
            </p>
          )}

          <button
            type="button"
            className="reserva__enviar"
            onClick={confirmar}
            disabled={enviando || bloqueado}
          >
            {enviando ? 'Reservando…' : 'Confirmar reserva'}
          </button>
        </div>
      </section>
    </main>
  )
}
