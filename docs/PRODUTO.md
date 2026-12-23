# DevnHack Redact

**Privacy before sharing.** Uma ferramenta para revisar o que uma captura, um trecho de código ou um log pode revelar antes de compartilhar uma cópia. O conteúdo permanece no dispositivo. A interface padrão é em português do Brasil.

## A experiência

O primeiro gesto já começa o trabalho. Aceitar uma imagem arrastada, colada ou selecionada, texto colado em um editor e um exemplo fictício para experimentar sem arquivos pessoais. No celular, destacar a escolha de arquivo e os controles por toque. Preservar o original.

1. **Inspecionar.** Separar os achados em metadados e conteúdo visível. Mostrar o que foi examinado, o que foi encontrado e o que ficou de fora. Ocultar os valores sensíveis por padrão. Permitir localizar cada sugestão na imagem ou no texto.
2. **Proteger.** Deixar a pessoa confirmar, corrigir e remover sugestões, desenhar áreas, ampliar, recortar, desfazer e refazer. Na imagem, substituir os pixels marcados por cobertura opaca antes de qualquer efeito estético. No texto, usar identificadores consistentes dentro do trabalho, como [EMAIL_01] e [IP_01]. Substituir possíveis segredos sem guardar o valor em um relatório.
3. **Verificar.** Ler novamente os bytes gerados, de forma independente da prévia do editor. Mostrar lado a lado as verificações concluídas, os alertas e o que ainda exige revisão humana. Bloquear a saída quando uma verificação obrigatória falhar. Só copiar ou salvar a versão tratada, com nome neutro.

## Identidade e interação

Usar o símbolo da DevnHack, a família Archivo para a hierarquia visual e IBM Plex Mono nos dados. Fundo #080A09, texto #F5F6F2, verde-limão #B1FF36, secundário #AAAEAD e divisórias #FFFFFF24. Linhas finas e espaço de leitura. A informação sobre o estado da proteção deve ser compreensível sem depender da cor.

Explorar uma assinatura própria para o Redact. Uma linha de inspeção percorre uma captura de exemplo e os trechos marcados se transformam em tarjas tipográficas. O movimento cessa durante a edição. Preservar a nitidez das imagens, a navegação por teclado, o foco visível e a preferência de movimento reduzido. Nunca expor um dado real em uma animação ou reverter uma máscara por mero toque ou passagem do mouse.

Estilos previstos para as tarjas incluem sólido, Matrix, Glitch, Terminal e DevnHack. As decorações partem de padrões independentes do conteúdo oculto. A proteção não depende de desfoque, pixelização ou camadas removíveis.

## Privacidade e verificações

- Processar localmente, sem conta, upload, anúncios, telemetria, análise de uso, OCR remoto ou dependências externas no uso do aplicativo. Distribuir fontes e modelos necessários junto com a aplicação. Testar sem acesso à internet.
- Tratar os arquivos como entrada não confiável. Limitar tamanho e área em pixels, validar conteúdo e tratar arquivos inválidos, animações e formatos incompatíveis de modo explícito. Não interpretar texto do usuário como HTML ou código executável.
- Trabalhar em memória. Não persistir originais, valores encontrados, históricos ou mapeamentos em cache, armazenamento local ou logs. Permitir limpar a sessão. Uma eventual cache para uso offline deve conter somente os recursos do aplicativo.
- Gerar um novo PNG RGB opaco com dimensões finais e orientação correta. Descartar regiões cortadas, informações de pixels transparentes, miniaturas e metadados opcionais da origem. Não transportar bytes do arquivo original. Verificar estrutura, fim do arquivo, dimensões, decodificação e cobertura das áreas marcadas. Se a saída for textual, verificar o texto final e alertar para ocorrências pendentes.
- Distinguir ausência de metadados opcionais de anonimato. Dimensões e pixels visíveis, contexto, esteganografia ou uma detecção incompleta podem revelar informações. Não prometer anonimato total. Não afirmar que a cópia permanece inalterada após o processamento em outra plataforma.

## Critérios de aceitação

- Reproduzir com dados sintéticos o teste inicial. Duas entradas de dimensões iguais com os mesmos pixels visíveis fora da máscara e diferenças apenas em EXIF, XMP, áreas protegidas e RGB de pixels transparentes devem produzir, no modo sólido determinístico, PNGs idênticos byte a byte. Mudar um pixel opaco fora da máscara deve mudar a saída.
- Conferir regiões junto às bordas, escala e recorte, orientação, transparência, metadados, conteúdo após o final do PNG e entrada inválida. Testar um resultado adulterado para provar que o verificador detecta a mudança. Não registrar dados de usuários em testes.
- Validar o reconhecimento de texto local em imagens de exemplo, alertas de detecção imperfeita, revisão manual e substituições repetidas em texto, código e logs. Conferir que um arquivo de um lote não contamina o seguinte.
- Testar fluxos completos no computador e no celular, por teclado e toque, incluindo exportação e reabertura do arquivo gerado, funcionamento offline e inexistência de envios de conteúdo.

## Estado da implementação

O editor web reúne inspeção de metadados, edição de imagens, OCR local, proteção de texto, processamento em lote e verificação da cópia gerada. O [guia de revisão](REVISAO.md) reúne os limites e os testes. A [interface de linha de comando](../proximas/cli/README.md) e a [extensão de navegador](../proximas/extensao/README.md) são experimentais.
