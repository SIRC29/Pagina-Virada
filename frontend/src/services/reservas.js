import { obterLivro } from './livros'
import { diasDoMes } from '../utils/datas'

/**
 * Reservas (tabela public.reservas).
 *
 * Os contatos ficam gravados na própria reserva, e não apenas no perfil:
 * é o registro que o livreiro consulta no balcão, e preserva o que o
 * cliente informou naquele momento, mesmo que ele mude o telefone depois.
 * A diferença é que agora esses dados vêm da conta, sem redigitação.
 */

/** Só para os protocolos do mock não se repetirem durante os testes. */
let proximoId = 1000

/** Reservas criadas durante a sessão, para a tela "Minhas reservas". */
const RESERVAS_DA_SESSAO = []

/**
 * Cria a reserva de um título.
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('reservas').insert({ ... }).select().single()
 *
 * Não enviamos 'status' nem 'usuario_id': os dois têm default no banco
 * (o usuario_id vem de auth.uid()). Mandar o dono pela tela seria confiar
 * em algo que o navegador pode alterar.
 */
export async function criarReserva(dados) {
  await new Promise((resolve) => setTimeout(resolve, 500))

  proximoId += 1

  const reserva = {
    id: proximoId,
    status: 'reservado',
    ...dados,
  }

  RESERVAS_DA_SESSAO.unshift(reserva)

  return reserva
}

/**
 * Reservas do usuário logado.
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('reservas').select('*, livros(titulo, autor)')
 *           .order('data_retirada', { ascending: false })
 *
 * Não precisamos filtrar por usuário no código: a policy de select já
 * devolve apenas as reservas de auth.uid().
 */
export async function listarMinhasReservas() {
  await new Promise((resolve) => setTimeout(resolve, 300))

  // Devolvemos o livro aninhado no mesmo formato do select com join, para a
  // tela não precisar mudar quando ligarmos no Supabase.
  return Promise.all(
    RESERVAS_DA_SESSAO.map(async (reserva) => {
      const livro = await obterLivro(reserva.livro_id)

      return {
        ...reserva,
        livros: livro
          ? { titulo: livro.titulo, autor: livro.autor }
          : { titulo: 'Título removido', autor: null },
      }
    }),
  )
}

/**
 * Cancela uma reserva do próprio usuário.
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('reservas').update({ status: 'cancelada' }).eq('id', id)
 *
 * Falta criar a policy de update de reservas para o cliente — hoje só
 * existem as de select e insert.
 */
export async function cancelarReserva(id) {
  await new Promise((resolve) => setTimeout(resolve, 300))

  const reserva = RESERVAS_DA_SESSAO.find((item) => item.id === id)

  if (reserva) reserva.status = 'cancelada'

  return reserva
}

/**
 * Quantos exemplares de um livro estão reservados em cada dia do mês.
 *
 * Devolve apenas contagens, nunca os dados de quem reservou: a policy de
 * select só entrega ao cliente as próprias reservas, e mostrar nome ou
 * telefone de outros leitores seria expor dado pessoal de terceiros.
 *
 * TODO: substituir pela função do banco (veja database/dias_ocupados.sql) —
 *   supabase.rpc('dias_ocupados', {
 *     p_livro_id: livroId, p_inicio: primeiroDia, p_fim: ultimoDia,
 *   })
 */
export async function obterOcupacao(livroId, ano, mes) {
  await new Promise((resolve) => setTimeout(resolve, 200))

  const ocupacao = {}

  diasDoMes(ano, mes).forEach((dia) => {
    const numero = Number(dia.slice(-2))
    const bruto = (numero * 7 + Number(livroId) * 11) % 17

    let reservados = 0

    if (bruto >= 15) reservados = 5
    else if (bruto >= 12) reservados = 3
    else if (bruto >= 9) reservados = 2
    else if (bruto >= 6) reservados = 1

    if (reservados > 0) ocupacao[dia] = reservados
  })

  return ocupacao
}
