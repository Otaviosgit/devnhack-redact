# Campos privados de imagem

O leitor local `imageFields(bytes, total)` reconhece o conteúdo pela assinatura em JPEG, PNG, WebP e TIFF clássico. Executa sem DOM e pode ser serializado no Worker. Não segue endereços, não solicita mapas, não renderiza uma miniatura e não executa instruções do arquivo. Um valor recebe `private: true` sempre que vier de um campo textual ou de coordenadas do original. A interface deve omiti-lo até a revelação local e exibi-lo como texto simples. Apenas códigos e rótulos do catálogo são apropriados para um resumo sem valores.

## O que é possível confirmar

| Leitura | Exemplos | Limite |
| --- | --- | --- |
| TIFF e EXIF | Fabricante, aparelho, programa, autoria, proprietário, lente, séries, histórico, horários, fusos, orientação e informações da captura | Diretório principal, Exif, GPS e primeiro diretório seguinte. Há campos específicos de fabricantes, extensões e outros diretórios sem interpretação. |
| GPS | Latitude e longitude decimais com sinal, destino, altitude com referência, data, hora e referência geodésica | As coordenadas dependem das frações, faixas e hemisférios declarados. O arredondamento a seis casas não mede a precisão do sensor. |
| IPTC IIM | Autor, crédito, localização, descrição, palavras-chave, trabalho e instruções | Suporte a ASCII e à indicação explícita de UTF-8. Blocos Photoshop são examinados pelos identificadores 8BIM. |
| XMP | Propriedades comuns de Dublin Core, EXIF, TIFF, Photoshop, XMP Basic, IDs, eventos, nomes de regiões e caminhos | Subconjunto de RDF/XML em UTF-8 com atributos e texto, incluindo listas. Os eventos são declarações. O histórico pode ser parcial ou adulterado. DTD, CDATA, comentários XML, entidades externas e pacotes estendidos não são processados. |
| Comentários e perfis | Comentário JPEG em UTF-8, PNG tEXt e iTXt, tIME, presença de perfis, JUMBF, indícios de animação e blocos desconhecidos | Não descompacta textos zTXt ou iTXt comprimidos. Não avalia a autenticidade de assinaturas. |
| Prévia | JPEG apontado pelo TIFF, JFXX e recursos Photoshop, prévia RGB JFIF | Confere os limites e marcadores ou o tamanho esperado. Não confirma se a prévia decodifica nem o que está visível nela. |
| Estrutura | Delimitação e CRC em PNG, segmentos em JPEG, tamanhos e flags RIFF no WebP, dados após o final declarado | Não substitui a validação de pixels nem a inspeção independente do PNG de saída. |

A presença de um bloco é uma leitura. Um nome, local, programa ou horário é uma declaração. Mesmo um valor bem formado pode ser falso. Ausência de campos listados significa que o leitor não encontrou os itens cobertos. O arquivo ainda pode conter dados privados em outros campos, camadas, pixels ou blocos. As falhas retornam uma justificativa fixa sem o texto do usuário. Campos com o mesmo código ganham sufixos numéricos.

## Escolha e conferência da cópia PNG

A lista de preservação começa vazia. O leitor sinaliza `retain: true` apenas para um subconjunto de textos simples até 160 caracteres. Esses textos continuam privados e podem incluir nomes ou datas. O sinal indica que é tecnicamente possível escrevê-los como texto, sem reproduzir os blocos de origem. GPS, números de série, identificadores, conteúdo opaco, marcação e repetições posteriores do mesmo campo não entram na seleção. É responsabilidade de quem compartilha verificar as exigências de autoria e licença.

O gravador reconstrói um iTXt por campo escolhido com a chave ASCII `Redact ` seguida do código estável, idioma e tradução vazios, sem compactação e com valor UTF-8. O leitor revalida o perfil e sinaliza `copied`. Qualquer programa pode imitar essa chave. A comparação relevante verifica os bytes produzidos, o valor, a seleção e a estrutura de saída. O original permanece intacto. Nenhum procedimento aqui apaga um nome visível na foto ou garante ausência de esteganografia.

A leitura é limitada aos primeiros 40 MiB disponíveis, com orçamento para os metadados, 16.384 operações contabilizadas, 4.096 entradas TIFF, no máximo 512 por diretório, 128 KiB por pacote XMP e 24 níveis de XML. A ficha tem até 160 itens e abrevia valores extensos. O fluxo que chama o leitor pode impor tamanho menor, cancelamento e prazo. Uma leitura parcial precisa permanecer visível no resultado.

## Evidência e referências

Execute `node --test tests/image-fields.test.mjs`. Os casos sintéticos cobrem as duas ordens de bytes, erros de ponteiro e frações, câmeras, localização, repetição, namespace, bloqueio de entidades, limites, CRC, dados adicionais e releitura da saída produzida por `writePNG`, incluindo exclusão completa. Não foram usadas imagens pessoais.

- As etiquetas seguem as especificações de [Exif da CIPA](https://www.cipa.jp/e/std/std-sec.html) e [TIFF 6.0](https://www.itu.int/itudoc/itu-t/com16/tiff-fx/docs/tiff6.pdf).
- Os textos declarados como UTF-8, o fotógrafo e os editores de imagem ou metadados seguem a [revisão Exif 3.0](https://www.cipa.jp/std/documents/e/Exif3.0-Overview_E.pdf) e a [orientação de mapeamento do IPTC](https://iptc.org/std/photometadata/documentation/mappingguidelines/).
- Os campos de autoria e localização seguem o [mapeamento do IPTC Photo Metadata](https://www.iptc.org/std/photometadata/specification/IPTC-PhotoMetadata-2025.1.html) e os [recursos do Photoshop](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/).
- Os eventos e referências seguem os [namespaces XMP](https://developer.adobe.com/xmp/docs/xmp-namespaces/) e o [XMP Media Management](https://developer.adobe.com/xmp/docs/xmp-namespaces/xmp-mm/).
- Os contêineres seguem a [especificação PNG do W3C](https://www.w3.org/TR/png/) e a [estrutura RIFF do WebP](https://developers.google.com/speed/webp/docs/riff_container).
