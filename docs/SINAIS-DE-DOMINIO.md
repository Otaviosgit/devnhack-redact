# CERT Polska como fonte complementar de alertas

**A comparação fica restrita aos testes.** A lista pode acrescentar um aviso local, mas sua utilidade para o público brasileiro precisa ser medida. Uma edição embutida em um HTML portátil envelheceria rapidamente. A aplicação não consulta essa fonte, não inclui a lista e não bloqueia destinos.

## O que a fonte informa

A [Warning List do CERT Polska](https://cert.pl/en/warning-list/) acompanha sobretudo fraudes voltadas a pessoas na Polônia. Esse recorte geográfico descreve o público atingido. A política de uso permite fins comerciais, dispensa atribuição e não garante completude, exatidão ou caráter malicioso de cada entrada. A identificação da fonte não pode sugerir parceria, certificação ou apoio.

Nas [orientações a administradores e mudanças da versão 2](https://cert.pl/en/warning-list/), a equipe recomenda atualizar a lista de bloqueio a cada cinco minutos. Uma entrada vale por seis meses e pode voltar como nova inclusão. Uma exclusão explícita ou a ausência em uma lista completa de entradas ativas retira o alerta daquela entrada. O sinal alcança o nome listado e seus descendentes. O domínio pai e os vizinhos não herdam o alerta.

## Como reproduzir a prova

Na raiz do Redact, execute `node --test tests/cert-pl.test.mjs`. **Sete testes passaram com Node 24.22.3.** O [ensaio isolado](../tests/cert-pl.test.mjs) usa apenas dados fictícios em memória, nomes ASCII reservados para teste e um relógio simulado. Nenhuma lista real foi baixada. Não há resolução de nomes, abertura de páginas nem envio do caso.

| Caso simulado | Resultado esperado |
|---|---|
| Entrada `aviso.exemplo.test` | Alerta para o próprio nome e `a.aviso.exemplo.test`. Sem herança para `exemplo.test` ou `outroaviso.exemplo.test`. |
| Sem edição, edição vencida ou relógio incoerente | Comparação indisponível. |
| Exclusão ou substituição integral | Retira a entrada anterior e preserva eventuais registros independentes de descendentes. |
| Seis meses de calendário | A entrada expira. Uma nova inclusão pode reativar o sinal. |
| Salto de edição ou intervalo excessivo entre alterações | Suspende a comparação até receber uma edição completa válida. |
| Dados contraditórios, inválidos ou regressivos | Preserva a última edição aceita em memória e suspende o uso até a recuperação. |
| Sem correspondência | “Sem correspondência nesta edição. Isso não descarta fraude.” Preserva os alertas locais, o escopo regional e a indicação de que não houve consulta externa. |

O corte de validade aos cinco minutos é uma escolha conservadora deste teste, derivada da frequência sugerida para bloqueio. A numeração sequencial, o horário da edição e a expiração por entrada são dados inventados para testar a lógica. Não se presume que o formato real ofereça esses campos. Um intervalo sem alterações, por si só, não prova que faltou uma atualização.

## Condições para reavaliar

- Verificar se há como comprovar origem, atualidade, integridade e remoções. Preferir uma edição completa de entradas ativas se não houver forma confiável de validar a continuidade das mudanças. Confirmar as condições aplicáveis a uma eventual redistribuição.
- Separar o recebimento da lista de qualquer análise. O distribuidor veria os dados normais da conexão. O domínio digitado, os arquivos e seus identificadores devem permanecer no dispositivo. Preservar o modo estritamente offline e manter a fonte separada das regras de arquivos.
- Medir volume, memória, tempo em celular e custo de distribuição antes de decidir. Uma atualização completa a cada cinco minutos, durante 24 horas, significaria 288 transferências por instalação ativa. Se cada uma tivesse 1 MiB, seriam 288 MiB por dia antes de otimizações. É uma hipótese de dimensionamento. O tamanho real, a frequência de mudanças e a cobertura no Brasil permanecem desconhecidos.
- Se não houver atualização confiável e sustentável, manter apenas a análise local existente. Uma cópia diária não sustenta uma alegação de alerta atual.
