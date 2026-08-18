import { createContext, useContext, useEffect, useState } from 'react'
import { useAuth } from './AuthContext'

/**
 * Controla o tema claro/escuro.
 *
 * Visitante sem conta: a preferência fica no localStorage do navegador.
 * Usuário logado: vale o que está em profiles.tema, para a escolha
 * acompanhar a pessoa em qualquer dispositivo. Por isso este provider
 * precisa ficar dentro do AuthProvider.
 */

const ThemeContext = createContext(null)

const CHAVE_STORAGE = 'pagina-virada:tema'

export function ThemeProvider({ children }) {
  const { perfil, autenticado, atualizarPerfil } = useAuth()

  const [tema, setTema] = useState(() => {
    return localStorage.getItem(CHAVE_STORAGE) || 'claro'
  })

  useEffect(() => {
    document.documentElement.setAttribute('data-tema', tema)
    localStorage.setItem(CHAVE_STORAGE, tema)
  }, [tema])

  // Ao entrar, o tema salvo na conta tem prioridade sobre o do navegador.
  useEffect(() => {
    if (perfil?.tema && perfil.tema !== tema) {
      setTema(perfil.tema)
    }
    // Só queremos reagir à troca de perfil, e não a cada mudança local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil?.tema])

  function alternarTema() {
    const novo = tema === 'claro' ? 'escuro' : 'claro'

    setTema(novo)

    if (autenticado) {
      // A tela não espera o banco: se falhar, o tema local continua valendo.
      atualizarPerfil({ tema: novo }).catch((problema) => {
        console.error('Não foi possível salvar o tema:', problema.message)
      })
    }
  }

  return (
    <ThemeContext.Provider value={{ tema, alternarTema }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTema() {
  const contexto = useContext(ThemeContext)

  if (!contexto) {
    throw new Error('useTema precisa estar dentro de <ThemeProvider>')
  }

  return contexto
}
