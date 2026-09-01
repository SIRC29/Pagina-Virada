import { supabase } from './supabaseClient'
import { comTentativas } from './rede'

/**
 * Catálogo — tabelas public.livros e public.categorias.
 *
 * A leitura é pública: as policies liberam select para anon e authenticated
 * quando ativo = true, então a vitrine funciona sem login. A escrita é
 * restrita a bibliotecário e administrador pela policy de insert.
 */

/**
 * Colunas da vitrine.
 *
 * Listadas uma a uma em vez de `*` para deixar `trecho` de fora: são até
 * 1.800 caracteres por título que a lista não usa — só a página do livro
 * usa. Com onze títulos isso é quase 20 KB carregados à toa em cada
 * abertura do site, e o número cresce junto com o acervo.
 */
const CAMPOS_LISTA = `
  id, titulo, autor, editora, ano_publicacao, paginas, isbn,
  descricao, capa_url, categoria_id, quantidade_total, quantidade_disponivel,
  preco, preco_prevenda, data_lancamento, lancamento,
  categorias(nome)
`

/** A página do livro precisa de tudo, inclusive o trecho de degustação. */
const CAMPOS = '*, categorias(nome)'

/**
 * O PostgREST usa vírgula e parênteses como sintaxe no filtro .or(),
 * então limpamos o que o leitor digitar antes de montar a busca.
 */
function limparTermo(termo) {
  return termo.replace(/[,()*]/g, ' ').trim()
}

export async function listarCategorias() {
  return comTentativas(async () => {
    const { data, error } = await supabase
      .from('categorias')
      .select('id, nome')
      .eq('ativo', true)
      .order('nome')

    if (error) throw error

    return data
  })
}

/**
 * Os títulos da vitrine.
 *
 * Envolvida em comTentativas porque esta é A consulta do site: se ela falhar,
 * não há vitrine. Uma oscilação de rede não pode deixar a loja de portas
 * fechadas quando tentar de novo resolveria.
 *
 * Repare que não há paginação: a vitrine mostra o acervo inteiro de uma vez,
 * que é o comportamento pedido. O PostgREST corta em 1.000 linhas por
 * padrão — se o acervo passar disso, é aqui que entra a paginação.
 */
export async function listarLivros({ busca = '', categoriaId = null } = {}) {
  return comTentativas(() => consultarLivros({ busca, categoriaId }))
}

async function consultarLivros({ busca, categoriaId }) {
  let consulta = supabase.from('livros').select(CAMPOS_LISTA).eq('ativo', true)

  if (categoriaId) {
    consulta = consulta.eq('categoria_id', categoriaId)
  }

  const termo = limparTermo(busca)

  if (termo) {
    consulta = consulta.or(`titulo.ilike.%${termo}%,autor.ilike.%${termo}%`)
  }

  const { data, error } = await consulta.order('titulo')

  // Propagamos o erro inteiro, e não só a mensagem: comTentativas precisa do
  // status HTTP para saber se vale insistir.
  if (error) throw error

  return data
}

export async function obterLivro(id) {
  return comTentativas(async () => {
    const { data, error } = await supabase
      .from('livros')
      .select(CAMPOS)
      .eq('id', id)
      .eq('ativo', true)
      .maybeSingle()

    if (error) throw error

    return data
  })
}

/**
 * Troca o endereço da capa de um título.
 *
 * Usado pelo painel para migrar as capas que ainda apontam para fora — ver
 * services/capas.js para o porquê.
 */
export async function atualizarCapa(id, capaUrl) {
  const { data, error } = await supabase
    .from('livros')
    .update({ capa_url: capaUrl, atualizado_em: new Date().toISOString() })
    .eq('id', id)
    .select('id, titulo, capa_url')
    .single()

  if (error) {
    throw new Error(
      error.message.includes('row-level security')
        ? 'Sua conta não tem permissão para alterar livros.'
        : error.message,
    )
  }

  return data
}

/** Títulos cuja capa ainda é servida por outro site. */
export async function listarCapasExternas() {
  const { data, error } = await supabase
    .from('livros')
    .select('id, titulo, capa_url')
    .not('capa_url', 'is', null)
    .not('capa_url', 'like', '%/storage/v1/object/public/capas/%')
    .order('titulo')

  if (error) throw new Error(error.message)

  return data
}

/**
 * Acrescenta ao acervo um título vindo da biblioteca externa.
 *
 * Quem barra um cliente que tente inserir é a policy do banco, não esta
 * função: o erro volta como "new row violates row-level security policy".
 */
export async function adicionarLivro(dados) {
  // O ISBN evita o caso mais comum de duplicata; o título cobre o resto.
  const { data: existentes, error: erroBusca } = await supabase
    .from('livros')
    .select('id')
    .or(
      dados.isbn
        ? `isbn.eq.${dados.isbn},titulo.eq.${limparTermo(dados.titulo)}`
        : `titulo.eq.${limparTermo(dados.titulo)}`,
    )
    .limit(1)

  if (erroBusca) throw new Error(erroBusca.message)

  if (existentes.length > 0) {
    throw new Error('Este título já está no acervo.')
  }

  const { data, error } = await supabase
    .from('livros')
    .insert({
      ...dados,
      quantidade_disponivel: dados.quantidade_total,
      ativo: true,
    })
    .select(CAMPOS)
    .single()

  if (error) {
    throw new Error(
      error.message.includes('row-level security')
        ? 'Sua conta não tem permissão para cadastrar livros.'
        : error.message,
    )
  }

  return data
}
