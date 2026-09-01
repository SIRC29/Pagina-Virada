import ErroHttp from '../utilitarios/ErroHttp.js'
import ambiente from '../config/ambiente.js'

/**
 * O único lugar que transforma erro em resposta.
 *
 * Duas coisas que este arquivo protege:
 *
 * 1. **Nada vaza.** Mensagem de erro do Postgres carrega nome de tabela,
 *    nome de coluna e às vezes o valor que falhou. Isso é mapa do banco de
 *    graça para quem estiver sondando. Erro não previsto vira 500 com texto
 *    genérico; o detalhe fica no log do servidor.
 *
 * 2. **O formato é sempre o mesmo.** `{ erro: { mensagem, codigo } }`, com
 *    ou sem detalhe. O frontend tem um jeito só de ler falha.
 */
export default function tratarErros(erro, req, res, _proximo) {
  // Erro que nós mesmos lançamos: já sabe o status e é seguro mostrar.
  if (erro instanceof ErroHttp) {
    return res.status(erro.status).json({
      erro: {
        mensagem: erro.message,
        codigo: erro.codigo,
        ...(erro.extras ?? {}),
      },
    })
  }

  // CORS recusado tem cara de erro comum, mas merece resposta clara: é quase
  // sempre uma origem nova que ninguém lembrou de cadastrar.
  if (erro?.codigo === 'origem_nao_permitida') {
    return res.status(403).json({
      erro: {
        mensagem: 'Origem não autorizada a chamar esta API.',
        codigo: 'origem_nao_permitida',
      },
    })
  }

  // Corpo que não é JSON válido chega aqui pelo express.json().
  if (erro?.type === 'entity.parse.failed') {
    return res.status(400).json({
      erro: { mensagem: 'O corpo do pedido não é um JSON válido.', codigo: 'json_invalido' },
    })
  }

  if (erro?.type === 'entity.too.large') {
    return res.status(413).json({
      erro: { mensagem: 'Pedido grande demais.', codigo: 'corpo_grande' },
    })
  }

  // Daqui para baixo é imprevisto. Log completo para nós, texto curto para fora.
  console.error(
    `[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`,
    erro,
  )

  return res.status(500).json({
    erro: {
      mensagem: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
      codigo: 'erro_interno',
      // Em desenvolvimento o detalhe ajuda; em produção seria entregar o mapa.
      ...(ambiente.producao ? {} : { detalhe: erro?.message }),
    },
  })
}
