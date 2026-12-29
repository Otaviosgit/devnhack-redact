# Proteção adicional de GIF e TIFF

O método local `stillPrivacy(bytes, extension, remove)` trabalha na memória do Worker. A extensão deve corresponder aos bytes. Sem seleção, devolve a ficha. Com uma lista de códigos únicos e removíveis, cria uma nova sequência de bytes e relê a estrutura inteira. A verificação compara os campos restantes e cada sequência de dados preservada com o original. O Worker da interface faz uma nova leitura da saída. A comparação é estrutural e não executa um visualizador de arquivos.

Se o arquivo exceder 32 MiB, o leitor encontrar uma forma ambígua ou a validação falhar, a cópia fica indisponível. O original permanece intacto. A escolha dos campos não remove informações que estejam nos próprios pixels. Revise todos os quadros e as informações que permaneceram na cópia.

## GIF

- Verifica GIF87a e GIF89a. Em GIF89a, remove todos os blocos de comentário como um grupo e os pacotes de aplicação declarados como XMP como outro grupo. O conteúdo do XML não é interpretado.
- Preserva em bytes o cabeçalho, as tabelas de cores, as imagens, os controles de transparência, temporização e descarte, além da repetição nos formatos NETSCAPE2.0 e ANIMEXTS1.0.
- Confere limites de cada quadro, paleta, códigos LZW, contagem de pixels, marcador de término e preenchimento. Usa comprimentos das sequências do dicionário, sem renderizar quadros. Impõe tetos de 16.777.216 pixels na tela, 33.554.432 pixels acumulados, 16.777.216 códigos e 512 quadros.
- Recusa copiar extensões desconhecidas, texto que participe da exibição, dados após o trailer e cadeias com terminações ambíguas. Alguns GIFs que visualizadores tolerantes exibem podem ficar sem opção de edição.

Referências para a estrutura e o empacotamento incluem a [especificação GIF89a](https://www.w3.org/Graphics/GIF/spec-gif89a.txt) e a parte 3 da [especificação Adobe XMP](https://developer.adobe.com/xmp/docs/xmp-specifications/).

## TIFF

O perfil editável cobre **TIFF clássico, uma página, 8 bits por canal, cinza ou RGB intercalado e sem compressão**, em ambas as ordens de bytes. Cada etiqueta de texto é selecionável separadamente quando presente. O catálogo inclui nome do documento ou página, descrição, fabricante, modelo, programa, data, autoria, computador e direitos autorais. Remover créditos pode contrariar a licença da obra. Confira a permissão de uso antes de compartilhar.

A rotina verifica o diretório ordenado, os tipos, as dimensões, as quantidades e os endereços das faixas. Há um limite de 128 entradas, 4.096 itens por entrada, 4.096 faixas e 16.777.216 pixels. Toda região não atribuída precisa conter apenas zeros. Regiões sobrepostas ou compartilhadas, tipos desconhecidos e ponteiros adicionais impedem a edição. A cópia parte de um vetor zerado. Apenas as entradas mantidas e seus dados são copiados, e o diretório recebe a nova contagem. As faixas de pixels ficam nos endereços originais e são conferidas uma a uma.

TIFF com outros diretórios, EXIF vinculado, etiquetas privadas, compressão, múltiplas páginas ou BigTIFF fica sem edição. O leitor de [campos de imagem](CAMPOS-IMAGEM.md) pode identificar outros dados do TIFF clássico. A leitura do diretório não comprova a validade visual da imagem. A referência é a [especificação TIFF 6.0](https://www.itu.int/itudoc/itu-t/com16/tiff-fx/docs/tiff6.pdf).

## HEIC, HEIF e AVIF

Permanece a leitura de contêiner já disponível em `media-fields.js`. Ela pode identificar dimensões associadas, rotação, espelhamento, itens auxiliares e o primeiro EXIF acessível. Uma grade de imagem, uma miniatura ou propriedades compartilhadas podem depender de outras partes do arquivo. Retirar intervalos de bytes sem refazer as referências pode comprometer a imagem. O editor deste módulo deixa esses formatos sem gravação. A [especificação AVIF da AOMedia](https://aomediacodec.github.io/av1-avif/) descreve a organização por itens e a possibilidade de sequências.

## Verificação reproduzível

Execute `node --test tests/still-privacy.test.mjs tests/image-fields.test.mjs` na raiz do Redact. Os exemplos são sintéticos. Os testes verificam GIF animado e crescimento do dicionário LZW, remoção seletiva, campos privados, GIF truncado, TIFF de uma e duas faixas, saídas em cinza e RGB nas duas ordens de bytes, exclusão de resíduos, sobreposição, extensão incompatível, serialização do leitor e preservação do original. A suíte não simula validação por um dispositivo físico nem por um visualizador de terceiros.

Em uma conferência adicional local, o decodificador independente `System.Drawing` do Windows abriu nove pares sintéticos em memória. Um GIF de dois quadros de 1 × 1 e oito TIFFs de 2 × 2 tiveram as mesmas dimensões, quantidade de quadros e valores ARGB em cada pixel antes e depois da remoção. Esse teste pontual não integra a aplicação nem exige que o usuário tenha Windows.
