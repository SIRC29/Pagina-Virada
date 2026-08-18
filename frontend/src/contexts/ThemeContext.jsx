import { createContext, useContext, useEffect, useState } from 'react'

/**
 * Controla o tema claro/escuro da aplicação.
 *
 * Por enquanto o tema fica salvo no localStorage. Quando o login estiver
 * pronto, este contexto passará a ler e gravar profiles.tema no Supabase,
 * para que a preferência acompanhe o usuário em qualquer dispositivo.
 */

const ThemeContext = createContext(null)

const CHAVE_STORAGE = 'pagina-virada:tema'

export function ThemeProvider({ children }) {
  const [tema, setTema] = useState(() => {
    return localStorage.getItem(CHAVE_STORAGE) || 'claro'
  })

  useEffect(() => {
    document.documentElement.setAttribute('data-tema', tema)
    localStorage.setItem(CHAVE_STORAGE, tema)
  }, [tema])

  function alternarTema() {
    setTema((atual) => (atual === 'claro' ? 'escuro' : 'claro'))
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
