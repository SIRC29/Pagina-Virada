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

/** Uma reserva específica — usada pela tela de pagamento. */
export async function obterReserva(id) {
  const { data, error } = await supabase
    .from('reservas')
    .select(CAMPOS)
    .eq('id', id)
    .maybeSingle()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/**
 * Grava o pagamento simulado.
 *
 * Este projeto não movimenta dinheiro: não há adquirente, não se pede
 * número de cartão e nada é cobrado. O que a tela faz é registrar a escolha
 * do cliente e dar a reserva por confirmada.
 *
 * Num sistema real, quem escreveria valor_pago seria o retorno do provedor
 * de pagamento — nunca o navegador de quem está comprando.
 */
export async function registrarPagamento(id, { meio, parcelas = 1, valor }) {
  const { data, error } = await supabase
    .from('reservas')
    .update({
      status: 'confirmada',
      meio_pagamento: meio,
      parcelas: meio === 'credito' ? parcelas : 1,
      valor_pago: valor,
      pago_em: new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/* ------------------------------------------------------ PAINEL DO LIVREIRO */

/**
 * Todas as reservas com retirada marcada no período.
 *
 * Não filtramos por usuario_id de propósito: aqui o RLS é que decide. Para
 * um cliente, a policy devolve só as dele; para bibliotecário e
 * administrador, devolve todas. A mesma consulta serve aos dois, e a
 * fronteira continua sendo o banco.
 */
export async function listarPorPeriodo(inicio, fim) {
  const { data, error } = await supabase
    .from('reservas')
    .select(CAMPOS)
    .gte('data_retirada', inicio)
    .lte('data_retirada', fim)
    .order('data_retirada')
    .order('criado_em')

  if (error) throw new Error(traduzir(error.message))

  return data
}

/** O livreiro muda o estado da reserva no balcão. */
export async function mudarStatus(id, status) {
  const { data, error } = await supabase
    .from('reservas')
    .update({ status, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/** O livreiro confirma que o dinheiro entrou no balcão. */
export async function confirmarRecebimento(id, valor) {
  const { data, error } = await supabase
    .from('reservas')
    .update({
      status: 'confirmada',
      valor_pago: valor,
      pago_em: new Date().toISOString(),
      atualizado_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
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
