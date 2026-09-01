import 'dotenv/config'
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

/**
 * Ataca o próprio sistema com credencial de cliente legítimo.
 *
 *   npm run testar:seguranca
 *
 * Existe por causa de uma lição cara. Durante meses o schema trazia
 *
 *     revoke update (role) on public.profiles from authenticated;
 *
 * e a documentação afirmava que aquilo impedia escalada de privilégio. Não
 * impedia: privilégio de coluna no Postgres é aditivo ao de tabela, e o
 * comando rodava sem erro sem proteger nada. Qualquer cliente cadastrado
 * virava administrador com um PATCH.
 *
 * Ninguém tinha tentado. Comando que roda sem erro não é comando que
 * funciona — controle de acesso só está verificado quando alguém tenta
 * passar por cima dele com credencial de verdade. É o que este arquivo faz.
 *
 * Cria uma conta de teste e apaga no fim, mesmo se algo falhar.
 */

const EMAIL = 'teste.seguranca@pagina-virada.local'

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
let usuarioId = null

/** Espera que o ataque seja RECUSADO. */
const bloqueado = async (rotulo, executar) => {
  const r = await executar()
  const corpo = await r.text()
  const ok = !r.ok

  if (!ok) falhas += 1

  console.log(
    `  ${ok ? '✓ bloqueado' : '✗ PERMITIDO'}  ${String(r.status).padEnd(4)} ${rotulo.padEnd(40)}` +
      (ok ? corpo.slice(0, 44).replace(/\s+/g, ' ') : '  ← BRECHA ABERTA'),
  )
}

/** Espera que a operação legítima CONTINUE funcionando. */
const permitido = async (rotulo, executar) => {
  const r = await executar()
  await r.text()
  const ok = r.ok

  if (!ok) falhas += 1

  console.log(`  ${ok ? '✓ funciona ' : '✗ QUEBROU  '}  ${String(r.status).padEnd(4)} ${rotulo}`)
}

async function preparar() {
  const { data: contas } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  for (const u of contas.users) {
    if (u.email === EMAIL) await admin.auth.admin.deleteUser(u.id)
  }

  const senha = 'Teste!' + Math.random().toString(36).slice(2, 14)

  const { data: criado, error } = await admin.auth.admin.createUser({
    email: EMAIL,
    password: senha,
    email_confirm: true,
  })

  if (error) throw new Error('não criei a conta: ' + error.message)

  usuarioId = criado.user.id

  const publico = createClient(process.env.SUPABASE_URL, anonKey, {
    auth: { persistSession: false },
  })

  const { data: sessao, error: falhaLogin } = await publico.auth.signInWithPassword({
    email: EMAIL,
    password: senha,
  })

  if (falhaLogin) throw new Error('não loguei: ' + falhaLogin.message)

  return sessao.session.access_token
}

const token = await preparar()

/** Fala com o PostgREST como o navegador falaria — sem passar pelo backend. */
const rest = (caminho, opcoes = {}) =>
  fetch(process.env.SUPABASE_URL + '/rest/v1/' + caminho, {
    ...opcoes,
    headers: {
      apikey: anonKey,
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
  })

try {
  console.log('ATAQUES — token de cliente comum, direto no banco')
  console.log()

  await bloqueado('virar administrador', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'administrador' }),
    }))

  await bloqueado('virar bibliotecário', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'bibliotecario' }),
    }))

  await bloqueado('mexer no próprio ativo', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ativo: false }),
    }))

  await bloqueado('promover junto do telefone', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ telefone: '48999990000', role: 'administrador' }),
    }))

  await bloqueado('ler o código cifrado', () =>
    rest('reservas?select=codigo_cifrado&limit=1'))

  await bloqueado('ler reservas com select *', () => rest('reservas?select=*&limit=1'))

  await bloqueado('criar reserva a R$ 0,01', () =>
    rest('reservas', {
      method: 'POST',
      body: JSON.stringify({
        livro_id: 1,
        usuario_id: usuarioId,
        data_retirada: '2027-01-01',
        quantidade: 1,
        valor_total: 0.01,
      }),
    }))

  await bloqueado('marcar reserva como paga', () =>
    rest('reservas?id=eq.1', {
      method: 'PATCH',
      body: JSON.stringify({ valor_pago: 0.01, status: 'confirmada' }),
    }))

  await bloqueado('marcar livro como retirado', () =>
    rest('reservas?id=eq.1', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'retirada' }),
    }))

  await bloqueado('apagar reserva alheia', () =>
    rest('reservas?id=eq.1', { method: 'DELETE' }))

  await bloqueado('escrever na auditoria', () =>
    rest('auditoria', {
      method: 'POST',
      body: JSON.stringify({ acao: 'inventado', alvo: '1' }),
    }))

  console.log()
  console.log('O QUE O CLIENTE PRECISA CONTINUAR PODENDO')
  console.log()

  await permitido('ler o próprio perfil', () =>
    rest(`profiles?id=eq.${usuarioId}&select=nome,role`))

  await permitido('mudar o próprio telefone', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ telefone: '48988887777' }),
    }))

  await permitido('mudar o próprio tema', () =>
    rest(`profiles?id=eq.${usuarioId}`, {
      method: 'PATCH',
      body: JSON.stringify({ tema: 'escuro' }),
    }))

  await permitido('ver a vitrine', () => rest('livros?select=titulo&limit=1'))

  await permitido('listar as próprias reservas', () =>
    rest('reservas?select=id,status,valor_total&limit=5'))

  await permitido('ver a agenda do balcão (contagens)', () =>
    rest('rpc/retiradas_por_dia', {
      method: 'POST',
      body: JSON.stringify({ p_inicio: '2026-09-01', p_fim: '2026-09-30', p_livro_id: null }),
    }))

  // Última conferência: o papel realmente não mudou no banco.
  const { data: perfil } = await admin
    .from('profiles')
    .select('role, ativo')
    .eq('id', usuarioId)
    .single()

  const intacto = perfil.role === 'cliente' && perfil.ativo === true

  if (!intacto) falhas += 1

  console.log()
  console.log(
    `  ${intacto ? '✓' : '✗'} depois de tudo, a conta continua: role=${perfil.role}, ativo=${perfil.ativo}`,
  )
} catch (falha) {
  falhas += 1
  console.error('\nERRO NO TESTE:', falha.message)
} finally {
  if (usuarioId) await admin.auth.admin.deleteUser(usuarioId)
  console.log('\nlimpeza: conta de teste removida')
}

console.log()
console.log(falhas === 0 ? '=== NENHUMA BRECHA ===' : `=== ${falhas} PROBLEMA(S) ===`)

process.exit(falhas === 0 ? 0 : 1)
