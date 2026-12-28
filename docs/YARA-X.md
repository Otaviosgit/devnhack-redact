# Verificação privada no navegador

O Redact 0.7.0 inclui o [YARA-X para WebAssembly](https://github.com/VirusTotal/yara-x/tree/ae2d36586f36726d268d634437ec23c701d941f2/js-wasm) 1.25.0, [3.907 regras via YARA Forge](FORGE.md), [117 do Bartblaze](BARTBLAZE.md), [1.240 regras públicas da ReversingLabs](FONTES-REGRAS.md) e [16 regras do projeto](../public/core/yara-rules.js). A análise funciona no navegador, sem instalar aplicativo, abrir conta, fornecer chave ou pagar por consulta. O pacote não inclui o serviço VirusTotal nem acessa sua API.

## Experimente com um arquivo fictício

1. Em **Downloads → Arquivo**, toque em **Testar YARA-X**. O texto da demonstração contém marcadores de um perfil de gerenciamento de celular. Não é necessário baixar ou instalar um perfil.
2. Confira **Não abra agora** e o aviso sobre gerenciamento ou certificado raiz. A regra reconhece sinais que também podem aparecer em perfis legítimos. Antes de aceitar um perfil, confirme a procedência com a organização por um canal conhecido.
3. Toque em **Limpar análise** e depois em **Escolher arquivo** para selecionar um download dentro do limite exibido. O Redact lê um arquivo por vez e nunca inicia o programa associado.
4. Confira o formato provável, os avisos, o estado do YARA-X e os limites. Compare o SHA-256 com uma referência oficial para a mesma versão. **Nenhuma regra coincidiu** significa que os padrões avaliados não apareceram. **Análise incompleta** indica que o motor não pôde concluir. Nenhuma dessas respostas comprova que o arquivo é seguro.
5. Na edição Windows x64, **Verificar com ClamAV** é uma segunda análise opcional. Essa ação envia os bytes ao auxiliar de loopback do próprio computador. Consulte [ClamAV local](CLAMAV.md) para entender temporários, preparação e atualização das assinaturas.

<p align="center">
  <img src="yara-mobile.png" alt="Escolha do arquivo em uma tela de celular emulada" width="320">
  <img src="yara-mobile-result.png" alt="Regra que identificou o perfil fictício no próprio navegador" width="320">
</p>

[Ver o resultado em tela grande](yara-desktop.png)

## O que as regras procuram

Na **Central de proteção**, a recomendação inicial usa a indicação de celular, toque e memória do navegador. A seleção é cumulativa. Com todas as origens ativas, a base assinada nº 5 de 28/12/2026 tem **5.280 regras distintas por identificador**. Delas, 931 procuram certificados sinalizados, sem verificar a validade da assinatura. A quantidade de regras não equivale a uma taxa de detecção.

| Origem | Essencial | Avançada | Profunda |
| --- | ---: | ---: | ---: |
| DevnHack | 16 | 16 | 16 |
| ReversingLabs | 1.240 | 1.240 | 1.240 |
| Bartblaze | 17 | 89 | 117 |
| Malpedia Signator | 115 | 782 | 1.621 |
| Signature Base | 115 | 371 | 962 |
| SEKOIA | 14 | 536 | 597 |
| ditekSHen | 14 | 409 | 418 |
| Mandiant | 0 | 0 | 140 |
| Volexity | 35 | 118 | 130 |
| WithSecure | 20 | 24 | 24 |
| elceef | 14 | 15 | 15 |
| **Total** | **1.600** | **3.600** | **5.280** |

Os oito últimos conjuntos vêm do [YARA Forge Core de 27/12/2026](https://github.com/YARAHQ/yara-forge/releases/tag/20261227). O campo de modificação mais recente entre as regras aceitas é de 25/12/2026. A ReversingLabs continua na revisão de 03/11/2025. A data da coleta, a modificação de uma regra e a consulta ao canal são eventos distintos.

O [seletor local](../regras/selecao.mjs) preserva a cobertura anterior e compara identificadores e corpos sem metadados. A comparação é conservadora e assinaturas diferentes ainda podem procurar a mesma ameaça. Nos dois primeiros modos, o seletor ordena as regras adicionais pela prioridade do coletor, data, tamanho do bloco e custo estimado dos módulos. Reserva cerca de um terço das vagas para repartir entre origens elegíveis e usa um teto flexível por origem para evitar concentração. Ferramentas de uso duplo entram apenas na Profunda e geram um aviso que pede contexto. Todos os blocos escolhidos rodam sobre o arquivo inteiro dentro do limite do navegador, independentemente de sua extensão.

A Essencial é sugerida no celular e em computadores com até 2 GiB informados. A Avançada é sugerida nos demais computadores. A Profunda inclui todas as regras habilitadas e pode demorar ou exigir mais memória. A recomendação pode ser alterada a qualquer momento fora de uma leitura.

Em **Fontes e regras**, [busque por identificador, autor ou categoria](regras.png), selecione **Via YARA Forge** ou filtre só as regras ativas. Em **Fontes**, consulte as [origens e licenças](fontes.png), desmarque um fornecedor ou reative todos. Alterações valem para o próximo arquivo e não refazem o relatório já emitido. Ao limpar a sessão ou recarregar a página a seleção volta ao padrão. As 16 regras próprias permanecem ativas. A seleção não é salva nem enviada. Todos recebem o mesmo pacote público.

### Regras próprias

| Grupo | Regras | Indícios considerados |
| --- | ---: | --- |
| PDF | 3 | Ação automática com script, anexo com ação de abertura ou envio de formulário |
| HTML | 2 | Campo de senha com destino externo ou marcas de aplicativo HTML com acesso a automação |
| RTF e Office | 4 | Objetos atualizáveis, referências remotas, macros de abertura e atualização de dados |
| Atalhos, programas e scripts | 4 | Recurso remoto, ícone externo, pedidos de privilégio com transferência ou sinais de download e execução |
| Celular e acesso remoto | 3 | Perfis de gerenciamento ou certificados raiz, permissões combinadas em pacotes Android e compartilhamento de recursos em conexão remota |

A análise por padrões pode tanto alertar sobre conteúdo legítimo quanto deixar passar uma ameaça. As regras veem os bytes disponíveis no arquivo e não extraem contêineres, decifram conteúdo nem executam programas. As limitações são importantes, por exemplo, em documentos Office compactados, APKs, perfis binários e PDFs com objetos comprimidos. O [inspetor estrutural](DOWNLOADS.md) é uma verificação adicional com limites próprios.

## Limites, tempo e memória

O teto de análise depende dos recursos que o navegador informa. Em dispositivos móveis com memória desconhecida ou inferior a 6 GiB o padrão é 64 MiB. Em celulares que informam pelo menos 6 GiB são 128 MiB. No desktop são 256 MiB por padrão, com redução para 128 MiB quando a memória informada não passa de 4 GiB e 64 MiB até 2 GiB. O navegador pode ocultar ou arredondar esses dados e o sistema pode fechar uma aba por falta de memória antes do limite.

O indicador mostra a etapa, o tempo e o volume lido. O custo real varia conforme o arquivo e a seleção de regras. A preparação das regras ocorre em cada análise, em um worker novo. No pacote Windows, um arquivo acima do limite do navegador até 1 GiB passa só pela leitura do nome e do SHA-256 integral em blocos. O relatório indica que o YARA-X não rodou. Cabe ao usuário acionar o ClamAV local.

## Caminho dos dados

- O navegador lê o arquivo selecionado, analisa o nome e a estrutura e calcula o SHA-256 em memória. O mesmo buffer é transferido para um [Web Worker](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) descartável. O código do worker vem da distribuição, sem inserir nome, conteúdo ou texto fornecido pelo usuário no script.
- O [worker](../public/core/yara.js) descompacta o módulo local, verifica o SHA-256 do Wasm, inicializa o motor e compila as regras fornecidas pelo Redact. O scanner limita a uma ocorrência por padrão e solicita limite interno de 15 segundos. Um temporizador externo de 45, 90 ou 150 segundos (Essencial, Avançada e Profunda) encerra o worker se ele não responder. Cancelar a análise ou mudar de ferramenta também interrompe o worker. Os limites de tempo dependem do agendamento do navegador.
- A resposta do worker só contém estado e identificadores de regras. O relatório usa orientações em português e os metadados públicos da regra, incluindo autoria. O nome do arquivo e os fragmentos encontrados não aparecem na resposta. A transferência de memória e o encerramento do worker não asseguram apagamento físico imediato de todas as cópias internas.
- A edição web estática aplica `connect-src 'none'` à página. O HTML portátil permite, em `connect-src`, apenas os dois caminhos da API definidos em [channel.js](../public/core/channel.js). A aplicação inicia com essas consultas desligadas. O navegador pode compilar o binário com [`wasm-unsafe-eval`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src), sem liberar `unsafe-eval` para JavaScript. A versão de desktop permite conexões à própria origem para a interface do ClamAV. Nenhuma análise aciona consultas de reputação.
- O primeiro acesso web transfere o código, o motor, as fontes, a marca e outros recursos públicos. O servidor de hospedagem pode ver dados técnicos de conexão, como o IP. O aplicativo não envia os arquivos selecionados, nomes, resultados ou hashes para a internet. O cache offline guarda os recursos públicos, a hora da última consulta bem-sucedida e, quando disponíveis, a base atualizada e a anterior. A versão web não expõe o auxiliar do Windows.

## Atualizações automáticas

### Arquivo portátil no navegador

O **Redact.html** aberto por `file:` inicia em **Offline estrito**. Em **Downloads → Central de proteção → Atualizações**, o usuário pode autorizar **Automáticas** e desativar a consulta depois. A primeira consulta é imediata se houver conexão, a página estiver visível e o motor estiver livre. O Redact verifica a elegibilidade ao reabrir, retomar a aba, recuperar a rede e a cada 15 minutos. O intervalo de 24 h conta desde a tentativa anterior, mesmo em caso de falha. **Atualizar agora** antecipa essa tentativa. A aba fechada não executa tarefas. O histórico registra a base inicial e eventos recentes, sem resultados de análises.

Os únicos destinos de consulta pelo HTML são os caminhos `canal/manifest.json` e `canal/regras.json` em `https://api.github.com/repos/Otaviosgit/devnhack-redact/contents/`. Usamos a [API de conteúdo do GitHub](https://docs.github.com/en/rest/repos/contents) via GET com CORS e o formato bruto, sem parâmetro, corpo, credencial ou referência. Redirecionamentos são recusados. O GitHub pode receber [IP e dados técnicos](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) e [limitar consultas por IP](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). O manifesto assinado tem limite de 4 KiB e só uma edição posterior requer a segunda consulta, de até 7 MiB. O aplicativo nunca segue um endereço fornecido pelo pacote.

A preferência e a tentativa mais recente usam armazenamento local associado ao caminho do aplicativo. Apenas dados técnicos, históricos de revisão e as bases públicas entram no IndexedDB. Alguns navegadores [limitam o armazenamento de arquivos locais](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage). A atualização pode valer apenas para a aba atual. Mover o HTML ou limpar os dados do navegador pode reiniciar o consentimento e a proteção contra recuo para a base embutida. O comando **Limpar sessão** descarta os trabalhos e as opções de análise. Para transferir a última base, use **Base assinada e histórico → Exportar** e depois **Importar** no destino.

### Edições servidas por HTTP local ou HTTPS

O [cliente de atualização](../public/core/updates.js) pede ao [service worker](../public/sw.js) que consulte apenas `assets/rules/feed.json` na própria origem. A consulta usa GET, sem cookies, autorização, parâmetros, corpo ou referência. Ela acontece ao abrir a edição web online pela primeira vez e volta a ser elegível após 24 horas. Há novas conferências de elegibilidade ao retomar a aba, reconectar ou a cada 15 minutos. A página precisa estar visível e ociosa. Navegadores sem service worker continuam com a base incluída. **Atualizar agora** antecipa a consulta.

Cada edição possui um número crescente, data, revisão, contagem e SHA-256 do pacote comprimido. O aplicativo usa a chave pública incorporada e [Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/verify) para verificar ECDSA P-256 e SHA-256. O [leitor](../public/core/catalog.js) recusa inconsistências de integridade, contagem, descrição e tamanho. A troca de licença, de canal ou o recuo de uma data de origem interrompe a atualização. O candidato precisa compilar na Profunda, deixar um controle benigno sem alertas e disparar apenas a regra prevista em um perfil sintético. Se o usuário iniciar uma leitura durante o ensaio, ela tem prioridade. Após aprovação, o aplicativo tenta gravar antes de trocar. No HTML portátil, se a persistência falhar, a nova edição pode ser usada em memória com aviso. O relatório aberto continua associado à revisão que o gerou. Versões antigas são recusadas. Se uma cópia em cache for corrompida, o cliente tenta a anterior e depois a incorporada.

A assinatura protege o pacote de regras em relação à chave incorporada. A confiança na página e na chave pública ainda depende da origem do aplicativo. A base inicial acompanha a edição. O campo opcional de versão do aplicativo é assinado junto com a revisão. O aviso só oferece a página fixa do repositório. A substituição do aplicativo continua manual. A edição Windows consulta o pacote de sua própria pasta. Em uma distribuição instalada, o responsável precisa entregar o novo arquivo do canal para essa pasta. A atualização das assinaturas do ClamAV continua independente e explícita.

### Operação do mantenedor

O [fluxo do GitHub Actions](AUTOMACAO.md) é independente do computador do mantenedor. A assinatura de novas edições requer configuração inicial do segredo do repositório. A rotina descrita abaixo é uma alternativa de desenvolvimento local para o servidor de loopback e escreve em `public/assets/rules/`. O canal público da cópia portátil usa os arquivos de `canal/`.

1. `node regras/atualizar.mjs --atualizar` consulta as três fontes públicas, verifica integridade, metadados, licenças, duplicatas e sinais de regressão. Cada combinação diferente de modo e fonte precisa compilar de forma independente. Os três modos também são compilados e testados em conjunto, um por vez. A edição anterior é mantida se qualquer etapa falhar. Novos termos, recuos de data, uma perda de mais de 10% em uma fonte ou de mais de 5% no total exigem revisão. Consulte [Forge](FORGE.md), [Bartblaze](BARTBLAZE.md) e [ReversingLabs](FONTES-REGRAS.md).
2. `node regras/atualizar.mjs --vigiar` faz a primeira consulta e depois repete a cada sete dias enquanto o processo estiver ativo. Ctrl+C encerra. Não instala serviço nem agendamento permanente. O processo de manutenção acessa as origens públicas oficiais. Os navegadores que analisam arquivos não fazem essa consulta.
3. A chave privada de avaliação foi criada especificamente para este canal e permanece na pasta local ignorada `.local/assinatura-regras/`. Restrinja o acesso à pasta. Preserve uma cópia protegida separada antes de distribuir. Nunca inclua a pasta privada entre os recursos do site. A perda da chave exige entregar uma nova versão com outra âncora pública. A opção `--inicial` serve para gerar uma nova edição incorporada a partir das revisões de referência. Ela altera os recursos da distribuição. A rotina semanal atualiza somente o arquivo público do canal.
4. A atualização preparada é visível nos servidores locais. Para transportar novos dados para a pasta estática, gere-a novamente com `node static.mjs`. A publicação do site ou do canal depende de autorização e não faz parte de nenhum desses comandos. Sem uma publicação, uma hospedagem externa não recebe as novas versões.

## Distribuição e manutenção

- **Web** · `node static.mjs` gera 42 arquivos em `.local/web/`, incluindo licenças. `node static.mjs --preview` abre um servidor somente de leitura em [127.0.0.1 na porta 4193](http://127.0.0.1:4193/#downloads). O servidor usa uma cópia em memória, exceto pelo canal de regras, que lê diretamente da pasta pública. Reinicie após uma mudança. O endereço só funciona no computador da prévia.
- **Celular** · para acesso direto por link em outro aparelho, é necessária uma hospedagem HTTPS autorizada. Sirva a pasta gerada na raiz ou em subpasta com barra final, sem injetar scripts ou reescrever arquivos. O service worker precisa poder buscar os recursos públicos da própria origem. Não aplique `connect-src 'none'` ao cabeçalho HTTP de `sw.js`. A página e o worker de análise mantêm essa restrição. Confirme **100% local → Disponível offline** antes de interromper a conexão. O navegador pode remover o cache posteriormente. Não houve publicação.
- **Portátil** · `node portable.mjs` gera [Redact.html](../Redact.html) com o motor, código, imagens e licenças. Use `node portable.mjs --check` para conferir a cópia local. A abertura de HTML local pode ser limitada pelo sistema do celular ou por visualizadores de arquivos.
- **Motor** · a distribuição inclui [os bindings e o Wasm compactado](../public/assets/yara-x/engine.js) e o [aviso BSD-3-Clause](../public/assets/yara-x/LICENSE.txt). O comando opcional `node preparar-yara.mjs` é para manutenção. Ele obtém o pacote npm fixado e a licença oficial se ausentes no cache do projeto, verifica SHA-512 do pacote e SHA-256 dos componentes e remove o carregador por URL. O SHA-256 do binário original é `70ae51aa75699b46241156b60f785f0677405ecf99861cca835bb1ac1499028b`. A conferência local detecta divergências entre os componentes. A autenticidade da aplicação completa depende da origem de distribuição.
- **Custo** · nenhum serviço pago ou conta é necessário para analisar um arquivo. O navegador transfere os recursos da aplicação e usa memória e CPU do aparelho. Tráfego, hospedagem e manutenção de uma futura versão pública dependem do provedor e do uso.

## Verificações

Consulte [REVISAO.md](REVISAO.md) para os comandos, versões e limites. Foram usados apenas dados sintéticos benignos. Os ensaios demonstram funcionamento e isolamento nos ambientes testados. Não estimam a taxa de detecção de malware, a precisão em arquivos reais ou a capacidade de todos os celulares.
