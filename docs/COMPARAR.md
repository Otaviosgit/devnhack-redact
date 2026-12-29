# Conferir uma cópia já salva

Use **Conferir a cópia** para conferir novamente um arquivo do disco, inclusive numa sessão diferente da usada para exportar.

## Comparação de documentos, mídia e outros formatos

Escolha o original e a cópia de mesmo formato que você salvou. Para os formatos com remoção seletiva e até 32 MiB, a ferramenta calcula quais campos removíveis deixaram de aparecer, repete a transformação em memória e compara todos os bytes em blocos de até 256 KiB. Se qualquer parte mudar ou faltar, o resultado fica sem confirmação. Funciona apenas para os perfis de gravação disponíveis nesta versão. Uma mudança feita em outro programa pode causar divergência. A conferência de texto editável continua no momento da exportação do TXT.

## Fotos e PNGs

1. Escolha o original estático em JPEG, PNG ou WebP.
2. Selecione a cópia PNG exportada pelo Redact.
3. Pressione **Comparar**. Leia a coluna da cópia e os limites informados.
4. Examine visualmente a imagem antes de compartilhar. Confira rostos, textos, reflexos, bordas e áreas ocultadas. Revise também o nome que dará ao arquivo.
5. Use **Limpar** ou feche a janela. Durante a leitura, **Cancelar** descarta a seleção. A edição em andamento permanece aberta.

Cada arquivo deve ter conteúdo e até 40 MiB, com no máximo 8.192 pixels por lado e 12.582.912 pixels no total. Se um aplicativo de mensagens ou outro editor recodificou a imagem, ela pode sair do perfil esperado. Tente o PNG original salvo pelo Redact.

## Como interpretar

A ficha lê os dois arquivos desde o início por meio de `inspectPhoto`. A conferência de saída usa `verifyPNG` e exige um PNG RGB de 8 bits por canal, opaco, sem entrelaçamento, IHDR, um IDAT e IEND, sem dados posteriores. Entre IHDR e IDAT, só são admitidos os registros iTXt de texto simples do catálogo de retenção. Cada registro é validado e mostrado como dado presente. Durante a exportação, é necessário corresponder exatamente às escolhas do editor. Fora da sessão, não há como recuperar a autorização original. Verifica a ordem dos blocos e o CRC, expande as linhas com limites de tamanho e filtro zero e confirma a decodificação e as dimensões no navegador. A leitura do original restringe-se à estrutura e aos metadados suportados.

- **Retirado** na ficha resumida exige um campo lido na origem, ausente na cópia, uma verificação bem-sucedida do PNG e as duas leituras completas nos grupos reconhecidos.
- **Ausente** descreve o resultado para o campo examinado. Se alguma leitura ficou parcial, a ficha não confirma remoções, mesmo quando há GPS lido no original e ausente na cópia. Isso pode ocorrer por conteúdo interno não interpretado, inclusive perfis ICC.
- **Leitura parcial** pede revisão dos limites. Se o PNG contém blocos adicionais ou falha na decodificação, a ficha pode mostrar os campos lidos, sem declarar a cópia conferida.

Na comparação detalhada, a tabela por código mostra o que foi encontrado e o que mudou no perfil verificado do PNG. Um bloco descartado pode ter conteúdo desconhecido. A remoção de um bloco não garante que os mesmos dados tenham desaparecido dos pixels ou de outros campos preservados.

A conferência é independente da sessão de edição. Um PNG de outra origem também pode passar. O resultado não estabelece relação entre os dois arquivos, autoria, anonimato, correspondência entre pixels ou cobertura de cada área sensível. A rotação ou o recorte pode alterar as dimensões. A confirmação de máscaras nas coordenadas do editor continua a ser feita durante a exportação.

## Privacidade e cancelamento

A janela usa arquivos selecionados localmente, sem persistência de casos, consulta, envio ou exibição de nomes. O botão **Comparar** consome a seleção. O resultado fica só no diálogo. Cancelar, fechar ou substituir o diálogo invalida a leitura anterior e descarta respostas atrasadas. Uma operação já iniciada pelo navegador, como uma leitura de bytes ou decodificação, pode terminar internamente antes da liberação de memória. Esta função não promete eliminação física da memória.

## Testes

Com o navegador de testes do projeto disponível, execute `node --test tests/compare.test.mjs tests/photo.test.mjs`. A página isolada roda em Chromium com o contexto offline e módulos locais entregues em memória, sem iniciar servidor. Os testes usam um PNG exportado pelo próprio editor, verificam o IDAT também com o zlib do Node, exercitam os três formatos de origem, teclado e tela de 320 pixels, conteúdo privado oculto, erros de estrutura, filtro, CRC e limites, leitura parcial e cancelamento. A asserção da ficha de foto considera o ICC que o navegador pode incluir no WebP gerado. A comparação rejeita tráfego após o carregamento dos módulos de teste.

A página isolada não mede o consumo de memória do aplicativo inteiro nem substitui a validação da distribuição completa ou de um aparelho físico.
