<h1 align="center">
  <img src="docs/capa.png" alt="DevnHack Redact — privacidade antes de compartilhar" width="100%">
</h1>

<p align="center">
  <strong>Mostre o erro. Preserve os dados de quem apareceu na tela.</strong><br>
  Proteja capturas de tela, trechos de código e logs no próprio navegador.<br>
  Sem conta, sem instalação e sem enviar o arquivo para um servidor.
</p>

<p align="center">
  <a href="#primeira-copia">Começar</a> ·
  <a href="#por-dentro">Como o PNG é verificado</a> ·
  <a href="#logs">Exemplo de log</a> ·
  <a href="#testes">Executar os testes</a> ·
  <a href="LICENSE">MIT</a>
</p>

Você precisa abrir uma ocorrência. A captura mostra o erro, mas também exibe um telefone e um endereço IP. O log ajuda a reproduzir o problema, mas identifica a mesma pessoa em várias requisições. O **DevnHack Redact** permite retirar esses dados e conferir o que a outra pessoa vai receber.

<a id="primeira-copia"></a>
## Sua primeira cópia

1. Abra [**Redact.html**](Redact.html) no repositório e use a seta de download do arquivo. Se já baixou o projeto, basta abrir o arquivo da pasta principal no Chrome. Ele funciona offline desde a primeira abertura.
2. Use a captura fictícia que já vem no editor. O e-mail e o telefone estão cobertos. O endereço IP ainda está visível.
3. Em **Conteúdo**, selecione a sugestão do IP, confira as bordas da área e clique em **Proteger**. Use **Metadados** para descobrir quais grupos de informação acompanham o arquivo original.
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

> **Antes de abrir um arquivo**
>
> Use material de origem conhecida. O Redact 0.1.0 verifica a cópia que ele próprio gera. Ele não examina arquivos em busca de vírus, não abre PDFs e não determina se um download é seguro.

<a id="por-dentro"></a>
## Para onde vão os pixels e os metadados?

O editor constrói um PNG novo a partir do recorte. Você pode escolher **Sólido**, **Matrix**, **Glitch**, **Terminal** ou **DevnHack**. Em todos os estilos, a área recebe uma base opaca antes do efeito visual.

| Etapa | O que acontece |
| --- | --- |
| Leitura | O editor considera a orientação da imagem e sinaliza grupos conhecidos, como EXIF, XMP e comentários, sem exibir os valores pessoais no inspetor. |
| Composição | O recorte é composto sobre branco. As anotações entram antes das tarjas. Pixels totalmente transparentes perdem a cor oculta de origem. |
| Escrita | O gerador grava um PNG RGB somente com os blocos `IHDR`, `IDAT` e `IEND`. Os blocos de metadados e as miniaturas do original ficam de fora. |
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

Em **Lote**, combine capturas e textos. Use **Revisar** em cada linha e, depois de conferir a saída, **Adicionar ao lote**. Editar um item desfaz a aprovação dele. Quando todos estiverem aprovados, **Baixar ZIP** gera `protegidas.zip` com nomes neutros, como `protegida-01.png` e `protegida-02.txt`. O ZIP não tem senha nem criptografia.

| Entrada | Limites da interface | Saída |
| --- | --- | --- |
| PNG, JPEG ou WebP estático | Até 40 MiB, 8.192 px por lado e 12.582.912 pixels por imagem | PNG RGB |
| Texto, código ou log UTF-8 | Até 1.000.000 bytes por arquivo, 250.000 unidades UTF-16 e 5.000 marcações | TXT UTF-8 |
| Lote misto | Até 20 arquivos, 25.165.824 pixels no total e 256 MiB de cópias antes dos cabeçalhos | ZIP |

## O que fica no dispositivo

- O editor processa os arquivos em memória. A versão portátil incorpora o código, as fontes e os ícones e bloqueia conexões com `connect-src 'none'`.
- No modo de desenvolvimento, o servidor entrega os recursos da aplicação em loopback. O cache offline guarda esses recursos. O editor não salva rascunhos, originais ou resultados no armazenamento do navegador.
- Prefira **Baixar** quando precisar dos mesmos bytes que foram verificados. A área de transferência e os aplicativos de destino podem alterar o conteúdo.
- **Limpar sessão** descarta os trabalhos e o histórico do editor. Downloads, área de transferência e históricos mantidos pelo sistema continuam sob seu controle. A limpeza não garante o apagamento físico imediato da memória.

<a id="testes"></a>
## Executar e conferir o projeto

Para **usar** o editor, basta o arquivo portátil. Para **desenvolver**, use Node.js 24 na raiz do projeto. O editor e o servidor dispensam dependências de execução.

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

O [guia de revisão](docs/REVISAO.md) traz o roteiro manual, os resultados dos 45 testes, a suíte adicional de OCR e os limites da validação em celular emulado. Para relatar um problema ou propor uma mudança, inclua um exemplo **fictício** que reproduza o comportamento. Preserve seus dados e os de terceiros.

### Para explorar o código

| Assunto | Documentação | Implementação |
| --- | --- | --- |
| Recorte, tarjas e integridade do PNG | [Imagem](docs/IMAGEM.md) | [Composição](public/core/image.js) · [PNG](public/core/png.js) |
| Reconhecimento local de caracteres | [OCR](docs/OCR.md) | [Reconhecedor](public/core/ocr.js) |
| Substituições, releitura e lotes | [Texto e ZIP](docs/TEXTO.md) | [Texto](public/core/text.js) · [Lote](public/core/batch.js) |
| Distribuição offline | [Revisão](docs/REVISAO.md) | [Gerador](portable.mjs) · [Recursos](resources.mjs) |

## Próximos passos

A [CLI de texto](proximas/cli/README.md) e a [extensão de navegador](proximas/extensao/README.md) são experimentais. As próximas validações do editor incluem aparelhos físicos, outros navegadores e mais exemplos de OCR.

Uma frente futura da DevnHack é estudar a análise de imagens, PDFs e outros arquivos em busca de indícios de malware. Essa ideia é independente da proteção de dados e ainda não está implementada.

## Licença e créditos

O código próprio do DevnHack Redact é distribuído sob a [licença MIT](LICENSE). Ao reutilizá-lo, mantenha o aviso de direitos autorais e o texto da licença. [Referência da Open Source Initiative](https://opensource.org/license/mit).

As fontes [Archivo](public/assets/fonts/archivo-OFL.txt) e [IBM Plex Mono](public/assets/fonts/ibmplexmono-OFL.txt) e os [ícones Lucide](public/assets/lucide-LICENSE.txt) mantêm suas licenças originais. O arquivo portátil inclui os quatro avisos.
