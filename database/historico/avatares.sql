-- =========================================================
-- PÁGINA VIRADA
-- FOTO DE PERFIL (Supabase Storage)
-- =========================================================
--
-- A coluna profiles.foto_url já existia, mas nada nunca gravava nela: quem
-- entra pelo Google tem a foto no metadado do auth, e quem entra por e-mail
-- não tem foto nenhuma. Este arquivo cria o lugar onde o arquivo mora.
--
-- Regra de nomes: cada pessoa só mexe na pasta com o próprio id.
--
--     avatares/<uuid-do-usuario>/<arquivo>
--
-- É isso que as policies conferem — o primeiro pedaço do caminho tem que
-- ser igual ao auth.uid() de quem está enviando. Sem isso, qualquer pessoa
-- logada poderia sobrescrever a foto de outra.
--
-- Execute uma vez no SQL Editor do Supabase.

-- =========================================================
-- 1. O BALDE
-- =========================================================
--
-- Público na leitura: a foto aparece na barra do site e em tela de reserva,
-- e URL assinada para avatar só acrescentaria complexidade sem proteger
-- nada — a foto de perfil é, por definição, o que a pessoa mostra.
--
-- 2 MB e só imagem: o limite vale no servidor, não só no formulário.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'avatares',
    'avatares',
    true,
    2097152,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- =========================================================
-- 2. QUEM PODE VER
-- =========================================================

drop policy if exists "Avatares são públicos para leitura" on storage.objects;

create policy "Avatares são públicos para leitura"
on storage.objects
for select
to public
using (bucket_id = 'avatares');

-- =========================================================
-- 3. QUEM PODE ENVIAR, TROCAR E APAGAR
-- =========================================================
--
-- storage.foldername(name) devolve os pedaços do caminho; o primeiro é a
-- pasta do usuário. Comparar com auth.uid() é o que amarra o arquivo à
-- pessoa.

drop policy if exists "Cada um envia o próprio avatar" on storage.objects;

create policy "Cada um envia o próprio avatar"
on storage.objects
for insert
to authenticated
with check (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Cada um troca o próprio avatar" on storage.objects;

create policy "Cada um troca o próprio avatar"
on storage.objects
for update
to authenticated
using (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Cada um apaga o próprio avatar" on storage.objects;

create policy "Cada um apaga o próprio avatar"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'avatares'
    and (storage.foldername(name))[1] = auth.uid()::text
);

-- =========================================================
-- 4. APROVEITA A FOTO DE QUEM JÁ ENTROU PELO GOOGLE
-- =========================================================
--
-- O Google manda a foto no metadado do usuário, mas o gatilho de criação de
-- perfil não copiava. Isto resolve quem já se cadastrou; para os próximos,
-- quem copia é o gatilho recriado no bloco 5.

update public.profiles p
   set foto_url = coalesce(
           u.raw_user_meta_data->>'avatar_url',
           u.raw_user_meta_data->>'picture'
       ),
       atualizado_em = now()
  from auth.users u
 where u.id = p.id
   and p.foto_url is null
   and coalesce(
           u.raw_user_meta_data->>'avatar_url',
           u.raw_user_meta_data->>'picture'
       ) is not null;

-- =========================================================
-- 5. GATILHO: PERFIL NOVO JÁ NASCE COM NOME E FOTO
-- =========================================================
--
-- Recria handle_new_user aproveitando o que o provedor mandou. O papel
-- continua fixo em 'cliente': ele nunca pode vir do cadastro.
--
-- Os nomes de campo mudam conforme o provedor — o Google manda 'name' e
-- 'avatar_url', o cadastro por e-mail manda o 'nome' que o formulário
-- enviou em options.data. O coalesce cobre os dois.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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
        'cliente'
    )
    on conflict (id) do nothing;

    return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
    after insert on auth.users
    for each row
    execute function public.handle_new_user();

-- =========================================================
-- CONFERÊNCIA
-- =========================================================

select
    (select count(*) from storage.buckets where id = 'avatares')        as balde,
    (select count(*) from storage.objects where bucket_id = 'avatares') as arquivos,
    (select count(*) from public.profiles where foto_url is not null)   as perfis_com_foto,
    (select count(*) from public.profiles)                              as perfis;
