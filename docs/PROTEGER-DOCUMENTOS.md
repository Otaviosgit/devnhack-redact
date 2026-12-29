# Proteger documentos e pacotes

O leitor local `public/core/document-privacy.js` complementa a triagem de documentos. Ele recebe os bytes completos e identifica a família pelos bytes. Uma extensão divergente bloqueia a gravação. Só oferece remoção dos campos que pode reexaminar no formato reconhecido. A ficha informa a presença de dados privados sem reproduzir autores, datas, comentários, caminhos ou valores de propriedades.

## O que pode sair da cópia

| Formato | Remoção seletiva | O que exige revisão no editor original |
| --- | --- | --- |
| ZIP | Comentário geral e, em grupo, comentários dos itens | Nomes, horários, campos extras, anotações dentro dos próprios arquivos |
| DOCX, XLSX, PPTX | Campos simples de propriedades principais e estendidas, além dos comentários do contêiner ZIP | Texto, alterações controladas, comentários da equipe, planilhas ocultas, notas, miniaturas, XML personalizado, propriedades fora do perfil e vínculos |
| PDF simples | Autor, título, assunto, palavras-chave, programa de origem, gerador e datas no dicionário de informações | Texto de páginas, imagens, identificadores, propriedades personalizadas e valores repetidos em outros objetos |

A remoção de um comentário de ZIP não apaga conversas do Word. O número da revisão também não é o histórico das alterações. Ao compartilhar uma cópia, procure trechos excluídos, nomes nas páginas, notas do apresentador e células ocultas no editor de confiança. Não habilite macros para concluir essa conferência.

## Como o leitor decide

- **Lido** indica uma estrutura encontrada no arquivo. **Declarado** indica um campo cujo valor foi informado por um programa ou uma pessoa. A autoria não é autenticada.
- **Indício** vem de um nome de componente ou de uma marcação, por exemplo uma referência a script, macro, objeto incorporado, conteúdo oculto, assinatura ou versão anterior. Pode haver coincidências. O leitor não abre destinos, não monta mídias e não executa scripts, macros, fórmulas ou anexos.
- **Não confirmado** abrange erros de integridade, recursos incompatíveis e limites de leitura. Uma indicação positiva continua visível mesmo se o restante não puder ser examinado. A ausência de um sinal não garante segurança nem anonimato.

## Limites e método

Os arquivos têm até 32 MiB. Os limites menores abaixo valem para o gravador e sua inspeção ampliada. Outros leitores da ferramenta podem apresentar resultados parciais.

- O leitor valida um diretório ZIP de até 2 MiB, até 512 entradas, 4 MiB expandidos por entrada, 24 MiB somados e até 150 vezes o tamanho comprimido, com tolerância para até 64 KiB. Exige registros locais e centrais coerentes, sem sobreposições, prefixos ou lacunas. Verifica os tamanhos e CRC-32 de cada item. Só aceita armazenamento direto ou DEFLATE bruto, processado em blocos com [Compression Streams](https://compression.spec.whatwg.org/). Não extrai pastas no disco. Volumes múltiplos, ZIP64, criptografia, caminhos ambíguos, recursos adicionais não reconhecidos e pacotes especiais podem impedir a cópia. Os registros de comentários seguem os itens 4.3.12 e 4.3.16 da [especificação ZIP da PKWARE](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT).
- No Office, o perfil aceita pacotes com as partes convencionais, relacionamentos e tipos de conteúdo da [ECMA-376, partes 1 e 2](https://ecma-international.org/publications-and-standards/standards/ecma-376/). Examina nomes das partes, marcações e relacionamentos. O leitor XML restrito das partes estruturais aceita UTF-8, limita cada parte a 1 MiB, o conjunto a 6 MiB, a profundidade a 64 e a contagem a 30 mil elementos por parte. Não carrega DTD. Só recorta elementos simples reconhecidos pelo espaço de nomes na posição esperada. O leitor não aceita nem rejeita mudanças editoriais por conta própria. A [documentação da Microsoft sobre revisões](https://learn.microsoft.com/en-us/office/open-xml/word/how-to-accept-all-revisions-in-a-word-processing-document) mostra por que essas alterações podem mudar o texto. Referências externas são sinalizadas. A base dos hiperlinks é mantida para preservar destinos relativos.
- O PDF tem limite de 8 MiB para a cópia, até 10 mil posições no índice, 150 mil elementos lidos e profundidade 32. O perfil exige PDF 1.0–1.7, índice clássico único sem lacunas, objetos de geração zero, tamanhos diretos de fluxos, catálogo e raiz de páginas reconhecidos, e dicionário de informações exclusivo. Substitui a chave e o valor selecionados por espaços no mesmo intervalo, sem deslocar outros objetos. A estrutura está descrita nas referências de [sintaxe](https://pdf-issues.pdfa.org/32000-2-2020/clause07.html) e [metadados de PDF](https://pdf-issues.pdfa.org/32000-2-2020/clause14.html). Assinatura, XMP, anexos, ações, formulários, anotações, índices compactados, criptografia e sinais de [edições incrementais](https://pdfa.org/challenges-in-the-forensic-analysis-of-pdf-files/) bloqueiam a gravação. Para documentos maiores, apenas os primeiros 8 MiB entram nessa busca de sinais.

## Conferência independente

A função `documentPrivacy(bytes, extension, remove = null)` é serializável para o Worker. Sem seleção devolve a ficha anterior. Para gravar, exige uma lista sem repetições de códigos `clean.*` oferecidos como removíveis. Retorna a ficha anterior acompanhada de `output`, `ext` e `mime`. O original não é alterado. Antes de liberar a saída, o leitor reabre os bytes, exige o mesmo formato, a ausência dos códigos escolhidos e a manutenção das demais evidências. Compara o conteúdo de cada item, os comentários mantidos e os dados comprimidos das partes intactas. Partes XML modificadas são armazenadas sem compressão, por isso a cópia pode crescer.

Execute `node --test tests/document-privacy.test.mjs`. As amostras são sintéticas. Um segundo leitor de teste usa o diretório e a biblioteca zlib para conferir os bytes de cada parte. Os testes de PDF comparam todos os bytes fora das propriedades. Há casos de truncamento, tamanho falso, duplicidade, assinatura, referências compartilhadas e falha de validação. Essa conferência cobre a estrutura tratada e a preservação dos fluxos. Não comprova equivalência visual, conformidade integral com cada norma, validade de assinaturas, ausência de conteúdo oculto ou funcionamento em todas as versões de leitores comerciais.

Com o servidor local do projeto ativo, execute `node --test tests/privacy-flow-doc.test.mjs`. O teste usa a porta de `REDACT_PORT` ou 4187. No Chromium, ele carrega a interface, bloqueia a rede e percorre os fluxos de proteção e verificação de PDF e dos [formatos de texto estruturado](RESIDUOS.md). Confere a seleção, a confirmação obrigatória, o download e os bytes da cópia. Depois procura cada evidência na ficha do original e da cópia.
