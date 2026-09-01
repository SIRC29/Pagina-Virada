import { Router } from 'express'
import reservas from './reservas.rotas.js'
import admin from './admin.rotas.js'

/** Todas as rotas da API, num mapa só. */
const rotas = Router()

/**
 * Sinal de vida. Público de propósito: é o que a Vercel e você usam para
 * saber se o servidor subiu, e exigir token aqui só atrapalharia.
 *
 * Não devolve nada sobre o ambiente — versão de Node, variáveis, caminho de
 * arquivo. Endpoint de saúde é a porta que todo mundo bate primeiro.
 */
rotas.get('/saude', (_req, res) => {
  res.status(200).json({ dados: { estado: 'no ar', em: new Date().toISOString() } })
})

rotas.use('/reservas', reservas)
rotas.use('/admin', admin)

export default rotas
