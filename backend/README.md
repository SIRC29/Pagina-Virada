# Backend — Livraria Página Virada

API em Node/Express que guarda o que o navegador não pode decidir: **dinheiro,
status de reserva, código de retirada e papéis de usuário**.

---

## Por que existe

O site conversava direto com o Supabase, e o RLS liberava a linha inteira da
reserva para o dono dela. Na prática, isso significava que a tela de pagamento
gravava `valor_pago` sozinha — e um pedido montado à mão fazia o mesmo:

```bash
# Isto FUNCIONAVA antes deste backend existir.
curl -X PATCH "$SUPABASE_URL/rest/v1/reservas?id=eq.1" \
  -H "apikey: $ANON" -H "Authorization: Bearer $MEU_TOKEN" \
  -d '{"valor_pago": 0.01, "status": "confirmada"}'
```

Hoje o banco recusa qualquer escrita em `reservas` vinda do navegador. A conta
é refeita aqui, a partir de `livros.preco`.

---

## O que continua no Supabase

**Senhas.** O Supabase Auth guarda o hash bcrypt e nunca expõe a senha. Este
backend não recebe, não trafega e não guarda senha nenhuma — o que ele vê é o
token JWT já emitido, e só para conferir a assinatura.

**Leituras públicas.** Vitrine, busca e categorias continuam indo direto ao
Supabase, protegidas por RLS. Passá-las por aqui só acrescentaria um salto de
rede a dados que já são públicos.

---

## Como rodar

```bash
cd backend
npm install
cp .env.example .env
npm run chave        # gere DUAS: uma para CHAVE_CRIPTOGRAFIA, outra para PIMENTA_CODIGO
npm run dev
```

Confira: <http://localhost:3333/api/saude>

O servidor **se recusa a subir** se faltar variável de ambiente, dizendo qual.
Isso é proposital: um segredo faltando descoberto às onze da noite, no meio de
uma reserva, é bem pior.

### Rodar tudo

```bash
npm run testar:tudo
```

Encadeia os três abaixo. Cada um cria o que precisa e apaga no fim.

### Atacar o próprio sistema

```bash
npm run testar:seguranca
```

Tenta 11 ataques com token de cliente comum, direto no PostgREST — virar
administrador, ler o código cifrado, criar reserva a R$ 0,01, marcar como
paga — e confere que as seis operações legítimas continuam funcionando.

Existe porque a falha mais séria do projeto passou meses aberta enquanto a
documentação afirmava que estava fechada. Ninguém tinha tentado.

### Testar o fluxo inteiro

Com o servidor rodando em outro terminal:

```bash
npm run testar
```

Percorre reserva → código → entrega recusada por saldo → pagamento do sinal →
recusa por pagamento parcial → recebimento no balcão → código errado (422) →
código certo (200) → auditoria. Cria uma conta e uma reserva próprias e
**apaga tudo no fim**, inclusive se um passo falhar.

É o único jeito de provar essas regras: elas dependem de sessão logada, e
nenhuma leitura de código mostra que funcionam.

### Testar os convites

```bash
npm run testar:convites
```

Convida um e-mail sem conta, cria a conta e confere que ela **nasceu
administradora**; confirma que o convite foi queimado; convida quem já tem
conta e confere que foi promovido na hora; revoga; e tenta tudo de novo como
cliente comum, esperando 403.

### As variáveis

| Variável | O que é |
|---|---|
| `SUPABASE_URL` | a mesma do frontend, só o domínio |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API Keys → service_role |
| `CHAVE_CRIPTOGRAFIA` | 32 bytes base64; cifra os códigos de retirada |
| `PIMENTA_CODIGO` | 32 bytes base64; entra no hash do código |
| `PORTA` | padrão 3333 |
| `ORIGENS_PERMITIDAS` | lista de origens do CORS, separadas por vírgula |

> **A `service_role` passa por cima de todo o RLS.** Ela nunca pode receber o
> prefixo `VITE_` nem encostar em `frontend/.env` — o Vite grava as variáveis
> `VITE_` dentro do bundle, que qualquer visitante lê.

> **Perder a `CHAVE_CRIPTOGRAFIA` inutiliza os códigos já gravados.** Não há
> recuperação. Guarde junto das suas senhas.

---

## Rotas

| Método | Rota | Quem | Respostas |
|---|---|---|---|
| GET | `/api/saude` | público | 200 |
| POST | `/api/reservas` | logado | 201 · 400 · 401 · 409 |
| GET | `/api/reservas/:id/codigo` | dono | 200 · 403 · 404 |
| POST | `/api/reservas/:id/pagamento` | dono | 200 · 400 · 409 |
| POST | `/api/reservas/:id/cancelamento` | dono ou equipe | 200 · 409 |
| POST | `/api/reservas/:id/recebimento` | equipe | 200 · 409 |
| POST | `/api/reservas/:id/entrega` | equipe | 200 · 409 · 422 · 429 |
| POST | `/api/reservas/:id/destravar` | administrador | 200 · 403 |
| GET | `/api/admin/usuarios` | administrador | 200 · 403 |
| PUT | `/api/admin/usuarios/:id/papel` | administrador | 200 · 400 · 409 |
| PUT | `/api/admin/usuarios/:id/ativo` | administrador | 200 · 409 |
| GET | `/api/admin/auditoria` | administrador | 200 |
| GET | `/api/admin/convites` | administrador | 200 · 403 |
| POST | `/api/admin/convites` | administrador | 201 · 400 · 409 |
| DELETE | `/api/admin/convites/:id` | administrador | 200 · 404 |

Toda resposta tem uma de duas formas:

```jsonc
{ "dados": { … } }                                  // deu certo
{ "erro": { "mensagem": "…", "codigo": "…" } }      // não deu
```

`codigo` é um identificador estável (`sem_estoque`, `codigo_invalido`,
`ultimo_administrador`). A interface reage por ele, nunca pelo texto.

---

## Como o código de retirada funciona

1. Nasce aleatório (`crypto.randomInt`, alfabeto sem `O/0/I/1/S/5`, ~39 bits).
2. Vai para o banco em **duas** formas: cifrado em AES-256-GCM (reversível,
   para o dono recuperar) e em HMAC-SHA-256 com pimenta (para o índice único
   e para conferir).
3. O texto claro sai daqui em exatamente dois momentos: na criação e quando o
   **dono** pede o dele.
4. Na entrega, o livreiro digita o que o cliente dita. A comparação é por
   hash, em tempo constante.

Por que aleatório e não sequencial: o formato antigo era `PV-2026-0001`. Quem
visse um código adivinhava o próximo — e cifrar um código adivinhável é
teatro.

Força bruta é contida por camadas: 5 tentativas por reserva a cada 15 min
(429) e trava permanente na décima, liberável só por administrador.

---

## Estrutura

```
src/
  servidor.js     sobe a porta (não roda na Vercel)
  app.js          helmet, CORS, JSON, rotas, tratamento de erro
  config/         ambiente (valida env), supabase (service_role)
  rotas/          um arquivo por área; middlewares por linha
  controllers/    HTTP entra, serviço é chamado, HTTP sai
  servicos/       as regras — dinheiro, código, papéis, auditoria
  middlewares/    autenticar, exigirPapel, validar, limitar, erros
  utilitarios/    ErroHttp, respostas, criptografia, código
```

A ordem dos middlewares em cada rota é a política de segurança, e se lê da
esquerda para a direita: quem é você → você pode → não martele → o corpo tem
forma válida → só então age.

---

## Publicar na Vercel

Projeto **separado** do frontend:

1. Novo projeto na Vercel apontando para este repositório.
2. **Root Directory**: `Pagina-Virada/backend`.
3. Cadastre as variáveis do `.env` em *Environment Variables* — elas não
   sobem com o código.
4. Depois do deploy, grave a URL publicada em `VITE_API_URL` no projeto do
   **frontend** e republique-o.

A ordem importa: frontend novo sem backend no ar deixa reservar, pagar e
entregar sem funcionar em produção.

**Publicado em:** <https://backend-neon-phi-igez735bod.vercel.app>

### Conferir uma instância publicada

```bash
API_URL=https://backend-neon-phi-igez735bod.vercel.app npm run testar:tudo
```

E, antes de qualquer coisa, o teste que mais importa depois de um deploy:

```bash
API_URL=... node testes/chaves-producao.mjs
```

Ele grava um código com a chave **local** e pede à instância publicada que o
leia. Chaves diferentes em produção tornam ilegível todo código de retirada
já gravado — e o sintoma só aparece no balcão, com o cliente na frente.

`api/index.js` é a porta de entrada da Vercel; `vercel.json` manda tudo para
ela.
