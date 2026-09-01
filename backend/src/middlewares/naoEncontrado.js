import { naoEncontrado as erro404 } from '../utilitarios/ErroHttp.js'

/**
 * Último da fila: se nenhuma rota atendeu, é 404.
 *
 * Sem isto o Express devolveria uma página HTML de erro — e o frontend, que
 * espera JSON, quebraria ao tentar interpretá-la, transformando "endereço
 * errado" num erro confuso de parsing.
 */
export default function naoEncontrado(req, _res, proximo) {
  proximo(erro404(`Rota não encontrada: ${req.method} ${req.originalUrl}`, 'rota_inexistente'))
}
