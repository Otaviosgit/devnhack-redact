# ClamAV no navegador · Windows x64

**Como experimentar** — Abra **Abrir Redact.exe** na pasta extraída. Em **Verificar arquivo → ClamAV local**, confira a base. Depois de escolher um arquivo ou usar o exemplo fictício, clique em **Verificar com ClamAV**. Ao terminar, use **Encerrar** na janela de controle. A análise não exige terminal, conta, assinatura de serviço ou chave de API.

![Relatório de um exemplo benigno com alerta de extensão dupla preservado depois da análise pelo antivírus](clamav.png)

## Primeira configuração

- Use Windows x64 com .NET Framework 4.8. Extraia o pacote inteiro para uma pasta local gravável, privada, sem sincronização ou compartilhamento. Reserve ao menos 1,5 GiB e espaço adicional para atualizações e temporários. O iniciador desta prévia ainda não possui assinatura digital. Use apenas uma cópia de procedência conhecida.
- Se faltarem componentes, **Baixar e configurar** baixa o Node.js 24.24.0 e sua licença quando necessário, mais o [ZIP oficial do ClamAV 1.5.5](https://github.com/Cisco-Talos/clamav/releases/expanded_assets/clamav-1.5.5). A verificação usa os tamanhos e hashes fixos em [Preparacao.cs](../iniciador/Preparacao.cs), conferidos com os ativos do fornecedor e os [SHA-256 do Node.js](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt). Nenhum componente é recebido de um endereço informado pelo navegador. É possível reutilizar o ZIP oficial previamente obtido, com o nome `.local/clamav-1.5.5.win.x64.zip`. O pacote permanece na máquina e não instala serviço residente. Se as dependências já estiverem presentes, essa etapa não baixa nada.
- A janela de controle abre o navegador padrão em [127.0.0.1:4187/#downloads](http://127.0.0.1:4187/#downloads). Outra aplicação ocupando a porta impede essa abertura. O iniciador confirma a prontidão pelo canal privado do próprio processo. Se você já estiver usando esta prévia em outra porta, pode continuar naquela aba.
- A primeira base e as atualizações exigem **ClamAV local → Atualizar bases**. O [FreshClam](https://docs.clamav.net/manual/Usage/SignatureManagement.html) recebe as bases oficiais e testa seu carregamento. Pode levar alguns minutos. A atualização automática das regras YARA-X da edição web não alcança as bases do ClamAV. Estas continuam sob controle manual. Com a base local diária de até três dias e o auxiliar ativo, é possível verificar sem internet. O navegador precisa conseguir acessar o loopback mesmo sem internet.
- A opção de atualizar só atualiza as assinaturas. Versões do motor e runtime foram fixadas para esta revisão. Acompanhe a [política de suporte](https://docs.clamav.net/faq/faq-eol.html) e as correções dos fornecedores antes de qualquer distribuição. Uma nova versão requer atualizar e rever os hashes, limites e testes.
- O [HTML portátil](../Redact.html), a extensão e uma página estática hospedada em outro domínio não têm acesso ao executável. A edição web e o HTML mantêm a [triagem YARA-X](YARA-X.md) e as funções de edição offline. O pacote nativo atual é para o próprio PC Windows x64, sem exposição da porta na rede ou acesso por outro aparelho.

## Quais dados saem do navegador

| Ação | Destino | Conteúdo |
| --- | --- | --- |
| Escolher arquivo, arrastar, comparar hash, verificar link, editar e exportar | Memória da aba | A triagem inicial não aciona o motor nem consulta terceiros. |
| Expandir **ClamAV local** | Auxiliar em 127.0.0.1 | Consulta local de versão e disponibilidade. Sem arquivo. |
| **Verificar com ClamAV** | Auxiliar em 127.0.0.1 e processo local clamscan | Bytes do arquivo, sem nome ou caminho de origem. Nenhuma consulta a serviços de reputação. |
| **Baixar e configurar** | Node.js, GitHub e distribuição de ativos | Dados técnicos de conexão, como IP. Sem arquivo de trabalho ou hash de análise. |
| **Atualizar bases** | DNS e rede de distribuição oficial do ClamAV | IP de rede, versões, identificação do atualizador, plataforma e informações técnicas do computador. O [código do FreshClam](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/libfreshclam/libfreshclam_internal.c#L569-L595) descreve o identificador aleatório no agente HTTP. Nenhuma amostra de usuário acompanha o pedido. |

Os arquivos do usuário não são transmitidos pela internet pelo Redact. Isso não controla o antivírus residente, o teclado, as extensões, os backups e as pastas sincronizadas do computador. As bases e o estado do FreshClam permanecem em `.local/db`. O motor usa uma cópia temporária e pode criar componentes extraídos em `.local/temporarios`. A limpeza é tentada ao terminar, inclusive após falha. Queda de energia, interrupção forçada e bloqueios podem deixar resíduos. O descarte não é apagamento físico seguro. Use **Cancelar varredura** para pedir a interrupção durante a releitura, a transferência ou a análise. Descartar o relatório ou trocar o arquivo também cancela a solicitação. O auxiliar pede o encerramento do processo quando detecta a desconexão. A liberação dos arquivos pode demorar. A resposta antiga não é aplicada ao próximo trabalho.

## Resultado e proteções

A interface preserva os sinais da triagem. O exemplo `recibo.pdf.js` ilustra isso. Mesmo sem detecção na varredura, continua havendo um nome enganoso. **Nenhuma ameaça detectada** vale para a cópia lida, o motor, os limites e a base usados. Não comprova segurança. Diante de um alerta, mantenha o arquivo fechado e procure orientação. O aplicativo não executa, exclui, move, desinfeta ou coloca o original em quarentena.

[O cliente](../public/ui/clamav.js) consulta o estado antes do envio, relê o arquivo e confere a correspondência SHA-256. Acima de 64 MiB, a releitura é incremental, em blocos de 1 MiB. O navegador usa o próprio arquivo como corpo binário do POST, sem adicionar nome de origem ou campos de formulário. O [servidor](../server.mjs) só escuta em IPv4 loopback. A [API](../local/api.mjs) exige host exato, metadados de mesma origem e cabeçalho próprio. Os POSTs ainda exigem Origin exata e autorização efêmera de uso único, por até 60 segundos. Sem CORS aberto, URLs externas, caminhos fornecidos pelo usuário ou argumentos de shell. São barreiras contra páginas de terceiros, não autenticação contra outros processos locais ou uma máquina comprometida.

A API aceita um arquivo de 1 byte a 1 GiB, sem multipart, com tamanho declarado. O teto é de entrada. A API grava os blocos em uma pasta privada de nome aleatório e calcula o SHA-256 enquanto recebe os bytes. Antes da cópia exige espaço para o tamanho informado mais uma margem de 128 MiB. O scanner pode exigir espaço adicional para arquivos internos. Cada processo de servidor aceita uma análise ou atualização por vez. As respostas privadas não entram no service worker nem no cache HTTP. O [adaptador](../local/engine.mjs) verifica a distribuição instalada antes de invocar o scanner ou o atualizador. Usa processo separado com parâmetros fixos e apenas as bases oficiais na varredura de produção. A verificação do cabeçalho do banco é preliminar. O motor ainda precisa carregar as bases e entregar relatório coerente. Não é exposto o [socket TCP do clamd](https://docs.clamav.net/manual/Usage/Scanning.html#clamd).

A resposta sem detecção exige o SHA-256 do motor igual ao calculado pelo auxiliar, leitura positiva, versão compatível, tamanho coerente e ausência de alertas ou falhas. A aba confere o hash retornado com o da triagem. Arquivos minúsculos, conteúdo encriptado, limites de leitura, hash divergente, falha de limpeza e ausência de bases podem dar **Verificação inconclusiva**. Os limites do [adaptador](../proximas/cli/antivirus.mjs) variam conforme o tamanho da entrada.

| Origem | Entrada | Limite por componente | Limite total do scanner | Varredura | Processo |
| --- | --- | --- | --- | --- | --- |
| Navegador no Windows e [CLI experimental](../proximas/cli/ANTIVIRUS.md) | Até 64 MiB | 80 MiB | 256 MiB | 60 s | 120 s |
| Navegador no Windows | Acima de 64 MiB até 1 GiB | 1.025 MiB | 1.536 MiB | 180 s | 240 s |

O auxiliar reserva até 180 segundos para receber o arquivo. As opções oficiais [max-filesize e max-scansize](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/docs/man/clamscan.1.in#L234-L238) limitam o trabalho do scanner. O total inclui o contêiner e os componentes descompactados. O Redact fixa ainda 5.000 arquivos e profundidade de 12 níveis. Um arquivo de 1 GiB pode atingir limites internos e terminar sem conclusão. A análise por YARA-X tem limites próprios. Para arquivos fora da cobertura do navegador, confira a indicação de análise parcial antes de solicitar o ClamAV.

O FreshClam tem até cinco minutos. A interface limita tentativas de atualização a uma por 15 minutos por processo e respeita as [restrições do distribuidor](https://docs.clamav.net/faq/faq-freshclam.html#http-error-codes).

## Custos e chaves individuais

O [ClamAV](https://docs.clamav.net/) é disponibilizado sob GPLv2. O scanner local não cobra por arquivo. O pacote de avaliação chama o programa separado e não inclui as bases ou os binários do motor. Preserve as licenças e faça nova revisão antes de publicar. Há custo de armazenamento, memória, conexão e manutenção das versões.

Chaves pessoais separariam as cotas, mas continuariam expondo ao provedor o indicador consultado e os metadados da requisição. Uma chave na página pode ser lida por código que tenha acesso à página. Não há campo de API, chave embutida nem armazenamento de credenciais. A [API pública do VirusTotal](https://docs.virustotal.com/reference/public-vs-premium-api) restringe o uso comercial e certos fluxos empresariais, mesmo com chaves individuais. Consulte a [comparação](DOWNLOADS.md) antes de considerar um provedor. O Redact funciona sem ele.

## Validação reproduzível

Os comandos são para manutenção. O uso cotidiano é pela interface. Rode na raiz do Redact com Node.js 24, Chrome e Playwright disponíveis para testes. Em Windows, `node iniciador/compilar.mjs` recompila a janela. O teste de integração do iniciador exige que a porta 4187 esteja livre, o motor preparado e a base atualizada.

```powershell
node iniciador/compilar.mjs --testar
node iniciador/compilar.mjs --integracao
node tests/clamav-sinal.mjs
```

Com o servidor aberto por **Abrir Redact.exe**, o teste abaixo usa um perfil descartável de navegador.

```powershell
node tests/clamav-real.mjs
```

O transporte pode ser testado sem instalar nem executar o ClamAV. O comando a seguir gera bytes sintéticos no navegador e aciona um processo de teste local que lê a cópia em blocos, calcula seu SHA-256 e devolve um relatório simulado. Use uma pasta de trabalho de teste com pelo menos 3 GiB livres para o ensaio de 1 GiB.

```powershell
node --test tests/clamav-grande.test.mjs
$env:REDACT_TEST_GIB='1'
try { node --test tests/clamav-grande.test.mjs } finally { Remove-Item Env:REDACT_TEST_GIB }
```

- Os ensaios de 65 MiB e 1 GiB passaram pelo Chromium até o auxiliar via loopback com verificação independente de hash e limpeza. O processo filho foi simulado. Isso mede o transporte e as salvaguardas de integridade. Uma análise completa de 1 GiB com assinaturas reais permanece sujeita aos limites acima. Os testes de cancelamento cobriram a conexão interrompida, o processo em curso e a troca de arquivo.
- Foram verificados dois arquivos fictícios benignos com ClamAV 1.5.5 e as bases oficiais, incluindo a diária 28224. A resposta coincidiu com o SHA-256 dos arquivos. O alerta de extensão dupla permaneceu. Não restaram temporários adicionais e o cache não incluiu as respostas locais. O botão **Atualizar bases** acionou o FreshClam real e retornou confirmação de atualização sem iniciar varredura nem enviar arquivo de usuário.
- O teste adicional `node tests/capacidade.mjs --clamav` passou no Chromium com um arquivo sintético de exatamente 1 GiB pelo servidor de loopback. O ClamAV 1.5.5 com a base diária 28224 retornou sem detecção, com SHA-256 correto e sem novos temporários após a análise. Foram cerca de 52 segundos desde a escolha, incluindo o cálculo e a releitura do hash, a transferência local, a análise e a limpeza. Este caso de texto repetitivo não representa uma previsão para pacotes complexos.
- Um ensaio isolado criou uma única [assinatura SHA-256](https://docs.clamav.net/manual/Signatures/HashSignatures.html) de um texto inofensivo para confirmar a detecção positiva pelo motor real. A base temporária foi descartada e não é usada pelo produto. As falhas e as telas de alerta foram exercitadas por simulação. Não usamos malware, nem medimos taxa de detecção.
- O iniciador foi compilado e exercitado sem janela. O teste abriu e encerrou o servidor real. As rotinas de instalação, recusa de conflitos, verificação de tamanho e hash, cancelamento e limpeza receberam ensaios locais. O download oficial e a preparação desta máquina foram feitos separadamente da janela. Ainda falta testar a experiência gráfica completa em uma instalação Windows limpa. O leiaute estreito foi emulado no navegador.
- Para gerar um ZIP de avaliação sem dados de trabalho, use `./iniciador/empacotar.ps1` no PowerShell após recompilar. A montagem usa uma lista explícita e confere os arquivos de saída individualmente. Nenhum artefato foi publicado. O teste opcional `node iniciador/compilar.mjs --pacote` exige o ZIP oficial em `.local`, o Node portátil com sua licença e a porta 4187 livre. Ele extrai o ZIP do Redact em pasta temporária, entrega os componentes oficiais locais à rotina de primeira configuração e inicia o servidor resultante. O teste passou e o estado inicial indicou corretamente a ausência de bases. A preparação não acionou a rede nesse ensaio.
