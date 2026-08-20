import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from '../components/Layout'
import Catalogo from '../pages/Catalogo'
import Importar from '../pages/Importar'
import Login from '../pages/Login'
import MinhasReservas from '../pages/MinhasReservas'
import Pagamento from '../pages/Pagamento'
import Painel from '../pages/Painel'
import Perfil from '../pages/Perfil'
import Reserva from '../pages/Reserva'
import RotaPorPapel from './RotaPorPapel'
import RotaProtegida from './RotaProtegida'

/**
 * Rotas da aplicação.
 *
 * O login fica fora do Layout porque tem tela própria, sem barra e sem rodapé.
 * Reserva, minhas reservas e perfil exigem sessão: as três dependem de
 * auth.uid() para o RLS liberar os dados.
 */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<Layout />}>
        <Route path="/" element={<Catalogo />} />

        <Route element={<RotaProtegida />}>
          <Route path="/reservar/:livroId" element={<Reserva />} />
          <Route path="/minhas-reservas" element={<MinhasReservas />} />
          <Route path="/pagamento/:reservaId" element={<Pagamento />} />
          <Route path="/perfil" element={<Perfil />} />
        </Route>

        <Route
          element={<RotaPorPapel papeis={['bibliotecario', 'administrador']} />}
        >
          <Route path="/painel" element={<Painel />} />
          <Route path="/importar" element={<Importar />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
