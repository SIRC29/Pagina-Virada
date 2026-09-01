import { requisicaoInvalida } from '../utilitarios/ErroHttp.js'

/**
 * Confere o corpo (ou os parâmetros) contra um esquema Zod antes do controller.
 *
 * O ganho não é só evitar `undefined` mais adiante: é que o controller passa
 * a receber dados de forma conhecida e pode ser lido sem desconfiança. Todo
 * `if (!req.body.x) return res.status(400)` espalhado é uma chance de
 * esquecer um campo.
 *
 * O valor validado SUBSTITUI o original. Assim campos que ninguém pediu não
 * seguem viagem — o cliente pode mandar `{ valor_pago: 999 }` junto do
 * pagamento, e o esquema simplesmente descarta.
 */
export default function validar(esquema, parte = 'body') {
  return function conferir(req, _res, proximo) {
    const resultado = esquema.safeParse(req[parte])

    if (!resultado.success) {
      const campos = resultado.error.issues.map((falha) => ({
        campo: falha.path.join('.') || parte,
        problema: falha.message,
      }))

      return proximo(
        requisicaoInvalida(
          campos[0]?.problema ?? 'Dados inválidos.',
          'validacao',
          { campos },
        ),
      )
    }

    // req.params e req.query são somente-leitura no Express 5.
    if (parte === 'body') {
      req.body = resultado.data
    } else {
      req.validado = { ...(req.validado ?? {}), [parte]: resultado.data }
    }

    return proximo()
  }
}
