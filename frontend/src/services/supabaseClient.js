import { createClient } from '@supabase/supabase-js'

/**
 * Cliente único do Supabase usado por toda a aplicação.
 *
 * As credenciais vêm do arquivo .env (veja .env.example). A anon key é
 * pública por natureza — quem protege os dados é o RLS que configuramos
 * no banco, não o segredo da chave.
 */

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Permite que as telas avisem o usuário em vez de quebrar sem explicação. */
export const supabaseConfigurado = Boolean(url && anonKey)

if (!supabaseConfigurado) {
  console.warn(
    'Supabase não configurado. Copie .env.example para .env e preencha ' +
      'VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.',
  )
}

export const supabase = supabaseConfigurado ? createClient(url, anonKey) : null
