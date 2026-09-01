import { createRemoteJWKSet, jwtVerify } from 'jose'
import ambiente from '../config/ambiente.js'
import { supabase } from '../config/supabase.js'
import { naoAutenticado } from '../utilitarios/ErroHttp.js'

/**
 * Descobre quem está chamando — e não aceita a palavra do cliente sobre isso.
 *
 * O navegador manda o access token que o Supabase Auth emitiu no login. Este
 * middleware confere a ASSINATURA desse token antes de acreditar em qualquer
 * campo dele. Sem essa conferência, `usuario_id` seria apenas um texto que o
 * cliente escolhe, e reservar em nome de outra pessoa seria trivial.
 *
 * Depois carrega o papel de `profiles`. O papel nunca vem do token: quem
 * acabou de ser promovido a administrador tem um token antigo dizendo outra
 * coisa, e quem foi rebaixado continuaria mandando enquanto o token durasse.
 */

/*
  Duas formas de conferir, porque projetos Supabase existem nas duas:

  - Chave assimétrica (projetos novos): há um JWKS público, e a conferência
    é local — nenhuma ida à rede por requisição depois do primeiro cache.
  - Chave simétrica (projetos legados): não há JWKS, e o segredo não está
    aqui. Aí perguntamos ao próprio Supabase.

  Começamos pelo caminho local e caímos para o outro só se ele falhar por
  ausência de JWKS — não por assinatura inválida, que é recusa legítima.
*/
const jwks = createRemoteJWKSet(
  new URL(`${ambiente.SUPABASE_URL}/auth/v1/.well-known/jwks.json`),
)

/** Só o token confirmado; devolve o `sub` (id do usuário) e o e-mail. */
async function conferirToken(token) {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `${ambiente.SUPABASE_URL}/auth/v1`,
    })

    return { id: payload.sub, email: payload.email ?? null }
  } catch (falha) {
    // Assinatura ruim ou token vencido: recusa, sem segunda chance.
    const recusaLegitima =
      falha?.code === 'ERR_JWT_EXPIRED' ||
      falha?.code === 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED' ||
      falha?.code === 'ERR_JWT_CLAIM_VALIDATION_FAILED'

    if (recusaLegitima) return null

    // Sem JWKS no projeto: pergunta ao Supabase.
    const { data, error } = await supabase.auth.getUser(token)

    if (error || !data?.user) return null

    return { id: data.user.id, email: data.user.email ?? null }
  }
}

/** Extrai o token do cabeçalho `Authorization: Bearer …`. */
function lerToken(req) {
  const cabecalho = req.get('authorization') ?? ''
  const [tipo, valor] = cabecalho.split(' ')

  if (tipo?.toLowerCase() !== 'bearer' || !valor) return null

  return valor.trim()
}

export default async function autenticar(req, _res, proximo) {
  const token = lerToken(req)

  if (!token) {
    return proximo(naoAutenticado('Envie o token da sua sessão.', 'sem_token'))
  }

  const dono = await conferirToken(token)

  if (!dono) {
    return proximo(
      naoAutenticado('Sua sessão expirou. Entre de novo.', 'token_invalido'),
    )
  }

  const { data: perfil, error } = await supabase
    .from('profiles')
    .select('id, nome, role, ativo')
    .eq('id', dono.id)
    .maybeSingle()

  if (error) return proximo(error)

  // Conta desativada continua com token válido até ele vencer. Barrar aqui
  // é o que faz a suspensão valer na hora.
  if (!perfil?.ativo) {
    return proximo(
      naoAutenticado('Esta conta está desativada. Fale com a livraria.', 'conta_inativa'),
    )
  }

  req.usuario = {
    id: dono.id,
    email: dono.email,
    nome: perfil.nome,
    papel: perfil.role,
  }

  return proximo()
}
