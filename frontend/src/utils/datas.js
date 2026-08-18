/**
 * Funções de data usadas pelo calendário e pela reserva.
 *
 * Trabalhamos sempre com strings no formato YYYY-MM-DD, que é exatamente o
 * tipo `date` do PostgreSQL. Assim não passamos por fuso horário em momento
 * nenhum — o erro clássico de uma reserva aparecer um dia antes.
 */

/** Converte um objeto Date para YYYY-MM-DD no fuso local. */
export function paraIso(data) {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  const dia = String(data.getDate()).padStart(2, '0')

  return `${data.getFullYear()}-${mes}-${dia}`
}

/** Converte YYYY-MM-DD para Date no fuso local (e não em UTC). */
export function deIso(iso) {
  return new Date(`${iso}T00:00:00`)
}

/** Data de hoje em YYYY-MM-DD. */
export function hoje() {
  return paraIso(new Date())
}

/** Soma dias a uma data YYYY-MM-DD. */
export function somarDias(iso, dias) {
  const data = deIso(iso)

  data.setDate(data.getDate() + dias)

  return paraIso(data)
}

/** Diferença em dias entre duas datas YYYY-MM-DD. */
export function diferencaEmDias(inicio, fim) {
  const umDia = 1000 * 60 * 60 * 24

  return Math.round((deIso(fim) - deIso(inicio)) / umDia)
}

/** Exibe YYYY-MM-DD como DD/MM/AAAA. */
export function formatarData(iso) {
  const [ano, mes, dia] = iso.split('-')

  return `${dia}/${mes}/${ano}`
}

/** Exibe YYYY-MM-DD como "20 de agosto". */
export function formatarDiaEMes(iso) {
  return deIso(iso).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
  })
}

/** Nome do mês por extenso: "agosto de 2026". */
export function nomeDoMes(ano, mes) {
  return new Date(ano, mes, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  })
}

/** Todos os dias de um mês, em YYYY-MM-DD. */
export function diasDoMes(ano, mes) {
  const total = new Date(ano, mes + 1, 0).getDate()

  return Array.from({ length: total }, (_, indice) =>
    paraIso(new Date(ano, mes, indice + 1)),
  )
}

/** Dia da semana do primeiro dia do mês: 0 = domingo. */
export function primeiroDiaDaSemana(ano, mes) {
  return new Date(ano, mes, 1).getDay()
}
