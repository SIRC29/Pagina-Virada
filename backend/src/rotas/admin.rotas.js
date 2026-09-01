import { Router } from 'express'
import * as controlador from '../controllers/admin.controller.js'
import autenticar from '../middlewares/autenticar.js'
import exigirPapel from '../middlewares/exigirPapel.js'
import validar from '../middlewares/validar.js'
import { limiteDeEscrita } from '../middlewares/limitar.js'

/**
 * Área do administrador.
 *
 * O `exigirPapel` está no `use`, aplicado ao grupo inteiro: assim uma rota
 * nova acrescentada aqui embaixo nasce protegida. Proteger rota por rota
 * funciona até o dia em que alguém esquece uma.
 */
const rotas = Router()

rotas.use(autenticar, exigirPapel('administrador'))

/** Contas com e-mail e papel — a lista da tela "Equipe". */
rotas.get('/usuarios', controlador.listarUsuarios)

/** Promove ou rebaixa. Recusa deixar a livraria sem administrador. */
rotas.put(
  '/usuarios/:id/papel',
  limiteDeEscrita,
  validar(controlador.esquemaPapel),
  controlador.alterarPapel,
)

/** Suspende ou reativa uma conta. */
rotas.put(
  '/usuarios/:id/ativo',
  limiteDeEscrita,
  validar(controlador.esquemaAtivo),
  controlador.definirAtivo,
)

/** O que foi feito: promoções, entregas, códigos errados. */
rotas.get('/auditoria', controlador.listarAuditoria)

/* ----------------------------------------------------------- CONVITES */

/** E-mails pré-autorizados que ainda esperam o primeiro acesso. */
rotas.get('/convites', controlador.listarConvites)

/** Convida por e-mail — ou promove na hora, se a conta já existir. */
rotas.post(
  '/convites',
  limiteDeEscrita,
  validar(controlador.esquemaConvite),
  controlador.convidar,
)

/** Cancela um convite que ainda não foi usado. */
rotas.delete('/convites/:id', limiteDeEscrita, controlador.revogarConvite)

export default rotas
