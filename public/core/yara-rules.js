// Regras originais do Redact. Todas trabalham apenas com sinais estáticos.
// Não há comandos a executar, imports externos, URLs reais ou padrões do usuário.
// Cabeçalhos e combinações reduzem alertas causados por um termo isolado.
export const rulesSource = String.raw`
rule PDF_AcaoComScript {
  strings:
    $pdf = "%PDF-"
    $open = "/OpenAction" fullword
    $event = "/AA" fullword
    $js = "/JavaScript" fullword
    $code = "/JS" fullword
  condition:
    $pdf in (0..4) and ($open or $event) and ($js or $code)
}

rule PDF_AnexoComAcao {
  strings:
    $pdf = "%PDF-"
    $attachment = "/EmbeddedFile"
    $launch = "/Launch" fullword
  condition:
    $pdf in (0..4) and $attachment and $launch
}

rule PDF_EnvioDeFormulario {
  strings:
    $pdf = "%PDF-"
    $form = "/AcroForm" fullword
    $submit = "/SubmitForm" fullword
    $http = "http://" nocase
    $https = "https://" nocase
  condition:
    $pdf in (0..4) and $form and $submit and ($http or $https)
}

rule HTML_SenhaComEnvio {
  strings:
    $html = "<html" nocase
    $form = "<form" nocase
    $target = /<form[^>]{0,256}\saction\s{0,12}=\s{0,12}["']?(https?:)?\/\// nocase
    $password = /<input[^>]{0,256}\stype\s{0,12}=\s{0,12}["']?password\b/ nocase
  condition:
    ($html in (0..4095) or $form in (0..4095)) and $target and $password
}

rule HTML_AplicativoLocal {
  strings:
    $html = "<html" nocase
    $app = "<hta:application" nocase
    $script = "<script" nocase
    $host = "WScript.Shell" nocase
  condition:
    ($html in (0..512) or $app in (0..512)) and $app and $script and $host
}

rule RTF_ObjetoAtualizavel {
  strings:
    $rtf = "{\\rtf" nocase
    $object = "\\object" nocase
    $data = "\\objdata" nocase
    $refresh = "\\objupdate" nocase
  condition:
    $rtf at 0 and $object and $data and $refresh
}

rule RTF_ReferenciaRemota {
  strings:
    $rtf = "{\\rtf" nocase
    $field = "\\fldinst" nocase
    $picture = "INCLUDEPICTURE" nocase fullword
    $text = "INCLUDETEXT" nocase fullword
    $http = "http://" nocase
    $https = "https://" nocase
  condition:
    $rtf at 0 and $field and ($picture or $text) and ($http or $https)
}

rule Office_MacroDeAbertura {
  strings:
    $ole = { D0 CF 11 E0 A1 B1 1A E1 }
    $vba = "VBAProject" ascii wide nocase
    $macro = "_VBA_PROJECT" ascii wide nocase
    $entry1 = "Document_Open" ascii wide nocase fullword
    $entry2 = "Workbook_Open" ascii wide nocase fullword
    $entry3 = "Auto_Open" ascii wide nocase fullword
    $entry4 = "AutoOpen" ascii wide nocase fullword
  condition:
    ($ole at 0 or uint32(0) == 0x04034b50) and ($vba or $macro) and any of ($entry*)
}

rule Office_AtualizacaoDeDados {
  strings:
    $ole = { D0 CF 11 E0 A1 B1 1A E1 }
    $word = "WordDocument" wide
    $xml = "word/document.xml"
    $auto = "DDEAUTO" ascii wide nocase fullword
  condition:
    (($ole at 0 and $word) or (uint32(0) == 0x04034b50 and $xml)) and $auto
}

rule Atalho_InterpretadorRemoto {
  strings:
    $lnk = { 4C 00 00 00 01 14 02 00 00 00 00 00 C0 00 00 00 00 00 00 46 }
    $app1 = "powershell.exe" ascii wide nocase fullword
    $app2 = "pwsh.exe" ascii wide nocase fullword
    $app3 = "wscript.exe" ascii wide nocase fullword
    $app4 = "cscript.exe" ascii wide nocase fullword
    $app5 = "mshta.exe" ascii wide nocase fullword
    $http = "http://" ascii wide nocase
    $https = "https://" ascii wide nocase
  condition:
    $lnk at 0 and any of ($app*) and ($http or $https)
}

rule Atalho_IconeRemoto {
  strings:
    $shortcut = "[InternetShortcut]" ascii wide nocase
    $address = "URL=" ascii wide nocase
    $icon = /IconFile\s{0,12}=\s{0,12}["']?(\\\\|https?:\/\/)/ ascii wide nocase
  condition:
    $shortcut in (0..64) and $address and $icon
}

rule Programa_TransferenciaElevada {
  strings:
    $manifest = "requestedExecutionLevel" ascii wide
    $admin = "requireAdministrator" ascii wide
    $transfer = "URLDownloadToFile"
    $url = "https://" ascii wide nocase
    $plain = "http://" ascii wide nocase
  condition:
    uint16(0) == 0x5a4d and uint32(60) >= 64 and uint32(uint32(60)) == 0x4550
    and $manifest and $admin and $transfer and ($url or $plain)
}

rule Script_TransferenciaEInicio {
  strings:
    $root = "$PSScriptRoot" ascii wide nocase
    $require = "#requires" ascii wide nocase
    $request = /Invoke-WebRequest[\t ]/ ascii wide nocase
    $start = /Start-Process[\t ]/ ascii wide nocase
    $plain = "http://" ascii wide nocase
    $secure = "https://" ascii wide nocase
  condition:
    ($root in (0..8191) or $require in (0..8191)) and $request and $start and ($plain or $secure)
}

rule Perfil_Controle {
  strings:
    $plist = "<plist" nocase
    $binary = "bplist00"
    $identity = "PayloadIdentifier"
    $type = "PayloadType"
    $device = "com.apple.mdm" fullword
    $root = "com.apple.security.root" fullword
  condition:
    ($plist in (0..1023) or $binary at 0) and $identity and $type and ($device or $root)
}

rule Android_PermissoesCombinadas {
  strings:
    $manifest = "AndroidManifest.xml"
    $dex = "classes.dex"
    $install = "android.permission.REQUEST_INSTALL_PACKAGES" ascii wide
    $receive = "android.permission.RECEIVE_SMS" ascii wide
    $read = "android.permission.READ_SMS" ascii wide
  condition:
    uint32(0) == 0x04034b50 and $manifest and $dex and $install and ($receive or $read)
}

rule AcessoRemoto_Compartilhamento {
  strings:
    $server = /full address:s:[\t ]{0,4}\[?[a-z0-9:]/ ascii wide nocase
    $drives = "drivestoredirect:s:*" ascii wide nocase
    $clipboard = "redirectclipboard:i:1" ascii wide nocase
  condition:
    $server in (0..8191) and $drives and $clipboard
}
`

// Somente estes textos podem aparecer no resultado de uma correspondência.
// Os nomes internos e trechos encontrados no arquivo não são retornados.
export const ruleFindings = {
  PDF_AcaoComScript:{
    level:'danger',title:'Ação automática e script no PDF',
    detail:'O PDF reúne sinais de ação automática e de JavaScript. Não aceite pedidos para habilitar scripts.'
  },
  PDF_AnexoComAcao:{
    level:'danger',title:'Anexo e abertura de aplicativo no PDF',
    detail:'Há marcas de arquivo incorporado e de uma ação para iniciar um aplicativo. Não abra os anexos.'
  },
  PDF_EnvioDeFormulario:{
    level:'warning',title:'Possível envio de dados pelo PDF',
    detail:'Há sinais de formulário, envio e endereço web. Confirme o destinatário por outro canal antes de preencher.'
  },
  HTML_SenhaComEnvio:{
    level:'danger',title:'Formulário de senha com destino na web',
    detail:'A página contém campo de senha e formulário com endereço de envio na web. Não digite credenciais. Entre pelo aplicativo oficial.'
  },
  HTML_AplicativoLocal:{
    level:'danger',title:'Página com acesso a recursos do Windows',
    detail:'O conteúdo sugere um aplicativo HTML com script e acesso ao sistema. Não aceite solicitações para executá-lo.'
  },
  RTF_ObjetoAtualizavel:{
    level:'danger',title:'Objeto com atualização no documento RTF',
    detail:'O documento reúne sinais de objeto incorporado e de atualização automática. Não autorize a ativação ou a atualização de conteúdo.'
  },
  RTF_ReferenciaRemota:{
    level:'warning',title:'Referência a conteúdo externo no RTF',
    detail:'O documento contém um campo de inclusão e um endereço web. Evite carregar imagens ou textos externos sem confirmar a origem.'
  },
  Office_MacroDeAbertura:{
    level:'danger',title:'Possível macro de abertura no Office',
    detail:'Há sinais de projeto VBA e de uma rotina associada à abertura. Não habilite as macros.'
  },
  Office_AtualizacaoDeDados:{
    level:'warning',title:'Possível troca automática de dados no Word',
    detail:'Um campo indica comunicação automática com outro programa. Não autorize a atualização de vínculos.'
  },
  Atalho_InterpretadorRemoto:{
    level:'danger',title:'Atalho com referência a script e endereço web',
    detail:'O atalho menciona um programa que executa scripts e um endereço na internet. Não use o atalho para acessar o serviço.'
  },
  Atalho_IconeRemoto:{
    level:'warning',title:'Ícone de atalho em outro servidor',
    detail:'A exibição do ícone pode gerar uma conexão externa. Evite usar o atalho e acesse o endereço oficial diretamente.'
  },
  Programa_TransferenciaElevada:{
    level:'warning',title:'Programa com sinais de download e acesso de administrador',
    detail:'Isso também ocorre em instaladores legítimos. Confira o fornecedor e a assinatura digital antes de conceder privilégios.'
  },
  Script_TransferenciaEInicio:{
    level:'warning',title:'Possível download e execução em script',
    detail:'O conteúdo reúne referências a transferência de dados e início de programas. Não execute um script de origem desconhecida.'
  },
  Perfil_Controle:{
    level:'danger',title:'Perfil com gerenciamento ou certificado raiz',
    detail:'O perfil sugere controle do dispositivo ou instalação de uma nova autoridade de confiança. Confirme com a organização antes de instalar.'
  },
  Android_PermissoesCombinadas:{
    level:'danger',title:'Aplicativo com sinais de acesso a SMS e instalação',
    detail:'O pacote menciona permissões para mensagens e para pedir a instalação de outros aplicativos. Confira a loja oficial e a necessidade dessas permissões.'
  },
  AcessoRemoto_Compartilhamento:{
    level:'warning',title:'Acesso remoto com compartilhamento de dados',
    detail:'As opções sugerem compartilhamento de unidades e da área de transferência com outro computador. Confira o destino e desative o compartilhamento desnecessário.'
  }
}
