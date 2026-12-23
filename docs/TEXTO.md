# Texto, código, logs e ZIP

Os módulos funcionam localmente, sem bibliotecas externas, rede ou armazenamento próprio. Trate as sugestões como pistas para revisão. Os padrões podem confundir dados e deixar ocorrências de fora.

## Integração do editor

`public/core/text.js` exporta funções síncronas. Os limites de cada trecho seguem as posições UTF-16 do `textarea`. O início é inclusivo e o fim é exclusivo.

1. Passe o texto original a `detectText(text)`. Cada ocorrência traz apenas `start`, `end`, `type` e `label`. A lista vem em ordem de leitura e sem sobreposição. Quando um segredo contém outro dado, a sugestão cobre a união dos dois.
2. Mantenha apenas os intervalos escolhidos e acrescente os manuais. `sanitizeText(text, ranges)` devolve uma nova cadeia, preservando os caracteres fora dos intervalos. Um intervalo sem `type` recebe `MANUAL`. Se o original mudar, recalcule as posições.
3. Releia a cópia e passe o resultado a `verifyText(output)`. A função procura ocorrências restantes sem consultar o original e devolve o mesmo formato de lista. Exiba os alertas antes de liberar a cópia. Uma lista vazia indica somente que esses padrões não encontraram mais nada.

Os rótulos disponíveis estão em `labels`. Cada tipo recebe uma sequência própria em ordem de leitura. Dois valores exatamente iguais e do mesmo tipo usam o mesmo identificador, como `[IP_01]`. O módulo reserva os identificadores já presentes no original. As tabelas de substituição só existem durante a chamada. Cada arquivo começa uma sequência nova. O resultado preserva a informação de que certos valores se repetem, o que também pode permitir inferências.

Os limites são 250.000 unidades UTF-16 (`textLimit`) e 5.000 marcações (`rangeLimit`) por entrada. A releitura permite até 350.000 unidades para acomodar substituições mais compridas. A detecção interrompe a análise com erro se houver mais de 25.000 candidatos antes da união. Comprimento excessivo, caractere nulo, substituto Unicode isolado e intervalos inválidos ou sobrepostos geram erros. Nenhuma dessas falhas trunca a saída silenciosamente.

## Cobertura e limites

| Tipo | O que procurar e revisar |
| --- | --- |
| EMAIL | Endereços comuns com domínio pontuado, incluindo letras acentuadas, apóstrofos internos e aliases com sinal de mais. |
| IP e MAC | IPv4, IPv6, alguns identificadores de interface e endereços físicos com dois-pontos ou hífens. Revise também nomes de máquinas e trechos de rede. |
| CPF e CNPJ | Formato numérico pontuado, números acompanhados do rótulo e sequências com dígitos verificadores válidos. |
| TELEFONE | Formatos brasileiros com DDD e código do país opcional. Telefones fixos de dez dígitos seguidos exigem contexto para reduzir confusões com horários Unix. |
| CARTAO | Sequências contínuas de 13 a 19 dígitos e agrupamentos usuais 4–4–4–4 e 4–6–5 que passam no teste de Luhn. |
| SEGREDO | Valores associados a algumas chaves de configuração, variáveis, parâmetros, cabeçalhos e flags. Também credenciais em URLs, algumas famílias de tokens e blocos PEM de chaves privadas. |
| MANUAL | Trechos definidos pela pessoa. Útil para nomes próprios, identificadores internos, caminhos de arquivos e segredos sem padrão reconhecível. |

O detector não executa código nem interpreta HTML, JSON ou a gramática de uma linguagem. Ao exibir o conteúdo, use controles de texto ou `textContent`. A cópia serve para leitura. Revise a sintaxe antes de qualquer reutilização como código. Confira especialmente segredos sem aspas com espaços ou pontuação, conteúdo codificado, formatos internacionais, campos fragmentados e erros de OCR. Aspas sem fechamento e chaves privadas truncadas podem estender a sugestão até o fim do texto. O gerenciamento de memória do navegador impede garantir eliminação física imediata de todos os bytes.

## Empacotamento

`public/core/batch.js` exporta `zipOutputs(entries)`. Cada entrada deve conter o `blob` da cópia já verificada e uma `extension` igual a `txt` ou `png`. A função assíncrona devolve um Blob ZIP com nomes sequenciais neutros, como `protegida-01.png` e `protegida-02.txt`. O limite do empacotador é de 50 membros (`batchLimit`) e 256 MiB somados (`batchBytes`) antes dos cabeçalhos.

O ZIP usa STORE, CRC-32 calculado em partes e data fixa de 1º de janeiro de 1980. Não leva nomes de origem, diretórios, comentários ou campos extras. O ZIP não tem senha. O CRC detecta erros de leitura e não autentica o conteúdo. Cabe à integração entregar apenas saídas aprovadas. O empacotador não inspeciona nem sanitiza os arquivos recebidos.

## Testes sintéticos

Na pasta do projeto, com Node.js 24, execute `node --test tests/text*.mjs`. Os testes cobrem substituições repetidas, revisão parcial, Unicode, dados de rede, documentos, credenciais fictícias, parâmetros em URLs, limites, entradas inválidas, isolamento entre arquivos, leitura do diretório e dos membros do ZIP e conferência independente de CRC-32. O arquivo ZIP também foi reaberto em memória com `zipfile` do Python em uma conferência local separada.
