import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import ambiente from '../config/ambiente.js'
import { normalizarCodigo } from './codigo.js'

/**
 * Guarda o código de retirada de forma que o banco não o entregue.
 *
 * O requisito é claro: no balcão, quem sabe o código é o cliente. O livreiro
 * confere, não consulta. Isso significa que nem quem tem acesso ao banco —
 * incluindo o administrador — pode ler o código.
 *
 * Duas representações são gravadas, e cada uma serve a uma coisa:
 *
 *   codigo_cifrado (AES-256-GCM) — reversível, para o DONO recuperar o
 *     código dele quando abrir "Minhas reservas". Sem isto, perder o
 *     comprovante significaria perder a compra.
 *
 *   codigo_hash (HMAC-SHA-256) — irreversível, para o índice único e para
 *     conferir no balcão sem precisar decifrar nada.
 *
 * O texto claro nunca toca o banco.
 */

const CHAVE = Buffer.from(ambiente.CHAVE_CRIPTOGRAFIA, 'base64')
const PIMENTA = Buffer.from(ambiente.PIMENTA_CODIGO, 'base64')

/** GCM pede 12 bytes de nonce — é o tamanho recomendado pela norma. */
const TAMANHO_NONCE = 12

/**
 * Cifra um texto curto.
 *
 * O nonce é sorteado a cada chamada e viaja junto do resultado: cifrar o
 * mesmo código duas vezes precisa dar saídas diferentes, senão quem olha o
 * banco descobre que duas reservas têm o mesmo código.
 *
 * GCM porque ele autentica além de cifrar — adulterar um byte da cifra faz
 * a decifragem falhar em vez de devolver lixo silenciosamente.
 */
export function cifrar(texto) {
  const nonce = randomBytes(TAMANHO_NONCE)
  const cifrador = createCipheriv('aes-256-gcm', CHAVE, nonce)

  const corpo = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()])
  const etiqueta = cifrador.getAuthTag()

  return Buffer.concat([nonce, etiqueta, corpo]).toString('base64')
}

/**
 * Devolve o texto original.
 *
 * Lança se o pacote foi adulterado ou se a chave não é a mesma que cifrou —
 * e é isso que queremos: melhor falhar do que devolver um código errado
 * para alguém apresentar no balcão.
 */
export function decifrar(pacote) {
  const bruto = Buffer.from(pacote, 'base64')

  const nonce = bruto.subarray(0, TAMANHO_NONCE)
  const etiqueta = bruto.subarray(TAMANHO_NONCE, TAMANHO_NONCE + 16)
  const corpo = bruto.subarray(TAMANHO_NONCE + 16)

  const decifrador = createDecipheriv('aes-256-gcm', CHAVE, nonce)
  decifrador.setAuthTag(etiqueta)

  return Buffer.concat([decifrador.update(corpo), decifrador.final()]).toString('utf8')
}

/**
 * Impressão digital do código.
 *
 * HMAC com a pimenta, e não SHA-256 puro: o espaço de códigos é pequeno o
 * bastante para alguém que leve um dump do banco pré-calcular todos os
 * hashes possíveis e conferir por comparação. Com a pimenta — que fica só
 * no ambiente do servidor — a tabela pré-calculada não serve para nada.
 *
 * Normaliza antes de digerir: `PV-K7QM-3XTB` e `pvk7qm3xtb` são o mesmo
 * código, e precisam dar o mesmo hash. Sem isto, o cliente que digitasse
 * sem hífen seria recusado com o código certo na mão.
 */
export function digerir(codigo) {
  return createHmac('sha256', PIMENTA).update(normalizarCodigo(codigo)).digest('hex')
}

/**
 * Confere um código digitado contra o hash gravado.
 *
 * `timingSafeEqual` compara sempre no mesmo tempo. A comparação comum sai
 * no primeiro byte diferente, e a diferença de microssegundos entre "errou
 * no primeiro caractere" e "errou no último" é medível pela rede — dá para
 * descobrir o código caractere a caractere.
 */
export function conferir(codigoDigitado, hashGravado) {
  if (!codigoDigitado || !hashGravado) return false

  const a = Buffer.from(digerir(codigoDigitado), 'hex')
  const b = Buffer.from(hashGravado, 'hex')

  if (a.length !== b.length) return false

  return timingSafeEqual(a, b)
}
