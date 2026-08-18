import { useEffect, useState } from 'react'
import { obterConfiguracoes } from '../services/configuracoes'
import './Rodape.css'

/** Rodapé com os dados de contato vindos da tabela configuracoes. */
export default function Rodape() {
  const [configuracoes, setConfiguracoes] = useState(null)

  useEffect(() => {
    // Sem configurações o rodapé simplesmente não aparece: é informação de
    // apoio, e derrubar a página por causa dela seria desproporcional.
    obterConfiguracoes()
      .then(setConfiguracoes)
      .catch((problema) => {
        console.error('Rodapé sem configurações:', problema.message)
      })
  }, [])

  if (!configuracoes) return null

  return (
    <footer className="rodape">
      <div className="rodape__conteudo">
        <div>
          <p className="rodape__marca">{configuracoes.nome_livraria}</p>

          {configuracoes.endereco && (
            <p className="rodape__linha">{configuracoes.endereco}</p>
          )}
        </div>

        <div>
          <p className="rodape__titulo">Contato</p>

          {configuracoes.telefone && (
            <p className="rodape__linha">{configuracoes.telefone}</p>
          )}

          {configuracoes.email_contato && (
            <p className="rodape__linha">
              <a href={`mailto:${configuracoes.email_contato}`}>
                {configuracoes.email_contato}
              </a>
            </p>
          )}
        </div>

        <div>
          <p className="rodape__titulo">Reservas</p>

          <p className="rodape__linha">
            {configuracoes.reservas_ativas
              ? `Prazo de até ${configuracoes.dias_maximos_reserva} dias`
              : 'Reservas temporariamente suspensas'}
          </p>

          <p className="rodape__linha">Retirada no balcão da loja</p>
        </div>
      </div>
    </footer>
  )
}
