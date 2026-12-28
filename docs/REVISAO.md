# DevnHack Redact · guia de revisão

O editor abre com uma captura fictícia. Use-a para testar o fluxo de proteção e exportação sem expor dados pessoais. Para uma visão geral, consulte o [README](../README.md).

**Redact 0.7.0** · A distribuição principal é o [arquivo portátil](../Redact.html) baixado do GitHub e aberto localmente. O editor e o [YARA-X em WebAssembly](YARA-X.md) funcionam sem conta ou instalação. O [ClamAV](CLAMAV.md) é opcional no Windows. O Redact permanece separado do site e não envia indicadores a serviços de reputação.

Na primeira abertura, confira **Downloads → Central de proteção → Atualizações**. O HTML começa em **Offline estrito**. As [opções no computador](atualizacoes.png) e [no celular](atualizacoes-mobile.png) permitem autorizar a consulta ao GitHub ou transferir um JSON assinado sem consulta. Confira o estado da base antes e depois de recarregar a página. O navegador pode isolar ou descartar o armazenamento em `file:`.

A [Central de proteção](protecao.png) mostra a assinatura da base nº 5, a edição 20261227 do YARA Forge e a data da última consulta. A seleção inclui **5.280 regras** de 11 origens. São 3.907 de oito coleções do [YARA Forge Core](FORGE.md), 117 do [Bartblaze](BARTBLAZE.md), 1.240 da [ReversingLabs](FONTES-REGRAS.md) e 16 da DevnHack. Desse total, 931 procuram certificados sinalizados. A data mais recente de alteração de regra informada pelas fontes selecionadas é 25/12/2026. Isso não determina a cobertura de ameaças recentes.

Confira a [Central no celular](central-mobile.png), a [busca no catálogo](regras.png), as [fontes no computador](fontes.png) e [no celular](fontes-mobile.png). Em **Downloads → Arquivo**, alterne os modos. Com todas as fontes ligadas, são 1.600 regras na Essencial, 3.600 na Avançada e 5.280 na Profunda. Em **Fontes e regras → Fontes**, desligue uma origem e confira o total. Teste o perfil fictício. A análise concluída mantém a identificação das fontes efetivamente usadas mesmo após mudar a configuração. Limpar a sessão restaura o modo sugerido e todas as origens. [Contagens e critérios por modo](YARA-X.md#o-que-as-regras-procuram).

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

- O editor e a triagem inicial funcionam sem conta, anúncios, telemetria, upload ou OCR remoto. O cache da interface inclui 39 recursos públicos. Há um cache técnico separado para o horário da consulta e até duas bases assinadas. Se o usuário autorizar, o HTML portátil armazena a opção, a última tentativa e um histórico técnico das bases em armazenamento local e IndexedDB. As consultas ao GitHub revelam o IP ao distribuidor. A atualização web usa um caminho fixo independente do arquivo, sem cookies, parâmetros ou corpo enviado. O servidor pode ver o IP da conexão. Não se criam registros de trabalho em localStorage, sessionStorage, IndexedDB, cookies ou logs.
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

O [workflow semanal de manutenção](AUTOMACAO.md) e o [canal público de dados](../canal/manifest.json) permitem atualizar o HTML portátil sem hospedar o editor. A tarefa das terças-feiras, às 08h37 UTC, consulta os fornecedores, compara a revisão, valida os dados e, em caso de mudança, solicita a assinatura. A emissão de futuras bases exige o segredo `REDACT_RULES_KEY`. O fluxo recusa a emissão sem ele. O mantenedor não deve enviar a chave ao repositório. O utilitário que transfere o segredo ao Actions requer ação e confirmação do titular. Nesta revisão ele não foi executado. A tarefa semanal local anterior foi encerrada para evitar duas emissões com a mesma série.

Na edição portátil, **Automáticas** habilita a consulta ao canal a cada 24 horas de uso online. O aviso de nova versão do aplicativo depende de uma revisão assinada e a substituição do HTML é manual. Nas edições servidas em loopback, o canal padrão continua sendo o da própria pasta. Confira o [detalhamento da atualização e dos limites](YARA-X.md#atualizações-automáticas).

A assinatura é ancorada pela chave pública do aplicativo. A chave privada local da revisão permanece na área ignorada e fora dos pacotes. A ativação requer uma decisão do titular sobre a custódia da chave e o acesso aos workflows. Não é necessário distribuir chave privada a um usuário final.

## Validação executada

Ambiente Windows x64, Node.js 24.22.3 para desenvolvimento, Node.js portátil 24.24.0, Playwright 1.62.1 e Chrome 159.0.8154.113 em contextos efêmeros. ClamAV, runtime de desktop e bases ficaram na pasta local ignorada pelo Git. Nenhum serviço foi instalado no sistema. Todos os arquivos de teste são sintéticos e benignos. A partir de `devnhack-redact/`, com o servidor em execução, rode os comandos abaixo em outro terminal.

```powershell
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
```

O auxiliar `tests/browser.mjs` procura o Playwright resolvível no projeto ou no runtime do Node. Usa um Chromium já disponível. Se necessário, defina `REDACT_BROWSER` com o caminho de um executável Chromium de teste. O endereço padrão é 127.0.0.1 na porta 4187. A variável `REDACT_PORT` pode definir outra porta, igual nos dois terminais.

**133 testes da aplicação e 21 dos coletores e do canal aprovados, além da suíte de OCR.** Os ensaios separados com WebKit, ClamAV real e iniciador ficam fora dessa contagem. O motor YARA-X real faz parte da suíte principal.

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
| Edição web | 3 | Lista de distribuição e licenças, prévia sem API e reabertura offline na raiz e em subpasta com o servidor desligado. |
| Transferência ao ClamAV | 1 | Fluxo grande com processo simulado, verificação de SHA-256 e limpeza da cópia. |
| SHA-256 em blocos | 4 | Vetores independentes, partes, cancelamento e limites de leitura. |
| Catálogo | 6 | Autoria em cada alerta, estrutura cumulativa, catálogo só com regras próprias, assinatura, adulteração, limites, leitura por blocos e busca. |
| Central de proteção | 3 | Teclado e toque, fontes e licenças, filtros, desativação de todas as fontes externas, limpeza, análise real Profunda e preservação do relatório ao mudar a seleção. |
| Atualização automática | 1 | Chave efêmera, servidor isolado, pacote adulterado, ensaio de ativação, troca de revisão, recusa de repetição, 25 horas simuladas e recuperação offline. |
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

Os ensaios dos coletores cobriram a ReversingLabs (5), o Bartblaze (5) e o YARA Forge (6). Foram confirmadas a procedência, as licenças, a rejeição de pacotes ou dados inconsistentes e a compilação do material selecionado. O Forge teve nove regras excluídas por avisos de desempenho ou de seleção de padrões e 185 avisos remanescentes detalhados em [FORGE.md](FORGE.md). Os três modos compilaram sem erros no motor da distribuição. Cada conjunto de uma origem em cada modo também compilou de forma independente. O controle positivo da atualização usa uma regra inerte somente no pacote de teste, fora do total do produto. Os cinco ensaios do canal incluem a ausência do segredo e a repetição da compilação utilizando chaves descartáveis. A validação das origens públicas com as permissões do fluxo confirmou a edição nº 5 sem gerar proposta. Os testes da aplicação não precisaram de credenciais nem de um serviço remoto. Nenhum job foi disparado no GitHub durante a validação local.

O [ensaio com ClamAV 1.5.5](CLAMAV.md) passou com a base diária 28224. Dois arquivos sintéticos foram verificados pelo navegador, sem gravação de respostas no cache ou temporários adicionais ao final. Na verificação adicional da 0.6.0, o motor também reconheceu uma assinatura sintética em uma base de teste totalmente separada. O iniciador foi verificado sem janela, inclusive com o servidor real. No ensaio extra de 1 GiB da 0.6.0 o motor real recebeu texto sintético pelo navegador, retornou sem detecção em cerca de 65 segundos, confirmou o hash e não deixou temporários adicionais. O YARA-X não foi usado nesse tamanho.

A suíte específica de OCR local conferiu as três áreas do exemplo e mais 40 áreas sintéticas. Cobriu fundos claros e escuros, textura lateral, JPEG, quatro famílias de fonte, cancelamento e isolamento. Houve zero requisições durante a leitura offline. São amostras controladas e o número de acertos não estima a precisão em documentos reais.

A interface foi exercitada em desktop e em celular emulado de 390 × 844 com eventos de toque, além de inspeção de larguras menores. Os downloads dos testes foram reais em área temporária do navegador isolado. A integração com a área de transferência foi simulada para preservar o conteúdo do sistema.

**WebKit 26.5** · O comando `node tests/webkit-yara.mjs` usa o WebKit 2336 do Playwright em `.local/webkit/runtime`. Nesta revisão, foi exercitado no Windows com perfil emulado de iPhone 13, no servidor local de teste (`REDACT_PORT=4195`) e no HTML portátil. O perfil fictício acionou o aviso previsto sem requisições externas, tráfego após o toque ou rolagem horizontal. No modo Essencial, com as 1.600 regras selecionadas, o ensaio web levou 22,6 segundos e o HTML avulso levou 21,0 segundos. Esse ensaio não reproduz um telefone físico.

No Chromium, a reabertura offline foi confirmada após desligar o servidor. A prévia estática foi testada na raiz e em subpasta. O relatório coube nas larguras de 320, 360, 390, 412, 768, 820, 900, 1.024 e 1.310 pixels. No portátil sem rede, a Profunda com 5.280 regras levou 6,5 segundos no desktop e a Essencial levou 3,4 segundos no perfil com toque para o exemplo fictício. No desktop o modo Avançada reconheceu o marcador inerte no fim de arquivos de 128 MiB e 256 MiB com 3.600 regras. A conferência dos hashes foi independente. Os dois ensaios levaram cerca de 6,0 e 7,5 segundos. Os tempos são pontuais, sujeitos à carga local.

## Pacotes da revisão

As distribuições foram geradas somente na pasta do Redact. Os ZIPs foram conferidos entrada por entrada. O teste `node iniciador/compilar.mjs --pacote` extraiu a nova edição Windows, reaproveitou os componentes oficiais locais e iniciou o servidor com as bases ainda pendentes. Os pacotes anteriores foram preservados. O ZIP estático usa `./regras/empacotar-web.ps1`. O ZIP Windows usa `./iniciador/empacotar.ps1` após `node iniciador/compilar.mjs`. Os ZIPs são artefatos locais e não integram o repositório. As somas abaixo referem-se a esta geração.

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
