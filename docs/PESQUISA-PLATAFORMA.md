# Pesquisa e decisões da edição em desenvolvimento

Análise das páginas públicas e das referências técnicas. As promessas de terceiros são declarações desses projetos. Não fizemos auditoria de tráfego desses serviços, não testamos arquivos de usuários neles e não incorporamos código, modelos, imagens ou scripts externos ao produto nesta etapa.

## O que aproveitar do JellyKit

A [página inicial](https://jellykit.dev/) apresenta um catálogo com mais de 500 ferramentas em 12 categorias, busca por teclado, ferramentas recentes, favoritos e uma área universal para soltar ou colar arquivos. O [inspetor](https://jellykit.dev/tools/file-inspector) reúne seleção múltipla, operações e cópia de resultados e menciona Web Crypto e FileReader. O [removedor de EXIF](https://jellykit.dev/tools/exif-remover) inclui demonstração, seleção de modo e saída para cópia ou download. O contexto mais útil está na sequência de ações entre ferramentas.

| Observação | Escolha no Redact |
| --- | --- |
| Tipos diferentes entram pela mesma área | Arrastar ou abrir em ambas as áreas. A assinatura orienta o leitor. A extensão divergente pode impedir gravação. |
| Muitos utilitários disponíveis na [área de segurança](https://jellykit.dev/security), em [mídia](https://jellykit.dev/media) e [PDF](https://jellykit.dev/pdf) | Duas tarefas com seis categorias compartilhadas e atalhos para lote, links e cópia. Mostrar uma ação de proteção dentro de um resultado compatível. |
| Exemplo de foto antes de entregar dados | Cartão fictício com autoria e horário, paisagem com GPS sintético, links reservados e demonstração YARA-X. A interface executa os leitores reais. |
| O [centro de privacidade](https://jellykit.dev/privacy) descreve transferência temporária de arquivos entre ferramentas via IndexedDB | Manter os casos apenas na memória da aba. A sessão pode usar o mesmo arquivo em diferentes leitores sem gravá-lo entre telas. A opção de limpar inclui lotes, fichas, prévias e histórico. |
| A página inicial explica que o funcionamento offline depende do que já carregou | Dois HTMLs locais autocontidos, com verificação de montagem e licenças. A edição servida também tem cache de recursos. Rede de distribuição das bases separada da análise. |
| Saída rápida para a área de transferência | Nas imagens e textos, conferir primeiro e baixar para conservar os bytes testados. O relatório TXT exige escolher as evidências. Nenhum campo privado é incluído automaticamente. |

A busca global e as receitas reutilizáveis ficam como caminhos de evolução. Um bom primeiro experimento seria um atalho que pesquise apenas comandos, formatos e explicações, sem registrar os arquivos recentes. A interface já tem acesso direto a todas as seis famílias. Uma biblioteca de operações sem distinção entre leitura e escrita dificultaria explicar o que foi removido.

## Comparação com outras abordagens

- [CyberChef](https://gchq.github.io/CyberChef/) permite combinar operações em receitas, salvar configurações e incluir entradas em links. O Redact adotou um percurso revisável de leitura, escolha e conferência. Um futuro perfil de equipe deve conter apenas códigos permitidos de políticas. Nunca incluir originais, nomes, chaves, trechos ou dados em URL.
- [Dangerzone](https://dangerzone.rocks/about/) isola aplicativos em contêineres e converte documentos em PDFs, inclusive com OCR. É uma arquitetura útil para desarmar documentos complexos. Um Web Worker não fornece o mesmo isolamento. Na edição do navegador, bloquear a alteração em estruturas ativas ou ambíguas reduz o risco de gerar arquivos enganosos. Uma reconstrução por páginas exigiria outra distribuição e testes de acessibilidade, conteúdo pesquisável e assinaturas.
- [ExifTool](https://github.com/exiftool/exiftool) oferece um referencial amplo para comparar etiquetas de múltiplas famílias. Um conjunto sintético de testes diferenciais em ambiente de desenvolvimento seria útil para detectar campos esquecidos. Não há executável associado nem chamada a shell durante a inspeção no navegador.

## Tecnologias por lacuna

| Problema | Alternativas avaliadas e decisão |
| --- | --- |
| Leitura EXIF, XMP, IPTC e GPS | [exifr](https://github.com/MikeKovarik/exifr) usa MIT e [ExifReader](https://github.com/mattiasw/ExifReader) usa MPL-2.0. São candidatos a uma segunda leitura independente. O catálogo local atual tem campos explícitos, limites de percurso, valores privados e lista fechada para retenção. Um leitor mais abrangente não define uma política de regravação. |
| Transparência, miniaturas e dados nos pixels | O [PNG do W3C](https://www.w3.org/TR/png-3/) especifica filtros e blocos textuais. O [canvas](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/getImageData) fornece pixels já decodificados. Por isso as cores sob alfa zero são verificadas antes de depender do canvas. [StegExpose](https://github.com/b3dk7/StegExpose) é referência para estudo de esteganálise de bit menos significativo. O Redact usa sua própria estatística exploratória. Validar por famílias, compressão e fontes de ruído antes de sugerir precisão ou um limiar de decisão. |
| HEIC, HEIF e AVIF | [libheif](https://github.com/strukturag/libheif) oferece codecs e acesso a itens de imagem. Um módulo opcional precisaria aferir tamanho, memória, licenças de cada codec, imagens auxiliares, rotação, mapas de profundidade, HDR e sequências. Mantida a leitura limitada de caixas, itens, propriedades e EXIF acessível. Não se força um achatamento com possível perda silenciosa. |
| Vetores, scripts e referências | Os [modos de processamento SVG](https://www.w3.org/TR/SVG2/conform.html) diferem conforme o contexto. O Redact trata a entrada como texto e aceita saída apenas no subconjunto estático. [DOMPurify](https://github.com/cure53/DOMPurify) poderia auxiliar em uma visualização isolada. Uma transformação de marcação não garante que todos os textos visíveis e metadados tenham sido revisados. |
| PDF, histórico e objetos | [PDF.js](https://github.com/mozilla/pdf.js), Apache-2.0, é candidato para visualização por página em ambiente isolado. [pdf-lib](https://pdf-lib.js.org/) cobre edição programática. A questão aqui é impedir que bytes de uma revisão anterior permaneçam recuperáveis. O gravador atual trata somente um dicionário de propriedades simples, sem revisão incremental ou recursos incompatíveis. [Ver perfil e normas](PROTEGER-DOCUMENTOS.md). |
| Office e ZIP | Cruzar diretório central e cabeçalhos locais, limitar expansão, confirmar CRC e preservar conteúdo das partes aceitas. Um pacote sem comentários ZIP pode ainda conter conversas, objetos OLE, macros, anexos e folhas ocultas. Rejeitar ou aceitar uma revisão do Word é uma alteração editorial. Solicitar revisão no aplicativo de origem. |
| Multimídia | [MediaInfo.js](https://mediainfo.js.org/) extrai informações de mídia em WebAssembly. Pode ampliar a leitura de codecs e faixas. A [documentação do ffmpeg.wasm](https://ffmpegwasm.netlify.app/docs/faq/) separa as licenças da camada JS e do núcleo e descreve os requisitos de isolamento e custos de transcodificação. Mantidos leitores locais por contêiner e comparação das regiões de áudio e vídeo. A opção de remultiplexar exigiria novo orçamento de CPU, memória e distribuição. |
| Procedência | O [SDK C2PA](https://github.com/contentauth/c2pa-rs) é candidato a validar manifestos e vínculos. Hoje se identifica a estrutura reconhecida. Não se resolve URL de credencial. Um manifesto detectado não prova autor ou veracidade. A retirada do manifesto também pode prejudicar uma prova legítima. |
| Cargas interrompidas | [Worker.terminate](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate) interrompe o leitor isolado. [DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream) permite acompanhar limites durante a expansão. Um limite excedido é mostrado como lacuna de leitura. A origem é preservada. |

## Próximas decisões com evidência

1. Comparar resultados dos leitores com fontes independentes e amostras sintéticas variadas dos programas de origem. Medir omissões e falsos alarmes por formato. Testar leitores de tela e aparelhos físicos de pouca memória.
2. Avaliar, em módulo separado, visualização de páginas e reconhecimento local de texto em documentos. Não confundir ocultação gráfica com remoção da camada de texto.
3. Medir a viabilidade de codecs locais opcionais, usando amostras de iPhone com sequências e imagens auxiliares. Medir pico real de memória de cada Worker e decodificador.
4. Explorar perfis de proteção sem dados de casos, por exemplo para divulgar captura de suporte ou entregar fotos com crédito. Revalidar toda escolha que preserve um campo.
5. Preservar o modo offline estrito e o consentimento de atualizações em qualquer expansão. Não iniciar serviços pagos, downloads de modelos ou consultas de reputação a partir dos casos.
