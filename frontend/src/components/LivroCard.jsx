import { useState } from 'react'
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
    return { rotulo: 'Esgotado', classe: 'livro-card__estoque--esgotado' }
  }

  if (disponivel === 1) {
    return {
      rotulo: 'Último exemplar',
      classe: 'livro-card__estoque--baixo',
    }
  }

  if (disponivel <= 2) {
    return {
      rotulo: `Últimos ${disponivel} exemplares`,
      classe: 'livro-card__estoque--baixo',
    }
  }

  return {
    rotulo: `${disponivel} disponíveis`,
    classe: 'livro-card__estoque--ok',
  }
}

export default function LivroCard({ livro, onReservar, autenticado }) {
  // Se a capa da biblioteca externa não carregar, caímos na capa desenhada.
  const [capaFalhou, setCapaFalhou] = useState(false)

  const estoque = situacaoDoEstoque(livro.quantidade_disponivel)
  const esgotado = livro.quantidade_disponivel === 0

  return (
    <article className="livro-card">
      <div
        className="livro-card__capa"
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
          <div className="livro-card__capa-provisoria">
            <span className="livro-card__capa-titulo">{livro.titulo}</span>
            <span className="livro-card__capa-autor">{livro.autor}</span>
          </div>
        )}

        {livro.lancamento && (
          <span className="livro-card__selo">Lançamento</span>
        )}
      </div>

      <div className="livro-card__corpo">
        <p className="livro-card__categoria">{livro.categorias?.nome}</p>

        <h3 className="livro-card__titulo">{livro.titulo}</h3>

        <p className="livro-card__autor">
          {/* autor e ano são nulos no banco, então montamos a linha só com o que existe */}
          {[livro.autor, livro.ano_publicacao].filter(Boolean).join(' · ')}
        </p>

        <p className="livro-card__descricao">{livro.descricao}</p>

        <p className={`livro-card__estoque ${estoque.classe}`}>
          {estoque.rotulo}
        </p>

        <button
          type="button"
          className="livro-card__reservar"
          disabled={esgotado}
          onClick={() => onReservar(livro)}
        >
          {esgotado
            ? 'Sem exemplares'
            : autenticado
              ? 'Reservar'
              : 'Entrar para reservar'}
        </button>
      </div>
    </article>
  )
}
