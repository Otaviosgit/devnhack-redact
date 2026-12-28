# Verificação opcional com ClamAV

**Complemento opcional para terminal.** Para o uso sem terminal, consulte o [guia do ClamAV no navegador](../../docs/CLAMAV.md). A CLI avulsa procura uma instalação local própria. O auxiliar gráfico reutiliza a rotina de leitura do relatório e passa caminhos internos fixos ao motor portátil.

## Como usar

São necessários Node.js 24.4 ou posterior da série 24, um `clamscan` atualizado compatível com a saída da série 1.5 e uma base oficial local recente. Consulte a [matriz de suporte do motor](https://docs.clamav.net/faq/faq-eol.html) antes de implantar. Versões sem suporte ao hash da entrada podem resultar em verificação inconclusiva.

A partir da raiz do Redact, substitua o nome de exemplo pelo de **um arquivo regular já baixado em disco local**. Use um terminal comum, sem privilégios administrativos. Não execute o arquivo.

```powershell
node proximas/cli/antivirus.mjs --ajuda
node proximas/cli/antivirus.mjs --arquivo ".\amostra-ficticia.bin"
```

- O programa procura o executável em `C:\Program Files\ClamAV\clamscan.exe` no Windows ou `/usr/bin/clamscan` em sistemas POSIX. Se a instalação confiável estiver em outro local, defina `REDACT_CLAMSCAN` com o caminho absoluto do executável. **Nunca aponte essa variável para o download que quer examinar.** O protótipo não autentica o fornecedor do executável.
- Configure o próprio ClamAV para manter as [assinaturas oficiais](https://docs.clamav.net/manual/Signatures.html) no dispositivo. A [atualização por FreshClam](https://docs.clamav.net/manual/Usage/SignatureManagement.html) usa rede e está fora deste fluxo. Nenhum instalador ou atualizador é chamado.
- A opção [`--fail-if-cvd-older-than=3`](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/common/misc.c#L467-L483) rejeita o diretório quando o **CVD ou CLD mais recente** tem mais de três dias. O ClamAV toma a [menor idade entre as bases reconhecidas](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/libclamav/cvd.c#L855-L922). Um componente atualizado pode coexistir com outros desatualizados ou ausentes. Essa verificação não confirma a integridade e a atualidade de todo o conjunto.
- Use armazenamento e diretório temporário locais, privados e sem sincronização. No Windows, confira as [permissões herdadas da pasta temporária](https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights#security-descriptors). O [modo de arquivo do Node](https://nodejs.org/docs/latest-v24.x/api/fs.html#file-modes) não restringe o acesso por usuário no Windows. A CLI não audita essas permissões. Caminhos UNC explícitos não são aceitos. Unidades mapeadas, pontos de montagem, pastas de nuvem ou redirecionamentos do sistema podem sair do dispositivo sem que a CLI consiga identificá-los.
- A mensagem vai para `stderr`. A saída padrão fica vazia. No PowerShell, consulte `$LASTEXITCODE` logo depois da execução.

| Saída da análise | O que fazer |
| --- | --- |
| 0 · nenhuma detecção | O relatório corresponde aos bytes fornecidos e não indica ameaça nas condições da análise. Confirme origem, assinatura do fornecedor e contexto. Não há garantia de segurança. |
| 1 · alerta | Não abra. Pode haver ameaça ou falso positivo. Confirme com o fornecedor por um canal de confiança ou procure apoio de segurança. |
| 2 · inconclusivo | Não abra com base nesse resultado. Verifique motor, base, tipo de arquivo, limites e diretório temporário. Arquivos cifrados podem ter conteúdo que o motor não consegue ler. |

A opção de ajuda também retorna 0 e não realiza análise.

## O que é conferido

O Redact lê até 64 MiB e confere tamanho e estado do arquivo durante a leitura. O [scanner de execução avulsa](https://docs.clamav.net/manual/Usage/Scanning.html#clamscan) recebe os bytes sem o nome ou o caminho do arquivo de origem. Não há shell, serviço residente, porta TCP, atualização automática, conta ou consulta externa. A ferramenta não ordena exclusão, movimentação ou quarentena do original.

- **Windows** — A CLI cria uma cópia binária com nome ASCII aleatório `input-<UUID>.bin` em uma pasta temporária exclusiva e passa seu caminho ao processo com a entrada padrão desativada. O [ClamAV 1.5.5 abre esse arquivo com `O_BINARY`](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/clamscan/manager.c#L437-L504). Isso evita depender da configuração da entrada padrão, que [em modo texto pode converter CRLF em LF e tratar Ctrl+Z como fim de arquivo](https://learn.microsoft.com/en-us/cpp/c-runtime-library/file-translation-constants?view=msvc-170). A cópia substitui a que o próprio motor faria ao receber dados pela entrada padrão.
- **POSIX** — Os bytes seguem por um canal de entrada padrão. O [ClamAV 1.5.5 grava os dados em um temporário](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/clamscan/manager.c#L754-L873) antes de examiná-los.

O adaptador usa os [parâmetros oficiais do clamscan](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/docs/man/clamscan.1.in). Pede alertas de criptografia, formatos corrompidos reconhecidos e limites. Define 80 MiB por componente, até 256 MiB agregados, 5.000 entradas, profundidade 12 e 60 s de tempo de varredura. A chamada termina em até 120 s incluindo o carregamento da base, com no máximo 64 KiB por canal de saída do processo. Os limites são decisões deste protótipo. O motor pode omitir formatos internos sem emitir alerta.

A resposta sem detecções exige o código de saída esperado, versão 1.5.x, confirmação de leitura, base com assinaturas, contagem positiva, coerência do volume lido e ausência de erros ou mensagens extras. O SHA-256 calculado pelo Node é comparado localmente com o SHA-256 produzido pelo motor. Se faltar o hash ou houver divergência, a inspeção fica inconclusiva. Um alerta de ameaça prevalece sobre um relatório incompleto. Alertas exclusivos de limites, criptografia ou corrupção produzem uma resposta inconclusiva.

No Windows as linhas `OK` e `FileHash` devem identificar exatamente a cópia e o resumo deve indicar um único arquivo. Em POSIX o motor pode incrementar o contador duas vezes ao ler `stdin`. Nesse caso o adaptador aceita um ou dois. O [resumo da versão 1.5.5](https://github.com/Cisco-Talos/clamav/blob/clamav-1.5.5/clamscan/clamscan.c#L176-L225) orienta a interpretação. Diferenças de idioma, codificação de caminhos ou formato podem dar origem a resultados inconclusivos.

## Privacidade, custos e limites

A CLI reserva uma pasta temporária exclusiva, pede que o motor a use e tenta descartá-la ao terminar, inclusive após erro ou limite de tempo. Falha na remoção gera aviso e impede a saída 0. Interrupções, bloqueios e falhas do sistema podem deixar resíduos. O comando não faz apagamento físico seguro. O resumo bruto, nomes internos e hashes não são impressos pela CLI. A linha digitada, inclusive o caminho informado pelo usuário, pode constar no histórico do shell e na lista de processos. O caminho temporário pode aparecer nos argumentos do motor. O resultado vale somente para os bytes daquela leitura. O arquivo pode mudar depois.

O [ClamAV é distribuído sob GPLv2](https://docs.clamav.net/#license). A CLI chama o programa instalado separadamente e não redistribui o motor ou a base. A varredura local não usa cotas de uma API. A manutenção do motor e do banco continua necessária, com [regras e limites para download das atualizações](https://docs.clamav.net/faq/faq-freshclam.html#http-error-codes). Reavalie licenças, manutenção e privacidade antes de qualquer empacotamento comercial.

A análise local não controla outros agentes do sistema. O Microsoft Defender, por exemplo, pode transmitir metadados, hashes e amostras conforme as políticas de [proteção na nuvem e envio de amostras](https://learn.microsoft.com/en-us/defender-endpoint/cloud-protection-microsoft-antivirus-sample-submission). O Redact não chama o Defender nem altera suas configurações.

## Testes

```sh
node --test tests/antivirus.test.mjs
```

Sete casos passaram com arquivos benignos criados em subpastas temporárias de `tests/` e um processo simulado em Node. Os dois modos de entrada preservaram bytes como CRLF, Ctrl+Z, NUL e 0xFF. Os testes cobrem ainda parâmetros fixos, divergências de nome, quantidade de arquivos e hash, avisos, alertas, limites, falhas de configuração, ausência de nomes nos diagnósticos e remoção dos temporários após sucesso, alerta, erro e cancelamento por tempo.

O auxiliar do navegador validou esta rotina com o ClamAV real 1.5.5, em Windows x64, com dados benignos e bases oficiais. Não foram validados um ClamAV instalado globalmente pela CLI nem o caminho POSIX com motor real. Confira as [evidências e limitações](../../docs/CLAMAV.md).
