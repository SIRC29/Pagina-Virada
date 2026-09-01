/**
 * Porta de entrada na Vercel.
 *
 * A Vercel procura funções dentro de `api/`. Este arquivo só reexporta o
 * app do Express — quem abre a porta lá é a plataforma, não o nosso
 * `servidor.js`.
 */
export { default } from '../src/app.js'
