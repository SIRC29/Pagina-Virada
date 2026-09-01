import { supabase } from './supabaseClient'

/**
 * Traz a capa para dentro de casa.
 *
 * A Open Library serve as imagens, mas serve devagar: medindo do navegador,
 * a mesma capa levou de 2,4 a mais de 10 segundos, enquanto a consulta ao
 * Supabase com o catálogo inteiro leva 0,3 segundo. Com onze títulos na
 * vitrine, a página ficava esperando figura de terceiro para existir.
 *
 * Então copiamos o arquivo uma vez — na importação, ou no botão de acerto
 * do painel — e a vitrine passa a servir do Storage do Supabase, que é
 * CDN de verdade e fica no mesmo lugar do resto dos dados.
 *
 * Precisa de database/instalacao_completa.sql executado (balde `capas`).
 */

const BALDE = 'capas'

const EXTENSOES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

/** Já é nossa? Então não há o que copiar. */
export function ehCapaPropria(url) {
  return Boolean(url) && url.includes('/storage/v1/object/public/capas/')
}

/**
 * Baixa a capa do endereço externo e devolve a URL já hospedada aqui.
 *
 * Devolve a URL original se qualquer coisa der errado: capa lenta não pode
 * impedir o livro de entrar no acervo. Pior cenário, o título fica com a
 * imagem externa e o painel oferece o acerto depois.
 */
export async function hospedarCapa(urlExterna, identificador) {
  if (!urlExterna || ehCapaPropria(urlExterna)) return urlExterna

  try {
    const resposta = await fetch(urlExterna)

    if (!resposta.ok) return urlExterna

    const imagem = await resposta.blob()

    // Capa quebrada às vezes volta como um GIF de 1 pixel em vez de 404.
    if (imagem.size < 2000) return urlExterna

    const extensao = EXTENSOES[imagem.type]

    if (!extensao) return urlExterna

    const caminho = `${nomeSeguro(identificador)}-${Date.now()}.${extensao}`

    const { error } = await supabase.storage
      .from(BALDE)
      .upload(caminho, imagem, { contentType: imagem.type, upsert: true })

    if (error) {
      console.warn('Capa não pôde ser hospedada:', error.message)
      return urlExterna
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(BALDE).getPublicUrl(caminho)

    return publicUrl
  } catch (problema) {
    console.warn('Capa não pôde ser hospedada:', problema.message)
    return urlExterna
  }
}

/**
 * Nome de arquivo derivado do título.
 *
 * Ajuda a reconhecer o arquivo no painel do Storage — o carimbo de tempo
 * do chamador é quem garante que não colide.
 */
function nomeSeguro(identificador) {
  return String(identificador ?? 'capa')
    .normalize('NFD')
    // Tira os acentos separados pelo NFD (bloco de marcas combinantes).
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'capa'
}
