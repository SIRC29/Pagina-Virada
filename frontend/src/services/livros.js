import { supabase } from './supabaseClient'

/**
 * Catálogo — tabelas public.livros e public.categorias.
 *
 * A leitura é pública: as policies liberam select para anon e authenticated
 * quando ativo = true, então a vitrine funciona sem login. A escrita é
 * restrita a bibliotecário e administrador pela policy de insert.
 */

/** O select do catálogo já traz o nome da categoria junto, sem consulta extra. */
const CAMPOS = '*, categorias(nome)'

/**
 * O PostgREST usa vírgula e parênteses como sintaxe no filtro .or(),
 * então limpamos o que o leitor digitar antes de montar a busca.
 */
function limparTermo(termo) {
  return termo.replace(/[,()*]/g, ' ').trim()
}

export async function listarCategorias() {
  const { data, error } = await supabase
    .from('categorias')
    .select('id, nome')
    .eq('ativo', true)
    .order('nome')

  if (error) throw new Error(error.message)

  return data
}

export async function listarLivros({ busca = '', categoriaId = null } = {}) {
  let consulta = supabase.from('livros').select(CAMPOS).eq('ativo', true)

  if (categoriaId) {
    consulta = consulta.eq('categoria_id', categoriaId)
  }

  const termo = limparTermo(busca)

  if (termo) {
    consulta = consulta.or(`titulo.ilike.%${termo}%,autor.ilike.%${termo}%`)
  }

  const { data, error } = await consulta.order('titulo')

  if (error) throw new Error(error.message)

  return data
}

export async function obterLivro(id) {
  const { data, error } = await supabase
    .from('livros')
    .select(CAMPOS)
    .eq('id', id)
    .eq('ativo', true)
    .maybeSingle()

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
