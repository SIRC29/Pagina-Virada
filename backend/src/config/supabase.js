import { createClient } from '@supabase/supabase-js'
import ambiente from './ambiente.js'

/**
 * Cliente com a chave service_role.
 *
 * Esta chave passa POR CIMA de todo o RLS: para ela não existem policies,
 * não existe dono de linha, não existe papel. É o motivo de o backend
 * existir — as regras de dinheiro precisam ser aplicadas por alguém que o
 * navegador não controla — e é também o maior risco deste arquivo.
 *
 * Duas regras que não podem ser afrouxadas:
 *
 *   1. Este módulo nunca é importado por nada que o navegador baixe.
 *   2. Toda consulta feita com ele filtra o dono explicitamente. O RLS
 *      deixou de proteger; quem passa a proteger é o `.eq('usuario_id', …)`
 *      que você não pode esquecer de escrever.
 *
 * `persistSession: false` porque não há navegador aqui: guardar sessão em
 * disco num servidor sem sessão só criaria estado inútil entre requisições.
 */
export const supabase = createClient(
  ambiente.SUPABASE_URL,
  ambiente.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  },
)

/**
 * Traduz erro do PostgREST/Postgres em algo que a camada de cima entenda.
 *
 * Interessa principalmente o 23514 (check_violation), que é como a trava de
 * estoque do banco chega até aqui.
 */
export function ehViolacaoDeRegra(erro) {
  return erro?.code === '23514' || erro?.code === 'P0001'
}
