import { useEffect, useRef } from 'react'

/**
 * Revela um bloco quando ele entra na tela.
 *
 * O CSS já tem o estado inicial e o final; aqui só trocamos o atributo no
 * momento certo. Depois de aparecer, o elemento sai do observador — a
 * animação é de entrada, não um efeito que se repete a cada rolagem.
 *
 * Uso:
 *   const bloco = useRevelar()
 *   <section ref={bloco} data-revelar>…</section>
 */
export default function useRevelar({ margem = '0px 0px -60px 0px' } = {}) {
  const referencia = useRef(null)

  useEffect(() => {
    const elemento = referencia.current

    if (!elemento) return undefined

    // Sem IntersectionObserver (ou com o usuário pedindo menos movimento),
    // mostramos o conteúdo direto em vez de deixá-lo invisível.
    const semMovimento = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches

    if (semMovimento || typeof IntersectionObserver === 'undefined') {
      elemento.dataset.revelar = 'visivel'
      return undefined
    }

    const observador = new IntersectionObserver(
      ([entrada]) => {
        if (!entrada.isIntersecting) return

        entrada.target.dataset.revelar = 'visivel'
        observador.unobserve(entrada.target)
      },
      { rootMargin: margem, threshold: 0.05 },
    )

    observador.observe(elemento)

    return () => observador.disconnect()
  }, [margem])

  return referencia
}
