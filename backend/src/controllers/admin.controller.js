import { z } from 'zod'
import * as usuarios from '../servicos/usuarios.servico.js'
import { listarRecentes } from '../servicos/auditoria.servico.js'
import { criado, ok } from '../utilitarios/respostas.js'

/** Área da administração: equipe, papéis e o registro do que foi feito. */

export const esquemaPapel = z.object({
  papel: z.enum(usuarios.PAPEIS, {
    message: 'Papel inválido. Use cliente, bibliotecario ou administrador.',
  }),
})

export const esquemaAtivo = z.object({
  ativo: z.boolean({ message: 'Informe se a conta fica ativa.' }),
})

/** Lista as contas com e-mail — só a Admin API alcança `auth.users`. */
export async function listarUsuarios(_req, res) {
  return ok(res, { usuarios: await usuarios.listar() })
}

export async function alterarPapel(req, res) {
  const perfil = await usuarios.alterarPapel({
    ator: req.usuario,
    usuarioId: req.params.id,
    papel: req.body.papel,
  })

  return ok(res, { perfil })
}

export async function definirAtivo(req, res) {
  const perfil = await usuarios.definirAtivo({
    ator: req.usuario,
    usuarioId: req.params.id,
    ativo: req.body.ativo,
  })

  return ok(res, { perfil })
}

export async function listarAuditoria(_req, res) {
  return ok(res, { registros: await listarRecentes() })
}

/* ------------------------------------------------------------- CONVITES */

export const esquemaConvite = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Informe um e-mail válido.')
    .max(150),
  papel: z.enum(usuarios.PAPEIS, {
    message: 'Escolha o papel que essa pessoa terá.',
  }),
})

/**
 * Convida — ou promove na hora, se a conta já existir.
 *
 * Os dois casos voltam 201 com `promovido` dizendo qual foi. A tela precisa
 * saber a diferença: "convite criado, aparece quando a pessoa entrar" e
 * "essa conta já existia e virou administradora agora" são notícias
 * diferentes para quem está do outro lado.
 */
export async function convidar(req, res) {
  const resultado = await usuarios.convidar({
    ator: req.usuario,
    email: req.body.email,
    papel: req.body.papel,
  })

  return criado(res, resultado)
}

export async function listarConvites(_req, res) {
  return ok(res, { convites: await usuarios.listarConvites() })
}

export async function revogarConvite(req, res) {
  const convite = await usuarios.revogarConvite({
    ator: req.usuario,
    id: req.params.id,
  })

  return ok(res, { convite })
}
