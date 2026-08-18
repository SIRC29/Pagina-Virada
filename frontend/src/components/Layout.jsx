import { Outlet } from 'react-router-dom'
import Navbar from './Navbar'
import Rodape from './Rodape'

/** Moldura das telas internas: barra de navegação, conteúdo e rodapé. */
export default function Layout() {
  return (
    <div className="layout">
      <Navbar />

      <Outlet />

      <Rodape />
    </div>
  )
}
