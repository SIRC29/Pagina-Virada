-- =========================================================
-- PÁGINA VIRADA
-- POLÍTICAS QUE FALTAM PARA O SITE FUNCIONAR COM DADOS REAIS
-- =========================================================
--
-- As policies criadas no passo 3 do projeto cobriam leitura pública do
-- catálogo, o próprio perfil e as próprias reservas. Estas completam o que
-- as telas passaram a precisar.

-- =========================================================
-- 1. FUNÇÃO AUXILIAR DE PAPEL
-- =========================================================
--
-- Sem SECURITY DEFINER, uma policy de livros que consultasse profiles
-- esbarraria na policy de profiles e o usuário se veria barrado.
-- Esta função consulta o papel por fora do RLS, mas devolve só um booleano.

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

-- =========================================================
-- 2. RESERVAS — o cliente cancela a própria reserva
-- =========================================================

drop policy if exists "Usuário pode cancelar própria reserva" on public.reservas;

create policy "Usuário pode cancelar própria reserva"
on public.reservas
for update
to authenticated
using (auth.uid() = usuario_id)
with check (auth.uid() = usuario_id);

-- O dono da reserva passa a vir da sessão, e não do formulário.
alter table public.reservas
    alter column usuario_id set default auth.uid();

-- =========================================================
-- 3. RESERVAS — o livreiro acompanha e atualiza todas
-- =========================================================

drop policy if exists "Livreiros podem ver todas as reservas" on public.reservas;

create policy "Livreiros podem ver todas as reservas"
on public.reservas
for select
to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']));

drop policy if exists "Livreiros podem atualizar reservas" on public.reservas;

create policy "Livreiros podem atualizar reservas"
on public.reservas
for update
to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']))
with check (public.tem_papel(array['bibliotecario', 'administrador']));

-- =========================================================
-- 4. LIVROS — o livreiro monta o acervo pela tela de importação
-- =========================================================

drop policy if exists "Livreiros podem cadastrar livros" on public.livros;

create policy "Livreiros podem cadastrar livros"
on public.livros
for insert
to authenticated
with check (public.tem_papel(array['bibliotecario', 'administrador']));

drop policy if exists "Livreiros podem editar livros" on public.livros;

create policy "Livreiros podem editar livros"
on public.livros
for update
to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']))
with check (public.tem_papel(array['bibliotecario', 'administrador']));

-- =========================================================
-- 5. CATEGORIAS — o livreiro mantém a lista
-- =========================================================

drop policy if exists "Livreiros podem gerenciar categorias" on public.categorias;

create policy "Livreiros podem gerenciar categorias"
on public.categorias
for all
to authenticated
using (public.tem_papel(array['bibliotecario', 'administrador']))
with check (public.tem_papel(array['bibliotecario', 'administrador']));

-- =========================================================
-- 6. CONFIGURAÇÕES — só o administrador altera
-- =========================================================

drop policy if exists "Administrador altera configurações" on public.configuracoes;

create policy "Administrador altera configurações"
on public.configuracoes
for update
to authenticated
using (public.tem_papel(array['administrador']))
with check (public.tem_papel(array['administrador']));
