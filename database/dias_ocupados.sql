-- =========================================================
-- PÁGINA VIRADA
-- OCUPAÇÃO DIÁRIA DOS EXEMPLARES
-- =========================================================
--
-- O calendário da tela de reserva precisa mostrar quantos exemplares de um
-- livro já estão comprometidos em cada dia. Só que a policy de select das
-- reservas devolve ao cliente apenas as reservas dele — e isso está certo:
-- nome, e-mail e telefone de outros leitores não podem vazar para a tela.
--
-- A saída é esta função com SECURITY DEFINER: ela enxerga todas as reservas
-- para poder contar, mas devolve exclusivamente números por data. Nenhum
-- dado pessoal atravessa a fronteira.

create or replace function public.dias_ocupados(
    p_livro_id bigint,
    p_inicio date,
    p_fim date
)
returns table (
    dia date,
    reservados integer
)
language sql
security definer
set search_path = public
stable
as $$
    select
        d::date as dia,
        count(r.id)::integer as reservados

    from generate_series(p_inicio, p_fim, interval '1 day') as d

    left join public.reservas r
        on  r.livro_id = p_livro_id
        -- ATENÇÃO: confira estes valores com o check da coluna status.
        and r.status in ('reservado', 'retirado')
        and d::date between r.data_retirada and r.data_devolucao

    group by d

    order by d;
$$;

-- A vitrine é pública, então o visitante também pode consultar a ocupação
-- antes de criar conta.
grant execute on function public.dias_ocupados(bigint, date, date)
    to anon, authenticated;
