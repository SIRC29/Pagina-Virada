import { supabase } from './supabaseClient'

/**
 * Foto de perfil, guardada no Supabase Storage.
 *
 * O arquivo vai para `avatares/<id-do-usuario>/<arquivo>`. Esse primeiro
 * pedaço do caminho não é organização: é a trava. As policies do balde
 * comparam a pasta com auth.uid(), então ninguém sobrescreve a foto de
 * outra pessoa nem mandando a requisição na mão.
 *
 * Precisa de database/instalacao_completa.sql executado antes.
 */

const BALDE = 'avatares'
const TAMANHO_MAXIMO = 2 * 1024 * 1024

const TIPOS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

async function usuarioAtual() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) throw new Error('Você precisa estar logado.')

  return user
}

/**
 * Envia a imagem e devolve o perfil já atualizado.
 *
 * As conferências aqui são de conveniência — avisam antes de gastar o
 * upload. Quem realmente barra arquivo grande ou tipo errado é o balde,
 * que tem limite de tamanho e lista de MIME no próprio banco.
 */
export async function enviarAvatar(arquivo) {
  if (!arquivo) throw new Error('Escolha uma imagem.')

  const extensao = TIPOS[arquivo.type]

  if (!extensao) {
    throw new Error('Formato não aceito. Use JPG, PNG, WEBP ou GIF.')
  }

  if (arquivo.size > TAMANHO_MAXIMO) {
    const mb = (arquivo.size / 1024 / 1024).toFixed(1)
    throw new Error(`A imagem tem ${mb} MB. O limite é 2 MB.`)
  }

  const usuario = await usuarioAtual()

  // O nome muda a cada envio para furar o cache do navegador e o da CDN:
  // reaproveitando o mesmo nome, a foto antiga continuaria aparecendo.
  const caminho = `${usuario.id}/${Date.now()}.${extensao}`

  const { error: erroUpload } = await supabase.storage
    .from(BALDE)
    .upload(caminho, arquivo, { contentType: arquivo.type, upsert: false })

  if (erroUpload) throw new Error(traduzir(erroUpload.message))

  const {
    data: { publicUrl },
  } = supabase.storage.from(BALDE).getPublicUrl(caminho)

  const perfil = await gravarNoPerfil(usuario.id, publicUrl)

  // Só depois de o perfil apontar para a nova imagem é que a antiga sai.
  // Na ordem inversa, uma falha no meio deixaria o perfil sem foto nenhuma.
  await limparAntigos(usuario.id, caminho)

  return perfil
}

/** Tira a foto do perfil e apaga os arquivos da pessoa. */
export async function removerAvatar() {
  const usuario = await usuarioAtual()
  const perfil = await gravarNoPerfil(usuario.id, null)

  await limparAntigos(usuario.id, null)

  return perfil
}

async function gravarNoPerfil(usuarioId, url) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ foto_url: url, atualizado_em: new Date().toISOString() })
    .eq('id', usuarioId)
    .select()
    .single()

  if (error) throw new Error(traduzir(error.message))

  return data
}

/**
 * Apaga os arquivos anteriores da pasta do usuário.
 *
 * Sem isso, cada troca de foto deixaria mais um arquivo parado no balde.
 * Falhar aqui não é motivo para desfazer a troca — a foto nova já está no
 * ar; o que sobra é lixo, e lixo não quebra a tela.
 */
async function limparAntigos(usuarioId, manter) {
  try {
    const { data: arquivos } = await supabase.storage
      .from(BALDE)
      .list(usuarioId, { limit: 100 })

    const apagar = (arquivos ?? [])
      .map((arquivo) => `${usuarioId}/${arquivo.name}`)
      .filter((caminho) => caminho !== manter)

    if (apagar.length > 0) {
      await supabase.storage.from(BALDE).remove(apagar)
    }
  } catch (problema) {
    console.warn('Não foi possível limpar avatares antigos:', problema.message)
  }
}

function traduzir(mensagem) {
  if (/bucket not found/i.test(mensagem)) {
    return 'O balde "avatares" não existe no Storage. Execute database/instalacao_completa.sql.'
  }

  if (/row-level security|new row violates/i.test(mensagem)) {
    return 'Sua conta não tem permissão para enviar a foto. Confira se database/instalacao_completa.sql foi executado.'
  }

  if (/exceeded the maximum allowed size|payload too large/i.test(mensagem)) {
    return 'A imagem passou do limite de 2 MB.'
  }

  if (/mime type|not allowed/i.test(mensagem)) {
    return 'Formato não aceito. Use JPG, PNG, WEBP ou GIF.'
  }

  return mensagem
}
