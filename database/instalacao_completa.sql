-- =========================================================
-- LIVRARIA PÁGINA VIRADA
-- INSTALAÇÃO COMPLETA — DO ZERO
-- =========================================================
--
-- Roda em um projeto Supabase RECÉM-CRIADO e deixa o banco inteiro pronto:
-- tabelas, índices, RLS, policies, funções, gatilhos, baldes de arquivo e a
-- carga inicial do acervo.
--
-- É o único arquivo necessário para instalar. Os arquivos em
-- database/historico/ são o passo a passo de como o modelo evoluiu — servem
-- de registro do trabalho, não de instalação.
--
-- COMO USAR
--   1. Crie o projeto no Supabase e espere ficar verde.
--   2. SQL Editor → New query → cole este arquivo inteiro → Run.
--   3. Copie URL e anon key para frontend/.env.
--   4. Crie sua conta pelo site e rode promover_administrador.sql.
--
-- É idempotente: rodar de novo não duplica nem quebra nada. E serve também
-- para ATUALIZAR um banco que já rodou uma versão anterior — a seção 1.5
-- cuida disso. Rode este arquivo de novo sempre que ele mudar.
--
-- ATENÇÃO na atualização: a coluna `reservas.codigo` é removida. Reservas
-- antigas perdem o código em texto claro, de propósito (ver seção 3).
--
-- O QUE ESTE ARQUIVO NÃO FAZ
--   Não recria usuários. Contas vivem em auth.users, que é gerenciado pelo
--   Supabase Auth — cada pessoa precisa se cadastrar de novo.

-- =========================================================
-- 1. TABELAS
-- =========================================================

-- --------------------------------------------------- categorias
create table if not exists public.categorias (
    id         bigint generated always as identity primary key,
    nome       varchar(80) not null unique,
    descricao  text,
    ativo      boolean not null default true,
    criado_em  timestamptz not null default now()
);

-- --------------------------------------------------- profiles
--
-- auth.users guarda a autenticação (e-mail, senha, provedor); profiles
-- guarda o que é da aplicação. A ligação é 1:1 pelo id, e o cascade garante
-- que apagar a conta apaga o perfil junto.
create table if not exists public.profiles (
    id             uuid primary key references auth.users(id) on delete cascade,
    nome           varchar(120),
    foto_url       text,
    role           varchar(20) not null default 'cliente',
    tema           varchar(10) not null default 'claro',
    ativo          boolean not null default true,
    telefone       varchar(20),
    criado_em      timestamptz not null default now(),
    atualizado_em  timestamptz not null default now(),

    constraint profiles_role_check
        check (role in ('cliente', 'bibliotecario', 'administrador')),
    constraint profiles_tema_check
        check (tema in ('claro', 'escuro'))
);

-- --------------------------------------------------- livros
create table if not exists public.livros (
    id                     bigint generated always as identity primary key,
    google_books_id        varchar(60),
    titulo                 varchar(300) not null,
    autor                  varchar(200),
    editora                varchar(150),
    isbn                   varchar(20),
    ano_publicacao         integer,
    paginas                integer,
    descricao              text,
    capa_url               text,
    categoria_id           bigint references public.categorias(id) on delete set null,

    -- Venda
    preco                  numeric(10,2),
    preco_prevenda         numeric(10,2),
    data_lancamento        date,

    -- Leitura de amostra
    trecho                 text,
    fonte_trecho           text,

    -- Estoque
    quantidade_total       integer not null default 1,
    quantidade_disponivel  integer not null default 1,

    lancamento             boolean not null default false,
    ativo                  boolean not null default true,
    criado_em              timestamptz not null default now(),
    atualizado_em          timestamptz not null default now(),

    constraint livros_preco_check check (
        (preco is null or preco >= 0)
        and (preco_prevenda is null or preco_prevenda >= 0)
        and (preco is null or preco_prevenda is null or preco_prevenda <= preco)
    ),
    constraint livros_quantidade_check check (
        quantidade_total >= 0 and quantidade_disponivel >= 0
    )
);

comment on column public.livros.data_lancamento is
    'No futuro = pré-venda; passado ou nulo = pronta-entrega.';
comment on column public.livros.quantidade_disponivel is
    'Número DERIVADO, mantido por gatilho. Nunca escrever pelo frontend.';
comment on column public.livros.trecho is
    'Primeiras páginas, para o leitor experimentar. Guardado aqui para a vitrine não depender de site de terceiro.';

-- --------------------------------------------------- reservas
--
-- Uma reserva é uma COMPRA ANTECIPADA: o cliente paga, retira no balcão e
-- fica com o livro. Não há devolução.
create table if not exists public.reservas (
    id                bigint generated always as identity primary key,
    livro_id          bigint not null references public.livros(id) on delete restrict,
    usuario_id        uuid not null default auth.uid()
                          references auth.users(id) on delete cascade,

    -- O código de retirada NÃO fica em texto claro aqui. Ver a seção 3.
    codigo_cifrado    text,
    codigo_hash       text,

    -- Quantas vezes alguém errou o código no balcão. Trava a entrega.
    tentativas_entrega integer not null default 0,
    entregue_em       timestamptz,

    data_retirada     date not null,
    quantidade        integer not null default 1,

    -- Contatos copiados no momento da reserva. Ficam aqui, e não só no
    -- perfil, porque é o registro que o livreiro consulta no balcão — e
    -- preserva o que o cliente informou naquele dia.
    nome_contato      varchar(120),
    email_contato     varchar(150),
    telefone_contato  varchar(20),

    -- Dinheiro
    preco_unitario    numeric(10,2),
    valor_total       numeric(10,2),
    valor_sinal       numeric(10,2),
    valor_pago        numeric(10,2) not null default 0,
    forma_pagamento   text,
    meio_pagamento    text,
    parcelas          integer not null default 1,
    pago_em           timestamptz,

    status            varchar(30) not null default 'aguardando_pagamento',
    observacao        text,
    criado_em         timestamptz not null default now(),
    atualizado_em     timestamptz not null default now(),

    constraint reservas_status_check check (
        status in ('aguardando_pagamento', 'confirmada', 'retirada', 'cancelada', 'expirada')
    ),
    constraint reservas_quantidade_check check (quantidade > 0 and quantidade <= 10),
    constraint reservas_forma_pagamento_check check (
        forma_pagamento is null or forma_pagamento in ('integral', 'sinal', 'na_retirada')
    ),
    constraint reservas_meio_pagamento_check check (
        meio_pagamento is null or meio_pagamento in ('pix', 'credito', 'debito', 'dinheiro')
    ),
    constraint reservas_parcelas_check check (
        parcelas between 1 and 2
        and (parcelas = 1 or meio_pagamento = 'credito')
    )
);

-- Os comentários de codigo_cifrado e codigo_hash ficam na seção 1.5, e não
-- aqui: num banco que já existe, o `create table if not exists` acima não
-- faz nada, então as colunas novas só passam a existir depois do
-- `alter table`. Comentar antes disso derruba o arquivo inteiro.
comment on column public.reservas.preco_unitario is
    'Preço congelado na reserva. Se a livraria reajustar depois, vale o combinado.';
comment on column public.reservas.valor_pago is
    'Neste projeto é gravado pela tela de pagamento simulada; num sistema real viria do adquirente.';

-- --------------------------------------------------- configuracoes
create table if not exists public.configuracoes (
    id                   bigint generated always as identity primary key,
    nome_livraria        varchar(120) not null default 'Livraria Página Virada',
    email_contato        varchar(150),
    telefone             varchar(20),
    endereco             text,
    chave_pix            text,
    reservas_ativas      boolean not null default true,
    percentual_sinal     integer not null default 50,
    desconto_prevenda    integer not null default 10,
    capacidade_balcao    integer not null default 12,
    dias_para_retirada   integer not null default 30,
    atualizado_em        timestamptz not null default now(),

    constraint configuracoes_venda_check check (
        percentual_sinal between 1 and 100
        and desconto_prevenda between 0 and 90
        and capacidade_balcao > 0
        and dias_para_retirada > 0
    )
);

-- --------------------------------------------------- auditoria
--
-- Registro de quem fez o que nas duas operações que mais pesam: trocar o
-- papel de alguém e dar um livro por entregue. Escrita só pelo backend
-- (service_role); leitura só para administrador.
create table if not exists public.auditoria (
    id         bigint generated always as identity primary key,
    ator_id    uuid references auth.users(id) on delete set null,
    acao       varchar(40) not null,
    alvo       text,
    detalhe    jsonb,
    criado_em  timestamptz not null default now()
);

-- --------------------------------------------------- convites
--
-- Um e-mail pré-autorizado a entrar já com papel de equipe.
--
-- Sem isto, promover alguém exige que a pessoa se cadastre primeiro, o
-- administrador espere, procure a conta na lista e só então promova. Com o
-- convite, o papel já está esperando quando ela entra pela primeira vez.
--
-- O convite vale para o PRIMEIRO acesso e some depois: `usado_em` marca o
-- consumo, e o índice parcial abaixo impede dois convites pendentes para o
-- mesmo e-mail.
create table if not exists public.convites (
    id          bigint generated always as identity primary key,
    email       varchar(150) not null,
    papel       varchar(20) not null,
    criado_por  uuid references auth.users(id) on delete set null,
    criado_em   timestamptz not null default now(),
    -- Convite esquecido é porta aberta. Trinta dias e ele deixa de valer.
    expira_em   timestamptz not null default now() + interval '30 days',
    usado_em    timestamptz,
    usado_por   uuid references auth.users(id) on delete set null,

    constraint convites_papel_check
        check (papel in ('cliente', 'bibliotecario', 'administrador'))
);

comment on table public.convites is
    'E-mails pré-autorizados. O gatilho handle_new_user consome no primeiro acesso.';

-- =========================================================
-- 1.5 AJUSTES EM INSTALAÇÃO JÁ EXISTENTE
-- =========================================================
--
-- Este arquivo instala do zero E atualiza um banco que já rodou uma versão
-- anterior. Os comandos abaixo só têm efeito no segundo caso.
--
-- ATENÇÃO: a coluna `codigo` some. Reservas antigas perdem o código em
-- texto claro — que é justamente o ponto, já que ele era sequencial
-- (PV-2026-0001, adivinhável) e ficava visível para o livreiro.

alter table public.reservas
    add column if not exists codigo_cifrado text,
    add column if not exists codigo_hash text,
    add column if not exists tentativas_entrega integer not null default 0,
    add column if not exists entregue_em timestamptz;

drop trigger if exists reservas_codigo on public.reservas;
drop function if exists public.gerar_codigo_reserva();
drop index if exists public.reservas_codigo_unico;
drop sequence if exists public.reserva_codigo_seq;

alter table public.reservas drop column if exists codigo;

comment on column public.reservas.codigo_cifrado is
    'Código de retirada em AES-256-GCM. A chave vive só no backend: nem o administrador consultando este banco consegue ler.';
comment on column public.reservas.codigo_hash is
    'HMAC-SHA-256 do código com pimenta. Serve para o índice único e para conferir a entrega sem decifrar.';
comment on column public.reservas.tentativas_entrega is
    'Erros de código no balcão. Cinco travam por 15 min; dez travam até um administrador liberar.';

-- =========================================================
-- 2. ÍNDICES
-- =========================================================
--
-- Cada um cobre uma consulta que a aplicação faz de verdade.

-- Vitrine: filtra por ativo e ordena por título.
create index if not exists livros_vitrine_idx
    on public.livros (ativo, titulo);

-- Filtro por categoria na vitrine.
create index if not exists livros_categoria_idx
    on public.livros (categoria_id);

-- "Minhas reservas": as do usuário, mais recentes primeiro.
create index if not exists reservas_usuario_idx
    on public.reservas (usuario_id, criado_em desc);

-- Painel do livreiro e calendário: faixa de datas de retirada.
create index if not exists reservas_data_retirada_idx
    on public.reservas (data_retirada);

-- Dois códigos iguais quebrariam a conferência no balcão.
create unique index if not exists reservas_codigo_hash_unico
    on public.reservas (codigo_hash);

-- Auditoria: sempre lida do mais recente para o mais antigo.
create index if not exists auditoria_recente_idx
    on public.auditoria (criado_em desc);

-- Um convite pendente por e-mail. Índice PARCIAL: convites já usados podem
-- se repetir para o mesmo endereço (a pessoa pode ser convidada de novo
-- depois de sair da equipe), mas pendentes não.
create unique index if not exists convites_pendente_unico
    on public.convites (lower(email))
    where usado_em is null;

-- =========================================================
-- 3. FUNÇÕES AUXILIARES
-- =========================================================

-- --------------------------------------------------- atualizado_em
create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
    new.atualizado_em := now();
    return new;
end $$;

-- --------------------------------------------------- tem_papel
--
-- SECURITY DEFINER de propósito: sem isso, uma policy de livros que
-- consultasse profiles esbarraria na policy de profiles, e o usuário se
-- veria barrado do próprio painel. A função lê o papel por fora do RLS e
-- devolve só um booleano.
create or replace function public.tem_papel(papeis text[])
returns boolean
language sql
security definer
set search_path = public
stable
as $$
    select exists (
        select 1
        from public.profiles
        where id = auth.uid()
          and ativo = true
          and role = any(papeis)
    );
$$;

grant execute on function public.tem_papel(text[]) to authenticated;

-- --------------------------------------------------- perfil ao cadastrar
--
-- O papel NUNCA vem do formulário: se viesse, qualquer visitante se
-- cadastraria como administrador. Ele vem de um lugar só — a tabela de
-- convites, preenchida por um administrador logado — e, na falta de
-- convite, é 'cliente'.
--
-- Nome e foto são aproveitados do provedor: o Google manda 'name' e
-- 'avatar_url'; o cadastro por e-mail manda o 'nome' de options.data.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_convite bigint;
    v_papel   text;
begin
    /*
      Convite pendente para este e-mail?

      Comparação em minúsculas porque ninguém digita e-mail com cuidado, e
      `Fulano@Gmail.com` é a mesma caixa que `fulano@gmail.com`.

      A validade importa: convite esquecido num canto é porta aberta meses
      depois, para um endereço que talvez já nem seja da mesma pessoa.
    */
    select c.id, c.papel into v_convite, v_papel
      from public.convites c
     where lower(c.email) = lower(new.email)
       and c.usado_em is null
       and c.expira_em > now()
     order by c.criado_em desc
     limit 1;

    if v_convite is null then
        v_papel := 'cliente';
    end if;

    insert into public.profiles (id, nome, foto_url, role)
    values (
        new.id,
        coalesce(
            new.raw_user_meta_data->>'nome',
            new.raw_user_meta_data->>'full_name',
            new.raw_user_meta_data->>'name',
            split_part(new.email, '@', 1)
        ),
        coalesce(
            new.raw_user_meta_data->>'avatar_url',
            new.raw_user_meta_data->>'picture'
        ),
        v_papel
    )
    on conflict (id) do nothing;

    -- Queima o convite. Ele vale para o primeiro acesso, não para sempre.
    if v_convite is not null then
        update public.convites
           set usado_em = now(), usado_por = new.id
         where id = v_convite;

        insert into public.auditoria (ator_id, acao, alvo, detalhe)
        values (new.id, 'convite_usado', new.id::text,
                jsonb_build_object('email', new.email, 'papel', v_papel));
    end if;

    return new;
end $$;

-- --------------------------------------------------- código da reserva
--
-- Não existe mais gerador aqui. O código nasce no backend, aleatório, e
-- chega a este banco já cifrado — porque o requisito é que nem o livreiro
-- conheça o código do cliente, e um número que o banco gera em sequência
-- (PV-2026-0001, PV-2026-0002…) qualquer um adivinha.
--
-- Ver backend/src/utilitarios/codigo.js e criptografia.js.

-- --------------------------------------------------- trava de estoque
--
-- Recalcular o estoque depois do fato não impede vender o que não existe:
-- `recalcular_estoque` usa greatest(…, 0), então reservar 10 exemplares de
-- um livro que tem 1 apenas zerava o disponível, em silêncio.
--
-- Esta função recusa antes de gravar. O `for update` na linha do livro
-- serializa reservas simultâneas: duas pessoas lendo "1 disponível" ao
-- mesmo tempo não conseguem mais levar as duas.
create or replace function public.reservas_conferir_estoque()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_total        integer;
    v_comprometido integer;
begin
    -- Status que não seguram exemplar (cancelada, expirada) não precisam
    -- de conferência — inclusive para que cancelar nunca seja recusado.
    if new.status not in ('aguardando_pagamento', 'confirmada', 'retirada') then
        return new;
    end if;

    select quantidade_total into v_total
      from public.livros
     where id = new.livro_id
       for update;

    if v_total is null then
        raise exception 'Livro % não encontrado.', new.livro_id
            using errcode = 'foreign_key_violation';
    end if;

    select coalesce(sum(r.quantidade), 0) into v_comprometido
      from public.reservas r
     where r.livro_id = new.livro_id
       and r.status in ('aguardando_pagamento', 'confirmada', 'retirada')
       and (tg_op = 'INSERT' or r.id is distinct from new.id);

    if v_comprometido + new.quantidade > v_total then
        raise exception
            'Estoque insuficiente: % exemplar(es) livre(s), % pedido(s).',
            greatest(v_total - v_comprometido, 0), new.quantidade
            using errcode = 'check_violation';
    end if;

    return new;
end $$;

-- --------------------------------------------------- estoque
--
-- Na venda o exemplar não volta: cada reserva viva consome estoque de
-- verdade. Deixar essa conta no navegador abriria uma corrida — dois
-- clientes lendo "1 disponível" ao mesmo tempo e ambos reservando. Aqui a
-- soma é refeita dentro da transação de cada reserva.
create or replace function public.recalcular_estoque(p_livro_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
    update public.livros l
       set quantidade_disponivel = greatest(
               l.quantidade_total - coalesce((
                   select sum(r.quantidade)
                   from public.reservas r
                   where r.livro_id = l.id
                     and r.status in ('aguardando_pagamento', 'confirmada', 'retirada')
               ), 0),
               0
           ),
           atualizado_em = now()
     where l.id = p_livro_id;
$$;

create or replace function public.reservas_ajustar_estoque()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Se a reserva trocou de livro, os dois lados precisam ser refeitos.
    if tg_op = 'UPDATE' and new.livro_id is distinct from old.livro_id then
        perform public.recalcular_estoque(old.livro_id);
    end if;

    perform public.recalcular_estoque(coalesce(new.livro_id, old.livro_id));

    return null;
end $$;

-- --------------------------------------------------- agenda do balcão
--
-- O cliente precisa ver que um dia está cheio, mas não pode ver QUEM
-- reservou. Esta função é SECURITY DEFINER para conseguir contar todas as
-- reservas, e devolve exclusivamente números por data. Nome, e-mail e
-- telefone de terceiros não atravessam esta fronteira.
create or replace function public.retiradas_por_dia(
    p_inicio date,
    p_fim date,
    p_livro_id bigint default null
)
returns table (dia date, agendadas integer)
language sql
security definer
set search_path = public
stable
as $$
    select
        d::date as dia,
        coalesce(sum(r.quantidade), 0)::integer as agendadas
    from generate_series(p_inicio, p_fim, interval '1 day') as d
    left join public.reservas r
        on  r.data_retirada = d::date
        and r.status in ('aguardando_pagamento', 'confirmada')
        and (p_livro_id is null or r.livro_id = p_livro_id)
    group by d
    order by d;
$$;

grant execute on function public.retiradas_por_dia(date, date, bigint)
    to anon, authenticated;

-- =========================================================
-- 4. GATILHOS
-- =========================================================

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

drop trigger if exists reservas_conferir_estoque on public.reservas;
create trigger reservas_conferir_estoque
    before insert or update of quantidade, livro_id, status on public.reservas
    for each row execute function public.reservas_conferir_estoque();

drop trigger if exists reservas_estoque on public.reservas;
create trigger reservas_estoque
    after insert or update or delete on public.reservas
    for each row execute function public.reservas_ajustar_estoque();

drop trigger if exists livros_atualizado_em on public.livros;
create trigger livros_atualizado_em
    before update on public.livros
    for each row execute function public.tocar_atualizado_em();

drop trigger if exists reservas_atualizado_em on public.reservas;
create trigger reservas_atualizado_em
    before update on public.reservas
    for each row execute function public.tocar_atualizado_em();

drop trigger if exists profiles_atualizado_em on public.profiles;
create trigger profiles_atualizado_em
    before update on public.profiles
    for each row execute function public.tocar_atualizado_em();

-- =========================================================
-- 5. RLS
-- =========================================================
--
-- A fronteira real do sistema é aqui. Os guardas de rota no React são
-- conforto visual; quem impede acesso indevido são estas policies.

alter table public.categorias    enable row level security;
alter table public.profiles      enable row level security;
alter table public.livros        enable row level security;
alter table public.reservas      enable row level security;
alter table public.configuracoes enable row level security;
alter table public.auditoria     enable row level security;
alter table public.convites      enable row level security;

-- --------------------------------------------------- categorias
drop policy if exists "Categorias são públicas" on public.categorias;
create policy "Categorias são públicas"
on public.categorias for select to anon, authenticated
using (ativo = true);

drop policy if exists "Livreiros gerenciam categorias" on public.categorias;
create policy "Livreiros gerenciam categorias"
on public.categorias for all to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']))
with check (public.tem_papel(array['bibliotecario', 'administrador']));

-- --------------------------------------------------- profiles
drop policy if exists "Cada um vê o próprio perfil" on public.profiles;
create policy "Cada um vê o próprio perfil"
on public.profiles for select to authenticated
using (auth.uid() = id);

drop policy if exists "Livreiros veem todos os perfis" on public.profiles;
create policy "Livreiros veem todos os perfis"
on public.profiles for select to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']));

drop policy if exists "Cada um edita o próprio perfil" on public.profiles;
create policy "Cada um edita o próprio perfil"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

/*
  ATENÇÃO — a armadilha mais séria já encontrada neste projeto.

  Durante meses este arquivo trazia apenas:

      revoke update (role) on public.profiles from authenticated;

  e a documentação afirmava que o cliente não conseguia mudar o próprio
  papel. Era falso. Em 01/09/2026 um teste com token de cliente comum
  devolveu 200:

      PATCH /rest/v1/profiles?id=eq.<meu_id>   {"role":"administrador"}

  O motivo é uma regra do Postgres fácil de ler errado: privilégio de
  COLUNA é ADITIVO ao de tabela, nunca subtrativo. O Supabase concede
  `update` na TABELA inteira para `authenticated`; revogar a coluna apenas
  remove uma concessão específica que nunca existiu. O `revoke` rodava sem
  erro e não protegia nada.

  A correção tem duas camadas, porque uma só não basta:

    1. Tirar o update da tabela e devolver coluna a coluna. Só assim o
       privilégio de coluna passa a valer.
    2. Um gatilho que recusa a mudança. É o que sobrevive ao dia em que
       alguém rodar um `grant all` de template do Supabase e reabrir o
       buraco sem perceber.
*/

revoke update on public.profiles from authenticated;
revoke update on public.profiles from anon;

-- O que a pessoa realmente edita no próprio perfil. `role`, `ativo`, `id` e
-- `criado_em` ficam fora — não são preferência de quem usa.
grant update (nome, foto_url, tema, telefone, atualizado_em)
    on public.profiles to authenticated;

create or replace function public.proteger_perfil()
returns trigger
language plpgsql
as $$
begin
    /*
      `current_user` é o papel do banco na conexão, e o PostgREST faz
      `set local role authenticated` para pedidos do navegador. O backend
      chega como `service_role` e o SQL Editor como `postgres` — os dois
      passam, porque promover alguém é justamente o trabalho deles.
    */
    if current_user <> 'authenticated' then
        return new;
    end if;

    if new.role is distinct from old.role then
        raise exception 'O papel de uma conta só muda pela administração.'
            using errcode = 'insufficient_privilege';
    end if;

    if new.ativo is distinct from old.ativo then
        raise exception 'O estado de uma conta só muda pela administração.'
            using errcode = 'insufficient_privilege';
    end if;

    return new;
end $$;

drop trigger if exists profiles_proteger on public.profiles;
create trigger profiles_proteger
    before update on public.profiles
    for each row execute function public.proteger_perfil();

-- --------------------------------------------------- livros
drop policy if exists "Vitrine é pública" on public.livros;
create policy "Vitrine é pública"
on public.livros for select to anon, authenticated
using (ativo = true);

drop policy if exists "Livreiros cadastram livros" on public.livros;
create policy "Livreiros cadastram livros"
on public.livros for insert to authenticated
with check (public.tem_papel(array['bibliotecario', 'administrador']));

drop policy if exists "Livreiros editam livros" on public.livros;
create policy "Livreiros editam livros"
on public.livros for update to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']))
with check (public.tem_papel(array['bibliotecario', 'administrador']));

-- --------------------------------------------------- reservas
drop policy if exists "Cada um vê as próprias reservas" on public.reservas;
create policy "Cada um vê as próprias reservas"
on public.reservas for select to authenticated
using (auth.uid() = usuario_id);

drop policy if exists "Livreiros veem todas as reservas" on public.reservas;
create policy "Livreiros veem todas as reservas"
on public.reservas for select to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']));

/*
  As três policies de escrita são DERRUBADAS, não recriadas.

  Numa instalação nova elas nunca existiram e estes drops não fazem nada.
  Num banco que já rodou uma versão anterior, elas estão lá — e esquecer
  destes drops foi um erro real: a proteção ficou dependendo só do `revoke`
  de tabela logo abaixo. Funcionava, mas por um fio: bastaria um
  `grant all on all tables` de tutorial para as policies voltarem a valer.
*/
drop policy if exists "Cada um cria a própria reserva" on public.reservas;
drop policy if exists "Cada um altera a própria reserva" on public.reservas;
drop policy if exists "Livreiros atualizam reservas" on public.reservas;

-- NENHUMA policy de insert, update ou delete. Isto é deliberado.
--
-- As policies que existiam aqui liberavam a linha INTEIRA para o dono e
-- para o livreiro. Como quem escrevia era o navegador, dava para mandar
-- um PATCH à mão com o próprio token e gravar valor_pago = 0.01, ou
-- pular a reserva direto para status = 'retirada'. Dinheiro e status de
-- entrega nunca podem ser decididos pelo lado de quem compra.
--
-- Agora só o backend escreve, com a service_role, que passa por cima do
-- RLS. Ele recalcula o preço a partir de livros.preco antes de gravar.
-- Sobram aqui apenas as duas policies de leitura acima.
--
-- Os revokes são cinto e suspensório: sem policy o RLS já barra, mas se
-- alguém recriar uma policy sem pensar, o grant continua negando.
revoke insert, update, delete on public.reservas from authenticated;
revoke insert, update, delete on public.reservas from anon;

/*
  E o código não é lido nem pelo dono da linha.

  A cifra sem a chave não serve para nada, mas não há motivo para ela sair
  do servidor — e isto vale sobretudo para o livreiro, que enxerga TODAS as
  reservas: o requisito é que ele confira o código, não que o consulte.

  Mesma armadilha do bloco de `profiles` acima: `revoke select (coluna)`
  não subtrai nada de quem tem `select` na tabela inteira. Por isso aqui
  também se tira a tabela e se devolve coluna a coluna.

  Efeito prático: `select *` em reservas passa a dar erro de permissão. O
  frontend lista as colunas que quer — ver CAMPOS em services/reservas.js.
*/
revoke select on public.reservas from authenticated;
revoke select on public.reservas from anon;

grant select (
    id, livro_id, usuario_id, data_retirada, quantidade,
    nome_contato, email_contato, telefone_contato,
    preco_unitario, valor_total, valor_sinal, valor_pago,
    forma_pagamento, meio_pagamento, parcelas, pago_em,
    status, observacao, tentativas_entrega, entregue_em,
    criado_em, atualizado_em
) on public.reservas to authenticated;

-- --------------------------------------------------- auditoria
drop policy if exists "Administrador lê a auditoria" on public.auditoria;
create policy "Administrador lê a auditoria"
on public.auditoria for select to authenticated
using (public.tem_papel(array['administrador']));

revoke insert, update, delete on public.auditoria from authenticated;
revoke insert, update, delete on public.auditoria from anon;

-- --------------------------------------------------- convites
--
-- Um convite é uma promessa de poder. Quem cria é o backend, com a
-- service_role, depois de conferir que quem pediu é administrador.
--
-- O `anon` nem lê: a lista de convites pendentes diria a um visitante quais
-- e-mails estão prestes a virar administradores da livraria.
drop policy if exists "Administrador lê os convites" on public.convites;
create policy "Administrador lê os convites"
on public.convites for select to authenticated
using (public.tem_papel(array['administrador']));

revoke insert, update, delete on public.convites from authenticated;
revoke insert, update, delete on public.convites from anon;
revoke select on public.convites from anon;

-- --------------------------------------------------- configuracoes
drop policy if exists "Configurações são públicas" on public.configuracoes;
create policy "Configurações são públicas"
on public.configuracoes for select to anon, authenticated
using (true);

drop policy if exists "Administrador altera configurações" on public.configuracoes;
create policy "Administrador altera configurações"
on public.configuracoes for update to authenticated
using (public.tem_papel(array['administrador']))
with check (public.tem_papel(array['administrador']));

-- =========================================================
-- 6. ARQUIVOS (Storage)
-- =========================================================

-- --------------------------------------------------- avatares
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Avatares são públicos para leitura" on storage.objects;
create policy "Avatares são públicos para leitura"
on storage.objects for select to public
using (bucket_id = 'avatares');

-- O primeiro pedaço do caminho é o id do dono: avatares/<uuid>/<arquivo>.
-- É isso que impede alguém de sobrescrever a foto de outra pessoa.
drop policy if exists "Cada um cuida do próprio avatar" on storage.objects;
create policy "Cada um cuida do próprio avatar"
on storage.objects for all to authenticated
using (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
);

-- --------------------------------------------------- capas
--
-- As capas da Open Library levam de 2,4 a mais de 10 segundos por imagem,
-- enquanto a consulta que traz o catálogo inteiro leva 0,3 segundo. Servir
-- daqui é o que mantém a vitrine rápida.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas', 'capas', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Capas são públicas para leitura" on storage.objects;
create policy "Capas são públicas para leitura"
on storage.objects for select to public
using (bucket_id = 'capas');

drop policy if exists "Livreiros gerenciam capas" on storage.objects;
create policy "Livreiros gerenciam capas"
on storage.objects for all to authenticated
using (
    bucket_id = 'capas'
    and public.tem_papel(array['bibliotecario', 'administrador'])
)
with check (
    bucket_id = 'capas'
    and public.tem_papel(array['bibliotecario', 'administrador'])
);

-- =========================================================
-- 7. CARGA INICIAL
-- =========================================================

insert into public.categorias (nome)
select v.nome
from (values
    ('Ação'), ('Aventura'), ('Biografia'), ('Fantasia'), ('Ficção'),
    ('Ficção Científica'), ('História'), ('Literatura'), ('Mistério'),
    ('Romance'), ('Terror')
) as v(nome)
where not exists (select 1 from public.categorias);

insert into public.configuracoes (
    nome_livraria, email_contato, telefone, endereco, chave_pix
)
select
    'Livraria Página Virada',
    'contato@paginavirada.com.br',
    '(48) 3333-0000',
    'Rua das Letras, 120 — Centro, Florianópolis/SC',
    'contato@paginavirada.com.br'
where not exists (select 1 from public.configuracoes);

-- --------------------------------------------------- acervo
--
-- Preços são de demonstração: a Open Library não publica preço, e quem
-- define o seu é a livraria, na tela de importação.
--
-- As datas de lançamento no futuro são o que coloca um título em pré-venda.
-- Aqui elas são calculadas a partir de current_date, então a vitrine nasce
-- com pré-vendas válidas em qualquer data que este arquivo seja executado.

insert into public.livros (
    titulo, autor, editora, isbn, ano_publicacao, categoria_id,
    descricao, capa_url, paginas, preco, preco_prevenda, data_lancamento,
    quantidade_total, quantidade_disponivel, lancamento, trecho, fonte_trecho
)
select
    v.titulo, v.autor, v.editora, v.isbn, v.ano_publicacao,
    (select id from public.categorias c where c.nome = v.categoria limit 1),
    v.descricao, v.capa_url, v.paginas, v.preco, v.preco_prevenda,
    v.data_lancamento,
    v.quantidade_total, v.quantidade_total,
    v.data_lancamento > current_date,
    -- Só Dom Casmurro traz trecho: Machado morreu em 1908, então a obra é de
    -- domínio público. Texto conferido contra a digitalização da Câmara dos
    -- Deputados no Internet Archive.
    case when v.titulo = 'Dom Casmurro' then
'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei num trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu. Cumprimentou-me, sentou-se ao pé de mim, falou da lua e dos ministros, e acabou recitando-me versos. A viagem era curta, e os versos pode ser que não fossem inteiramente maus.'
    end,
    case when v.titulo = 'Dom Casmurro'
        then 'Internet Archive — Edições Câmara dos Deputados' end
from (values
    -- ------------------------------------------------ EM PRÉ-VENDA
    ('Torto Arado', 'Itamar Vieira Junior', 'Todavia', '9786580309313', 2019, 'Romance',
     'Duas irmãs crescem numa comunidade de trabalhadores da terra, entre o silêncio de uma herança e a faca escondida embaixo da cama da avó. Nova edição comemorativa, com posfácio inédito do autor.',
     'https://covers.openlibrary.org/b/id/12369648-L.jpg', 280, 89.90, 71.90, current_date + 21, 40),

    ('Grande Sertão: Veredas', 'João Guimarães Rosa', 'Companhia das Letras', '9788520918852', 1956, 'Literatura',
     'Riobaldo narra sua travessia pelo sertão, as guerras de jagunços e o pacto que o assombra. Edição de luxo em capa dura, com aparato crítico e mapa da travessia.',
     'https://covers.openlibrary.org/b/id/13909068-L.jpg', 624, 149.90, 119.90, current_date + 35, 25),

    ('A Hora da Estrela', 'Clarice Lispector', 'Rocco', '9780586086926', 1977, 'Ficção',
     'A história de Macabéa, moça nordestina perdida no Rio de Janeiro, contada por um narrador que não consegue se calar. Reedição ilustrada, com desenhos originais.',
     'https://covers.openlibrary.org/b/id/650866-L.jpg', 96, 64.90, 51.90, current_date + 49, 30),

    ('Quarto de Despejo', 'Carolina Maria de Jesus', 'Ática', '9788508133154', 1960, 'Biografia',
     'O diário de uma catadora de papel na favela do Canindé, escrito em cadernos achados no lixo. Edição comentada com fac-símiles dos manuscritos originais.',
     'https://covers.openlibrary.org/b/id/295782-L.jpg', 200, 74.90, 59.90, current_date + 70, 35),

    -- ------------------------------------------------ PRONTA-ENTREGA
    ('Dom Casmurro', 'Machado de Assis', 'Penguin-Companhia', '9788538003656', 1899, 'Literatura',
     'Bentinho revisita a juventude e o casamento com Capitu, entre lembranças, ciúmes e uma dúvida que ele nunca resolve — e o leitor também não.',
     'https://covers.openlibrary.org/b/id/647501-L.jpg', 432, 42.90, null, current_date - 500, 12),

    ('Memórias Póstumas de Brás Cubas', 'Machado de Assis', 'Penguin-Companhia', '9798646440052', 1881, 'Literatura',
     'Um defunto autor narra a própria vida com ironia, sem pressa e sem nenhum compromisso com a vaidade dos vivos.',
     'https://covers.openlibrary.org/b/id/123152-L.jpg', 288, 39.90, null, current_date - 500, 10),

    ('Capitães da Areia', 'Jorge Amado', 'Companhia das Letras', '9788535911695', 1937, 'Romance',
     'Um grupo de meninos vive nas ruas e nos areais de Salvador, entre a amizade, o roubo miúdo e a vontade de ser gente.',
     'https://covers.openlibrary.org/b/id/13618178-L.jpg', 280, 54.90, null, current_date - 700, 15),

    ('Vidas Secas', 'Graciliano Ramos', 'Record', '9783518371671', 1938, 'Literatura',
     'Fabiano, Sinhá Vitória, os dois meninos e a cachorra Baleia atravessam a seca do sertão em busca de um lugar onde caber.',
     'https://covers.openlibrary.org/b/id/12369687-L.jpg', 176, 44.90, null, current_date - 600, 14),

    ('O Cortiço', 'Aluísio Azevedo', 'Martin Claret', '9788572322935', 1890, 'Literatura',
     'Um cortiço no Rio de Janeiro cresce como organismo vivo, e as pessoas dentro dele são arrastadas pelo ambiente que ajudaram a construir.',
     'https://covers.openlibrary.org/b/id/12370912-L.jpg', 304, 36.90, null, current_date - 550, 18),

    ('O Alienista', 'Machado de Assis', 'Martin Claret', '9788508040834', 1882, 'Mistério',
     'Um médico decide internar os loucos de Itaguaí e, ao tentar definir a sanidade, acaba internando a cidade inteira.',
     'https://covers.openlibrary.org/b/id/647504-L.jpg', 112, 29.90, null, current_date - 400, 20),

    ('Antologia Poética', 'Carlos Drummond de Andrade', 'Companhia das Letras', '9788522003655', 1962, 'Literatura',
     'Reunião de poemas que atravessam o cotidiano, a política e a memória de Itabira — do meio do caminho até a máquina do mundo.',
     'https://covers.openlibrary.org/b/id/8244422-L.jpg', 328, 59.90, null, current_date - 200, 8)
) as v(titulo, autor, editora, isbn, ano_publicacao, categoria,
       descricao, capa_url, paginas, preco, preco_prevenda,
       data_lancamento, quantidade_total)
where not exists (
    select 1 from public.livros l where l.titulo = v.titulo
);

-- =========================================================
-- CONFERÊNCIA
-- =========================================================
--
-- O resultado esperado numa instalação nova:
--   categorias 11 | configuracoes 1 | livros 11 | em_prevenda 4
--   sem_categoria 0 | sem_preco 0 | funcoes 5 | baldes 2
--
-- E os CINCO abaixo, que são a prova da blindagem — todos ZERO:
--   escrita_reservas_cliente 0   nenhuma policy de escrita sobrou
--   codigo_em_claro 0            a coluna  não existe mais
--   update_tabela_perfis 0       o cliente não escreve na tabela inteira
--   pode_mudar_papel 0           nem em role/ativo
--   select_tabela_reservas 0     nem lê o código cifrado
--
-- As duas últimas são as que provam a blindagem:
--   escrita_reservas_cliente = 0  → o navegador não escreve mais em reservas
--   codigo_em_claro          = 0  → a coluna `codigo` não existe mais

select
    (select count(*) from public.categorias)                             as categorias,
    (select count(*) from public.configuracoes)                          as configuracoes,
    (select count(*) from public.livros)                                 as livros,
    (select count(*) from public.livros where data_lancamento > current_date) as em_prevenda,
    (select count(*) from public.livros where categoria_id is null)      as sem_categoria,
    (select count(*) from public.livros where preco is null)             as sem_preco,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('tem_papel', 'retiradas_por_dia', 'recalcular_estoque',
                          'reservas_conferir_estoque', 'proteger_perfil')) as funcoes,
    (select count(*) from storage.buckets where id in ('avatares', 'capas')) as baldes,
    (select count(*) from pg_policies
      where schemaname = 'public' and tablename = 'reservas'
        and cmd in ('INSERT', 'UPDATE', 'DELETE'))         as escrita_reservas_cliente,
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'reservas'
        and column_name = 'codigo')                        as codigo_em_claro,

    -- Os dois abaixo são a prova de que a escalada de privilégio fechou.
    -- Enquanto houver update na TABELA, o privilégio de coluna não vale
    -- nada e o cliente se promove sozinho.
    (select count(*) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'profiles'
        and grantee = 'authenticated'
        and privilege_type = 'UPDATE')                     as update_tabela_perfis,
    (select count(*) from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'profiles'
        and grantee = 'authenticated' and privilege_type = 'UPDATE'
        and column_name in ('role', 'ativo'))              as pode_mudar_papel,
    (select count(*) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'reservas'
        and grantee = 'authenticated'
        and privilege_type = 'SELECT')                    as select_tabela_reservas;
