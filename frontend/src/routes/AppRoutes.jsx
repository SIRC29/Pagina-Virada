import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from '../components/Layout'
import Catalogo from '../pages/Catalogo'
import Login from '../pages/Login'

/**
 * Rotas da aplicação.
 *
 * O login fica fora do Layout porque tem tela própria, sem barra de navegação.
 * As telas de reserva e do painel administrativo entrarão aqui dentro de
 * <RotaProtegida>, nos próximos passos.
 */
export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<Layout />}>
        <Route path="/" element={<Catalogo />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
