# Leitura local de capturas

Em **public/core/ocr.js**, `runOCR(canvas, { signal, onProgress })` lê um canvas opaco e já orientado. O progresso vai de 0 a 1. A promessa devolve sugestões com `{ x, y, w, h, type, label }` em pixels do canvas recebido. A origem fica no canto superior esquerdo. O cancelamento via `AbortSignal` rejeita a operação com `AbortError`.

## Como funciona

O navegador desenha glifos de referência em memória com as fontes da aplicação e fontes disponíveis no sistema. O leitor normaliza o contraste em blocos, procura linhas de texto horizontal e separa os caracteres com dois limiares de intensidade. A comparação usa forma, posição na linha e distribuição da tinta. Em trechos numéricos também testa confusões comuns entre letras e algarismos.

O detector de texto da aplicação analisa as linhas reconhecidas. Cada ocorrência volta às suas coordenadas originais com uma margem. O resultado contém somente posições, categorias e rótulos. A única tabela mantida no módulo entre leituras é a de glifos de referência, gerada sem usar a captura. As fontes da aplicação acompanham o produto e suas licenças estão em `public/assets/fonts/`. Não há modelo a baixar, serviço externo ou registro do texto lido.

## Revisão necessária

O melhor cenário é uma captura nítida, com texto horizontal de alto contraste em um fundo uniforme. Nos testes, fontes de terminal entre 16 e 28 px funcionaram bem. O resultado pode variar conforme o navegador e as fontes instaladas.

- O leitor pode deixar de identificar informações, sugerir uma área curta demais, incluir trechos vizinhos ou confundir categorias. Inspecione todas as bordas, corrija os limites e acrescente tarjas manuais.
- Fotografias, letras conectadas, texto rotacionado, sobreposição, compressão intensa, fontes muito pequenas e fundos com textura prejudicam a leitura. Os glifos de referência cobrem o alfabeto latino básico, números e pontuação comum.
- Rostos, nomes sem contexto, códigos QR e outros indícios visuais dependem de revisão humana. Uma busca sem resultados não descarta a presença de dados sensíveis.
- Limite de 8.192 pixels por lado e 12.582.912 pixels por imagem. O leitor usa faixas de 7 a 80 pixels de altura para procurar linhas. A operação é interrompida acima de 16.000 segmentos de caracteres ou 300 sugestões. Uma interrupção não entrega resultados parciais.

## Reprodução

Com o servidor local do projeto em execução e o ambiente Playwright configurado, rode `node tests/ocr.mjs` a partir de `devnhack-redact/`. O teste usa um navegador isolado e bloqueia a rede depois de carregar o código e as fontes locais.

A suíte confere as três categorias e coordenadas do cartão fictício do editor, depois 36 áreas em imagens sintéticas de alto contraste com Plex, Arial, Consolas e monospace em fundos claro e escuro, incluindo uma recompressão JPEG. Mais quatro ocorrências são verificadas em um painel com textura lateral. A suíte também verifica progresso, ausência de requisições durante a leitura, cancelamento, limite dimensional, preservação dos pixels de entrada, campos retornados e isolamento entre leituras. Esses casos reproduzíveis não medem a precisão em documentos reais.
