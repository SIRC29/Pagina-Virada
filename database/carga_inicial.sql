-- =========================================================
-- PÁGINA VIRADA
-- CARGA INICIAL DO ACERVO
-- =========================================================
--
-- Pode ser executado mais de uma vez: cada bloco só insere o que ainda não
-- existe, então rodar de novo não duplica nada.
--
-- As categorias e as configurações já foram criadas junto com o schema —
-- os dois primeiros blocos só entram em ação se o banco for recriado do
-- zero, e nunca alteram o que já está lá.
--
-- As capas e os ISBN vieram da Open Library, pela mesma consulta que a tela
-- de importação usa. Os ISBN nem sempre são da edição brasileira; os
-- títulos importados pela tela vêm com o dado correto.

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
    quantidade_total,
    quantidade_disponivel,
    lancamento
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
    v.quantidade_total,
    v.quantidade_disponivel,
    v.lancamento
from (values
    (
        'Dom Casmurro',
        'Machado de Assis',
        'Penguin-Companhia',
        '9788538003656',
        1899,
        'Literatura',
        'Bentinho revisita a juventude e o casamento com Capitu, entre lembranças e desconfianças.',
        'https://covers.openlibrary.org/b/id/647501-L.jpg',
        5, 3, false
    ),
    (
        'Memórias Póstumas de Brás Cubas',
        'Machado de Assis',
        'Penguin-Companhia',
        '9798646440052',
        1881,
        'Literatura',
        'Um defunto autor narra a própria vida com ironia, sem pressa e sem compromisso com a vaidade.',
        'https://covers.openlibrary.org/b/id/123152-L.jpg',
        4, 0, false
    ),
    (
        'Capitães da Areia',
        'Jorge Amado',
        'Companhia das Letras',
        '9788535911695',
        1937,
        'Romance',
        'Um grupo de meninos vive nas ruas e nos areais de Salvador, entre amizade e sobrevivência.',
        'https://covers.openlibrary.org/b/id/13618178-L.jpg',
        6, 6, false
    ),
    (
        'A Hora da Estrela',
        'Clarice Lispector',
        'Rocco',
        '9780586086926',
        1977,
        'Ficção',
        'A história de Macabéa, moça nordestina no Rio de Janeiro, contada por um narrador inquieto.',
        'https://covers.openlibrary.org/b/id/650866-L.jpg',
        3, 1, false
    ),
    (
        'Vidas Secas',
        'Graciliano Ramos',
        'Record',
        '9783518371671',
        1938,
        'Literatura',
        'Fabiano e sua família atravessam a seca do sertão em busca de um lugar onde ficar.',
        'https://covers.openlibrary.org/b/id/12369687-L.jpg',
        4, 2, false
    ),
    (
        'Grande Sertão: Veredas',
        'João Guimarães Rosa',
        'Companhia das Letras',
        '9788520918852',
        1956,
        'Literatura',
        'Riobaldo narra sua travessia pelo sertão, as guerras de jagunços e o pacto que o assombra.',
        'https://covers.openlibrary.org/b/id/13909068-L.jpg',
        2, 1, false
    ),
    (
        'Torto Arado',
        'Itamar Vieira Junior',
        'Todavia',
        '9786580309313',
        2019,
        'Romance',
        'Duas irmãs crescem numa comunidade de trabalhadores da terra, entre silêncio e herança.',
        'https://covers.openlibrary.org/b/id/12369648-L.jpg',
        8, 8, true
    ),
    (
        'O Alienista',
        'Machado de Assis',
        'Martin Claret',
        '9788508040834',
        1882,
        'Mistério',
        'Um médico decide internar os loucos de Itaguaí e acaba redefinindo o que é a sanidade.',
        'https://covers.openlibrary.org/b/id/647504-L.jpg',
        5, 4, false
    ),
    (
        'Antologia Poética',
        'Carlos Drummond de Andrade',
        'Companhia das Letras',
        '9788522003655',
        1962,
        'Literatura',
        'Reunião de poemas que atravessam o cotidiano, a política e a memória de Itabira.',
        'https://covers.openlibrary.org/b/id/8244422-L.jpg',
        3, 2, false
    )
) as v(
    titulo, autor, editora, isbn, ano_publicacao, categoria,
    descricao, capa_url, quantidade_total, quantidade_disponivel, lancamento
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
    (select count(*) from public.livros where categoria_id is null) as sem_categoria;
