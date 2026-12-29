# Registro de domínios

**A comparação automática de links usa bases locais. A opção RDAP é uma simulação separada.** Não há provedor conectado, consulta de registro, token, abertura do endereço analisado, custo de API ou envio de casos pela simulação. O exercício não muda o resultado da verificação local.

## Como experimentar

1. Em **Verificar link**, faça a análise de um endereço sintético com formato público e sufixo conhecido. Um nome reservado de exemplo é bloqueado de propósito.
2. Em **Consultar domínio**, escolha **Simular consulta RDAP**. A prévia mostra o domínio registrável e identifica o destinatário como fictício. A simulação funciona mesmo sem conexão.
3. Escolha uma hipótese, confira a explicação e marque a autorização de uso único. **Cancelar e voltar** descarta a escolha. Trocar de hipótese ou mudar a conectividade também desfaz a autorização.
4. Acione **Simular uma vez**. O retorno contém uma situação e, quando cabível, datas fictícias. É necessária uma nova confirmação para repetir.

Os cenários incluem registro com data, registro sem data pública, ausência de registro nesta fonte, cota esgotada, falta de conexão, dado vencido, retorno de outro domínio e falha de leitura. Os dois últimos deixam a consulta inconclusiva. A idade do registro não indica por si só fraude ou legitimidade. Um retorno sem registro tampouco confirma disponibilidade.

A consulta manual em portais continua independente. Consulte o aviso de privacidade antes de copiar qualquer dado ou abrir um portal. A abertura externa, quando disponível, exige autorização própria e usa um endereço fixo sem parâmetros do caso. A opção de abrir o portal não faz parte do ensaio RDAP.

## Restrições implementadas

- A interface passa o hostname normalizado à função local. A separação pela lista de sufixos públicos usa também a seção privada. O adaptador só recebe o domínio registrável validado, o código fechado de cenário e o instante local do ensaio. Não recebe URL, subdomínio, usuário, senha, caminho, porta, parâmetros, arquivo ou hash.
- Bloqueios incluem entradas fora do formato de host, endereços IP e atalhos conhecidos, nomes reservados e locais, sufixos privados ou desconhecidos e certos identificadores longos. Esse filtro não consulta DNS e não demonstra que um nome está realmente publicado.
- A prévia é imutável e a confirmação é consumida uma só vez. A simulação tem espera máxima de dois segundos. Fechar o diálogo ou mudar de etapa descarta o resultado pendente. Não há tentativas em segundo plano, retenção em armazenamento do navegador nem repetição automática.
- O adaptador fictício produz respostas locais reduzidas. A validação aceita apenas a classe de domínio e o nome ASCII esperado. Usa até 16.384 unidades de texto JSON e 16 eventos, com datas UTC em segundos inteiros. Trata uma resposta de sucesso com mais de 24 horas como desatualizada. Esses limites são locais do ensaio. Não constituem cotas ou garantias de um registro real.
- A saída aceita apenas estado e instantes normalizados. Nenhum conteúdo de contato, instrução, URL retornada, mensagem de erro bruta ou redirecionamento vira uma ação na interface.

## Integração futura pendente

Uma consulta online real revelaria o domínio e, em uma conexão direta, o IP ao operador. Antes de habilitar qualquer serviço, verificar autorização, finalidade, cobertura, política de dados, custos, limites e condições de cada provedor. Identificar o destinatário exato na prévia. Isolar a opção da distribuição estritamente offline, sem relaxar sua CSP. Exigir cancelamento do transporte, limite de bytes antes da análise, exclusão de credenciais e referência, bloqueio de redirecionamentos e revisão da compatibilidade com respostas reais. Uma simulação bem-sucedida não comprova acesso real nem uma integração pronta para produção.

As referências para uma integração futura são o [mecanismo de descoberta da RFC 9224](https://www.rfc-editor.org/rfc/rfc9224.html), o [registro de serviços da IANA](https://www.iana.org/assignments/rdap-dns/rdap-dns.xhtml), o [uso de HTTP na RFC 7480](https://www.rfc-editor.org/rfc/rfc7480.html) e o [formato de respostas da RFC 9083](https://www.rfc-editor.org/rfc/rfc9083.html). A simulação não baixa esse registro nem implementa o protocolo em rede.

## Validação

Execute `node --test tests/rdap.test.mjs tests/domains.test.mjs`. Os casos sintéticos incluem minimização, bloqueios, consentimento, respostas inválidas ou excessivas e cancelamento. O diálogo isolado usa Chromium em tela emulada de 320 px, teclado, toque, movimento reduzido, modo offline e CSP sem conexões. O teste intercepta os recursos locais e falha se detectar requisições inesperadas. Essa verificação não representa um ensaio em celular físico.
