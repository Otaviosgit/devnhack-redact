import {before,after,test} from 'node:test'
import {strict as assert} from 'node:assert'
import {gunzipSync} from 'node:zlib'
import {engineGzip,runtime} from '../public/assets/yara-x/engine.js'
import {rulesSource,ruleFindings} from '../public/core/yara-rules.js'

// Exercita o mesmo motor WebAssembly do navegador, sem rede nem dados de usuário.
// As entradas são cabeçalhos incompletos e palavras soltas, sempre em memória.
// Não há documentos de verdade, instruções executáveis ou programas anexados.
const text=s=>Buffer.from(s,'utf8')
const hex=s=>Buffer.from(s,'hex')
const wide=s=>Buffer.from(s,'utf16le')
const bytes=(...parts)=>Buffer.concat(parts.map(p=>typeof p==='string'?text(p):p))
const ole=hex('d0cf11e0a1b11ae1')
const shortcut=hex('4c0000000114020000000000c000000000000046')
const pk=hex('504b0304')
const pe=Buffer.alloc(72)
pe.write('MZ')
pe.writeUInt32LE(64,60)
pe.write('PE',64)
const app=bytes(pk,'AndroidManifest.xml\0classes.dex\0')
const profile='<plist version="1.0"> <key>PayloadType</key> <key>PayloadIdentifier</key> '
const words=s=>s.split(' ').join('\0')
const url='https://exemplo.test/'
const ps=words('$PSScriptRoot Invoke-WebRequest\t Start-Process\t')
const installer=words('requestedExecutionLevel requireAdministrator URLDownloadToFileW')
const heading='[InternetShortcut]\r\nURL=exemplo\r\n'
const desktop='full address:s:exemplo.test\r\ndrivestoredirect:s:*\r\n'
const form='<html><form action="//exemplo.test/"></form>'
const field='<input type="password" disabled>'
const rtf='{\\rtf1 '
const pdf='%PDF-1.7\n% '

let compiler,rules,scanner
before(()=>{
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  compiler=new Compiler()
  compiler.addSource(rulesSource)
  assert.deepEqual(compiler.errors,[])
  assert.deepEqual(compiler.warnings,[])
  rules=compiler.build()
  scanner=rules.scanner()
  scanner.setMaxMatchesPerPattern(1)
  scanner.setTimeoutMs(6000)
})
after(()=>{
  scanner?.free()
  rules?.free()
  compiler?.free()
})

function check(input,...expected){
  const result=scanner.scan(new Uint8Array(bytes(input)))
  assert.equal(result.valid,true,'O motor não concluiu a leitura')
  assert.deepEqual(result.matches.map(item=>item.identifier).sort(),expected.sort())
}

const cases={
  PDF_AcaoComScript:[pdf+'/OpenAction /JavaScript',pdf+'/JS /AA'],
  PDF_AnexoComAcao:[pdf+'/EmbeddedFiles /Launch'],
  PDF_EnvioDeFormulario:[pdf+'/AcroForm /SubmitForm '+url],
  HTML_SenhaComEnvio:[form+field,'<form METHOD="post" ACTION = "'+url+'"></form><INPUT TYPE = PASSWORD disabled>'],
  HTML_AplicativoLocal:['<hta:application>\n<script type="application/json"> "WScript.Shell"'],
  RTF_ObjetoAtualizavel:[rtf+'\\object \\objdata \\objupdate }'],
  RTF_ReferenciaRemota:[rtf+'\\fldinst INCLUDEPICTURE '+url+'}'],
  Office_MacroDeAbertura:[bytes(ole,wide('_VBA_PROJECT\0Document_Open\0')),bytes(pk,'xl/vbaProject.bin\0Workbook_Open')],
  Office_AtualizacaoDeDados:[bytes(ole,wide('WordDocument\0DDEAUTO\0')),bytes(pk,'word/document.xml\0DDEAUTO')],
  Atalho_InterpretadorRemoto:[bytes(shortcut,wide('wscript.exe\0'+url))],
  Atalho_IconeRemoto:[heading+'IconFile='+url,wide(heading+'IconFile=\\\\exemplo.test\\')],
  Programa_TransferenciaElevada:[bytes(pe,installer,'\0',url)],
  Script_TransferenciaEInicio:[bytes(ps,'\0',url),wide(ps+'\0'+url)],
  Perfil_Controle:[
    '<plist version="1.0"> <key>PayloadType</key> <string>com.apple.mdm</string> <key>PayloadIdentifier</key> </plist>',
    'bplist00\0PayloadType\0PayloadIdentifier\0com.apple.security.root'
  ],
  Android_PermissoesCombinadas:[bytes(app,wide('android.permission.REQUEST_INSTALL_PACKAGES\0android.permission.RECEIVE_SMS'))],
  AcessoRemoto_Compartilhamento:[wide(desktop+'redirectclipboard:i:1\r\n')]
}

test('YARA-X · cada regra tem uma explicação local e um controle positivo',()=>{
  const names=Array.from(rulesSource.matchAll(/^rule (\w+)/gm),m=>m[1]).sort()
  assert.deepEqual(names,Object.keys(ruleFindings).sort())
  assert.deepEqual(names,Object.keys(cases).sort())
  for(const item of Object.values(ruleFindings)){
    assert.ok(['danger','warning'].includes(item.level))
    assert.ok(item.title.length>5&&item.detail.length>20)
    assert.doesNotMatch(item.title+item.detail,/https?:\/\/|<[^>]+>|ficticio-privado/i)
  }
})

test('YARA-X · o motor real reconhece as combinações sem confundir os formatos',()=>{
  for(const [rule,samples] of Object.entries(cases)){
    for(const sample of samples)check(sample,rule)
  }
})

test('YARA-X · um sinal isolado e uma assinatura de formato alheia não bastam',()=>{
  const negatives=[
    rulesSource,
    'Mostrar %PDF-1.7, /OpenAction e /JavaScript em uma aula de PDF.',
    pdf+'/AA /JSon /Launch',pdf+'/AcroForm /SubmitForm',
    form,field,'<html><form action="/local"></form>'+field,
    '<html><form data-action="//exemplo.test/"></form>'+field,
    '<html><script type="application/json">"WScript.Shell"',
    rtf+'\\object \\objdata }',rtf+'\\fldinst INCLUDETEXT arquivo local }',
    bytes(ole,'_VBA_PROJECT\0Document_Close'),bytes(pk,'DDEAUTO'),
    bytes(shortcut,wide('navegador.exe\0'+url)),heading+'IconFile=local.ico',
    bytes(pe,installer),bytes('MZ',Buffer.alloc(70),installer,url),ps,
    profile+'<string>com.apple.wifi.managed</string>',
    bytes(app,wide('android.permission.RECEIVE_SMS')),
    bytes(pk,'AndroidManifest.xml\0android.permission.REQUEST_INSTALL_PACKAGES\0android.permission.READ_SMS'),
    desktop+'redirectclipboard:i:0\r\n',
    'Exemplo fictício em texto.', text('dados comuns'),Buffer.alloc(1024)
  ]
  for(const sample of negatives)check(sample)
})

test('YARA-X · marcadores distantes, repetição e troca de arquivo não deixam resíduos',()=>{
  const combined=bytes(pdf+'/OpenAction ',Buffer.alloc(1024*1024+1,32),'/JavaScript '.repeat(100),'/Launch /EmbeddedFile')
  check(combined,'PDF_AcaoComScript','PDF_AnexoComAcao')
  check('Texto seguinte sem sinais')
  check(combined,'PDF_AcaoComScript','PDF_AnexoComAcao')
})
