import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import ambiente from './config/ambiente.js'
import rotas from './rotas/index.js'
import naoEncontrado from './middlewares/naoEncontrado.js'
import tratarErros from './middlewares/tratarErros.js'
import { limiteGeral } from './middlewares/limitar.js'

/**
 * Monta a aplicação.
 *
 * Separado de `servidor.js` porque a Vercel importa o app sem chamar
 * `listen()` — lá quem escuta é a plataforma. E porque um app que não abre
 * porta é um app que se consegue testar.
 *
 * A ordem abaixo importa: cabeçalhos de segurança primeiro, CORS antes das
 * rotas, e os dois tratadores por último — o 404 só depois de todas as
 * rotas terem tido chance, e o de erro depois de tudo.
 */
const app = express()

/*
  Atrás do proxy da Vercel, o IP que chega é o do proxy. Sem isto, o limite
  por IP trataria o mundo inteiro como um visitante só — e o primeiro a
  estourar a cota bloquearia todos os outros.
*/
app.set('trust proxy', 1)

// Desliga o cabeçalho que anuncia "Express" para quem estiver sondando.
app.disable('x-powered-by')

/*
  Esta API só devolve JSON — nunca HTML, nunca script. As políticas abaixo
  refletem isso: nada de origem nenhuma precisa ser carregado a partir das
  respostas daqui.
*/
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }),
)

/*
  CORS com lista explícita, não `origin: true`.

  O navegador manda o cookie/cabeçalho de autenticação para qualquer origem
  que o servidor autorizar. Autorizar todas significaria que um site
  qualquer poderia chamar esta API com a sessão de quem estivesse logado.
*/
app.use(
  cors({
    origin(origem, responder) {
      // Sem `Origin` é chamada que não veio de navegador (curl, healthcheck
      // da plataforma, servidor a servidor). Não há sessão em jogo.
      if (!origem) return responder(null, true)

      if (ambiente.ORIGENS_PERMITIDAS.includes(origem)) {
        return responder(null, true)
      }

      const recusa = new Error(`Origem não permitida: ${origem}`)
      recusa.codigo = 'origem_nao_permitida'

      return responder(recusa)
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  }),
)

/*
  Teto de 10 KB no corpo. Nenhum pedido legítimo desta API chega perto —
  o maior deles é uma reserva com observação de 200 caracteres. Sem limite,
  um corpo de 500 MB derrubaria o processo antes de qualquer validação.
*/
app.use(express.json({ limit: '10kb' }))

app.use(limiteGeral)

app.use('/api', rotas)

app.use(naoEncontrado)
app.use(tratarErros)

export default app
