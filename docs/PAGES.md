# Avaliação do Redact no GitHub Pages

Uma edição estática do Redact pode atender quem prefere abrir o editor por um link no celular ou no computador. O endereço de projeto previsto é `https://otaviosgit.github.io/devnhack-redact/`. Este documento descreve uma opção futura. Habilitar o Pages e publicar a primeira cópia dependem de autorização do titular.

## Privacidade e escolha da edição

| Edição | O que acontece na prática |
| --- | --- |
| HTML portátil em **Offline estrito** | Depois de obter a cópia de uma fonte confiável, é possível abrir o arquivo local sem rede e importar uma base assinada. É a escolha recomendada para documentos de alta sensibilidade. |
| Site no Pages | O navegador baixa o aplicativo na primeira visita. Por padrão, a versão web também verifica a base na abertura, com nova consulta automática 24 horas depois se a aba estiver visível, conectada e ociosa. O GitHub registra o IP dos visitantes por segurança, mesmo sem login. A análise continua no dispositivo. Desligar as consultas de regras não impede o navegador de buscar a página, o código e atualizações do service worker. |
| Windows com auxiliar local | O ClamAV opcional permanece no computador e requer uma ação explícita. A edição hospedada não acessa o motor nativo. |

O [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) expõe publicamente o site e o nome da conta no endereço padrão. O titular deve revisar também a identificação dos autores de commits e os logs do Actions. A [ocultação automática de segredos em logs](https://docs.github.com/en/actions/concepts/security/secrets) tem limitações. Não registrar chaves, valores de ambiente, conteúdo de arquivos ou resultados de análise.

A simulação local verifica a política de conexões do documento com `connect-src 'none'` no HTML. O service worker busca o conteúdo público da própria origem. Após autorização, também pode obter as [três listas de alertas no GitHub e o cadastro de domínios no Banco Central](LINKS.md) por endereços fixos, sem incluir dados de casos. A prévia local 0.8.0 inclui 64 arquivos e 11.743.191 bytes. As medições anteriores referem-se às prévias sem esses índices. As restrições do documento não se estendem automaticamente ao script desse worker. Não há proteção `frame-ancestors` no HTML estático. Avaliar os cabeçalhos reais e o risco de incorporação da página antes de publicar.

Os projetos em subpastas de `otaviosgit.github.io` compartilham a [mesma origem do navegador](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy). Delimitar o service worker e os nomes de cache por subpasta evita colisões acidentais, mas não cria uma fronteira de segurança entre esses projetos. Antes de publicar, revisar os demais códigos servidos nessa origem e considerar uma origem exclusiva se houver graus de confiança diferentes. A assinatura das regras não autentica o HTML e o JavaScript que as verificam.

## Custo e condições de uso

O GitHub Free inclui Pages para repositórios públicos. O domínio padrão oferece [HTTPS automático](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https). Para esta opção, usar apenas [executores padrão do GitHub Actions em repositório público](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Rever o plano e as cotas antes de mudar a visibilidade, escolher executores maiores ou ampliar a retenção de artefatos.

Os [limites do Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) incluem 1 GB por site, 10 minutos por implantação e limite flexível de 100 GB de tráfego por mês. O limite flexível de dez compilações por hora não se aplica a fluxos personalizados de compilação e publicação pelo Actions. O GitHub pode limitar requisições. A instalação do cache offline também consome tráfego.

Na [prévia local Redact & Check](REDACT-CHECK.md) com a base nº 5, os 54 arquivos somaram 8.403.404 bytes. A primeira abertura em um perfil vazio do Chromium fez 95 pedidos ao servidor de loopback, incluindo a instalação do cache. Os corpos das respostas sem compressão somaram 12.026.790 bytes. A consulta manual da mesma edição pediu somente o manifesto de 295 bytes. O pacote separado mede 2.372.092 bytes. Há recursos solicitados tanto pela página quanto pelo instalador offline. No cenário medido, 100 GB decimais corresponderiam a cerca de 8.300 aberturas frias. É uma estimativa de planejamento. Compressão HTTP, cache, novas versões, robôs e outras visitas mudam o consumo. Medir de novo na hospedagem antes de divulgar o endereço.

O uso proposto é uma ferramenta gratuita com análise local. O Pages não permite hospedar nessa modalidade um negócio online, comércio eletrônico ou serviço voltado principalmente a transações comerciais ou SaaS comercial. O GitHub desaconselha transações sensíveis como envio de senhas ou números de cartão. Manter o editor sem envio de arquivos, hashes, texto ou telemetria e reavaliar os termos antes de qualquer mudança de finalidade.

## Preparar e conferir no computador

Na raiz do Redact, com Node.js 24, use os comandos separadamente.

```powershell
node static.mjs --pages
node static.mjs --preview
node static.mjs --pages --preview
```

- `--pages` prepara uma pasta nova e exclusiva em `.local/pages-...` e informa o caminho. Essa etapa apenas monta a distribuição local. A montagem recusa entradas inválidas antes de criar a saída. O motor YARA-X compila as três seleções e verifica controles sintéticos. A pasta tem nome exclusivo e o conteúdo é reproduzível para as mesmas entradas. Conferir a lista de arquivos gerados antes de usar a pasta como artefato.
- `--preview` inicia a [prévia de desenvolvimento](http://127.0.0.1:4193/#downloads) em loopback. Encerre com Ctrl+C. A prévia na raiz ajuda a conferir a interface.
- `--pages --preview` gera uma pasta nova e a serve em [127.0.0.1 na subpasta do Pages](http://127.0.0.1:4196/devnhack-redact/#downloads). O servidor só atende essa rota e os recursos permitidos. Usa os tipos MIME dos arquivos, sem adicionar cabeçalhos de segurança. O HTML leva a política de segurança e de referência. O processo lê os arquivos uma vez. Reinicie-o para testar outra montagem.

O conjunto publicável deve ser limitado aos recursos declarados em [resources.mjs](../resources.mjs), ao service worker gerado, às licenças e ao par de dados abaixo. Nunca enviar a raiz do repositório, a pasta `.local/` inteira, os coletores, o servidor, arquivos de trabalho, testes, executáveis, links de sistema de arquivos ou material privado.

| Entrada assinada no repositório | Destino na distribuição | Momento de leitura pelo cliente |
| --- | --- | --- |
| `canal/manifest.json` | `assets/rules/feed.json` | Consulta do cabeçalho pequeno, quando as atualizações estiverem habilitadas. |
| `canal/regras.json` | `assets/rules/regras.json` | Somente quando o manifesto autenticado indicar uma edição posterior à ativa. |

Os dois arquivos ficam fora do cache inicial da interface. O [service worker](../public/sw.js) resolve os caminhos a partir do escopo do projeto e usa apenas GET na própria origem, sem cookies, corpo, identificadores, parâmetros ou referência. A página mantém a política restritiva de conexões. O Redact recusa redirecionamentos, respostas acima do limite e divergências entre manifesto e pacote. Antes da troca, confere assinatura, integridade, revisão, compatibilidade de fontes e compilação no motor. Se faltar rede ou houver falha, mantém a última base válida ou a incluída no aplicativo. O cache técnico das bases verificadas é separado do cache da interface. Em navegadores com Web Locks, duas abas da mesma instalação gravam uma de cada vez. Nos demais, a conferência anterior à escrita não elimina toda possibilidade de concorrência. O código só pede a carga após validar o manifesto e cancela a consulta da aba ao iniciar a análise de um download. O cache local pode ser apagado pelo navegador. Depois disso, a edição incorporada volta a ser a única referência de versão disponível. A proteção contra recuo também precisa existir na publicação.

## Verificações locais

Com Playwright e Chromium disponíveis, execute `node --test --test-concurrency=1 tests/pages.test.mjs tests/static.test.mjs tests/updates.test.mjs`. Os testes criam os próprios servidores em loopback. Exercitam a montagem sem o módulo assinante, a troca 5 → 6, uma nova revisão depois de 25 horas simuladas, a recusa de dados inconsistentes, o comportamento offline, a política de conexões, a recuperação de cache e instalações em subpastas diferentes. As assinaturas das edições simuladas usam chaves efêmeras. Nenhum ensaio consulta o GitHub ou comprova uma execução remota.

## Plano de implantação após autorização

1. Proteger a `main`, exigir revisão das mudanças nos workflows, coletores, assinante e gerador e conferir os testes de integração contínua antes de permitir assinatura recorrente. Validar o canal sem chave. Um eventual diagnóstico remoto com `testar_chave=true` e `publicar=false` exige autorização específica e deve permanecer separado do Pages. Ver [manutenção das regras](AUTOMACAO.md).
2. Escolher manualmente o SHA completo do código aprovado e registrar a revisão dos dados. Fixar as ações de terceiros por SHA. Em uma renovação apenas da base, manter o código aprovado e buscar exclusivamente o par de dados de uma mesma revisão verificada. Não executar código trazido com essa revisão de dados. Não aceitar um SHA arbitrário de uma contribuição externa.
3. No job de montagem, conceder apenas `contents: read`. Validar o par com a chave pública do código aprovado, montar em diretório novo e conferir os arquivos permitidos. Comparar os hashes dos recursos do aplicativo com os da última publicação aprovada quando a mudança for só de regras. Recusar qualquer alteração além dos dois JSON. Comparar o número de série com o da última implantação aprovada, além da base incluída no aplicativo. Um número repetido só pode representar exatamente os mesmos dados. Restringir a alteração do registro de implantação aos responsáveis pela publicação da web. Não fornecer chaves de assinatura, segredos do repositório ou token pessoal a esse fluxo.
4. Em um job isolado, usar o ambiente protegido `github-pages`, o artefato já validado e apenas `pages: write` e `id-token: write`, conforme o [fluxo oficial de publicação](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). Exigir sucesso da montagem e impedir implantações concorrentes que possam restaurar acidentalmente uma edição antiga.
5. Para renovar só os dados, encadear explicitamente a montagem depois da emissão autenticada e informar a revisão efetivamente gravada. Um [push feito com GITHUB_TOKEN](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) não dispara outro workflow de push. Monitorar as execuções e a idade do catálogo. Verificar que o job de atualização gravou as duas mudanças e que a revisão assinada lida do destino é a esperada. O GitHub pode [desativar agendamentos após 60 dias de inatividade](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows).

## Critérios de aceite e reversão

- Em um perfil descartável, testar tanto a primeira visita quanto a reabertura offline. Conferir HTTPS, escopo da subpasta, caminhos relativos, fontes, WebAssembly, OCR, exportação e o exemplo sintético em tela estreita. Confirmar que nenhuma rota do ClamAV fica disponível.
- Inspecionar as requisições sem usar arquivos pessoais. Na mesma revisão, esperar apenas o manifesto para a conferência da base. Em uma revisão nova, esperar também o pacote. Confirmar que analisar um exemplo não gera uploads ou consultas de reputação.
- Simular manifesto adulterado, pacote truncado, divergência entre revisões, indisponibilidade e tentativa de recuo. Conferir a continuidade da análise com a base anterior e a indicação de falha na interface.
- Registrar o SHA do aplicativo, o SHA dos dados, a revisão assinada e o resultado dos testes. Se o aplicativo falhar, suspender as implantações e reconstruir o último código aprovado com dados compatíveis. Para corrigir regras já aceitas, emitir os dados corrigidos com número de revisão superior. Repor apenas um contador antigo não atualiza clientes que já aceitaram uma edição posterior.
- Se houver risco de exposição, suspender o Pages e revisar os acessos antes de retomar. Despublicar não apaga cópias já baixadas ou armazenadas nos navegadores.
