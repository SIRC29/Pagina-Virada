import { useCallback, useRef } from 'react'

/** Depois disto, o conteúdo aparece de qualquer jeito. Ver PRAZO_TETO abaixo. */
const PRAZO_TETO = 2500

/**
 * Revela um bloco quando ele entra na tela.
 *
 * A animação é enfeite; o conteúdo é o produto. Todo o desenho deste hook
 * parte daí — e das três formas como ele já falhou:
 *
 * 1. **O ref chegava tarde.** Com `useRef` + `useEffect`, o efeito rodava na
 *    montagem da página, quando a vitrine ainda mostrava esqueletos e as
 *    seções de livros nem existiam. O ref estava nulo, o observador nunca era
 *    criado, e quando os livros chegavam não havia ninguém para revelá-los.
 *    Por isso agora é uma *callback ref*: o React a chama no exato momento em
 *    que o nó entra no DOM, seja agora ou daqui a três segundos.
 *
 * 2. **O CSS escondia por padrão.** Bastava o JavaScript não completar para a
 *    página inteira ficar invisível. Agora quem esconde é
 *    `[data-revelar="oculto"]`, marca que só este arquivo escreve.
 *
 * 3. **O IntersectionObserver não roda em aba oculta.** Quem abre o site num
 *    link de fundo receberia uma página vazia até focar a aba. Daí as duas
 *    saídas abaixo: aba oculta revela na hora, e existe um prazo-teto.
 */
export default function useRevelar({ margem = '0px 0px -60px 0px' } = {}) {
  const desfazer = useRef(null)

  return useCallback(
    (elemento) => {
      // O React chama com null ao desmontar; é a deixa para soltar o antigo.
      if (desfazer.current) {
        desfazer.current()
        desfazer.current = null
      }

      if (!elemento) return

      const semMovimento = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches

      // Sem observador, sem vontade de animação, ou com a aba em segundo
      // plano: mostra e pronto. Nos três casos não há animação a preservar —
      // e no último ninguém está olhando.
      if (
        semMovimento ||
        document.hidden ||
        typeof IntersectionObserver === 'undefined'
      ) {
        elemento.dataset.revelar = 'visivel'
        return
      }

      elemento.dataset.revelar = 'oculto'

      let observador = null
      let relogio = null

      const revelar = () => {
        elemento.dataset.revelar = 'visivel'

        // A animação é de entrada, não um efeito que se repete a cada
        // rolagem: depois de aparecer, não há mais o que observar.
        observador?.disconnect()
        clearTimeout(relogio)
      }

      observador = new IntersectionObserver(
        ([entrada]) => {
          if (entrada.isIntersecting) revelar()
        },
        { rootMargin: margem, threshold: 0.05 },
      )

      observador.observe(elemento)

      /*
        Prazo-teto: passados dois segundos e meio, revela aconteça o que
        acontecer.

        O custo é perder a animação de blocos que a pessoa ainda não alcançou
        ao rolar. O que se ganha é a garantia de que nenhum navegador, aba de
        fundo ou observador engasgado deixa o acervo invisível. Já aconteceu
        uma vez, com nove mil pixels de vitrine vazia — não é troca difícil.
      */
      relogio = setTimeout(revelar, PRAZO_TETO)

      desfazer.current = () => {
        observador?.disconnect()
        clearTimeout(relogio)
      }
    },
    [margem],
  )
}
