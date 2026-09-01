import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { formatarData } from '../../utils/datas'
import {
  PAPEIS,
  ROTULO_PAPEL,
  alterarPapel,
  convidar,
  definirAtivo,
  listarConvites,
  listarUsuarios,
  revogarConvite,
} from '../../services/equipe'
import './Equipe.css'

/**
 * Quem é o quê na livraria.
 *
 * Antes, promover alguém a administrador exigia abrir o SQL Editor do
 * Supabase e rodar um `update` à mão — o que só quem montou o sistema sabia
 * fazer. Esta tela substitui aquilo.
 *
 * O e-mail de cada conta vem do backend, não do banco direto: e-mail vive em
 * `auth.users`, que o RLS não alcança nem para administrador. E a troca de
 * papel também passa por lá, porque `profiles.role` tem `revoke update` para
 * o navegador — a mesma trava que impede um cliente de se promover sozinho.
 */

const ORDEM_PAPEL = { administrador: 0, bibliotecario: 1, cliente: 2 }

export default function Equipe() {
  const { usuario } = useAuth()

  const [contas, setContas] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [busca, setBusca] = useState('')
  const [mexendo, setMexendo] = useState(null)

  const [convites, setConvites] = useState([])

  const carregar = useCallback(() => {
    setCarregando(true)

    Promise.all([listarUsuarios(), listarConvites()])
      .then(([lista, pendentes]) => {
        setContas(lista)
        setConvites(pendentes)
        setErro('')
      })
      .catch((problema) => setErro(problema.message))
      .finally(() => setCarregando(false))
  }, [])

  useEffect(() => {
    carregar()
  }, [carregar])

  /*
    Equipe primeiro, clientes depois — e dentro de cada grupo, por nome.
    Numa lista que cresce com cada cadastro, quem trabalha na livraria seria
    empurrado para o fim se a ordem fosse só alfabética.
  */
  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase()

    return contas
      .filter(
        (conta) =>
          !termo ||
          conta.email?.toLowerCase().includes(termo) ||
          conta.nome?.toLowerCase().includes(termo),
      )
      .sort(
        (a, b) =>
          ORDEM_PAPEL[a.papel] - ORDEM_PAPEL[b.papel] ||
          (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'),
      )
  }, [contas, busca])

  const equipe = contas.filter((conta) => conta.papel !== 'cliente')

  function aplicar(id, mudanca) {
    setContas((atuais) =>
      atuais.map((conta) => (conta.id === id ? { ...conta, ...mudanca } : conta)),
    )
  }

  async function trocarPapel(conta, papel) {
    if (papel === conta.papel) return

    const confirmacao =
      papel === 'administrador'
        ? `Tornar ${conta.email} administrador? Ele poderá promover e rebaixar outras contas, inclusive a sua.`
        : `Mudar ${conta.email} para ${ROTULO_PAPEL[papel].toLowerCase()}?`

    if (!window.confirm(confirmacao)) return

    setMexendo(conta.id)
    setErro('')
    setAviso('')

    try {
      const perfil = await alterarPapel(conta.id, papel)

      aplicar(conta.id, { papel: perfil.role })
      setAviso(`${conta.nome ?? conta.email} agora é ${ROTULO_PAPEL[perfil.role]}.`)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setMexendo(null)
    }
  }

  async function trocarAtivo(conta) {
    const suspendendo = conta.ativo

    if (
      suspendendo &&
      !window.confirm(
        `Suspender ${conta.email}? A pessoa perde o acesso na próxima ação.`,
      )
    ) {
      return
    }

    setMexendo(conta.id)
    setErro('')
    setAviso('')

    try {
      const perfil = await definirAtivo(conta.id, !conta.ativo)

      aplicar(conta.id, { ativo: perfil.ativo })
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setMexendo(null)
    }
  }

  return (
    <section className="equipe">
      <div className="equipe__resumo">
        <p className="texto-suave">
          {equipe.length} pessoa{equipe.length === 1 ? '' : 's'} na equipe ·{' '}
          {contas.length} conta{contas.length === 1 ? '' : 's'} no total
        </p>

        <label className="equipe__busca">
          <input
            type="search"
            className="campo__entrada"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar por nome ou e-mail"
            aria-label="Buscar conta"
          />
        </label>
      </div>

      <Convite
        convites={convites}
        aoMudar={(novos) => setConvites(novos)}
        aoRecarregar={carregar}
        aoAvisar={setAviso}
        aoFalhar={setErro}
      />

      {erro && (
        <p className="aviso aviso--erro" role="alert">
          {erro}
        </p>
      )}

      {aviso && (
        <p className="aviso aviso--sucesso" role="status">
          {aviso}
        </p>
      )}

      {carregando ? (
        <div className="carregando-bloco equipe__esqueleto" />
      ) : visiveis.length === 0 ? (
        <p className="texto-suave equipe__vazio">
          Nenhuma conta encontrada para “{busca}”.
        </p>
      ) : (
        <ul className="equipe__lista">
          {visiveis.map((conta) => {
            const euMesmo = conta.id === usuario?.id
            const ocupado = mexendo === conta.id

            return (
              <li
                key={conta.id}
                className={`equipe__conta ${conta.ativo ? '' : 'equipe__conta--suspensa'}`}
              >
                <div className="equipe__pessoa">
                  <div className="equipe__foto" aria-hidden="true">
                    {conta.foto_url ? (
                      <img src={conta.foto_url} alt="" loading="lazy" />
                    ) : (
                      (conta.nome ?? conta.email ?? '?').charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="equipe__identidade">
                    <p className="equipe__nome">
                      {conta.nome ?? '(sem nome)'}
                      {euMesmo && <span className="equipe__voce">você</span>}
                    </p>

                    <p className="equipe__email">{conta.email ?? '—'}</p>

                    <p className="equipe__meta">
                      entra por {conta.provedor === 'google' ? 'Google' : 'e-mail'}
                      {!conta.ativo && ' · suspensa'}
                    </p>
                  </div>
                </div>

                <div className="equipe__acoes">
                  <label className="equipe__papel">
                    <span className="sr-apenas">
                      Papel de {conta.nome ?? conta.email}
                    </span>

                    <select
                      className="campo__entrada"
                      value={conta.papel}
                      disabled={ocupado}
                      onChange={(evento) => trocarPapel(conta, evento.target.value)}
                    >
                      {PAPEIS.map(({ valor, rotulo }) => (
                        <option key={valor} value={valor}>
                          {rotulo}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/*
                    Ninguém suspende a própria conta: seria trancar a chave
                    do lado de dentro. O backend recusa igual — este
                    `disabled` só evita a viagem.
                  */}
                  <button
                    type="button"
                    className="botao botao--contorno equipe__suspender"
                    disabled={ocupado || euMesmo}
                    onClick={() => trocarAtivo(conta)}
                  >
                    {conta.ativo ? 'Suspender' : 'Reativar'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* -------------------------------------------------------------- CONVITE */

/**
 * Pré-autoriza um e-mail a entrar já com papel de equipe.
 *
 * Antes disto, promover alguém tinha uma ordem chata e obrigatória: a
 * pessoa se cadastra → o administrador espera → procura a conta na lista →
 * promove. Aqui o papel fica esperando, e é aplicado no instante em que a
 * conta nasce, por um gatilho no banco.
 *
 * Dois desfechos, e a tela conta qual foi:
 *
 *   conta ainda não existe → convite pendente, some quando ela entrar
 *   conta já existe        → promovida na hora (o gatilho não roda de novo
 *                            para quem já entrou, então um convite ficaria
 *                            pendente para sempre)
 */
function Convite({ convites, aoMudar, aoRecarregar, aoAvisar, aoFalhar }) {
  const [email, setEmail] = useState('')
  const [papel, setPapel] = useState('administrador')
  const [enviando, setEnviando] = useState(false)

  async function enviar(evento) {
    evento.preventDefault()

    setEnviando(true)
    aoFalhar('')
    aoAvisar('')

    try {
      const resultado = await convidar(email.trim(), papel)

      if (resultado.promovido) {
        aoAvisar(
          `${resultado.email} já tinha conta e virou ${ROTULO_PAPEL[papel].toLowerCase()} agora.`,
        )
        aoRecarregar()
      } else {
        aoAvisar(
          `Convite criado. ${resultado.email} entra como ${ROTULO_PAPEL[papel].toLowerCase()} no primeiro acesso.`,
        )
        aoMudar([{ ...resultado.convite, expirado: false }, ...convites])
      }

      setEmail('')
    } catch (problema) {
      aoFalhar(problema.message)
    } finally {
      setEnviando(false)
    }
  }

  async function revogar(convite) {
    if (!window.confirm(`Cancelar o convite de ${convite.email}?`)) return

    try {
      await revogarConvite(convite.id)
      aoMudar(convites.filter((c) => c.id !== convite.id))
      aoAvisar(`Convite de ${convite.email} cancelado.`)
    } catch (problema) {
      aoFalhar(problema.message)
    }
  }

  return (
    <section className="convite">
      <h2 className="convite__titulo">Convidar por e-mail</h2>

      <p className="convite__explicacao">
        O papel fica reservado para esse endereço. Quando a pessoa entrar pela
        primeira vez — por senha ou pelo Google — ela já chega com ele.
      </p>

      <form className="convite__forma" onSubmit={enviar}>
        <label className="convite__campo">
          <span className="sr-apenas">E-mail a convidar</span>

          <input
            type="email"
            className="campo__entrada"
            value={email}
            onChange={(evento) => setEmail(evento.target.value)}
            placeholder="pessoa@gmail.com"
            autoComplete="off"
            required
          />
        </label>

        <label className="convite__papel">
          <span className="sr-apenas">Papel do convidado</span>

          <select
            className="campo__entrada"
            value={papel}
            onChange={(evento) => setPapel(evento.target.value)}
          >
            {PAPEIS.map(({ valor, rotulo }) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="botao botao--primario"
          disabled={enviando || !email.trim()}
        >
          {enviando ? 'Convidando…' : 'Convidar'}
        </button>
      </form>

      {/*
        Convidar um e-mail é entregar poder a quem controla aquela caixa.
        Vale dizer isso na tela, não só na documentação.
      */}
      <p className="convite__cuidado">
        Confira o endereço antes: quem tiver acesso a essa caixa de e-mail
        entra com o papel escolhido.
      </p>

      {convites.length > 0 && (
        <ul className="convite__lista">
          {convites.map((convite) => (
            <li
              key={convite.id}
              className={`convite__item ${convite.expirado ? 'convite__item--expirado' : ''}`}
            >
              <span className="convite__email">{convite.email}</span>

              <span className="convite__selo">{ROTULO_PAPEL[convite.papel]}</span>

              <span className="convite__prazo">
                {convite.expirado
                  ? 'expirado'
                  : `vale até ${formatarData(convite.expira_em.slice(0, 10))}`}
              </span>

              <button
                type="button"
                className="botao botao--contorno convite__cancelar"
                onClick={() => revogar(convite)}
              >
                Cancelar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
