import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { obterConfiguracoes } from '../services/configuracoes'
import './Rodape.css'

/** Rodapé com os dados de contato e as regras da pré-venda. */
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

  const ano = new Date().getFullYear()

  return (
    <footer className="rodape">
      <div className="container rodape__conteudo">
        <div className="rodape__coluna rodape__coluna--marca">
          <p className="rodape__marca">{configuracoes.nome_livraria}</p>

          <p className="rodape__frase">
            Vitrine literária com reserva de lançamentos e retirada no balcão.
          </p>

          {configuracoes.endereco && (
            <p className="rodape__linha">{configuracoes.endereco}</p>
          )}
        </div>

        <div className="rodape__coluna">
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

          {configuracoes.chave_pix && (
            <p className="rodape__linha rodape__pix">
              PIX: {configuracoes.chave_pix}
            </p>
          )}
        </div>

        <div className="rodape__coluna">
          <p className="rodape__titulo">Como funciona a reserva</p>

          {configuracoes.reservas_ativas ? (
            <>
              <p className="rodape__linha">
                Sinal de {configuracoes.percentual_sinal ?? 50}% garante o
                exemplar
              </p>

              {configuracoes.desconto_prevenda > 0 && (
                <p className="rodape__linha">
                  {configuracoes.desconto_prevenda}% de desconto pagando o total
                  antecipado
                </p>
              )}

              <p className="rodape__linha">
                Até {configuracoes.dias_para_retirada ?? 30} dias para retirar
                após o lançamento
              </p>
            </>
          ) : (
            <p className="rodape__linha">Reservas temporariamente suspensas</p>
          )}
        </div>

        <div className="rodape__coluna">
          <p className="rodape__titulo">Navegar</p>

          <p className="rodape__linha">
            <Link to="/">Vitrine</Link>
          </p>

          <p className="rodape__linha">
            <Link to="/minhas-reservas">Minhas reservas</Link>
          </p>

          <p className="rodape__linha">
            <Link to="/perfil">Meu perfil</Link>
          </p>
        </div>
      </div>

      <div className="container rodape__base">
        <p>
          © {ano} {configuracoes.nome_livraria}
        </p>

        <p>Retirada exclusivamente no balcão da loja.</p>
      </div>
    </footer>
  )
}
