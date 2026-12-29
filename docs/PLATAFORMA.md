# Redact & Check · proteger e verificar no dispositivo

Este guia descreve a edição da `main` com as duas áreas de trabalho. O aplicativo mantém o identificador 0.10.0. Veja os [hashes dos arquivos portáteis](REVISAO.md) para identificar esta montagem.

## Experimente em menos de dois minutos

- **Antes de enviar, o que estou compartilhando sem perceber?** Em **Proteger arquivo**, abra **Metadados** na imagem fictícia. A leitura já ocorreu ao abrir a imagem. Use **Mostrar valor** em Autoria. Desmarque a autoria e use **Verificar e exportar**. A tabela deve mostrar o texto mantido e a data retirada. Volte e use **Remover todos** para restaurar a seleção de exclusão. A decisão vale para uma cópia. A origem permanece intacta.
- **Ao receber um arquivo, o que existe dentro dele?** Em **Verificar arquivo**, use **Foto com GPS**. Veja a diferença entre o risco de abrir e o de divulgar o local. Abra a ficha, confira as evidências e experimente **Proteger uma cópia**. Revise também os rostos e as palavras nos pixels.
- **Texto e código** muda de acordo com a área. Em Proteger, edite o original e revise as substituições. Em Verificar, cole um log fictício ou carregue um arquivo. A prévia opcional usa texto puro, oculta padrões reconhecidos e indica controles invisíveis. Não cole credenciais reais para testar.
- **Vários arquivos** podem entrar por arraste ou pelo seletor. Em Proteger, revise cada item do lote e aprove sua saída. Retire da fila itens de leitura apenas antes de gerar o ZIP. Em Verificar, a fila trabalha em sequência e mantém o relatório de cada item na aba. Até 20 por vez. Uma falha de leitura não dá aprovação ao restante. Ao trocar de relatório, a comparação manual de hash e o estado do ClamAV são reiniciados.
- **Conferir a cópia** relê dois arquivos escolhidos, inclusive em outra sessão. Leia [como o resultado é obtido](COMPARAR.md). Para texto, a comparação com a edição ocorre durante a exportação do TXT.
- **Relatório TXT** fica na ficha. Inclua apenas as linhas necessárias, leia a prévia e baixe. O arquivo usa códigos, rótulos, estado e tipo de alerta quando presente. Não inclui valores individuais, nomes dos arquivos, caminhos, URLs fornecidas ou hashes. A mera presença de um campo ainda pode revelar algo.
- **Verificar link** continua disponível. A comparação com as fontes locais independe da consulta de atualizações. O endereço não é aberto.

No teclado, use Alt + 1 para o editor, Alt + 2 para verificar, Alt + 3 para links e Alt + 4 para conferir a cópia. Ctrl + O abre o seletor. Na imagem, Ctrl + Z desfaz a escolha de campos. Limpar sessão descarta os trabalhos carregados, inclusive os que permanecem em outras categorias.

![Escolha de campos de uma imagem de demonstração](previa-metadados.png)

## O que cada leitura permite

| Categoria | O que procurar | O que pode ser alterado |
| --- | --- | --- |
| Imagens | [EXIF, IPTC, XMP, GPS, horários, autoria, aparelhos, identificadores, histórico e prévias](CAMPOS-IMAGEM.md). As informações vêm do arquivo e podem estar erradas. | JPEG, PNG e WebP estáticos viram PNG opaco. Remoção total padrão, seleção de textos autorizados e edição visual. [GIF e TIFF simples](IMAGENS-ADICIONAIS.md) admitem remoção no formato original. SVG tem um perfil estático restrito. HEIC, HEIF e AVIF têm leitura estrutural parcial, sem edição. |
| Vídeos | Trilhas, etiquetas, software, localização e datas quando disponíveis | [MP4, MOV, AVI, MKV e WebM](PROTEGER-MIDIA.md) com estruturas aceitas. Não corta cenas, legendas ou vozes. |
| Documentos | Autoria, comentários, histórico, alterações, macros, objetos, referências e revisões incrementais conforme o leitor | [PDF clássico simples, DOCX, XLSX, PPTX e ZIP](PROTEGER-DOCUMENTOS.md). Remove propriedades específicas e comentários do pacote. Não apaga conversas do Word, notas, células ocultas ou macros. Arquivos antigos ou complexos podem ter apenas inspeção. |
| Áudios | Etiquetas ID3, INFO, Vorbis, capas, créditos, datas e identificadores | [MP3, WAV, FLAC, M4A, MKA e WEBA](PROTEGER-MIDIA.md) compatíveis. Áudio e vozes permanecem. |
| Texto e código | Dados pessoais, possíveis credenciais, controles de direção e marcas que podem iniciar fórmulas em CSV ou TSV. Referências a rede, leitura da área de transferência e avaliação dinâmica são indícios estáticos | Substituições revisáveis e trechos manuais em TXT UTF-8. Preservação da sintaxe de execução não é garantida. |
| Outros arquivos | Comentários ZIP, origem de mensagens, informações de contato, eventos e sinais de conteúdo ativo | Comentários ZIP e alguns campos de [EML, vCard e iCalendar simples](RESIDUOS.md). Executáveis, anexos e pacotes desconhecidos ficam sem edição. |

Um alerta de segurança não desaparece só porque uma propriedade foi removida. Preserve o original de um incidente. Alterar campos pode apagar evidências, créditos, referências e procedência. Não há conferência criptográfica de autoria, assinatura C2PA ou autenticidade dos valores.

### Como ler os resultados

**Lido** significa que a estrutura foi encontrada. **Declarado** indica informação fornecida pelo criador ou por um programa. **Indício** descreve uma interpretação, sujeita a falsos positivos e negativos. **Ausente** vale só no trecho, na estrutura e nos campos suportados. Leituras parciais, não disponíveis ou interrompidas deixam perguntas em aberto. O resultado de YARA-X e o do ClamAV opcional são apresentados separadamente. Nenhuma combinação garante que o arquivo seja seguro.

## Pixels, transparência e resíduos

Um canvas comum pode perder cores de pixels totalmente transparentes. Nos PNG compatíveis, um leitor adicional descomprime as linhas com limite e desfaz os cinco filtros previstos na [especificação PNG](https://www.w3.org/TR/png-3/). Conta os pixels de alfa zero com componente de cor não nula antes de a transparência ser achatada. O método aceita cinza com alfa e RGBA de 8 bits, sem entrelaçamento. Não cobre transparência por paleta, tRNS, precisão de 16 bits ou canais que o navegador já transformou. Cor invisível pode ser um resíduo normal.

A segunda leitura toma uma região do canto superior esquerdo em escala 1:1, limitada a 768 × 768. Usa os valores RGB decodificados. Compara a proporção de vizinhos horizontais diferentes nos dois bits menos significativos. A regra experimental sinaliza variação acima de 40% no último bit, abaixo de 12% no anterior e distribuição do último bit a menos de 8 pontos percentuais de 50%. Exige 4.096 componentes e ao menos oito colunas. São parâmetros de triagem, sem medição de precisão em um conjunto representativo. Não é um detector pericial. Fotografias, ruído, texto, conversão de cor e compressão podem afetar muito o resultado.

Na aba Metadados, **Ver variações de cor** destaca o último bit de cada canal em até 512 × 512 pixels. **Reduzir os dois últimos bits de cor** é opcional. Coloca esses bits em zero nas três componentes do recorte, alterando cada canal em até três níveis de 255. Notas e tarjas são desenhadas depois. A verificação compara a cópia com a composição final. O método não detecta mensagens cifradas, não examina coeficientes de compressão e não elimina todas as técnicas de esteganografia.

### Vetores

O leitor de SVG usa texto UTF-8 e não insere a marcação no documento. Procura declarações, scripts, eventos, referências, imagens e conteúdo externo sem resolver seus destinos. A saída restrita admite grupos e formas geométricas com atributos estáticos de uma lista fechada. Comentários, título, descrição e metadados simples podem sair por grupo. Retirar título e descrição pode prejudicar leitores de tela. Texto desenhado, estilos, dependências ou XML fora do subconjunto bloqueiam a gravação. O leitor não comprova equivalência visual ou conformidade completa com a especificação.

## Recursos e privacidade

| Recurso | Limite do trabalho local |
| --- | --- |
| Pixels do editor | 40 MiB por arquivo, 8.192 px por lado, 12.582.912 pixels. Lote com 25.165.824 pixels no total. |
| Leitores específicos de limpeza | Até 32 MiB, conforme o formato. PDF simples até 8 MiB. SVG e EML simples até 2 MiB. vCard e iCalendar até 512 KiB. |
| Estrutura em Verificar | Janela inicial de 4 MiB e final de 2 MiB para a ficha geral. Leitores complementares têm limites próprios. YARA-X e hash têm orçamentos separados. |
| Processamento | Worker estrutural limitado a 8 segundos. Leitor de campos normalmente limitado a 12 segundos, reconstrução a 24 segundos por etapa. A preparação do arquivo e o decodificador do navegador podem levar tempo adicional. |
| Texto | Até 250 mil unidades UTF-16 e 5 mil marcações. A prévia textual de Verificar mostra no máximo 4.096 unidades. |
| ZIP de saída | Até 20 itens pela interface e 256 MiB de cópias. Sem senha. Só inclui exportações revistas e usa nomes neutros. |

O limite de tamanho não é um teto de RAM. Os bytes de entrada, a cópia, buffers de descompressão, canvas e motor de regras podem coexistir. Em aparelho com pouca memória, use um arquivo por vez, modo Essencial e feche abas ociosas. Um Worker limita tempo e permite cancelamento. Não equivale a uma máquina virtual, e a decodificação depende do navegador.

Nenhum trabalho é enviado para consulta externa. A sessão é volátil. O navegador pode guardar preferências e bases públicas. Downloads, área de transferência e caches do sistema têm ciclo de vida próprio. O modo portátil inicia em offline estrito. Atualizações autorizadas permitem ao distribuidor observar a conexão, sem receber os casos. O modo web carrega recursos da origem. O ClamAV só é oferecido na distribuição com auxiliar local compatível e requer ação explícita. As hipóteses tecnológicas e fontes consultadas estão em [Pesquisa e decisões](PESQUISA-PLATAFORMA.md).
