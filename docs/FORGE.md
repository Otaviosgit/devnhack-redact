# YARA Forge no Redact 0.6.0

## O que entra

O mantenedor lê o pacote Core do [YARA Forge](https://github.com/YARAHQ/yara-forge). O projeto publica [edições semanais](https://github.com/YARAHQ/yara-forge/releases). O Redact seleciona regras por origem, permissão, utilidade para arquivos e compatibilidade com o mesmo YARA-X WebAssembly da aplicação. Não há download do programa gerador, execução de código dos repositórios, envio de arquivos do usuário ou consulta de reputação.

A referência é a [edição 20261227](https://github.com/YARAHQ/yara-forge/releases/tag/20261227), de 27 de dezembro de 2026. Das 5.091 regras do Core, 4.304 pertencem às oito origens revisadas. A triagem preservou 3.916 blocos. O compilador sinalizou nove deles por risco de lentidão ou seleção involuntária de padrões. A segunda compilação confirmou **3.907 regras distintas**. Essa é a oferta desse coletor ao seletor do produto. Cada modo de análise pode executar um subconjunto.

| Origem e termos originais | Licença | Último `modified` incluído | Regras |
| --- | --- | --- | ---: |
| [Malpedia Signator](https://github.com/malpedia/signator-rules/blob/eddaf26a30c6daff1b2350f52d0b5c11767f7552/README.md) | CC BY-SA 4.0 | 2026-09-28 | 1.621 |
| [Signature Base](https://github.com/Neo23x0/signature-base/blob/1e703c529e2cad86c564aed3b973f7b5ffcdcc32/LICENSE) | DRL 1.1 | 2026-12-25 | 962 |
| [SEKOIA](https://github.com/SEKOIA-IO/Community/blob/81d6998261ebfa68ab9154b651db3421b40da61f/LICENSE.md) | DRL 1.1 | 2024-12-19 | 597 |
| [ditekSHen](https://github.com/ditekshen/detection/blob/e76c93dcdedff04076380ffc60ea54e45b313635/LICENSE.txt) | BSD-2-Clause | 2024-11-01 | 418 |
| [Mandiant](https://github.com/mandiant/red_team_tool_countermeasures/blob/3561b71724dbfa3e2bb78106aaa2d7f8b892c43b/LICENSE.txt) | BSD-2-Clause | 2024-03-04 | 140 |
| [Volexity](https://github.com/volexity/threat-intel/blob/0cac0a16fff34618ee975e1dec0cf3c85741141d/LICENSE.txt) | BSD-2-Clause | 2026-11-27 | 130 |
| [WithSecure](https://github.com/WithSecureLabs/iocs/blob/1a8384468dd292c6d2c5114c32e42dc0da1f5ae1/LICENSE) | BSD-2-Clause | 2026-08-26 | 24 |
| [elceef](https://github.com/elceef/yara-rulz/blob/5683b294a12cf0c875b624933586029ae43a852f/LICENSE) | MIT | 2025-08-18 | 15 |

A data da edição identifica a coleta. A data da origem registra o maior `modified` entre as regras aceitas daquela origem. Uma compilação recente pode conter regras mais antigas. Atualizar o pacote também pode remover ou substituir assinaturas.

## Como executar

Com o Node.js 24 usado na validação, na raiz do Redact, execute conforme a finalidade.

```powershell
node regras/forge.mjs
node --test regras/forge-teste.mjs
node regras/forge.mjs --refresh
```

1. O primeiro comando reproduz a edição de referência. Na primeira execução, baixa apenas o ZIP oficial caso falte. Com o arquivo íntegro em `.local/forge/20261227.zip`, funciona offline.
2. Os testes verificam a referência, bloqueiam a rede durante a montagem e utilizam dados sintéticos benignos para as varreduras. Precisam do ZIP em cache.
3. A opção `--refresh` consulta o [manifesto da edição estável mais recente](https://api.github.com/repos/YARAHQ/yara-forge/releases/latest), valida a revisão e os termos nos repositórios originais, depois recompila o conjunto. Falha de rede, licença divergente, documento de exceções alterado ou formato inesperado interrompem a preparação.

O comando direto grava um catálogo de trabalho em `.local/forge/catalogo.json` de forma atômica. O módulo exporta `buildForge({refresh})` para o processo de atualização do Redact. Esse coletor não assina, publica ou agenda nada por conta própria. O ZIP bruto e o JSON de manutenção permanecem fora da distribuição. Para refazer a referência, execute o primeiro comando novamente.

A consulta de manutenção usa endpoints públicos do GitHub por HTTPS. Não exige chave nem conta. O GitHub recebe o IP do mantenedor e os caminhos públicos consultados, e pode limitar requisições. A rotina fica fora do código entregue ao navegador e independe dos arquivos escolhidos para análise. Não inclua dados de análise nessas requisições.

## Integridade e critérios

- A referência de 1.739.624 bytes usa o SHA-256 fixado `9c94e3ef2c8308a09574737f51d1a8bb372d52424cb8b9f34a97f57a02b6b72c`. O atualizador exige um único ativo Core, datas coerentes, edição estável e SHA-256 publicado pelo GitHub. Esse resumo e o ZIP dependem da confiança na origem. Uma assinatura de distribuição do Redact atua em outra etapa.
- A leitura aceita apenas o diretório esperado e um arquivo de regras. Verifica tamanhos, tipos, caminhos, cabeçalhos, índice, descompressão, CRC e UTF-8. Não extrai o ZIP no disco. Os limites são 6 MiB para o ZIP e 24 MiB para a expansão do pacote de regras.
- O catálogo preserva os blocos normalizados pelo Forge, os autores, as atribuições e os links. Cada regra fica ligada ao caminho e às linhas do arquivo original em um commit de 40 caracteres. A lista de módulos permitidos contém `dotnet`, `hash` e `pe`. O coletor bloqueia diretivas, referências entre regras, repetições de nome, hash lógico e corpo. Mantém somente a primeira ocorrência elegível de um UUID repetido.
- O filtro dispensa indicadores de inventário, entradas de log, testes, utilitários comuns, caça exploratória e regras específicas de memória. Filtra pontuações abaixo de 65 ou qualidade abaixo de 70. Alguns termos reservados em literais também são descartados por cautela. O cálculo de prioridade combina as duas pontuações, idade e descontos para sinais genéricos e ferramentas de uso duplo. A categoria se baseia em identificadores da origem. Essas classificações podem ser imprecisas.
- O compilador determina as linhas dos avisos `potentially_slow_loop` e `unintended_pattern_in_set`. Cada bloco afetado sai inteiro da seleção. A rotina recompila e testa o restante. Os 185 avisos remanescentes nesta referência tratam de campos obsoletos, texto em representação hexadecimal, expressões não booleanas, modificadores redundantes e saltos consecutivos.
- O total inclui 584 regras de ferramentas de uso duplo. Uma correspondência informa um indicador que merece contexto e revisão. Arquivos sem alerta ainda podem ser perigosos. A validação local com exemplos sintéticos não estima taxa de detecção, falsos positivos no mundo real ou cobertura de ameaças novas.

## Obrigações de distribuição

Mantenha as regras sob os termos de cada origem, inclusive URLs e créditos. A compilação de referência confere o SHA-256 dos termos incorporados pelo Forge com os textos originais revisados. A atualização busca os documentos nos commits de origem. Apenas campos numéricos de estatística e data do README do Signator são normalizados antes da comparação.

- **Malpedia Signator** permanece em conjunto identificável e separado, com crédito a Felix Bilstein, origem, registro da normalização pelo Forge e da seleção e classificação no Redact. O [README da origem](https://github.com/malpedia/signator-rules/blob/eddaf26a30c6daff1b2350f52d0b5c11767f7552/README.md) permite uso comercial. A [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) exige atribuição, indicação de alterações e a mesma licença nas adaptações, sem restrições adicionais. O coletor exige essa licença em cada regra pública e o marcador de compartilhamento aberto.
- **Signature Base e SEKOIA** requerem identificação dos respectivos autores em cada mensagem que use uma correspondência, inclusive relatórios. Preserve a grafia integral, os links e a DRL 1.1. O [README do Signature Base](https://github.com/Neo23x0/signature-base/blob/1e703c529e2cad86c564aed3b973f7b5ffcdcc32/README.md#license) dá precedência a exceções individuais. A triagem dispensa regras com termos distintos.
- **BSD-2-Clause e MIT** acompanham os dados com seus textos integrais, avisos de direitos e exclusões de garantia.
- Origens fora da política ficam de fora mesmo que o Forge as tenha selecionado. Qualquer mudança de termos ou exceções exige nova conferência antes de alterar a lista de permissões. A decisão de distribuição pública permanece com o titular.

## Validação de referência

Foram aprovados seis testes locais, a reprodução offline e uma consulta real com `--refresh`. Os dois caminhos geraram o mesmo JSON de 7.453.182 bytes com SHA-256 `3e94959e8736259f99641293bcdf4bed7c99da2302d7d1a92661c3662dcca347`. O conjunto e cada uma das oito origens compilaram sem erros no YARA-X local. Os controles sintéticos não geraram alertas. Nenhuma amostra real foi baixada ou executada.
