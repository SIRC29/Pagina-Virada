/**
 * O formato de toda resposta desta API, num lugar só.
 *
 * Duas formas, e só duas:
 *
 *   sucesso → { dados: … }
 *   erro    → { erro: { mensagem, codigo, … } }
 *
 * Nenhuma resposta mistura as duas, e nenhuma devolve o objeto cru. Assim o
 * frontend tem um único jeito de perguntar "deu certo?", em vez de adivinhar
 * pela forma do corpo.
 */

/** 200 — pedido atendido. */
export function ok(res, dados) {
  return res.status(200).json({ dados })
}

/** 201 — algo novo passou a existir, e o endereço dele vai no Location. */
export function criado(res, dados, local = null) {
  if (local) res.location(local)

  return res.status(201).json({ dados })
}

/** 204 — deu certo e não há o que devolver. */
export function semConteudo(res) {
  return res.status(204).end()
}
