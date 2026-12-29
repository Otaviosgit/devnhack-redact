# Ficha estática de documentos e contêineres

O leitor local em `public/core/document-fields.js` identifica pelos bytes. Usa no máximo os primeiros 4 MiB e os últimos 2 MiB recebidos pelo worker. Não executa conteúdo, acessa links ou grava itens internos. A tarefa pode ser encerrada pelo controlador do worker. Implementação própria, sem dependências adicionais.

| Família | O que a ficha lê | Limites |
| --- | --- | --- |
| PDF | Versão, sinais de ações, anexos, formulários e proteção. Dicionário Info simples referenciado, propriedades de autoria, criação, alteração e software. Pacote XMP explícito. | Busca estrutural limitada. Não reconstrói a tabela de referências, histórico, objetos compactados ou assinaturas. Não renderiza páginas. Os marcadores podem ser ambíguos. Com proteção ou truncamento a leitura de propriedades fica incompleta. XMP precisa de fluxo XML simples sem filtro, tamanho direto e até 128 KiB. |
| ZIP | Contagem, tamanhos declarados, sinais de expansão, proteção e arquivos aninhados. Inferência de APK e JAR por entradas do índice. | Diretório central de um só volume, até 2 MiB, 2.048 entradas e nomes UTF-8 de até 1.024 bytes. Sem ZIP64 ou recursão. O índice pode divergir do conteúdo. |
| Office | Família Word, Excel ou PowerPoint inferida pelo índice. Tipos de conteúdo, propriedades centrais e de aplicativo, indicadores de macros, objetos, conexões e contagem de relacionamentos externos explícitos. | Apenas OOXML em caminhos convencionais. A família e o suporte a macros são inferidos, não comprovam a presença ou ausência de código. Não lê antigos formatos binários, documentos internos, fórmulas, macros, objetos ou valores personalizados. |
| RAR, 7z, TAR e gzip | Versão e sinais de proteção quando reconhecíveis, tamanho do próximo cabeçalho no 7z, soma do primeiro cabeçalho ustar, data e indicadores de nome ou comentário no gzip. | Cabeçalhos iniciais. CRC nas estruturas iniciais reconhecidas de RAR e 7z. Sem listar, decifrar ou validar o restante. |

## Limites da leitura XML

Só inspeciona partes de pacotes Office completos de até 4 MiB com cabeçalhos locais consistentes. Aceita armazenamento simples e Deflate bruto quando o navegador oferece `DecompressionStream` compatível. Confere os tamanhos e o CRC32 da parte antes de interpretar o XML. O CRC detecta inconsistências acidentais, sem comprovar origem. Limites de 128 KiB por parte, expansão de até 100 vezes, orçamento combinado de 512 KiB somando o maior entre tamanho comprimido e expandido de cada parte e até 24 partes de relacionamentos. Partes recusadas aparecem como lacunas.

O subconjunto XML reconhece nomes locais. Não valida esquemas ou autenticidade de namespaces, não carrega recursos externos e recusa DTD e estruturas complexas. As contagens de vínculos são sinais parciais. A ficha não devolve endereços, caminhos, nomes de entradas nem títulos brutos. Marca como privados os campos declarados de autoria, organização, software e datas. Datas ficam como declaradas, sem inferir fuso ou validar sua autenticidade. A ausência de um campo na amostra não exclui sua presença em outro local.

## Validação

Execute `node --test tests/document-fields.test.mjs`. Todos os arquivos são montados em memória com dados fictícios. A suíte verifica campos conhecidos, omissões, limites, leituras parciais, proteção, divergências de tamanho, CRC, relacionamentos e falhas de estrutura. Não é um corpus de compatibilidade com todas as versões desses formatos.
