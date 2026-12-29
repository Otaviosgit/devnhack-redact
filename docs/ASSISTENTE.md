# Explicações e simulação em Configurações

**Explicar em linguagem simples** usa textos locais ligados aos sinais e limites da análise. Funciona offline. **Configurações → IA** oferece uma demonstração separada da autorização por uso. Não há modelo ativo, conta, chave, treinamento, serviço externo ou cobrança. Sem análise aberta, a prévia identifica claramente um PDF fictício.

## O que testar

1. Analise um caso sintético e abra a seção IA. A prévia lista nomes e códigos de evidência. Os códigos identificam categorias e já podem revelar algo sobre o caso.
2. Use **Simular uma vez**. Apenas o simulador local recebe os códigos listados. A demonstração preserva o resultado, a recomendação e os limites originais.
3. Pressione **Cancelar**, mude de seção ou feche a janela durante a simulação. Uma resposta atrasada será descartada. Para tentar novamente é preciso autorizar uma nova prévia.

O módulo `public/core/assistant.js` reduz a análise a até três códigos distintos conhecidos e dois indicadores gerais opcionais de privacidade e cobertura. Ignora itens desconhecidos. Sem evidência reconhecida, explica apenas o alcance da análise. Nunca transmite texto da tela, instruções de documentos, domínios, caminhos, URLs, dados de metadados, bytes, hashes, chaves ou o objeto da decisão ao adaptador.

A interface de teste recebe `{codes}` congelado e `AbortSignal`. Só admite como resposta uma string JSON canônica de até 256 caracteres com a chave `order` e uma permutação exata dos códigos autorizados. A aplicação escolhe cada frase a partir de seu próprio catálogo e a apresenta como texto. O adaptador não decide risco, cria achados, recomenda novas ações ou opera ferramentas. O simulador preserva a ordem. A espera é de no máximo três segundos, com descarte de respostas inválidas e tratamento de falhas sem revelar mensagens externas.

Com o servidor do projeto em loopback e `REDACT_PORT` apontando para a porta em uso (padrão 4187), execute `node --test tests/assistant.test.mjs`. A bateria sintética cobre dados enganosos, ausência de chamadas de rede do simulador, autorização única, ordem de resposta, omissão ou invenção de evidências, erro, tempo e cancelamento. Esses testes avaliam um contrato fechado, sem medir a qualidade de qualquer modelo externo. O teste de interface usa Chromium emulado a 320 px, movimento reduzido e teclado. Depois de carregar o aplicativo, bloqueia a rede e verifica foco, prévia, cancelamento e preservação do relatório. Para rodar somente os testes de contrato, use `node --test --test-skip-pattern="IA · prévia" tests/assistant.test.mjs`.

## Opção futura, ainda indisponível

Qualquer integração real dependeria de decisão explícita sobre provedor, destino, jurisdição, retenção, termos, preço e consentimento. A edição web e o HTML portátil permaneceriam sem campos de chave. O fluxo previsto para um aplicativo nativo confiável é o seguinte.

- Cadastrar e revogar a credencial no próprio aplicativo, com cofre do sistema operacional. A interface web só receberia um estado de disponibilidade. Sem segredos de automação, arquivos de configuração em claro, armazenamento do navegador ou logs de chave.
- Vincular a autorização à origem local, à prévia exata e a uma única tentativa. Bloquear chamadas no modo offline estrito. Informar destinatário, implicações de privacidade, limite de consumo e possível custo antes de cada autorização.
- Limitar provedor, modelo, saída, tempo, frequência e orçamento. Orçamento inicial zero, sem novas tentativas automáticas e sem ferramentas. Nunca incluir dados originais como instrução para o modelo.
- Manter a validação de códigos e a explicação local mesmo se o provedor falhar. Interromper o processamento local após o cancelamento não retiraria dados já enviados a um serviço real.

Não há implementação do cofre, cliente remoto ou autorização para ativá-los nesta entrega.
