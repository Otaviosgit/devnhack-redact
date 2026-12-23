# CLI experimental de texto

Esta prova local pertence à próxima etapa do Redact. Ela processa somente texto UTF-8, incluindo trechos de código e logs. Não há suporte a imagens, OCR ou lotes pela linha de comando. A CLI ainda não foi preparada para distribuição.

## Experimentar

Use Node.js 24 na pasta `devnhack-redact`. Não é preciso instalar pacotes ou iniciar o servidor web. Os exemplos para PowerShell 7 usam dados fictícios.

```powershell
node proximas/cli/redact.mjs --ajuda
Write-Output 'contato=demo@exemplo.test ip=192.0.2.19' | node proximas/cli/redact.mjs
Write-Output 'contato=demo@exemplo.test ip=192.0.2.19' | node proximas/cli/redact.mjs --sanitizar
```

Sem opções, a CLI escreve em `stderr` apenas as contagens por tipo, inclusive os zeros. A saída padrão fica vazia. Com `--sanitizar`, a CLI substitui todos os achados, relê os bytes gerados e faz uma segunda varredura. Só então envia a cópia para `stdout`. O último exemplo produz `contato=[EMAIL_01] ip=[IP_01]`. O aviso de revisão vai para `stderr`.

A entrada deve vir de um pipe em UTF-8. A CLI recusa leitura interativa, nomes de arquivos e argumentos de conteúdo. O limite é de 1.000.000 de bytes, 250.000 unidades UTF-16 e 5.000 marcações. A cópia mantém as quebras de linha recebidas e o marcador UTF-8 inicial, se houver. O shell pode modificar a codificação ou as quebras de linha antes de entregar o texto.

| Código de saída | Significado |
| --- | --- |
| 0 | Contagem, ajuda ou emissão da cópia concluída. |
| 1 | Erro de escrita no destino do fluxo. |
| 2 | Opção ou entrada recusada, limite excedido ou falha de processamento. |
| 3 | Emissão bloqueada por falta de substituições, divergência, achados restantes ou caracteres de controle em uma saída para terminal interativo. |

## Privacidade e revisão

A CLI reutiliza o [núcleo de texto](../../docs/TEXTO.md) da aplicação web. Ela não acessa serviços, não grava arquivos e não inclui valores ou caminhos nos diagnósticos. O conteúdo ainda visível sai em `stdout` quando a sanitização é solicitada. Revise nomes, caminhos, contexto, segredos fora dos padrões e a sintaxe do código antes de compartilhar. Use o editor web se precisar selecionar manualmente trechos adicionais.

Use apenas dados fictícios em comandos digitados. O histórico do shell, o terminal e o processo que fornece ou recebe o texto podem guardar cópias. Mantenha os fluxos separados e confira o código de saída. Quando a saída vai para um pipe, caracteres de controle presentes na cópia são preservados.

## Testes

```powershell
node --test tests/cli.test.mjs
```

Os testes abrem processos locais com entradas sintéticas em memória. Verificam contagens, preservação do texto fora das substituições, separação dos fluxos, achados residuais, limites, UTF-8 inválido e rejeição de argumentos indevidos.
