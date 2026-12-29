# Perfil local do HTML portátil e dos leitores

Amostra de desenvolvimento em 29/12/2026. O HTML portátil cresceu **392.245 bytes (4,17%)** em relação ao commit `6c3e711`. A mediana de abertura da montagem medida foi de 0,91 s no desktop e 0,97 s no perfil móvel emulado. Os intervalos das versões se sobrepõem. A amostra pequena e outros testes concorrentes impedem atribuir uma melhora ou piora de desempenho às mudanças.

## Reproduzir sem servidor

Na raiz do Redact, com Node, Git, Playwright e Chromium já disponíveis, execute `node tests/perfil.mjs`. O programa lê o `Redact.html` de HEAD pelo Git e o HTML atual do disco. Cria e remove cópias temporárias em `.local/`, sem compilar, baixar arquivos ou modificar a distribuição. O JSON impresso no terminal dá mediana, mínimo e máximo por medida. Se `currentUnchanged` for falso, o HTML mudou no disco durante a execução. Repita após estabilizar a montagem. Os leitores são importados das fontes da árvore de trabalho separadamente do HTML.

O ensaio usou Windows x64, Node 24.22.3 e Chromium 159.0.8154.113 em modo sem janela. Um navegador, 40 contextos descartáveis, uma medição de cada vez. Cinco amostras por combinação de edição e tela e cinco por caso de leitor isolado. A ordem das versões alterna a cada rodada. Contextos offline desde a abertura, sem service workers e com bloqueio de requisições externas e WebSocket. Nenhuma tentativa externa foi observada pela instrumentação. Essa verificação cobre a aplicação no contexto do navegador, sem monitoramento do tráfego do sistema operacional.

## Tamanho das cópias

| Cópia | Bytes em disco | Bytes com gzip nível 9 | Prefixo SHA-256 do HTML |
| --- | ---: | ---: | --- |
| HEAD 6c3e711 | 9.411.291 | 6.739.486 | `249cab88c43b0db7` |
| Montagem local medida | 9.803.536 | 6.839.486 | `26a9c02e3621fb71` |

O gzip aqui serve apenas para comparar tamanhos comprimidos. A diferença foi 100.000 bytes (1,48%). As duas cópias foram abertas diretamente pelo disco, sem compactação adicional. Os identificadores distinguem as montagens usadas no ensaio. Mudanças posteriores exigem nova medição.

## Abertura e memória da página

O tempo começa na navegação e termina quando o exemplo inicial aparece com duas propriedades, o controle de OCR está habilitado, as fontes terminaram de carregar e passaram dois quadros de animação. Depois das leituras de memória o teste abre a área de verificação e exige que o seletor de arquivo apareça. O tempo exclui a abertura do navegador, essa troca de tela e a execução de OCR ou análise de arquivos.

| Tela e edição | Mediana em ms | Mínimo a máximo em ms | Heap pronto em MiB | Heap após coleta em MiB | Armazenamento externo após coleta em MiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop HEAD | 905,0 | 878,2 a 1.157,8 | 34,046 | 28,848 | 16,527 |
| Desktop local | 909,7 | 861,9 a 993,9 | 34,750 | 28,922 | 16,885 |
| Móvel HEAD | 915,6 | 825,7 a 1.008,5 | 24,044 | 23,614 | 16,527 |
| Móvel local | 972,9 | 885,5 a 1.138,4 | 23,953 | 23,688 | 16,885 |

Desktop de 1.440 × 900 com densidade 1. Emulação móvel de 390 × 844 com densidade 3 e toque. Movimento reduzido em ambos. A CPU, o disco e a memória são do computador de teste. Não foi usado telefone físico ou limitação artificial de CPU. Perfis novos podem aproveitar caches de disco do sistema operacional.

As colunas de memória são medianas de amostras do V8 na página principal pelo protocolo do Chromium, usando `Runtime.getHeapUsage`. O heap da página em branco após coleta ficou em 0,593 MiB. A coluna de página pronta usa `usedSize` antes de solicitar a coleta de lixo. A coluna seguinte repete a leitura após `HeapProfiler.collectGarbage`. O armazenamento externo é o contador separado `backingStorageSize`, que pode incluir buffers e strings externas. Nenhuma dessas medidas representa pico, RSS, memória de GPU, todos os workers, o navegador inteiro ou o impacto total no aparelho.

## Leitores isolados

Cada caso prepara as funções autocontidas e a entrada sintética numa página vazia do perfil desktop. Mede uma primeira chamada e confirma que a evidência esperada foi encontrada. Em seguida mede dez chamadas sucessivas e calcula o tempo médio por chamada. A tabela traz a mediana entre contextos. Os valores de memória são diferenças em relação à página já preparada após coleta de lixo. A entrada e o último resultado continuam disponíveis durante o teste.

| Leitor e entrada | Primeira chamada em ms | Repetição em ms | Variação do heap em KiB | Variação após coleta em KiB | Variação externa imediata em KiB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mídia, TIFF de 1 KiB com GPS | 1,3 | 0,12 | 61,5 | 25,6 | 0,01 |
| Documento, PDF de 4 MiB com autoria | 23,1 | 13,12 | 164,8 | 26,6 | 4.097,0 |
| Mensagem, EML de 128 KiB com destino | 2,1 | 0,45 | 197,0 | 26,8 | 128,0 |
| Mensagem e jsQR, 174 × 174 pixels | 19,9 | 10,01 | 808,4 | 228,1 | 29,6 |

O PDF e a mensagem contêm preenchimento simples. O QR usa uma matriz sintética já convertida em pixels RGBA e uma assinatura PNG. As durações pequenas são sensíveis à resolução do relógio e à compilação sob demanda do JavaScript. O ensaio separa os leitores do custo de criar o worker, abrir os bytes, decodificar imagens, aplicar regras e renderizar a interface. Outros formatos, entradas complexas, vários arquivos e casos extremos podem ter custos diferentes. Não use esses números como limites de hardware ou garantias de desempenho.
## Picos amostrados durante uma análise completa

Execute `node tests/perfil.mjs --pico`. Uma passagem por combinação, da navegação até dois quadros após aparecer **Proteger uma cópia** no exemplo GPS. O teste exige conclusão do YARA-X. Entre as leituras de `Runtime.getHeapUsage` há uma espera mínima de 20 ms. Os valores são máximos observados em amostras do contexto principal. Picos breves podem escapar. As duas colunas podem atingir máximos em instantes diferentes. Não some os valores nem os trate como memória total do navegador. Ficam de fora processos auxiliares, buffers gráficos e heaps de workers, inclusive o motor Wasm.

| Contexto | Amostras | Heap JS máximo em MiB | Armazenamento externo máximo em MiB |
| --- | ---: | ---: | ---: |
| Desktop HEAD | 243 | 43,103 | 57,845 |
| Desktop local | 224 | 42,033 | 57,737 |
| Móvel HEAD | 139 | 39,678 | 57,849 |
| Móvel local | 134 | 39,793 | 58,205 |

A cópia portátil de desenvolvimento mediu 9.803.536 bytes. A variante que permite optar pelo canal de links mediu 9.804.015 bytes. O ensaio não prevê a pressão de memória em um telefone físico.
