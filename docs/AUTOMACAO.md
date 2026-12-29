# Manutenção das regras YARA-X no GitHub

Para as bases de phishing e a referência bancária, veja o [canal de links do Redact & Check](CANAL-LINKS.md). Cada canal tem chave, calendário, arquivos, condições de publicação e preferências de download próprios. A documentação abaixo trata do catálogo de arquivos.

O [fluxo de manutenção](../.github/workflows/regras.yml) consulta as fontes no GitHub Actions. O computador do titular pode ficar desligado. A distribuição continua sendo um arquivo HTML local. O fluxo não cria site, Release, tag ou serviço no dispositivo do usuário.

## Estado inicial e custos

O repositório inclui o [manifesto](../canal/manifest.json) e a [base assinada](../canal/regras.json) da edição nº 5. As duas cópias derivam exclusivamente da base pública incorporada. **Emitir edições novas exige configurar a chave de assinatura.** Sem o segredo, uma proposta nova gera um aviso e a edição existente permanece disponível. A configuração e a execução do fluxo remoto não fazem parte dos testes locais.

O fluxo aceita somente o repositório público `Otaviosgit/devnhack-redact` na branch `main`. Utiliza executores Linux padrão, sem Actions Cache, hospedagem externa ou armazenamento de artefatos de CI. A [política de cobrança do Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) mantém gratuitos os executores padrão em repositórios públicos. Mudanças de visibilidade, políticas ou plano exigem nova avaliação. Rede e armazenamento locais dependem do dispositivo.

## Proteção da main

O [conjunto de regras da main](https://github.com/Otaviosgit/devnhack-redact/rules/30729027) foi ativado em 28/12/2026 para `refs/heads/main`, sem exceções. Impede exclusão, reescrita do histórico e commits de merge. Use squash ou rebase para incorporar um pull request. As [regras de branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets) permitem que um commit de um só pai avance a branch normalmente.

O fluxo usa `contents: write` somente na etapa final. Ele confere os dois caminhos permitidos e recusa a publicação se a branch avançar antes do envio. A restrição aos dois JSON está no código do workflow. A regra de branch não restringe a escrita por caminho. O bot assina os dados das regras, não o commit Git. Exigir PR, uma assinatura Git ou verificações ausentes no novo commit bloquearia o publicador atual.

A proteção também permite envios diretos de quem tiver acesso de escrita. Avalie [o risco para os segredos](https://docs.github.com/en/actions/reference/security/secure-use) antes de ampliar esse acesso. Se mudar as exigências de revisão, adapte primeiro a publicação automática. Para rever ou reverter somente esta configuração, um administrador pode abrir **Settings → Rules → Rulesets → Redact - proteger main**. Registre o motivo e as regras efetivas antes de qualquer alteração.

## Preparação exclusiva do titular

O projeto usa uma chave ECDSA P-256 em PKCS#8 DER para assinar os dados. A chave pública de verificação está incorporada ao aplicativo. Uma chave diferente seria recusada pelos clientes existentes. Preserve uma cópia de segurança protegida. Nunca envie a chave a um chat, issue, commit ou arquivo de distribuição.

1. Revise os acessos de escrita e os workflows do repositório. Proteja a branch e restrinja mudanças nas rotinas de assinatura. Um colaborador que puder alterar workflows com acesso aos segredos pode comprometer a chave. O canal escreve os dois JSON na `main` por avanço simples. Se a proteção exigir pull request ou impedir o bot, o fluxo falhará e manterá a edição anterior. Não remova proteções para contornar a falha.
2. Verifique se o GitHub Actions está habilitado e permite os componentes oficiais `actions/checkout` e `actions/setup-node`. As versões estão fixadas por hash completo conforme a [orientação do GitHub](https://docs.github.com/en/actions/reference/security/secure-use).
3. A criação do segredo é opcional e **transfere uma cópia da chave ao GitHub Actions**. Se quiser manter a chave somente local, pule a ativação. Nesse caso o canal pode verificar as fontes, mas a emissão automática remota fica desabilitada.
4. Para habilitar a emissão, use exclusivamente uma máquina de confiança, com acesso administrativo e o GitHub CLI oficial já autenticado. Confira o código do [utilitário de ativação](../regras/canal-ativar.mjs) e da cópia local antes de usá-lo. Na pasta do projeto, em um PowerShell interativo, execute o comando abaixo apenas se autorizar a transferência.

```powershell
node regras/canal-ativar.mjs (Get-Command gh -CommandType Application -ErrorAction Stop).Source
```

O utilitário pede confirmação escrita, verifica o repositório, a permissão de administrador e a ausência de um segredo de mesmo nome. Em seguida, verifica se a chave privada na pasta local ignorada corresponde à chave pública da distribuição. A entrada padrão do [gh secret set](https://cli.github.com/manual/gh_secret_set) recebe o PKCS#8 DER em base64 para o segredo `REDACT_RULES_KEY`, exclusivo do Actions. O conteúdo não é impresso nem passado pela linha de comando. O utilitário não faz parte do HTML e não é invocado pela compilação nem pelos testes. A chave da distribuição é diferente do token temporário de escrita do GitHub.

## Execução e monitoramento

Em **Actions → Atualizar catálogo YARA-X → Run workflow**, selecione `main`. Por padrão a execução manual só valida. Marcar **Gravar as regras verificadas no canal público** permite a atualização dos dados se houver mudança real e a chave estiver configurada.

Para testar a configuração sem criar uma edição, marque **Testar a chave sem publicar**. Essa opção tem prioridade sobre a opção de gravação. A rotina confere as origens, verifica o manifesto existente, assina um desafio aleatório em memória e valida a resposta com a chave pública do aplicativo. Não grava a assinatura em logs ou saídas. O teste falha se o segredo estiver ausente ou incorreto. Confira que as etapas de validação e assinatura terminaram com sucesso e que o trabalho de gravação foi pulado. Essa prova não verifica a autorização de escrita do bot na branch.

O código do workflow e os registros das execuções são públicos. O usuário que dispara uma execução manual pode ficar visível. As consultas dos coletores usam o executor do GitHub e não recebem arquivos nem hashes dos usuários. Não habilite depuração ao manipular segredos.

A execução semanal está agendada para terça-feira às 08h37 UTC. O GitHub pode atrasar ou suprimir execuções em períodos de carga elevada. Os [agendamentos podem ser desativados após 60 dias sem atividade](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) em um repositório público. Confira a aba Actions periodicamente. Sem rede, com limite de API atingido, com alterações de licença ou com a manutenção interrompida, a última versão continua disponível. O fluxo não produz commits vazios para manter o agendamento.

### Conferir a agenda sem credenciais

O GitHub não documenta uma opção para remover o limite de 60 dias de inatividade em repositórios públicos. O [histórico de atividade](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/using-the-activity-view-to-see-changes-to-a-repository) registra envios e integrações. A documentação não garante que uma execução semanal sem alteração ou um envio do bot reinicie o prazo da agenda. Priorize manutenção real. A [API de ativação](https://docs.github.com/en/rest/actions/workflows#enable-a-workflow) define o estado como ativo, sem prometer renovar esse prazo.

Uma conferência independente pode consultar o [estado do fluxo](https://docs.github.com/en/rest/actions/workflows#get-a-workflow) e o [histórico filtrado por evento](https://docs.github.com/en/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow). O exemplo a seguir usa PowerShell e dois GETs públicos. O GitHub recebe o IP da conexão. Nenhum arquivo de trabalho ou segredo participa da consulta.

```powershell
$fluxo = 'https://api.github.com/repos/Otaviosgit/devnhack-redact/actions/workflows/regras.yml'
$estado = Invoke-RestMethod -Uri $fluxo -Method Get -MaximumRedirection 0 -ErrorAction Stop
$agenda = Invoke-RestMethod -Uri "$fluxo/runs?event=schedule&branch=main&per_page=1" -Method Get -MaximumRedirection 0 -ErrorAction Stop
$ultima = $agenda.workflow_runs | Select-Object -First 1
[pscustomobject]@{
    Estado = $estado.state
    UltimaExecucaoAgendada = $ultima.created_at
    Resultado = $ultima.conclusion
    Link = $ultima.html_url
} | Format-List
```

O estado `active` indica que o fluxo está habilitado. A data vazia indica que a consulta não encontrou nenhuma execução agendada. Uma execução via `workflow_dispatch` fica fora dessa lista. Examine o resultado, os jobs e a edição do canal. Como rotina sugerida, revise a manutenção se o repositório ficar 45 dias sem mudanças reais e investigue se decorrerem nove dias sem execução semanal. São margens operacionais, não limites definidos pelo GitHub. A consulta não instala um monitor.

Se o estado indicar suspensão por inatividade, confira a causa e use **Actions → Atualizar catálogo YARA-X → Enable workflow** conforme o [guia de reativação](https://docs.github.com/pt/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows). Verifique a próxima terça-feira no histórico. Um alerta que dependesse exclusivamente do próprio fluxo deixaria de funcionar junto com ele.

## Etapas do workflow

Cada etapa usa uma máquina limpa.

1. **Validar** consulta [ReversingLabs](FONTES-REGRAS.md), [Bartblaze](BARTBLAZE.md) e [YARA Forge](FORGE.md), valida fontes e restrições de regressão, reproduz a seleção e testa o YARA-X nos três modos com chave efêmera e controles benignos. Uma etiqueta semanal diferente, isoladamente, não gera uma nova cópia. Nenhum segredo de assinatura é entregue a essa etapa.
2. **Assinar** recebe somente o cabeçalho proposto, confere a edição anterior, o contador, a versão do aplicativo e o formato dos campos. O segredo fica disponível exclusivamente nesse passo, sem coleta de rede nem carregamento das regras propostas. O [comportamento de segredos ausentes](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets) é tratado explicitamente.
3. **Atualizar** recolhe as fontes em outro executor, recompila, compara o SHA-256 com o valor assinado, confere a assinatura pública e rejeita qualquer alteração inesperada. O token temporário de escrita permite um commit com `canal/manifest.json` e `canal/regras.json`. Se a branch tiver avançado, o envio normal é recusado. A automação não substitui o código-fonte ou o HTML.

A versão da aplicação vem do campo `version` do [package.json](../package.json). A edição inicial nº 5 é anterior a esse campo no manifesto e equivale à versão 0.7.0 para o canal. Toda edição posterior inclui `appVersion` na assinatura. Uma alteração exclusiva de versão também cria uma nova edição para avisar aos usuários que existe uma nova cópia do aplicativo. A versão usa três componentes numéricos crescentes. Confira o HTML antes de atualizar esse campo.

## Conferência local

Os comandos abaixo exigem Node.js 24.22.3 ou compatível. Não precisam de acesso à conta, rede, GitHub CLI ou chave privada do titular.

```powershell
node regras/canal.mjs --conferir
node --test regras/canal-teste.mjs
```

Os testes conferem integridade e compatibilidade do pacote público, troca de versão assinada, chave divergente, repetição, regressão, adulteração, ausência do segredo e estrutura do fluxo. Um ciclo completo gera uma identidade descartável, reproduz os bytes, verifica a assinatura, grava somente na pasta temporária de teste dentro de `.local/` e confirma que uma segunda passagem sem mudança não produz revisão adicional. Uma consulta de validação às fontes públicas também foi feita em ambiente local sem segredo, com a política de arquivos do workflow. Não houve publicação pelo teste.

Há um único emissor de edições oficiais. Na prévia de desenvolvimento, o antigo comando de [emissão local](YARA-X.md) está desativado. O auxiliar e a [montagem do Pages](PAGES.md) leem os mesmos dois arquivos públicos. Quem executar código de versões antigas deve manter qualquer emissor paralelo desligado. Uma atualização de dados no repositório não implanta a edição web.

Antes de uma ativação remota autorizada, execute a validação manual com as duas opções desmarcadas. O diagnóstico da chave usa uma execução separada com `testar_chave=true` e `publicar=false`. Confira os jobs que realmente rodaram e a ausência de gravação no diagnóstico. Uma marca verde no fluxo, sozinha, não prova que houve emissão. A ausência do segredo no modo normal pode gerar somente um aviso. Para comprovar uma publicação futura, confira as duas saídas no mesmo commit, o número de série e a assinatura e teste o consumo pelo cliente.

Para interromper a manutenção remota, desative o workflow na aba Actions e remova o segredo se necessário. Para corrigir uma edição publicada, reaproveite os dados revisados em uma edição nova com contador maior. Voltar a um número antigo seria recusado por quem já aceitou a versão posterior.
