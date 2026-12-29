# DevnHack Redact · guia de revisão

## Montagem da main · duas áreas e proteção por campo

Os arquivos da `main` incluem as duas áreas de trabalho e mantêm o identificador de aplicativo 0.10.0. Para distinguir a montagem com proteção por campo dos arquivos anteriores, confira o SHA-256 da tabela abaixo. Os hashes posteriores deste documento são registros históricos. A atualização do repositório não altera as permissões, o agendamento ou os canais de assinatura.

Comece pelo [guia das duas áreas e da matriz de formatos](PLATAFORMA.md). A [pesquisa de referências](PESQUISA-PLATAFORMA.md) explica as opções consideradas. Consulte também [imagens](CAMPOS-IMAGEM.md), [GIF e TIFF](IMAGENS-ADICIONAIS.md), [documentos e ZIP](PROTEGER-DOCUMENTOS.md), [mídia](PROTEGER-MIDIA.md), [EML, contatos e calendários](RESIDUOS.md) e [comparação independente](COMPARAR.md).

| Arquivo portátil | Bytes | SHA-256 |
| --- | ---: | --- |
| [Redact.html](../Redact.html) | 10.001.784 | `4CC11D7061E7B0EB51466497CC85D98B251C70B9A83185058A93F27CDBC66047` |
| [Redact-Atualizavel.html](../Redact-Atualizavel.html) | 10.002.263 | `98C646C89954CD60806B7E5E1B0C0C10B363FD9F1A26376DCE13FEA82C66AC0B` |

### Como reproduzir

Para usar sem instalação, abra um dos dois arquivos HTML em um navegador que permita executar módulos locais. O padrão inicial de ambos é offline estrito. Para desenvolvimento, execute os comandos abaixo em PowerShell na pasta do projeto. Os testes de interface usam o Playwright do ambiente de desenvolvimento. O usuário final não precisa do pacote de testes.

```powershell
$env:REDACT_PORT = '4195'
node server.mjs
```

No segundo terminal, execute os testes com o servidor ativo.

```powershell
$env:REDACT_PORT = '4195'
node portable.mjs --check
node portable.mjs --links --check
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
node tests/perfil.mjs
node tests/perfil.mjs --pico
```

Para reconstruir os HTMLs depois de mudar o código, use `node portable.mjs` e `node portable.mjs --links`. Para a prévia estática, abra um terminal com `$env:REDACT_PORT = '4196'` e execute `node static.mjs --pages --preview`. O endereço local é [a subpasta do projeto](http://127.0.0.1:4196/devnhack-redact/). Com o runtime local de WebKit preparado, rode `node tests/webkit-yara.mjs --pages --desktop` em outro terminal com a mesma variável. O parâmetro de montagem simula o caminho estático. Não ativa o GitHub Pages.

### Roteiro de conferência

| Etapa | Evidência e alcance |
| --- | --- |
| Metadados por campo | `image-fields.test.mjs` e `workspace.test.mjs` cobrem valores ocultos por padrão, manutenção explícita, remoção total, desfazer, refazer, campos divergentes e nova leitura. O editor aceita só a lista prevista de textos e recusa blocos adicionais. |
| Pixels | PNG sintético com os cinco filtros, contagem de cores sob alfa zero, estatística experimental e conferência do RGB de saída. O teste não mede a taxa de detecção de esteganografia. |
| Documentos | `document-privacy.test.mjs`, `text-residue.test.mjs` e `privacy-flow-doc.test.mjs` cobrem validação de estrutura, bloqueios, seleção e reabertura. No Chromium, a interface percorreu PDF, EML, VCF e ICS com arquivos sintéticos. Não foram usados aplicativos comerciais para validar todos os layouts. |
| Multimídia e imagens adicionais | `media-privacy.test.mjs`, `privacy-flow-media.test.mjs` e `still-privacy.test.mjs`. WAV e AVI passaram pelo fluxo completo de navegador. A comparação independente incluiu PCM de WAV, MP3 e FLAC e pixels de MP4 e WebM em Chromium. Um ensaio pontual no Windows confirmou os quadros e pixels de nove pares GIF/TIFF. Não houve prova de reprodução de todas as variantes. |
| Lote e sessão | Cancelamento descarta a fila temporária. Além da suíte, um lote de SVG e log em Chromium de 390 px offline gerou um ZIP com dois membros. Uma segunda leitura validou CRC, nomes neutros e conteúdo. |
| Conferência de arquivo já salvo | `compare.test.mjs` cobre PNG com campos parciais, perfis inválidos, cancelamento, estrutura e reconstrução byte a byte de SVG. Uma mudança na geometria bloqueou a confirmação. |
| Inspeção | `workspace.test.mjs` cobre texto colado, prévia sem interpretação de marcação, indicadores, passagem ao editor e descarte. `check.test.mjs`, `case.test.mjs` e as suítes de regras e links cobrem as demais verificações. |
| Interface | Conferência adicional da largura do editor local em 16 tamanhos entre 320 e 1.440 px. Os testes de navegador usam perfis descartáveis, dados sintéticos e controle de tráfego. Nenhum celular físico ou leitor de tela real foi testado nesta rodada. |

### Ensaios adicionais

**Resultado integrado da prévia local em 29/12/2026** — 379 testes passaram, sem falhas, cancelamentos ou casos ignorados, em 307,5 segundos com dois processos concorrentes. Os dois HTMLs passaram na conferência de correspondência com as fontes e licenças. Esses testes não validam agendamento remoto ou publicação.

**Conferência após a renovação das regras** — O commit `8e7a035` atualizou o canal para a edição 6 com 5.264 regras. O HTML ainda inclui a edição 5. Em Chromium, a verificação da atualização passou a aguardar a resposta gravada no cache depois do ensaio em WebAssembly, inclusive antes de testar a reabertura offline. Com a nova edição, 377 dos 379 testes passaram na rodada completa. O simulador do portátil só previa o manifesto e o Playwright falhou ao transferir um arquivo grande para o seletor. Ajustamos os testes para aceitar a sequência exata de manifesto e pacote após consentimento e para selecionar arquivos temporários no disco. Os 12 testes das duas suítes afetadas passaram na repetição. As respostas do canal no portátil foram fornecidas localmente.

O OCR passou separadamente com 40 áreas, fundos claros e escuros, JPEG, cancelamento e bloqueio de rede. No WebKit 26.5 os quatro cenários de 390 e 1.440 px passaram em HTTP local sob a subpasta e no HTML portátil. Conferiram YARA-X, links, GPS, campos no editor, redução dos bits, verificação da cópia PNG e limpeza de SVG. Nenhum tráfego externo ou transbordamento apareceu nesses casos. A simulação de WebKit bloqueia HTTP e HTTPS após abrir, preservando acesso a Blobs. O Chromium também executou o arquivo portátil com rede desabilitada desde a abertura.

Na prévia estática, os 70 recursos JavaScript e CSS corresponderam aos arquivos locais após normalização das quebras de linha. Uma amostra adicional no Chromium portátil offline usou um PNG sintético de 2.048 × 2.048 pixels e 11.385.126 bytes. A releitura após reduzir os bits de cor conferiu os pixels da edição e a ausência de campos opcionais. Os testes desta etapa não consultaram casos reais e não usaram o serviço nativo do ClamAV para inferir resultados de detecção.

### Carregamento e consumo observados

Medição comparativa de `tests/perfil.mjs` no Chromium 159.0.8154.113, Windows x64 e Node 24.22.3. A referência é a montagem de `8149140`. O HTML padrão cresceu 203.882 bytes, cerca de 2,08%. A compressão gzip de nível 9 passou de 6.834.228 para 6.902.379 bytes. A mediana de cinco aberturas offline inclui a demonstração do editor e a espera pelas fontes. Não é um compromisso de latência.

| Perfil | Mediana anterior | Mediana local | Heap JS pronto na prévia | Heap JS após coleta na prévia |
| --- | ---: | ---: | ---: | ---: |
| Desktop 1.440 × 900 | 771,0 ms | 798,1 ms | 37,27 MiB | 29,00 MiB |
| Celular emulado 390 × 844 | 751,8 ms | 769,2 ms | 25,27 MiB | 23,77 MiB |

Em uma execução separada por perfil, no exemplo de GPS com YARA-X, o maior valor de heap JS observado foi de 38,75 MiB em desktop e 32,66 MiB em celular emulado. O armazenamento de apoio observado chegou a 61,58 e 61,89 MiB, respectivamente. São amostras do contexto de renderização, não do processo inteiro. Não some picos de instantes diferentes. Workers, memória de vídeo, decodificadores e outras abas podem elevar o consumo. Não extrapole as medições para um arquivo no limite máximo.

### Pendências

Validar em iOS e Android físicos, sob pressão de memória e com leitores de tela. Testar mais perfis de produtores reais usando dados artificiais. A edição de HEIC/HEIF/AVIF, remoção de histórico editorial complexo, neutralização de macros, validação C2PA e detecção pericial de esteganografia não fazem parte desta entrega. A inspeção pode encontrar indícios desses elementos sem os retirar. O número de distribuição só deve mudar quando a versão for aprovada.

## Redact & Check · 29/12/2026 · versão 0.10.0

Veja a [lista de entregas, provas, limites e passos de validação](CONCLUSAO.md) e o [perfil de memória e carregamento](PERFIL.md). Esta edição inclui a nova navegação, os leitores estáticos, a comparação de fotos, o relatório seletivo e a recuperação do canal de links. O perfil de memória corresponde à montagem de desenvolvimento anterior à renovação das quatro bases.

| Arquivo | Bytes | SHA-256 |
| --- | ---: | --- |
| [Redact.html](../Redact.html) | 9.797.902 | `A94BB445C422BFCB33C2522B3E6AFC1D4463AFFF9D7DD5A360CF24EBE02B00E2` |
| [Redact-Atualizavel.html](../Redact-Atualizavel.html) | 9.798.381 | `E39E855E6B14414E20D9183C8484460B84D0AF1857D66DF93B99B300A24A8752` |

**Validação da 0.10.0.** Os 320 testes da suíte integrada passaram, incluindo a reconciliação das datas entre o índice incorporado e o canal de links. Os testes do OCR e os quatro cenários do WebKit 26.5 passaram em separado. Conferimos as duas montagens com `--check`. Os [quatro índices incorporados](LINKS.md) foram coletados em 29/12/2026 às 13h23 UTC. A validação local não comprova que o GitHub disparou uma renovação. Para confirmar o agendamento, filtre [as execuções de links](https://github.com/Otaviosgit/devnhack-redact/actions/workflows/links.yml?query=event%3Aschedule), confira o job de renovação e compare os seriais e as datas no [canal assinado](https://github.com/Otaviosgit/devnhack-redact/tree/redact-links).

Na [prévia em subpasta](http://127.0.0.1:4196/devnhack-redact/#downloads), use **Verificar arquivo → Foto com GPS → Proteger uma cópia**. Após salvar o PNG, abra **Conferir a cópia** para comparar dois arquivos do dispositivo. **Verificar link → Pix em dobro** ilustra o aviso para um domínio de exemplo. A explicação funciona sem IA e sem rede.

## Histórico · desenvolvimento local de 28/12/2026

**Redact 0.9.0.** Veja [as edições disponíveis](../README.md#primeira-copia) e o [guia de atualização das bases](CANAL-LINKS.md). Abaixo ficam registros de desenvolvimento local, com referências históricas de cada teste. O código para ensaio usa uma chave diferente da distribuição.

- Abra [Downloads na prévia local](http://127.0.0.1:4196/devnhack-redact/#downloads) ou o [HTML portátil](../Redact.html). Experimente **Foto com GPS → Proteger uma cópia → Verificar e exportar → Conferir a cópia**. Os metadados da foto fictícia são lidos e a cópia é examinada de novo. O original não é alterado.
- Em **Link**, experimente **Testar golpe do Pix** e a explicação local. Ao colar um link, confira o servidor e as listas usadas antes de decidir. A comparação agora é automática no aparelho. Os portais externos são opcionais. A [avaliação da CERT Polska](SINAIS-DE-DOMINIO.md) continua restrita a exemplos sintéticos.
- **Configurações** preserva o trabalho da aba. Aplique **Offline estrito** em Regras para suspender a consulta do canal. Privacidade explica a edição em uso. Fontes abre a biblioteca existente. IA descreve o funcionamento sem modelos ou chaves.
- Em **Central de fontes → Atualizações e privacidade**, a prévia permite autorizar os downloads e pausar a renovação. Consulte [Proteção de links](LINKS.md) para entender como abrir cada edição, renovar a coleta, conferir as limitações e apagar o armazenamento.

### Distribuição 0.9.0

As duas cópias para download usam a mesma chave pública de links. Os downloads automáticos de links são opcionais na edição atualizável. O HTML padrão continua com a política de rede restrita ao canal de arquivos. Em ambas as edições, o primeiro uso é em offline estrito. Nenhuma exige acesso ao Pages.

| Arquivo | Bytes | SHA-256 |
| --- | ---: | --- |
| [Redact.html](../Redact.html) | 9.411.291 | `249CAB88C43B0DB74CE47F1243419D16459A2A0352E6312024742E0112E2F480` |
| [Redact-Atualizavel.html](../Redact-Atualizavel.html) | 9.411.770 | `4B1762038E27B50FFACA0AD44F2B93B7323350B5264368A6AAC4C1A2399ACF13` |

O [histórico da automação](https://github.com/Otaviosgit/devnhack-redact/actions/workflows/links.yml) distingue execuções manuais e agendadas. O trabalho de validação sozinho não comprova uma publicação. Verifique o trabalho de renovação e as edições no [canal de dados](https://github.com/Otaviosgit/devnhack-redact/tree/redact-links). A [documentação técnica](CANAL-LINKS.md) descreve os prazos, a chave e as limitações.

### Histórico · 0.9.0 antes da publicação · bases de links assinadas

Para experimentar, consulte o [roteiro de teste e de ativação futura](CANAL-LINKS.md). A [prévia em loopback](http://127.0.0.1:4196/devnhack-redact/#downloads) usa uma chave de ensaio em memória e o instantâneo incorporado de 28/12/2026. O navegador respeita os horários reais de coleta. Durante esse ensaio ainda não havia canal remoto ou chave oficial de links. Os resumos abaixo descrevem somente a montagem anterior à publicação. A base YARA-X assinada e seu workflow permanecem separados.

- Execute `node portable.mjs` e `node links/previa.mjs`. A saída indica a pasta de ensaio em `.local/`. Nela, **Redact-Offline.html** tem conexão bloqueada por política de conteúdo e só aceita pacotes assinados com a chave desse ensaio. Abra **Downloads → Link → Pacotes assinados** e importe **Bases-Redact.json**. O arquivo pode conter coletas vencidas, que não entram na análise.
- O [fluxo local](../.github/workflows/links.yml) prepara o agendamento de seis em seis horas no Actions com uma variável de ativação e diagnóstico próprio. A publicação não executa código das fontes. O destino previsto é uma branch órfã, com controle de concorrência, sem gravações na main. A integração depende de revisão, chave própria, autorização de publicação e confirmação de uma execução agendada real. O YAML foi analisado localmente. A validação local não mede disponibilidade da CDN ou das fontes no executor, nem testa as permissões reais do repositório.
- Três rodadas de emissão e releitura pela API Git simulada cobriram coleta inicial, ausência de mudança devida, renovação parcial e recuperação. Os testes recusam resposta adulterada, mistura de índices, assinatura desconhecida, mudança indevida de licença, regressão, reuso de serial incompatível, excesso de volume, alteração concorrente e resultado final diferente da proposta. As rotas de diagnóstico e publicação têm condições de execução distintas. O código de assinatura não faz chamadas de rede. Não houve uso de segredo real ou consulta do GitHub em nome do usuário.
- No Chromium, os quatro índices já incluídos foram confirmados por **uma leitura de 1.128 bytes** na prévia local. A primeira ativação reaproveitou todos os corpos após conferir o resumo. Em um cenário sintético com troca de um único índice, só esse corpo foi pedido. O cache foi reaberto sem rede. O pacote exportado correspondeu ao pacote da montagem e foi importado no HTML isolado. A interface expandida foi medida de 320 a 1.366 px. O custo das novas listas depende do volume que mudar. O IndexedDB pode guardar duas edições por fonte.
- Para reverter localmente, encerre a prévia e use a distribuição anterior conservada. A preferência antiga não autoriza o novo canal. Os dados de versões anteriores não são apagados nem promovidos ao armazenamento de edições assinadas. No futuro, desativar a variável da agenda suspende a renovação. Uma correção pública deve avançar o serial.

| Artefato da revisão | Bytes | SHA-256 |
| --- | ---: | --- |
| HTML padrão | 9.411.188 | `83C02977E820BF4FAFE59168D67ED1372CC232FEED7DA66F7AAE5ADEC462311F` |
| HTML com rotas de atualização de links | 9.411.667 | `FE764629F547B30535A8A380E9EC87EC65DC8EA85576ACE4EA68E15AD7438FBC` |

O HTML isolado e o pacote do ensaio ocupam cerca de 9,41 MB e 3,27 MB respectivamente. Suas assinaturas e seus resumos variam com a chave temporária.

**Validação 0.9.0.** Com Node.js 24.22.3, a rodada final de `node --test --test-reporter=spec --test-concurrency=2 tests/*.test.mjs` passou em **269 de 269 testes** em 207,24 segundos. Nenhuma falha, cancelamento ou teste ignorado. O servidor da suíte e os testes usaram `REDACT_PORT=4195` em loopback. O recorte `node --test tests/links-*.test.mjs` teve 37 de 37 aprovações. Passaram também `node tests/ocr.mjs` sem requisições durante a leitura offline, as duas variantes de `node portable.mjs --check` com e sem `--links` e `git diff --check`.

No WebKit 26.5 com perfil iPhone 13 de 390 × 844 e rede externa bloqueada, `node tests/webkit-yara.mjs --pages` com `REDACT_PORT=4196` passou em HTTP e no HTML portátil. As varreduras de 1.600 regras duraram 23,47 e 23,52 segundos respectivamente. O ensaio confere layout, navegação, exemplos e análise local. A atualização assinada com service worker e as transferências entre cópias foram exercitadas no Chromium. Faltam ensaios em celulares físicos, leitores de tela e confirmação do canal no GitHub. Não foram reconstruídos o instalador ou a extensão.

### Histórico · 0.8.0 · Central de fontes e proteção brasileira

O relato da 0.8.0 descreve a antiga atualização direta nos navegadores. Na 0.9.0 as consultas de links passam pelo catálogo assinado.

A implementação está na [prévia em loopback](http://127.0.0.1:4196/devnhack-redact/#downloads) e nas variantes HTML. Não houve publicação, envio de commits, ativação de hospedagem ou uso de serviços pagos. O catálogo de regras assinado não mudou. O canal publicado continua separado. Antes de qualquer fluxo de assinatura futuro, conferir a versão de distribuição aprovada, pois o assinador usa a versão de `package.json`.

- **Downloads → Link**. Experimente **Multa falsa**, **Testar golpe do Pix** e **Explicar em linguagem simples**. As novas heurísticas procuram também sinais de entrega, CPF, imposto, trânsito, benefício, falsa central, comprovante e oferta com cobrança. Os exemplos usam servidores fictícios reservados.
- **Central de fontes**. Expanda cada linha para ver a origem, horário da coleta, validade e licença. Excluir uma base a retira da verificação e dos downloads. Incluir de novo pede nova autorização de rede. Uma preferência antiga do PhishDestroy não autoriza novos fornecedores. O cadastro bancário pode ser exportado em JSON com atribuição ODbL. A configuração também fica em **Configurações → Fontes**.
- **Cobertura**. A coleta de 28/12/2026, 21h11 UTC, reúne 126.530 assinaturas distintas de servidores nas três listas de alertas. O Phishunt acrescentou 357 nomes ao conjunto dos dois recortes do PhishDestroy. A lista do Phishunt identifica suspeitas no mesmo servidor. O caminho específico pode ser outro. Os 529 domínios bancários são referências separadas. Coincidência, subdomínio e grafia semelhante são informados separadamente. Uma referência não anula sinais de perigo. As contagens não representam uma taxa de acerto.
- **Conexões reais**. Em um Chromium limpo com saídas restritas, o navegador recebeu quatro HTTP 200 depois do consentimento. Eram pedidos GET aos quatro destinos fixos, sem corpo, cookie, autenticação ou referenciador. Um avanço simulado de sete horas renovou apenas o Phishunt. Após pausa, reabertura offline e análise fictícia, o total externo continuou em cinco. No HTML atualizável, com o manifesto de regras simulado localmente e os dois recortes do PhishDestroy desmarcados, só ocorreram os dois downloads reais do Phishunt e do Banco Central. A reabertura sem rede reconheceu o exemplo de multa. Não foram visitados destinos das listas.
- **Custo e privacidade**. Não há conta, chave, telemetria ou consulta remota por link. Renovar revela IP e dados de conexão ao GitHub e ao Banco Central conforme a seleção. Há consumo de dados e recursos do aparelho. A origem web também pode ver o IP durante a carga. O relógio simulado verifica a lógica de agendamento sem comprovar a disponibilidade futura das fontes. Ausência de alertas não garante segurança.

| Artefato local | Bytes | SHA-256 |
| --- | ---: | --- |
| HTML padrão, índices incorporados | 9.400.572 | `E26D024D60E7155B14AF448FCDCB2B8FB992CF349DBCFFFEECC529B06B6E2AE7` |
| HTML atualizável em `.local/Redact-Atualizavel.html` | 9.400.978 | `13D0351E4C6F8BFFC21643330467BA3B08390787963132153F4CFA0F99F69F0A` |
| Prévia estática em subpasta | 11.743.191 | 64 arquivos conferidos pela montagem |

**Validação 0.8.0.** A rodada final passou em **222 de 222 testes** em 204,82 segundos, sem falhas, cancelamentos ou testes ignorados. Com Node.js 24, gere os dois HTML com `node portable.mjs` e `node portable.mjs --links`. Acrescente `--check` a cada comando para verificar a correspondência. Em outra sessão, mantenha `node server.mjs` ativo em loopback. Configure `REDACT_PORT=4195` nas sessões do servidor e da suíte. Execute `node --test --test-reporter=spec --test-concurrency=2 tests/*.test.mjs` e `node tests/ocr.mjs`. Um teste isolado inicial leu o cache do canal no meio da inicialização. O teste agora aguarda o controle da página e a conclusão da primeira consulta antes de verificar os bytes do cache.

Passaram também os ensaios de OCR local, a conferência dos dois HTML e o WebKit 26.5 com perfil iPhone 13 de 390 × 844, em HTTP e arquivo. A varredura de 1.600 regras demorou 23,06 e 25,11 segundos respectivamente nesse ensaio. A central expandida, a explicação de Pix, o editor e a releitura do PNG foram conferidos sem tráfego externo ou transbordamento. Para repetir, use `node static.mjs --pages --preview` e em outra sessão `node tests/webkit-yara.mjs --pages` com `REDACT_PORT=4196`. O Chromium também foi conferido a 320 px. Continuam pendentes testes com aparelhos físicos, leitores de tela e um conjunto brasileiro rotulado. As versões instaláveis não foram reconstruídas.

### Histórico · primeira entrega local de links · 28/12/2026

As duas listas [PhishDestroy](https://github.com/phishdestroy/destroylist#data-feeds) reúnem 126.173 servidores distintos no índice incorporado. Há sobreposição de 25.554 nomes. Um único fornecedor não equivale a duas confirmações independentes. A comparação é pelo host exato e não acessa o site verificado. O foco no Brasil inclui 21 grupos de referências e padrões de Pix. Não foi medida a eficácia nacional. As listas têm licença MIT. O selo do cache é local e não comprova a procedência dos registros. A atualização não usa contas, chaves de API ou recursos pagos. Só foram alterados arquivos locais, sem alterar o canal assinado ou ativar hospedagem.

| Montagem conferida | Bytes | SHA-256 do HTML |
| --- | ---: | --- |
| `node portable.mjs` · índices incorporados, política original de conexões | 9.341.990 | `3EF08145189342701E1F2708336CC58DE7C1E8E7335F2325CD38447823BB2CC6` |
| `node portable.mjs --links` · opção de renovação em `.local/Redact-Atualizavel.html` | 9.342.213 | `8A975CEC02BEC704F329D0029BDEB04EFCDD46F883525C1AF4E2651FCC66F9AE` |
| `node static.mjs --pages --preview` · 63 arquivos | 11.684.181 | Montagem local em subpasta |

**Conferência das listas.** A coleta inicial e os ensaios de renovação leram exclusivamente arquivos públicos de dados e a licença da fonte. Nenhum servidor listado foi visitado. No Chromium, com perfil temporário e saída limitada, a prévia em loopback obteve dois HTTP 200 sem parâmetros, corpo, cookies, autenticação ou referenciador. Os cabeçalhos de tamanho indicaram 931.293 e 177.572 bytes. A prévia na subpasta também renovou automaticamente só a lista de conteúdo ao simular 13 horas decorridas. Após suspender as consultas, reabrir offline e analisar o exemplo de Pix, o total externo continuou em três pedidos nesse segundo ensaio. O GitHub vê os dados técnicos da conexão ao atualizar. Não foi necessário esperar um dia real nem programar uma tarefa fora do navegador.

**Testes locais.** Na rodada final, **204 de 204 testes passaram** em 200,18 segundos, sem falhas ou casos ignorados, com Node.js 24 e servidor em loopback na porta 4195. Use `node --test --test-reporter=spec --test-concurrency=2 tests/*.test.mjs`, com `REDACT_PORT` igual nas duas sessões. As duas variantes passaram em `--check`. O conjunto de navegador simulou respostas truncadas, relógio de 12 e 24 horas, renovação, pausa, cancelamento em offline estrito, reabertura, integridade do cache e uma coincidência fictícia nas duas listas. Em uma execução preliminar, a verificação do cache do canal de regras falhou uma vez no início de um caso. Não se repetiu no ensaio isolado seguinte. A primeira suíte também acusou uma diferença de CSS durante a montagem. O HTML foi regenerado antes da conferência final.

O WebKit 26.5 emulando iPhone 13 a 390 × 844 passou na subpasta HTTP e em `Redact.html`, inclusive no novo teste de Pix, com as listas visíveis e a explicação aberta sem tráfego de análise ou transbordamento. A varredura de 1.600 regras no mesmo ensaio demorou 20,55 e 24,18 segundos. O Chromium foi conferido a 320 px e no desktop. Atualização com dados reais foi exercitada no Chromium em loopback. A atualização da variante portátil usou respostas simuladas. Faltam testes em aparelhos físicos, leitores de tela e conexões móveis reais. Os pacotes instaláveis não foram gerados de novo.

### Conferência da prévia anterior às listas de links

Com Node.js 24.22.3, use `node portable.mjs --check` e mantenha `node server.mjs` em outro terminal. Execute `node --test --test-reporter=spec --test-concurrency=2 tests/*.test.mjs` com a mesma porta de loopback em ambos. Nesta rodada, foi usada a variável `REDACT_PORT=4195`. Sem a variável, o padrão é 4187.

**170 de 170 testes passaram** em 218,5 segundos, incluindo a nova triagem, privacidade, PDFs, ZIP, imagens, OCR, seleção de regras, autenticação de pacotes sintéticos, instalação em subpasta, cache, CSP e isolamento. Os [testes ponta a ponta](../tests/check.test.mjs) corroboram a releitura do PNG com verificação independente dos blocos, CRC, fim do arquivo, orientação, resolução, tamanho do fluxo RGB e ausência dos marcadores fictícios. A validação de pixels do editor continua ativa. O teste de 320 px cobre toque, teclado, foco, limpeza e explicação sem rede desde a abertura. Portais e área de transferência foram simulados. Nenhum portal recebeu dados de casos.

- Com o servidor desktop, `node tests/ocr.mjs` passou, assim como `node tests/clamav-real.mjs` com o ClamAV local 1.5.5, base diária 28224 já disponível e dois arquivos benignos. Nenhum temporário adicional foi encontrado. O alerta de extensão dupla continuou visível após uma varredura sem detecções.
- Com `node static.mjs --pages --preview`, rode `node tests/webkit-yara.mjs --pages` apontando `REDACT_PORT` para 4196. O WebKit 26.5 com perfil iPhone 13 de 390 × 844 passou em HTTP local e arquivo portátil, com rede bloqueada após a carga. O teste de 1.600 regras levou 27,1 e 22,0 segundos, respectivamente. O mesmo ensaio conferiu link, explicação, configurações, foco e comparação de GPS na cópia. Não houve transbordamento medido. É emulação. Ainda faltam aparelhos físicos e leitores de tela reais.
- Os 22 testes de coletores e do canal passaram em duas rodadas isoladas consecutivas com `fetch` bloqueado e arquivos locais. Na execução paralela a outras suítes, houve uma falha ao liberar o compilador WebAssembly no ensaio do canal. A causa não foi determinada. Não houve alteração de regra ou workflow para contornar a falha.
- A prévia estática somou 8.403.404 bytes em disco. No teste de abertura fria, o servidor respondeu com 12.026.790 bytes sem compressão, incluindo o cache inicial. Uma segunda conferência da edição nº 5 pediu só o manifesto de 295 bytes. A análise da foto, edição e verificação do PNG em offline estrito fizeram zero chamadas HTTP. Mais detalhes em [Pages](PAGES.md).
- No Chromium a 320 px, a árvore de acessibilidade do relatório de link permaneceu idêntica ao abrir Configurações, trocar a política de regras, entrar no catálogo e voltar. O modo estrito bloqueou o botão de abertura do portal. A inspeção da árvore não substitui uma sessão com leitor de tela.

## Referência da distribuição 0.7.0

O editor abre com uma captura fictícia. Use-a para testar o fluxo de proteção e exportação sem expor dados pessoais. Para uma visão geral, consulte o [README](../README.md).

**Redact 0.7.0** · A distribuição principal é o [arquivo portátil](../Redact.html) baixado do GitHub e aberto localmente. O editor e o [YARA-X em WebAssembly](YARA-X.md) funcionam sem conta ou instalação. O [ClamAV](CLAMAV.md) é opcional no Windows. O Redact permanece separado do site e não envia indicadores a serviços de reputação.

Na primeira abertura, confira **Downloads → Central de proteção → Atualizações**. O HTML começa em **Offline estrito**. As [opções no computador](atualizacoes.png) e [no celular](atualizacoes-mobile.png) permitem autorizar a consulta ao GitHub ou transferir um JSON assinado sem consulta. Confira o estado da base antes e depois de recarregar a página. O navegador pode isolar ou descartar o armazenamento em `file:`.

A [Central de proteção](protecao.png) mostra a assinatura da base nº 5, a edição 20261227 do YARA Forge e a data da última consulta. A seleção inclui **5.280 regras** de 11 origens. São 3.907 de oito coleções do [YARA Forge Core](FORGE.md), 117 do [Bartblaze](BARTBLAZE.md), 1.240 da [ReversingLabs](FONTES-REGRAS.md) e 16 da DevnHack. Desse total, 931 procuram certificados sinalizados. A data mais recente de alteração de regra informada pelas fontes selecionadas é 25/12/2026. Isso não determina a cobertura de ameaças recentes.

Confira a [Central no celular](central-mobile.png), a [busca no catálogo](regras.png), as [fontes no computador](fontes.png) e [no celular](fontes-mobile.png). Em **Downloads → Arquivo**, alterne os modos. Com todas as fontes ligadas, são 1.600 regras na Essencial, 3.600 na Avançada e 5.280 na Profunda. Em **Fontes e regras → Fontes**, desligue uma origem e confira o total. Teste o perfil fictício. A análise concluída mantém a identificação das fontes efetivamente usadas mesmo após mudar a configuração. Limpar a sessão restaura o modo sugerido e todas as origens. [Contagens e critérios por modo](YARA-X.md#o-que-as-regras-procuram).

## Prévia de desenvolvimento para o Pages

A versão de distribuição continua em **0.7.0** e o par público de referência continua na **edição nº 5**. A prévia web é local. A preparação dessa prévia não implantou um site. A verificação posterior no GitHub Actions está registrada em [Manutenção da base](#manutenção-da-base). Os números superiores usados nos testes pertencem a chaves descartáveis.

Com Node.js 24.22.3, execute `node static.mjs --pages --preview` e abra a [prévia na subpasta do projeto](http://127.0.0.1:4196/devnhack-redact/#downloads). Para gerar somente a pasta, use `node static.mjs --pages`. O resultado fica em uma pasta nova dentro de `.local/`. A saída tem 54 arquivos e foi comparada byte a byte com uma segunda montagem. As duas entradas do canal ficam fora do cache inicial de 50 recursos. Os outros dois arquivos são o service worker e a licença do projeto.

1. Em **Downloads**, confira o número da base na Central. Com as consultas ativas, clique em **Atualizar agora**. Quando a mesma edição já estiver ativa, a única leitura do canal será um manifesto de 295 bytes no caso da edição nº 5.
2. Selecione **Atualizações → Offline estrito**. Recarregue a página e confirme a preferência. Depois do primeiro carregamento completo, fique sem rede e use **Testar YARA-X**. O exemplo deve disparar o aviso de gerenciamento de dispositivo. Também é possível importar um pacote assinado sem consulta.
3. Na web, o navegador pode acessar a hospedagem para carregar ou renovar o editor e revelar o IP, mesmo com as consultas desativadas. Para evitar conexões desde a abertura, prefira o HTML portátil em modo estrito. O ClamAV do computador está disponível apenas com o auxiliar local.
4. Consulte a [avaliação do Pages](PAGES.md) para volume de tráfego, limites, riscos da origem compartilhada, revisão de código aprovada, testes e reversão. Antes de assinar continuamente, revisar acesso à branch principal e os workflows. Separar a verificação das fontes sem chave do diagnóstico eventual da assinatura. Publicação e diagnóstico dependem de autorização própria.

## Abrir a aplicação

**Para testar a edição web**, use a [prévia estática nesta máquina](http://127.0.0.1:4193/#downloads). Se estiver desligada, `node static.mjs --preview` recria a pasta `.local/web/` e inicia a prévia. Clique em **Testar YARA-X** e confira o alerta sobre o perfil fictício de gerenciamento de celular. O mesmo fluxo está disponível no [HTML portátil](../Redact.html), sem servidor. [Entrada no celular](yara-mobile.png) · [Resultado no celular](yara-mobile-result.png) · [Resultado no desktop](yara-desktop.png).

**Para testar o antivírus**, abra **Abrir Redact.exe** na pasta do projeto. Na janela de controle, mantenha o servidor aberto. Em **Downloads → ClamAV local**, confira a base. Use o exemplo fictício ou escolha um arquivo e clique em **Verificar com ClamAV**. Veja a [tela do resultado](clamav.png) e a [interface estreita emulada](clamav-mobile.png).

**Para usar só o editor e a triagem**, abra [Redact.html](../Redact.html) no Chrome. A versão portátil contém código, marca, fontes e licenças. Funciona desde a primeira abertura sem rede ou servidor e não acessa o motor nativo.

**Para desenvolver**, abra o PowerShell na pasta `devnhack-redact/` com Node.js 24 disponível e execute o comando abaixo.

```powershell
node server.mjs
```

Abra [o editor local](http://127.0.0.1:4187/). Use Ctrl+C no terminal de desenvolvimento para encerrar. O processo escuta somente em 127.0.0.1. Um telefone físico não acessa esse endereço do computador. Além dos recursos públicos e da página de teste, o servidor aceita solicitações específicas do Redact para consultar o motor, atualizar as bases e verificar bytes. O iniciador já abre o servidor e não é necessário executar os dois métodos juntos.

- Na primeira visita ao servidor, espere a indicação **Disponível offline** em **100% local**. O navegador pode apagar o cache conforme a política de armazenamento. A versão portátil independe dele.
- O código de referência está em `public/`. Após alterar um módulo, recarregue a página para ativar a versão nova do cache. Se a versão antiga continuar aberta, feche a aba e abra novamente. Use somente dados fictícios durante o desenvolvimento.
- Para atualizar a cópia portátil, rode `node portable.mjs`. O gerador recria `Redact.html` com o conteúdo da pasta pública, as licenças e uma política de segurança que restringe conexões aos dois endereços públicos do canal. Execute `node portable.mjs --check` para comparar a distribuição, byte a byte, com o resultado esperado sem gravar arquivos. A lista de distribuição fica em `resources.mjs`. O empacotador aceita os imports nomeados estáticos usados pelo projeto.
- A aplicação e o servidor não exigem npm. Os testes visuais e de integração precisam do Playwright e de um Chromium local.

[Editor](editor.png) · [Celular emulado](celular.png) · [Conferência do PNG](verificacao.png) · [Downloads](downloads.png) · [Relatório](triagem.png) · [Link no celular](link-mobile.png) · [Resultado do link](link-mobile-result.png)

## Roteiro de conferência

1. Em **Imagem**, observe a linha de inspeção sobre o exemplo fictício. O movimento termina sozinho e respeita a opção de movimento reduzido. Há duas áreas protegidas e um IP pendente. Em **Metadados**, confira a existência de texto e data incorporados, sem revelar valores.
2. Volte a **Conteúdo**, use **Detectar com OCR** e localize o IP pelo nome da linha. Ajuste a sugestão pelos cantos ou pelo lápis e confirme em **Proteger**. A ação **Proteger tudo** confirma as pendências do recorte.
3. Desenhe outra tarja sobre o nome fictício. Escolha entre Sólido, Matrix, Glitch, Terminal e DevnHack. O estilo muda a seleção e as próximas tarjas. **Aplicar a todas** altera as tarjas confirmadas do recorte. Use a mão para mover a imagem ampliada, o recorte para escolher a área final e a ferramenta T para inserir uma anotação. Anotações são visíveis.
4. Em **Verificar e exportar**, confira a imagem reaberta a partir do PNG, os resultados automáticos, eventuais alertas e a orientação de revisão. Toque na prévia para ver em tamanho real. Marque a confirmação humana para habilitar **Baixar PNG** ou **Copiar**. Uma verificação obrigatória que falhe bloqueia a saída.
5. Em **Texto e código**, use o exemplo de log. O mesmo e-mail vira o mesmo identificador dentro do trabalho. Selecione outro trecho no original e use **Proteger seleção**. A lista permite localizar e remover substituições. Um segredo reconhecido que continue exposto impede a exportação. Revise os demais alertas na cópia relida.
6. Em **Lote**, escolha mais de um arquivo. Abra **Revisar** em cada linha, confirme as proteções e use **Verificar** e **Adicionar ao lote**. O ZIP fica disponível depois da aprovação individual de todos os itens. Uma edição posterior invalida a aprovação daquele membro. Os nomes são neutros, a numeração de substituições recomeça em cada arquivo e o ZIP não tem senha.
7. Em **Downloads**, teste o arquivo fictício com extensão dupla. Confira o alerta, SHA-256, comparação com uma referência igual e outra diferente e uma lista TXT sintética com o mesmo hash. Descarte a lista e teste **Limpar análise**. Ctrl+O seleciona um arquivo nesta aba. Enter compara o hash ou verifica o link no campo em foco.
8. Selecione **Link** e use o exemplo para ver o servidor após o @. Experimente um endereço fictício inválido e outro com HTTP. Volte aos editores. A análise foi descartada, as edições anteriores permanecem na sessão.
9. Use a lixeira **Limpar sessão** e confirme. A imagem, o texto, a fila, a lista, os históricos e os resultados são descartados em conjunto. A ação não apaga downloads ou itens que já estejam na área de transferência do sistema.

Arrastar, colar e escolher arquivos funcionam no editor. V seleciona, R desenha uma tarja, C recorta, T anota, H move a visão e F ajusta o zoom. Com a imagem em foco, Enter inicia ou aplica uma área, setas movem, Alt + setas redimensionam, Shift aumenta o passo e Esc cancela. Ctrl+Z desfaz, Ctrl+Shift+Z refaz e Ctrl+Enter abre a revisão. A ajuda e o teclado ficam no cabeçalho.

## Privacidade e alcance da verificação

- O editor e a triagem inicial funcionam sem conta, anúncios, telemetria, upload ou OCR remoto. O cache da interface inclui 39 recursos públicos. Há um cache técnico separado para o horário da consulta e até duas bases assinadas. Se o usuário autorizar, o HTML portátil armazena a opção, a última tentativa e um histórico técnico das bases em armazenamento local e IndexedDB. As consultas ao GitHub revelam o IP ao distribuidor. A atualização web usa dois caminhos fixos independentes do arquivo, sem cookies, parâmetros, referência de navegação ou corpo enviado. O segundo só é lido se o manifesto autenticado indicar uma edição nova. O servidor pode ver o IP da conexão. Não se criam registros de trabalho em localStorage, sessionStorage, IndexedDB, cookies ou logs.
- O YARA-X trabalha no navegador em um worker temporário. Se o motor falhar, o resultado mostra análise incompleta e preserva os avisos das outras etapas. Não há fallback para uma API externa.
- Em Downloads, o botão **Verificar com ClamAV** envia os bytes a um processo local, sem o nome de origem. O motor usa temporários e tenta removê-los ao terminar. O relatório pode exibir um hash ou servidor sensível. O aplicativo não consulta serviços de reputação. A preparação e a atualização das bases usam internet e informam dados técnicos aos distribuidores. Consulte as [fronteiras de privacidade](CLAMAV.md).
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

A triagem permite um arquivo de até 256 MiB no desktop, 64 ou 128 MiB no celular e até 1 GiB no ClamAV opcional, lista local de até 4 MiB ou link HTTP(S) de até 4.096 unidades UTF-16. Um resultado sem alertas não comprova segurança. As notas técnicas de [imagem e PNG](IMAGEM.md), [OCR](OCR.md), [texto e ZIP](TEXTO.md) e [Downloads](DOWNLOADS.md) descrevem as APIs, as condições de recusa e os limites de cada núcleo.

## Manutenção da base

O [workflow semanal de manutenção](AUTOMACAO.md) e o [canal público de dados](../canal/manifest.json) permitem atualizar o HTML portátil sem hospedar o editor. A tarefa está configurada para terça-feira, às 08h37 UTC. Quando executada, deve consultar os fornecedores, comparar a revisão, validar os dados e, em caso de mudança, solicitar a assinatura. A emissão de futuras bases exige o segredo `REDACT_RULES_KEY`. Sem a chave, o fluxo normal pode encerrar com um aviso sem publicar. O mantenedor não deve enviar a chave ao repositório. A configuração foi autorizada pelo titular e concluída pelo utilitário de ativação. A rotina paralela de emissão local foi desativada. A montagem do site e o auxiliar do desktop leem o mesmo par público de arquivos da pasta `canal/`.

Na edição portátil, **Automáticas** habilita a consulta ao canal a cada 24 horas de uso online. O aviso de nova versão do aplicativo depende de uma revisão assinada e a substituição do HTML é manual. Nas edições servidas em loopback, o canal padrão continua sendo o da própria pasta. Confira o [detalhamento da atualização e dos limites](YARA-X.md#atualizações-automáticas).

A assinatura é ancorada pela chave pública do aplicativo. A chave privada local da revisão permanece na área ignorada e fora dos pacotes. O GitHub Actions recebeu uma cópia no segredo do repositório. O acesso de escrita e as mudanças nos workflows exigem revisão contínua. Não é necessário distribuir chave privada a um usuário final.

### Conferência remota em 28/12/2026

Foram executados dois testes manuais do workflow na `main` da revisão `7cae6ea`, em executores padrão `ubuntu-24.04`. O GitHub Pages permaneceu desativado.

- Na [validação das fontes](https://github.com/Otaviosgit/devnhack-redact/actions/runs/52360184691), o job `validar` concluiu que o canal estava atualizado. Os jobs de assinatura e gravação foram ignorados.
- No [diagnóstico da chave](https://github.com/Otaviosgit/devnhack-redact/actions/runs/52360403229), com `testar_chave=true` e `publicar=false`, os jobs `validar` e `assinar` passaram. O executor assinou um desafio e conferiu a prova com a chave pública do Redact. O job `atualizar` foi ignorado como previsto.
- Em uma leitura anônima da API pública, o cliente autenticou o manifesto da edição nº 5 com um único GET. Uma conferência independente baixou o pacote, verificou a correspondência com o manifesto, confirmou a integridade e contou 5.280 regras com as próprias do aplicativo.

As duas execuções foram disparadas por `workflow_dispatch`. Para verificar o agendamento, procurar uma execução com evento `schedule` no [histórico do workflow](https://github.com/Otaviosgit/devnhack-redact/actions/workflows/regras.yml?query=event%3Aschedule). Para verificar a escrita, esperar uma mudança real nas fontes, confirmar os três jobs e conferir a nova edição nos dois arquivos públicos. Os diagnósticos não criaram commits ou novas edições.

### Proteção da branch em 28/12/2026

A API do GitHub indicou a `main` como protegida e confirmou que as três [regras efetivas](https://github.com/Otaviosgit/devnhack-redact/rules/30729027) se aplicam à branch sem exceções. A [nova execução de diagnóstico](https://github.com/Otaviosgit/devnhack-redact/actions/runs/52361539005) passou na validação das fontes e na prova de assinatura. A gravação foi ignorada com `publicar=false`. O canal permaneceu na edição 5, a revisão no GitHub continuou em `7cae6ea` e o Pages permaneceu desligado.

Em um repositório local descartável com dados fictícios, um clone raso produziu um único commit de um pai e avançou a branch alterando apenas os dois JSON. A simulação confere o formato do envio. A permissão de escrita do bot no GitHub ainda depende da primeira mudança real. A consulta pública sem token confirmou o estado ativo, sem registro de evento `schedule` naquele momento. Veja [como acompanhar a agenda](AUTOMACAO.md#conferir-a-agenda-sem-credenciais).

## Validação anterior à prévia Redact & Check

Ambiente Windows x64, Node.js 24.22.3 para desenvolvimento, Node.js portátil 24.24.0, Playwright 1.62.1 e Chrome 159.0.8154.113 em contextos efêmeros. ClamAV, runtime de desktop e bases ficaram na pasta local ignorada pelo Git. Nenhum serviço foi instalado no sistema. Todos os arquivos de teste são sintéticos e benignos. A partir de `devnhack-redact/`, com o servidor em execução, rode os comandos abaixo em outro terminal.

```powershell
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
```

O auxiliar `tests/browser.mjs` procura o Playwright resolvível no projeto ou no runtime do Node. Usa um Chromium já disponível. Se necessário, defina `REDACT_BROWSER` com o caminho de um executável Chromium de teste. O endereço padrão é 127.0.0.1 na porta 4187. A variável `REDACT_PORT` pode definir outra porta, igual nos dois terminais.

**Passaram os 136 testes da aplicação, os 22 dos coletores e do canal e a suíte de OCR.** Os ensaios separados com WebKit, ClamAV real e iniciador ficam fora dessa contagem. O motor YARA-X real faz parte da suíte principal. O teste de duas abas foi corrigido para manter a aba da segunda instalação visível antes de aguardar a consulta automática. A repetição integral da suíte principal terminou sem falhas ou testes ignorados. Nesta conferência os coletores usaram dados públicos disponíveis localmente, com `fetch` externo bloqueado.

| Conjunto | Casos | Evidência |
| --- | ---: | --- |
| Imagem e diálogo de verificação | 11 | Dois PNGs idênticos byte a byte com diferenças apenas em EXIF, XMP, RGB invisível e pixels cobertos. Um pixel opaco alterado fora da tarja muda o resultado. Oito orientações, bordas, recorte, transparência, adulteração com CRC recalculado, conteúdo após IEND e bloqueios. |
| Editor gráfico | 6 | Mouse, teclado, eventos de colagem e arraste sintéticos, gestos de toque, ferramentas, cinco estilos, OCR revisável, download e reabertura do PNG com conferência dos pixels. |
| Texto e empacotamento | 13 | Repetições, segredos, Unicode, valores inválidos, limites, mapeamentos isolados e leitura independente do ZIP. |
| Fluxos integrados | 4 | Edição manual, código literal, rejeição de entradas, download e reabertura exata do TXT, lote misto PNG e TXT, CRC e conteúdo dos dois membros, invalidação individual e limpeza. |
| Offline e portátil | 5 | Comparação da versão portátil com as fontes e as licenças, abertura de Redact.html sem carga anterior, reabertura com rede desligada, ausência de envios, cache inalterado após editar e limpar, metadados sem valores, bloqueio de rascunhos e correção de trecho manual. |
| Próximas etapas | 6 | Cinco testes de CLI de texto e um teste do manifesto e da ação da extensão com API simulada. |
| Arquivos | 15 | Assinaturas de formato, indicadores de documentos, casos de falso alerta, lista, hash independente, amostras truncadas, falha de leitura, limites e cancelamento. |
| ZIP e Office | 6 | Estruturas fictícias, nomes internos, macros, cabeçalhos divergentes, caminhos, limites, criptografia e tamanhos declarados. Sem extração. |
| Links | 7 | Servidor normalizado, ocultação de credenciais, parâmetros e caminhos, endereços inválidos, caracteres de controle, download suspeito, encurtadores e redirecionamentos. |
| Interface Downloads | 6 | Teclado, toque, troca entre editores, cancelamento, lista, cópia simulada, encerramento da sessão, DOM e armazenamento. Rede interceptada após a carga inicial. Os testes de portátil e cache também exercitam a aba. |
| ClamAV simulado | 9 | Entrada binária, parâmetros, assinatura do arquivo, limpeza de temporários, relatório incompleto, alertas simulados, timeout e motor ausente. Não mede a eficácia de detecção. |
| API de loopback | 8 | Origem, host, autorização de uso único, validade, tamanho, ocupação, descarte e falhas sem diagnóstico bruto. |
| ClamAV na interface | 7 | Motor simulado no navegador. Ação explícita, referências alteradas, falha de limpeza, detecção, troca de arquivo, estado da base e atualização sem amostras. |
| Regras YARA-X | 4 | Compilação do motor real, 16 regras próprias, controles positivos e negativos, isolamento, repetição e múltiplas correspondências. |
| YARA-X na interface | 5 | Demonstração, toque e teclado, hash, troca de arquivo, WebAssembly ausente, integridade do binário, cancelamento e tempo esgotado. |
| Edição web | 4 | Lista de distribuição e licenças, prévia sem API, CSP aplicada no HTML, modo estrito após recarregar e reabertura offline na raiz e em subpasta com o servidor desligado. |
| Montagem do Pages | 2 | Fonte congelada, par assinado com chave descartável, divergências recusadas antes da escrita, renovação só de dados e desativação da emissão paralela. |
| Transferência ao ClamAV | 1 | Fluxo grande com processo simulado, verificação de SHA-256 e limpeza da cópia. |
| SHA-256 em blocos | 4 | Vetores independentes, partes, cancelamento e limites de leitura. |
| Catálogo | 6 | Autoria em cada alerta, estrutura cumulativa, catálogo só com regras próprias, assinatura, adulteração, limites, leitura por blocos e busca. |
| Central de proteção | 3 | Teclado e toque, fontes e licenças, filtros, desativação de todas as fontes externas, limpeza, análise real Profunda e preservação do relatório ao mudar a seleção. |
| Atualização automática | 1 | Duas subpastas, sem cabeçalhos especiais. Versões fictícias 5 → 6 → 8, troca entre as leituras, cancelamento, recusa de adulteração e recuo, ensaio do motor, 23 e 25 horas simuladas, duas abas e recuperação offline. |
| Canal portátil | 3 | GitHub simulado com chaves efêmeras, consentimento, 23 e 25 horas, assinatura da versão, conteúdo alterado, recuo, campo extra, funcionamento real da regra de teste, importação, exportação e ausência de IndexedDB. |

Ensaios adicionais, independentes da contagem da tabela, podem ser repetidos pelos comandos abaixo. O teste de origem requer o cache das regras públicas ou acesso ao repositório do fornecedor. Os dois últimos exigem o ClamAV já preparado e o servidor do desktop. Para 1 GiB, reserve pelo menos 3 GiB livres.

```powershell
node --test --test-concurrency=1 regras/*-teste.mjs
node tests/webkit-yara.mjs
node tests/capacidade.mjs
node tests/clamav-sinal.mjs
node tests/clamav-real.mjs
node tests/capacidade.mjs --clamav
```

Os ensaios dos coletores cobriram a ReversingLabs (5), o Bartblaze (5) e o YARA Forge (6). Foram confirmadas a procedência, as licenças, a rejeição de pacotes ou dados inconsistentes e a compilação do material selecionado. O Forge teve nove regras excluídas por avisos de desempenho ou de seleção de padrões e 185 avisos remanescentes detalhados em [FORGE.md](FORGE.md). Os três modos compilaram sem erros no motor da distribuição. Cada conjunto de uma origem em cada modo também compilou de forma independente. O controle positivo da atualização usa uma regra inerte somente no pacote de teste, fora do total do produto. Os seis ensaios do canal incluem a ausência do segredo, o diagnóstico com chaves descartáveis e a repetição da compilação. A validação das origens públicas com as permissões do fluxo confirmou a edição nº 5 sem gerar proposta. Os testes da aplicação não precisaram de credenciais nem de um serviço remoto. Nenhum job foi disparado no GitHub durante a validação local.

O [ensaio com ClamAV 1.5.5](CLAMAV.md) passou com a base diária 28224. Dois arquivos sintéticos foram verificados pelo navegador, sem gravação de respostas no cache ou temporários adicionais ao final. Na verificação adicional da 0.6.0, o motor também reconheceu uma assinatura sintética em uma base de teste totalmente separada. O iniciador foi verificado sem janela, inclusive com o servidor real. No ensaio extra de 1 GiB da 0.6.0 o motor real recebeu texto sintético pelo navegador, retornou sem detecção em cerca de 65 segundos, confirmou o hash e não deixou temporários adicionais. O YARA-X não foi usado nesse tamanho.

A suíte específica de OCR local conferiu as três áreas do exemplo e mais 40 áreas sintéticas. Cobriu fundos claros e escuros, textura lateral, JPEG, quatro famílias de fonte, cancelamento e isolamento. Houve zero requisições durante a leitura offline. São amostras controladas e o número de acertos não estima a precisão em documentos reais.

A interface foi exercitada em desktop e em celular emulado de 390 × 844 com eventos de toque, além de inspeção de larguras menores. Os downloads dos testes foram reais em área temporária do navegador isolado. A integração com a área de transferência foi simulada para preservar o conteúdo do sistema.

**WebKit 26.5** · O comando `node tests/webkit-yara.mjs` usa o WebKit 2336 do Playwright em `.local/webkit/runtime`. Para o cenário do Pages, use a prévia na porta 4196, defina `REDACT_PORT=4196` no processo de teste e execute `node tests/webkit-yara.mjs --pages`. No perfil emulado de iPhone 13 (390 × 844), a análise Essencial reconheceu o exemplo com 1.600 regras nos dois formatos, sem rolagem horizontal ou tráfego após o toque. O teste do WebKit bloqueia service workers. A instalação, a atualização do canal e a reabertura offline foram verificadas em Chromium. Esses ensaios não reproduzem um telefone físico.

No Chromium, a reabertura offline foi confirmada após desligar o servidor. A prévia estática foi testada na raiz e em subpasta. O relatório coube nas larguras de 320, 360, 390, 412, 768, 820, 900, 1.024 e 1.310 pixels. No portátil sem rede, a Profunda com 5.280 regras levou 6,5 segundos no desktop e a Essencial levou 3,4 segundos no perfil com toque para o exemplo fictício. No desktop o modo Avançada reconheceu o marcador inerte no fim de arquivos de 128 MiB e 256 MiB com 3.600 regras. A conferência dos hashes foi independente. Os dois ensaios levaram cerca de 6,0 e 7,5 segundos. Os tempos são pontuais, sujeitos à carga local.

## Pacotes de referência da 0.7.0

Os valores abaixo identificam a distribuição de referência anterior. Para conferir o HTML desta prévia local, use a medida no início do guia.

As distribuições foram geradas somente na pasta do Redact. Os ZIPs foram conferidos entrada por entrada. O teste `node iniciador/compilar.mjs --pacote` extraiu a nova edição Windows, reaproveitou os componentes oficiais locais e iniciou o servidor com as bases ainda pendentes. Os pacotes anteriores foram preservados. O ZIP estático usa `./regras/empacotar-web.ps1`. O ZIP Windows usa `./iniciador/empacotar.ps1` após `node iniciador/compilar.mjs`. Os ZIPs são artefatos locais e não integram o repositório. As somas abaixo são históricas e identificam os arquivos da geração anterior à prévia para o Pages. Os ZIPs não foram reemitidos durante o desenvolvimento da prévia. O HTML de trabalho foi regenerado localmente e conferido com `node portable.mjs --check`. Seu SHA-256 nesta revisão é `A857626E6FA9D217AE7485B4E41E00A12808B1CA2CC891DE8A8C4F9536FD8DDB`.

| Arquivo | Conteúdo | SHA-256 desta geração |
| --- | --- | --- |
| `Redact-Web-0.7.0.zip` | 42 arquivos estáticos, sem API nem executável | `31D6600325D7F2E4BF69EBB1DA002F1B8ACF84E29D4D6CDBD57787EB72330DCD` |
| `Redact.html` | Aplicação portátil com base inicial, motor e licenças | `24D9475391B32FA9F96C3EDBD4796FF3FE19BEC065EC474630E89AE1E065504C` |
| `Redact-Windows-x64-0.7.0.zip` | 50 arquivos com iniciador de avaliação, sem ClamAV e bases pré-instalados | `0434B08855A7D57F013E44DFAC74D987E3C04745AF4E63F0389C4C59943D400B` |

Para encerrar as prévias, interrompa os respectivos processos de desenvolvimento. Para voltar à edição anterior, preserve esta pasta e use o pacote anterior extraído em outro diretório. Não misture recursos de versões diferentes nem reutilize a mesma porta enquanto uma instância estiver rodando. O cache da aplicação pode ser removido nas configurações do navegador para a origem de teste.

## Próximas etapas e pendências

- Em cada nova origem, revisar as condições de cada origem, inclusive créditos completos em alertas DRL e licenciamento das adaptações do Signator em CC BY-SA 4.0. Avaliar os avisos de compilação, as políticas de retirada de assinaturas e a revisão independente da chave e do canal.
- Validar a janela gráfica e a preparação em uma máquina Windows limpa. O iniciador de avaliação não é assinado digitalmente. Planejar assinatura, manutenção dos componentes, revisão de licenças e testes em outras instalações antes de distribuir. Não baixamos nem executamos malware. Não houve consulta real a serviços de reputação.
- O titular decide se quer manter o processamento de arquivos estritamente local ou estudar uma integração licenciada com consentimento por consulta. A API pública do VirusTotal não foi incorporada. A revisão de QR codes, mensagens e planilhas fica no [roteiro](DOWNLOADS.md#próximas-propostas-por-prioridade).

- Validar em aparelhos físicos com Safari no iOS e Chrome no Android, no Firefox, com leitores de tela e com as permissões nativas de copiar imagem e texto. Ampliar a matriz de OCR, formatos de câmera e memória de dispositivos modestos. Medir tempo e consumo real da compilação das regras. Confirmar o limite de 128 MiB em aparelhos com memória suficiente. Não há estimativa de eficácia em malware real.
- A [CLI experimental](../proximas/cli/README.md) lê texto UTF-8 por pipe. Por padrão só conta ocorrências. A opção explícita `--sanitizar` gera uma cópia com verificação. Imagem e OCR na CLI ainda ficam para uma etapa futura.
- A [extensão experimental](../proximas/extensao/README.md) inclui um lançador Manifest V3 e um comando de preparação local. Não solicita permissões sobre sites. A ação foi testada por simulação. A extensão não foi instalada nem exercitada em navegador real.
- As licenças originais de Archivo e IBM Plex Mono estão em `public/assets/fonts/`. Os ícones Lucide usados no editor têm o aviso em `public/assets/lucide-LICENSE.txt`. O YARA-X mantém o aviso BSD-3-Clause em `public/assets/yara-x/LICENSE.txt`. A versão portátil conserva os textos das licenças.
