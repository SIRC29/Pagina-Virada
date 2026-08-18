/**
 * Consulta a bibliotecas externas para trazer título, autor, capa e descrição
 * reais, evitando que o livreiro digite tudo à mão ao cadastrar um exemplar.
 *
 * Duas fontes, com a mesma saída:
 *
 *   Google Books  — usada quando existe VITE_GOOGLE_BOOKS_API_KEY no .env.
 *                   Traz descrições em português e é a fonte prevista no
 *                   projeto (a coluna livros.google_books_id existe por isso).
 *
 *   Open Library  — usada quando não há chave. Não exige cadastro e cobre
 *                   capa, autor, editora, ano e ISBN, mas as descrições são
 *                   irregulares e muitas vezes só existem em inglês.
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

/** Busca títulos na biblioteca externa configurada. */
export async function buscarLivros(termo) {
  const busca = termo.trim()

  if (busca.length < 3) return []

  return fonteAtiva === 'google'
    ? buscarNoGoogle(busca)
    : buscarNaOpenLibrary(busca)
}

// ---------------------------------------------------------------- Google

async function buscarNoGoogle(termo) {
  const url = new URL('https://www.googleapis.com/books/v1/volumes')

  url.searchParams.set('q', termo)
  url.searchParams.set('maxResults', '12')
  url.searchParams.set('langRestrict', 'pt')
  url.searchParams.set('key', CHAVE_GOOGLE)

  const resposta = await fetch(url)

  if (!resposta.ok) {
    throw new Error(
      resposta.status === 429
        ? 'A cota diária do Google Books foi atingida.'
        : `Não foi possível consultar o Google Books (${resposta.status}).`,
    )
  }

  const dados = await resposta.json()

  return (dados.items ?? []).map(mapearDoGoogle)
}

function mapearDoGoogle(item) {
  const info = item.volumeInfo ?? {}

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
    descricao: info.description ?? null,
    capa_url: capaDoGoogle(info.imageLinks),
    fonte: 'google',
  }
}

function capaDoGoogle(imagens) {
  const endereco = imagens?.thumbnail ?? imagens?.smallThumbnail

  if (!endereco) return null

  // O Google devolve http e uma borda enrolada que fica estranha no card.
  return endereco.replace('http://', 'https://').replace('&edge=curl', '')
}

// ----------------------------------------------------------- Open Library

async function buscarNaOpenLibrary(termo) {
  const url = new URL('https://openlibrary.org/search.json')

  url.searchParams.set('q', termo)
  url.searchParams.set('limit', '12')
  url.searchParams.set(
    'fields',
    'key,title,author_name,cover_i,first_publish_year,isbn,publisher,language',
  )

  const resposta = await fetch(url)

  if (!resposta.ok) {
    throw new Error(
      `Não foi possível consultar a Open Library (${resposta.status}).`,
    )
  }

  const dados = await resposta.json()

  return (dados.docs ?? [])
    .filter((doc) => doc.cover_i)
    .map(mapearDaOpenLibrary)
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
    descricao: null, // vem depois, em obterDescricao()
    capa_url: `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`,
    fonte: 'openlibrary',
  }
}

/**
 * Busca a sinopse de um título da Open Library.
 *
 * A busca não devolve descrição, só a página da obra — por isso deixamos
 * esta consulta para o momento em que o livreiro escolhe o livro, e não
 * para cada item da lista de resultados.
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
    return typeof obra.description === 'string'
      ? obra.description
      : (obra.description?.value ?? null)
  } catch {
    return null
  }
}

function anoDaData(data) {
  if (!data) return null

  const ano = Number(String(data).slice(0, 4))

  return Number.isNaN(ano) ? null : ano
}
