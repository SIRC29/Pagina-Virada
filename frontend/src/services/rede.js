/**
 * Insistência com juízo.
 *
 * Uma consulta ao banco pode falhar por dois motivos muito diferentes:
 *
 *   passageiro  — wi-fi que oscilou, servidor que demorou, 502 momentâneo.
 *                 Tentar de novo daqui a pouco costuma resolver.
 *
 *   definitivo  — coluna que não existe, permissão negada, filtro inválido.
 *                 Tentar de novo devolve exatamente o mesmo erro, três vezes
 *                 mais devagar, e ainda esconde o problema real de quem
 *                 está tentando consertar.
 *
 * Repetir tudo é tão ruim quanto não repetir nada. Este módulo separa os
 * dois casos e só insiste no primeiro.
 */

/** Quanto tempo esperar antes de desistir de UMA tentativa. */
const PRAZO_PADRAO = 12000

/**
 * Erros que valem uma segunda chance.
 *
 * `Failed to fetch` é o que o navegador diz quando não conseguiu nem falar
 * com o servidor — inclui queda de rede, DNS que não resolveu e CORS. Os
 * 5xx são o servidor admitindo que o problema é dele.
 */
function ehPassageiro(erro) {
  const mensagem = String(erro?.message ?? erro)

  if (/Failed to fetch|NetworkError|network request failed/i.test(mensagem)) {
    return true
  }

  if (/timeout|aborted|AbortError/i.test(mensagem)) return true

  // O supabase-js repassa o código HTTP em erro.status quando existe.
  const status = Number(erro?.status ?? erro?.code)

  return status >= 500 && status < 600
}

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms))

/**
 * Executa a tarefa, repetindo se a falha for do tipo que passa.
 *
 * A espera dobra a cada tentativa (400 ms, 800 ms, 1600 ms). Insistir de
 * imediato num servidor engasgado só ajuda a mantê-lo engasgado.
 *
 * @param {() => Promise<any>} tarefa  o que fazer
 * @param {object} opcoes  { tentativas, esperaInicial, prazo }
 */
export async function comTentativas(tarefa, opcoes = {}) {
  const {
    tentativas = 3,
    esperaInicial = 400,
    prazo = PRAZO_PADRAO,
  } = opcoes

  let ultimoErro

  for (let numero = 1; numero <= tentativas; numero += 1) {
    try {
      return await comPrazo(tarefa(), prazo)
    } catch (erro) {
      ultimoErro = erro

      // Erro definitivo sobe na hora: repetir não muda o resultado.
      if (!ehPassageiro(erro) || numero === tentativas) break

      await dormir(esperaInicial * 2 ** (numero - 1))
    }
  }

  throw new Error(traduzirFalhaDeRede(ultimoErro))
}

/**
 * Impede que uma promessa fique pendurada para sempre.
 *
 * Sem isto, uma conexão que abre e nunca responde deixa a tela girando sem
 * fim — pior que um erro, porque não dá à pessoa nem a chance de tentar
 * outra coisa.
 */
function comPrazo(promessa, prazo) {
  return Promise.race([
    promessa,
    dormir(prazo).then(() => {
      throw new Error('timeout')
    }),
  ])
}

/** Erro de rede em linguagem de gente, com o caminho para resolver. */
export function traduzirFalhaDeRede(erro) {
  const mensagem = String(erro?.message ?? erro)

  if (/Failed to fetch|NetworkError|network request failed/i.test(mensagem)) {
    return 'Não foi possível falar com o servidor. Verifique sua conexão — e, se o problema persistir, confira se VITE_SUPABASE_URL no arquivo .env aponta para um projeto ativo.'
  }

  if (/timeout|aborted|AbortError/i.test(mensagem)) {
    return 'O servidor demorou demais para responder. Tente de novo em instantes.'
  }

  return mensagem
}
