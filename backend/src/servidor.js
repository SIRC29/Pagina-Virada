import app from './app.js'
import ambiente from './config/ambiente.js'

/**
 * Sobe o servidor local.
 *
 * Na Vercel este arquivo não roda: lá a plataforma importa `app.js` e cuida
 * da porta. Aqui é o `npm run dev`.
 */
const servidor = app.listen(ambiente.PORTA, () => {
  console.log(
    `\n  Página Virada — API no ar\n` +
      `  http://localhost:${ambiente.PORTA}/api/saude\n` +
      `  origens liberadas: ${ambiente.ORIGENS_PERMITIDAS.join(', ')}\n`,
  )
})

/**
 * Encerra com calma quando o sistema pede.
 *
 * Sem isto, um Ctrl+C no meio de uma reserva mata a conexão antes da
 * resposta, e o cliente fica sem saber se a reserva entrou ou não.
 */
for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, () => {
    console.log(`\n  ${sinal} recebido, encerrando…`)

    servidor.close(() => process.exit(0))
  })
}
