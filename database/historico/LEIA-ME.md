# Histórico de migrações

Estes arquivos foram o passo a passo de como o banco evoluiu, de um modelo
de empréstimo de biblioteca para um de pré-venda de livraria. Eles servem
como registro do trabalho.

**Não use para instalar.** Eles assumem tabelas já existentes e aplicam
`ALTER TABLE`. Para montar o banco do zero, rode apenas
`../instalacao_completa.sql`, que já nasce com o modelo final.

Ordem em que foram aplicados no projeto original:

1. `migracao_prevenda.sql` — converteu empréstimo em venda
2. `politicas_complementares.sql` — `tem_papel()` e policies de livreiro
3. `carga_inicial.sql` — acervo de demonstração
4. `avatares.sql` — balde de fotos de perfil
5. `painel_e_pagamento.sql` — pagamento, balde de capas e índice do painel
