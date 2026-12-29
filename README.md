<h1 align="center">
  <img src="docs/capa.png" alt="DevnHack Redact — privacidade antes de compartilhar" width="100%">
</h1>

<p align="center">
  <strong>Mostre o erro. Preserve os dados de quem apareceu na tela.</strong><br>
  Proteja uma cópia antes de enviar. Verifique arquivos e links antes de abrir.<br>
  Sem conta ou envio dos seus arquivos pela internet.
</p>

<p align="center">
  <a href="#primeira-copia">Começar</a> ·
  <a href="#downloads">Arquivos e links</a> ·
  <a href="#por-dentro">Como o PNG é verificado</a> ·
  <a href="#logs">Exemplo de log</a> ·
  <a href="#testes">Executar os testes</a> ·
  <a href="LICENSE">MIT</a>
</p>

**Redact & Check na `main`** reúne [Proteger arquivo e Verificar arquivo em seis categorias](docs/PLATAFORMA.md). Você pode [escolher metadados de imagens](docs/CAMPOS-IMAGEM.md), [revisar documentos](docs/PROTEGER-DOCUMENTOS.md), [limpar dados de mídia](docs/PROTEGER-MIDIA.md) e [proteger contatos e e-mails](docs/RESIDUOS.md). A disponibilidade de cada remoção depende do formato e da estrutura do arquivo.

![Prévia do editor com escolha por campo nos metadados de uma imagem fictícia](docs/previa-metadados.png)

Você precisa abrir uma ocorrência. A captura mostra o erro, mas também exibe um telefone e um endereço IP. O log ajuda a reproduzir o problema, mas identifica a mesma pessoa em várias requisições. O **DevnHack Redact** permite retirar esses dados e conferir o que a outra pessoa vai receber.

<a id="primeira-copia"></a>
> **Redact & Check · antes de abrir, antes de compartilhar.** Confira a [ficha de arquivos e links](docs/CONCLUSAO.md), a leitura de [QR e e-mails](docs/MENSAGENS.md) e a [comparação de uma cópia salva](docs/COMPARAR.md). O reconhecimento de riscos funciona no dispositivo. As opções experimentais de RDAP e IA usam simulações locais.

**Downloads da `main`** · Os dois HTMLs incluem a nova interface e mantêm o identificador 0.10.0. Consulte os [hashes da montagem](docs/REVISAO.md) para diferenciar os arquivos. Ambos abrem em modo offline estrito e oferecem formas diferentes de receber as bases de links.

- [**Baixar Redact-Atualizavel.html**](https://github.com/Otaviosgit/devnhack-redact/raw/refs/heads/main/Redact-Atualizavel.html) permite autorizar a atualização das bases de links. Abra **Configurações → Regras → Automáticas** e depois **Fontes → Atualizações e privacidade → Ativar atualizações de links**. A primeira opção também permite verificar as regras de arquivos.
- [**Baixar Redact.html**](https://github.com/Otaviosgit/devnhack-redact/raw/refs/heads/main/Redact.html) aceita bases de links por importação local. Os endereços de atualização de links ficam bloqueados na política de rede deste arquivo.

A verificação de links ocorre no aparelho. Ao autorizar atualizações, o GitHub pode ver seu IP e quais bases foram pedidas. O aplicativo não transmite os links analisados. Consulte [as fontes e seus prazos](docs/LINKS.md) e o [guia do canal assinado](docs/CANAL-LINKS.md).

## Sua primeira cópia

1. [**Baixe o Redact.html da `main`**](https://github.com/Otaviosgit/devnhack-redact/raw/refs/heads/main/Redact.html) e abra o arquivo no navegador. Se preferir, abra [o arquivo no repositório](Redact.html) e clique em **Download raw file**. O HTML funciona sem rede desde a primeira abertura. Use um navegador atualizado que permita abrir HTML local com JavaScript e WebAssembly.
2. Use a captura fictícia que já vem no editor. O e-mail e o telefone estão cobertos. O endereço IP ainda está visível.
3. Em **Conteúdo**, selecione a sugestão do IP, confira as bordas da área e clique em **Proteger**. Use **Metadados** para conferir os campos reconhecidos e os limites da leitura. Mantenha marcados os campos que deseja remover.
4. Abra **Verificar e exportar** ou, no celular, **Exportar**. Amplie a prévia e procure dados que ficaram de fora. Volte ao editor se precisar cobrir mais alguma coisa.
5. Marque **Revisei o que continua visível na cópia** e clique em **Baixar PNG**. Abra `protegida.png` antes de compartilhá-la. O arquivo original fica intacto.

![Editor com e-mail e telefone protegidos, endereço IP pendente e inspetor de conteúdo](docs/editor.png)

<details>
<summary><strong>Ver o editor em uma tela de celular</strong></summary>

<p align="center">
  <img src="docs/celular.png" alt="Editor em uma tela emulada de 390 por 844 pixels, com ferramentas de toque" width="330">
</p>

</details>

### O que ainda dá para descobrir?

Na imagem abaixo, os três campos passaram pela revisão. **Ainda dá para ler “Ana Silva” e reconhecer o avatar.** Se o objetivo é ocultar a identidade, desenhe tarjas também sobre esses dois elementos. Esse é o motivo para conferir a imagem inteira, mesmo quando todas as verificações técnicas passam.

![Conferência da cópia PNG com três tarjas, nome e avatar ainda visíveis](docs/verificacao.png)

<a id="downloads"></a>
## Antes de abrir um arquivo ou link

**No navegador do celular ou computador**, entre em **Verificar arquivo** e toque em **Testar YARA-X**. O exemplo simula um perfil de gerenciamento de celular. Para revisar um arquivo seu, toque em **Escolher arquivo**. A verificação começa automaticamente, sem instalação, conta ou chave de API. Em celulares que abrem arquivos HTML apenas no visualizador, a execução local pode ficar indisponível.

**Para usar o ClamAV no Windows x64**, prepare o iniciador conforme o [guia do antivírus](docs/CLAMAV.md#validação-reproduzível) e dê dois cliques em **Abrir Redact.exe**. O executável não acompanha o repositório. Mantenha a janela aberta. Em **Verificar arquivo → ClamAV local**, confira a base diária. Se necessário, use **Atualizar bases**. Selecione um arquivo e clique em **Verificar com ClamAV** no relatório. A primeira configuração e a atualização das assinaturas requerem internet. A varredura ocorre neste computador, sem chave de API.

O [YARA-X em WebAssembly](docs/YARA-X.md) verifica o arquivo no próprio aparelho. Os HTMLs incluem uma base inicial de **5.280 regras** de 11 origens, incluindo oito coleções do [YARA Forge](docs/FORGE.md), [Bartblaze](docs/BARTBLAZE.md), [ReversingLabs](docs/FONTES-REGRAS.md) e DevnHack. O número de regras não mede a eficácia da detecção.

Na **Central de proteção**, escolha a análise da próxima verificação. Com todas as fontes ligadas, a **Essencial** usa 1.600 regras, a **Avançada** usa 3.600 e a **Profunda** usa 5.280. Em **Fontes e regras** você pode buscar por autor, consultar licenças e desativar fontes externas durante a sessão. Teste com o botão **Testar YARA-X**.

### Regras atualizadas sem instalar nada

Abra **Verificar arquivo → Central de proteção → Atualizações**. A escolha pode ser alterada a qualquer momento.

- **Offline estrito** é a opção inicial do HTML portátil. Se quiser transferir as regras sem fazer uma consulta pelo Redact, baixe [o pacote assinado](https://github.com/Otaviosgit/devnhack-redact/raw/refs/heads/main/canal/regras.json) em outro dispositivo. Use **Base assinada e histórico → Importar**. Também é possível exportar a base atual.
- **Automáticas** permite ao HTML consultar o GitHub quando estiver aberto, online e com a aba visível. Após uma consulta, o intervalo automático é de 24 horas. O GitHub pode ver seu IP e dados técnicos da conexão. Todos consultam o mesmo manifesto público. Somente uma revisão mais recente exige baixar o pacote de regras. **Atualizar agora** antecipa a consulta.

A verificação de assinatura e os testes do motor acontecem no dispositivo. Se algo falhar, o Redact mantém a última base válida. Para trocar o próprio aplicativo, baixe uma nova cópia do HTML. O navegador pode limitar a persistência de arquivos locais. Veja a [Central no HTML portátil](docs/atualizacoes.png) e a [documentação do canal de manutenção](docs/AUTOMACAO.md).

As edições executadas por um servidor do Redact consultam apenas a própria origem. O ClamAV é opcional no Windows e tem atualização separada.

Em **Verificar arquivo**, escolha **Usar exemplo fictício**. O arquivo parece um recibo em PDF pelo nome, mas termina em `.js`. O Redact aponta a extensão dupla e explica o que verificar antes de tomar uma decisão.

- **Verificar arquivo** lê um download de até 256 MiB no computador ou 64 a 128 MiB no celular, conforme o dispositivo, sem executá-lo. No Windows x64, o ClamAV opcional aceita até 1 GiB. Acima do limite do navegador, a etapa inicial só confere nome e SHA-256. Compara nome e tipo provável, sinaliza possíveis ações em PDFs, macros em documentos Office, riscos na estrutura de ZIPs e outros indícios. Você pode comparar o SHA-256 com o valor do fornecedor ou importar uma lista de bloqueio local.
- **Verificar link** compara o servidor com alertas do PhishDestroy e suspeitas do Phishunt. A Central de fontes também usa os domínios bancários do Banco Central para identificar possíveis imitações. Há exemplos fictícios de multa e Pix. O aplicativo não visita o destino. O HTML padrão inclui a coleta da distribuição. Na [Central de fontes](docs/CANAL-LINKS.md), escolha as bases, consulte a data de coleta e transfira pacotes assinados entre as duas edições. Bases vencidas ficam fora da comparação.
- **Limpar análise** descarta o resultado. A lista de hashes importada permanece em memória até ser descartada ou até a limpeza da sessão. As listas públicas de fraude podem ficar no navegador.

Para experimentar sem dados pessoais, use **Verificar arquivo → Foto com GPS**. Na ficha, escolha **Proteger uma cópia** e revise a imagem. Com **Conferir a cópia**, você também pode comparar uma foto original do dispositivo e o PNG salvo pelo editor.

![Exemplo fictício com GPS detectado e botão para proteger uma cópia](docs/protecao.png)

**Ausência de detecção não garante segurança.** A [pesquisa e os limites](docs/DOWNLOADS.md) explicam a escolha local, a ausência de consulta ao VirusTotal e as alternativas avaliadas. A [linha de comando](proximas/cli/ANTIVIRUS.md) continua opcional.

<a id="por-dentro"></a>
## Para onde vão os pixels e os metadados?

O editor constrói um PNG novo a partir do recorte. Você pode escolher **Sólido**, **Matrix**, **Glitch**, **Terminal** ou **DevnHack**. Em todos os estilos, a área recebe uma base opaca antes do efeito visual.

| Etapa | O que acontece |
| --- | --- |
| Leitura | O editor considera a orientação da imagem e sinaliza grupos conhecidos, como EXIF, XMP e comentários, com valores pessoais ocultos por padrão. |
| Composição | O recorte é composto sobre branco. As anotações entram antes das tarjas. Pixels totalmente transparentes perdem a cor oculta de origem. |
| Escrita | Por padrão, o PNG RGB contém somente `IHDR`, `IDAT` e `IEND`. O editor pode reconstruir apenas textos curtos autorizados, em blocos `iTXt` individuais. Miniaturas e estruturas originais ficam de fora. |
| Conferência | O leitor reabre os bytes, verifica a estrutura, os códigos de integridade e as dimensões. Compara os pixels com a composição final e verifica as áreas protegidas. Uma falha obrigatória bloqueia a saída. |

**Como testar essa promessa?** Um [teste de imagem](tests/image.test.mjs) usa duas entradas sintéticas que diferem nos dados EXIF e XMP, nas cores de pixels totalmente transparentes e no conteúdo sob a tarja. Com a mesma tarja sólida, as duas cópias ficam **idênticas byte a byte**. Ao mudar um único pixel opaco fora da tarja, a saída muda.

Esse teste cobre as condições descritas. Dimensões, texto legível, reflexos, rostos, códigos QR e informações escondidas nos pixels visíveis ainda podem identificar a origem.

**Detectar com OCR** procura padrões em texto horizontal e nítido usando reconhecimento local de caracteres. Letras pequenas, baixo contraste e rotações podem causar erros. **Proteger tudo** cobre as sugestões do recorte. Para o que passou despercebido, pressione `R` e desenhe uma tarja.

<a id="logs"></a>
## Um log que continua útil

Em **Texto e código**, cole o exemplo abaixo. O e-mail se repete e o IP muda entre as duas requisições.

```text
09:15 GET /perfil usuario=demo@example.test origem=192.0.2.19
09:16 GET /faturas usuario=demo@example.test origem=192.0.2.26
```

Depois de substituir as ocorrências, a relação entre as linhas continua visível.

```text
09:15 GET /perfil usuario=[EMAIL_01] origem=[IP_01]
09:16 GET /faturas usuario=[EMAIL_01] origem=[IP_02]
```

O Redact procura e-mails, IPs, endereços MAC, CPF, CNPJ, telefones brasileiros, cartões e alguns tipos de segredo. Selecione qualquer outro trecho e use **Proteger seleção**. A cópia é relida em UTF-8 e analisada de novo. Um segredo reconhecido que continue exposto bloqueia a exportação.

A numeração recomeça em cada arquivo. Repetições ainda permitem inferências. Revise caminhos, nomes e identificadores internos antes de compartilhar. Um trecho de código alterado pode perder a sintaxe original.

### Vários arquivos, uma revisão por vez

Em **Proteger arquivo → Lote**, combine capturas, textos e outros arquivos com campos compatíveis. Use **Revisar** em cada linha e, depois de conferir a saída, **Adicionar ao lote**. Editar um item desfaz a aprovação dele. Quando todos estiverem aprovados, **Baixar ZIP** gera `protegidas.zip` com nomes neutros, como `protegida-01.png` e `protegida-02.txt`. O ZIP não tem senha nem criptografia.

| Entrada | Limites da interface | Saída |
| --- | --- | --- |
| PNG, JPEG ou WebP estático | Até 40 MiB, 8.192 px por lado e 12.582.912 pixels por imagem | PNG RGB |
| Texto, código ou log UTF-8 | Até 1.000.000 bytes por arquivo, 250.000 unidades UTF-16 e 5.000 marcações | TXT UTF-8 |
| Documentos, mídia e outros formatos compatíveis | Até 32 MiB, com limites menores conforme a [matriz de compatibilidade](docs/PLATAFORMA.md) | Mesmo formato, apenas para estruturas validadas |
| Lote misto | Até 20 arquivos, 25.165.824 pixels no total e 256 MiB de cópias antes dos cabeçalhos | ZIP |

## O que fica no dispositivo

- O arquivo portátil padrão incorpora o editor, as fontes, o motor e a base inicial. Somente os endereços fixos do manifesto e das regras na API do GitHub são permitidos pela política de conexões. O modo offline estrito mantém essas consultas desligadas. Nenhuma análise envia arquivos, nomes, hashes ou resultados.
- O auxiliar entrega os recursos da aplicação em loopback. O cache guarda recursos públicos e dados técnicos do canal. Ao clicar em **Verificar com ClamAV**, a aba envia os bytes ao auxiliar local. O motor usa temporários e tenta removê-los ao terminar. Guarde a pasta em disco local privado, sem sincronização.
- Prefira **Baixar** quando precisar dos mesmos bytes que foram verificados. A área de transferência e os aplicativos de destino podem alterar o conteúdo.
- **Limpar sessão** descarta os trabalhos e o histórico do editor. A opção de atualização, o histórico das bases e o catálogo público podem continuar no armazenamento do navegador. Downloads, área de transferência e históricos mantidos pelo sistema continuam sob seu controle. A limpeza não garante o apagamento físico imediato da memória.

<a id="testes"></a>
## Executar e conferir o projeto

Para **usar** o editor, basta o arquivo portátil. Para **desenvolver**, use Node.js 24 na raiz do projeto. Os recursos do editor e do motor YARA-X já acompanham o projeto. Para gerar e abrir a [prévia da edição web](http://127.0.0.1:4193/#downloads) sem o ClamAV, use `node static.mjs --preview`.

```sh
node portable.mjs --check
node server.mjs
```

O primeiro comando compara o portátil com as fontes e licenças locais sem modificar arquivos. O segundo abre o servidor em [127.0.0.1 na porta 4187](http://127.0.0.1:4187/). Use esse endereço para trabalhar com os módulos de [public/](public/). Após editar as fontes, execute `node portable.mjs` para reconstruir o portátil.

Em outro terminal, prepare o Playwright e o Chromium se ainda não estiverem instalados no ambiente de testes.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright
npx playwright install chromium
```

Com o servidor em execução, rode a suíte completa.

```sh
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
```

O [guia de revisão](docs/REVISAO.md) traz o roteiro manual, os resultados dos testes automatizados, a suíte adicional de OCR e os limites da validação em celular emulado. Para relatar um problema ou propor uma mudança, inclua um exemplo **fictício** que reproduza o comportamento. Preserve seus dados e os de terceiros.

### Para explorar o código

| Assunto | Documentação | Implementação |
| --- | --- | --- |
| Recorte, tarjas e integridade do PNG | [Imagem](docs/IMAGEM.md) | [Composição](public/core/image.js) · [PNG](public/core/png.js) |
| Reconhecimento local de caracteres | [OCR](docs/OCR.md) | [Reconhecedor](public/core/ocr.js) |
| Substituições, releitura e lotes | [Texto e ZIP](docs/TEXTO.md) | [Texto](public/core/text.js) · [Lote](public/core/batch.js) |
| Triagem local | [Arquivos e links](docs/DOWNLOADS.md) | [Arquivos](public/core/download.js) · [ZIP e Office](public/core/zip-review.js) · [Links](public/core/link-review.js) |
| YARA-X no navegador | [Funcionamento e testes](docs/YARA-X.md) | [Worker](public/core/yara.js) · [Regras](public/core/yara-rules.js) · [Versão web](static.mjs) |
| Distribuição offline | [Revisão](docs/REVISAO.md) | [Gerador](portable.mjs) · [Recursos](resources.mjs) |

## Próximos passos

A [CLI de texto](proximas/cli/README.md) e a [extensão de navegador](proximas/extensao/README.md) são experimentais. As próximas validações do editor incluem aparelhos físicos, outros navegadores e mais exemplos de OCR.

O [roteiro de segurança cotidiana](docs/DOWNLOADS.md#próximas-propostas-por-prioridade) prioriza ampliar a validação do ClamAV em outros ambientes, oferecer tarjas para QR Codes e ampliar a análise de mensagens e revisar planilhas antes do compartilhamento.

## Licença e créditos

O código próprio do DevnHack Redact é distribuído sob a [licença MIT](LICENSE). Ao reutilizá-lo, mantenha o aviso de direitos autorais e o texto da licença. [Referência da Open Source Initiative](https://opensource.org/license/mit).

As fontes [Archivo](public/assets/fonts/archivo-OFL.txt) e [IBM Plex Mono](public/assets/fonts/ibmplexmono-OFL.txt) e os [ícones Lucide](public/assets/lucide-LICENSE.txt) mantêm suas licenças originais. O [jsQR](public/assets/qr/LICENSE.txt) acompanha o aplicativo sob Apache 2.0. O [YARA-X](public/assets/yara-x/LICENSE.txt) é distribuído sob a BSD-3-Clause. O [SHA-256 incremental de @noble/hashes](public/assets/sha256/LICENSE.txt) mantém o aviso MIT. As [licenças e atribuições do catálogo](public/assets/rules/LICENSE.txt) acompanham os pacotes, inclusive o HTML portátil. MIT, BSD-2-Clause, DRL-1.1 e CC BY-SA 4.0 aplicam-se aos respectivos conjuntos de regras.

Os [créditos das bases de links](public/assets/links/SOURCES.txt) acompanham os índices. A derivação do cadastro do Banco Central permanece independente sob ODbL 1.0 e está disponível em JSON na Central de fontes. Os dados de alertas usam CC0. A [licença do repositório PhishDestroy](public/assets/links/LICENSE.txt) foi mantida.
