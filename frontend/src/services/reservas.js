import { buscar, enviar } from './api'
import { supabase } from './supabaseClient'

/**
 * Reservas de pré-venda (public.reservas).
 *
 * Uma reserva aqui é uma compra antecipada: o cliente separa o exemplar,
 * paga o total ou um sinal, retira no balcão na data que escolheu e fica
 * com o livro. Não há devolução.
 *
 * LEITURA vem direto do Supabase, onde o RLS entrega ao cliente as reservas
 * dele e ao livreiro todas — é o que o RLS faz bem, e sem salto extra.
 *
 * ESCRITA passa toda pelo backend. O banco não aceita mais insert nem
 * update vindos do navegador, e o motivo está registrado na seção 5 de
 * database/instalacao_completa.sql: enquanto aceitava, esta tela gravava
 * `valor_pago` sozinha, e um pedido montado à mão pagava qualquer livro
 * por um centavo.
 */

/**
 * Colunas que a tela precisa.
 *
 * Lista explícita, e não `*`, porque `codigo_cifrado` e `codigo_hash` são
 * proibidos para `authenticated` no banco — com `*` o PostgREST tentaria
 * lê-los e a consulta inteira voltaria erro de permissão.
 */
const CAMPOS = `
  id, livro_id, usuario_id, data_retirada, quantidade,
  nome_contato, email_contato, telefone_contato,
  preco_unitario, valor_total, valor_sinal, valor_pago,
  forma_pagamento, meio_pagamento, parcelas, pago_em,
  status, observacao, tentativas_entrega, entregue_em,
  criado_em, atualizado_em,
  livros(titulo, autor, capa_url, data_lancamento)
`

/** Descobre o usuário da sessão; as leituras abaixo dependem dele. */
async function usuarioAtual() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) throw new Error('Você precisa estar logado.')

  return user
}

/* --------------------------------------------------------------- ESCRITA */

/**
 * Registra a reserva.
 *
 * Só se manda o que o cliente tem direito de escolher: título, quantidade,
 * data, forma e contato. Preço, total e sinal são recalculados no servidor
 * a partir de `livros.preco` — o que este arquivo mandasse de dinheiro
 * seria ignorado.
 *
 * Devolve `{ reserva, codigo }`. O código vem em texto claro **uma vez**,
 * aqui: depois disto só o próprio dono consegue pedi-lo de volta, e nem o
 * livreiro tem como consultá-lo.
 */
export async function criarReserva(dados) {
  return enviar('/api/reservas', {
    livro_id: dados.livro_id,
    quantidade: dados.quantidade,
    data_retirada: dados.data_retirada,
    forma_pagamento: dados.forma_pagamento,
    nome_contato: dados.nome_contato,
    email_contato: dados.email_contato,
    telefone_contato: dados.telefone_contato,
    observacao: dados.observacao || null,
  })
}

/** O código de retirada, decifrado — só o dono consegue. */
export async function obterCodigo(id) {
  const { codigo } = await buscar(`/api/reservas/${id}/codigo`)

  return codigo
}

/**
 * Grava o pagamento simulado.
 *
 * Quanto se cobra é decidido pelo servidor: da primeira vez, o sinal
 * combinado; depois, exatamente o que falta. Por isso não se manda valor.
 *
 * Devolve `{ reserva, cobrado, restante }`.
 */
export async function registrarPagamento(id, { meio, parcelas = 1 }) {
  return enviar(`/api/reservas/${id}/pagamento`, { meio, parcelas })
}

/**
 * Cancela uma reserva.
 *
 * O gatilho de estoque devolve o exemplar à vitrine sozinho: ninguém mexe
 * em `quantidade_disponivel` daqui.
 */
export async function cancelarReserva(id, motivo = null) {
  const { reserva } = await enviar(`/api/reservas/${id}/cancelamento`, { motivo })

  return reserva
}

/* ----------------------------------------------------- BALCÃO (livreiro) */

/**
 * O livreiro confirma que o dinheiro entrou em espécie.
 *
 * Serve tanto para quem não pagou nada quanto para quem adiantou o sinal e
 * veio quitar no balcão: o servidor recebe sempre o saldo, não o total.
 */
export async function confirmarRecebimento(id) {
  const { reserva } = await enviar(`/api/reservas/${id}/recebimento`)

  return reserva
}

/**
 * Entrega o livro, conferindo o código que o cliente dita no balcão.
 *
 * O livreiro não conhece esse código — o banco guarda apenas a cifra e o
 * hash, e a chave vive no servidor. É a trava contra alguém da equipe
 * liberar um exemplar no nome errado.
 *
 * Erro de código volta como 422 com `extras.tentativas_restantes`.
 */
export async function entregarLivro(id, codigo) {
  const { reserva } = await enviar(`/api/reservas/${id}/entrega`, { codigo })

  return reserva
}

/** Destrava a entrega depois das dez tentativas. Só administrador. */
export async function destravarEntrega(id) {
  const { reserva } = await enviar(`/api/reservas/${id}/destravar`)

  return reserva
}

/* --------------------------------------------------------------- LEITURA */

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
 * Quantas retiradas já estão marcadas para cada dia do período.
 *
 * Vem da função retiradas_por_dia (database/instalacao_completa.sql), e não
 * de um select direto: a policy de reservas só entrega ao cliente as
 * próprias reservas, e mostrar nome ou telefone de outros leitores seria
 * expor dado pessoal de terceiros. A função devolve apenas contagens.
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

/** Traduz os erros de leitura que o cliente pode realmente encontrar. */
function traduzir(mensagem) {
  if (mensagem.includes('Could not find the function')) {
    return 'O banco ainda não tem a função retiradas_por_dia. Execute database/instalacao_completa.sql.'
  }

  if (mensagem.includes('permission denied for column')) {
    return 'Este banco está numa versão diferente da do site. Execute database/instalacao_completa.sql.'
  }

  const bancoAntigo =
    (mensagem.includes('column') && mensagem.includes('does not exist')) ||
    mensagem.includes('in the schema cache')

  if (bancoAntigo) {
    return 'O banco está numa versão anterior. Execute database/instalacao_completa.sql no SQL Editor do Supabase.'
  }

  return mensagem
}
