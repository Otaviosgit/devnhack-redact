# Extensão · protótipo opcional

A etapa seguinte da extensão prevê um lançador Manifest V3 que abre o editor em uma aba da própria extensão. O ícone recebe apenas a ação de abrir uma nova aba. O pacote não pede permissões, não lê o conteúdo de outras abas, não captura telas e não injeta scripts. A pessoa abre ou cola o material no editor.

Para preparar uma cópia local dos recursos, a partir de `devnhack-redact/`, execute `node proximas/extensao/preparar.mjs`. O script cria `proximas/extensao/pacote-local/` e recusa substituir uma pasta existente. Leva o editor e as licenças junto. Não instala, não publica e não modifica o navegador. O servidor web fica dispensado no pacote.

Os testes automatizados conferem a composição, a lista de recursos, a ausência de permissões e o encaminhamento da ação com uma API simulada. A compatibilidade com o ciclo de vida de um navegador com suporte a Manifest V3 e a área de transferência ainda precisa de validação isolada antes de considerar qualquer distribuição. O protótipo não faz parte do aplicativo servido em loopback.
