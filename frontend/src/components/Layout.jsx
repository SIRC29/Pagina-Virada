import { Outlet } from 'react-router-dom'
import Navbar from './Navbar'

/** Moldura das telas internas: barra de navegação + conteúdo da rota. */
export default function Layout() {
  return (
    <>
      <Navbar />
      <Outlet />
    </>
  )
}
