import { supabase } from './supabaseClient'

/**
 * Configurações gerais da livraria (public.configuracoes).
 *
 * A tabela guarda uma única linha. Duas colunas mudam o comportamento da
 * tela de reserva:
 *   dias_maximos_reserva -> intervalo máximo entre retirada e devolução
 *   reservas_ativas      -> permite a livraria suspender as reservas
 */
export async function obterConfiguracoes() {
  const { data, error } = await supabase
    .from('configuracoes')
    .select('*')
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(error.message)

  if (!data) {
    throw new Error(
      'A livraria ainda não foi configurada. Execute database/carga_inicial.sql.',
    )
  }

  return data
}
