import { useRef } from 'react'
import {
  diasDoMes,
  formatarData,
  hoje,
  nomeDoMes,
  primeiroDiaDaSemana,
} from '../utils/datas'
import './Calendario.css'

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/**
 * Calendário de retirada, no espírito do Google Agenda.
 *
 * A reserva de pré-venda tem uma data só — o dia em que a pessoa vai ao
 * balcão. Ainda assim o gesto de arrastar continua: no celular dá para
 * correr o dedo pelos dias e soltar no escolhido, no computador o mesmo
 * com o mouse. Quem preferir só tocar, toca; quem usa teclado, navega
 * pelos botões normalmente.
 *
 * O que aparece de outras pessoas é apenas quantas retiradas já estão
 * marcadas em cada dia. Nome e contato de terceiros não chegam até aqui —
 * a função do banco devolve contagem, e nada mais.
 */
export default function Calendario({
  ano,
  mes,
  onMudarMes,
  selecionado,
  onSelecionar,
  agenda = {},
  capacidade = 12,
  minimo,
  maximo,
}) {
  // Guarda o dia sob o dedo durante o arrasto, antes de virar seleção.
  const arrastando = useRef(false)

  const dias = diasDoMes(ano, mes)
  const vazios = primeiroDiaDaSemana(ano, mes)
  const hojeIso = hoje()

  /** Um dia só pode ser escolhido dentro da janela e com vaga no balcão. */
  function situacao(dia) {
    if (minimo && dia < minimo) return 'cedo'
    if (maximo && dia > maximo) return 'tarde'
    if ((agenda[dia] ?? 0) >= capacidade) return 'lotado'

    return 'livre'
  }

  /**
   * Descobre o dia sob o ponteiro.
   *
   * Precisa ser pelo ponto, e não pelo evento: no toque, todo pointermove
   * continua sendo entregue ao elemento onde o dedo encostou primeiro, então
   * event.target apontaria sempre para o dia de origem.
   */
  function diaDoEvento(evento) {
    const alvo = document.elementFromPoint(evento.clientX, evento.clientY)

    return alvo?.closest('[data-dia]')?.dataset.dia ?? null
  }

  function escolher(dia) {
    if (!dia || situacao(dia) !== 'livre') return

    onSelecionar(dia === selecionado ? null : dia)
  }

  function aoPressionar(evento) {
    const dia = diaDoEvento(evento)

    if (!dia) return

    arrastando.current = true

    // Sem a captura, o ponteiro que sai da grade para de mandar eventos e o
    // arrasto morre no meio.
    try {
      evento.currentTarget.setPointerCapture(evento.pointerId)
    } catch {
      // Alguns ponteiros sintéticos recusam a captura; o clique ainda funciona.
    }

    escolher(dia)
  }

  function aoMover(evento) {
    if (!arrastando.current) return

    const dia = diaDoEvento(evento)

    if (dia && dia !== selecionado && situacao(dia) === 'livre') {
      onSelecionar(dia)
    }
  }

  function aoSoltar(evento) {
    arrastando.current = false

    try {
      evento.currentTarget.releasePointerCapture(evento.pointerId)
    } catch {
      // Idem: soltar uma captura que nunca existiu não é problema.
    }
  }

  return (
    <div className="calendario">
      <header className="calendario__cabecalho">
        <button
          type="button"
          className="calendario__navegar"
          onClick={() => onMudarMes(mes === 0 ? ano - 1 : ano, mes === 0 ? 11 : mes - 1)}
          aria-label="Mês anterior"
        >
          ‹
        </button>

        <h3 className="calendario__mes">{nomeDoMes(ano, mes)}</h3>

        <button
          type="button"
          className="calendario__navegar"
          onClick={() => onMudarMes(mes === 11 ? ano + 1 : ano, mes === 11 ? 0 : mes + 1)}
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
        onPointerDown={aoPressionar}
        onPointerMove={aoMover}
        onPointerUp={aoSoltar}
        onPointerCancel={aoSoltar}
      >
        {/* Casas vazias até o primeiro dia cair na coluna certa. */}
        {Array.from({ length: vazios }, (_, indice) => (
          <span key={`vazio-${indice}`} className="calendario__vazio" />
        ))}

        {dias.map((dia) => {
          const estado = situacao(dia)
          const agendadas = agenda[dia] ?? 0
          const escolhido = dia === selecionado
          const ehHoje = dia === hojeIso
          const ehLancamento = dia === minimo

          const ocupacao = Math.min(agendadas / capacidade, 1)

          return (
            <button
              key={dia}
              type="button"
              data-dia={dia}
              disabled={estado !== 'livre'}
              aria-pressed={escolhido}
              aria-label={`${formatarData(dia)}${
                estado === 'livre'
                  ? `, ${agendadas} de ${capacidade} retiradas marcadas`
                  : ', indisponível'
              }`}
              className={[
                'calendario__dia',
                escolhido ? 'calendario__dia--escolhido' : '',
                ehHoje ? 'calendario__dia--hoje' : '',
                ehLancamento ? 'calendario__dia--lancamento' : '',
                estado === 'lotado' ? 'calendario__dia--lotado' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => escolher(dia)}
            >
              <span className="calendario__numero">{Number(dia.slice(8))}</span>

              {/* Barrinha de ocupação: o quanto o balcão já está tomado. */}
              {estado === 'livre' && agendadas > 0 && (
                <span
                  className="calendario__ocupacao"
                  style={{ '--ocupacao': ocupacao }}
                />
              )}

              {estado === 'lotado' && (
                <span className="calendario__cheio">cheio</span>
              )}
            </button>
          )
        })}
      </div>

      <footer className="calendario__legenda">
        <span className="calendario__legenda-item">
          <i className="calendario__amostra calendario__amostra--livre" />
          livre
        </span>

        <span className="calendario__legenda-item">
          <i className="calendario__amostra calendario__amostra--ocupado" />
          com retiradas
        </span>

        <span className="calendario__legenda-item">
          <i className="calendario__amostra calendario__amostra--indisponivel" />
          indisponível
        </span>
      </footer>
    </div>
  )
}
