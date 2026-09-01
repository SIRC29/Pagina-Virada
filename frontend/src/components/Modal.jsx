import { useCallback, useEffect, useRef } from 'react'
import './Modal.css'

/**
 * Janela sobreposta, acessível.
 *
 * Um modal mal feito é uma armadilha para quem navega por teclado: o foco
 * continua andando pela página atrás, e a pessoa some do que está lendo sem
 * entender por quê. As quatro regras abaixo são o que separa uma coisa da
 * outra, e nenhuma delas é enfeite:
 *
 *   Esc fecha        — a saída que todo mundo tenta primeiro
 *   foco entra       — ao abrir, o teclado vai para dentro
 *   foco fica        — Tab circula dentro, não escapa para o fundo
 *   foco volta       — ao fechar, retorna a quem abriu
 *
 * O fundo trava a rolagem enquanto está aberto: rolar a página de trás
 * enquanto se lê o modal é desorientador e, no celular, faz o conteúdo
 * sumir sob o teclado virtual.
 */
export default function Modal({ aberto, aoFechar, titulo, largura, children }) {
  const caixa = useRef(null)
  const anterior = useRef(null)

  /** Elementos que podem receber foco dentro da caixa, na ordem visual. */
  const focaveis = useCallback(() => {
    if (!caixa.current) return []

    return Array.from(
      caixa.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    )
  }, [])

  useEffect(() => {
    if (!aberto) return undefined

    // Guarda quem tinha o foco para devolver na saída.
    anterior.current = document.activeElement

    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    // O primeiro campo é mais útil que o título: em "digite o código", o
    // teclado já começa onde a pessoa vai escrever.
    const primeiro = focaveis()[0] ?? caixa.current
    primeiro?.focus()

    function aoTeclar(evento) {
      if (evento.key === 'Escape') {
        evento.stopPropagation()
        aoFechar()
        return
      }

      if (evento.key !== 'Tab') return

      const lista = focaveis()

      if (lista.length === 0) {
        evento.preventDefault()
        return
      }

      const primeiroItem = lista[0]
      const ultimo = lista[lista.length - 1]

      // Nas pontas, dá a volta em vez de sair para a página de trás.
      if (evento.shiftKey && document.activeElement === primeiroItem) {
        evento.preventDefault()
        ultimo.focus()
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault()
        primeiroItem.focus()
      }
    }

    document.addEventListener('keydown', aoTeclar, true)

    return () => {
      document.removeEventListener('keydown', aoTeclar, true)
      document.body.style.overflow = rolagem

      // `focus` em elemento que saiu do DOM é ruído; o optional chaining
      // cobre o caso de a página inteira ter mudado enquanto estava aberto.
      anterior.current?.focus?.()
    }
  }, [aberto, aoFechar, focaveis])

  if (!aberto) return null

  return (
    <div
      className="modal__fundo"
      // Clique fora fecha, mas só se começou fora: arrastar uma seleção de
      // texto de dentro para fora não pode fechar a janela.
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar()
      }}
    >
      <div
        ref={caixa}
        className="modal"
        style={largura ? { '--largura-modal': largura } : undefined}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <button
          type="button"
          className="modal__fechar"
          onClick={aoFechar}
          aria-label="Fechar"
        >
          ×
        </button>

        {children}
      </div>
    </div>
  )
}
