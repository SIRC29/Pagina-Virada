import { ehViolacaoDeRegra, supabase } from '../config/supabase.js'
import {
  conflito,
  naoEncontrado,
  naoProcessavel,
  semPermissao,
} from '../utilitarios/ErroHttp.js'
import { cifrar, conferir, decifrar, digerir } from '../utilitarios/criptografia.js'
import { formatarCodigo, gerarCodigo } from '../utilitarios/codigo.js'
import { hoje, orcar } from './precos.servico.js'
import { registrar } from './auditoria.servico.js'

/**
 * Tudo que escreve em `reservas`.
 *
 * O banco não aceita mais escrita vinda do navegador (ver a seção 5 de
 * database/instalacao_completa.sql). Este arquivo é o único caminho — e por
 * isso carrega as regras que antes ninguém aplicava: o preço vem do
 * catálogo, o status obedece a uma ordem, e o código de retirada não é
 * conhecido nem por quem entrega o livro.
 */

/**
 * O que o cliente pode ver de uma reserva.
 *
 * Repare no que NÃO está aqui: `codigo_cifrado` e `codigo_hash`. Eles nunca
 * saem deste servidor — o código em texto claro é devolvido só pelas duas
 * funções que têm motivo para isso.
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

/** Depois disto a reserva trava e só a livraria destrava, na mão. */
const TENTATIVAS_ATE_TRAVAR = 10

/** Status que ainda seguram um exemplar na prateleira. */
const VIVAS = ['aguardando_pagamento', 'confirmada']

/* ------------------------------------------------------------- LEITURA */

/** Busca a reserva com os campos internos que o serviço precisa. */
async function buscarInterna(id) {
  const { data, error } = await supabase
    .from('reservas')
    .select(`${CAMPOS}, codigo_cifrado, codigo_hash`)
    .eq('id', id)
    .maybeSingle()

  if (error) throw error

  if (!data) throw naoEncontrado('Reserva não encontrada.', 'reserva_inexistente')

  return data
}

/**
 * Exige que quem pede seja o dono.
 *
 * Com a service_role o RLS não protege mais nada — este teste é o que
 * ficou no lugar dele. Livreiro não entra por aqui de propósito: ver a
 * reserva no painel é uma coisa, agir sobre o dinheiro de alguém é outra.
 */
function exigirDono(reserva, usuario) {
  if (reserva.usuario_id !== usuario.id) {
    throw semPermissao('Esta reserva não é sua.', 'nao_e_dono')
  }
}

function ehEquipe(usuario) {
  return ['bibliotecario', 'administrador'].includes(usuario.papel)
}

/* -------------------------------------------------------------- CRIAR */

/**
 * Registra a reserva.
 *
 * Nada de dinheiro vem do cliente: `orcar()` recalcula tudo a partir de
 * `livros.preco` e de `configuracoes`. O que o navegador manda é o que ele
 * tem direito de escolher — título, quantidade, forma e data.
 *
 * O código nasce aqui, aleatório, e vai para o banco já cifrado. Este é o
 * único momento, junto de `obterCodigo`, em que ele existe em texto claro.
 */
export async function criar({ usuario, dados }) {
  const { livro, valores } = await orcar({
    livroId: dados.livro_id,
    quantidade: dados.quantidade,
    forma: dados.forma_pagamento,
    dataRetirada: dados.data_retirada,
  })

  const codigo = gerarCodigo()

  const { data, error } = await supabase
    .from('reservas')
    .insert({
      livro_id: livro.id,
      usuario_id: usuario.id,
      quantidade: dados.quantidade,
      data_retirada: dados.data_retirada,

      nome_contato: dados.nome_contato,
      email_contato: dados.email_contato,
      telefone_contato: dados.telefone_contato,
      observacao: dados.observacao ?? null,

      preco_unitario: valores.unitario,
      valor_total: valores.total,
      valor_sinal: valores.sinal,
      forma_pagamento: dados.forma_pagamento,

      codigo_cifrado: cifrar(codigo),
      codigo_hash: digerir(codigo),

      status: 'aguardando_pagamento',
    })
    .select(CAMPOS)
    .single()

  if (error) {
    // A trava de estoque do banco chega até aqui como check_violation.
    if (ehViolacaoDeRegra(error)) {
      throw conflito(
        'Não há exemplares suficientes para esta reserva.',
        'sem_estoque',
      )
    }

    throw error
  }

  // Devolvido UMA vez, junto do comprovante. Depois, só por obterCodigo.
  return { reserva: data, codigo }
}

/* ------------------------------------------------------------- CÓDIGO */

/**
 * Devolve o código em texto claro — só para o dono.
 *
 * É o que permite ao cliente reabrir "Minhas reservas" meses depois e ainda
 * ter o código. Guardar só o hash seria mais seguro no papel e péssimo na
 * prática: perder o comprovante significaria perder a compra.
 */
export async function obterCodigo({ usuario, id }) {
  const reserva = await buscarInterna(id)

  exigirDono(reserva, usuario)

  if (!reserva.codigo_cifrado) {
    throw naoEncontrado(
      'Esta reserva é anterior ao código seguro. Fale com a livraria.',
      'sem_codigo',
    )
  }

  return { codigo: formatarCodigo(decifrar(reserva.codigo_cifrado)) }
}

/* ---------------------------------------------------------- PAGAMENTO */

/**
 * Registra o pagamento simulado.
 *
 * Quanto se paga é decidido AQUI, não pelo cliente:
 *
 *   primeira vez  → o sinal combinado (ou o total, se ele escolheu integral)
 *   depois        → exatamente o que falta
 *
 * Era este o buraco mais grave do sistema. A tela de pagamento gravava
 * `valor_pago` direto no banco, e a policy deixava. Um PATCH à mão pagava
 * qualquer livro por um centavo.
 */
export async function pagar({ usuario, id, meio, parcelas }) {
  const reserva = await buscarInterna(id)

  exigirDono(reserva, usuario)

  if (!VIVAS.includes(reserva.status)) {
    throw conflito(
      reserva.status === 'retirada'
        ? 'Este livro já foi retirado.'
        : 'Esta reserva não está mais ativa.',
      'reserva_encerrada',
    )
  }

  const total = Number(reserva.valor_total ?? 0)
  const jaPago = Number(reserva.valor_pago ?? 0)
  const sinal = Number(reserva.valor_sinal ?? 0)

  const aCobrar =
    jaPago > 0
      ? Math.round((total - jaPago) * 100) / 100
      : sinal > 0
        ? sinal
        : total

  if (aCobrar <= 0) {
    throw conflito('Esta reserva já está totalmente paga.', 'ja_pago')
  }

  // Parcelar só existe no crédito — a restrição também está no banco, mas
  // recusar aqui dá uma mensagem que a pessoa entende.
  const parcelasFinais = meio === 'credito' ? parcelas : 1

  const pago = Math.round((jaPago + aCobrar) * 100) / 100

  const { data, error } = await supabase
    .from('reservas')
    .update({
      status: 'confirmada',
      meio_pagamento: meio,
      parcelas: parcelasFinais,
      valor_pago: pago,
      pago_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw error

  return { reserva: data, cobrado: aCobrar, restante: Math.round((total - pago) * 100) / 100 }
}

/**
 * O livreiro confirma que recebeu no balcão.
 *
 * Existe para quem escolheu "pagar na retirada": o dinheiro entra em
 * espécie, e quem sabe disso é a pessoa atrás do caixa — não o sistema.
 */
export async function registrarRecebimento({ usuario, id }) {
  const reserva = await buscarInterna(id)

  if (!VIVAS.includes(reserva.status)) {
    throw conflito('Esta reserva não está mais ativa.', 'reserva_encerrada')
  }

  const total = Number(reserva.valor_total ?? 0)
  const jaPago = Number(reserva.valor_pago ?? 0)
  const recebido = Math.round((total - jaPago) * 100) / 100

  // Serve tanto para quem não pagou nada quanto para quem adiantou o sinal
  // e veio quitar no balcão — em ambos os casos, o que entra é o saldo.
  if (recebido <= 0) {
    throw conflito('Esta reserva já está quitada.', 'ja_pago')
  }

  const { data, error } = await supabase
    .from('reservas')
    .update({
      status: 'confirmada',
      valor_pago: total,
      meio_pagamento: 'dinheiro',
      pago_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw error

  await registrar({
    atorId: usuario.id,
    acao: 'pagamento_no_balcao',
    alvo: id,
    detalhe: { recebido, total, ja_pago_antes: jaPago },
  })

  return { reserva: data, recebido }
}

/* -------------------------------------------------------- CANCELAMENTO */

/**
 * Cancela a reserva. O dono cancela a dele; a equipe cancela qualquer uma.
 *
 * O exemplar volta para a vitrine sozinho — quem recalcula o estoque é o
 * gatilho no banco, e é bom que seja: a conta feita dentro da mesma
 * transação não tem como ficar pela metade.
 */
export async function cancelar({ usuario, id, motivo = null }) {
  const reserva = await buscarInterna(id)

  const equipe = ehEquipe(usuario)

  if (!equipe) exigirDono(reserva, usuario)

  if (reserva.status === 'retirada') {
    throw conflito('Livro já retirado — não há o que cancelar.', 'ja_retirada')
  }

  if (reserva.status === 'cancelada') {
    throw conflito('Esta reserva já estava cancelada.', 'ja_cancelada')
  }

  const { data, error } = await supabase
    .from('reservas')
    .update({ status: 'cancelada', observacao: motivo ?? reserva.observacao })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw error

  if (equipe && reserva.usuario_id !== usuario.id) {
    await registrar({
      atorId: usuario.id,
      acao: 'cancelamento_pela_equipe',
      alvo: id,
      detalhe: { motivo },
    })
  }

  return data
}

/* -------------------------------------------------------------- ENTREGA */

/**
 * Entrega o livro — mediante o código que só o cliente conhece.
 *
 * É a trava antifraude. O livreiro não tem como consultar o código: o banco
 * só guarda a cifra e o hash, e a chave vive no ambiente deste servidor.
 * No balcão, quem dita o código é o cliente.
 *
 * A comparação é por hash, com tempo constante (ver criptografia.js), e o
 * erro é contado. Cinco erros em 15 minutos travam por tempo
 * (middlewares/limitar.js); dez travam de vez, e aí só a livraria resolve
 * — porque a essa altura ou é fraude, ou é um cliente que precisa de ajuda
 * humana, e as duas situações querem uma pessoa no meio.
 */
export async function entregar({ usuario, id, codigo }) {
  const reserva = await buscarInterna(id)

  if (reserva.status === 'retirada') {
    throw conflito('Este livro já foi entregue.', 'ja_retirada')
  }

  if (!VIVAS.includes(reserva.status)) {
    throw conflito('Esta reserva não está ativa.', 'reserva_encerrada')
  }

  /*
    Livro não sai da loja meio pago.

    Esta conferência olha o SALDO, não o status. Quem adiantou só o sinal
    fica com a reserva em 'confirmada' — o exemplar está garantido, e é
    correto que esteja —, mas confirmada não quer dizer quitada. Sem esta
    trava, meia dúzia de reservas de sinal viravam livros entregues sem a
    outra metade do dinheiro.

    O caminho para destravar é o balcão: o livreiro recebe o restante em
    "Recebi no balcão", ou o cliente quita pelo site, e aí a entrega abre.
  */
  const total = Number(reserva.valor_total ?? 0)
  const pago = Number(reserva.valor_pago ?? 0)
  const falta = Math.round((total - pago) * 100) / 100

  if (falta > 0) {
    const emReais = (valor) =>
      valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

    throw conflito(
      pago <= 0
        ? `Pagamento pendente: esta reserva ainda não recebeu nada dos ${emReais(total)}. Receba o valor antes de entregar.`
        : `Pagamento parcial: faltam ${emReais(falta)} dos ${emReais(total)}. Receba o restante antes de entregar.`,
      pago <= 0 ? 'pagamento_pendente' : 'pagamento_parcial',
      { falta, pago, total },
    )
  }

  if (reserva.data_retirada > hoje()) {
    throw conflito(
      `A retirada desta reserva está marcada para ${reserva.data_retirada}.`,
      'ainda_nao_e_o_dia',
      { data_retirada: reserva.data_retirada },
    )
  }

  if (reserva.tentativas_entrega >= TENTATIVAS_ATE_TRAVAR) {
    throw conflito(
      'Esta reserva foi travada por excesso de tentativas. Confirme a identidade do cliente e destrave pelo painel.',
      'entrega_travada',
    )
  }

  if (!conferir(codigo, reserva.codigo_hash)) {
    const tentativas = reserva.tentativas_entrega + 1

    await supabase
      .from('reservas')
      .update({ tentativas_entrega: tentativas })
      .eq('id', id)

    await registrar({
      atorId: usuario.id,
      acao: 'entrega_codigo_errado',
      alvo: id,
      detalhe: { tentativa: tentativas },
    })

    throw naoProcessavel('Código não confere.', 'codigo_invalido', {
      tentativas_restantes: Math.max(TENTATIVAS_ATE_TRAVAR - tentativas, 0),
    })
  }

  const { data, error } = await supabase
    .from('reservas')
    .update({
      status: 'retirada',
      entregue_em: new Date().toISOString(),
      tentativas_entrega: 0,
    })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw error

  await registrar({
    atorId: usuario.id,
    acao: 'livro_entregue',
    alvo: id,
    detalhe: { cliente: reserva.nome_contato, livro_id: reserva.livro_id },
  })

  return data
}

/**
 * Destrava a entrega depois das dez tentativas.
 *
 * Só administrador: se bibliotecário pudesse destravar, a trava não seria
 * trava — bastaria errar, destravar e continuar tentando.
 */
export async function destravarEntrega({ usuario, id }) {
  await buscarInterna(id)

  const { data, error } = await supabase
    .from('reservas')
    .update({ tentativas_entrega: 0 })
    .eq('id', id)
    .select(CAMPOS)
    .single()

  if (error) throw error

  await registrar({ atorId: usuario.id, acao: 'entrega_destravada', alvo: id })

  return data
}
