# Outros arquivos com dados pessoais

O módulo local `public/core/text-residue.js` examina registros EML, vCard e iCalendar. O formato é reconhecido pela estrutura inicial. Extensão divergente permite leitura, mas bloqueia a cópia. O relatório indica tipos de informação sem reproduzir cabeçalhos, endereços, observações, identificadores ou destinos.

## E-mail em EML

Uma mensagem salva pode mostrar, além do texto, quais servidores participaram da entrega, horários, endereços de rede, aplicativos usados e endereços de encaminhamento. O leitor identifica esses campos e permite retirar a rota de entrega em conjunto e outros cabeçalhos opcionais por tipo. A cadeia de `Return-Path` e `Received` segue a organização da [RFC 5322, seção 3.6.7](https://www.rfc-editor.org/rfc/rfc5322.html#section-3.6.7).

Use uma cópia editada apenas para compartilhamento. **Preserve a mensagem original se precisar documentar um incidente ou comprovar a origem.** A edição pode eliminar evidências técnicas. O corpo inteiro, o assunto, a data, remetente, destinatários, referências e identificadores podem continuar presentes.

A limpeza aceita mensagens simples de texto. Assinaturas detectadas, cadeias de autenticação ARC, HTML reconhecido, anexos, mensagens com várias partes, corpos com transferência em Base64 ou quoted-printable e estruturas ambíguas bloqueiam a gravação. A [RFC 6376, seção 5.4](https://www.rfc-editor.org/rfc/rfc6376.html#section-5.4) explica a relação entre os cabeçalhos e a assinatura DKIM. Não há verificação de autenticidade, consulta de DNS, busca de imagens remotas ou interpretação de anexos.

## Contatos em vCard

Um único cartão `.vcf` ou `.vcard` pode incluir coordenadas, endereço postal, telefones, e-mail, vínculos profissionais, datas pessoais, perfis, notas, fotos, sons e identificadores. Cada opção retira todas as ocorrências do tipo selecionado, inclusive continuações. Confira se restou um canal de contato útil. Remover o identificador pode criar duplicatas em uma futura importação.

O nome exibido e o nome estruturado permanecem. O leitor exige ambos em [vCard 3.0](https://www.rfc-editor.org/rfc/rfc2426.html#section-1) e o nome exibido em [vCard 4.0](https://www.rfc-editor.org/rfc/rfc6350.html#section-6.2.1). O perfil é deliberadamente restrito. Cartões agrupados, propriedades de extensões não reconhecidas, campos binários com codificação especial ou parâmetros complexos ficam em modo de leitura. Mídias e destinos não são abertos.

## Eventos em iCalendar

Um compromisso `.ics` pode revelar o endereço físico, coordenadas e links privados de reunião. Uma cópia de evento simples pode omitir esses campos, descrição, comentários, contatos, categorias e datas de criação ou edição. O título, o horário, o identificador do evento, o registro de tempo e o nome do programa de origem permanecem. Um local também pode estar escrito no título.

O perfil cobre um calendário 2.0 com um único `VEVENT` e horário simples, conforme os componentes descritos na [RFC 5545, seção 3.6.1](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.6.1). Convites, participantes, alarmes, anexos, regras de recorrência, parâmetros e componentes adicionais bloqueiam a cópia. Nenhum calendário é importado ou sincronizado.

## Garantias e limites

- A função `textResidue(bytes, extension, remove = null)` é autocontida para o Worker. A análise exige UTF-8 válido. São aceitas quebras de linha CRLF e, como extensão local, LF uniformes. O leitor não interpreta HTML, não decodifica conteúdos MIME nem faz chamadas de rede.
- Os limites são 2 MiB para EML, com até 128 KiB de cabeçalho, e 512 KiB para contatos e calendários. O trecho estruturado aceita até 4.096 linhas físicas e 1.024 registros. Há limites adicionais de tamanho por linha e de continuações.
- A seleção só aceita códigos `residue.*` disponíveis na leitura. A saída é reconstruída mantendo os registros restantes na mesma ordem, inclusive dobramento de linhas e codificação. O módulo relê a cópia, compara cada registro preservado e o corpo integral do e-mail, e exige a ausência dos códigos removidos. O arquivo original fica intacto.
- O parser não é um validador completo das RFCs. Dados duplicados em outros campos ou no próprio texto permanecem. Um campo declarado não comprova identidade. A ausência de achados não garante que seja seguro abrir ou importar arquivos.
- Rode `node --test tests/text-residue.test.mjs` para conferir as amostras sintéticas, a preservação dos registros, as recusas e o uso serializado. Os testes não enviam mensagens nem importam dados em clientes reais.
- O teste de interface `tests/privacy-flow-doc.test.mjs` usa Chromium com a rede bloqueada após o carregamento local. Ele compara cada byte da cópia baixada e reabre os arquivos EML, VCF e ICS em Verificar arquivo.
