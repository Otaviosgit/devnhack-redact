# Leitura local de mídia e procedência

Esta edição de desenvolvimento acrescenta `public/core/media-fields.js`. A função `mediaFields(bytes, total, extension, tail)` identifica o contêiner pelos dados, sem depender da extensão nem da declaração do navegador. A ficha recebe as extensões compatíveis para fazer a comparação. O retorno é nulo se o leitor não reconhece a estrutura ou se não tem um sinal C2PA para acrescentar à ficha de JPEG, PNG ou WebP.

## O que se pode conferir

| Entrada | Evidência examinada | Limites |
| --- | --- | --- |
| HEIC, HEIF e AVIF | Marcas de `ftyp`, diretório de itens, propriedades de dimensões, rotação e espelhamento associadas ao item principal, indícios de imagens adicionais e primeiro item EXIF acessível | Uma propriedade única sem associação é apenas inferida. Grades, miniaturas e imagens auxiliares não são renderizadas. EXIF protegido, externo, fragmentado ou fora da amostra fica sem confirmação. |
| TIFF e EXIF incorporado | Diretórios clássicos nas duas ordens de bytes, orientação, captura, fuso, modificação, dispositivo, autoria, software, GPS, referências a imagens adicionais | Sem interpretar notas do fabricante, páginas adicionais ou BigTIFF. Dimensões vêm do primeiro diretório no TIFF avulso. Localização exige os dois conjuntos de coordenadas e referências válidas. |
| MP4, MOV e M4A | Duração e criação de `mvhd`, contagem de faixas, dimensões em `tkhd`, etiquetas QuickTime e Apple de criação, equipamento, autoria e localização | Exige marca reconhecida no início. Não corrige matriz de exibição, fuso da câmera nem tempos de faixas ou fragmentos. A criação do contêiner pode diferir da captura. |
| WAV e FLAC | Canais, amostragem, duração por taxa de bytes PCM ou flutuante e por total de amostras FLAC, presença de etiquetas INFO ou Vorbis selecionadas e de capa FLAC | Não reproduz áudio, não verifica amostras, não abre capas. Omitimos a duração de WAV com taxa incompatível ou codificação sem suporte. |
| ID3 e MP3 | Quadros simples de ID3v2.3 ou v2.4, artista, software, data e referência a capa. Dois cabeçalhos compatíveis MPEG Layer III para identificar MP3 | ID3 sozinho informa apenas etiquetas. Duração estimada pela taxa dos dois primeiros quadros quando igual. A taxa pode variar depois. Sem estimativa quando já varia no início. |

No HEIF, o leitor aceita informações de itens `infe` nas versões 2 e 3 e localizações `iloc` de 0 a 2. Lê uma extensão contínua do próprio arquivo ou de `idat`, com campos de tamanho de 0, 4 ou 8 bytes. Um item com proteção impede uma conclusão geral de ausência de EXIF.

## Procedência C2PA

O leitor procura estruturas no APP11 do JPEG, em `caBX` do PNG, no bloco C2PA de RIFF, na etiqueta TIFF 52545 e na caixa UUID de manifesto de ISO BMFF. Procura o invólucro JUMBF, a descrição com o identificador de tipo e o rótulo C2PA e o cabeçalho de um bloco interno com comprimento compatível. Uma indicação truncada ou incompatível fica incompleta. Há limites para fragmentos, caixas estendidas e segmentos fora das janelas. Uma estrutura inventada também pode satisfazer estes testes.

| Código | Significado |
| --- | --- |
| `c2pa.presence` | Presença estrutural ou referência incompleta no trecho examinado. |
| `c2pa.integrity` | Sem validação do vínculo com o arquivo nem da assinatura do manifesto. |
| `c2pa.trust` | Sem avaliação de certificados, cadeia, revogação ou confiança no emissor. |

Nenhum conteúdo externo é resolvido. A falta de indicação pode resultar de uma conversão, do fim da amostra ou de uma estrutura não suportada. Presença e ausência não provam autenticidade, autoria, edição ou geração por IA.

## Privacidade e orçamento de leitura

A implementação é própria e não acrescenta biblioteca, serviço, conta, chave ou licença de terceiros. O leitor não executa, decodifica, modifica nem baixa mídia. Não entrega texto livre, nomes de pessoas, números de série, URLs, coordenadas, capas nem miniaturas. Para esses grupos, relata apenas presença ou referência incompleta. Datas e fusos válidos são marcados com `private: true` e devem permanecer ocultos por padrão. Campos declarados são dados preenchidos pelo produtor do arquivo e podem estar errados. Valores inferidos são aproximações.

A função síncrona admite até 4 MiB do início e, se fornecidos, até 2 MiB do fim. Salta blocos por offsets validados, sem alocar o tamanho declarado do arquivo. A travessia tem orçamento de 8.192 passos, 256 KiB acumulados nas leituras de campos, até 2.048 entradas por diretório TIFF ou tabela de itens, 64 extensões por item e 512 chaves ou comentários por tabela de mídia. Um bloco inconsistente ou fora das janelas interrompe a parte afetada e limita o resultado. O cancelamento da tarefa depende do encerramento do Worker pelo chamador. Estes limites descrevem o leitor de mídia, sem abranger os outros componentes da análise.

## Verificação reproduzível

Execute `node --test tests/media-fields.test.mjs`. Os 11 testes usam apenas bytes sintéticos em memória. Incluem EXIF em arquivo e em `idat`, criptografia declarada, localizações inválidas, datas inconsistentes, acesso à cauda com tamanho lógico acima de 4 GiB, falsos marcadores, blocos truncados, caixas em excesso, privacidade e presença estrutural C2PA. Não houve avaliação de um acervo real, de aparelhos físicos ou de assinaturas reais.

Medida local desta revisão com Node 24 e `gzipSync` padrão, isoladamente, de 27.997 bytes de fonte e 10.023 bytes comprimidos. A medida não inclui o Worker, a interface ou os demais recursos da distribuição.
