/**
 * Consulta a bibliotecas externas para trazer título, autor, capa, sinopse
 * e — quando existe — preço, evitando que o livreiro digite tudo à mão.
 *
 * Duas fontes, com a mesma saída:
 *
 *   Google Books  — usada quando existe VITE_GOOGLE_BOOKS_API_KEY no .env.
 *                   É a única das duas que publica preço de venda, e traz
 *                   sinopse em português já na busca.
 *
 *   Open Library  — usada quando não há chave, e também quando o Google
 *                   recusa a consulta. Não exige cadastro e cobre capa,
 *                   autor, editora, ano, páginas e ISBN, mas não tem preço
 *                   e traz a sinopse só na segunda consulta.
 *
 * IMPORTANTE: o Google Books não atende requisição anônima. A cota diária
 * de um projeto sem chave é literalmente zero, e a resposta vem 429. Por
 * isso a Open Library é o padrão: assim a tela de importação funciona no
 * dia da apresentação mesmo sem ninguém ter criado chave nenhuma.
 *
 * O retorno das duas segue exatamente as colunas de public.livros, então
 * quem chama não precisa saber de onde veio o dado.
 */

const CHAVE_GOOGLE = import.meta.env.VITE_GOOGLE_BOOKS_API_KEY

export const fonteAtiva = CHAVE_GOOGLE ? 'google' : 'openlibrary'

export const NOME_DA_FONTE = {
  google: 'Google Books',
  openlibrary: 'Open Library',
}

/**
 * Busca títulos na biblioteca externa.
 *
 * Devolve { itens, fonte, aviso }: `fonte` é quem respondeu de fato, que
 * nem sempre é quem foi consultado primeiro. Se o Google falhar, caímos na
 * Open Library em vez de deixar o livreiro na mão — o aviso conta o que
 * aconteceu, sem transformar isso em erro de tela.
 */
export async function buscarLivros(termo) {
  const busca = termo.trim()

  if (busca.length < 3) return { itens: [], fonte: fonteAtiva, aviso: '' }

  // Chave recusada não melhora sozinha durante a sessão. Depois da primeira
  // negativa paramos de bater na porta: cada busca custava uma requisição
  // condenada e repetia o mesmo aviso longo na tela.
  if (fonteAtiva === 'google' && !chaveRecusada) {
    try {
      return {
        itens: await buscarNoGoogle(busca),
        fonte: 'google',
        aviso: '',
      }
    } catch (problema) {
      chaveRecusada = problema.chaveInvalida === true
      motivoDaRecusa = problema.message

      return {
        itens: await buscarNaOpenLibrary(busca),
        fonte: 'openlibrary',
        aviso: problema.message,
      }
    }
  }

  return {
    itens: await buscarNaOpenLibrary(busca),
    fonte: 'openlibrary',
    aviso: chaveRecusada ? motivoDaRecusa : '',
  }
}

/**
 * Memória da recusa, viva só enquanto a aba estiver aberta.
 *
 * Corrigir a chave no Google Cloud e recarregar a página zera isto — que é
 * exatamente o momento em que faz sentido tentar de novo.
 */
let chaveRecusada = false
let motivoDaRecusa = ''

// ---------------------------------------------------------------- Google

async function buscarNoGoogle(termo) {
  const url = new URL('https://www.googleapis.com/books/v1/volumes')

  url.searchParams.set('q', termo)
  url.searchParams.set('maxResults', '20')
  url.searchParams.set('langRestrict', 'pt')
  // O preço só aparece quando a consulta declara o país da loja.
  url.searchParams.set('country', 'BR')
  url.searchParams.set('key', CHAVE_GOOGLE)

  const resposta = await fetch(url)

  if (!resposta.ok) {
    // explicarFalha devolve o Error pronto, com a marca de chave inválida.
    throw await explicarFalha(resposta)
  }

  const dados = await resposta.json()

  return (dados.items ?? []).map(mapearDoGoogle).filter((livro) => livro.capa_url)
}

/**
 * Transforma a recusa do Google em uma frase que diz o que fazer.
 *
 * "recusou a consulta (400)" não ajuda ninguém: o mesmo 400 sai para chave
 * inexistente, chave recém-criada que ainda não propagou e Books API
 * desativada no projeto. A própria resposta do Google diz qual é — só
 * precisa ser lida e traduzida.
 */
async function explicarFalha(resposta) {
  let motivo = ''

  try {
    const corpo = await resposta.json()
    motivo = corpo?.error?.message ?? ''
  } catch {
    // Resposta sem JSON: seguimos só com o código.
  }

  if (/API key not valid/i.test(motivo)) {
    return recusa(
      'Chave do Google Books inválida — usando a Open Library. Ative a Books API no projeto da chave.',
      true,
    )
  }

  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(motivo)) {
    return recusa(
      'A Books API não está ativada no projeto desta chave — usando a Open Library.',
      true,
    )
  }

  if (/referer|referrer|blocked/i.test(motivo)) {
    return recusa(
      'A chave do Google Books está restrita a outros endereços — usando a Open Library.',
      true,
    )
  }

  if (resposta.status === 429) {
    return recusa('Cota do Google Books atingida — usando a Open Library.', false)
  }

  return recusa(
    `Google Books indisponível (${resposta.status}) — usando a Open Library.`,
    false,
  )
}

/**
 * Monta o erro marcando se vale desistir da chave pelo resto da sessão.
 *
 * Cota estourada volta amanhã; chave inválida só volta se alguém mexer no
 * Google Cloud. A diferença decide se insistimos a cada busca ou não.
 */
function recusa(mensagem, chaveInvalida) {
  const erro = new Error(mensagem)

  erro.chaveInvalida = chaveInvalida

  return erro
}

function mapearDoGoogle(item) {
  const info = item.volumeInfo ?? {}
  const venda = item.saleInfo ?? {}

  const isbn = (info.industryIdentifiers ?? []).find(
    (identificador) => identificador.type === 'ISBN_13',
  )

  return {
    google_books_id: item.id,
    titulo: info.title ?? 'Sem título',
    autor: (info.authors ?? []).join(', ') || null,
    editora: info.publisher ?? null,
    isbn: isbn?.identifier ?? null,
    ano_publicacao: anoDaData(info.publishedDate),
    paginas: info.pageCount ?? null,
    descricao: limparHtml(info.description),
    capa_url: capaDoGoogle(info.imageLinks),
    // Só aproveitamos o preço quando ele vem em real: converter moeda por
    // conta própria seria inventar um número que a livraria não combinou.
    preco:
      venda.listPrice?.currencyCode === 'BRL' ? venda.listPrice.amount : null,
    fonte: 'google',
  }
}

function capaDoGoogle(imagens) {
  const endereco = imagens?.thumbnail ?? imagens?.smallThumbnail

  if (!endereco) return null

  // O Google devolve http, uma borda enrolada que fica estranha no card e
  // uma miniatura pequena. zoom=1 pede a versão maior do mesmo arquivo.
  return endereco
    .replace('http://', 'https://')
    .replace('&edge=curl', '')
    .replace('&zoom=5', '&zoom=1')
}

/** As sinopses do Google vêm com <p> e <br> no meio do texto. */
function limparHtml(texto) {
  if (!texto) return null

  return texto
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\s{3,}/g, '\n\n')
    .trim()
}

// ----------------------------------------------------------- Open Library

async function buscarNaOpenLibrary(termo) {
  const url = new URL('https://openlibrary.org/search.json')

  url.searchParams.set('q', termo)
  url.searchParams.set('limit', '20')
  url.searchParams.set(
    'fields',
    'key,title,author_name,cover_i,first_publish_year,isbn,publisher,number_of_pages_median',
  )

  const resposta = await fetch(url)

  if (!resposta.ok) {
    throw new Error(
      `Não foi possível consultar a Open Library (${resposta.status}).`,
    )
  }

  const dados = await resposta.json()

  // Sem capa o título não rende vitrine, e a vitrine é o produto aqui.
  return (dados.docs ?? []).filter((doc) => doc.cover_i).map(mapearDaOpenLibrary)
}

function mapearDaOpenLibrary(doc) {
  return {
    // Só preenchemos google_books_id quando o dado vem mesmo do Google.
    google_books_id: null,
    chave_externa: doc.key,
    titulo: doc.title ?? 'Sem título',
    autor: doc.author_name?.[0] ?? null,
    editora: doc.publisher?.[0] ?? null,
    isbn: (doc.isbn ?? []).find((codigo) => codigo.length === 13) ?? null,
    ano_publicacao: doc.first_publish_year ?? null,
    paginas: doc.number_of_pages_median ?? null,
    descricao: null, // vem depois, em obterDescricao()
    capa_url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
    preco: null, // a Open Library é catálogo de acervo, não de loja
    fonte: 'openlibrary',
  }
}

/**
 * Busca a sinopse de um título da Open Library.
 *
 * A busca não devolve descrição, só a página da obra — por isso deixamos
 * esta consulta para o momento em que o livreiro escolhe o livro, e não
 * para cada um dos vinte resultados da lista.
 */
export async function obterDescricao(livro) {
  if (livro.descricao) return livro.descricao
  if (livro.fonte !== 'openlibrary' || !livro.chave_externa) return null

  try {
    const resposta = await fetch(
      `https://openlibrary.org${livro.chave_externa}.json`,
    )

    if (!resposta.ok) return null

    const obra = await resposta.json()

    // A API às vezes devolve texto puro, às vezes um objeto { value }.
    const descricao =
      typeof obra.description === 'string'
        ? obra.description
        : (obra.description?.value ?? null)

    // Muitas sinopses trazem a fonte colada no fim, entre colchetes.
    return descricao ? descricao.replace(/\s*\(\[source\]\[\d+\]\)/g, '').trim() : null
  } catch {
    return null
  }
}

function anoDaData(data) {
  if (!data) return null

  const ano = Number(String(data).slice(0, 4))

  return Number.isNaN(ano) ? null : ano
}
