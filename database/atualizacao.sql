-- =========================================================
-- ATUALIZAÇÃO — o que falta no banco de 01/09/2026
-- =========================================================
--
-- Arquivo curto de propósito: 200 linhas em vez de 900, para não haver
-- confusão com uma versão antiga do instalacao_completa.sql aberta no
-- editor. Tudo aqui também está lá dentro; rodar os dois não faz mal.
--
-- ⚠️ ABRA UMA QUERY NOVA (New query). Não reaproveite uma aba salva — foi
--    o que aconteceu duas vezes, e o banco ficou com a versão anterior.
--
-- Traz três coisas:
--
--   1. Derruba as policies de escrita de reservas que sobreviveram.
--   2. Fecha a escalada de privilégio (cliente virando administrador).
--   3. Cria os convites: e-mail pré-autorizado que já entra com papel.
--
-- Confira o resultado no fim: as quatro colunas precisam vir ZERO.

-- =========================================================
-- 1. POLICIES DE ESCRITA QUE SOBRARAM EM RESERVAS
-- =========================================================
--
-- A versão anterior parou de CRIAR estas policies, mas esqueceu de
-- derrubá-las — num banco que já existia, elas continuaram lá. A proteção
-- ficou dependendo só do `revoke` de tabela: funcionava, mas por um fio.
-- Bastaria um `grant all on all tables` de tutorial para voltarem a valer.

drop policy if exists "Cada um cria a própria reserva"   on public.reservas;
drop policy if exists "Cada um altera a própria reserva" on public.reservas;
drop policy if exists "Livreiros atualizam reservas"     on public.reservas;

revoke insert, update, delete on public.reservas from authenticated;
revoke insert, update, delete on public.reservas from anon;

-- =========================================================
-- 2. ESCALADA DE PRIVILÉGIO
-- =========================================================
--
-- A FALHA: com o token de um cliente cadastrado comum, isto devolvia 200:
--
--     PATCH /rest/v1/profiles?id=eq.<meu_id>   {"role":"administrador"}
--
-- POR QUE A DEFESA ANTIGA NÃO FUNCIONAVA: o schema trazia
-- `revoke update (role) ... from authenticated` desde agosto. Privilégio de
-- COLUNA no Postgres é ADITIVO ao de tabela, nunca subtrativo — e o Supabase
-- concede `update` na TABELA inteira. O comando rodava sem erro e não
-- protegia nada.

revoke update on public.profiles from authenticated;
revoke update on public.profiles from anon;

grant update (nome, foto_url, tema, telefone, atualizado_em)
    on public.profiles to authenticated;

/*
  Segunda camada: um gatilho que recusa a mudança.

  A primeira depende de as concessões continuarem como estão. Este gatilho
  sobrevive a um `grant all` acidental.
*/
create or replace function public.proteger_perfil()
returns trigger
language plpgsql
as $$
begin
    -- O PostgREST faz `set local role authenticated` para pedidos do
    -- navegador. O backend chega como `service_role` e o SQL Editor como
    -- `postgres` — os dois passam, porque promover é o trabalho deles.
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

-- Mesma armadilha no código de retirada: o `revoke select (coluna)` também
-- não protegia. O código fica cifrado no banco e a chave vive no backend —
-- não há motivo para a cifra sair de lá, sobretudo para o livreiro, que
-- enxerga TODAS as reservas. Ele confere o código, não o consulta.
--
-- Efeito esperado: `select *` em reservas passa a dar erro de permissão.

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

-- =========================================================
-- 3. CONVITES
-- =========================================================
--
-- Um e-mail pré-autorizado a entrar já com papel de equipe. Sem isto,
-- promover alguém exigia que a pessoa se cadastrasse primeiro, o
-- administrador esperasse, procurasse a conta e só então promovesse.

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

-- Um convite pendente por e-mail. Parcial: já usados podem se repetir.
create unique index if not exists convites_pendente_unico
    on public.convites (lower(email))
    where usado_em is null;

alter table public.convites enable row level security;

drop policy if exists "Administrador lê os convites" on public.convites;
create policy "Administrador lê os convites"
on public.convites for select to authenticated
using (public.tem_papel(array['administrador']));

-- Quem cria é o backend, com service_role, depois de conferir o papel de
-- quem pediu. O `anon` nem lê: a lista diria a um visitante quais e-mails
-- estão prestes a virar administradores da livraria.
revoke insert, update, delete on public.convites from authenticated;
revoke insert, update, delete on public.convites from anon;
revoke select on public.convites from anon;

-- --------------------------------------------------- consumo do convite
--
-- O papel NUNCA vem do formulário de cadastro. Vem de um lugar só: esta
-- tabela, preenchida por um administrador logado. Na falta de convite, é
-- 'cliente'.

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
    -- Comparação em minúsculas: ninguém digita e-mail com cuidado, e
    -- `Fulano@Gmail.com` é a mesma caixa que `fulano@gmail.com`.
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

    -- Queima o convite: ele vale para o primeiro acesso, não para sempre.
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

-- =========================================================
-- CONFERÊNCIA
-- =========================================================
--
-- As QUATRO primeiras precisam vir ZERO. `convites_existe` precisa vir 1.

select
    (select count(*) from pg_policies
      where schemaname = 'public' and tablename = 'reservas'
        and cmd in ('INSERT', 'UPDATE', 'DELETE'))       as escrita_reservas,

    (select count(*) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'profiles'
        and grantee = 'authenticated'
        and privilege_type = 'UPDATE')                   as update_tabela_perfis,

    (select count(*) from information_schema.column_privileges
      where table_schema = 'public' and table_name = 'profiles'
        and grantee = 'authenticated' and privilege_type = 'UPDATE'
        and column_name in ('role', 'ativo'))            as pode_mudar_papel,

    (select count(*) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'reservas'
        and grantee = 'authenticated'
        and privilege_type = 'SELECT')                   as select_tabela_reservas,

    (select count(*) from information_schema.tables
      where table_schema = 'public' and table_name = 'convites') as convites_existe;
