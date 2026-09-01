import rateLimit from 'express-rate-limit'
import { excessoDeTentativas } from '../utilitarios/ErroHttp.js'

/**
 * Limites de tentativa.
 *
 * O código de retirada tem ~39 bits de entropia — bom, mas não é uma senha.
 * O que realmente inviabiliza a força bruta é este teto: sem ele, um script
 * tentando milhares de códigos por minuto acabaria acertando algum, e cada
 * acerto é um livro saindo da loja no nome errado.
 *
 * A janela é por reserva, não por IP: quem tenta fraudar troca de IP com
 * facilidade, mas não escolhe qual reserva quer roubar sem antes achar o
 * código dela.
 */

/** Repassa como ErroHttp para o formato de erro continuar sendo um só. */
function estourou(mensagem, codigo) {
  return (_req, _res, proximo) => proximo(excessoDeTentativas(mensagem, codigo))
}

/** Conferência de código no balcão: 5 por reserva a cada 15 minutos. */
export const limiteDeEntrega = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `entrega:${req.params.id}`,
  // Errar não deve ser barato; acertar não deve ser punido.
  skipSuccessfulRequests: true,
  handler: estourou(
    'Tentativas demais para esta reserva. Aguarde 15 minutos.',
    'entrega_bloqueada_temporariamente',
  ),
})

/**
 * Teto geral da API, por IP.
 *
 * Não é defesa contra ataque distribuído — é o que impede um laço mal
 * escrito no frontend de derrubar o servidor sozinho.
 */
export const limiteGeral = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: estourou('Muitos pedidos. Respire e tente de novo.', 'excesso_geral'),
})

/** Criar reserva é mais caro que ler: 20 por minuto já é generoso. */
export const limiteDeEscrita = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: estourou('Muitas operações seguidas. Tente em instantes.', 'excesso_escrita'),
})
