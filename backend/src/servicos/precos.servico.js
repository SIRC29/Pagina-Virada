import { supabase } from '../config/supabase.js'
import { conflito, naoEncontrado, requisicaoInvalida } from '../utilitarios/ErroHttp.js'

/**
 * A conta do dinheiro — a que vale.
 *
 * As mesmas regras existem em `frontend/src/utils/venda.js`, e essa
 * duplicação é DELIBERADA. Lá elas servem para o cliente ver o preço
 * enquanto escolhe; aqui elas decidem o que é cobrado. O frontend precisa
 * responder a cada clique sem ida ao servidor, e o servidor não pode
 * acreditar em número vindo do navegador.
 *
 * A brecha que isto fecha era literal: `criarReserva()` mandava
 * `valor_total` calculado no navegador, e nada conferia. Um `fetch` à mão
 * comprava um livro de R$ 89 por um centavo.
 *
 * Se as regras mudarem, mudam nos dois lugares. O que não pode acontecer é
 * o servidor passar a confiar no cliente para evitar a duplicação.
 */

/** Dinheiro não sobrevive a ponto flutuante solto: arredonda em centavos. */
function arredondar(valor) {
  return Math.round(valor * 100) / 100
}

/** Data de hoje em `YYYY-MM-DD`, no fuso da livraria. */
export function hoje() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
}

/** Um título está em pré-venda enquanto a data de lançamento não chegou. */
export function emPrevenda(livro) {
  return Boolean(livro?.data_lancamento && livro.data_lancamento > hoje())
}

/** O preço que vale agora: o de pré-venda enquanto ela durar, senão o de capa. */
export function precoVigente(livro) {
  if (livro?.preco == null) return null

  if (emPrevenda(livro) && livro.preco_prevenda != null) {
    return Number(livro.preco_prevenda)
  }

  return Number(livro.preco)
}

/**
 * Formas de pagamento aceitáveis para um título.
 *
 * Em pré-venda não existe "pago na retirada": a livraria encomenda o
 * exemplar antes de vender, e sem dinheiro na mesa a desistência sai do
 * bolso dela.
 */
export function formasDisponiveis(livro) {
  return emPrevenda(livro) ? ['integral', 'sinal'] : ['integral', 'sinal', 'na_retirada']
}

/** Primeiro e último dia em que o cliente pode retirar. */
export function janelaDeRetirada(livro, configuracoes) {
  const primeiroDia =
    emPrevenda(livro) && livro.data_lancamento ? livro.data_lancamento : hoje()

  const prazo = configuracoes?.dias_para_retirada ?? 30

  const fim = new Date(`${primeiroDia}T12:00:00`)
  fim.setDate(fim.getDate() + prazo)

  return { minimo: primeiroDia, maximo: fim.toLocaleDateString('en-CA') }
}

/** Monta o resumo financeiro de uma reserva. */
export function calcularValores({ livro, quantidade, forma, configuracoes }) {
  const unitario = precoVigente(livro)

  if (unitario == null) {
    throw conflito('Este título ainda não tem preço definido.', 'sem_preco')
  }

  const percentualSinal = configuracoes?.percentual_sinal ?? 50
  const percentualDesconto = configuracoes?.desconto_prevenda ?? 0

  const subtotal = arredondar(unitario * quantidade)

  // O desconto por antecipação só vale para quem paga tudo — é o que a
  // livraria oferece em troca de receber antes.
  const desconto =
    forma === 'integral' ? arredondar((subtotal * percentualDesconto) / 100) : 0

  const total = arredondar(subtotal - desconto)

  let sinal = 0

  if (forma === 'integral') {
    sinal = total
  } else if (forma === 'sinal') {
    sinal = arredondar((total * percentualSinal) / 100)
  }

  return {
    unitario,
    subtotal,
    desconto,
    total,
    sinal,
    restante: arredondar(total - sinal),
  }
}

/**
 * Busca o livro e as configurações, e confere se o pedido faz sentido.
 *
 * Devolve os valores JÁ CALCULADOS aqui. O controller não recebe nada de
 * dinheiro do cliente — só título, quantidade, forma e data.
 */
export async function orcar({ livroId, quantidade, forma, dataRetirada }) {
  const [livro, configuracoes] = await Promise.all([
    buscarLivro(livroId),
    buscarConfiguracoes(),
  ])

  if (!configuracoes.reservas_ativas) {
    throw conflito('As reservas estão suspensas no momento.', 'reservas_suspensas')
  }

  if (!formasDisponiveis(livro).includes(forma)) {
    throw requisicaoInvalida(
      emPrevenda(livro)
        ? 'Títulos em pré-venda exigem pagamento antecipado, integral ou de sinal.'
        : 'Forma de pagamento não aceita para este título.',
      'forma_indisponivel',
    )
  }

  const janela = janelaDeRetirada(livro, configuracoes)

  if (dataRetirada < janela.minimo) {
    throw requisicaoInvalida(
      emPrevenda(livro)
        ? `Este título só chega em ${janela.minimo}. Escolha essa data ou uma posterior.`
        : 'A data de retirada não pode ser no passado.',
      'data_cedo_demais',
      { minimo: janela.minimo },
    )
  }

  if (dataRetirada > janela.maximo) {
    throw requisicaoInvalida(
      `O exemplar fica separado até ${janela.maximo}.`,
      'data_tarde_demais',
      { maximo: janela.maximo },
    )
  }

  return { livro, configuracoes, valores: calcularValores({ livro, quantidade, forma, configuracoes }) }
}

async function buscarLivro(livroId) {
  const { data, error } = await supabase
    .from('livros')
    .select('id, titulo, preco, preco_prevenda, data_lancamento, ativo, quantidade_total')
    .eq('id', livroId)
    .maybeSingle()

  if (error) throw error

  if (!data || !data.ativo) {
    throw naoEncontrado('Este título não está na vitrine.', 'livro_indisponivel')
  }

  return data
}

async function buscarConfiguracoes() {
  const { data, error } = await supabase
    .from('configuracoes')
    .select('percentual_sinal, desconto_prevenda, dias_para_retirada, reservas_ativas')
    .limit(1)
    .maybeSingle()

  if (error) throw error

  // Banco sem linha de configuração não pode impedir a livraria de vender:
  // os padrões abaixo são os mesmos do schema.
  return (
    data ?? {
      percentual_sinal: 50,
      desconto_prevenda: 10,
      dias_para_retirada: 30,
      reservas_ativas: true,
    }
  )
}
