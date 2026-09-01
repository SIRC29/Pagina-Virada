import { z } from 'zod'
import * as usuarios from '../servicos/usuarios.servico.js'
import { listarRecentes } from '../servicos/auditoria.servico.js'
import { ok } from '../utilitarios/respostas.js'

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
