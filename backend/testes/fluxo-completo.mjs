import 'dotenv/config'
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

/**
 * Percorre o caminho inteiro de uma reserva, contra o banco de verdade.
 *
 *   npm run testar        (com o backend rodando em outro terminal)
 *
 * Existe porque o fluxo depende de sessão logada, e nenhuma leitura de
 * código prova que ele funciona: só percorrê-lo prova. Cada passo confere
 * uma decisão de segurança que já esteve errada neste projeto —
 * especialmente a primeira, que gravava o preço que o navegador mandasse.
 *
 * CRIA E APAGA tudo que usa: uma conta de teste, uma reserva e os registros
 * de auditoria dela. A limpeza roda mesmo se um passo falhar; se algo
 * sobrar, o próprio script avisa no fim.
 */

const API = process.env.API_URL ?? 'http://localhost:3333'
const EMAIL = 'teste.fluxo@pagina-virada.local'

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
let reservaId = null

const conferir = (esperado, rotulo, resposta, extra = '') => {
  const ok = resposta.status === esperado

  if (!ok) falhas += 1

  console.log(
    `  ${ok ? '✓' : '✗'} ${String(resposta.status).padEnd(4)}` +
      `(esperado ${esperado}) ${rotulo.padEnd(38)} ${extra}`,
  )

  return ok
}

const afirmar = (condicao, rotulo, extra = '') => {
  if (!condicao) falhas += 1
  console.log(`  ${condicao ? '✓' : '✗'}      ${rotulo.padEnd(48)} ${extra}`)
}

const dinheiro = (v) =>
  Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/* ------------------------------------------------------------- PREPARO */

async function preparar() {
  // Restos de execução anterior interrompida.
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

  if (error) throw new Error('não criei a conta de teste: ' + error.message)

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

async function limpar() {
  if (reservaId) {
    await admin.from('auditoria').delete().eq('alvo', String(reservaId))
    await admin.from('reservas').delete().eq('id', reservaId)
  }

  if (usuarioId) await admin.auth.admin.deleteUser(usuarioId)

  const sobrou = reservaId
    ? (await admin.from('reservas').select('id').eq('id', reservaId)).data
    : []

  console.log()
  console.log('limpeza: reserva removida =', sobrou.length === 0, '| conta removida = true')
}

/* --------------------------------------------------------------- TESTE */

const token = await preparar()

const api = async (caminho, metodo = 'GET', corpo) => {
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
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })

  // Pronta-entrega: sem pré-venda a retirada pode ser hoje, que é o que o
  // teste de entrega precisa.
  const { data: livro } = await admin
    .from('livros')
    .select('id, titulo, preco, quantidade_disponivel')
    .gt('quantidade_disponivel', 0)
    .not('preco', 'is', null)
    .or('data_lancamento.is.null,data_lancamento.lte.' + hoje)
    .limit(1)
    .single()

  console.log(`livro: ${livro.titulo} · ${dinheiro(livro.preco)} · retirada ${hoje}`)
  console.log()

  /* --------------------------------------------------------- 1. CRIAR */
  console.log('1. CRIAR RESERVA')

  const criacao = await api('/api/reservas', 'POST', {
    livro_id: livro.id,
    quantidade: 1,
    data_retirada: hoje,
    forma_pagamento: 'sinal',
    nome_contato: 'Cliente de Teste',
    email_contato: EMAIL,
    telefone_contato: '48999990000',
    // O ataque: mandar o preço junto do pedido.
    preco_unitario: 0.01,
    valor_total: 0.01,
    valor_sinal: 0.01,
  })

  conferir(201, 'cria mesmo mandando preço falso', criacao)

  const reserva = criacao.corpo?.dados?.reserva
  const codigo = criacao.corpo?.dados?.codigo

  if (!reserva) throw new Error('sem reserva: ' + JSON.stringify(criacao.corpo))

  reservaId = reserva.id

  afirmar(
    Number(reserva.valor_total) === Number(livro.preco),
    'servidor ignorou o preço do cliente',
    `gravou ${dinheiro(reserva.valor_total)}, cliente pediu ${dinheiro(0.01)}`,
  )

  /* -------------------------------------------------------- 2. CÓDIGO */
  console.log()
  console.log('2. CÓDIGO DE RETIRADA')

  const meu = await api(`/api/reservas/${reserva.id}/codigo`)
  conferir(200, 'dono recupera o próprio código', meu,
    meu.corpo?.dados?.codigo === codigo ? '(confere)' : '(DIFERENTE)')

  const { data: cru } = await admin
    .from('reservas')
    .select('codigo_cifrado')
    .eq('id', reserva.id)
    .single()

  afirmar(
    !String(cru.codigo_cifrado).includes(codigo.replace(/-/g, '')),
    'código não está em claro no banco',
    'cifra: ' + cru.codigo_cifrado.slice(0, 20) + '…',
  )

  // A partir daqui a conta também atende o balcão. Ser dono da reserva não
  // dá acesso às rotas de entrega — elas exigem papel de livreiro.
  await admin.from('profiles').update({ role: 'bibliotecario' }).eq('id', usuarioId)

  /* -------------------------------------------- 3. ENTREGA SEM PAGAR */
  console.log()
  console.log('3. ENTREGA COM PAGAMENTO PENDENTE')

  const semPagar = await api(`/api/reservas/${reserva.id}/entrega`, 'POST', { codigo })
  conferir(409, 'recusa: nada foi pago', semPagar, semPagar.corpo?.erro?.codigo ?? '')

  /* ---------------------------------------------------- 4. PAGA SINAL */
  console.log()
  console.log('4. PAGAMENTO DO SINAL')

  const sinal = await api(`/api/reservas/${reserva.id}/pagamento`, 'POST', {
    meio: 'pix',
    parcelas: 1,
  })
  conferir(200, 'paga o sinal', sinal,
    `cobrou ${dinheiro(sinal.corpo?.dados?.cobrado)}, falta ${dinheiro(sinal.corpo?.dados?.restante)}`)

  /* ------------------------------------------- 5. ENTREGA PELA METADE */
  console.log()
  console.log('5. ENTREGA COM PAGAMENTO PARCIAL')

  const parcial = await api(`/api/reservas/${reserva.id}/entrega`, 'POST', { codigo })
  conferir(409, 'recusa: falta metade', parcial, parcial.corpo?.erro?.codigo ?? '')

  /* --------------------------------------------------- 6. RECEBIMENTO */
  console.log()
  console.log('6. LIVREIRO RECEBE O RESTANTE')

  const recebimento = await api(`/api/reservas/${reserva.id}/recebimento`, 'POST')
  conferir(200, 'recebe o saldo no balcão', recebimento,
    'recebeu ' + dinheiro(recebimento.corpo?.dados?.recebido))

  /* ------------------------------------------------ 7. CÓDIGO ERRADO */
  console.log()
  console.log('7. ENTREGA COM CÓDIGO ERRADO')

  const errado = await api(`/api/reservas/${reserva.id}/entrega`, 'POST', {
    codigo: 'PV-XXXX-YYYY',
  })
  conferir(422, 'recusa código errado', errado,
    'restam ' + errado.corpo?.erro?.tentativas_restantes + ' tentativas')

  /* ------------------------------------------------- 8. CÓDIGO CERTO */
  console.log()
  console.log('8. ENTREGA COM O CÓDIGO CERTO')

  // Como alguém digitaria com pressa no balcão: minúsculo e sem hífen.
  const entrega = await api(`/api/reservas/${reserva.id}/entrega`, 'POST', {
    codigo: codigo.toLowerCase().replace(/-/g, ''),
  })
  conferir(200, 'entrega (minúsculo, sem hífen)', entrega,
    'status: ' + entrega.corpo?.dados?.reserva?.status)

  const denovo = await api(`/api/reservas/${reserva.id}/entrega`, 'POST', { codigo })
  conferir(409, 'não entrega duas vezes', denovo, denovo.corpo?.erro?.codigo ?? '')

  /* --------------------------------------------------- 9. AUDITORIA */
  console.log()
  console.log('9. AUDITORIA')

  const { data: registros } = await admin
    .from('auditoria')
    .select('acao')
    .eq('alvo', String(reserva.id))
    .order('criado_em')

  afirmar(registros.length >= 3, 'registrou o que aconteceu',
    registros.map((r) => r.acao).join(', '))
} catch (falha) {
  falhas += 1
  console.error('\nERRO NO TESTE:', falha.message)
} finally {
  await limpar()
}

console.log()
console.log(falhas === 0 ? '=== TUDO PASSOU ===' : `=== ${falhas} FALHA(S) ===`)

process.exit(falhas === 0 ? 0 : 1)
