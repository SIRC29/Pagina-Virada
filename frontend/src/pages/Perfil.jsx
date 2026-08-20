import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useTema } from '../contexts/ThemeContext'
import { enviarAvatar, removerAvatar } from '../services/avatar'
import './Perfil.css'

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

export default function Perfil() {
  const { usuario, perfil, atualizarPerfil, definirPerfil } = useAuth()
  const { tema } = useTema()

  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState(false)

  const [enviandoFoto, setEnviandoFoto] = useState(false)
  const [erroFoto, setErroFoto] = useState('')
  const campoArquivo = useRef(null)

  useEffect(() => {
    if (perfil?.nome) setNome(perfil.nome)
    if (perfil?.telefone) setTelefone(formatarTelefone(perfil.telefone))
  }, [perfil])

  async function salvar(evento) {
    evento.preventDefault()

    setErro('')
    setSalvo(false)
    setSalvando(true)

    try {
      // Guardamos só os dígitos: a máscara é da tela, não do banco. Sem isso
      // o perfil salvaria "(48) 99999-0000" e a reserva salvaria "48999990000".
      await atualizarPerfil({
        nome: nome.trim(),
        telefone: telefone.replace(/\D/g, '') || null,
      })
      setSalvo(true)
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setSalvando(false)
    }
  }

  async function escolherFoto(evento) {
    const arquivo = evento.target.files?.[0]

    if (!arquivo) return

    setErroFoto('')
    setEnviandoFoto(true)

    try {
      definirPerfil(await enviarAvatar(arquivo))
    } catch (problema) {
      setErroFoto(problema.message)
    } finally {
      setEnviandoFoto(false)

      // Zerar o campo permite reenviar o mesmo arquivo depois de um erro —
      // sem isso o navegador entende que nada mudou e não dispara o evento.
      if (campoArquivo.current) campoArquivo.current.value = ''
    }
  }

  async function tirarFoto() {
    setErroFoto('')
    setEnviandoFoto(true)

    try {
      definirPerfil(await removerAvatar())
    } catch (problema) {
      setErroFoto(problema.message)
    } finally {
      setEnviandoFoto(false)
    }
  }

  if (!perfil) {
    return <p className="perfil__estado">Carregando seu perfil…</p>
  }

  return (
    <main className="perfil">
      <h1 className="perfil__titulo">Meu perfil</h1>

      <div className="perfil__identidade">
        <div className="perfil__foto-area">
          {perfil.foto_url ? (
            <img
              className="perfil__foto"
              src={perfil.foto_url}
              alt={`Foto de ${perfil.nome}`}
            />
          ) : (
            <span className="perfil__foto perfil__foto--letra">
              {(perfil.nome ?? '?').charAt(0).toUpperCase()}
            </span>
          )}

          {/*
            O input de arquivo fica escondido dentro do label: o controle
            nativo do navegador não aceita estilo, e o label é o jeito
            acessível de trocá-lo por um botão nosso — clique e teclado
            continuam funcionando.
          */}
          <label className="perfil__trocar">
            {enviandoFoto ? 'Enviando…' : 'Trocar foto'}

            <input
              ref={campoArquivo}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={escolherFoto}
              disabled={enviandoFoto}
            />
          </label>
        </div>

        <div className="perfil__identidade-dados">
          <p className="perfil__nome">{perfil.nome}</p>
          <p className="perfil__email">{usuario?.email}</p>

          <span className="perfil__papel">{perfil.role}</span>

          <p className="perfil__foto-dica">
            JPG, PNG, WEBP ou GIF, até 2 MB.
            {perfil.foto_url && (
              <>
                {' '}
                <button
                  type="button"
                  className="perfil__remover"
                  onClick={tirarFoto}
                  disabled={enviandoFoto}
                >
                  Remover foto
                </button>
              </>
            )}
          </p>
        </div>
      </div>

      {erroFoto && (
        <p className="perfil__mensagem perfil__mensagem--erro" role="alert">
          {erroFoto}
        </p>
      )}

      <form className="perfil__formulario" onSubmit={salvar}>
        <label className="perfil__campo">
          Nome completo
          <input
            type="text"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            required
            minLength={3}
            autoComplete="name"
          />
        </label>

        <label className="perfil__campo">
          Telefone
          <input
            type="tel"
            value={telefone}
            onChange={(evento) =>
              setTelefone(formatarTelefone(evento.target.value))
            }
            placeholder="(00) 00000-0000"
            autoComplete="tel"
          />

          <span className="perfil__dica">
            Usamos para avisar sobre suas reservas no balcão.
          </span>
        </label>

        <div className="perfil__campo">
          E-mail
          <input type="email" value={usuario?.email ?? ''} disabled />

          <span className="perfil__dica">
            O e-mail vem da autenticação e não é editado por aqui.
          </span>
        </div>

        <div className="perfil__campo">
          Tema
          <p className="perfil__tema">
            Você está usando o tema <strong>{tema}</strong>. Use o botão na
            barra do topo para alternar — a escolha fica salva na sua conta.
          </p>
        </div>

        {erro && (
          <p className="perfil__mensagem perfil__mensagem--erro" role="alert">
            {erro}
          </p>
        )}

        {salvo && (
          <p className="perfil__mensagem perfil__mensagem--ok" role="status">
            Perfil atualizado.
          </p>
        )}

        <button type="submit" className="perfil__salvar" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </form>
    </main>
  )
}
