/**
 * Formatação de dinheiro.
 *
 * O Intl já resolve o formato brasileiro (R$ 89,90) sem biblioteca externa,
 * mas criar o formatador a cada chamada custa caro em listas — por isso ele
 * fica montado uma vez só, aqui fora.
 */

const FORMATADOR = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

/** Devolve "R$ 89,90". Sem valor, devolve travessão — nunca "R$ NaN". */
export function formatarMoeda(valor) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) {
    return '—'
  }

  return FORMATADOR.format(Number(valor))
}
