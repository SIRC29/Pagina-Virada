/**
 * Camada de acesso aos dados do catálogo.
 *
 * Os dados abaixo são de exemplo (mock), mas os nomes dos campos são
 * exatamente os das colunas da tabela public.livros no Supabase. Assim,
 * quando trocarmos o mock pelas consultas reais, os componentes de tela
 * não precisarão de nenhuma alteração.
 *
 * Colunas de livros que existem no banco e o card ainda não usa:
 * google_books_id, isbn, criado_em, atualizado_em.
 */

export const CATEGORIAS = [
  { id: 1, nome: 'Romance' },
  { id: 2, nome: 'Clássicos' },
  { id: 3, nome: 'Mistério' },
  { id: 4, nome: 'Fantasia' },
  { id: 5, nome: 'Poesia' },
]

const MOCK_LIVROS = [
  {
    id: 1,
    titulo: 'Dom Casmurro',
    autor: 'Machado de Assis',
    editora: 'Penguin-Companhia',
    categoria_id: 2,
    descricao:
      'Bentinho revisita a juventude e o casamento com Capitu, entre lembranças e desconfianças.',
    capa_url: null,
    quantidade_total: 5,
    quantidade_disponivel: 3,
    lancamento: false,
    ativo: true,
  },
  {
    id: 2,
    titulo: 'Memórias Póstumas de Brás Cubas',
    autor: 'Machado de Assis',
    editora: 'Penguin-Companhia',
    categoria_id: 2,
    descricao:
      'Um defunto autor narra a própria vida com ironia, sem pressa e sem compromisso com a vaidade.',
    capa_url: null,
    quantidade_total: 4,
    quantidade_disponivel: 0,
    lancamento: false,
    ativo: true,
  },
  {
    id: 3,
    titulo: 'Capitães da Areia',
    autor: 'Jorge Amado',
    editora: 'Companhia das Letras',
    categoria_id: 1,
    descricao:
      'Um grupo de meninos vive nas ruas e nos areais de Salvador, entre amizade e sobrevivência.',
    capa_url: null,
    quantidade_total: 6,
    quantidade_disponivel: 6,
    lancamento: false,
    ativo: true,
  },
  {
    id: 4,
    titulo: 'A Hora da Estrela',
    autor: 'Clarice Lispector',
    editora: 'Rocco',
    categoria_id: 1,
    descricao:
      'A história de Macabéa, moça nordestina no Rio de Janeiro, contada por um narrador inquieto.',
    capa_url: null,
    quantidade_total: 3,
    quantidade_disponivel: 1,
    lancamento: false,
    ativo: true,
  },
  {
    id: 5,
    titulo: 'Vidas Secas',
    autor: 'Graciliano Ramos',
    editora: 'Record',
    categoria_id: 2,
    descricao:
      'Fabiano e sua família atravessam a seca do sertão em busca de um lugar onde ficar.',
    capa_url: null,
    quantidade_total: 4,
    quantidade_disponivel: 2,
    lancamento: false,
    ativo: true,
  },
  {
    id: 6,
    titulo: 'Grande Sertão: Veredas',
    autor: 'João Guimarães Rosa',
    editora: 'Companhia das Letras',
    categoria_id: 2,
    descricao:
      'Riobaldo narra sua travessia pelo sertão, as guerras de jagunços e o pacto que o assombra.',
    capa_url: null,
    quantidade_total: 2,
    quantidade_disponivel: 1,
    lancamento: false,
    ativo: true,
  },
  {
    id: 7,
    titulo: 'Torto Arado',
    autor: 'Itamar Vieira Junior',
    editora: 'Todavia',
    categoria_id: 1,
    descricao:
      'Duas irmãs crescem numa comunidade de trabalhadores da terra, entre silêncio e herança.',
    capa_url: null,
    quantidade_total: 8,
    quantidade_disponivel: 8,
    lancamento: true,
    ativo: true,
  },
  {
    id: 8,
    titulo: 'O Alienista',
    autor: 'Machado de Assis',
    editora: 'Martin Claret',
    categoria_id: 3,
    descricao:
      'Um médico decide internar os loucos de Itaguaí e acaba redefinindo o que é a sanidade.',
    capa_url: null,
    quantidade_total: 5,
    quantidade_disponivel: 4,
    lancamento: false,
    ativo: true,
  },
  {
    id: 9,
    titulo: 'Antologia Poética',
    autor: 'Carlos Drummond de Andrade',
    editora: 'Companhia das Letras',
    categoria_id: 5,
    descricao:
      'Reunião de poemas que atravessam o cotidiano, a política e a memória de Itabira.',
    capa_url: null,
    quantidade_total: 3,
    quantidade_disponivel: 2,
    lancamento: false,
    ativo: true,
  },
]

/** Simula a latência de uma requisição, para exercitarmos o estado de carregando. */
function aguardar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Lista os livros do catálogo, aplicando busca por texto e filtro de categoria.
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('livros').select('*, categorias(nome)').eq('ativo', true)
 */
export async function listarLivros({ busca = '', categoriaId = null } = {}) {
  await aguardar(300)

  const termo = busca.trim().toLowerCase()

  return MOCK_LIVROS.filter((livro) => {
    if (!livro.ativo) return false

    if (categoriaId && livro.categoria_id !== categoriaId) return false

    if (!termo) return true

    return (
      livro.titulo.toLowerCase().includes(termo) ||
      (livro.autor ?? '').toLowerCase().includes(termo)
    )
  })
}

/** Devolve o nome da categoria a partir do id. */
export function nomeCategoria(categoriaId) {
  return CATEGORIAS.find((categoria) => categoria.id === categoriaId)?.nome ?? ''
}

/**
 * Busca um livro pelo id, para a tela de reserva.
 *
 * TODO: substituir pelo Supabase —
 *   supabase.from('livros').select('*').eq('id', id).single()
 */
export async function obterLivro(id) {
  await aguardar(200)

  return MOCK_LIVROS.find((livro) => livro.id === Number(id)) ?? null
}
