import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { supabaseConfigurado } from '../services/supabaseClient'
import './Login.css'

export default function Login() {
  const { entrarComEmail, criarConta, entrarComGoogle } = useAuth()
  const navegar = useNavigate()
  const localizacao = useLocation()

  const [modo, setModo] = useState('entrar') // 'entrar' | 'criar'
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)

  const criandoConta = modo === 'criar'

  // Se o usuário chegou aqui por uma rota protegida, voltamos para lá depois.
  const destino = localizacao.state?.de ?? '/'

  function trocarModo(novoModo) {
    setModo(novoModo)
    setErro('')
    setAviso('')
  }

  async function enviar(evento) {
    evento.preventDefault()

    setErro('')
    setAviso('')
    setEnviando(true)

    try {
      if (criandoConta) {
        const { precisaConfirmarEmail } = await criarConta({ nome, email, senha })

        if (precisaConfirmarEmail) {
          setAviso(
            'Conta criada. Confirme o e-mail que enviamos e depois faça login.',
          )
          setModo('entrar')
          setSenha('')
          return
        }
      } else {
        await entrarComEmail(email, senha)
      }

      navegar(destino, { replace: true })
    } catch (problema) {
      setErro(problema.message)
    } finally {
      setEnviando(false)
    }
  }

  async function entrarGoogle() {
    setErro('')

    try {
      // O Supabase redireciona o navegador; ao voltar, a sessão já existe.
      await entrarComGoogle()
    } catch (problema) {
      setErro(problema.message)
    }
  }

  return (
    <main className="login">
      {/* Painel decorativo: some no celular, onde o formulário é o assunto. */}
      <aside className="login__arte" aria-hidden="true">
        <div className="login__arte-conteudo">
          <p className="olho">Livraria Página Virada</p>

          <p className="login__citacao">
            Um livro reservado é um encontro marcado.
          </p>

          <p className="login__arte-nota">
            Garanta lançamentos antes de chegarem à loja e escolha o dia de
            passar no balcão.
          </p>
        </div>
      </aside>

      <div className="login__cartao">
        <Link to="/" className="login__marca">
          <span aria-hidden="true">📖</span> Página Virada
        </Link>

        <h1 className="login__titulo">
          {criandoConta ? 'Criar sua conta' : 'Entrar na sua conta'}
        </h1>

        <p className="login__intro">
          {criandoConta
            ? 'Crie uma conta para reservar títulos e retirar no balcão.'
            : 'Acesse para reservar títulos e acompanhar suas reservas.'}
        </p>

        {!supabaseConfigurado && (
          <p className="login__mensagem login__mensagem--erro">
            Supabase não configurado: copie <code>.env.example</code> para{' '}
            <code>.env</code> e preencha as credenciais.
          </p>
        )}

        <div className="login__abas" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={!criandoConta}
            className={`login__aba ${!criandoConta ? 'login__aba--ativa' : ''}`}
            onClick={() => trocarModo('entrar')}
          >
            Entrar
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={criandoConta}
            className={`login__aba ${criandoConta ? 'login__aba--ativa' : ''}`}
            onClick={() => trocarModo('criar')}
          >
            Criar conta
          </button>
        </div>

        <button
          type="button"
          className="login__google"
          onClick={entrarGoogle}
          disabled={!supabaseConfigurado}
        >
          <svg viewBox="0 0 18 18" aria-hidden="true" width="18" height="18">
            <path
              fill="#4285F4"
              d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62z"
            />
            <path
              fill="#34A853"
              d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H1.02v2.34A8.99 8.99 0 0 0 9 18z"
            />
            <path
              fill="#FBBC05"
              d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.94H1.02a9 9 0 0 0 0 8.12l2.95-2.34z"
            />
            <path
              fill="#EA4335"
              d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.9 11.43 0 9 0A8.99 8.99 0 0 0 1.02 4.94l2.95 2.34C4.68 5.16 6.66 3.58 9 3.58z"
            />
          </svg>
          Continuar com Google
        </button>

        <div className="login__divisor">
          <span>ou</span>
        </div>

        <form className="login__formulario" onSubmit={enviar}>
          {criandoConta && (
            <label className="login__campo">
              Nome completo
              <input
                type="text"
                value={nome}
                onChange={(evento) => setNome(evento.target.value)}
                autoComplete="name"
                required
                minLength={3}
                placeholder="Como devemos te chamar"
              />
            </label>
          )}

          <label className="login__campo">
            E-mail
            <input
              type="email"
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
              autoComplete="email"
              required
              placeholder="voce@email.com"
            />
          </label>

          <label className="login__campo">
            Senha
            <input
              type="password"
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
              autoComplete={criandoConta ? 'new-password' : 'current-password'}
              required
              minLength={6}
              placeholder="Mínimo de 6 caracteres"
            />
          </label>

          {erro && (
            <p className="login__mensagem login__mensagem--erro" role="alert">
              {erro}
            </p>
          )}

          {aviso && (
            <p className="login__mensagem login__mensagem--aviso" role="status">
              {aviso}
            </p>
          )}

          <button
            type="submit"
            className="login__enviar"
            disabled={enviando || !supabaseConfigurado}
          >
            {enviando
              ? 'Aguarde…'
              : criandoConta
                ? 'Criar conta'
                : 'Entrar'}
          </button>
        </form>

        <Link to="/" className="login__voltar">
          ← Voltar para a vitrine
        </Link>
      </div>
    </main>
  )
}
