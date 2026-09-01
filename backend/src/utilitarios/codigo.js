import { randomInt } from 'node:crypto'

/**
 * Gera o código que o cliente apresenta no balcão.
 *
 * O formato antigo era `PV-2026-0001`, vindo de uma sequência do Postgres.
 * Como agora o livreiro NÃO conhece o código — ele digita o que o cliente
 * dita —, um número sequencial não protege nada: quem viu `PV-2026-0007`
 * tenta `PV-2026-0008`. Cifrar um código adivinhável é teatro.
 *
 * Por isso o código passou a ser sorteado.
 *
 * ALFABETO: sem O, 0, I, 1, S e 5. O código é lido em voz alta num balcão,
 * às vezes por telefone; distinguir "o" de "zero" no ouvido é justamente o
 * tipo de erro que faz o cliente ser recusado com o código certo.
 *
 * FORÇA: 30 símbolos elevado a 8 posições ≈ 6,5×10¹¹ combinações, uns 39
 * bits. Não é uma senha — e não precisa ser. O que segura a força bruta é
 * o limite de 5 tentativas por reserva (middlewares/limitar.js) somado à
 * trava permanente após 10 erros. Com esse teto, a chance de acertar no
 * chute é de uma em dezenas de bilhões.
 */

const ALFABETO = 'ABCDEFGHJKLMNPQRTUVWXYZ2346789'
const POSICOES = 8

/** Sorteia um caractere. `randomInt` é criptográfico; `Math.random` não é. */
function sortear() {
  return ALFABETO[randomInt(0, ALFABETO.length)]
}

/** Ex.: `PV-K7QM-3XTB`. O hífen é só para a leitura em voz alta. */
export function gerarCodigo() {
  const letras = Array.from({ length: POSICOES }, sortear).join('')

  return `PV-${letras.slice(0, 4)}-${letras.slice(4)}`
}

/**
 * Aceita o código como a pessoa conseguir digitar.
 *
 * No balcão a pessoa lê do celular e digita com pressa: sai minúsculo, sem
 * hífen, com espaço no meio. Nada disso é o código errado — é o mesmo
 * código. Normalizar aqui evita recusar cliente legítimo, e não afrouxa
 * nada, porque o alfabeto não tem dois símbolos que colidam.
 */
export function normalizarCodigo(entrada) {
  if (typeof entrada !== 'string') return ''

  return entrada.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** O código canônico, com os hífens, a partir de qualquer forma digitada. */
export function formatarCodigo(entrada) {
  const limpo = normalizarCodigo(entrada).replace(/^PV/, '')

  if (limpo.length !== POSICOES) return normalizarCodigo(entrada)

  return `PV-${limpo.slice(0, 4)}-${limpo.slice(4)}`
}
