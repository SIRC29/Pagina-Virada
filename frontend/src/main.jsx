import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

/**
 * Abre a conexão com o Supabase antes de alguém precisar dela.
 *
 * A primeira requisição a um domínio novo paga DNS, TCP e TLS antes de
 * pedir qualquer coisa — uns 200 a 400 ms parados. O preconnect faz esse
 * aperto de mão acontecer enquanto o React ainda está montando, e tanto a
 * consulta ao catálogo quanto as capas (que passam a ser servidas do
 * Storage) chegam já com a estrada pronta.
 *
 * Fica aqui, e não no index.html, para o endereço vir do .env e não haver
 * duas verdades sobre qual é o projeto.
 */
function prepararConexao() {
  const endereco = import.meta.env.VITE_SUPABASE_URL

  if (!endereco) return

  try {
    const origem = new URL(endereco).origin

    for (const tipo of ['preconnect', 'dns-prefetch']) {
      const elo = document.createElement('link')

      elo.rel = tipo
      elo.href = origem
      if (tipo === 'preconnect') elo.crossOrigin = 'anonymous'

      document.head.appendChild(elo)
    }
  } catch {
    // URL malformada no .env: o app avisa disso em tela própria.
  }
}

prepararConexao()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
