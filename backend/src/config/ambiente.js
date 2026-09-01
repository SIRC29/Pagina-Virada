import 'dotenv/config'
import { z } from 'zod'

/**
 * Lê e confere as variáveis de ambiente — uma vez, na subida.
 *
 * A alternativa seria espalhar `process.env.X` pelo código e descobrir que
 * falta um segredo só quando alguém tentar reservar um livro às onze da
 * noite. Aqui o servidor se recusa a subir, dizendo exatamente o que falta.
 *
 * Uma chave de criptografia mal formada é pior que ausente: cifra tudo hoje
 * e não decifra amanhã. Por isso conferimos o TAMANHO em bytes, não só a
 * presença.
 */

/** 32 bytes em base64 — o que o AES-256 e o SHA-256 esperam. */
const segredoDe32Bytes = (nome) =>
  z
    .string(`${nome} é obrigatória.`)
    .min(1, `${nome} é obrigatória.`)
    .refine(
      (valor) => Buffer.from(valor, 'base64').length === 32,
      `${nome} precisa ter 32 bytes em base64. Gere uma com: npm run chave`,
    )

const esquema = z.object({
  SUPABASE_URL: z
    .string()
    .url('SUPABASE_URL precisa ser uma URL completa.')
    // A mesma armadilha que já derrubou o login com Google uma vez: com
    // /rest/v1 colado no fim, tudo aqui monta endereço errado.
    .refine(
      (valor) => !valor.includes('/rest/'),
      'SUPABASE_URL é só o domínio do projeto, sem /rest/v1 no fim.',
    ),

  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(20, 'SUPABASE_SERVICE_ROLE_KEY é obrigatória (Project Settings → API Keys).'),

  CHAVE_CRIPTOGRAFIA: segredoDe32Bytes('CHAVE_CRIPTOGRAFIA'),
  PIMENTA_CODIGO: segredoDe32Bytes('PIMENTA_CODIGO'),

  PORTA: z.coerce.number().int().positive().default(3333),

  ORIGENS_PERMITIDAS: z
    .string()
    .default('http://localhost:5173')
    .transform((valor) =>
      valor
        .split(',')
        .map((origem) => origem.trim())
        .filter(Boolean),
    ),
})

const resultado = esquema.safeParse(process.env)

if (!resultado.success) {
  const problemas = resultado.error.issues
    .map((falha) => `  • ${falha.path.join('.') || 'ambiente'}: ${falha.message}`)
    .join('\n')

  console.error(
    '\nO backend não pode subir: faltam variáveis de ambiente.\n\n' +
      problemas +
      '\n\nCopie backend/.env.example para backend/.env e preencha.\n',
  )

  process.exit(1)
}

const ambiente = Object.freeze({
  ...resultado.data,
  producao: process.env.NODE_ENV === 'production',
})

export default ambiente
