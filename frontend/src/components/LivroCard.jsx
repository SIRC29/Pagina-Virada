import { useState } from 'react'
import { formatarMoeda } from '../utils/moeda'
import { formatarDiaEMes } from '../utils/datas'
import {
  diasParaLancamento,
  economiaDePrevenda,
  emPrevenda,
  precoVigente,
} from '../utils/venda'
import './LivroCard.css'

/**
 * Gera uma cor estável a partir do título, para que a capa desenhada de cada
 * livro tenha sempre o mesmo tom. Ela só aparece quando o título não tem
 * capa_url ou quando a imagem da biblioteca externa falha ao carregar.
 */
function matizDoTitulo(titulo) {
  let soma = 0

  for (let i = 0; i < titulo.length; i += 1) {
    soma += titulo.charCodeAt(i)
  }

  return soma % 360
}

function situacaoDoEstoque(disponivel) {
  if (disponivel === 0) {
    return { rotulo: 'Esgotado', classe: 'livro__estoque--esgotado' }
  }

  if (disponivel === 1) {
    return { rotulo: 'Último exemplar', classe: 'livro__estoque--baixo' }
  }

  if (disponivel <= 3) {
    return {
      rotulo: `Últimos ${disponivel} exemplares`,
      classe: 'livro__estoque--baixo',
    }
  }

  return { rotulo: `${disponivel} exemplares`, classe: 'livro__estoque--ok' }
}

/**
 * "chega amanhã", "faltam 22 dias", "faltam 3 meses".
 *
 * A contagem em dias vale até dois meses; daí em diante vira mês, porque
 * "faltam 87 dias" não diz nada a ninguém. Arredondamos para cima para não
 * prometer o livro antes da hora.
 */
function contagemRegressiva(dias) {
  if (dias <= 0) return 'chega hoje'
  if (dias === 1) return 'chega amanhã'
  if (dias <= 60) return `faltam ${dias} dias`

  return `faltam ${Math.ceil(dias / 30)} meses`
}

export default function LivroCard({ livro, onReservar, autenticado }) {
  // Se a capa da biblioteca externa não carregar, caímos na capa desenhada.
  const [capaFalhou, setCapaFalhou] = useState(false)

  const estoque = situacaoDoEstoque(livro.quantidade_disponivel)
  const esgotado = livro.quantidade_disponivel === 0
  const preVenda = emPrevenda(livro)
  const preco = precoVigente(livro)
  const economia = economiaDePrevenda(livro)
  const dias = diasParaLancamento(livro)

  return (
    <article className={`livro ${preVenda ? 'livro--prevenda' : ''}`}>
      <div className="livro__vitrine">
        <div
          className="livro__capa"
          style={{ '--matiz': matizDoTitulo(livro.titulo) }}
        >
          {livro.capa_url && !capaFalhou ? (
            <img
              src={livro.capa_url}
              alt={`Capa de ${livro.titulo}`}
              loading="lazy"
              onError={() => setCapaFalhou(true)}
            />
          ) : (
            <div className="livro__capa-provisoria">
              <span className="livro__capa-titulo">{livro.titulo}</span>
              <span className="livro__capa-autor">{livro.autor}</span>
            </div>
          )}
        </div>

        {preVenda && (
          <span className="selo selo--prevenda livro__selo">Pré-venda</span>
        )}

        {!preVenda && livro.lancamento && (
          <span className="selo selo--disponivel livro__selo">Novidade</span>
        )}

        {economia > 0 && (
          <span className="livro__economia">
            −{Math.round((economia / Number(livro.preco)) * 100)}%
          </span>
        )}
      </div>

      <div className="livro__corpo">
        <p className="livro__categoria">{livro.categorias?.nome}</p>

        <h3 className="livro__titulo">{livro.titulo}</h3>

        <p className="livro__autor">
          {/* autor e ano podem ser nulos: montamos a linha só com o que existe */}
          {[livro.autor, livro.ano_publicacao].filter(Boolean).join(' · ')}
        </p>

        <p className="livro__sinopse">{livro.descricao}</p>

        {preVenda && (
          <p className="livro__lancamento">
            <span aria-hidden="true">📅</span>
            Lançamento {formatarDiaEMes(livro.data_lancamento)} —{' '}
            <strong>{contagemRegressiva(dias)}</strong>
          </p>
        )}

        <div className="livro__rodape">
          <div className="livro__precos">
            {economia > 0 && (
              <span className="livro__preco-cheio">
                {formatarMoeda(livro.preco)}
              </span>
            )}

            <span className="livro__preco">
              {preco === null ? 'Sob consulta' : formatarMoeda(preco)}
            </span>

            <span className={`livro__estoque ${estoque.classe}`}>
              {estoque.rotulo}
            </span>
          </div>

          <button
            type="button"
            className="botao botao--primario livro__acao"
            disabled={esgotado || preco === null}
            onClick={() => onReservar(livro)}
          >
            {esgotado
              ? 'Esgotado'
              : preco === null
                ? 'Indisponível'
                : autenticado
                  ? preVenda
                    ? 'Garantir'
                    : 'Reservar'
                  : 'Entrar para reservar'}
          </button>
        </div>
      </div>
    </article>
  )
}
