import { supabase } from '../config/supabase.js'
import { conflito, naoEncontrado, requisicaoInvalida } from '../utilitarios/ErroHttp.js'
import { registrar } from './auditoria.servico.js'

/**
 * Equipe e papéis.
 *
 * Este arquivo existe por dois motivos que o navegador não consegue resolver
 * sozinho:
 *
 * 1. **O e-mail não está em `profiles`.** Ele vive em `auth.users`, tabela do
 *    Supabase Auth que nem o administrador alcança pelo RLS. Sem a Admin API
 *    (que exige service_role), a tela de equipe mostraria uma lista de nomes
 *    sem como saber qual é qual Gmail.
 *
 * 2. **`profiles.role` é intocável pelo navegador.** O banco tira o `update`
 *    da tabela, devolve só as colunas de preferência e ainda tem um gatilho
 *    recusando mudança de `role` e `ativo` vinda de `authenticated`. A
 *    promoção legítima passa por aqui, com `service_role`, depois de o
 *    middleware conferir que quem pediu é administrador.
 *
 * Cuidado ao mexer nisso: `revoke update (coluna)` NÃO protege enquanto
 * existir `update` na tabela — privilégio de coluna é aditivo. Foi assim que
 * a escalada de privilégio passou meses aberta neste projeto.
 */

export const PAPEIS = ['cliente', 'bibliotecario', 'administrador']

/**
 * Todas as contas, com e-mail e papel.
 *
 * A Admin API pagina; percorremos até o fim porque a livraria tem dezenas de
 * contas, não milhões. Se um dia forem muitas, esta é a primeira função a
 * ganhar busca no servidor em vez de lista inteira.
 */
async function contasDeAutenticacao() {
  const contas = []

  for (let pagina = 1; pagina <= 20; pagina += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page: pagina,
      perPage: 200,
    })

    if (error) throw error

    contas.push(...data.users)

    if (data.users.length < 200) break
  }

  return contas
}

export async function listar() {
  const contas = await contasDeAutenticacao()

  const { data: perfis, error: falhaPerfis } = await supabase
    .from('profiles')
    .select('id, nome, foto_url, role, ativo, criado_em')

  if (falhaPerfis) throw falhaPerfis

  const porId = new Map(perfis.map((perfil) => [perfil.id, perfil]))

  return contas
    .map((conta) => {
      const perfil = porId.get(conta.id)

      return {
        id: conta.id,
        email: conta.email ?? null,
        nome: perfil?.nome ?? conta.user_metadata?.name ?? null,
        foto_url: perfil?.foto_url ?? null,
        papel: perfil?.role ?? 'cliente',
        ativo: perfil?.ativo ?? true,
        // Quem entrou pelo Google não tem senha guardada em lugar nenhum;
        // a tela mostra isso para o administrador não procurar o que não há.
        provedor: conta.app_metadata?.provider ?? 'email',
        ultimo_acesso: conta.last_sign_in_at ?? null,
        criado_em: conta.created_at,
      }
    })
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/** Quantos administradores ativos existem agora. */
async function contarAdministradores() {
  const { count, error } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'administrador')
    .eq('ativo', true)

  if (error) throw error

  return count ?? 0
}

/**
 * Troca o papel de alguém.
 *
 * A trava importante é a última: a livraria não pode ficar sem nenhum
 * administrador. Sem ela, o único administrador se rebaixa por engano e não
 * existe mais ninguém no sistema capaz de promovê-lo de volta — a saída
 * seria abrir o SQL Editor do Supabase, que é exatamente o trabalho manual
 * que esta tela veio eliminar.
 */
export async function alterarPapel({ ator, usuarioId, papel }) {
  if (!PAPEIS.includes(papel)) {
    throw requisicaoInvalida(`Papel inválido: ${papel}.`, 'papel_invalido')
  }

  const { data: alvo, error } = await supabase
    .from('profiles')
    .select('id, nome, role')
    .eq('id', usuarioId)
    .maybeSingle()

  if (error) throw error

  if (!alvo) {
    throw naoEncontrado(
      'Esta pessoa ainda não tem conta no site. Peça que ela entre uma vez — o perfil é criado no primeiro acesso.',
      'perfil_inexistente',
    )
  }

  if (alvo.role === papel) {
    throw conflito(`Esta conta já é ${papel}.`, 'papel_repetido')
  }

  const perdendoAdministrador = alvo.role === 'administrador' && papel !== 'administrador'

  if (perdendoAdministrador && (await contarAdministradores()) <= 1) {
    throw conflito(
      'Este é o único administrador ativo. Promova outra pessoa antes de rebaixar esta conta.',
      'ultimo_administrador',
    )
  }

  const { data, error: falha } = await supabase
    .from('profiles')
    .update({ role: papel })
    .eq('id', usuarioId)
    .select('id, nome, role, ativo')
    .single()

  if (falha) throw falha

  await registrar({
    atorId: ator.id,
    acao: 'papel_alterado',
    alvo: usuarioId,
    detalhe: { de: alvo.role, para: papel, por: ator.email },
  })

  return data
}

/* ------------------------------------------------------------- CONVITES */

/**
 * Pré-autoriza um e-mail a entrar já com papel de equipe.
 *
 * Resolve um problema real de ordem: para promover alguém era preciso que a
 * pessoa se cadastrasse primeiro, o administrador esperasse, procurasse a
 * conta na lista e só então promovesse. Com o convite, o papel já está
 * esperando no primeiro acesso — quem consome é o gatilho
 * `handle_new_user`, no banco.
 *
 * Se a conta JÁ existe, criar convite seria inútil: o gatilho não roda de
 * novo para quem já entrou, e o convite ficaria pendente para sempre. Nesse
 * caso promovemos na hora e dizemos que foi isso que aconteceu — melhor que
 * deixar a pessoa descobrir depois que nada mudou.
 */
export async function convidar({ ator, email, papel }) {
  if (!PAPEIS.includes(papel)) {
    throw requisicaoInvalida(`Papel inválido: ${papel}.`, 'papel_invalido')
  }

  const alvo = email.trim().toLowerCase()

  // A conta já existe? A Admin API é o único jeito de saber: `profiles` não
  // guarda e-mail.
  const contas = await contasDeAutenticacao()
  const existente = contas.find((c) => (c.email ?? '').toLowerCase() === alvo)

  if (existente) {
    const perfil = await alterarPapel({ ator, usuarioId: existente.id, papel })

    return { promovido: true, perfil, email: alvo }
  }

  const { data, error } = await supabase
    .from('convites')
    .insert({ email: alvo, papel, criado_por: ator.id })
    .select('id, email, papel, criado_em, expira_em')
    .single()

  if (error) {
    // O índice parcial `convites_pendente_unico` é quem barra o duplicado.
    if (error.code === '23505') {
      throw conflito(
        `Já existe um convite pendente para ${alvo}.`,
        'convite_duplicado',
      )
    }

    throw error
  }

  await registrar({
    atorId: ator.id,
    acao: 'convite_criado',
    alvo: alvo,
    detalhe: { papel, por: ator.email },
  })

  return { promovido: false, convite: data, email: alvo }
}

/** Convites que ainda esperam o primeiro acesso. */
export async function listarConvites() {
  const { data, error } = await supabase
    .from('convites')
    .select('id, email, papel, criado_em, expira_em, usado_em')
    .is('usado_em', null)
    .order('criado_em', { ascending: false })

  if (error) throw error

  const agora = new Date()

  return (data ?? []).map((convite) => ({
    ...convite,
    // Expirado continua na lista, marcado: sumir em silêncio faria o
    // administrador achar que a pessoa já entrou.
    expirado: new Date(convite.expira_em) <= agora,
  }))
}

/** Cancela um convite que ainda não foi usado. */
export async function revogarConvite({ ator, id }) {
  const { data, error } = await supabase
    .from('convites')
    .delete()
    .eq('id', id)
    .is('usado_em', null)
    .select('email, papel')
    .maybeSingle()

  if (error) throw error

  if (!data) {
    throw naoEncontrado(
      'Convite não encontrado — ou já foi usado, e aí o que existe é uma conta.',
      'convite_inexistente',
    )
  }

  await registrar({
    atorId: ator.id,
    acao: 'convite_revogado',
    alvo: data.email,
    detalhe: { papel: data.papel },
  })

  return data
}

/**
 * Ativa ou suspende uma conta.
 *
 * `ativo = false` derruba a pessoa em toda a API já na próxima chamada
 * (ver middlewares/autenticar.js) e a tira de `tem_papel()` no banco, então
 * suspender um livreiro tira o acesso ao painel na hora — sem esperar o
 * token vencer.
 */
export async function definirAtivo({ ator, usuarioId, ativo }) {
  if (usuarioId === ator.id) {
    throw conflito('Você não pode desativar a própria conta.', 'auto_desativacao')
  }

  const { data: alvo, error } = await supabase
    .from('profiles')
    .select('id, role, ativo')
    .eq('id', usuarioId)
    .maybeSingle()

  if (error) throw error

  if (!alvo) throw naoEncontrado('Perfil não encontrado.', 'perfil_inexistente')

  if (!ativo && alvo.role === 'administrador' && (await contarAdministradores()) <= 1) {
    throw conflito(
      'Este é o único administrador ativo.',
      'ultimo_administrador',
    )
  }

  const { data, error: falha } = await supabase
    .from('profiles')
    .update({ ativo })
    .eq('id', usuarioId)
    .select('id, nome, role, ativo')
    .single()

  if (falha) throw falha

  await registrar({
    atorId: ator.id,
    acao: ativo ? 'conta_reativada' : 'conta_suspensa',
    alvo: usuarioId,
  })

  return data
}
