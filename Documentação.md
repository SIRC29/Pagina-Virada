# Livraria Página Virada — Documentação do sistema

> **Para quem chega agora (inclusive uma nova conversa com a IA):** este
> arquivo é a fonte de verdade do projeto. Leia as seções 1 a 4 para
> entender o que o sistema é; consulte a 5, a 6 e a 7 na hora de mexer no código;
> a 9 lista o que ainda falta e a 10 registra o que já mudou.
>
> **Regra de manutenção:** toda alteração no sistema deve ser refletida aqui,
> com uma linha nova no histórico da seção 10.

Última atualização: **01/09/2026**

> ✅ **Sistema inteiro no ar** (01/09/2026, noite).
>
> | peça | endereço |
> |---|---|
> | site | https://pagina-virada.vercel.app |
> | API | https://backend-neon-phi-igez735bod.vercel.app |
> | banco | Supabase, ref `ltkuafbqliexjatrxarn` |
>
> As três suítes de teste passam **contra a API publicada**, e as 11
> tentativas de ataque voltam 403. Para subir um ambiente do zero: seção 2.
> Para trazer um banco antigo até aqui: `database/atualizacao.sql`.

---

## 1. O que é o projeto

Vitrine literária da Livraria Página Virada, com módulo de reserva. Nasceu
de um desafio acadêmico cujos requisitos eram:

- catálogo virtual hospedado, com domínio configurado;
- formulário em que o cliente reserva um título **gravando seus contatos no
  banco**;
- comprovação de estabilidade do ambiente;
- processo de implantação documentado e manual de uso para os livreiros;
- stack: Supabase (Postgres + Auth), React em JavaScript, backend Node e
  integração com Google Books.

### A mudança de rumo mais importante

O sistema **não é uma biblioteca**. Foi decidido em 20/08/2026 que a reserva
é uma **compra antecipada (pré-venda)**: o cliente reserva, paga (integral ou
sinal), retira no balcão e **fica com o livro**. Não existe devolução.

Todo o vocabulário do sistema segue isso — quem encontrar resquício de
"empréstimo" ou "devolução" está olhando código velho.

---

## 2. Como rodar

### Montando um projeto Supabase novo

Necessário quando não existe banco ainda, ou quando o projeto anterior foi
perdido.

1. Crie o projeto em [supabase.com](https://supabase.com) e espere ficar verde.
2. **SQL Editor → New query** → cole `database/instalacao_completa.sql`
   inteiro → **Run**. Um arquivo só monta tudo: tabelas, RLS, funções,
   gatilhos, baldes de arquivo e o acervo de demonstração.
3. **Project Settings → Data API** → copie *Project URL* e a chave *anon*
   para `frontend/.env`.
4. **Authentication → Sign In / Providers → Google**: ligue a chave, cadastre
   o Client ID e o Secret. **Este passo é por projeto e não se herda**: um
   projeto Supabase novo nasce só com e-mail/senha, mesmo que o Google já
   estivesse funcionando no anterior. Ver *"O Google é por projeto"* na
   seção 8.
5. **Google Cloud → APIs e serviços → Credenciais → seu OAuth client**: em
   *URIs de redirecionamento autorizados*, acrescente
   `https://SEU-REF.supabase.co/auth/v1/callback` — com o ref **do projeto
   novo**. O do projeto antigo não vale mais.
6. **Authentication → URL Configuration**: *Site URL* com o endereço de
   produção e, em *Redirect URLs*, `http://localhost:5173/**` e o endereço
   publicado com `/**`.
7. Crie sua conta pelo site, depois rode `database/promover_administrador.sql`
   (trocando o e-mail) para virar administrador.
8. Suba o backend (`backend/README.md`) e aponte `VITE_API_URL` para ele.
   **Sem isso, reservar, pagar e entregar não funcionam** — essas operações
   deixaram de ser permitidas ao navegador.
9. Entre em **Reservas** e clique em **"Trazer N para cá"** para hospedar as
   capas — sem isso a vitrine fica lenta.

> **Contas não são recuperáveis.** Usuários vivem em `auth.users`, gerenciado
> pelo Supabase Auth. Projeto novo significa cadastros novos.

### Rodando o frontend

```bash
cd Pagina-Virada/frontend
npm install
npm run dev
```

O site sobe em `http://localhost:5173`. **Essa porta importa**: é o endereço
de retorno cadastrado no Google OAuth do Supabase.

### Variáveis de ambiente (`frontend/.env`)

| Variável | Obrigatória | Observação |
|---|---|---|
| `VITE_SUPABASE_URL` | sim | **Só o domínio**, sem `/rest/v1` no fim |
| `VITE_SUPABASE_ANON_KEY` | sim | chave pública (anon), nunca a `service_role` |
| `VITE_API_URL` | sim | endereço do `backend/`, sem barra no fim |
| `VITE_GOOGLE_BOOKS_API_KEY` | não | sem ela, a busca usa a Open Library |

`frontend/.env.example` traz o passo a passo de cada uma.

> **Armadilha já vivida:** a URL do Supabase estava com `/rest/v1/` colado no
> fim. O login com Google quebrava e o perfil voltava 401. Se algo assim
> reaparecer, confira essa linha primeiro.

### Se a tela ficar vazia ou aparecer `504 Outdated Optimize Dep`

Acontece quando um pacote npm é instalado com o dev server rodando. O Vite
fica com o cache de dependências desatualizado.

```bash
rm -rf node_modules/.vite && npm run dev
```

### Publicando na Vercel

O site está no ar em **https://pagina-virada.vercel.app**.

- **Root Directory** do projeto na Vercel: `Pagina-Virada/frontend`. É a pasta
  que tem o `package.json`, e é onde a Vercel procura o `vercel.json`.
- **Environment Variables**: as mesmas do `.env` local. Elas não sobem junto
  com o código (o `.env` está no `.gitignore`) — precisam ser cadastradas na
  Vercel à mão, e o projeto **redeployado** depois, porque o Vite grava o
  valor dentro do bundle no momento da build.
- **`frontend/vercel.json`** manda toda rota desconhecida servir o
  `index.html`. Sem isso, abrir `/login` direto ou dar F5 em qualquer página
  interna devolve **404** — ver a seção 8.

Depois de publicar, os dois endereços precisam estar cadastrados no Supabase
(*Authentication → URL Configuration*) e no Google Cloud, senão o login com
Google volta para o lugar errado.

---

## 3. Regras de negócio

### Pré-venda x pronta-entrega

Um título está **em pré-venda** enquanto `data_lancamento` for maior que
hoje. Passado ou nulo = **pronta-entrega**. Toda a lógica deriva daí
(`frontend/src/utils/venda.js`).

### Formas de pagamento

| | Pré-venda | Pronta-entrega |
|---|---|---|
| Pagar tudo agora (com desconto) | sim | sim |
| Sinal de 50% | sim | sim |
| Pagar só na retirada | **não** | sim |

O motivo de bloquear "pagar na retirada" na pré-venda: a livraria encomenda
o exemplar antes de vendê-lo. Sem nenhum dinheiro na mesa, a desistência sai
do bolso dela. O desconto de pagamento integral é o que a loja compra em
troca de receber antes.

Os percentuais são configuráveis em `configuracoes`:
`percentual_sinal` (padrão 50) e `desconto_prevenda` (padrão 10).

### Datas de retirada

A janela vai do lançamento (ou de hoje, na pronta-entrega) até
`dias_para_retirada` dias depois. O calendário fecha o dia quando ele atinge
`capacidade_balcao` retiradas.

### Entrega exige quitação

O livro só sai da loja com o valor **inteiro** pago. "Confirmada" garante o
exemplar, não quer dizer quitada: quem adiantou só o sinal fica exatamente
nesse estado.

Por isso o que libera a entrega é o **saldo**, não o status. Com saldo em
aberto, o botão "Livro entregue" fica desabilitado e o painel diz qual dos
dois casos é — *pagamento pendente* (nada pago) ou *pagamento parcial*
(faltam R$ X). O caminho para destravar é receber: pelo botão "Recebi … no
balcão" ou pelo cliente quitando no site.

O backend recusa igual, com 409 `pagamento_pendente` ou `pagamento_parcial` —
desabilitar um botão nunca impediu ninguém de chamar a rota à mão.

### Estados da reserva

```
aguardando_pagamento → confirmada → retirada
         ↓                 ↓
     cancelada         cancelada
         (ou expirada, se o prazo passar)
```

### Estoque

`quantidade_disponivel` é **número derivado**, mantido por gatilho no banco.
Nunca escreva nessa coluna pelo frontend: duas pessoas lendo "1 disponível"
ao mesmo tempo reservariam as duas. A conta é refeita dentro da transação de
cada reserva.

---

## 4. Estado atual

### Pronto e verificado

- Vitrine com hero, filtros, busca e separação pré-venda / pronta-entrega
- Rodízio de capas no topo, passando os próximos lançamentos sozinho
- Login por e-mail/senha e por Google
- Formulário de reserva com calendário de retirada (arrasta com dedo/mouse)
- Trecho de degustação ("leia as primeiras páginas")
- Minhas reservas, com aviso de pendência e cancelamento
- Tela de pagamento simulada, com QR code
- Painel do livreiro: calendário, lista do dia, detalhe e ações
- Importação de títulos da Open Library / Google Books
- Foto de perfil com upload
- Tema claro e escuro, responsivo

### Pronto mas **não testado de ponta a ponta**

Estes caminhos exigem sessão logada, o que o ambiente de verificação da IA
não consegue fazer. Foram verificados por build, lint e carregamento de
módulo, mas **ninguém executou o fluxo real ainda**:

- **as telas** de reserva, pagamento, modal do comprovante, aba Equipe e
  entrega — o `npm run testar` prova as regras por trás delas, mas ninguém
  clicou nos botões ainda
- upload de foto de perfil
- promover e suspender contas pela tela (a rota foi testada, a tela não)

**Esta é a primeira coisa a testar numa próxima sessão.**

### Verificado por teste automatizado

Três suítes no backend (`npm run testar:tudo`), todas contra o banco de
verdade e com token real. Todas passam.

**`testar:seguranca`** — 11 ataques com credencial de cliente comum, todos
recusados com 403: virar administrador, virar bibliotecário, mexer no
próprio `ativo`, promover junto do telefone, ler o código cifrado, `select *`
em reservas, criar reserva a R$ 0,01, marcar como paga, marcar como
retirada, apagar reserva alheia, escrever na auditoria. E seis operações
legítimas que continuam funcionando.

**`testar:convites`** — convida um e-mail sem conta, cria a conta e confere
que ela nasceu administradora; o convite queimado; promoção na hora para
quem já tem conta; revogação; e 403 para cliente que tenta se convidar.

**`testar`** — os nove passos do fluxo de reserva:

| passo | resultado |
|---|---|
| criar reserva mandando preço falso | 201, e o servidor gravou o preço do catálogo |
| dono recupera o próprio código | 200, igual ao da criação |
| código em claro no banco | não está — só a cifra |
| entregar sem ter pago | 409 `pagamento_pendente` |
| pagar o sinal | 200, cobrou metade |
| entregar com metade paga | 409 `pagamento_parcial` |
| receber o saldo no balcão | 200 |
| código errado | 422, com tentativas restantes |
| código certo (minúsculo, sem hífen) | 200, status `retirada` |
| entregar de novo | 409 `ja_retirada` |

E por ataque manual com token de cliente: inserir reserva e gravar
`valor_pago` voltam **403**.

### Não começado

- Domínio próprio (o deploy já existe: **pagina-virada.vercel.app**)
- Chave do Google Books (a importação hoje usa só a Open Library)
- Documento de implantação e manual do livreiro
- Comprovação de estabilidade do ambiente

---

## 5. Banco de dados (Supabase)

### Arquivos SQL

| Arquivo | Quando usar |
|---|---|
| `instalacao_completa.sql` | **Monta o banco inteiro do zero.** É o único necessário para instalar |
| `atualizacao.sql` | **Curto (200 linhas).** Traz um banco já instalado até a versão atual. Mesmo conteúdo do instalação, separado para colar sem risco de reaproveitar uma aba antiga |
| `promover_administrador.sql` | Avulso: promove uma conta a administrador |
| `historico/*.sql` | Registro de como o modelo evoluiu. **Não use para instalar** |

Ambos são idempotentes — rodar de novo não duplica nem quebra.

Os arquivos em `historico/` aplicavam `ALTER TABLE` sobre um banco que já
existia. Servem para mostrar a evolução do trabalho; o
`instalacao_completa.sql` já nasce com o modelo final.

### Tabelas (colunas conferidas na API em 20/08/2026)

**`livros`**
`id, google_books_id, titulo, autor, editora, isbn, descricao, capa_url,
categoria_id, quantidade_total, quantidade_disponivel, ativo, criado_em,
atualizado_em, lancamento, ano_publicacao, preco, preco_prevenda,
data_lancamento, paginas, trecho, fonte_trecho`

**`reservas`**
`id, livro_id, usuario_id, data_retirada, data_devolucao, status, observacao,
criado_em, atualizado_em, nome_contato, email_contato, telefone_contato,
quantidade, preco_unitario, valor_total, forma_pagamento, valor_sinal,
valor_pago, pago_em, meio_pagamento, parcelas, codigo_cifrado, codigo_hash,
tentativas_entrega, entregue_em`

> `data_devolucao` é herança do modelo antigo. Continua na tabela, agora
> nulável, e **não é usada por nada**.

> A coluna `codigo` **não existe mais**. Foi substituída por
> `codigo_cifrado` + `codigo_hash`, ambas com `revoke select` para o
> navegador — nem o dono da reserva as lê. Por isso `select *` em
> `reservas` devolve erro de permissão: liste as colunas.

**`profiles`**
`id, nome, foto_url, role, tema, ativo, criado_em, atualizado_em, telefone`

**`configuracoes`**
`id, nome_livraria, email_contato, telefone, endereco, dias_maximos_reserva,
reservas_ativas, atualizado_em, chave_pix, percentual_sinal,
desconto_prevenda, capacidade_balcao, dias_para_retirada`

> `dias_maximos_reserva` é da versão antiga e foi substituída por
> `dias_para_retirada`. Nada lê a coluna velha.

**`categorias`**
`id, nome, descricao, ativo, criado_em` — 11 linhas cadastradas.

### Funções

| Função | Para quê |
|---|---|
| `tem_papel(text[])` | `security definer`, checa papel sem cair no RLS de `profiles` |
| `retiradas_por_dia(inicio, fim, livro_id)` | Contagem por dia para o calendário do cliente |
| `recalcular_estoque(livro_id)` | Refaz `quantidade_disponivel` |

### Segurança — leia antes de mexer

1. **O banco é a parede; o backend é a porta.** Guardas de rota no React são
   conforto visual. Quem impede acesso indevido são as policies do Postgres
   e o `exigirPapel` do Express — nesta ordem de importância.

2. **`reservas` não aceita escrita do navegador.** Não existe policy de
   `insert`, `update` nem `delete`, e os `grant` correspondentes foram
   revogados. Toda alteração passa pelo backend, que recalcula o preço a
   partir de `livros.preco` antes de gravar.

3. **O código de retirada não é legível nem pelo dono da linha.**
   `revoke select (codigo_cifrado, codigo_hash)` — por isso `select *` em
   `reservas` dá erro de permissão, e o frontend lista as colunas que quer.

4. **`tem_papel()` existe para evitar recursão.** Uma policy de `livros` que
   consultasse `profiles` diretamente esbarraria na policy de `profiles`.
   A função consulta por fora do RLS e devolve só um booleano.

5. **`retiradas_por_dia` devolve apenas contagens.** O cliente vê que um dia
   está cheio, nunca quem reservou. Nome, e-mail e telefone de terceiros não
   atravessam essa fronteira.

6. **`role` e `ativo` não são editáveis pelo cliente** — e cuidado ao mexer
   nisto. `revoke update (coluna)` **não funciona** enquanto existir `update`
   na tabela; ver *"Privilégio de coluna é aditivo"* logo abaixo. A proteção
   real são três coisas juntas: `revoke update` na tabela, `grant update` nas
   colunas permitidas e o gatilho `proteger_perfil`.

7. **O estoque é conferido antes de gravar.** O gatilho
   `reservas_conferir_estoque` recusa a reserva que ultrapassa
   `quantidade_total`, com `for update` na linha do livro para serializar
   pedidos simultâneos.

### Auditoria de segurança (01/09/2026)

Revisão completa a pedido do cliente. As seis brechas encontradas e o que
fechou cada uma:

| # | Brecha | Correção |
|---|---|---|
| 1 | **Crítica** — o cliente escrevia o próprio pagamento: a policy liberava `update` em todas as colunas, e a tela gravava `valor_pago` e `status`. Um `PATCH` à mão pagava qualquer livro por um centavo | policies de escrita removidas; `POST /api/reservas/:id/pagamento` decide o valor no servidor |
| 2 | **Crítica** — o cliente definia o preço na criação: `preco_unitario`, `valor_total` e `valor_sinal` vinham calculados pelo navegador, sem conferência | `precos.servico.js` recalcula a partir de `livros.preco`; o esquema Zod nem aceita esses campos |
| 3 | **Grave** — o código de retirada era sequencial **e** visível ao livreiro, o que tornava a trava antifraude impossível | código aleatório, gravado cifrado e hasheado; `revoke select` nas duas colunas |
| 4 | **Média** — venda acima do estoque: `recalcular_estoque` usava `greatest(…, 0)` e apenas zerava o disponível em silêncio | gatilho `reservas_conferir_estoque` recusa antes de gravar |
| 5 | **Crítica (achada no teste)** — qualquer cliente logado virava administrador com um `PATCH`. O `revoke update (role)` que existia desde agosto **nunca funcionou**: privilégio de coluna é aditivo ao de tabela | `revoke update` na tabela + `grant update` nas colunas permitidas + gatilho `proteger_perfil` |
| 6 | **Menor** — nenhum limite de tentativa em lugar nenhum | `express-rate-limit`: 120/min geral, 20/min em escrita, 5/15 min por reserva na entrega |

Reforços que vieram junto: `helmet` com CSP restritiva, CORS por lista
explícita (nunca `origin: true`), corpo limitado a 10 KB, `x-powered-by`
desligado, erro interno sem rastro de pilha, JWT conferido por assinatura a
cada chamada e papel lido do banco (nunca do token, que fica velho quando
alguém é promovido ou rebaixado).

**O que continua fora do escopo, e por quê:** o pagamento é simulado, então
não há adquirente para validar transação; num sistema real quem escreveria
`valor_pago` seria o retorno do provedor, não o nosso próprio endpoint.

---

## 6. Frontend

### Convenções

- JavaScript, **não** TypeScript
- Nomes de variáveis, funções e classes CSS **em português**
- CSS por componente, com tokens em `src/index.css`
- Datas sempre como string `YYYY-MM-DD`, para bater com o tipo `date` do
  Postgres e nunca passar por fuso horário

### Rotas (`src/routes/AppRoutes.jsx`)

| Rota | Acesso | Tela |
|---|---|---|
| `/` | público | Vitrine |
| `/login` | público | Entrar / criar conta |
| `/reservar/:livroId` | logado | Formulário de reserva |
| `/minhas-reservas` | logado | Lista do cliente |
| `/pagamento/:reservaId` | logado | Pagamento simulado |
| `/perfil` | logado | Perfil e foto |
| `/painel` | livreiro/admin | Agenda do balcão |
| `/importar` | livreiro/admin | Importar títulos |

### Papéis

`cliente` (padrão), `bibliotecario`, `administrador`.

Na barra superior, o livreiro vê **Reservas** (leva ao painel) no lugar de
"Minhas reservas". A rota pessoal continua acessível pela URL.

### Serviços (`src/services/`)

| Arquivo | Responsabilidade |
|---|---|
| `supabaseClient.js` | Cliente único; expõe `supabaseConfigurado` |
| `livros.js` | Catálogo, categorias, cadastro, troca de capa |
| `api.js` | Fala com o backend: anexa o token, traduz status em `ErroApi` |
| `reservas.js` | Escrita pela API; leitura direto do Supabase |
| `equipe.js` | Contas e papéis (só administrador) |
| `configuracoes.js` | Dados da livraria |
| `biblioteca.js` | Google Books e Open Library |
| `trechos.js` | Primeiras páginas, via Internet Archive |
| `capas.js` | Copia capas externas para o Storage |
| `avatar.js` | Foto de perfil |

### Utilitários

- `utils/datas.js` — tudo em `YYYY-MM-DD`
- `utils/moeda.js` — formatação em real
- `utils/venda.js` — **onde moram as regras de preço, sinal e desconto**
- `hooks/useRevelar.js` — animação de entrada na rolagem

---

## 7. Backend (Node/Express)

Pasta `backend/`. Detalhes de instalação e rotas em `backend/README.md`.

### Por que ele existe

Até 01/09/2026 o site conversava só com o Supabase, e a policy de reservas
liberava a **linha inteira** para o dono dela. Na prática:

```bash
# Isto FUNCIONAVA — com o token da própria pessoa, sem truque nenhum.
curl -X PATCH "$SUPABASE_URL/rest/v1/reservas?id=eq.1" \
  -H "apikey: $ANON" -H "Authorization: Bearer $MEU_TOKEN" \
  -d '{"valor_pago": 0.01, "status": "confirmada"}'
```

Dinheiro e status de entrega não podem ser decididos por quem compra. O
backend é a porta por onde essas escritas passam; o RLS virou a parede atrás
dela.

### O que passa por ele, e o que não passa

| Passa pelo backend | Continua direto no Supabase |
|---|---|
| criar reserva (preço recalculado) | vitrine, busca, categorias |
| pagamento | listar as próprias reservas |
| cancelamento | agenda do balcão (contagens) |
| recebimento no balcão | perfil, foto, tema |
| entrega com conferência de código | importação de livros |
| promover / rebaixar / suspender contas | |

Leitura pública protegida por RLS não ganha nada indo por um salto de rede a
mais. O que o backend guarda é o que o navegador não pode decidir.

### Convites: papel que espera a pessoa

O administrador pré-autoriza um e-mail com um papel. Quando essa pessoa
entra pela **primeira vez** — por senha ou pelo Google —, o gatilho
`handle_new_user` encontra o convite e cria o perfil já com o papel escolhido.

O papel nunca vem do formulário de cadastro. Vem de um lugar só: a tabela
`convites`, que só o backend escreve, depois de conferir que quem pediu é
administrador.

Três decisões que valem lembrar:

- **Conta que já existe é promovida na hora.** O gatilho não roda de novo
  para quem já entrou, então um convite ficaria pendente para sempre. O
  servidor devolve `promovido: true` e a tela conta que foi isso.
- **Convite vale 30 dias.** Convite esquecido é porta aberta meses depois,
  para um endereço que talvez nem seja mais da mesma pessoa.
- **Expirado continua na lista, marcado.** Sumir em silêncio faria o
  administrador achar que a pessoa entrou.

> Convidar é entregar poder a quem controla aquela caixa de e-mail. A tela
> diz isso, não só esta documentação.

### Senhas

Continuam no **Supabase Auth**, que guarda hash bcrypt e nunca expõe a senha.
O backend não recebe, não trafega e não guarda senha nenhuma — ele vê apenas
o JWT já emitido, e só para conferir a assinatura.

Foi decisão consciente: reimplementar guarda de senha quase sempre piora a
segurança, e ainda quebraria o login com Google.

### Código de retirada

O formato antigo (`PV-2026-0001`) vinha de uma sequência do Postgres e ficava
visível para o livreiro. Como o requisito passou a ser *"o livreiro confere,
não consulta"*, as duas coisas tiveram de mudar — cifrar um código
sequencial seria teatro, porque quem visse um adivinharia o próximo.

Hoje: aleatório (~39 bits, alfabeto sem `O/0/I/1/S/5`), gravado **cifrado**
(AES-256-GCM, para o dono recuperar) e **hasheado** (HMAC-SHA-256 com
pimenta, para o índice único e a conferência). O texto claro sai do servidor
em dois momentos: ao criar a reserva e quando o dono pede o dele.

Força bruta é contida por camadas: 5 tentativas por reserva a cada 15 min
(429) e trava permanente na décima, liberável só por administrador.

### Estrutura

```
src/
  servidor.js     sobe a porta (na Vercel quem escuta é a plataforma)
  app.js          helmet, CORS, JSON, rotas, tratamento de erro
  config/         ambiente (valida env), supabase (service_role)
  rotas/          uma linha por rota; os middlewares são a política
  controllers/    HTTP entra, serviço é chamado, HTTP sai
  servicos/       as regras: preços, reservas, usuários, auditoria
  middlewares/    autenticar, exigirPapel, validar, limitar, erros
  utilitarios/    ErroHttp, respostas, criptografia, código
```

A ordem dos middlewares se lê da esquerda para a direita e **é** a política:
quem é você → você pode → não martele → o corpo tem forma válida → age.

Toda resposta tem uma de duas formas: `{ dados }` ou
`{ erro: { mensagem, codigo } }`. A interface reage pelo `codigo`, que é
estável, nunca pelo texto.

### Segredos

`SUPABASE_SERVICE_ROLE_KEY`, `CHAVE_CRIPTOGRAFIA` e `PIMENTA_CODIGO` vivem só
em `backend/.env`. **Nenhum deles pode receber prefixo `VITE_`** — o Vite
grava variáveis `VITE_` dentro do bundle, que qualquer visitante lê.

Perder a `CHAVE_CRIPTOGRAFIA` inutiliza os códigos já gravados. Não há
recuperação.

---

## 8. Decisões e armadilhas

Cada item aqui custou tempo para descobrir. Não desfaça sem entender o
porquê.

### Google Books precisa de chave — sempre

A cota diária de um projeto **sem chave é zero**. Requisição anônima volta
`429`. Por isso a Open Library é o padrão: garante que a importação funcione
no dia da apresentação mesmo sem ninguém ter criado chave.

**Estado atual:** existe uma chave no `.env`, mas o Google a recusa com
`400 API key not valid`. Não é restrição de domínio (daria 403). A causa mais
provável é a **Books API não estar ativada no mesmo projeto** do Google
Cloud. Depois da primeira recusa o app para de tentar durante a sessão.

### O Internet Archive tem obra protegida

Descoberta importante: uma busca por "Harry Potter" devolve o **livro
inteiro**, com aviso de copyright junto. A suposição inicial de que só
haveria domínio público estava errada.

Por isso o trecho tem três travas:
1. limite de 1.800 caracteres (amostra, não capítulo);
2. detecção de marca de copyright, que alerta na tela;
3. o livreiro precisa **declarar** que o título é de domínio público ou que
   há autorização da editora antes de a busca liberar.

O texto vem de OCR e costuma começar no prefácio. Por isso cai numa caixa
editável — quem apara é o livreiro.

### Project Gutenberg não manda CORS

Tem texto muito melhor que o Archive, mas a mesma URL que o `curl` baixa em
200 o navegador recusa em meio segundo. Só daria para usar via servidor.
Por isso o Archive, que manda `Access-Control-Allow-Origin: *`.

### As capas da Open Library são lentíssimas

Medido do navegador: de **2,4 a mais de 10 segundos por imagem**, enquanto a
consulta que traz o catálogo inteiro leva **292 ms**. Era a causa real da
lentidão do site.

Solução: as capas são copiadas para o Storage do Supabase. Títulos
importados já nascem assim; o painel tem o botão **"Trazer N para cá"** para
os antigos.

> **Pendência:** em 20/08/2026 apenas **1 de 12** capas estava hospedada. As
> outras 11 esperam um clique nesse botão.

### `document.elementFromPoint` no calendário

O arrasto por toque precisa dele. No toque, todo `pointermove` continua sendo
entregue ao elemento onde o dedo encostou primeiro — `event.target` apontaria
sempre para o dia de origem.

### Um projeto Supabase pode sumir

Aconteceu: o projeto original foi deletado e **os dados não puderam ser
exportados** — DNS deixou de resolver, não havia de onde ler. Perderam-se as
contas, as reservas e um título importado.

Duas lições que viraram código:

1. **Existe um `instalacao_completa.sql`.** Antes, os SQLs do repositório
   assumiam tabelas já existentes — não havia como recriar o banco do zero,
   e o schema original só existia dentro do projeto na nuvem.
2. **Projeto gratuito do Supabase pausa por inatividade** e, se ficar pausado
   tempo demais, pode ser removido. Se o projeto for importante, entre nele
   de vez em quando ou faça backup pelo painel.

### Privilégio de coluna é aditivo — `revoke` de coluna não protege

**A falha mais séria já encontrada neste projeto**, e ela ficou aberta por
semanas justamente porque parecia resolvida.

Desde agosto o schema trazia, com um comentário explicando que aquilo
impedia escalada de privilégio:

```sql
revoke update (role) on public.profiles from authenticated;
```

Em 01/09/2026, um teste com token de cliente comum devolveu **200**:

```bash
curl -X PATCH "$URL/rest/v1/profiles?id=eq.$MEU_ID" \
  -H "apikey: $ANON" -H "Authorization: Bearer $MEU_TOKEN" \
  -d '{"role":"administrador"}'
```

A conta virou administradora. Qualquer cliente cadastrado podia fazer isso.

**O motivo** é uma regra do Postgres fácil de ler ao contrário: privilégio
de **coluna** é *aditivo* ao de tabela, nunca subtrativo. O Supabase concede
`update` na tabela inteira para `authenticated`; o `revoke` de coluna apenas
remove uma concessão específica que nunca existiu. O comando roda sem erro,
não avisa nada, e não protege nada.

Pior: a conferência usual reforçava a ilusão. Consultar
`information_schema.column_privileges` mostra as colunas com concessão
*explícita* — e como não havia nenhuma, a lista vinha vazia, o que parecia
"está tudo trancado".

**A correção tem três camadas:**

```sql
revoke update on public.profiles from authenticated;         -- tira da tabela
grant update (nome, foto_url, tema, telefone, atualizado_em) -- devolve o que pode
    on public.profiles to authenticated;
```

mais o gatilho `proteger_perfil`, que recusa mudança de `role` e `ativo`
quando `current_user = 'authenticated'`. O gatilho existe porque um `grant
all` de template do Supabase reabriria o buraco em silêncio; ele sobrevive a
isso.

O mesmo erro estava em `revoke select (codigo_cifrado)` — corrigido do mesmo
jeito.

**A lição de método, que vale além deste caso:** eu havia *documentado* essa
proteção como funcionando sem nunca ter tentado atacá-la. Comando que roda
sem erro não é comando que funciona. Controle de acesso só está verificado
depois que alguém tenta passar por cima dele com credencial de verdade.

### `create table if not exists` não atualiza nada

O `instalacao_completa.sql` serve a dois casos: instalar do zero e atualizar
um banco existente. A primeira tentativa de rodá-lo depois da blindagem
morreu assim:

```
ERROR: 42703: column "codigo_cifrado" of relation "public.reservas" does not exist
```

A causa é fácil de reproduzir sem perceber: as colunas novas estavam no
`create table if not exists`, e logo abaixo vinha o `comment on column`
delas. Num banco onde a tabela **já existe**, o `create table` não faz nada
— nem cria as colunas —, e o `comment on` então bate numa coluna
inexistente e derruba o arquivo inteiro.

A regra que ficou: **num arquivo que também atualiza, tudo que toca uma
coluna nova vai depois do `alter table ... add column if not exists`**, na
seção 1.5. Vale para comentários, índices, `revoke` de coluna e policies.

O `create table` continua listando as colunas novas — é o que faz a
instalação limpa nascer completa. Ele só não pode ser a única garantia de
que elas existem.

### O Google é por projeto, não por conta

Depois de trocar de projeto Supabase, o botão *Entrar com Google* passou a
responder:

```json
{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}
```

A mensagem é literal e o diagnóstico foi direto — a própria API do Supabase
diz quais provedores estão ligados, sem precisar abrir o painel:

```bash
curl -s -H "apikey: $VITE_SUPABASE_ANON_KEY" \
  "$VITE_SUPABASE_URL/auth/v1/settings"
```

Respondeu `"google": false`. O Client ID e o Secret do Google Cloud continuam
válidos — quem não sabia deles era o projeto novo. **Configuração de OAuth
mora dentro do projeto Supabase**, não na conta do Google: cada projeto novo
começa só com e-mail/senha.

E vale o inverso: o *URI de redirecionamento* cadastrado no Google Cloud
aponta para o ref do projeto (`https://REF.supabase.co/auth/v1/callback`).
Trocar de projeto troca o ref, então o URI antigo deixa de servir e o novo
precisa ser acrescentado lá.

### SPA na Vercel precisa de `vercel.json`

O site publicado abria na raiz, mas `https://pagina-virada.vercel.app/login`
devolvia **404** — e o mesmo acontecia ao dar F5 em qualquer página interna.

O roteamento aqui é do React Router, que vive no navegador. Quem digita
`/login` na barra de endereço, porém, não passa pelo React: o pedido vai
direto para a Vercel, que procura um arquivo `login` no build e não acha.
O preset de Vite **não** cria esse desvio sozinho.

`frontend/vercel.json` resolve mandando qualquer rota não-arquivo servir o
`index.html`, e daí o React Router assume:

```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

Arquivos estáticos reais (`/assets/…`) continuam sendo servidos primeiro — a
regra só pega o que não existe em disco. E rota inventada não fica em branco:
o `<Route path="*">` do `AppRoutes` devolve para a vitrine.

### A animação de entrada nunca pode esconder conteúdo

Este bug apagou a vitrine inteira: os 11 livros existiam no DOM, ocupavam
9.581 pixels de página, e nenhum aparecia. Três causas somadas, todas em
`hooks/useRevelar.js` e no CSS de `[data-revelar]`:

1. **O ref chegava tarde.** O `IntersectionObserver` era criado num
   `useEffect` que roda na montagem — quando a vitrine ainda mostra
   esqueletos e as seções de livros não existem. O ref estava nulo, o
   observador nunca nascia, e quando os dados chegavam não havia ninguém
   para revelar. Hoje o hook devolve uma **callback ref**, que o React chama
   quando o nó realmente entra no DOM.

2. **O CSS escondia por padrão.** `[data-revelar] { opacity: 0 }` bastava
   para sumir com tudo se o JavaScript não completasse. Hoje quem esconde é
   `[data-revelar="oculto"]`, marca que só o hook escreve — falha para o
   lado seguro.

3. **O IntersectionObserver não roda em aba oculta.** Quem abre o site num
   link de segundo plano veria a página vazia até focar a aba. Hoje, com
   `document.hidden`, o hook revela na hora, e existe um prazo-teto de 2,5 s
   que revela aconteça o que acontecer.

> **Lição de verificação, não só de código:** meus testes contavam
> `querySelectorAll('.livro').length` e viam 11 alegremente. Contar elementos
> no DOM não prova que estão visíveis. Para conteúdo, medir **opacidade
> efetiva** — a do elemento multiplicada pela de todos os ancestrais.

### Capa não pode cruzar com capa por transparência

O rodízio do hero (`Rodizio`, em `pages/Catalogo.jsx`) troca a capa a cada
4,5 s. A primeira versão fazia o óbvio: a capa que sai vai de opacidade 1 a 0
enquanto a que entra vai de 0 a 1. No meio do caminho as duas ficam em 50%, e
aí some a ilusão de livro — vê-se **através** das duas, com o fundo da página
aparecendo por trás das artes sobrepostas.

A correção guarda a capa **anterior**, não só a atual, e usa três estados:

| classe | opacidade | `z-index` |
|---|---|---|
| `--ativa` | 0 → 1 | 3 |
| `--saindo` | 1 (parada) | 2 |
| (nenhuma) | 0 | 1 |

Só a de cima se move. A anterior fica inteira embaixo servindo de fundo
opaco, então o resultado composto nunca é translúcido. Quando ela vira
"nenhuma" e desbota, já está coberta — ninguém vê.

Detalhe do mesmo problema: a capa que entra começa em `scale(1.04)`, **maior**
que o palco. Começando menor, as bordas da capa de baixo apareceriam em volta
durante a transição.

### Aba oculta congela transição CSS (e estrangula temporizador)

Ao verificar o rodízio, as opacidades ficaram travadas nos mesmos valores por
5 segundos seguidos, e `setTimeout(45)` demorava ~1 s. Não era bug do código:
com o painel do navegador escondido, o Chrome trava o relógio das animações e
limita temporizadores a um disparo por segundo.

Duas consequências para quem for verificar algo aqui:

1. **Medir opacidade em aba oculta não vale.** `getComputedStyle` devolve o
   valor congelado, que parece um estado intermediário permanente.
2. **Screenshot pega o quadro congelado.** Foi assim que o cruzamento fantasma
   apareceu — e é bom lembrar que qualquer cruzamento parece feio parado em
   50%. O que se corrigiu foi o composto ficar translúcido, não o fato de
   haver mistura.

O `Rodizio` também trata isso em produção: ouve `visibilitychange` e para
sozinho com a aba em segundo plano, senão o leitor volta e leva uma enxurrada
de trocas atrasadas de uma vez.

### A vitrine insiste antes de desistir

`services/rede.js` embrulha as consultas do catálogo em `comTentativas()`.
A regra é separar dois tipos de falha:

- **passageira** (rede que oscilou, 5xx, tempo esgotado) → tenta até 3 vezes,
  com espera dobrando: 400 ms, 800 ms;
- **definitiva** (coluna inexistente, permissão negada, filtro inválido) →
  sobe na hora.

Repetir tudo seria tão ruim quanto não repetir nada: um erro de permissão
tentado três vezes devolve o mesmo erro três vezes mais devagar, e ainda
esconde a causa de quem está consertando.

Se mesmo assim falhar, a vitrine mostra a mensagem **e um botão "Tentar de
novo"** — em vez de deixar a página em branco.

### Busca com espera

O campo de busca dispara a consulta 280 ms depois da última tecla. Sem isso,
digitar "machado" gerava sete consultas, e a resposta da terceira podia
chegar depois da sétima e repintar a tela com o resultado errado.

### Filtro `.or()` do PostgREST

Vírgula e parênteses são sintaxe. O que o cliente digita passa por
`limparTermo()` antes de virar filtro, senão uma busca por "Machado, Assis"
vira erro 400.

### `listarMinhasReservas` filtra por `usuario_id`

Mesmo com RLS. A policy dos livreiros libera a leitura de todas as reservas
— sem o filtro, um administrador veria as reservas de todo mundo na tela
pessoal.

---

## 9. O que fazer em seguida

Em ordem de valor:

0. **Rodar `instalacao_completa.sql` de novo** — ele agora atualiza o banco
   existente. Sem isso as correções de segurança não valem, e o site quebra:
   o frontend já pede colunas que ainda não existem lá.
1. **Subir o backend** — `npm install`, preencher `.env`, `npm run dev`.
   Sem ele não se reserva, não se paga e não se entrega.
2. **Testar o fluxo completo logado** — reservar, pagar metade, abrir o modal,
   promover uma conta, entregar com o código. É o maior buraco de
   verificação hoje.
3. **Publicar o backend na Vercel** e gravar `VITE_API_URL` no frontend.
4. **Clicar em "Trazer N para cá"** no painel, para acertar as capas.
5. **Resolver a chave do Google Books** (ativar a Books API no projeto).
6. **Domínio próprio** — requisito do desafio.
7. ~~Documento de implantação e manual do livreiro~~ — **feitos**, em
   `documentos/`. Falta o professor assinar os termos de homologação e aceite.
8. Ideias levantadas e não implementadas: e-mail de confirmação no
   lançamento (dá para fazer com Edge Function), lista de espera para título
   esgotado.

---

## 10. Histórico

### 01/09/2026 (noite, 3) — sistema inteiro no ar

Backend publicado em `backend-neon-phi-igez735bod.vercel.app` e
`VITE_API_URL` gravada no projeto do site. As três peças conversando.

Conferido a partir do próprio navegador, na origem publicada: `fetch` do
site para a API devolveu 200, com o CORS real do Chrome no meio. E as três
suítes rodadas **contra a API publicada** — não contra o localhost — passam
inteiras.

Novo `testes/chaves-producao.mjs`: grava um código com a chave local e pede à
instância publicada que o leia. Chaves diferentes em produção tornariam
ilegível todo código de retirada já gravado, e o sintoma só apareceria no
balcão. Bateram.

### 01/09/2026 (noite, 2) — convites por e-mail

**Convite pré-autoriza um Gmail.** O administrador digita o endereço e
escolhe o papel; quando a pessoa entra pela primeira vez, por senha ou pelo
Google, já chega com ele. Quem aplica é o gatilho `handle_new_user`, no
instante em que a conta nasce — o papel nunca vem do formulário.

Se a conta já existe, não há primeiro acesso para interceptar: o servidor
promove na hora e a tela diz que foi isso que aconteceu, em vez de deixar um
convite pendente para sempre.

Convite vale 30 dias, é único por e-mail enquanto pendente, e some da lista
quando usado. Expirado fica visível e marcado — sumir faria o administrador
achar que a pessoa entrou.

**Bug corrigido:** ao remover as policies de escrita de `reservas` eu tirei
também os `drop policy`, então num banco já instalado elas sobreviveram. A
proteção ficou dependendo só do `revoke` de tabela. Agora os drops são
explícitos.

**`database/atualizacao.sql`:** arquivo curto que traz um banco instalado
até a versão atual, criado porque o `instalacao_completa.sql` tem 900 linhas
e foi rodado duas vezes a partir de uma aba salva antiga.

### 01/09/2026 (noite) — escalada de privilégio e fluxo verificado

**A falha mais séria do projeto, achada por ataque e não por leitura.** Com
token de cliente comum, um `PATCH` em `profiles` devolvia 200 e tornava a
conta administradora. O `revoke update (role)` que existia desde agosto
nunca funcionou — ver *"Privilégio de coluna é aditivo"* na seção 8.
Corrigido com `revoke` de tabela + `grant` por coluna + gatilho
`proteger_perfil`.

**Entrega passou a exigir quitação.** Pagar só o sinal deixa a reserva
"confirmada", e isso liberava a entrega — livro saindo da loja pela metade
do valor. Agora o que decide é o saldo, com mensagem distinguindo pendente
de parcial, e o botão "Recebi … no balcão" recebendo o que falta.

**Painel:** a lista de reservas passou a liderar pelo **nome do cliente**,
com o número da reserva como legenda e o autor sob o título. O código de
retirada não aparece em lugar nenhum do painel — é o cliente que o diz.

**`npm run testar`:** teste que percorre o fluxo inteiro contra o banco real
e apaga o que cria. Passou nos nove passos, incluindo o servidor ignorando
um preço falsificado (gravou R$ 42,90 quando o cliente pediu R$ 0,01).

### 01/09/2026 — backend, entrega com código e blindagem

A maior mudança estrutural desde a virada para pré-venda.

**Segurança (seção 8).** Auditoria completa encontrou seis brechas, duas
críticas: o cliente escrevia o próprio `valor_pago` e definia o próprio preço
na criação da reserva. As policies de escrita de `reservas` foram removidas —
o navegador não escreve mais nessa tabela.

**Backend (seção 7).** Pasta `backend/` com Express: `config`, `rotas`,
`controllers`, `servicos`, `middlewares`, `utilitarios`. Dinheiro, status,
código de retirada e papéis passam por lá. Senhas continuam no Supabase Auth
(bcrypt) — o backend nunca as vê.

**Código de retirada.** Deixou de ser sequencial e visível ao livreiro.
Agora é aleatório, guardado cifrado (AES-256-GCM) e hasheado (HMAC com
pimenta). A coluna `codigo` foi removida do banco.

**Três funcionalidades pedidas:**

- clicar numa reserva em *Minhas reservas* abre o mesmo comprovante da
  reserva, agora com **já pago** e **falta pagar**; o pagamento passou a
  cobrar o saldo em vez do sinal de novo
- aba **Equipe** no painel: o administrador promove outras contas, rebaixa e
  suspende, com trava contra ficar sem nenhum administrador
- botão **Livro entregue**, a partir do dia da retirada, que abre modal
  pedindo o código ao cliente

**Também:** trava de estoque no banco (recusa em vez de zerar em silêncio),
tabela `auditoria`, `revoke update (ativo)`, limites de tentativa,
`helmet`, CORS por lista explícita e componente `Modal` acessível.

### 01/09/2026 — rodízio de lançamentos no topo

- A pilha fixa de três capas virou um **rodízio** que passa até 5 lançamentos
- Troca a cada 4,5 s, com título, autor e pontos clicáveis embaixo
- Para sozinho no ponteiro em cima, no foco do teclado e com a aba oculta
- Respeita `prefers-reduced-motion`: não gira sozinho, mas os pontos funcionam
- Corrigido o cruzamento translúcido entre capas (ver seção 8)

### 01/09/2026 — site no ar e login com Google

- Deploy publicado em **pagina-virada.vercel.app**, apontando para o banco novo
- Diagnosticado o `provider is not enabled`: o projeto Supabase novo estava
  com `google: false`, confirmado pelo endpoint `/auth/v1/settings`
- Criado `frontend/vercel.json`, porque `/login` devolvia 404 no site publicado
- Seção 2 ganhou "Publicando na Vercel" e o passo a passo de OAuth por projeto

### 31/08/2026 — vitrine invisível

- Corrigido o bug que deixava os livros no DOM mas com `opacity: 0`,
  ocupando a página sem aparecer
- `useRevelar` virou callback ref, revela em aba oculta e ganhou prazo-teto
- CSS de revelação passou a esconder só o que está marcado como `oculto`
- Banco novo instalado e conferido: 11 categorias, 11 livros, 4 em pré-venda

### 31/08/2026 — perda do banco e blindagem da vitrine

- Projeto Supabase original **deletado**; dados não recuperáveis
- Criado `instalacao_completa.sql`, que monta o banco inteiro do zero —
  antes não existia forma de recriar o schema fora da nuvem
- SQLs de migração movidos para `database/historico/`
- `services/rede.js`: tentativas com espera crescente, separando falha
  passageira de definitiva, e prazo para promessa pendurada
- Vitrine, página do livro e configurações passam por essa camada
- Erro na vitrine agora traz botão "Tentar de novo"
- Mensagens de erro do código apontam para o arquivo SQL novo

### Agosto de 2026 — construção inicial

- Estrutura do projeto em Vite + React 19 (JavaScript)
- Supabase: Auth, RLS, `profiles` ligado a `auth.users` por gatilho
- Telas de vitrine, login, reserva, minhas reservas e perfil
- Calendário de retirada com arrasto por dedo e mouse
- Integração com biblioteca externa (Open Library como padrão)
- Troca dos dados falsos por Supabase real
- **Virada de modelo:** de empréstimo para pré-venda
- Redesign completo: tokens novos, Fraunces + Inter, capas em 3D
- Trecho de degustação via Internet Archive, com travas de direitos
- Foto de perfil com upload para o Storage
- Painel do livreiro com calendário, lista do dia e detalhe
- Tela de pagamento simulada com QR code
- Capas migradas para o Storage do Supabase (correção de performance)
- Barra: livreiro vê "Reservas" no lugar de "Minhas reservas"
- Criação deste documento
