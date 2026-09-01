/**
 * Erro que sabe virar resposta HTTP.
 *
 * Sem isto, cada camada precisaria devolver `{ ok, erro }` e a de cima
 * precisaria lembrar de checar — e o dia em que alguém esquecer, o erro vira
 * um 200 com corpo estranho. Assim os serviços simplesmente lançam, e um
 * middleware só (tratarErros.js) decide o que o cliente vê.
 *
 * `codigo` é um identificador estável, para a interface reagir sem depender
 * do texto da mensagem, que muda com o tempo.
 */
export default class ErroHttp extends Error {
  constructor(status, mensagem, codigo = null, extras = null) {
    super(mensagem)

    this.name = 'ErroHttp'
    this.status = status
    this.codigo = codigo
    this.extras = extras
  }
}

/* Atalhos para os status que esta API realmente usa. */

/** 400 — o pedido veio malformado (campo faltando, tipo errado). */
export const requisicaoInvalida = (mensagem, codigo, extras) =>
  new ErroHttp(400, mensagem, codigo ?? 'requisicao_invalida', extras)

/** 401 — não sabemos quem é: sem token, token expirado ou inválido. */
export const naoAutenticado = (mensagem = 'Faça login para continuar.', codigo) =>
  new ErroHttp(401, mensagem, codigo ?? 'nao_autenticado')

/** 403 — sabemos quem é, e essa pessoa não pode fazer isso. */
export const semPermissao = (mensagem = 'Você não tem permissão para isto.', codigo) =>
  new ErroHttp(403, mensagem, codigo ?? 'sem_permissao')

/** 404 — não existe (ou não existe para quem perguntou). */
export const naoEncontrado = (mensagem = 'Não encontrado.', codigo) =>
  new ErroHttp(404, mensagem, codigo ?? 'nao_encontrado')

/** 409 — existe, mas o estado atual não permite: já pago, já entregue, sem estoque. */
export const conflito = (mensagem, codigo, extras) =>
  new ErroHttp(409, mensagem, codigo ?? 'conflito', extras)

/**
 * 422 — o pedido está bem formado e faz sentido, mas o conteúdo não confere.
 * É o caso do código de retirada errado: nada de errado com a requisição,
 * o que não bate é o segredo.
 */
export const naoProcessavel = (mensagem, codigo, extras) =>
  new ErroHttp(422, mensagem, codigo ?? 'nao_processavel', extras)

/** 429 — tentativas demais. */
export const excessoDeTentativas = (mensagem, codigo, extras) =>
  new ErroHttp(429, mensagem, codigo ?? 'excesso_de_tentativas', extras)
