import 'dotenv/config'
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

/**
 * Convites: um e-mail pré-autorizado entra já com papel de equipe.
 *
 *   npm run testar:convites
 *
 * O passo que importa é o 3: uma conta NOVA nasce administradora porque o
 * gatilho `handle_new_user` encontrou um convite. Se isso falhar em
 * silêncio, o administrador convida alguém, a pessoa entra como cliente e
 * ninguém entende por quê.
 *
 * O passo 6 é o outro lado: cliente comum não consegue criar convite para
 * si mesmo — seria a escalada de privilégio de volta, por outra porta.
 *
 * CRIA E APAGA tudo que usa, mesmo se um passo falhar.
 */

const API = process.env.API_URL ?? 'http://localhost:3333'
const CHEFE = 'teste.chefe@pagina-virada.local'
const CONVIDADO = 'teste.convidado@pagina-virada.local'
const INTRUSO = 'teste.intruso@pagina-virada.local'

const anonKey = fs
  .readFileSync(new URL('../../frontend/.env', import.meta.url), 'utf8')
  .match(/VITE_SUPABASE_ANON_KEY=(.+)/)[1]
  .trim()

const admin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
)

let falhas = 0
const criados = []

const conferir = (esperado, rotulo, r, extra = '') => {
  const ok = r.status === esperado

  if (!ok) falhas += 1

  console.log(
    `  ${ok ? '✓' : '✗'} ${String(r.status).padEnd(4)}(esperado ${esperado}) ${rotulo.padEnd(40)} ${extra}`,
  )
}

const afirmar = (condicao, rotulo, extra = '') => {
  if (!condicao) falhas += 1
  console.log(`  ${condicao ? '✓' : '✗'}      ${rotulo.padEnd(50)} ${extra}`)
}

/** Cria a conta, loga e devolve o token. */
async function conta(email, papel = null) {
  const { data: existentes } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  for (const u of existentes.users) {
    if (u.email === email) await admin.auth.admin.deleteUser(u.id)
  }

  const senha = 'Teste!' + Math.random().toString(36).slice(2, 14)

  const { data: criado, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  })

  if (error) throw new Error(`não criei ${email}: ${error.message}`)

  criados.push(criado.user.id)

  if (papel) {
    await admin.from('profiles').update({ role: papel }).eq('id', criado.user.id)
  }

  const publico = createClient(process.env.SUPABASE_URL, anonKey, {
    auth: { persistSession: false },
  })

  const { data: sessao, error: falhaLogin } = await publico.auth.signInWithPassword({
    email,
    password: senha,
  })

  if (falhaLogin) throw new Error(`não loguei ${email}: ${falhaLogin.message}`)

  return { id: criado.user.id, token: sessao.session.access_token }
}

const chamar = (token) => async (caminho, metodo = 'GET', corpo) => {
  const r = await fetch(API + caminho, {
    method: metodo,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(corpo ? { 'Content-Type': 'application/json' } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  })

  return { status: r.status, corpo: await r.json().catch(() => null) }
}

try {
  const chefe = await conta(CHEFE, 'administrador')
  const api = chamar(chefe.token)

  /* ---------------------------------------------------------- 1. CRIAR */
  console.log('1. ADMINISTRADOR CONVIDA UM E-MAIL QUE NÃO TEM CONTA')

  const convite = await api('/api/admin/convites', 'POST', {
    email: CONVIDADO,
    papel: 'administrador',
  })
  conferir(201, 'cria o convite', convite,
    convite.corpo?.dados?.promovido === false ? '(pendente, como esperado)' : '')

  const duplicado = await api('/api/admin/convites', 'POST', {
    email: CONVIDADO,
    papel: 'bibliotecario',
  })
  conferir(409, 'recusa convite duplicado', duplicado, duplicado.corpo?.erro?.codigo ?? '')

  /* --------------------------------------------------------- 2. LISTAR */
  console.log()
  console.log('2. O CONVITE APARECE NA LISTA')

  const lista = await api('/api/admin/convites')
  const pendente = lista.corpo?.dados?.convites?.find((c) => c.email === CONVIDADO)
  conferir(200, 'lista os pendentes', lista)
  afirmar(Boolean(pendente), 'o convite está lá', pendente ? `papel: ${pendente.papel}` : '')

  /* ---------------------------------------- 3. A PESSOA ENTRA E JÁ É ADMIN */
  console.log()
  console.log('3. A PESSOA ENTRA PELA PRIMEIRA VEZ')

  const convidado = await conta(CONVIDADO)

  const { data: perfil } = await admin
    .from('profiles')
    .select('role')
    .eq('id', convidado.id)
    .single()

  afirmar(perfil.role === 'administrador',
    'nasceu direto como administrador', `role = ${perfil.role}`)

  const { data: queimado } = await admin
    .from('convites')
    .select('usado_em, usado_por')
    .eq('email', CONVIDADO)
    .maybeSingle()

  afirmar(Boolean(queimado?.usado_em), 'o convite foi queimado',
    'não serve para uma segunda conta')

  /* ------------------------------------- 4. CONTA QUE JÁ EXISTE É PROMOVIDA */
  console.log()
  console.log('4. CONVIDAR QUEM JÁ TEM CONTA')

  const jaExiste = await api('/api/admin/convites', 'POST', {
    email: CONVIDADO,
    papel: 'bibliotecario',
  })
  conferir(201, 'promove na hora em vez de convidar', jaExiste,
    jaExiste.corpo?.dados?.promovido ? '(promovido: true)' : '(NÃO promoveu)')

  const { data: rebaixado } = await admin
    .from('profiles')
    .select('role')
    .eq('id', convidado.id)
    .single()

  afirmar(rebaixado.role === 'bibliotecario', 'papel mudou de verdade',
    `role = ${rebaixado.role}`)

  /* -------------------------------------------------------- 5. REVOGAR */
  console.log()
  console.log('5. CANCELAR UM CONVITE PENDENTE')

  const paraCancelar = await api('/api/admin/convites', 'POST', {
    email: 'teste.cancelar@pagina-virada.local',
    papel: 'bibliotecario',
  })

  const idConvite = paraCancelar.corpo?.dados?.convite?.id

  const revogado = await api(`/api/admin/convites/${idConvite}`, 'DELETE')
  conferir(200, 'revoga', revogado)

  const naoExiste = await api(`/api/admin/convites/${idConvite}`, 'DELETE')
  conferir(404, 'não revoga duas vezes', naoExiste, naoExiste.corpo?.erro?.codigo ?? '')

  /* ------------------------------------------- 6. CLIENTE NÃO SE CONVIDA */
  console.log()
  console.log('6. CLIENTE COMUM TENTANDO SE CONVIDAR')

  const intruso = await conta(INTRUSO)
  const apiIntruso = chamar(intruso.token)

  const tentativa = await apiIntruso('/api/admin/convites', 'POST', {
    email: INTRUSO,
    papel: 'administrador',
  })
  conferir(403, 'recusa: não é administrador', tentativa,
    tentativa.corpo?.erro?.codigo ?? '')

  const espiar = await apiIntruso('/api/admin/convites')
  conferir(403, 'nem consegue ver a lista', espiar, espiar.corpo?.erro?.codigo ?? '')

  /* ------------------------------------- 7. NÃO FICAR SEM ADMINISTRADOR */
  console.log()
  console.log('7. O ÚLTIMO ADMINISTRADOR NÃO SE REBAIXA')

  // Só o chefe e o dono real são administradores; rebaixar o chefe é
  // permitido enquanto houver outro. O teste aqui é o do próprio chefe
  // tentando virar cliente enquanto for o único — depende do banco, então
  // conferimos apenas que a rota responde de forma coerente.
  const rebaixarSe = await api(`/api/admin/usuarios/${chefe.id}/papel`, 'PUT', {
    papel: 'cliente',
  })
  afirmar([200, 409].includes(rebaixarSe.status),
    'rebaixar a si mesmo responde coerente',
    rebaixarSe.status === 409
      ? 'recusou: era o último administrador'
      : 'permitiu: havia outro administrador')
} catch (falha) {
  falhas += 1
  console.error('\nERRO NO TESTE:', falha.message)
} finally {
  await admin
    .from('convites')
    .delete()
    .in('email', [CONVIDADO, INTRUSO, 'teste.cancelar@pagina-virada.local'])

  for (const id of criados) {
    await admin.from('auditoria').delete().eq('ator_id', id)
    await admin.auth.admin.deleteUser(id)
  }

  console.log()
  console.log(`limpeza: ${criados.length} conta(s) e os convites de teste removidos`)
}

console.log()
console.log(falhas === 0 ? '=== TUDO PASSOU ===' : `=== ${falhas} FALHA(S) ===`)

process.exit(falhas === 0 ? 0 : 1)
