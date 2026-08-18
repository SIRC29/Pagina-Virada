import { useRef } from 'react'
import {
  diasDoMes,
  diferencaEmDias,
  hoje,
  nomeDoMes,
  primeiroDiaDaSemana,
  somarDias,
} from '../utils/datas'
import './Calendario.css'

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/**
 * Calendário de seleção de período, no estilo de uma agenda.
 *
 * A pessoa arrasta sobre os dias — com o dedo no celular ou com o mouse no
 * computador — e o intervalo vai sendo marcado. Usamos Pointer Events, que
 * tratam toque e mouse pelo mesmo caminho, em vez de duplicar a lógica.
 *
 * Cada dia mostra quantos exemplares já estão reservados. Não mostramos quem
 * reservou: o RLS não permite que um cliente leia a reserva de outro, e
 * expor nome e telefone de terceiros seria um vazamento de dados pessoais.
 */
export default function Calendario({
  ano,
  mes,
  onMudarMes,
  ocupacao = {},
  capacidade,
  inicio,
  fim,
  onSelecionar,
  maxIntervalo,
}) {
  const ancora = useRef(null)
  const arrastou = useRef(false)
  const grade = useRef(null)

  const dias = diasDoMes(ano, mes)
  const vazios = primeiroDiaDaSemana(ano, mes)
  const hojeIso = hoje()

  const mesAtual = new Date()
  const noMesCorrente =
    ano === mesAtual.getFullYear() && mes === mesAtual.getMonth()

  function reservados(dia) {
    return ocupacao[dia] ?? 0
  }

  function disponivel(dia) {
    return dia >= hojeIso && reservados(dia) < capacidade
  }

  /**
   * Estende a seleção do dia âncora até onde o dedo/mouse está, respeitando
   * o prazo máximo e parando antes de qualquer dia sem exemplar.
   */
  function estender(destino) {
    const origem = ancora.current
    const passo = destino < origem ? -1 : 1

    let limite = origem

    for (let i = 1; i <= maxIntervalo - 1; i += 1) {
      const candidato = somarDias(origem, i * passo)

      if (!disponivel(candidato)) break

      limite = candidato

      if (candidato === destino) break
    }

    const [a, b] = passo === -1 ? [limite, origem] : [origem, limite]

    onSelecionar(a, b)
  }

  function diaDoEvento(evento) {
    const alvo = document.elementFromPoint(evento.clientX, evento.clientY)

    return alvo?.closest('[data-dia]')?.dataset.dia ?? null
  }

  function aoPressionar(evento) {
    const dia = evento.target.closest('[data-dia]')?.dataset.dia

    if (!dia || !disponivel(dia)) return

    // Impede que o gesto vire rolagem da página no celular.
    evento.preventDefault()

    ancora.current = dia
    arrastou.current = false

    // A captura mantém o arrasto vivo mesmo se o dedo sair da grade.
    try {
      grade.current.setPointerCapture(evento.pointerId)
    } catch {
      // Alguns navegadores recusam a captura; o arrasto continua funcionando.
    }
    onSelecionar(dia, dia)
  }

  function aoMover(evento) {
    if (!ancora.current) return

    const dia = diaDoEvento(evento)

    if (!dia || dia === ancora.current) return

    arrastou.current = true
    estender(dia)
  }

  function aoSoltar(evento) {
    if (!ancora.current) return

    try {
      if (grade.current.hasPointerCapture(evento.pointerId)) {
        grade.current.releasePointerCapture(evento.pointerId)
      }
    } catch {
      // Nada a liberar.
    }

    ancora.current = null
  }

  // Teclado e leitores de tela: seleciona o dia sem depender do arrasto.
  function aoClicar(dia) {
    if (arrastou.current) return
    if (!disponivel(dia)) return

    onSelecionar(dia, dia)
  }

  function classeDoDia(dia) {
    const classes = ['calendario__dia']

    if (!disponivel(dia)) {
      classes.push(
        dia < hojeIso ? 'calendario__dia--passado' : 'calendario__dia--lotado',
      )
    }

    if (dia === hojeIso) classes.push('calendario__dia--hoje')

    if (inicio && fim && dia >= inicio && dia <= fim) {
      classes.push('calendario__dia--selecionado')

      if (dia === inicio) classes.push('calendario__dia--primeiro')
      if (dia === fim) classes.push('calendario__dia--ultimo')
    }

    return classes.join(' ')
  }

  return (
    <div className="calendario">
      <header className="calendario__cabecalho">
        <button
          type="button"
          className="calendario__navegar"
          onClick={() => onMudarMes(mes === 0 ? ano - 1 : ano, (mes + 11) % 12)}
          disabled={noMesCorrente}
          aria-label="Mês anterior"
        >
          ‹
        </button>

        <h3 className="calendario__mes">{nomeDoMes(ano, mes)}</h3>

        <button
          type="button"
          className="calendario__navegar"
          onClick={() => onMudarMes(mes === 11 ? ano + 1 : ano, (mes + 1) % 12)}
          aria-label="Próximo mês"
        >
          ›
        </button>
      </header>

      <div className="calendario__semana" aria-hidden="true">
        {DIAS_DA_SEMANA.map((dia) => (
          <span key={dia}>{dia}</span>
        ))}
      </div>

      <div
        className="calendario__grade"
        ref={grade}
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={aoSoltar}
      >
        {Array.from({ length: vazios }, (_, indice) => (
          <span key={`vazio-${indice}`} className="calendario__vazio" />
        ))}

        {dias.map((dia) => {
          const ocupados = reservados(dia)
          const numero = Number(dia.slice(-2))

          return (
            <button
              key={dia}
              type="button"
              data-dia={dia}
              className={classeDoDia(dia)}
              disabled={!disponivel(dia)}
              onClick={() => aoClicar(dia)}
              title={
                ocupados > 0
                  ? `${ocupados} de ${capacidade} exemplares reservados`
                  : 'Todos os exemplares livres'
              }
            >
              <span className="calendario__numero">{numero}</span>

              {ocupados > 0 && (
                <span className="calendario__ocupacao">
                  {ocupados}
                  <span className="calendario__ocupacao-texto">
                    {' '}
                    reservado{ocupados > 1 ? 's' : ''}
                  </span>
                </span>
              )}
            </button>
          )
        })}
      </div>

      <p className="calendario__ajuda">
        Arraste sobre os dias para escolher o período — até {maxIntervalo} dias.
      </p>

      <ul className="calendario__legenda">
        <li>
          <span className="calendario__amostra calendario__amostra--livre" />
          Exemplares livres
        </li>

        <li>
          <span className="calendario__amostra calendario__amostra--parcial" />
          Parcialmente reservado
        </li>

        <li>
          <span className="calendario__amostra calendario__amostra--lotado" />
          Sem exemplares
        </li>
      </ul>

      {inicio && fim && (
        <p className="calendario__resumo" role="status">
          {inicio === fim
            ? 'Retirada e devolução no mesmo dia'
            : `${diferencaEmDias(inicio, fim) + 1} dias selecionados`}
        </p>
      )}
    </div>
  )
}
