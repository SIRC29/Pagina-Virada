import { z } from 'zod'
import * as reservas from '../servicos/reservas.servico.js'
import { criado, ok } from '../utilitarios/respostas.js'

/**
 * Traduz HTTP em chamada de serviço, e o resultado de volta em HTTP.
 *
 * Nenhuma regra de negócio mora aqui de propósito: o controller lê o pedido,
 * chama quem sabe decidir e escolhe o status da resposta. Assim a regra pode
 * ser lida (e conferida) sem passar por Express, e trocar a forma da API não
 * arrasta a lógica junto.
 *
 * Os erros não são capturados: os serviços lançam `ErroHttp`, o Express 5
 * repassa rejeição de handler assíncrono sozinho, e `tratarErros.js` decide
 * o que o cliente vê. Um `try/catch` em cada função só criaria oportunidade
 * de esquecer um.
 */

/* ----------------------------------------------------------- ESQUEMAS */

/**
 * Repare no que este esquema NÃO aceita: `preco_unitario`, `valor_total`,
 * `valor_sinal`, `status`, `codigo`. Se o cliente mandar, `validar.js`
 * descarta antes de chegar aqui. Dinheiro e status são calculados no
 * servidor — era exatamente isso que faltava.
 */
export const esquemaCriar = z.object({
  livro_id: z.coerce.number().int().positive('Escolha um título.'),
  quantidade: z.coerce
    .number()
    .int()
    .min(1, 'Pelo menos um exemplar.')
    .max(10, 'No máximo 10 exemplares por reserva.'),
  data_retirada: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data de retirada inválida.'),
  forma_pagamento: z.enum(['integral', 'sinal', 'na_retirada'], {
    message: 'Escolha como quer pagar.',
  }),
  nome_contato: z.string().trim().min(3, 'Informe seu nome.').max(120),
  email_contato: z.string().trim().email('E-mail inválido.').max(150),
  telefone_contato: z.string().trim().min(8, 'Informe um telefone.').max(20),
  observacao: z.string().trim().max(200).optional().nullable(),
})

export const esquemaPagamento = z.object({
  meio: z.enum(['pix', 'credito', 'debito', 'dinheiro'], {
    message: 'Escolha a forma de pagamento.',
  }),
  parcelas: z.coerce.number().int().min(1).max(2).default(1),
})

export const esquemaEntrega = z.object({
  codigo: z
    .string()
    .trim()
    .min(4, 'Peça o código ao cliente.')
    .max(30, 'Código longo demais.'),
})

export const esquemaCancelamento = z.object({
  motivo: z.string().trim().max(200).optional().nullable(),
})

/* -------------------------------------------------------- CONTROLLERS */

/** 201 com a reserva e — uma única vez — o código em texto claro. */
export async function criar(req, res) {
  const { reserva, codigo } = await reservas.criar({
    usuario: req.usuario,
    dados: req.body,
  })

  return criado(res, { reserva, codigo }, `/api/reservas/${reserva.id}`)
}

/** O dono pede o próprio código de volta. */
export async function obterCodigo(req, res) {
  const dados = await reservas.obterCodigo({
    usuario: req.usuario,
    id: req.params.id,
  })

  return ok(res, dados)
}

/** Quanto foi cobrado é decidido no serviço; aqui só se devolve. */
export async function pagar(req, res) {
  const dados = await reservas.pagar({
    usuario: req.usuario,
    id: req.params.id,
    meio: req.body.meio,
    parcelas: req.body.parcelas,
  })

  return ok(res, dados)
}

export async function cancelar(req, res) {
  const reserva = await reservas.cancelar({
    usuario: req.usuario,
    id: req.params.id,
    motivo: req.body?.motivo ?? null,
  })

  return ok(res, { reserva })
}

export async function registrarRecebimento(req, res) {
  const reserva = await reservas.registrarRecebimento({
    usuario: req.usuario,
    id: req.params.id,
  })

  return ok(res, { reserva })
}

/** Código errado sai daqui como 422, com as tentativas que sobraram. */
export async function entregar(req, res) {
  const reserva = await reservas.entregar({
    usuario: req.usuario,
    id: req.params.id,
    codigo: req.body.codigo,
  })

  return ok(res, { reserva })
}

export async function destravar(req, res) {
  const reserva = await reservas.destravarEntrega({
    usuario: req.usuario,
    id: req.params.id,
  })

  return ok(res, { reserva })
}
