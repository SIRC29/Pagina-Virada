-- =========================================================
-- PÁGINA VIRADA
-- CARGA INICIAL DO ACERVO
-- =========================================================
--
-- Execute DEPOIS de migracao_prevenda.sql: as colunas de preço e de
-- lançamento usadas aqui são criadas lá.
--
-- Pode ser executado mais de uma vez: cada bloco só insere o que ainda não
-- existe, então rodar de novo não duplica nada.
--
-- As capas e os ISBN vieram da Open Library, pela mesma consulta que a tela
-- de importação usa. Os PREÇOS são de demonstração — a Open Library não
-- publica preço, e a livraria define o seu na tela de importação.
--
-- As datas de lançamento no futuro são o que coloca um título em pré-venda.
-- Ajuste-as se estiver apresentando o projeto muito depois de 2026.

-- =========================================================
-- 1. CATEGORIAS (só se a tabela estiver vazia)
-- =========================================================

insert into public.categorias (nome)
select v.nome
from (values
    ('Ação'), ('Aventura'), ('Biografia'), ('Fantasia'), ('Ficção'),
    ('Ficção Científica'), ('História'), ('Literatura'), ('Mistério'),
    ('Romance'), ('Terror')
) as v(nome)
where not exists (select 1 from public.categorias);

-- =========================================================
-- 2. CONFIGURAÇÕES (só se a tabela estiver vazia)
-- =========================================================

insert into public.configuracoes (
    nome_livraria,
    email_contato,
    telefone,
    endereco,
    dias_maximos_reserva,
    reservas_ativas
)
select
    'Livraria Página Virada',
    'contato@paginavirada.com.br',
    '(48) 3333-0000',
    'Rua das Letras, 120 — Centro, Florianópolis/SC',
    7,
    true
where not exists (select 1 from public.configuracoes);

-- =========================================================
-- 3. ACERVO
-- =========================================================

insert into public.livros (
    titulo,
    autor,
    editora,
    isbn,
    ano_publicacao,
    categoria_id,
    descricao,
    capa_url,
    paginas,
    preco,
    preco_prevenda,
    data_lancamento,
    quantidade_total,
    quantidade_disponivel,
    lancamento,
    trecho,
    fonte_trecho
)
select
    v.titulo,
    v.autor,
    v.editora,
    v.isbn,
    v.ano_publicacao,
    (select id from public.categorias c where c.nome = v.categoria limit 1),
    v.descricao,
    v.capa_url,
    v.paginas,
    v.preco,
    v.preco_prevenda,
    v.data_lancamento,
    v.quantidade_total,
    v.quantidade_total,
    v.data_lancamento > current_date,
    -- Só Dom Casmurro vem com trecho: Machado morreu em 1908, então a obra
    -- é de domínio público. O texto foi conferido contra a digitalização da
    -- Câmara dos Deputados no Internet Archive. Para os demais títulos, o
    -- trecho é buscado ou digitado na tela de importação.
    case when v.titulo = 'Dom Casmurro' then
'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei num trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu. Cumprimentou-me, sentou-se ao pé de mim, falou da lua e dos ministros, e acabou recitando-me versos. A viagem era curta, e os versos pode ser que não fossem inteiramente maus.'
    end,
    case when v.titulo = 'Dom Casmurro'
        then 'Internet Archive — Edições Câmara dos Deputados'
    end
from (values
    -- ---------------------------------------------------------------
    -- EM PRÉ-VENDA — data de lançamento no futuro
    -- ---------------------------------------------------------------
    (
        'Torto Arado',
        'Itamar Vieira Junior',
        'Todavia',
        '9786580309313',
        2019,
        'Romance',
        'Duas irmãs crescem numa comunidade de trabalhadores da terra, entre o silêncio de uma herança e a faca escondida embaixo da cama da avó. Nova edição comemorativa, com posfácio inédito do autor.',
        'https://covers.openlibrary.org/b/id/12369648-L.jpg',
        280, 89.90, 71.90, date '2026-09-10', 40
    ),
    (
        'Grande Sertão: Veredas',
        'João Guimarães Rosa',
        'Companhia das Letras',
        '9788520918852',
        1956,
        'Literatura',
        'Riobaldo narra sua travessia pelo sertão, as guerras de jagunços e o pacto que o assombra. Edição de luxo em capa dura, com aparato crítico e mapa da travessia.',
        'https://covers.openlibrary.org/b/id/13909068-L.jpg',
        624, 149.90, 119.90, date '2026-09-24', 25
    ),
    (
        'A Hora da Estrela',
        'Clarice Lispector',
        'Rocco',
        '9780586086926',
        1977,
        'Ficção',
        'A história de Macabéa, moça nordestina perdida no Rio de Janeiro, contada por um narrador que não consegue se calar. Reedição ilustrada, com desenhos originais.',
        'https://covers.openlibrary.org/b/id/650866-L.jpg',
        96, 64.90, 51.90, date '2026-10-08', 30
    ),
    (
        'Quarto de Despejo',
        'Carolina Maria de Jesus',
        'Ática',
        '9788508133154',
        1960,
        'Biografia',
        'O diário de uma catadora de papel na favela do Canindé, escrito em cadernos achados no lixo. Edição comentada com fac-símiles dos manuscritos originais.',
        'https://covers.openlibrary.org/b/id/295782-L.jpg',
        200, 74.90, 59.90, date '2026-11-05', 35
    ),

    -- ---------------------------------------------------------------
    -- PRONTA-ENTREGA — já lançados
    -- ---------------------------------------------------------------
    (
        'Dom Casmurro',
        'Machado de Assis',
        'Penguin-Companhia',
        '9788538003656',
        1899,
        'Literatura',
        'Bentinho revisita a juventude e o casamento com Capitu, entre lembranças, ciúmes e uma dúvida que ele nunca resolve — e o leitor também não.',
        'https://covers.openlibrary.org/b/id/647501-L.jpg',
        432, 42.90, null, date '2024-03-12', 12
    ),
    (
        'Memórias Póstumas de Brás Cubas',
        'Machado de Assis',
        'Penguin-Companhia',
        '9798646440052',
        1881,
        'Literatura',
        'Um defunto autor narra a própria vida com ironia, sem pressa e sem nenhum compromisso com a vaidade dos vivos.',
        'https://covers.openlibrary.org/b/id/123152-L.jpg',
        288, 39.90, null, date '2024-03-12', 10
    ),
    (
        'Capitães da Areia',
        'Jorge Amado',
        'Companhia das Letras',
        '9788535911695',
        1937,
        'Romance',
        'Um grupo de meninos vive nas ruas e nos areais de Salvador, entre a amizade, o roubo miúdo e a vontade de ser gente.',
        'https://covers.openlibrary.org/b/id/13618178-L.jpg',
        280, 54.90, null, date '2023-08-01', 15
    ),
    (
        'Vidas Secas',
        'Graciliano Ramos',
        'Record',
        '9783518371671',
        1938,
        'Literatura',
        'Fabiano, Sinhá Vitória, os dois meninos e a cachorra Baleia atravessam a seca do sertão em busca de um lugar onde caber.',
        'https://covers.openlibrary.org/b/id/12369687-L.jpg',
        176, 44.90, null, date '2023-11-20', 14
    ),
    (
        'O Cortiço',
        'Aluísio Azevedo',
        'Martin Claret',
        '9788572322935',
        1890,
        'Literatura',
        'Um cortiço no Rio de Janeiro cresce como organismo vivo, e as pessoas dentro dele são arrastadas pelo ambiente que ajudaram a construir.',
        'https://covers.openlibrary.org/b/id/12370912-L.jpg',
        304, 36.90, null, date '2024-01-15', 18
    ),
    (
        'O Alienista',
        'Machado de Assis',
        'Martin Claret',
        '9788508040834',
        1882,
        'Mistério',
        'Um médico decide internar os loucos de Itaguaí e, ao tentar definir a sanidade, acaba internando a cidade inteira.',
        'https://covers.openlibrary.org/b/id/647504-L.jpg',
        112, 29.90, null, date '2024-06-10', 20
    ),
    (
        'Antologia Poética',
        'Carlos Drummond de Andrade',
        'Companhia das Letras',
        '9788522003655',
        1962,
        'Literatura',
        'Reunião de poemas que atravessam o cotidiano, a política e a memória de Itabira — do meio do caminho até a máquina do mundo.',
        'https://covers.openlibrary.org/b/id/8244422-L.jpg',
        328, 59.90, null, date '2025-02-28', 8
    )
) as v(
    titulo, autor, editora, isbn, ano_publicacao, categoria,
    descricao, capa_url, paginas, preco, preco_prevenda,
    data_lancamento, quantidade_total
)
where not exists (
    select 1 from public.livros l where l.titulo = v.titulo
);

-- =========================================================
-- CONFERÊNCIA
-- =========================================================

select
    (select count(*) from public.categorias)    as categorias,
    (select count(*) from public.configuracoes) as configuracoes,
    (select count(*) from public.livros)        as livros,
    (select count(*) from public.livros
      where data_lancamento > current_date)     as em_prevenda,
    (select count(*) from public.livros
      where categoria_id is null)               as sem_categoria,
    (select count(*) from public.livros
      where preco is null)                      as sem_preco;
