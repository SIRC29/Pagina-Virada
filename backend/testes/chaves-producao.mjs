import 'dotenv/config'
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { cifrar, digerir } from '../src/utilitarios/criptografia.js'
import { gerarCodigo } from '../src/utilitarios/codigo.js'

/**
 * A instância publicada usa as MESMAS chaves de criptografia que esta?
 *
 *   API_URL=https://seu-backend.vercel.app node testes/chaves-producao.mjs
 *
 * A pergunta importa mais do que parece. `CHAVE_CRIPTOGRAFIA` e
 * `PIMENTA_CODIGO` não são configuração: são a única forma de ler os códigos
 * de retirada já gravados. Publicar com chaves diferentes das que geraram os
 * códigos existentes deixa clientes sem conseguir retirar o próprio livro, e
 * não há como descobrir isso olhando log — o sintoma aparece no balcão.
 *
 * O teste grava um código com a chave DAQUI e pede à instância publicada que
 * o devolva. Se as chaves baterem, ela decifra. Se não, falha.
 *
 * Não altera nada: cria uma reserva de teste e apaga no fim.
 */

const API = process.env.API_URL

if (!API) {
  console.error('Informe a URL publicada:\n  API_URL=https://... node testes/chaves-producao.mjs')
  process.exit(1)
}

const EMAIL = 'teste.chaves@pagina-virada.local'

const anonKey = fs
  .readFileSync(new URL('../../frontend/.env', import.meta.url), 'utf8')
  .match(/VITE_SUPABASE_ANON_KEY=(.+)/)[1]
  .trim()

const admin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
)

let usuarioId = null
let reservaId = null
let falhas = 0

try {
  const { data: antigos } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 })
  for (const u of antigos.users) {
    if (u.email === EMAIL) await admin.auth.admin.deleteUser(u.id)
  }

  const senha = 'Teste!' + Math.random().toString(36).slice(2, 14)
  const { data: criado } = await admin.auth.admin.createUser({
    email: EMAIL,
    password: senha,
    email_confirm: true,
  })

  usuarioId = criado.user.id

  const publico = createClient(process.env.SUPABASE_URL, anonKey, {
    auth: { persistSession: false },
  })

  const { data: sessao } = await publico.auth.signInWithPassword({
    email: EMAIL,
    password: senha,
  })

  const { data: livro } = await admin
    .from('livros')
    .select('id, preco')
    .not('preco', 'is', null)
    .limit(1)
    .single()

  // Grava uma reserva cifrada com as chaves DESTE ambiente, sem passar por
  // API nenhuma — é o equivalente a um código antigo já no banco.
  const codigo = gerarCodigo()

  const { data: reserva, error } = await admin
    .from('reservas')
    .insert({
      livro_id: livro.id,
      usuario_id: usuarioId,
      data_retirada: new Date().toLocaleDateString('en-CA'),
      quantidade: 1,
      nome_contato: 'Teste de Chaves',
      email_contato: EMAIL,
      telefone_contato: '48999990000',
      preco_unitario: livro.preco,
      valor_total: livro.preco,
      valor_sinal: livro.preco,
      forma_pagamento: 'integral',
      codigo_cifrado: cifrar(codigo),
      codigo_hash: digerir(codigo),
      status: 'aguardando_pagamento',
    })
    .select('id')
    .single()

  if (error) throw new Error('não gravei a reserva: ' + error.message)

  reservaId = reserva.id

  console.log('código gravado aqui       :', codigo)

  // Agora a instância publicada precisa decifrar isso.
  const r = await fetch(`${API}/api/reservas/${reservaId}/codigo`, {
    headers: { Authorization: 'Bearer ' + sessao.session.access_token },
  })

  const corpo = await r.json().catch(() => null)
  const devolvido = corpo?.dados?.codigo

  console.log('código lido pela publicada:', devolvido ?? `(falhou — ${r.status})`)
  console.log()

  const iguais = devolvido === codigo

  if (!iguais) falhas += 1

  console.log(
    iguais
      ? '✓ As chaves são AS MESMAS. Códigos já gravados continuam válidos.'
      : '✗ As chaves são DIFERENTES. Todo código de retirada já gravado ficou\n' +
        '  ilegível para a instância publicada — inclusive os de clientes reais.\n' +
        '  Copie CHAVE_CRIPTOGRAFIA e PIMENTA_CODIGO do backend/.env local para\n' +
        '  as variáveis de ambiente da Vercel e publique de novo.',
  )
} catch (falha) {
  falhas += 1
  console.error('ERRO:', falha.message)
} finally {
  if (reservaId) await admin.from('reservas').delete().eq('id', reservaId)
  if (usuarioId) await admin.auth.admin.deleteUser(usuarioId)
  console.log('\nlimpeza: reserva e conta de teste removidas')
}

process.exit(falhas === 0 ? 0 : 1)
