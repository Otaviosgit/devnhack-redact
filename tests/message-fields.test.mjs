import {pixels} from './qr-fixture.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {messageFields} from '../public/core/message-fields.js'
import {decodeQr} from '../public/assets/qr/decoder.js'

const text=s=>new TextEncoder().encode(s)
const read=(bytes,ext,other=[])=>messageFields(bytes,bytes.length,ext,...other)
const one=(record,code)=>record.fields.find(f=>f.code===code)
const marker='NAO-REVELAR-76493'
const privateSafe=record=>{
  const raw=JSON.stringify(record)
  assert.ok(!raw.includes(marker))
  assert.doesNotMatch(raw,/https?:|sigilo|pagador@|destinatario|emissor@|#ticket|@exemplo\.test/i)
  assert.equal(new Set(record.fields.map(f=>f.code)).size,record.fields.length)
}
const png=Uint8Array.of(137,80,78,71,13,10,26,10)
const qr=(frame=pixels(),decode=decodeQr)=>messageFields(png,png.length,'png',null,frame,decode)
test('jsQR íntegro e autocontido, sem dependências ou carregamento externo',()=>{
  const code=readFileSync(new URL('../public/assets/qr/decoder.js',import.meta.url),'utf8').replaceAll('\r\n','\n')
  const original=code.slice(code.indexOf('(function webpackUniversalModuleDefinition'),code.indexOf('\n  const qr=module.exports('))
  assert.equal(createHash('sha256').update(original).digest('hex'),'bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859')
  assert.doesNotMatch(code,/fetch\s*\(|new Function\(|XMLHttpRequest|importScripts|WebSocket|<\/script/i)
  assert.match(readFileSync(new URL('../public/assets/qr/LICENSE.txt',import.meta.url),'utf8'),/Apache License\s+Version 2\.0/)
})
test('QR real em pixels sintéticos, inclusive invertido. Retém apenas o servidor privado',async t=>{
  const fetchGuard=t.mock.method(globalThis,'fetch',()=>{throw Error('rede')})
  const image=pixels()
  for(let i=0;i<2;i++){
    const result=await qr(image)
    assert.equal(one(result,'qr.host').value,'qr.test')
    assert.equal(one(result,'qr.host').private,true)
    assert.equal(one(result,'qr.action').value,'Endereço web')
    privateSafe(result)
    image.data=image.data.map((v,i)=>i%4===3?255:255-v)
  }
  assert.equal(fetchGuard.mock.callCount(),0)
})
test('QR · conteúdo opaco, Pix, ação, credenciais, erro e estados sem pixels',async()=>{
  const frame=pixels()
  for(const [value,expected] of [['000201BR.GOV.BCB.PIX'+marker,'Pix'],['WIFI:'+marker,'Wi-Fi'],
    ['TEL:'+marker,'Chamada'],['mailto:'+marker,'E-mail'],['sms:'+marker,'Mensagem'],['foo:'+marker,'aplicativo']]){
    const r=await qr(frame,()=>value)
    assert.ok(one(r,'qr.action').value.includes(expected))
    assert.equal(one(r,'qr.host'),undefined)
    privateSafe(r)
  }
  const r=await qr(frame,()=>('https://'+marker+'@qr.test/segredo#ticket'))
  assert.equal(one(r,'qr.host').risk,'warning')
  assert.equal(one(r,'qr.host').value,'qr.test')
  privateSafe(r)
  assert.equal(one(await qr(null),'qr.scan').state,'unsupported')
  assert.equal(one(await qr({...frame,width:2048}),'qr.scan').state,'incomplete')
  assert.equal(one(await qr(frame,()=>{throw Error(marker)}),'qr.scan').state,'failed')
  frame.data.fill(255)
  assert.equal(one(await qr(frame),'qr.scan').state,'absent')
})
const mail=(lines,body='')=>text(lines.join('\r\n')+'\r\n\r\n'+body)
const headers=['From: '+marker+' <emissor@exemplo.test>','To: destinatario@privado.test','Subject: '+marker,'Date: ficticia']
test('EML · divergência, cabeçalho dobrado, anexo opaco e links sem rede',async t=>{
  const fetchGuard=t.mock.method(globalThis,'fetch',()=>{throw Error('rede')})
  const parts=[
    '--abc','Content-Type: text/html','Content-Transfer-Encoding: quoted-printable','',
    '<img src=3D"https://pixel.test/'+marker+'"><a href=3D"https://pagamento.test/'+marker+'">Ver</a>',
    '--abc','Content-Type: text/plain','Content-Disposition: attachment; filename="'+marker+'".txt','',
    'https://segundo.test/#ticket','--abc--'
  ]
  const result=await read(mail([...headers,'Reply-To:',' pagador@resposta.test','Content-Type: multipart/mixed; boundary="abc"'],parts.join('\r\n')),'txt')
  assert.equal(result.format,'EML')
  assert.equal(one(result,'eml.sender').value,'exemplo.test')
  assert.equal(one(result,'eml.sender').private,true)
  assert.equal(one(result,'eml.reply').value,'resposta.test')
  assert.equal(one(result,'eml.mismatch').risk,'warning')
  assert.equal(one(result,'eml.attachments').value,'1')
  assert.equal(one(result,'eml.host').value,'pagamento.test')
  assert.equal(one(result,'eml.links').value,'1')
  assert.equal(one(result,'eml.images').risk,'warning')
  assert.equal(one(result,'eml.coverage'),undefined)
  assert.doesNotMatch(JSON.stringify(result),/pixel\.test|segundo\.test|privado\.test/)
  privateSafe(result)
  assert.equal(fetchGuard.mock.callCount(),0)
})
test('EML · base64, remetente ambíguo, limites de tamanho, codificação inválida e cabeçalho truncado',async()=>{
  const result=await read(mail([...headers,'From: dupla@sigilo.test','Content-Transfer-Encoding: base64'],btoa('https://aviso.test/'+marker)),'eml')
  assert.equal(one(result,'eml.sender').state,'incomplete')
  assert.equal(one(result,'eml.host').value,'aviso.test')
  privateSafe(result)
  for(const sample of [
    mail([...headers,'Content-Transfer-Encoding: base64'],'!!!'),
    mail(headers,'https://qr.test/ '.repeat(40)),mail(headers,' '.repeat(270000)),
    mail(headers,'https://qr.test/'+'.'.repeat(180000)+'x'),
    mail([...headers,'Content-Type: multipart/alternative; boundary=abc'],'--abc'),
    mail([...headers,'Content-Type: multipart/mixed; boundary=abc'],'--abc\r\nContent-Type: text/plain\r\n\r\n'.repeat(17)+'--abc--')
  ]){
    assert.equal(one(await read(sample,'eml'),'eml.coverage').state,'incomplete')
  }
  assert.equal(one(await read(text('From: a'), 'eml'),'eml.header').state,'incomplete')
  assert.equal(await read(text('From: a'), 'txt'),null)
})
// Estrutura inerte, sem seções ou instruções. Somente campos lidos pelo inspetor.
function pe(){
  const b=Buffer.alloc(1024)
  b.write('MZ');b.writeUInt32LE(64,60);b.write('PE',64)
  b.writeUInt16LE(34404,68);b.writeUInt16LE(240,84)
  b.writeUInt16LE(523,88);b.writeUInt32LE(16,196)
  b.writeUInt32LE(960,232);b.writeUInt32LE(64,236)
  b.writeUInt32LE(64,960);b.writeUInt16LE(512,964);b.writeUInt16LE(2,966)
  b.set([48,54,6,9,42,134,72,134,247,13,1,7,2],968)
  return b
}
test('PE · assinatura declarada, validação não realizada, limites dos blocos, deslocamentos inválidos',async()=>{
  const b=pe()
  const r=await messageFields(b.subarray(0,400),b.length,'exe',b.subarray(800))
  assert.equal(r.format,'PE')
  assert.equal(one(r,'pe.certificate').state,'found')
  assert.equal(one(r,'pe.trust').state,'unsupported')
  assert.equal(one(r,'pe.machine').value,'x64')
  assert.equal(one(await messageFields(b.subarray(0,400),b.length,'exe',b.subarray(990)),'pe.certificate').state,'incomplete')
  for(const size of [0,8,55,127,128,194]){
    const invalid=pe()
    invalid[969]=size
    assert.equal(one(await read(invalid,'exe'),'pe.certificate').state,'incomplete')
  }
  for(const offset of [0,3,500,959,1000,0xffffffff]){
    b.writeUInt32LE(offset,232)
    assert.equal(one(await read(b,'exe'),'pe.certificate').state,'incomplete')
  }
  b.writeUInt32LE(0,232);b.writeUInt32LE(0,236)
  assert.equal(one(await read(b,'exe'),'pe.certificate').state,'absent')
  b.writeUInt32LE(0xffffffff,60)
  assert.equal(one(await read(b,'exe'),'pe.header').state,'incomplete')
})
test('Instaladores e scripts · não executa, não atribui confiança a extensões e delimitadores',async()=>{
  const ole=Uint8Array.of(208,207,17,224,161,177,26,225)
  assert.equal(one(await read(ole,'msi'),'installer.package').origin,'inferred')
  assert.equal(await read(ole,'doc'),null)
  for(const [head,ext] of [['\x7fELF','bin'],['xar!','pkg']]){
    assert.equal(one(await read(text(head),ext),'installer.trust').state,'unsupported')
  }
  const sample=text('#! /usr/bin/env python3\n# '+marker)
  const s=await read(sample,'js')
  assert.equal(one(s,'script.kind').value,'Python')
  assert.equal(one(s,'script.mismatch').risk,'warning')
  privateSafe(s)
  const powershell=Buffer.from('\ufeff# SIG # Begin signature block\n# '+marker+'\n# SIG # End signature block','utf16le')
  const ps=await read(powershell,'ps1')
  assert.equal(one(ps,'script.signature').state,'found')
  assert.equal(one(ps,'script.trust').state,'unsupported')
  privateSafe(ps)
  assert.equal(await read(Uint8Array.of(1,0,3),'js'),null)
})
