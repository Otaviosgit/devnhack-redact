# Bartblaze no Redact 0.6.0

## Origem e atribuição

A [publicação de 27/12/2026](https://github.com/bartblaze/Yara-rules/releases/tag/rules-52169879505) traz 147 definições YARA em `rules.yar`. A alteração mais recente declarada nas regras selecionadas é de **03/12/2026**. O campo `sourceDate` usa essa última data para evitar que uma alteração de documentação aparente renovar os detectores.

O [README dessa revisão](https://github.com/bartblaze/Yara-rules/blob/f7ef33949d1dba0c35bbf52ca45aa9ce3ddb6f72/README.md) declara TLP:CLEAR e pede a manutenção dos metadados. A [licença MIT](https://github.com/bartblaze/Yara-rules/blob/f7ef33949d1dba0c35bbf52ca45aa9ce3ddb6f72/LICENSE) exige a preservação do aviso de copyright e da permissão. O catálogo traz a licença integral, incluindo `Copyright (c) 2020 Bart`. Os blocos preservam a seção `meta` de @bartblaze, inclusive os créditos compartilhados com @nsquar3. Qualquer distribuição precisa acompanhar a licença e preservar a atribuição.

| Referência | Valor |
| --- | --- |
| Revisão | `f7ef33949d1dba0c35bbf52ca45aa9ce3ddb6f72` |
| Tag | `rules-52169879505` |
| SHA-256 de `rules.yar` | `5b51004a4b5070cea4da3d190d3e64bc340cf642926dc8a0d4d5c578eb01d31c` |
| Tamanho | 170.142 bytes |

## O que entra na seleção

O coletor aprovou **117 regras independentes**, antes da combinação com as demais fontes e dos filtros de cada modo. Há 20 de acesso oculto, 22 de malware em geral, 9 de roubo de informações, 3 de exploração, 7 de cavalos de Troia, 5 de aplicativos indesejados, 3 de downloads maliciosos, 20 de ransomware e 28 sinais que pedem contexto. Estes últimos recebem a categoria `tool` e prioridade menor. A presença de uma ferramenta de uso legítimo merece revisão e, isoladamente, não comprova infecção.

Das 30 definições deixadas de fora, uma é privada, 17 dependem dela, 9 são informativas genéricas, duas identificam empacotadores e uma carece de categoria. As únicas inclusões de origem `INFO` são os indicadores específicos GrimResource e WinRAR_ADS_Traversal. Cada regra precisa declarar origem, autoria reconhecida, status de lançamento e compartilhamento TLP:CLEAR. Diretivas inesperadas, termos divergentes, metadados críticos duplicados e detectores repetidos interrompem a preparação.

- As condições de Cotx_RAT, EE_Dropper, NikiCert, DefenderControl e REvil_Cert usam a contagem `.len()` do YARA-X em lugar de campos obsoletos do módulo PE. Os padrões e as comparações foram mantidos.
- NikiCert, NikiGo e NikiHTTP só informam o mês. Enquanto o SHA-256 de cada bloco coincidir, a ordenação usa a [revisão dos arquivos de 22/11/2025](https://github.com/bartblaze/Yara-rules/commit/d1fd450ec7c73f71e829d8f39a46e82e73687778). Os dados originais continuam nos metadados.
- SaintBot e OneNote_BuildPath trazem o mesmo valor de `fingerprint` declarado pelo fornecedor. Seus identificadores, padrões e condições são distintos. O coletor confere os identificadores e os corpos dos detectores separadamente.
- Os pesos de seleção priorizam ameaças atualizadas em 2026 e indícios de exploração. Servem apenas para ordenar as regras.

## Preparação local pelo mantenedor

Na pasta do Redact, com Node.js 24, execute os comandos conforme necessário.

| Comando | Efeito |
| --- | --- |
| `node regras/bart.mjs` | Reproduz a referência fixa. Busca os documentos e as regras públicas se o cache estiver vazio. |
| `node regras/bart.mjs --refresh` | Consulta a publicação estável mais recente, confere a procedência e valida o conteúdo no motor local. |
| `node --test regras/bart-teste.mjs` | Roda os cinco testes sem rede após preparar a referência fixa. |

O resultado fica em `.local/bart/catalogo.json`, fora da aplicação pública. A função `buildBart({refresh:true})` serve à rotina de manutenção. Esta etapa prepara dados locais e não publica nem assina uma versão. No navegador, a atualização depende do catálogo assinado que o mantenedor disponibilizar ao Redact.

A coleta solicita apenas metadados, termos de uso e o arquivo público de assinaturas. O GitHub recebe os dados normais da conexão do mantenedor, como o IP. Não há chave de API, envio de amostras, dados de arquivos analisados ou consultas ao fornecedor no navegador. A disponibilidade está sujeita aos limites públicos do GitHub.

A atualização cruza a tag com a [verificação do commit informada pelo GitHub](https://docs.github.com/en/rest/commits/commits#get-a-commit), exige publicação e arquivo de GitHub Actions e compara tamanho e [resumo SHA-256 da publicação](https://docs.github.com/en/rest/releases/assets). Aceita apenas o redirecionamento HTTPS para o serviço de arquivos do GitHub. O tamanho máximo do pacote é 1 MiB. Alterações no README ou LICENSE exigem revisar os termos e os resumos fixados em `regras/bart-origem.mjs`. A confiança nessa etapa inclui o repositório e a infraestrutura do GitHub. O resumo do arquivo e a verificação do commit não equivalem a uma assinatura independente do pacote pelo autor.

## Verificação e limites

O mesmo YARA-X em WebAssembly distribuído ao navegador compilou as 117 regras individualmente e juntas. O texto sintético benigno não gerou correspondências. Os avisos aceitos são apenas `text_as_hex` e `duplicate_pattern_value`. Os testes cobrem falhas de procedência, origem, termos, datas, duplicação, dependências e uma regra sintética que sempre coincide.

Esses ensaios verificam funcionamento e integridade. Não medem taxa de detecção, falsos positivos em arquivos reais ou desempenho em aparelhos físicos. Um resultado sem correspondências não garante segurança.
