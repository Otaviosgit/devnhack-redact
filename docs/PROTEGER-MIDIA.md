# Proteção de áudio e vídeo

## Como conferir uma cópia

1. Em **Proteger arquivo**, escolha Áudios ou Vídeos. Arraste o arquivo ou use o seletor. A análise começa com a escolha.
2. Confira os campos privados usando **Mostrar valor**. Evite revelar um valor em uma tela compartilhada. Uma marcação indica que o campo sairá da cópia.
3. Desmarque o que deseja manter, inclusive créditos ou datas necessários. **Remover todos** seleciona os campos removíveis. Etiquetas repetidas do mesmo tipo são tratadas juntas.
4. Abra **Conferir a cópia** na barra do arquivo e confira a coluna da cópia. Depois de revisar o que permanece, confirme para baixar. Guarde o original separadamente.
5. Em **Verificar arquivo**, selecione o original e a cópia para comparar as fichas. O relatório TXT leva códigos, rótulos, estados e alertas dos campos escolhidos. Até a presença de um campo pode ser sensível.

Autor, coordenadas, programas e horários vêm de declarações contidas no arquivo. Podem estar errados. Uma área reservada preenchida é um indício que merece revisão. Seus bytes podem ter finalidade técnica. Nenhuma dessas observações comprova intenção maliciosa ou identidade.

## O que a cópia altera

| Contêiner | Operação disponível | O que permanece ou impede a operação |
| --- | --- | --- |
| MP3 | Retira quadros conhecidos em ID3v2.3 e 2.4 simples, entre eles título, autoria, composição, álbuns, capa, letras, data e endereço. A etiqueta ID3v1 final pode sair por inteiro. | Preserva os quadros MPEG Layer III. Quadros de etiqueta com flags, índices, ligações, objetos privados, dessincronização, rodapé ou cabeçalho estendido podem bloquear a edição. |
| WAV | Retira entradas conhecidas de INFO, por exemplo IART, INAM e ICMT, e blocos selecionados de XMP, ID3 e prévia. Usa JUNK para ocupar o espaço liberado. | Aceita PCM e ponto flutuante simples, com um bloco de amostras. BWF, XML de produção e dados desconhecidos permanecem. |
| AVI | Mesma lógica para INFO e blocos auxiliares reconhecidos. Preserva a lista de mídia na posição original. | Um volume RIFF, com cabeçalhos de faixa de áudio ou vídeo. Não recalcula índices nem interpreta os quadros de vídeo. |
| FLAC | Reconstitui os comentários Vorbis com as etiquetas não selecionadas, permite retirar a identificação do codificador e os blocos de capa. Usa blocos PADDING. | Preserva STREAMINFO, áudio, tabelas e folhas de faixas. Dados de aplicativos, preenchimento inesperado ou CRC incompatível bloqueiam a cópia. |
| MP4, M4A e MOV | Substitui campos identificados em udta e listas ilst por espaço livre. Lê chaves Apple conhecidas, inclusive localização ISO 6709, aparelho e data. Pode zerar marcas de criação e alteração do filme e das faixas. | Chaves sem o valor, dados internos do codec, capítulos e áreas livres podem permanecer. Programas podem exibir a época de referência quando a data é zero. Fragmentos, referências externas, tabelas incompatíveis e alguns blocos privados impedem a edição. |
| MKV e WebM | Substitui título, data UTC e nome de faixa por elementos Void do mesmo tamanho se os elementos afetados não têm CRC de proteção. | Identificações obrigatórias dos programas, Tags, anexos, capítulos, identificadores e índices ficam no arquivo. Tamanhos desconhecidos, segmentos múltiplos ou proteção adicional podem bloquear a edição. |

O MP3 é um caso particular. Enquanto sobrar um quadro de etiqueta, os demais são reunidos no início da área de ID3, com zeros no fim. Se sair o último quadro, a etiqueta inteira sai e o áudio começa mais cedo no arquivo. A sequência dos bytes MPEG permanece idêntica. As outras operações preservam a posição dos dados de áudio e vídeo. Essas escolhas seguem a estrutura de [ID3v2.3](https://id3.org/id3v2.3.0) e [ID3v2.4](https://id3.org/id3v2.4.0-structure).

As regras de alinhamento RIFF e a separação de cabeçalhos e dados de vídeo seguem a documentação da Microsoft sobre [RIFF](https://learn.microsoft.com/en-us/windows/win32/xaudio2/resource-interchange-file-format--riff-) e [AVI](https://learn.microsoft.com/en-us/windows/win32/directshow/avi-riff-file-reference). Comprimentos de comentários, preenchimento e CRC do FLAC seguem a [RFC 9639](https://www.rfc-editor.org/rfc/rfc9639.html).

Para vídeo, a implementação usa como referência os átomos de [dados do usuário](https://developer.apple.com/documentation/quicktime-file-format/user_data_atoms) e de [espaço livre](https://developer.apple.com/documentation/quicktime-file-format/free_space_atom) do QuickTime, a [RFC 8794 sobre EBML](https://www.rfc-editor.org/rfc/rfc8794.html) e a [RFC 9559 sobre Matroska](https://www.rfc-editor.org/rfc/rfc9559.html). A amostra reproduzível de MP4 usa a [especificação de VP9 em ISO BMFF](https://www.webmproject.org/vp9/mp4/).

## Limites e garantias verificáveis

O leitor local em `public/core/media-privacy.js` trabalha em bytes. O fluxo da aplicação executa a leitura em um Worker descartável, sem dependências externas, reprodução, extração de anexos, resolução de endereços ou transcodificação. Os campos de texto têm limites de tamanho e caracteres. Quando o conteúdo não é apropriado para exibição, a ficha pode informar apenas a presença. É possível que um arquivo válido com recursos avançados fique disponível apenas para inspeção.

- O teto de leitura detalhada é 32 MiB por arquivo. Cada passagem limita operações estruturais, com orçamento de 160 mil unidades. Há limites adicionais de 4.096 itens por diversas listas, 128 campos e 128 KiB de texto a decodificar. Estruturas desconhecidas podem interromper a análise. Os limites do Worker e da verificação de ameaças são independentes.
- A gravação usa uma nova área de memória. A função verifica seleções, comprimentos e sobreposições, relê a saída, exige que os campos escolhidos tenham saído e compara os valores dos demais campos reconhecidos. Compara byte a byte os intervalos de mídia do original e da cópia. A interface ainda relê a cópia como um novo arquivo. Falhas bloqueiam a exportação.
- A verificação inclui comprimentos e sequência dos quadros MPEG, alinhamento do WAV, limites das listas de AVI, CRC do primeiro cabeçalho e resto conjunto dos bytes codificados no FLAC. Em MP4 comum, confere as referências locais e se as tabelas de tamanhos e posições mantêm as amostras em mdat. Em Matroska, confere os identificadores das faixas nos blocos.
- Uma estrutura compatível ainda pode conter um fluxo indecodificável, uma assinatura desconhecida ou dados perigosos. A análise não valida cada índice, cada CRC individual, todos os codecs, todas as assinaturas ou a reprodução em outros aplicativos. Trabalhe sobre originais de confiança e mantenha arquivos assinados originais intactos.
- Falas, rostos, placas, documentos filmados, áudio de fundo, marcas, canais auxiliares e dados ocultos no conteúdo podem identificar pessoas e lugares. Para alterar o que se vê ou ouve é necessária edição específica. A cópia não comprova anonimato ou ausência de ameaças.

## Validação reproduzível

Execute `node --test tests/media-privacy.test.mjs` para testar o leitor e as cópias. Com o servidor local do projeto em execução na porta indicada por `REDACT_PORT` ou na porta padrão 4187, execute também `node --test tests/privacy-flow-media.test.mjs`.

Os testes usam somente arquivos construídos em memória. O conjunto do leitor passou em 12 casos, incluindo seleções, estruturas truncadas ou incompatíveis, metadados repetidos e verificação de mídia. Só o código dos testes decodifica os exemplos sintéticos. Em Chromium offline, as amostras PCM de WAV, MP3 e FLAC foram idênticas antes e depois. Um quadro verde de 32 × 32 pixels codificado em VP9 também retornou os mesmos pixels em MP4 e WebM. MOV, AVI e MKV tiveram verificação estrutural e comparação de bytes, sem teste de reprodução nesses contêineres.

Outros dois casos exercitam o aplicativo em Chromium com rede bloqueada depois da carga local. Usam WAV em 1440 × 900 e AVI em 390 × 844 emulado. Conferem a ocultação dos valores, seleção e revisão, confirmação obrigatória, download real em área temporária, comparação de bytes, verificação em lote e TXT sem os valores. Os resultados de emulação não substituem testes em aparelhos físicos.

Em uma execução isolada com Node 24.22.3, um WAV sintético de 32 MiB com uma entrada INFO levou 2,5 ms para inspeção e 53,8 ms para geração e verificação da cópia. A memória de ArrayBuffers medida antes e depois passou de 32,19 para 64,19 MiB. Esses números descrevem a execução local do leitor, sem o restante da aplicação, e não medem o pico de memória. Arquivos com etiquetas grandes podem exigir espaço temporário adicional.
