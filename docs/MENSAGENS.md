# Mensagens, QR, instaladores e scripts

A ficha de **Verificar arquivo** examina estruturas e sinais locais. O arquivo original fica intacto. O leitor não abre links, imagens externas, anexos ou programas. Um resultado sem alerta continua inconclusivo.

## O que aparece na ficha

| Entrada | Evidência | Como interpretar |
| --- | --- | --- |
| EML | Domínios declarados de remetente e resposta, divergência de endereço, partes com anexo, referências externas, marcas de formulário ou script e ocorrências HTTP(S) | Confirme o pedido com o remetente por outro canal. A divergência também pode ser legítima. Não há validação de identidade, SPF, DKIM ou DMARC. |
| PNG, JPEG, WebP e GIF | Leitura local de QR nos pixels disponíveis, categoria da ação e, para endereço web aceito, servidor indicado | Um código pode conter senha de Wi-Fi, contato, telefone ou cobrança. Confira o beneficiário e o valor no aplicativo oficial. Nenhum pagamento é iniciado. |
| PE do Windows | Cabeçalho, classe PE32 ou PE32+, indicação de biblioteca, arquitetura declarada, tabela de certificados e marcador de assinatura | A ficha separa presença de marcador e validade. A autenticidade do programa e do fornecedor ficam sem verificação. |
| OLE com extensão MSI, MSP ou MST, ELF e XAR | Assinatura de formato no início dos bytes. A interpretação como pacote Windows Installer também depende da extensão | Pode ser outro tipo de documento ou pacote. Não são examinados instalador interno, scripts de instalação ou confiança na assinatura. |
| Scripts | Interpretador na primeira linha, marcas iniciais de lote Windows e PHP ou tipo inferido pela extensão. Em PowerShell e Windows Script Host, delimitadores de bloco de assinatura | Um marcador de assinatura pode ser copiado. A ficha não interpreta comandos, não executa o arquivo e não avalia a cadeia de confiança. |

Os campos com nomes de servidor usam `private: true`. A ficha não devolve corpo da mensagem, nomes de anexo, endereço completo de e-mail, destinatários, conteúdo bruto de QR, caminhos, parâmetros ou credenciais. O código `eml.host` ou `qr.host` permite comparar o servidor indicado com as bases locais disponíveis. O destino não é visitado. A comparação de um servidor não cobre todos os endereços nem o conteúdo das páginas.

## Limites técnicos

- A tarefa da ficha usa um Worker descartável e cancelável. A leitura estrutural recebe até 4 MiB do início e, para arquivos maiores, até 2 MiB do final. A ficha pode expirar pelo limite de tempo do Worker. Não há chamada de rede no leitor.
- EML usa até 256 KiB, 256 linhas e 32 KiB por cabeçalho com linhas de até 998 caracteres, 16 partes MIME em um nível e 32 ocorrências de links. Há suporte parcial a cabeçalhos dobrados, caixas postais simples, texto, HTML, Base64 e quoted-printable. O HTML é pesquisado como texto, sem criar DOM. O leitor conta endereços explícitos HTTP(S) no texto e atributos href no HTML. Mostra um servidor, priorizando um candidato com sinal de atenção. A contagem não inclui todo endereço possível. Partes aninhadas, anexos, entidades HTML, encodings, endereços e cabeçalhos complexos podem escapar. Interrupções reconhecidas aparecem como leitura parcial.
- QR usa uma imagem raster disponível com até 40 MiB, 12,5 milhões de pixels e 16.384 px por lado antes da redução. Depende das dimensões conhecidas e das APIs de imagem do navegador no Worker. A amostra RGBA tem de 24 a 1.280 px por lado, até 6,25 MiB apenas no vetor dos canais. A decodificação da imagem original, a tela intermediária e o algoritmo consomem memória adicional. Há uma tentativa com polaridade normal e invertida e no máximo um resultado. Não há leitura de todos os quadros de uma animação. Um código pequeno, cortado, desfocado ou reduzido pode passar despercebido. A inferência de Pix procura marcadores de texto e não valida integridade ou destinatário.
- O leitor PE usa o deslocamento declarado para o cabeçalho, verifica limites e inspeciona o início da primeira entrada WIN_CERTIFICATE. Ele diferencia ausência, leitura incompleta, tipo não suportado e marcador PKCS#7 SignedData. Não valida a assinatura digital, o conteúdo ASN.1 completo, revogação, assinaturas de catálogo ou certificados.
- Scripts usam no máximo 256 KiB, UTF-8 ou UTF-16 com marca inicial. A linguagem pode ficar incorreta quando só a extensão oferece um indício.

## Dependência incorporada

O [jsQR](https://github.com/cozmo/jsQR) 1.4.0, de Cosmo Wolfe e colaboradores, está em [decoder.js](../public/assets/qr/decoder.js), junto com a [licença Apache 2.0](../public/assets/qr/LICENSE.txt). O arquivo UMD original foi encapsulado em uma função local para o Worker. O pacote foi conferido sem instalar dependências ou executar scripts de instalação.

- [Pacote fixado do npm](https://registry.npmjs.org/jsqr/-/jsqr-1.4.0.tgz) com integridade `sha512-dxLob7q65Xg2DvstYkRpkYtmKm2sPJ9oFhrhmudT1dZvNFFTlroai3AWSpLey/w5vMcLBXRgOJsbXpdN9HzU/A==`
- SHA-256 de `package/dist/jsQR.js` com 256.885 bytes em LF, `bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859`
- Tamanho local de 257.207 bytes com o adaptador em LF, mais 11.540 bytes de licença e créditos. Os tamanhos não representam o consumo total de memória.

Os testes sintéticos em `node --test tests/message-fields.test.mjs` verificam o arquivo UMD, QR gerado em pixels com polaridade normal e invertida, classificação simulada de outras ações, EML parcial e MIME, cabeçalhos PE inertes e marcadores em scripts. Não usam malware. A execução desses testes de unidade não equivale à validação no aparelho físico.

O recorte de leitura segue como referências o [formato de mensagens da RFC 5322](https://www.rfc-editor.org/rfc/rfc5322.html), as [codificações MIME da RFC 2045](https://www.rfc-editor.org/rfc/rfc2045.html) e a [especificação PE da Microsoft](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format).
