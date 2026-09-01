-- =========================================================
-- PÁGINA VIRADA
-- PROMOVER UMA CONTA A ADMINISTRADOR
-- =========================================================
--
-- Toda conta criada pelo site nasce como 'cliente'. Isso é proposital: o
-- gatilho handle_new_user grava o papel, e não o formulário — se o papel
-- viesse do navegador, qualquer pessoa se cadastraria como administrador.
--
-- Promover é, portanto, um ato administrativo: acontece aqui, no SQL Editor
-- do Supabase, que roda fora do RLS.
--
-- Vale para conta de e-mail/senha e para conta do Google — nos dois casos o
-- usuário existe em auth.users e tem uma linha em public.profiles.

-- =========================================================
-- 1. CONFIRA QUE A CONTA EXISTE
-- =========================================================
--
-- Rode este select primeiro. Se não voltar nenhuma linha, o e-mail está
-- diferente do que foi usado no login (troque abaixo e tente de novo).

select
    u.id,
    u.email,
    u.created_at            as conta_criada,
    u.raw_app_meta_data->>'provider' as entrou_por,
    p.nome,
    p.role                  as papel_atual,
    p.ativo
from auth.users u
left join public.profiles p on p.id = u.id
where lower(u.email) = lower('financeirominhafloripa@gmail.com');

-- =========================================================
-- 2. PROMOVA
-- =========================================================

update public.profiles
   set role = 'administrador',
       ativo = true,
       atualizado_em = now()
 where id = (
     select id
     from auth.users
     where lower(email) = lower('financeirominhafloripa@gmail.com')
 );

-- =========================================================
-- 3. CONFIRA O RESULTADO
-- =========================================================

select u.email, p.nome, p.role, p.ativo
from public.profiles p
join auth.users u on u.id = p.id
where p.role in ('bibliotecario', 'administrador')
order by p.role, u.email;

-- =========================================================
-- 4. FECHE A PORTA
-- =========================================================
--
-- ⚠️ ESTE BLOCO NÃO MORA MAIS AQUI. Ele está em
--    instalacao_completa.sql, seção 5, junto do gatilho que o completa.
--
-- Por que a mudança: até 01/09/2026 este arquivo trazia
--
--     revoke update (role) on public.profiles from authenticated;
--
-- e isso NÃO PROTEGIA NADA. Privilégio de coluna no Postgres é aditivo ao
-- de tabela, nunca subtrativo — e o Supabase concede `update` na tabela
-- inteira para `authenticated`. O comando rodava sem erro, a conferência
-- abaixo parecia razoável, e um cliente comum continuava conseguindo:
--
--     PATCH /rest/v1/profiles?id=eq.<id>   {"role":"administrador"}
--
-- A correção (tirar o update da tabela, devolver coluna a coluna e ainda
-- pôr um gatilho recusando a mudança) está no instalacao_completa.sql.
-- Rode aquele arquivo; não há nada a fazer aqui.

-- Conferência: nenhuma linha deve voltar. Se 'role' ou 'ativo' aparecerem,
-- o instalacao_completa.sql não foi executado na versão nova.
select column_name
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'profiles'
  and grantee = 'authenticated'
  and privilege_type = 'UPDATE'
  and column_name in ('role', 'ativo')
order by column_name;
