# Redact & Check · DevnHack

## Revisão de 29/12/2026

A edição 0.10.0 sucede a 0.9.0, commit `6c3e711`. Esta ficha reúne as funcionalidades, os ensaios e os limites da revisão. Os resultados de desenvolvimento foram medidos antes da renovação dos índices incorporados. Consulte os [tamanhos e resumos da distribuição](REVISAO.md).

## Em um minuto

1. Abra [a prévia local](http://127.0.0.1:4196/devnhack-redact/#downloads) com o servidor de ensaio ativo ou [o portátil](../Redact.html) diretamente do disco. O portátil começa offline.
2. Em **Verificar arquivo**, escolha **Foto com GPS**. Localize o aviso, clique em **Proteger uma cópia**, oculte uma área e use **Verificar e exportar**. Revise o que continua visível antes de confirmar. A cópia PNG é lida outra vez. O original permanece intacto.
3. Se já tem dois arquivos no dispositivo, use **Conferir a cópia** e selecione uma foto original e um PNG salvo pelo editor. A comparação não depende do resultado anterior. O exemplo incorporado serve ao primeiro caminho e não cria um original no disco.
4. Em **Verificar link**, experimente **Pix em dobro**. Leia o servidor e os sinais, depois **Explicar em linguagem simples**. O sufixo reservado do exemplo impede a comparação com listas. Para conferir a política de atualização, veja **Central de fontes**.
5. Abra a ficha no resultado. Os valores privados disponíveis exigem um gesto para aparecer. Escolha os campos, confira a prévia e baixe apenas se desejar guardar um relatório. Fechar a ficha limpa a seleção e oculta novamente os valores.
6. **Alt + 1**, **2**, **3** e **4**, sempre com Alt, levam à proteção de imagem, verificação de arquivo, verificação de link e comparação. O sistema pode reservar algum atalho. Os botões também funcionam pelo teclado. A troca de entrada descarta o caso. Abrir e fechar Configurações preserva a análise. **Limpar sessão** descarta as edições. Arquivos baixados e a área de transferência são controlados pelo sistema.

## Entregas e evidências

| Item | Situação nesta cópia | Prova e limite |
| --- | --- | --- |
| Agendamento | Diagnóstico e correção no coletor | [Registro, revisão reproduzida e códigos de falha](CANAL-LINKS.md). A execução de 29/12 às 04h13 UTC na 0.9.0 renovou 3 de 4 fontes. Não há prova de que o executor recebeu os mesmos bytes da reprodução. |
| Fontes de links | Comparação automática local efetiva | Duas listas do PhishDestroy, Phishunt e referências do Banco Central. Cada fonte tem validade própria. O cadastro bancário não certifica páginas. Sem navegação, resolução de nomes ou envio do destino. `link-safety.test.mjs` cobre revogação de autorização, cache, expiração e recuperação assinada de uma só fonte. |
| Decisão e navegação | Implementadas | Ação, motivo, cobertura e privacidade separados. GPS confirmado ganha prioridade quando não há alerta de abertura. Códigos de evidência orientam a explicação. Atalhos diretos sem mudança de URL. `case.test.mjs`, `check.test.mjs`, `download-ui.test.mjs`. |
| Ficha e relatório | Implementados | Tamanho, formato provável, extensão, modificação informada pelo sistema, momento da leitura, campos e limites. O SHA-256 fica no painel de comparação. Origem e estado por campo. TXT de seleção explícita, sem valor livre, nome do arquivo, endereço, autoria, localização ou resumo criptográfico. A própria categoria escolhida pode revelar informação. |
| Foto e comparação | Implementadas | [Comparação independente](COMPARAR.md) e testes de foto, PNG, imagem e lote. JPEG, PNG e WebP compatíveis com o editor. EXIF com datas válidas pode ser revelado na ficha completa. Sem conversão de fuso implícita. Não há mapa. Uma comparação parcial não confirma remoção. Só a exportação ligada à edição sabe quais regiões deveriam estar opacas. Uma dupla de arquivos escolhida depois não prova a mesma origem. |
| Mídia e procedência | Leitura estática limitada | [Detalhes e amostras](MIDIA.md). HEIC, HEIF, AVIF, TIFF, MP4, MOV, M4A, WAV, FLAC, MP3 e ID3. Sem promessa de decodificação ou edição desses formatos. C2PA identifica estrutura quando reconhecida. Integridade e confiança no emissor ficam sem verificação. |
| Documentos e pacotes | Leitura estática limitada | [PDF, OOXML, ZIP, TAR, RAR, 7z e gzip](DOCUMENTOS.md). Só partes de propriedades e relações elegíveis são expandidas em memória. PDF protegido, ZIP parcial e arquivos desconhecidos preservam as ressalvas. Sem leitura completa, edição, execução de macros, extração recursiva ou tentativa de senha. |
| Mensagens, QR e programas | Leitura estática limitada | [Matriz e licença](MENSAGENS.md). EML indica remetente declarado, divergências e um destino reconhecido. QR usa jsQR incorporado. O host extraído é comparado no aparelho. Não há carregamento de imagens externas, pagamentos, abertura de anexos ou execução. Marcadores de assinatura não confirmam editor ou integridade. |
| Proteção existente | Preservada | Imagem, OCR local, tarja opaca, anotação, recorte, lote, texto, logs, comparação SHA-256 e YARA-X. O auxiliar de Windows permite ClamAV sob ação explícita. Um arquivo sem detecções continua podendo ser perigoso. |
| Registro de domínio | Simulação opcional | [RDAP](RDAP.md). Domínio registrável, prévia, consentimento por tentativa, cancelamento e cenários de indisponibilidade ou contradição. Os portais manuais continuam separados e só abrem com ação explícita. A detecção automática funciona sem esse passo. |
| CERT Polska | Estudo isolado | [Cobertura, validade e remoções](SINAIS-DE-DOMINIO.md). Só dados sintéticos. Nenhuma lista real, agenda ou quinta fonte. |
| Explicação e IA | Explicação real offline e simulador separado | [Dados mínimos, avaliações e cofre futuro](ASSISTENTE.md). Sem modelo ativo ou treinamento. Nenhum campo de chave, uso dos segredos de assinatura ou conexão ao provedor. O simulador só ordena códigos permitidos. Não decide o risco. |
| Acessibilidade | Validação automatizada e inspeção visual | Foco, teclado, toque emulado, rótulos, avisos de estado, alto contraste, movimento reduzido e larguras de 320 a 1.440 px. Cenário equivalente a 200% emulado com metade da área CSS. Faltam leitura humana com leitor de tela e testes em aparelho físico. |
| Custo de carregamento | Medido localmente | [Perfil e picos amostrados](PERFIL.md). O perfil mede a montagem de desenvolvimento indicada pela soma de verificação. Os números não representam a memória total do navegador. |

## Limites comuns

A inspeção complementar usa um worker descartável por caso, com cancelamento e prazo de oito segundos. O leitor estrutural recebe até 4 MiB iniciais e 2 MiB finais. Uma falha conserva o restante da triagem. A interpretação de QR pode precisar dos bytes completos de imagens raster elegíveis até 40 MiB e 12,5 milhões de pixels, reduzidas a até 1.280 px por lado. Na edição portátil a decodificação da imagem usa o contexto do documento por compatibilidade com WebKit. A leitura do símbolo permanece isolada no worker. Um pedido de cancelamento invalida o resultado mesmo se o navegador ainda estiver terminando uma decodificação nativa.

Um código não reconhecido, uma imagem ilegível ou uma extensão incomum não confirmam ameaça nem segurança. Uma etiqueta pode ser falsa. Texto visível, reflexos, rostos, códigos e pistas de localização podem continuar nos pixels. Confira o que será compartilhado. Não encaminhe arquivos suspeitos.

## Distribuições

| Como abrir | Rede e armazenamento | ClamAV |
| --- | --- | --- |
| [Redact.html](../Redact.html) | Offline estrito no início. Links atualizáveis só por importação. O usuário pode permitir separadamente a consulta do canal YARA-X. | Indisponível |
| [Redact-Atualizavel.html](../Redact-Atualizavel.html) | Offline estrito no início. Exige autorização específica para as bases de links e permite desativar fontes. | Indisponível |
| [Prévia estática](http://127.0.0.1:4196/devnhack-redact/#downloads) | Subpasta em loopback, sem cabeçalhos especiais. O carregamento web e a manutenção de cache precisam da origem. Uma hospedagem externa veria metadados de conexão, inclusive IP. Offline estrito suspende consultas de bases. | Indisponível |
| [Servidor local](http://127.0.0.1:4195/#downloads) | O navegador fala com o processo local. A opção do antivírus entrega bytes ao auxiliar em loopback e usa temporários locais. | Opcional no Windows com motor preparado |

Preferências e pacotes públicos verificados podem persistir. O aplicativo não grava uma lista de casos. Downloads, histórico do navegador, extensões instaladas, capturas, ferramentas de diagnóstico e área de transferência ficam fora dessa garantia. A autorização para atualizar uma base não autoriza envio de casos. O modo web não oferece a mesma ausência de tráfego desde a abertura que o HTML portátil em modo estrito.

## Resultado da rodada de 29/12/2026

- **319 de 319 testes aprovados**, sem falhas, cancelamentos ou testes ignorados. Tempo total de 275,8 segundos com concorrência 2. Inclui Chromium, verificações dos leitores, cancelamento, cache, CSP, assinaturas, recuperação, componentes web, CLI e extensão em ensaio local.
- **OCR separado** aprovado com cartão sintético de 40 áreas, JPEG, contraste, cancelamento, limites e isolamento de rede.
- **WebKit 26.5** aprovado em 390 × 844 com iPhone emulado e 1.440 × 920 com mouse, tanto na subpasta HTTP quanto em `file:`. Os testes permitiram somente carga inicial e blobs locais. O exemplo YARA-X de 1.600 regras levou entre 22,9 e 28,2 segundos neste ambiente. A leitura de QR na foto, o aviso de localização e a verificação da cópia passaram nos quatro cenários. A primeira tentativa revelou uma incompatibilidade de leitura de Blob pelo worker do portátil. A repetição com transferência das janelas em memória passou.
- **ClamAV real 1.5.5** com base diária 28224, alerta de extensão preservado e comparação independente do SHA-256 de um documento fictício. O controle positivo com texto benigno foi detectado pela base de ensaio. Não surgiram temporários adicionais ou respostas privadas em cache.
- **Duas montagens portáteis** conferidas contra as fontes e licenças locais. A medição de desempenho usou 40 contextos Chromium e quatro passagens adicionais de amostragem dos picos. Não houve comunicação externa dos casos nos testes instrumentados. Não foi realizada captura global do tráfego do sistema.

## Como validar

Na raiz do Redact, com Node 24 e Playwright já disponíveis, execute em PowerShell. Os dois servidores ocupam terminais separados, vinculados apenas a 127.0.0.1.

```powershell
$env:REDACT_PORT='4195'
node server.mjs
```

```powershell
$env:REDACT_PORT='4196'
node static.mjs --pages --preview
```

Em outro terminal, com as cópias portáteis correspondendo às fontes, rode

```powershell
node portable.mjs --check
node portable.mjs --links --check
$env:REDACT_PORT='4195'
node --test --test-concurrency=2 tests/*.test.mjs
node tests/ocr.mjs
node tests/perfil.mjs
node tests/perfil.mjs --pico
$env:REDACT_PORT='4196'
node tests/webkit-yara.mjs --pages --desktop
```

O ensaio WebKit usa o runtime local documentado no teste. Se houver um motor ClamAV já preparado, use a porta 4195 com `node tests/clamav-real.mjs` e `node tests/clamav-sinal.mjs`. A segunda prova cria uma assinatura exclusiva para texto benigno em uma base temporária isolada. Não é uma medida de eficácia contra ameaças reais.

## Pendências e reversão

Em cada ciclo, conferir o evento, as fontes devidas, os seriais e as datas. Não alterar o relógio ou baixar critérios para obter êxito. Manter a política de isolamento das assinaturas. Não há implantação de Pages nesta revisão.

A aplicação anterior continua disponível em `6c3e711`. Para comparar ou reverter, monte essa revisão em diretório separado sem substituir o trabalho local. Preserve os canais assinados e a proteção contra regressão. Encerre apenas os servidores deste ensaio com Ctrl+C. Um navegador com cache antigo pode exigir uma nova navegação após o service worker concluir a atualização.
