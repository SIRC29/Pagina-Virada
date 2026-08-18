import { supabase } from './supabaseClient'
import { diasDoMes } from '../utils/datas'

/**
 * Reservas (public.reservas).
 *
 * Os contatos ficam gravados na própria reserva, e não apenas no perfil:
 * é o registro que o livreiro consulta no balcão, e preserva o que o
 * cliente informou naquele momento, mesmo que ele mude o telefone depois.
 */

/** Descobre o usuário da sessão; as três operações abaixo dependem dele. */
async function usuarioAtual() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) throw new Error('Você precisa estar logado.')

  return user
}

/**
 * Cria a reserva de um título.
 *
 * Enviamos usuario_id da sessão, mas quem garante que ele é legítimo é a
 * policy de insert: ela exige auth.uid() = usuario_id, então um navegador
 * adulterado não consegue reservar em nome de outra pessoa.
 *
 * Não enviamos status: a coluna tem default no banco.
 */
export async function criarReserva(dados) {
  const usuario = await usuarioAtual()

  const { data, error } = await supabase
    .from('reservas')
    .insert({ ...dados, usuario_id: usuario.id })
    .select()
    .single()

  if (error) {
    throw new Error(
      error.message.includes('row-level security')
        ? 'Não foi possível registrar a reserva nesta conta.'
        : error.message,
    )
  }

  return data
}

/**
 * Reservas do usuário logado.
 *
 * O filtro por usuario_id é necessário mesmo com o RLS: a policy dos
 * livreiros libera a leitura de todas as reservas, e nesta tela queremos
 * apenas as da pessoa — inclusive quando ela for bibliotecária.
 */
export async function listarMinhasReservas() {
  const usuario = await usuarioAtual()

  const { data, error } = await supabase
    .from('reservas')
    .select('*, livros(titulo, autor)')
    .eq('usuario_id', usuario.id)
    .order('data_retirada', { ascending: false })

  if (error) throw new Error(error.message)

  return data
}

/** Cancela uma reserva do próprio usuário. */
export async function cancelarReserva(id) {
  const { data, error } = await supabase
    .from('reservas')
    .update({ status: 'cancelada', atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()

  if (error) throw new Error(error.message)

  return data
}

/**
 * Quantos exemplares de um livro estão reservados em cada dia do mês.
 *
 * Vem da função dias_ocupados (database/dias_ocupados.sql), e não de um
 * select direto: a policy de reservas só entrega ao cliente as próprias
 * reservas, e mostrar nome ou telefone de outros leitores seria expor dado
 * pessoal de terceiros. A função devolve apenas contagens por data.
 */
export async function obterOcupacao(livroId, ano, mes) {
  const dias = diasDoMes(ano, mes)

  const { data, error } = await supabase.rpc('dias_ocupados', {
    p_livro_id: Number(livroId),
    p_inicio: dias[0],
    p_fim: dias[dias.length - 1],
  })

  if (error) {
    throw new Error(
      error.message.includes('Could not find the function')
        ? 'A função dias_ocupados não existe no banco. Execute database/dias_ocupados.sql.'
        : error.message,
    )
  }

  const ocupacao = {}

  data.forEach((linha) => {
    if (linha.reservados > 0) ocupacao[linha.dia] = linha.reservados
  })

  return ocupacao
}
