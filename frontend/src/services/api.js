import { supabase } from './supabaseClient'
import { comTentativas, traduzirFalhaDeRede } from './rede'

/**
 * Conversa com o backend da livraria.
 *
 * Nem tudo passa por aqui, e isso é proposital. Leitura pública — vitrine,
 * busca, categorias, as reservas do próprio usuário — continua indo direto
 * ao Supabase, onde o RLS já decide quem vê o quê e a resposta chega sem um
 * salto de rede a mais.
 *
 * O que passa por aqui é o que o navegador não pode decidir: dinheiro,
 * status de reserva, código de retirada e papéis. Antes disso, a tela de
 * pagamento gravava `valor_pago` direto no banco — e um pedido montado à
 * mão pagava qualquer livro por um centavo.
 */

/** Sem barra no fim, para não montar `//api` ao concatenar. */
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

/** As telas usam isto para avisar em vez de quebrar sem explicação. */
export const apiConfigurada = Boolean(BASE)

if (!apiConfigurada) {
  console.warn(
    'VITE_API_URL não configurada. Reservar, pagar e entregar livro dependem ' +
      'do backend. Suba backend/ e preencha VITE_API_URL no .env.',
  )
}

/**
 * Erro de API que carrega o que a interface precisa para reagir.
 *
 * `codigo` é um identificador estável vindo do servidor (`sem_estoque`,
 * `codigo_invalido`, `ultimo_administrador`). A tela decide o que fazer por
 * ele — nunca comparando o texto da mensagem, que muda.
 */
export class ErroApi extends Error {
  constructor(mensagem, { status, codigo, extras } = {}) {
    super(mensagem)

    this.name = 'ErroApi'
    this.status = status ?? 0
    this.codigo = codigo ?? null
    this.extras = extras ?? {}
  }
}

/** O token da sessão atual. Sem ele, nem adianta bater na porta. */
async function autorizacao() {
  const { data } = await supabase.auth.getSession()

  const token = data?.session?.access_token

  if (!token) {
    throw new ErroApi('Faça login para continuar.', {
      status: 401,
      codigo: 'sem_sessao',
    })
  }

  return `Bearer ${token}`
}

/**
 * Faz a chamada e devolve `dados`.
 *
 * Repetir só faz sentido para leitura: reenviar um POST que talvez tenha
 * dado certo do outro lado cria reserva duplicada ou cobra duas vezes. Por
 * isso só o GET entra em `comTentativas`.
 */
export async function chamar(caminho, { metodo = 'GET', corpo } = {}) {
  if (!apiConfigurada) {
    throw new ErroApi(
      'O servidor da livraria não está configurado nesta instalação.',
      { status: 0, codigo: 'api_ausente' },
    )
  }

  const executar = async () => {
    /*
      A falha de rede sobe crua de propósito. `comTentativas` decide se
      repete olhando a mensagem original do navegador ("Failed to fetch");
      traduzir aqui dentro esconderia essa pista e mataria a repetição.
      A tradução acontece lá embaixo, depois que já não há o que repetir.
    */
    const resposta = await fetch(`${BASE}${caminho}`, {
      method: metodo,
      headers: {
        Authorization: await autorizacao(),
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    })

    if (resposta.status === 204) return null

    const corpoResposta = await resposta.json().catch(() => null)

    if (!resposta.ok) {
      const erro = corpoResposta?.erro ?? {}

      const { mensagem, codigo, ...extras } = erro

      throw new ErroApi(mensagem ?? `Falha ${resposta.status} no servidor.`, {
        status: resposta.status,
        codigo,
        extras,
      })
    }

    return corpoResposta?.dados ?? null
  }

  try {
    // Repetir só vale para leitura: reenviar um POST que talvez tenha dado
    // certo do outro lado duplica reserva ou cobra duas vezes.
    return metodo === 'GET'
      ? await comTentativas(executar, { tentativas: 3 })
      : await executar()
  } catch (falha) {
    if (falha instanceof ErroApi) throw falha

    // Chegou aqui é falha de rede que não se resolveu nas tentativas.
    throw new ErroApi(traduzirFalhaDeRede(falha), {
      status: 0,
      codigo: 'sem_conexao',
    })
  }
}

export const buscar = (caminho) => chamar(caminho)
export const enviar = (caminho, corpo) => chamar(caminho, { metodo: 'POST', corpo })
export const trocar = (caminho, corpo) => chamar(caminho, { metodo: 'PUT', corpo })
export const apagar = (caminho) => chamar(caminho, { metodo: 'DELETE' })
