# Regras públicas da ReversingLabs

Os três modos da versão 0.6.0 preservam a coleção da revisão 0.5.0, obtida no o [repositório oficial de assinaturas YARA da ReversingLabs](https://github.com/reversinglabs/reversinglabs-yara-rules/tree/e0a0be54aa1e11ccfd6854e4f19e9476f328fd84). Os 310 arquivos de regras produzem **1.240 identificadores públicos distintos**. As regras próprias do Redact são contabilizadas à parte. A contribuição dessa origem para cada modo pressupõe a fonte habilitada. Consulte a [composição completa do catálogo](YARA-X.md#o-que-as-regras-procuram).

## Alcance

| Diretório na origem | Regras | O que indica uma correspondência |
| --- | ---: | --- |
| `certificate` | 931 | Dados de certificado em uma lista de atenção |
| `ransomware` | 249 | Padrões associados a famílias de ransomware |
| `backdoor` | 30 | Padrões associados a acesso não autorizado |
| `trojan` | 10 | Padrões classificados como trojans |
| `infostealer` | 8 | Padrões associados a coleta indevida de dados |
| `virus` | 8 | Padrões associados a vírus |
| `downloader`, `exploit`, `pua` e `rootkit` | 4 | Um indicador de cada grupo |

Os diretórios da fonte orientam a classificação. Os 309 padrões de programa podem cobrir variações de uma mesma família. As condições das regras adicionais começam por um teste do cabeçalho MZ em 1.218 casos e do cabeçalho ELF em 22 casos. Quatro condições também contêm alternativas fora do teste inicial, por isso o Redact preserva a avaliação da base inteira para qualquer cabeçalho. A cobertura varia conforme o formato do arquivo. O número total de regras não representa uma taxa de detecção ou o número de ameaças diferentes.

Os **931 indicadores de certificado** são informativos. Na [lista original](https://github.com/reversinglabs/reversinglabs-yara-rules/blob/e0a0be54aa1e11ccfd6854e4f19e9476f328fd84/yara/certificate/blocklist.yara), 37 descrições mencionam vazamento e as demais mencionam uso relacionado a software malicioso. Uma correspondência pode ser um falso positivo. O módulo procura metadados de assinatura e não estabelece a confiança na cadeia de certificados ou a identidade do fabricante. A própria fonte aponta riscos de interpretação em arquivos com falhas de integridade e certificados autoemitidos. Confira a procedência antes de decidir e use um antivírus independente.

## Origem e licença

- A [revisão de referência](https://github.com/reversinglabs/reversinglabs-yara-rules/commit/e0a0be54aa1e11ccfd6854e4f19e9476f328fd84) é de 3 de novembro de 2025. A consulta da ramificação `develop` nesta preparação devolveu a mesma revisão. A data de verificação do catálogo ou assinatura do pacote pode ser posterior à última alteração das regras no fornecedor.
- A [licença MIT da ReversingLabs](https://github.com/reversinglabs/reversinglabs-yara-rules/blob/e0a0be54aa1e11ccfd6854e4f19e9476f328fd84/LICENSE) autoriza modificação e redistribuição com manutenção do aviso de copyright e da permissão. O texto integral acompanha o catálogo no campo `license`. Preserve-o em todas as edições.
- As 1.240 regras declaram a ReversingLabs como autora e fonte, status `RELEASED` e compartilhamento `TLP:WHITE`. O importador recusa alterações desses metadados, termos novos na fonte, diretivas fora dos módulos aceitos e mudanças na licença raiz. O campo de compartilhamento não substitui a licença.
- A primeira obtenção do acervo e a consulta explícita de atualização acessam a API pública do GitHub e, se preciso, o serviço de arquivos do próprio GitHub. O mantenedor expõe os dados normais da conexão. Nenhum token, arquivo de usuário ou indicador associado a uma varredura é necessário. A coleta não integra a página do navegador.

## Como reproduzir localmente

Na raiz de `devnhack-redact/`, com Node.js 24, execute separadamente os comandos necessários.

| Comando | Efeito |
| --- | --- |
| `node regras/fontes.mjs` | Usa a revisão fixa e reutiliza o cache de manutenção. A primeira execução precisa de rede se os dois arquivos da revisão ainda não existirem. |
| `node regras/fontes.mjs --refresh` | Consulta a revisão corrente em `develop` e seu manifesto. Se o arquivo da revisão já existir, confere-o sem baixar novamente todo o pacote. |
| `node --test regras/fontes-teste.mjs` | Exercita a revisão fixa já presente no cache, sem rede. |

O ponto de entrada [fontes.mjs](../regras/fontes.mjs) exporta `buildCatalog({refresh=false}={})`. A função retorna o texto unificado, o índice das regras, a revisão, sua data UTC (`sourceDate`) lida de `commit.committer.date` no catálogo atualizado ou fixada com a revisão de referência, o texto da licença e a URL de origem. A linha de comando ainda salva esse objeto em `.local/fontes/catalogo.json` após as validações. Esses comandos **não publicam arquivos**. Cabe à etapa de distribuição manter a licença, validar o novo pacote e assinar apenas uma versão aprovada.

A pasta `.local/fontes/` permanece dentro da área privada ignorada pelo Git. O empacotador deve obter apenas os dados necessários ao produto, sem incluir o cache de origem ou o ambiente de manutenção. A verificação de uma fonte nova pode falhar por indisponibilidade da rede, cota de API, mudança de licença ou incompatibilidade do motor. Nesse caso, preserve a última distribuição aprovada e investigue a causa.

## Conferências técnicas

1. [fontes-origem.mjs](../regras/fontes-origem.mjs) limita as origens HTTPS, recusa redirecionamentos, impõe limites de tempo e tamanho e confere a lista de arquivos antes de solicitar a revisão. Aceita somente licença, documentação de origem e assinaturas YARA distribuídas nos dez diretórios conhecidos. A leitura USTAR usa memória, sem extrair caminhos para o disco nem executar arquivos do fornecedor.
2. Os identificadores Git de cada arquivo devem coincidir com o manifesto. O SHA-256 adicional do conjunto fixo é `33fdbe072477e36f98dc907b673eb083a020cf11e26a280d9276651181f1d924`. O cálculo percorre os caminhos ordenados e agrega caminho, byte nulo, SHA-256 hexadecimal do conteúdo e quebra de linha. O SHA-256 da licença é `8ac378a5a6716e1aef984c2ea50cbeb28d9a2f0a871846875245f71a02d023fc`. Revisões novas dependem da origem HTTPS e da conferência com o manifesto publicado. Esse processo não autentica pessoalmente o autor de um commit.
3. O importador normaliza as quebras de linha, reúne os imports `pe` e `elf` e conserva as expressões de busca. Rejeita nomes duplicados ou corpos iguais após a normalização de finais de linha, inclusive sob outro identificador. Não tenta provar equivalência entre expressões diferentes. Os critérios de aceitação interrompem a preparação se o formato mudar.
4. Conforme recomendação do compilador YARA-X 1.25.0, 932 referências a `pe.number_of_signatures` passaram a usar `pe.signatures.len()`. O [parser da versão distribuída](https://github.com/VirusTotal/yara-x/blob/ae2d36586f36726d268d634437ec23c701d941f2/lib/src/modules/pe/parser.rs#L2385-L2386) define o campo antigo pelo tamanho da mesma lista. Veja a [documentação do módulo PE](https://virustotal.github.io/yara-x/docs/modules/pe/).
5. O mesmo WebAssembly usado pelo Redact compilou as 1.240 regras em conjunto, sem erros. Oito avisos de padrões iguais dentro de regras preexistentes foram mantidos para não alterar suas condições. Outros tipos de aviso exigem revisão. Um cabeçalho PE sintético sem entrada, código ou assinaturas ativou a sonda de leitura de PE com lista de assinaturas vazia. Um texto inerte não ativou a sonda. Nenhum dos dois ativou as regras reais de ameaça. A sonda existe exclusivamente no teste.
6. Os cinco testes opcionais cobrem integridade e compatibilidade, truncamento, manifesto e revisão divergentes, alteração conjunta de licença e identificador, permissão de compartilhamento, autoria, diretiva inesperada e duplicatas. A versão fixa e a consulta explícita produziram o mesmo JSON de 3.677.809 bytes, SHA-256 `28dbd431cc4b1551dfa743dc52c0e795800aa7dcd6207c40b07c54ca769ce0df`.

Esses ensaios usam somente entradas sintéticas e benignas. Não validaram um certificado real listado, uma assinatura Authenticode não vazia ou uma amostra de malware. Não medem sensibilidade, especificidade ou eficácia de uma família de detectores. A última revisão disponível em uma fonte pública também pode ser antiga apesar da atualização automática do Redact.
