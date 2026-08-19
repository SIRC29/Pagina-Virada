import { supabase } from './supabaseClient'

/**
 * Reservas de pré-venda (public.reservas).
 *
 * Uma reserva aqui é uma compra antecipada: o cliente separa o exemplar,
 * paga o total ou um sinal, retira no balcão na data que escolheu e fica
 * com o livro. Não há devolução.
 *
 * Os contatos ficam gravados na própria reserva, e não apenas no perfil:
 * é o registro que o livreiro consulta no balcão, e preserva o que o
 * cliente informou naquele momento, mesmo que ele mude o telefone depois.
 */

/** O que a tela precisa saber do livro junto de cada reserva. */
const CAMPOS = '*, livros(titulo, autor, capa_url, data_lancamento)'

/** Descobre o usuário da sessão; as operações abaixo dependem dele. */
async function usuarioAtual() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) throw new Error('Você precisa estar logado.')

  return user
}

/**
 * Registra a reserva de um título.
 *
 * Enviamos usuario_id da sessão, mas quem garante que ele é legítimo é a
 * policy de insert: ela exige auth.uid() = usuario_id, então um navegador
 * adulterado não consegue reservar em nome de outra pessoa.
 *
 * Não enviamos status nem código: os dois vêm do banco. O código, em
 * especial, é o número que identifica o cliente no balcão — gerá-lo aqui
 * abriria espaço para colisão e para falsificação.
 */
export async function criarReserva(dados) {
  const usuario = await usuarioAtual()

  const { data, error } = await supabase
    .from('reservas')
    .insert({ ...dados, usuario_id: usuario.id })
    .select(CAMPOS)
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/**
 * Reservas do usuário logado, da mais recente para a mais antiga.
 *
 * O filtro por usuario_id é necessário mesmo com o RLS: a policy dos
 * livreiros libera a leitura de todas as reservas, e nesta tela queremos
 * apenas as da pessoa — inclusive quando ela for livreira.
 */
export async function listarMinhasReservas() {
  const usuario = await usuarioAtual()

  const { data, error } = await supabase
    .from('reservas')
    .select(CAMPOS)
    .eq('usuario_id', usuario.id)
    .order('criado_em', { ascending: false })

  if (error) throw new Error(traduzir(error.message))

  return data
}

/**
 * Cancela uma reserva do próprio usuário.
 *
 * O gatilho de estoque devolve o exemplar à vitrine sozinho: não mexemos
 * em quantidade_disponivel daqui.
 */
export async function cancelarReserva(id) {
  const { data, error } = await supabase
    .from('reservas')
    .update({ status: 'cancelada', atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/**
 * Quantas retiradas já estão marcadas para cada dia do período.
 *
 * Vem da função retiradas_por_dia (database/migracao_prevenda.sql), e não
 * de um select direto: a policy de reservas só entrega ao cliente as
 * próprias reservas, e mostrar nome ou telefone de outros leitores seria
 * expor dado pessoal de terceiros. A função devolve apenas contagens.
 *
 * Sem livroId, a contagem é do balcão inteiro — que é o que enche a agenda
 * de um dia, independentemente do título que cada pessoa vem buscar.
 */
export async function obterAgenda(inicio, fim, livroId = null) {
  const { data, error } = await supabase.rpc('retiradas_por_dia', {
    p_inicio: inicio,
    p_fim: fim,
    p_livro_id: livroId ? Number(livroId) : null,
  })

  if (error) throw new Error(traduzir(error.message))

  const agenda = {}

  data.forEach((linha) => {
    if (linha.agendadas > 0) agenda[linha.dia] = linha.agendadas
  })

  return agenda
}

/** Traduz os erros que o cliente pode realmente encontrar. */
function traduzir(mensagem) {
  if (mensagem.includes('Could not find the function')) {
    return 'O banco ainda não tem a função retiradas_por_dia. Execute database/migracao_prevenda.sql.'
  }

  if (mensagem.includes('row-level security')) {
    return 'Não foi possível registrar a reserva nesta conta.'
  }

  if (mensagem.includes('reservas_status_check')) {
    return 'Este status de reserva não é aceito pelo banco. Execute database/migracao_prevenda.sql.'
  }

  if (mensagem.includes('reservas_quantidade_check')) {
    return 'A quantidade precisa ficar entre 1 e 10 exemplares.'
  }

  // Enquanto migracao_prevenda.sql não roda, o banco continua no formato de
  // empréstimo: faltam as colunas de venda e data_devolucao ainda é
  // obrigatória. Os dois casos viram a mesma orientação.
  const bancoAntigo =
    (mensagem.includes('column') && mensagem.includes('does not exist')) ||
    mensagem.includes('in the schema cache') ||
    mensagem.includes('data_devolucao')

  if (bancoAntigo) {
    return 'O banco ainda está no formato antigo de empréstimo. Execute database/migracao_prevenda.sql no SQL Editor do Supabase.'
  }

  return mensagem
}
