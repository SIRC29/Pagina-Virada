import { Router } from 'express'
import * as controlador from '../controllers/reservas.controller.js'
import autenticar from '../middlewares/autenticar.js'
import exigirPapel from '../middlewares/exigirPapel.js'
import validar from '../middlewares/validar.js'
import { limiteDeEntrega, limiteDeEscrita } from '../middlewares/limitar.js'

/**
 * Rotas de reserva.
 *
 * A ordem dos middlewares em cada linha é a própria política de segurança,
 * e ela se lê da esquerda para a direita:
 *
 *   autenticar → quem é você (assinatura do token conferida)
 *   exigirPapel → você pode estar aqui
 *   limite → você não pode martelar
 *   validar → o que você mandou tem forma válida
 *   controlador → só agora se faz algo
 *
 * Nenhuma rota aqui é pública. Leitura de reserva continua indo direto ao
 * Supabase pelo frontend, onde o RLS entrega ao dono as dele e à equipe
 * todas — ler é o que o RLS faz bem.
 */
const rotas = Router()

rotas.use(autenticar)

/** Cria a reserva. Devolve 201 e o código em texto claro, uma única vez. */
rotas.post(
  '/',
  limiteDeEscrita,
  validar(controlador.esquemaCriar),
  controlador.criar,
)

/** O dono recupera o próprio código. */
rotas.get('/:id/codigo', controlador.obterCodigo)

/** Pagamento simulado. O valor é calculado no servidor. */
rotas.post(
  '/:id/pagamento',
  limiteDeEscrita,
  validar(controlador.esquemaPagamento),
  controlador.pagar,
)

/** O dono cancela a dele; a equipe cancela qualquer uma. */
rotas.post(
  '/:id/cancelamento',
  limiteDeEscrita,
  validar(controlador.esquemaCancelamento),
  controlador.cancelar,
)

/** Dinheiro que entrou em espécie no balcão. */
rotas.post(
  '/:id/recebimento',
  exigirPapel('bibliotecario', 'administrador'),
  limiteDeEscrita,
  controlador.registrarRecebimento,
)

/*
  Entrega do livro.

  `limiteDeEntrega` vem ANTES de validar: é ele que conta as tentativas, e
  quem estivesse fazendo força bruta poderia escapar do contador mandando
  corpo inválido de propósito se a validação viesse primeiro.
*/
rotas.post(
  '/:id/entrega',
  exigirPapel('bibliotecario', 'administrador'),
  limiteDeEntrega,
  validar(controlador.esquemaEntrega),
  controlador.entregar,
)

/** Destravar depois das dez tentativas exige administrador. */
rotas.post(
  '/:id/destravar',
  exigirPapel('administrador'),
  controlador.destravar,
)

export default rotas
