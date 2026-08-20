/**
 * Busca as primeiras páginas de um título no Internet Archive.
 *
 * Por que o Archive e não o Project Gutenberg, que tem texto melhor: o
 * Gutenberg não manda cabeçalho CORS. A mesma URL que o curl baixa em 200
 * o navegador recusa em meio segundo. O Archive manda
 * `Access-Control-Allow-Origin: *`, então dá para chamar direto daqui.
 *
 * O preço é a qualidade: o texto do Archive vem de OCR e começa com ficha
 * catalográfica, créditos de diagramação e sujeira de digitalização. Por
 * isso o resultado não é gravado direto — ele cai numa caixa de texto para
 * o livreiro conferir e aparar antes de salvar.
 *
 * ATENÇÃO — o Archive NÃO é só domínio público. Ele hospeda digitalizações
 * de obra protegida também: uma busca por "Harry Potter" devolve o livro
 * inteiro, aviso de copyright junto. Confiar que "se está lá, pode usar"
 * seria copiar obra alheia para dentro do banco da livraria.
 *
 * Daí as três travas desta tela:
 *
 *   1. o trecho é curto de propósito (LIMITE_CARACTERES) — é amostra de
 *      primeira página, do tamanho do que editora publica como isca, e não
 *      um pedaço substancial da obra;
 *   2. o texto volta com `avisoDireitos` quando encontramos marca de
 *      copyright, para a tela alertar antes de salvar;
 *   3. quem decide é o livreiro: a busca só roda depois de ele declarar que
 *      o título é de domínio público ou que tem autorização da editora.
 *
 * Nada disso é conselho jurídico — é o mínimo de cuidado para o site não
 * publicar sozinho o que não pode.
 */

const BUSCA = 'https://archive.org/advancedsearch.php'
const METADADOS = 'https://archive.org/metadata'
const DOWNLOAD = 'https://archive.org/download'

/** Quanto texto trazer. Sobra para o livreiro cortar onde quiser. */
const LIMITE_BYTES = 100000
/*
 * Amostra, não capítulo. Cerca de duas páginas — o tamanho do que editora
 * publica como isca. Guardar seis mil caracteres de obra protegida seria
 * outra conversa.
 */
const LIMITE_CARACTERES = 1800

/**
 * Prazos.
 *
 * O Archive é generoso mas irregular: um nó lento ou um item restrito deixa
 * a conexão pendurada sem nunca responder. Sem prazo, o botão da tela ficava
 * girando para sempre — e tentar cinco candidatos pendurados passava de
 * trinta segundos. Cada requisição tem seu limite, e a busca inteira tem um
 * teto: melhor voltar sem trecho do que fazer o livreiro esperar.
 */
const PRAZO_REQUISICAO = 8000
const PRAZO_TOTAL = 22000
const MAX_CANDIDATOS = 4

/** fetch com prazo — devolve a resposta ou estoura. */
async function buscarCom(url, prazo = PRAZO_REQUISICAO) {
  const controle = new AbortController()
  const relogio = setTimeout(() => controle.abort(), prazo)

  try {
    return await fetch(url, { signal: controle.signal })
  } finally {
    clearTimeout(relogio)
  }
}

/** As aspas quebram a sintaxe da busca do Archive. */
function limpar(termo) {
  return (termo ?? '').replace(/["():[\]]/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Procura o título e devolve { texto, fonte, url } — ou null se não houver
 * nada digitalizado, que é o caso normal de obra ainda protegida.
 */
export async function buscarTrecho({ titulo, autor }) {
  const candidatos = await procurarItens({ titulo, autor })

  if (candidatos.length === 0) return null

  // Tentamos alguns: nem todo item digitalizado tem camada de texto — há
  // muito item só de imagens, e nesses o OCR não existe.
  //
  // Cada candidato vai dentro de try: item restrito a empréstimo, arquivo
  // que sumiu do servidor ou nó do Archive fora do ar derrubam o fetch, e
  // um tropeço desses não pode cancelar a busca inteira — o próximo
  // candidato costuma resolver.
  const limite = Date.now() + PRAZO_TOTAL

  for (const item of candidatos.slice(0, MAX_CANDIDATOS)) {
    if (Date.now() > limite) break

    try {
      const arquivo = await acharArquivoDeTexto(item.identifier)

      if (!arquivo) continue

      const bruto = await baixarInicio(item.identifier, arquivo)
      const texto = aparar(bruto)

      if (texto.length > 400) {
        return {
          texto,
          fonte: `Internet Archive — ${item.identifier}`,
          url: `https://archive.org/details/${item.identifier}`,
          avisoDireitos: temMarcaDeDireitos(bruto),
        }
      }
    } catch {
      // Segue para o próximo candidato.
    }
  }

  return null
}

// ------------------------------------------------------------------ busca

async function procurarItens({ titulo, autor }) {
  const partes = [`title:(${limpar(titulo)})`, 'mediatype:(texts)']

  if (autor) partes.push(`creator:(${limpar(autor)})`)

  const url = new URL(BUSCA)

  url.searchParams.set('q', partes.join(' AND '))
  url.searchParams.set('rows', '12')
  url.searchParams.set('output', 'json')
  ;['identifier', 'title', 'creator', 'year', 'language'].forEach((campo) =>
    url.searchParams.append('fl[]', campo),
  )

  const resposta = await buscarCom(url)

  if (!resposta.ok) {
    throw new Error(`O Internet Archive não respondeu (${resposta.status}).`)
  }

  const dados = await resposta.json()
  const itens = dados.response?.docs ?? []

  return itens.sort((a, b) => pontuar(b) - pontuar(a))
}

/**
 * Ordena os candidatos por quão útil é o texto que vão render.
 *
 * Idioma pesa mais: é a edição que o cliente vai ler. Depois vem a idade da
 * edição digitalizada — o OCR de um livro de 1899 sai cheio de "eslava
 * cancado" onde estava "estava cansado", enquanto uma edição moderna sai
 * quase limpa.
 */
function pontuar(item) {
  const idioma = []
    .concat(item.language ?? [])
    .join(' ')
    .toLowerCase()

  let nota = /por|portug/.test(idioma) ? 4 : 0

  const ano = Number(String(item.year ?? '').slice(0, 4))

  if (ano >= 2000) nota += 2
  else if (ano >= 1960) nota += 1

  return nota
}

async function acharArquivoDeTexto(identificador) {
  const resposta = await buscarCom(`${METADADOS}/${identificador}`)

  if (!resposta.ok) return null

  const dados = await resposta.json()

  const arquivo = (dados.files ?? []).find(
    (f) => f.format === 'DjVuTXT' || /_djvu\.txt$/i.test(f.name ?? ''),
  )

  return arquivo?.name ?? null
}

/**
 * Baixa só o começo do arquivo.
 *
 * O texto inteiro de um romance passa de 400 KB, e precisamos de uns 6 mil
 * caracteres. Lendo o corpo em pedaços e cancelando no meio, a conexão
 * fecha assim que temos o suficiente — em vez de esperar o livro todo.
 */
async function baixarInicio(identificador, arquivo) {
  const url = `${DOWNLOAD}/${identificador}/${encodeURIComponent(arquivo)}`
  const resposta = await buscarCom(url)

  if (!resposta.ok || !resposta.body) return ''

  const leitor = resposta.body.getReader()
  const decodificador = new TextDecoder('utf-8')

  let texto = ''
  let lidos = 0

  try {
    for (;;) {
      const { done, value } = await leitor.read()

      if (done) break

      lidos += value.length
      texto += decodificador.decode(value, { stream: true })

      if (lidos >= LIMITE_BYTES) break
    }
  } finally {
    // Cancelar aqui é o que evita puxar o livro inteiro.
    await leitor.cancel().catch(() => {})
  }

  return texto
}

/**
 * Procura marca de obra protegida no texto baixado.
 *
 * Não decide nada sozinha — só levanta a mão para o livreiro olhar. Clássico
 * em domínio público reeditado também traz copyright da EDIÇÃO, então o
 * aviso não significa proibição: significa "confira antes de salvar".
 */
function temMarcaDeDireitos(bruto) {
  return /todos os direitos reservados|all rights reserved|copyright\s*©|©\s*\d{4}/i.test(
    bruto.slice(0, 40000),
  )
}

// ------------------------------------------------------------- faxina

/** Linhas que denunciam ficha catalográfica, créditos e cabeçalho de página. */
const LIXO = [
  /catalogação/i,
  /dados internacionais/i,
  /todos os direitos/i,
  /direitos reservados/i,
  /\bisbn\b/i,
  /\bcdd\b|\bcdu\b/i,
  /diagramação|revisão|projeto gráfico|capa:|editor(a|ial)?:/i,
  /impress[ãa]o|tiragem|reimpress/i,
  /www\.|https?:|@[a-z]/i,
  /^\s*p[áa]g(ina)?\s*\d+\s*$/i,
  /^\s*\d+\s*$/,
  /distribuição gratuita|venda proibida/i,
  /this ebook is for the use of anyone|project gutenberg/i,
  // Ficha CIP: "Azevedo, Aluísio, 1857-1913. O cortiço [recurso eletrônico]
  // / Aluísio Azevedo ; prefácio de... - 2. ed. - Brasília : Câmara..."
  /\[recurso eletr[ôo]nico\]/i,
  /\b\d{4}\s*-\s*\d{4}\b.*\b(ed|p)\b\.?/i,
  /\b\d+\.\s*ed\.\s*[-–]/i,
]

/**
 * Decide se um parágrafo é miolo editorial em vez de narrativa.
 *
 * Testar por palavras proibidas não basta: a folha de rosto de O Cortiço
 * traz a diretoria inteira da Academia Brasileira de Letras, e "Presidente
 * Marco Lucchesi" não tem nada de suspeito — só não é romance. Já barrar
 * a palavra "presidente" mataria qualquer parágrafo do livro que a
 * mencionasse.
 *
 * O que separa os dois é a forma: prosa vem em bloco longo e com frases
 * terminadas. Ficha técnica vem em linha curta e solta.
 */
function ehLixo(paragrafo) {
  if (LIXO.some((regra) => regra.test(paragrafo))) return true

  const letras = paragrafo.replace(/[^A-Za-zÀ-ÿ]/g, '')

  if (letras.length < 40) return true

  // Bloco em caixa alta é título de folha de rosto, não narrativa.
  const maiusculas = (paragrafo.match(/[A-ZÀ-Ý]/g) ?? []).length

  if (maiusculas / Math.max(letras.length, 1) > 0.55) return true

  // Curto demais para abrir um livro, ou sem uma frase sequer terminada.
  return paragrafo.length < 150 || !/[.!?]["'”’)]?(\s|$)/.test(paragrafo)
}

/**
 * Joga fora o miolo editorial e devolve o começo da narrativa.
 *
 * A regra é simples de propósito: o primeiro parágrafo que parece prosa
 * de verdade marca onde o livro começa. Não acerta sempre — por isso o
 * livreiro revisa antes de salvar.
 */
function aparar(bruto) {
  if (!bruto) return ''

  const paragrafos = bruto
    .replace(/\r/g, '')
    // O OCR preserva a hifenização de fim de linha da página impressa:
    // "Suc- cedeu" era "Succedeu" partido em duas linhas. Emendar antes de
    // quebrar em parágrafos evita levar o pedaço partido para a vitrine.
    .replace(/([A-Za-zÀ-ÿ])-\s*\n\s*([a-zà-ÿ])/g, '$1$2')
    .replace(/([A-Za-zÀ-ÿ])-\s+([a-zà-ÿ])/g, '$1$2')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  // Exigimos DOIS parágrafos de prosa em sequência para dizer que o livro
  // começou. Uma regra de "primeiro parágrafo bom" é frágil demais: a ficha
  // catalográfica é um bloco longo e pontuado, passa por prosa, e aí tudo
  // que vem depois dela entra junto. Ficha técnica vem sempre cercada de
  // linhas curtas ("Versão e-book.", "Brasília, 2019"), então ela nunca tem
  // um vizinho de prosa — a narrativa, sim.
  let inicio = -1

  for (let i = 0; i < paragrafos.length - 1; i += 1) {
    if (!ehLixo(paragrafos[i]) && !ehLixo(paragrafos[i + 1])) {
      inicio = i
      break
    }
  }

  if (inicio === -1) return ''

  // Mesmo depois do começo, ainda aparece cabeçalho de página solto no meio
  // do OCR; tiramos os que forem claramente lixo.
  const texto = paragrafos
    .slice(inicio)
    .filter((p) => !LIXO.some((regra) => regra.test(p)))
    .join('\n\n')

  return cortarNaFrase(texto, LIMITE_CARACTERES)
}

/** Corta no fim de frase mais próximo, para não parar no meio da palavra. */
function cortarNaFrase(texto, limite) {
  if (texto.length <= limite) return texto

  const pedaco = texto.slice(0, limite)
  const fim = Math.max(
    pedaco.lastIndexOf('. '),
    pedaco.lastIndexOf('! '),
    pedaco.lastIndexOf('? '),
  )

  return (fim > limite * 0.5 ? pedaco.slice(0, fim + 1) : pedaco).trim() + '…'
}
