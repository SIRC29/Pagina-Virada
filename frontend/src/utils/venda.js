import { diferencaEmDias, hoje, somarDias } from './datas'

/**
 * As regras de venda em um lugar só.
 *
 * A vitrine, o formulário de reserva e a tela de acompanhamento precisam
 * concordar sobre preço, desconto e sinal. Se cada uma fizesse a própria
 * conta, o cliente veria um valor no card e outro no resumo — então tudo
 * que decide dinheiro mora aqui.
 *
 * A conta final que vale é sempre a do banco: estas funções servem para
 * mostrar ao cliente o que ele vai pagar, não para autorizar nada.
 */

/** Dinheiro não sobrevive a ponto flutuante solto: arredonda em centavos. */
function arredondar(valor) {
  return Math.round(valor * 100) / 100
}

/** Um título está em pré-venda enquanto a data de lançamento não chegou. */
export function emPrevenda(livro) {
  return Boolean(livro?.data_lancamento && livro.data_lancamento > hoje())
}

/** Quantos dias faltam para o lançamento (0 se já lançou). */
export function diasParaLancamento(livro) {
  if (!emPrevenda(livro)) return 0

  return diferencaEmDias(hoje(), livro.data_lancamento)
}

/** O preço que vale agora: o de pré-venda enquanto ela durar, senão o de capa. */
export function precoVigente(livro) {
  if (livro?.preco == null) return null

  if (emPrevenda(livro) && livro.preco_prevenda != null) {
    return Number(livro.preco_prevenda)
  }

  return Number(livro.preco)
}

/** Quanto o cliente economiza pelo preço de pré-venda (0 quando não há promoção). */
export function economiaDePrevenda(livro) {
  const vigente = precoVigente(livro)

  if (vigente == null || livro.preco == null) return 0

  return arredondar(Number(livro.preco) - vigente)
}

/**
 * Formas de pagamento que fazem sentido para um título.
 *
 * Em pré-venda não existe "pago na retirada": a livraria encomenda o
 * exemplar antes de vender, e sem nenhum dinheiro na mesa a desistência
 * sai do bolso dela. Quem quiser pagar só no balcão compra pronta-entrega.
 */
export function formasDisponiveis(livro) {
  return emPrevenda(livro)
    ? ['integral', 'sinal']
    : ['integral', 'sinal', 'na_retirada']
}

export const ROTULO_PAGAMENTO = {
  integral: 'Pagar tudo agora',
  sinal: 'Pagar um sinal agora',
  na_retirada: 'Pagar na retirada',
}

/**
 * Monta o resumo financeiro de uma reserva.
 *
 * O desconto de pagamento antecipado só vale para quem paga o total —
 * é o que a livraria oferece em troca de receber antes.
 */
export function calcularValores({
  livro,
  quantidade = 1,
  forma = 'sinal',
  configuracoes,
}) {
  const unitario = precoVigente(livro)

  if (unitario == null) {
    return { unitario: null, subtotal: 0, desconto: 0, total: 0, sinal: 0, restante: 0 }
  }

  const percentualSinal = configuracoes?.percentual_sinal ?? 50
  const percentualDesconto = configuracoes?.desconto_prevenda ?? 0

  const subtotal = arredondar(unitario * quantidade)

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
    percentualSinal,
    percentualDesconto,
  }
}

/**
 * Primeiro e último dia em que o cliente pode retirar.
 *
 * Antes do lançamento não há exemplar no balcão, então a janela começa no
 * dia do lançamento — ou hoje, para o que já está na loja. O fim existe
 * para que o exemplar separado não fique parado na prateleira para sempre.
 */
export function janelaDeRetirada(livro, configuracoes) {
  const primeiroDia =
    emPrevenda(livro) && livro.data_lancamento ? livro.data_lancamento : hoje()

  const prazo = configuracoes?.dias_para_retirada ?? 30

  return {
    minimo: primeiroDia,
    maximo: somarDias(primeiroDia, prazo),
    prazo,
  }
}

/** Como cada status aparece para o cliente. */
export const STATUS_RESERVA = {
  aguardando_pagamento: {
    rotulo: 'Aguardando pagamento',
    classe: 'selo--alerta',
    explicacao:
      'Assim que a livraria confirmar o pagamento, seu exemplar fica separado.',
  },
  confirmada: {
    rotulo: 'Confirmada',
    classe: 'selo--disponivel',
    explicacao: 'Exemplar separado no seu nome. É só aparecer na data escolhida.',
  },
  retirada: {
    rotulo: 'Retirada',
    classe: 'selo--disponivel',
    explicacao: 'Livro entregue. Boa leitura.',
  },
  cancelada: {
    rotulo: 'Cancelada',
    classe: 'selo--esgotado',
    explicacao: 'Esta reserva foi cancelada.',
  },
  expirada: {
    rotulo: 'Expirada',
    classe: 'selo--erro',
    explicacao: 'O prazo de retirada passou. Fale com a livraria.',
  },
}

/** O cliente só cancela enquanto o livro não saiu da loja. */
export function podeCancelar(reserva) {
  return ['aguardando_pagamento', 'confirmada'].includes(reserva.status)
}

/**
 * Número visível da reserva.
 *
 * NÃO é o código de retirada. O código virou segredo do cliente — nem o
 * livreiro o conhece —, e ainda assim as duas partes precisam de um jeito
 * de apontar para a mesma reserva ao telefone ou no balcão. Este número
 * serve para isso: identifica sem autorizar nada.
 */
export function numeroDaReserva(reserva) {
  return `Nº ${String(reserva?.id ?? 0).padStart(6, '0')}`
}
