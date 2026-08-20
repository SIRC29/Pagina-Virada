import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, supabaseConfigurado } from '../services/supabaseClient'

/**
 * Guarda a sessão do Supabase Auth e o perfil correspondente em profiles.
 *
 * Lembrando da nossa decisão de modelagem:
 *   auth.users  -> autenticação (e-mail, senha, provedor)
 *   profiles    -> dados da aplicação (nome, foto, role, tema)
 *
 * O cadastro público nunca define role: o trigger do banco cria sempre
 * como 'cliente'. Papéis de bibliotecário e administrador serão atribuídos
 * pelo painel administrativo, no backend Node.
 */

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [sessao, setSessao] = useState(null)
  const [perfil, setPerfil] = useState(null)
  const [carregando, setCarregando] = useState(true)

  // Recupera a sessão salva e passa a ouvir login/logout.
  useEffect(() => {
    if (!supabaseConfigurado) {
      setCarregando(false)
      return
    }

    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      setCarregando(false)
    })

    const { data: assinatura } = supabase.auth.onAuthStateChange(
      (_evento, novaSessao) => {
        setSessao(novaSessao)
      },
    )

    return () => assinatura.subscription.unsubscribe()
  }, [])

  // Busca o perfil sempre que o usuário logado mudar.
  useEffect(() => {
    const usuarioId = sessao?.user?.id

    if (!usuarioId) {
      setPerfil(null)
      return
    }

    let cancelado = false

    supabase
      .from('profiles')
      .select('*')
      .eq('id', usuarioId)
      .single()
      .then(({ data, error }) => {
        if (cancelado) return

        if (error) {
          console.error('Não foi possível carregar o perfil:', error.message)
          return
        }

        setPerfil(data)
      })

    return () => {
      cancelado = true
    }
  }, [sessao?.user?.id])

  async function entrarComEmail(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    })

    if (error) throw new Error(traduzirErro(error.message))
  }

  async function criarConta({ nome, email, senha }) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password: senha,
      // O trigger handle_new_user lê este metadado para preencher profiles.nome.
      options: { data: { nome } },
    })

    if (error) throw new Error(traduzirErro(error.message))

    // Sem sessão significa que o Supabase está exigindo confirmação de e-mail.
    return { precisaConfirmarEmail: !data.session }
  }

  async function entrarComGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })

    if (error) throw new Error(traduzirErro(error.message))
  }

  async function sair() {
    await supabase.auth.signOut()
    setPerfil(null)
  }

  /**
   * Atualiza o perfil do próprio usuário.
   *
   * Não passamos o id nos dados: o .eq('id', ...) é da sessão, e a policy
   * de update só aceita quando auth.uid() = id.
   */
  async function atualizarPerfil(dados) {
    const usuarioId = sessao?.user?.id

    if (!usuarioId) throw new Error('Você precisa estar logado.')

    const { data, error } = await supabase
      .from('profiles')
      .update({ ...dados, atualizado_em: new Date().toISOString() })
      .eq('id', usuarioId)
      .select()
      .single()

    if (error) throw new Error(traduzirErro(error.message))

    setPerfil(data)

    return data
  }

  const valor = {
    sessao,
    usuario: sessao?.user ?? null,
    perfil,
    carregando,
    autenticado: Boolean(sessao),
    entrarComEmail,
    criarConta,
    entrarComGoogle,
    sair,
    atualizarPerfil,
    // O envio da foto grava direto na tabela (services/avatar.js), então
    // devolve o perfil já atualizado: isto é o que o coloca na barra do topo
    // sem uma segunda ida ao banco.
    definirPerfil: setPerfil,
  }

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const contexto = useContext(AuthContext)

  if (!contexto) {
    throw new Error('useAuth precisa estar dentro de <AuthProvider>')
  }

  return contexto
}

/** As mensagens do Supabase vêm em inglês; traduzimos as mais comuns. */
function traduzirErro(mensagem) {
  const traducoes = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme seu e-mail antes de entrar.',
    'User already registered': 'Já existe uma conta com este e-mail.',
    'Password should be at least 6 characters':
      'A senha deve ter pelo menos 6 caracteres.',
    'Unable to validate email address: invalid format':
      'Digite um e-mail válido.',
  }

  return traducoes[mensagem] ?? mensagem
}
