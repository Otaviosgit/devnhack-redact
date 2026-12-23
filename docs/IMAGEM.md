# Imagem e conferência da cópia

O núcleo funciona no navegador com módulos ES e APIs nativas. Usa Canvas 2D, ImageBitmap, CompressionStream e DecompressionStream. Não precisa de pacotes em tempo de execução. A interface de revisão também usa Blob, TextDecoder e, ao clicar em Copiar, a API de área de transferência.

## Entrada e privacidade

| Critério | Comportamento |
| --- | --- |
| Conteúdo | Detecta PNG, JPEG ou WebP estático pelos bytes. Recusa animações APNG e WebP, GIF, SVG, JPEG de várias imagens e formatos incompatíveis. |
| Tamanho | Até 40 MiB por arquivo, 8.192 px por lado e 12.582.912 pixels. As dimensões são conferidas antes de chamar o decodificador e depois da abertura. |
| Estrutura | Confere comprimentos e ordem dos principais blocos, fim dos contêineres e limites de leitura. Confere CRC, filtros e comprimento das linhas descomprimidas do PNG, inclusive Adam7. |
| Orientação | Lê a orientação no primeiro diretório TIFF do EXIF. Remove esse bloco antes de decodificar e aplica uma das oito transformações no canvas. Quando o diretório está incompleto, avisa para conferir a orientação. |
| Transparência | Compõe a imagem sobre branco na abertura. Pixels invisíveis perdem seu RGB de origem, e pixels parcialmente transparentes mantêm a aparência sobre branco. |
| Inspetor | Indica a presença de grupos como EXIF, XMP, comentários, perfis ICC e blocos auxiliares. Quando identificados no diretório principal, indica campos de autoria, localização, data, equipamento e referência a possível miniatura. Nenhum valor pessoal entra nos rótulos. |

O inspetor não extrai a árvore completa de subdiretórios EXIF, campos privados de fabricante ou conteúdo de cada pacote XML. O navegador interpreta os fluxos de imagem e os perfis de cor compatíveis. Uma imagem parcialmente corrompida pode ser aceita por um decodificador tolerante. Revise cores, orientação e aparência antes de compartilhar.

## Contrato do módulo

Importe as funções de `public/core/image.js`. A origem e as coordenadas representam a imagem já orientada em pixels, independentemente do zoom da interface. A origem das coordenadas é o canto superior esquerdo. Os retângulos incluem a borda inicial e excluem a final.

| Chamada | Resultado |
| --- | --- |
| `await openImage(blob)` | Objeto com `canvas`, `width`, `height`, `format`, `metadata` e `warnings`. Cada campo de metadados contém `label` e `detail`. |
| `renderImage(canvas, edits)` | Novo canvas opaco, com recorte, anotações e tarjas, nessa ordem. A origem permanece intacta. |
| `drawMask(ctx, mask)` | Pinta a tarja opaca e a textura escolhida. |
| `drawNote(ctx, note)` | Desenha uma anotação e devolve os limites dela em pixels. |
| `await exportImage(canvas, edits)` | Objeto com `blob`, `width`, `height` e `checks`. Só retorna se a verificação completa tiver passado. |
| `await verifyImage(blob, edits)` | Lê a cópia com o recorte esperado e devolve as verificações concluídas. Rejeita em caso de divergência. |

- `edits.crop` contém `x, y, w, h` inteiros. É obrigatório em `verifyImage` para fornecer dimensões esperadas independentes do arquivo. Na renderização ou exportação, omitir esse campo seleciona toda a origem.
- `edits.masks` contém até 500 retângulos confirmados com `x, y, w, h, style`. O arredondamento expande para fora. Os estilos aceitos são `solid`, `matrix`, `glitch`, `terminal` e `devnhack`. A última tarja prevalece nas sobreposições. Trechos fora do recorte são descartados.
- `edits.notes` contém até 200 objetos com `x, y, text, size`. O tamanho padrão é 24 px, de 10 a 200 px. O limite de texto é 160 unidades UTF-16. As anotações ficam abaixo das tarjas.
- `public/ui/review.js` recebe os dados de uma edição e monta o diálogo. Ele exibe a imagem decodificada da cópia ou o conteúdo UTF-8 relido do TXT. Mantém as ações bloqueadas até a confirmação humana e não libera TXT com segredo reconhecido ainda exposto, inclusive quando há cobertura manual parcial. O lote recebe apenas o Blob verificado e a extensão.

## Como a cópia é verificada

1. A composição aplica uma base opaca antes das texturas. As decorações são matrizes fixas de pixels. Nenhum valor do conteúdo oculto define os desenhos.
2. O codificador em `public/core/png.js` gera linhas de RGB com 8 bits por componente e filtro zero. O PNG tem assinatura e somente os blocos IHDR, IDAT e IEND. Blocos da origem nunca são enviados ao codificador.
3. O leitor reabre os bytes, confere o perfil, as dimensões, os CRCs e o fim do arquivo. Lê o fluxo comprimido linha por linha, limita o tamanho e testa também a decodificação pelo navegador.
4. O verificador calcula, por coordenada e ordem de sobreposição, qual cor deveria aparecer em cada pixel coberto. Ele confere os bytes RGB da cópia sem depender da prévia da interface. Durante a exportação também compara todos os pixels com a composição final.
5. Uma falha obrigatória impede a entrega. Sugestões pendentes, áreas sem proteção e a ausência de OCR exigem revisão. O diálogo revoga a URL temporária ao fechar e descarta resultados de sessões anteriores.

O leitor independente aceita apenas o perfil de saída do Redact. Sem a composição original de referência, `verifyImage` não pode atribuir a autoria do arquivo nem garantir que um pixel fora das tarjas permaneceu igual após outra codificação válida. Os CRCs detectam erros de integridade e não provam autenticidade. A igualdade byte a byte foi avaliada no mesmo navegador e versão. Encoders de outras versões podem comprimir os mesmos pixels de maneiras diferentes.

Dimensões finais, regiões visíveis, anotações, contexto e esteganografia podem revelar informações. A remoção de metadados não garante anonimato. O sistema operacional, a área de transferência e plataformas de terceiros podem guardar ou recodificar cópias depois de recebê-las. A verificação se refere aos bytes gerados localmente.

## Testes reproduzíveis

Na pasta `devnhack-redact/`, com Node.js 24, Playwright e Chromium disponíveis, execute `node server.mjs`. Em outro terminal, rode `node --test tests/image*.test.mjs`. Os testes usam o servidor em loopback e passam o contexto do navegador para o modo offline após carregar os módulos e as fontes. As imagens e os textos são fictícios. O teste do diálogo simula downloads e área de transferência.

- `tests/image.test.mjs` cobre igualdade e contraprova, reabertura, transparência, oito orientações EXIF, três formatos, sobreposição de estilos, limites fracionários, bordas, recorte, anotação, detecção de adulteração com CRC recalculado, dados após IEND, animações e entradas inválidas.
- `tests/image-review.test.mjs` cobre confirmação, zoom por teclado, descarte da URL, cópia de texto, tratamento literal de marcação, bloqueio de segredos ignorados ou parcialmente expostos, cancelamento e reabertura, alertas e inclusão em lote em largura de celular.
