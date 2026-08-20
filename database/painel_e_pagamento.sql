-- =========================================================
-- PÁGINA VIRADA
-- PAINEL DO LIVREIRO, PAGAMENTO E CAPAS PRÓPRIAS
-- =========================================================
--
-- Três assuntos que couberam num arquivo só para não multiplicar execução:
--
--   1. como a reserva foi paga (meio e parcelas);
--   2. o balde onde as capas passam a morar;
--   3. o resumo por dia que o painel do livreiro consulta.
--
-- Execute DEPOIS de migracao_prevenda.sql e politicas_complementares.sql.
-- Idempotente: rodar de novo não quebra nada.

-- =========================================================
-- 1. COMO FOI PAGO
-- =========================================================
--
-- forma_pagamento (já existente) responde QUANTO entra agora: tudo, metade
-- ou nada. Estas duas colunas respondem POR ONDE o dinheiro entrou. São
-- perguntas diferentes, e o balcão precisa das duas.
--
-- Este projeto não movimenta dinheiro de verdade: a tela de pagamento é uma
-- simulação, não pede número de cartão e não conversa com adquirente
-- nenhuma. O que fica gravado é a escolha do cliente.

alter table public.reservas
    add column if not exists meio_pagamento text,
    add column if not exists parcelas       integer not null default 1;

comment on column public.reservas.meio_pagamento is
    'Por onde o pagamento entrou: pix, credito, debito ou dinheiro (no balcão).';
comment on column public.reservas.parcelas is
    'Número de parcelas no crédito. Os demais meios são sempre 1.';

alter table public.reservas drop constraint if exists reservas_meio_pagamento_check;
alter table public.reservas
    add constraint reservas_meio_pagamento_check
    check (
        meio_pagamento is null
        or meio_pagamento in ('pix', 'credito', 'debito', 'dinheiro')
    );

alter table public.reservas drop constraint if exists reservas_parcelas_check;
alter table public.reservas
    add constraint reservas_parcelas_check
    check (
        parcelas between 1 and 2
        -- Parcelar só faz sentido no crédito.
        and (parcelas = 1 or meio_pagamento = 'credito')
    );

-- =========================================================
-- 2. CAPAS HOSPEDADAS PELA LIVRARIA
-- =========================================================
--
-- As capas vinham direto da Open Library, e essa CDN é lenta de doer: nos
-- testes, entre 2,4 e mais de 10 segundos POR IMAGEM, enquanto a consulta
-- ao Supabase inteira leva 0,3 segundo. A vitrine ficava em branco esperando
-- figura de terceiro.
--
-- A solução é copiar a imagem uma vez, na importação, e servir do próprio
-- Supabase daí em diante. O endereço externo continua sendo a origem, mas
-- deixa de estar no caminho crítico de quem abre o site.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'capas',
    'capas',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Capas são públicas para leitura" on storage.objects;

create policy "Capas são públicas para leitura"
on storage.objects
for select
to public
using (bucket_id = 'capas');

-- Só quem monta o acervo mexe nas capas.
drop policy if exists "Livreiros gerenciam capas" on storage.objects;

create policy "Livreiros gerenciam capas"
on storage.objects
for all
to authenticated
using (
    bucket_id = 'capas'
    and public.tem_papel(array['bibliotecario', 'administrador'])
)
with check (
    bucket_id = 'capas'
    and public.tem_papel(array['bibliotecario', 'administrador'])
);

-- =========================================================
-- 3. ÍNDICE PARA O PAINEL
-- =========================================================
--
-- O painel do livreiro carrega um mês por vez e agrupa os dias no próprio
-- navegador: uma consulta só, e trocar de dia no calendário fica instantâneo,
-- sem nova ida ao banco.
--
-- O que essa consulta pede é sempre a mesma coisa — uma faixa de
-- data_retirada — então vale o índice. Sem ele, o Postgres varre a tabela
-- inteira a cada mês aberto.

create index if not exists reservas_data_retirada_idx
    on public.reservas (data_retirada);

-- =========================================================
-- 4. O CLIENTE REGISTRA O PRÓPRIO PAGAMENTO
-- =========================================================
--
-- A policy de update do dono já existe (politicas_complementares.sql) e
-- permite que ele altere a própria reserva — é o que a tela de pagamento
-- usa para gravar meio, valor e status.
--
-- Isso é aceitável AQUI porque não há dinheiro real: a simulação é o
-- produto. Num sistema que cobra de verdade, quem escreve valor_pago é o
-- retorno do adquirente, nunca o navegador do cliente — e esta policy
-- teria de ser trocada por uma função com SECURITY DEFINER chamada pelo
-- backend. Fica registrado para não virar armadilha depois.

comment on column public.reservas.valor_pago is
    'Quanto já entrou. Neste projeto é gravado pela tela de pagamento simulada; num sistema real viria do adquirente.';

-- =========================================================
-- CONFERÊNCIA
-- =========================================================

select
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'reservas'
        and column_name in ('meio_pagamento', 'parcelas'))          as colunas_pagamento,
    (select count(*) from storage.buckets where id = 'capas')       as balde_capas,
    (select count(*) from pg_indexes
      where schemaname = 'public'
        and indexname = 'reservas_data_retirada_idx')               as indice_painel,
    (select count(*) from public.livros
      where capa_url like '%openlibrary%')                          as capas_ainda_externas;
