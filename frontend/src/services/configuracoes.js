import { supabase } from './supabaseClient'
import { comTentativas } from './rede'

/**
 * Configurações gerais da livraria (public.configuracoes).
 *
 * A tabela guarda uma única linha, com o que a loja decide e as telas
 * obedecem:
 *
 *   reservas_ativas     — permite suspender as reservas sem mexer no código
 *   percentual_sinal    — quanto entra de sinal na pré-venda
 *   desconto_prevenda   — desconto de quem paga tudo antecipado
 *   capacidade_balcao   — quantas retiradas cabem num dia
 *   dias_para_retirada  — prazo para buscar, contado do lançamento
 *   chave_pix           — mostrada no comprovante e no rodapé
 */
export async function obterConfiguracoes() {
  return comTentativas(async () => {
    const { data, error } = await supabase
      .from('configuracoes')
      .select('*')
      .limit(1)
      .maybeSingle()

    if (error) throw error

    // Tabela vazia é problema de instalação, não de rede: não adianta
    // insistir, e o recado precisa dizer o que fazer.
    if (!data) {
      throw new Error(
        'A livraria ainda não foi configurada. Execute database/instalacao_completa.sql.',
      )
    }

    return data
  })
}
