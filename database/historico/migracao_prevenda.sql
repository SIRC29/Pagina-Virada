-- =========================================================
-- PÁGINA VIRADA
-- MIGRAÇÃO: DE EMPRÉSTIMO PARA PRÉ-VENDA
-- =========================================================
--
-- O modelo original era o de uma biblioteca: o leitor pegava o exemplar
-- emprestado e devolvia depois. A livraria vende — então a reserva passa a
-- ser uma COMPRA ANTECIPADA. O cliente reserva, paga (integral ou um sinal),
-- retira no balcão na data que escolher e fica com o livro.
--
-- O que muda, em resumo:
--
--   livros    ganha preço, preço de pré-venda e data de lançamento;
--   reservas  ganha quantidade, valores, forma de pagamento e um código
--             de retirada; data_devolucao deixa de fazer sentido;
--   status    passa a descrever uma venda, não um empréstimo;
--   estoque   passa a ser mantido por gatilho, porque cada reserva agora
--             consome o exemplar em definitivo.
--
-- Execute este arquivo UMA VEZ no SQL Editor do Supabase. Ele é idempotente:
-- rodar de novo não quebra nada e não duplica nada.

-- =========================================================
-- 1. LIVROS — preço e lançamento
-- =========================================================

alter table public.livros
    add column if not exists preco            numeric(10,2),
    add column if not exists preco_prevenda   numeric(10,2),
    add column if not exists data_lancamento  date,
    add column if not exists paginas          integer,
    add column if not exists trecho           text,
    add column if not exists fonte_trecho     text;

comment on column public.livros.preco is
    'Preço de capa, em reais. Sem preço o título não pode ser reservado.';
comment on column public.livros.preco_prevenda is
    'Preço promocional durante a pré-venda. Quando nulo, vale o preço de capa.';
comment on column public.livros.data_lancamento is
    'Dia em que o título chega à loja. No futuro = pré-venda; passado ou nulo = pronta-entrega.';
comment on column public.livros.trecho is
    'Primeiras páginas, para o leitor experimentar antes de comprar. Guardado aqui, e não buscado na hora: a vitrine não pode depender de um site de terceiro para renderizar.';
comment on column public.livros.fonte_trecho is
    'De onde veio o trecho. Crédito obrigatório quando o texto vem de acervo digital.';

-- O preço não pode ser negativo, e a promoção não pode passar do preço de capa.
alter table public.livros drop constraint if exists livros_preco_check;
alter table public.livros
    add constraint livros_preco_check
    check (
        (preco is null or preco >= 0)
        and (preco_prevenda is null or preco_prevenda >= 0)
        and (preco is null or preco_prevenda is null or preco_prevenda <= preco)
    );

-- =========================================================
-- 2. RESERVAS — de empréstimo para venda
-- =========================================================

alter table public.reservas
    add column if not exists quantidade       integer not null default 1,
    add column if not exists preco_unitario   numeric(10,2),
    add column if not exists valor_total      numeric(10,2),
    add column if not exists forma_pagamento  text,
    add column if not exists valor_sinal      numeric(10,2),
    add column if not exists valor_pago       numeric(10,2) not null default 0,
    add column if not exists pago_em          timestamptz,
    add column if not exists codigo           text;

comment on column public.reservas.preco_unitario is
    'Preço congelado no momento da reserva. Se a livraria reajustar depois, o cliente paga o que combinou.';
comment on column public.reservas.valor_sinal is
    'Quanto precisa entrar antes da retirada. Igual ao valor_total quando o pagamento é integral.';
comment on column public.reservas.codigo is
    'Código que o cliente apresenta no balcão. Gerado pelo banco, nunca pelo navegador.';

-- A devolução era do modelo de empréstimo. A coluna continua na tabela para
-- não quebrar nada que ainda a leia, mas deixa de ser obrigatória.
alter table public.reservas alter column data_devolucao drop not null;

alter table public.reservas drop constraint if exists reservas_quantidade_check;
alter table public.reservas
    add constraint reservas_quantidade_check
    check (quantidade > 0 and quantidade <= 10);

alter table public.reservas drop constraint if exists reservas_forma_pagamento_check;
alter table public.reservas
    add constraint reservas_forma_pagamento_check
    check (forma_pagamento is null or forma_pagamento in ('integral', 'sinal', 'na_retirada'));

-- =========================================================
-- 3. STATUS — o vocabulário da venda
-- =========================================================
--
--   aguardando_pagamento  reserva feita, sinal ainda não confirmado
--   confirmada            pagamento conferido pelo livreiro, exemplar separado
--   retirada              cliente levou o livro
--   cancelada             desistência do cliente ou da loja
--   expirada              passou do prazo de retirada sem aparecer
--
-- O check antigo tem nome imprevisível (depende de como a tabela foi criada),
-- então procuramos qualquer check sobre status e removemos antes de recriar.

update public.reservas set status = 'confirmada'
    where status in ('reservado', 'pendente', 'ativa');
update public.reservas set status = 'retirada'
    where status = 'retirado';

do $$
declare
    c record;
begin
    for c in
        select conname
        from pg_constraint
        where conrelid = 'public.reservas'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%status%'
    loop
        execute format('alter table public.reservas drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.reservas
    add constraint reservas_status_check
    check (status in ('aguardando_pagamento', 'confirmada', 'retirada', 'cancelada', 'expirada'));

alter table public.reservas alter column status set default 'aguardando_pagamento';

-- =========================================================
-- 4. CÓDIGO DE RETIRADA
-- =========================================================
--
-- Gerado no banco, e não no navegador: é o número que identifica o cliente
-- no balcão, e um código sorteado pelo front poderia colidir ou ser forjado.

create sequence if not exists public.reserva_codigo_seq;

create or replace function public.gerar_codigo_reserva()
returns trigger
language plpgsql
as $$
begin
    if new.codigo is null then
        new.codigo := 'PV-'
            || to_char(now() at time zone 'America/Sao_Paulo', 'YYYY')
            || '-'
            || lpad(nextval('public.reserva_codigo_seq')::text, 4, '0');
    end if;

    return new;
end $$;

drop trigger if exists reservas_codigo on public.reservas;

create trigger reservas_codigo
    before insert on public.reservas
    for each row
    execute function public.gerar_codigo_reserva();

create unique index if not exists reservas_codigo_unico
    on public.reservas (codigo);

-- =========================================================
-- 5. ESTOQUE MANTIDO PELO BANCO
-- =========================================================
--
-- No empréstimo o exemplar voltava; na venda ele não volta. Cada reserva viva
-- consome estoque de verdade, então quantidade_disponivel vira número
-- derivado — e quem deriva é o banco.
--
-- Deixar essa conta no navegador abriria uma corrida: dois clientes lendo o
-- mesmo "1 disponível" ao mesmo tempo e ambos reservando. Aqui a soma é
-- refeita dentro da transação de cada reserva.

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

drop trigger if exists reservas_estoque on public.reservas;

create trigger reservas_estoque
    after insert or update or delete on public.reservas
    for each row
    execute function public.reservas_ajustar_estoque();

-- =========================================================
-- 6. AGENDA DO BALCÃO
-- =========================================================
--
-- Substitui dias_ocupados, que contava empréstimos sobrepostos. Agora o que
-- interessa é quantas retiradas já estão marcadas para cada dia: é isso que
-- enche o balcão e é isso que o cliente precisa enxergar ao escolher a data.
--
-- Continua SECURITY DEFINER e continua devolvendo só contagem. Nome, e-mail
-- e telefone de outros clientes não atravessam esta fronteira.

drop function if exists public.dias_ocupados(bigint, date, date);

create or replace function public.retiradas_por_dia(
    p_inicio date,
    p_fim date,
    p_livro_id bigint default null
)
returns table (
    dia date,
    agendadas integer
)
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
-- 7. CONFIGURAÇÕES DA VENDA
-- =========================================================

alter table public.configuracoes
    add column if not exists chave_pix          text,
    add column if not exists percentual_sinal   integer not null default 50,
    add column if not exists desconto_prevenda  integer not null default 10,
    add column if not exists capacidade_balcao  integer not null default 12,
    add column if not exists dias_para_retirada integer not null default 30;

comment on column public.configuracoes.percentual_sinal is
    'Quanto do valor entra como sinal na pré-venda, em porcentagem.';
comment on column public.configuracoes.desconto_prevenda is
    'Desconto, em porcentagem, para quem paga o total antecipado.';
comment on column public.configuracoes.capacidade_balcao is
    'Quantas retiradas o balcão atende por dia. O calendário fecha o dia ao chegar neste número.';
comment on column public.configuracoes.dias_para_retirada is
    'Prazo, em dias contados do lançamento, para o cliente retirar o exemplar.';

alter table public.configuracoes drop constraint if exists configuracoes_venda_check;
alter table public.configuracoes
    add constraint configuracoes_venda_check
    check (
        percentual_sinal between 1 and 100
        and desconto_prevenda between 0 and 90
        and capacidade_balcao > 0
        and dias_para_retirada > 0
    );

-- Preenche a linha que já existe, sem sobrescrever o que estiver definido.
update public.configuracoes
   set chave_pix = coalesce(chave_pix, 'contato@paginavirada.com.br'),
       atualizado_em = now()
 where id = (select min(id) from public.configuracoes);

-- =========================================================
-- CONFERÊNCIA
-- =========================================================

select
    (select count(*) from public.livros)   as livros,
    (select count(*) from public.reservas) as reservas,
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'livros'
        and column_name in ('preco', 'preco_prevenda', 'data_lancamento')) as colunas_novas,
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'retiradas_por_dia')      as funcao_agenda;
