import { apagar, buscar, enviar, trocar } from './api'

/**
 * Equipe da livraria: quem é o quê.
 *
 * Tudo aqui passa pelo backend, por dois motivos que o navegador não
 * resolve sozinho:
 *
 * 1. O e-mail das contas não está em `profiles` — vive em `auth.users`,
 *    que nem o administrador alcança pelo RLS. Sem o backend, a tela
 *    mostraria uma lista de nomes sem saber qual conta é qual Gmail.
 *
 * 2. `profiles.role` tem `revoke update` para `authenticated`. É essa trava
 *    que impede um cliente de se promover mandando `role='administrador'`
 *    junto do telefone — e ela vale para esta tela também.
 */

export const PAPEIS = [
  { valor: 'cliente', rotulo: 'Cliente' },
  { valor: 'bibliotecario', rotulo: 'Bibliotecário' },
  { valor: 'administrador', rotulo: 'Administrador' },
]

export const ROTULO_PAPEL = Object.fromEntries(
  PAPEIS.map(({ valor, rotulo }) => [valor, rotulo]),
)

/** Todas as contas, com e-mail, papel e como cada pessoa entra. */
export async function listarUsuarios() {
  const { usuarios } = await buscar('/api/admin/usuarios')

  return usuarios
}

/**
 * Promove ou rebaixa alguém.
 *
 * O servidor recusa deixar a livraria sem nenhum administrador ativo —
 * sem essa trava, o único administrador se rebaixa por engano e não sobra
 * ninguém capaz de promovê-lo de volta pela interface.
 */
export async function alterarPapel(usuarioId, papel) {
  const { perfil } = await trocar(`/api/admin/usuarios/${usuarioId}/papel`, { papel })

  return perfil
}

/** Suspende ou reativa uma conta. Vale já na próxima chamada da pessoa. */
export async function definirAtivo(usuarioId, ativo) {
  const { perfil } = await trocar(`/api/admin/usuarios/${usuarioId}/ativo`, { ativo })

  return perfil
}

/** O que a equipe andou fazendo: promoções, entregas, códigos errados. */
export async function listarAuditoria() {
  const { registros } = await buscar('/api/admin/auditoria')

  return registros
}

/* ------------------------------------------------------------- CONVITES */

/**
 * Pré-autoriza um e-mail.
 *
 * Quando a pessoa entrar pela primeira vez — por senha ou pelo Google — ela
 * já chega com o papel escolhido. Quem faz isso é um gatilho no banco, no
 * mesmo instante em que a conta nasce.
 *
 * Se a conta **já existir**, não há primeiro acesso para interceptar: o
 * servidor promove na hora e devolve `promovido: true`. São duas notícias
 * diferentes, e a tela conta qual foi.
 */
export async function convidar(email, papel) {
  return enviar('/api/admin/convites', { email, papel })
}

/** Convites que ainda esperam o primeiro acesso. */
export async function listarConvites() {
  const { convites } = await buscar('/api/admin/convites')

  return convites
}

/** Cancela um convite que ainda não foi usado. */
export async function revogarConvite(id) {
  const { convite } = await apagar(`/api/admin/convites/${id}`)

  return convite
}
