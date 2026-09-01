import { supabase } from '../config/supabase.js'

/**
 * Registra as operações que mudam poder ou entregam mercadoria.
 *
 * Duas coisas justificam a tabela: quando um livro sai da loja no nome
 * errado, alguém precisa conseguir reconstituir o que aconteceu; e quando
 * uma conta vira administradora, precisa ficar registrado quem concedeu.
 *
 * Falha de auditoria NUNCA derruba a operação. Um erro ao gravar o registro
 * não pode impedir a entrega de um livro que já foi conferida — o certo é
 * gritar no log e seguir. Por isso este módulo engole o erro em vez de
 * propagá-lo.
 */
export async function registrar({ atorId, acao, alvo, detalhe = null }) {
  const { error } = await supabase.from('auditoria').insert({
    ator_id: atorId ?? null,
    acao,
    alvo: alvo == null ? null : String(alvo),
    detalhe,
  })

  if (error) {
    console.error('[auditoria] não foi possível registrar:', acao, error.message)
  }
}

/** Últimos registros, para a tela da equipe. */
export async function listarRecentes(limite = 30) {
  const { data, error } = await supabase
    .from('auditoria')
    .select('id, ator_id, acao, alvo, detalhe, criado_em')
    .order('criado_em', { ascending: false })
    .limit(limite)

  if (error) throw error

  return data ?? []
}
