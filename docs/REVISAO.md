# DevnHack Redact · guia de revisão

O editor abre com uma captura fictícia. Use-a para testar o fluxo de proteção e exportação sem expor dados pessoais. Para uma visão geral, consulte o [README](../README.md).

## Abrir a aplicação

**Para experimentar agora**, abra [Redact.html](../Redact.html) com duplo clique no Chrome. A versão portátil contém código, marca, fontes e licenças. Funciona desde a primeira abertura sem rede, servidor ou instalação. O arquivo não contém trabalhos do usuário.

**Para desenvolver**, abra o PowerShell na pasta `devnhack-redact/` com Node.js 24 disponível e execute o comando abaixo.

```powershell
node server.mjs
```

Abra [o editor local](http://127.0.0.1:4187/). Use Ctrl+C no terminal do servidor para encerrar. O processo só escuta em 127.0.0.1. Um telefone físico não acessa esse endereço do computador. O servidor só fornece recursos da lista da aplicação e uma página vazia de testes. Não recebe arquivos.

- Na primeira visita ao servidor, espere a indicação **Disponível offline** em **100% local**. O navegador pode apagar o cache conforme a política de armazenamento. A versão portátil independe dele.
- O código de referência está em `public/`. Após alterar um módulo, recarregue a página para ativar a versão nova do cache. Se a versão antiga continuar aberta, feche a aba e abra novamente. Use somente dados fictícios durante o desenvolvimento.
- Para atualizar a cópia portátil, rode `node portable.mjs`. O gerador recria `Redact.html` com o conteúdo da pasta pública, as licenças e uma política de segurança que bloqueia conexões. Execute `node portable.mjs --check` para comparar a distribuição, byte a byte, com o resultado esperado sem gravar arquivos. A lista de distribuição fica em `resources.mjs`. O empacotador aceita os imports nomeados estáticos usados pelo projeto.
- A aplicação e o servidor não exigem npm. Os testes visuais e de integração precisam do Playwright e de um Chromium local.

[Prévia do editor](editor.png) · [Tela de celular emulada](celular.png) · [Conferência do PNG](verificacao.png)

## Roteiro de conferência

1. Em **Imagem**, observe a linha de inspeção sobre o exemplo fictício. O movimento termina sozinho e respeita a opção de movimento reduzido. Há duas áreas protegidas e um IP pendente. Em **Metadados**, confira a existência de texto e data incorporados, sem revelar valores.
2. Volte a **Conteúdo**, use **Detectar com OCR** e localize o IP pelo nome da linha. Ajuste a sugestão pelos cantos ou pelo lápis e confirme em **Proteger**. A ação **Proteger tudo** confirma as pendências do recorte.
3. Desenhe outra tarja sobre o nome fictício. Escolha entre Sólido, Matrix, Glitch, Terminal e DevnHack. O estilo muda a seleção e as próximas tarjas. **Aplicar a todas** altera as tarjas confirmadas do recorte. Use a mão para mover a imagem ampliada, o recorte para escolher a área final e a ferramenta T para inserir uma anotação. Anotações são visíveis.
4. Em **Verificar e exportar**, confira a imagem reaberta a partir do PNG, os resultados automáticos, eventuais alertas e a orientação de revisão. Toque na prévia para ver em tamanho real. Marque a confirmação humana para habilitar **Baixar PNG** ou **Copiar**. Uma verificação obrigatória que falhe bloqueia a saída.
5. Em **Texto e código**, use o exemplo de log. O mesmo e-mail vira o mesmo identificador dentro do trabalho. Selecione outro trecho no original e use **Proteger seleção**. A lista permite localizar e remover substituições. Um segredo reconhecido que continue exposto impede a exportação. Revise os demais alertas na cópia relida.
6. Em **Lote**, escolha mais de um arquivo. Abra **Revisar** em cada linha, confirme as proteções e use **Verificar** e **Adicionar ao lote**. O ZIP fica disponível depois da aprovação individual de todos os itens. Uma edição posterior invalida a aprovação daquele membro. Os nomes são neutros, a numeração de substituições recomeça em cada arquivo e o ZIP não tem senha.
7. Use a lixeira **Limpar sessão** e confirme. A imagem, o texto, a fila, os históricos e os resultados são descartados em conjunto. A ação não apaga downloads ou itens que já estejam na área de transferência do sistema.

Arrastar, colar e escolher arquivos funcionam no editor. V seleciona, R desenha uma tarja, C recorta, T anota, H move a visão e F ajusta o zoom. Com a imagem em foco, Enter inicia ou aplica uma área, setas movem, Alt + setas redimensionam, Shift aumenta o passo e Esc cancela. Ctrl+Z desfaz, Ctrl+Shift+Z refaz e Ctrl+Enter abre a revisão. A ajuda e o teclado ficam no cabeçalho.

## Privacidade e alcance da verificação

- O processamento ocorre no navegador, sem conta, anúncios, telemetria, upload ou OCR remoto. Os controles de entrada não mandam o conteúdo para o servidor. O cache do service worker contém somente os 20 recursos definidos para a aplicação. Não se criam registros de trabalho em localStorage, sessionStorage, IndexedDB, cookies ou logs.
- Os originais ficam em memória e são visíveis para quem estiver diante do editor. O inspetor informa classes, estados e coordenadas, sem transcrever os valores encontrados. A página não interpreta HTML nem executa o código que a pessoa colar. A animação usa apenas a imagem sintética do próprio aplicativo.
- A saída de imagem é um PNG RGB opaco novo. A exportação aplica a orientação, compõe transparências sobre branco, descarta o exterior do recorte e cobre as áreas com pixels opacos antes de qualquer decoração. O padrão visual independe do conteúdo oculto. As tarjas prevalecem sobre as anotações.
- O leitor independente verifica assinatura, ordem e integridade dos blocos, término do PNG, dimensões, descompressão, decodificação e cores de cada área protegida. Na exportação também compara os pixels com a composição final. O verificador aceita o perfil gerado pelo Redact. Não autentica a autoria de um arquivo.
- A cópia textual é codificada, relida em UTF-8, comparada e analisada novamente. A interface normaliza quebras de linha para LF. Os identificadores preservam relações de repetição. Código e logs tratados devem ser revisados antes de qualquer reutilização.
- O descarte de referências não garante apagamento físico imediato da memória. Navegadores, extensões, teclado, área de transferência e sistema operacional podem ter seus próprios históricos. Prefira o download quando precisar dos bytes verificados. A área de transferência e outras plataformas podem recomprimir, reformatar ou alterar o resultado.
- Remover metadados não garante anonimato. Dimensões, pixels visíveis, esteganografia, contexto, rostos, QR codes, nomes, caminhos e detecções incompletas exigem conferência humana.

## Limites atuais

| Entrada | Alcance |
| --- | --- |
| Imagens | PNG, JPEG e WebP estáticos. Até 40 MiB, 8.192 px por lado, 12.582.912 pixels, 500 áreas e 200 anotações de até 160 unidades UTF-16. GIF, SVG, animações e formatos incompatíveis são recusados. |
| Metadados | Classificação por grupos e leitura de campos conhecidos. Não é uma leitura completa de subdiretórios EXIF, estruturas privadas de fabricantes ou XML. |
| OCR | Comparação de glifos renderizados localmente. Melhor em capturas nítidas com texto horizontal de alto contraste. A referência cobre caracteres latinos básicos, dígitos e pontuação comum. Pode omitir ou ampliar regiões, sobretudo em fotos, letras conectadas, tamanhos pequenos e rotações. Máximo de 16 mil segmentos e 300 sugestões por leitura. |
| Texto | UTF-8, até 250 mil unidades UTF-16 e 5 mil marcações. Padrões de e-mail, rede, documentos, telefones brasileiros, cartões e alguns segredos. Dados fora dos padrões exigem seleção manual. |
| Lote | Até 20 arquivos na interface e 25.165.824 pixels somados. ZIP STORE de até 256 MiB de cópias antes dos cabeçalhos. A memória disponível no dispositivo pode limitar arquivos grandes. |

As notas técnicas de [imagem e PNG](IMAGEM.md), [OCR](OCR.md) e [texto e ZIP](TEXTO.md) descrevem as APIs, as condições de recusa e os limites de cada núcleo.

## Validação executada

Ambiente local Windows, Node.js 24.22.3, Playwright 1.62.1 e Chrome 159.0.8154.113 em contextos efêmeros. Todos os arquivos, textos e cartões usados nos testes são sintéticos. Não se instalou software ou modelo na máquina. A partir de `devnhack-redact/`, com o servidor local em execução, rode em outro terminal os comandos abaixo.

```powershell
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
```

O auxiliar `tests/browser.mjs` procura o Playwright resolvível no projeto ou no runtime do Node. Usa um Chromium já disponível. Se necessário, defina `REDACT_BROWSER` com o caminho de um executável Chromium de teste. O endereço padrão é 127.0.0.1 na porta 4187. A variável `REDACT_PORT` pode definir outra porta, igual nos dois terminais.

**Os 45 testes automatizados passaram, assim como a suíte adicional de OCR.**

| Conjunto | Casos | Evidência |
| --- | ---: | --- |
| Imagem e diálogo de verificação | 11 | Dois PNGs idênticos byte a byte com diferenças apenas em EXIF, XMP, RGB invisível e pixels cobertos. Um pixel opaco alterado fora da tarja muda o resultado. Oito orientações, bordas, recorte, transparência, adulteração com CRC recalculado, conteúdo após IEND e bloqueios. |
| Editor gráfico | 6 | Mouse, teclado, eventos de colagem e arraste sintéticos, gestos de toque, ferramentas, cinco estilos, OCR revisável, download e reabertura do PNG com conferência dos pixels. |
| Texto e empacotamento | 13 | Repetições, segredos, Unicode, valores inválidos, limites, mapeamentos isolados e leitura independente do ZIP. |
| Fluxos integrados | 4 | Edição manual, código literal, rejeição de entradas, download e reabertura exata do TXT, lote misto PNG e TXT, CRC e conteúdo dos dois membros, invalidação individual e limpeza. |
| Offline e portátil | 5 | Comparação da versão portátil com as fontes e as quatro licenças, abertura de Redact.html sem carga anterior, reabertura com rede desligada, ausência de envios, cache inalterado após editar e limpar, metadados sem valores, bloqueio de rascunhos e correção de trecho manual. |
| Próximas etapas | 6 | Cinco testes de CLI e um teste do manifesto e da ação da extensão com API simulada. |

A suíte específica de OCR local conferiu as três áreas do exemplo e mais 40 áreas sintéticas. Cobriu fundos claros e escuros, textura lateral, JPEG, quatro famílias de fonte, cancelamento e isolamento. Houve zero requisições durante a leitura offline. São amostras controladas e o número de acertos não estima a precisão em documentos reais.

A interface foi exercitada em desktop e em celular emulado de 390 × 844 com eventos de toque, além de inspeção de larguras menores. Os downloads dos testes foram reais em área temporária do navegador isolado. A integração com a área de transferência foi simulada para preservar o conteúdo do sistema.

## Próximas etapas e pendências

- Validar no aparelho físico, em Safari e Firefox, com leitores de tela e com as permissões nativas de copiar imagem e texto. Ampliar a matriz de OCR, formatos de câmera e memória de dispositivos modestos.
- A [CLI experimental](../proximas/cli/README.md) lê texto UTF-8 por pipe. Por padrão só conta ocorrências. A opção explícita `--sanitizar` gera uma cópia com verificação. Imagem e OCR na CLI ainda ficam para uma etapa futura.
- A [extensão experimental](../proximas/extensao/README.md) inclui um lançador Manifest V3 e um comando de preparação local. Não solicita permissões sobre sites. A ação foi testada por simulação. A extensão não foi instalada nem exercitada em navegador real.
- As licenças originais de Archivo e IBM Plex Mono estão em `public/assets/fonts/`. Os ícones Lucide usados no editor têm o aviso em `public/assets/lucide-LICENSE.txt`. A versão portátil conserva os textos das licenças.
