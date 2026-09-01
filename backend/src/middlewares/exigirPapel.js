import { naoAutenticado, semPermissao } from '../utilitarios/ErroHttp.js'

/**
 * Barra quem não tem o papel necessário.
 *
 * Roda sempre DEPOIS de `autenticar`, que é quem preenche `req.usuario` com
 * o papel lido do banco. Aqui não se consulta nada: só se compara.
 *
 * A distinção entre 401 e 403 importa para a interface saber o que fazer.
 * 401 é "não sei quem você é" — leva ao login. 403 é "sei quem você é, e
 * não é para você" — mandar essa pessoa para o login só a deixaria em
 * círculos.
 *
 *   exigirPapel('administrador')
 *   exigirPapel('bibliotecario', 'administrador')
 */
export default function exigirPapel(...papeis) {
  return function conferirPapel(req, _res, proximo) {
    if (!req.usuario) {
      return proximo(naoAutenticado())
    }

    if (!papeis.includes(req.usuario.papel)) {
      return proximo(
        semPermissao('Esta área é da equipe da livraria.', 'papel_insuficiente'),
      )
    }

    return proximo()
  }
}
