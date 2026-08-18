/**
 * Configurações gerais da livraria (tabela public.configuracoes).
 *
 * A tabela guarda uma única linha, editável pelo administrador no painel.
 * Duas colunas mudam o comportamento do formulário de reserva:
 *   dias_maximos_reserva -> intervalo máximo entre retirada e devolução
 *   reservas_ativas      -> permite a livraria suspender as reservas
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('configuracoes').select('*').limit(1).single()
 */

const MOCK_CONFIGURACOES = {
  id: 1,
  nome_livraria: 'Livraria Página Virada',
  email_contato: 'contato@paginavirada.com.br',
  telefone: '(48) 3333-0000',
  endereco: 'Rua das Letras, 120 — Centro, Florianópolis/SC',
  dias_maximos_reserva: 7,
  reservas_ativas: true,
}

export async function obterConfiguracoes() {
  await new Promise((resolve) => setTimeout(resolve, 150))

  return MOCK_CONFIGURACOES
}
