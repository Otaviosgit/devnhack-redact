import test from 'node:test'
import assert from 'node:assert/strict'
import {textResidue} from '../public/core/text-residue.js'

const generate=lines=>lines.join('\r\n')+'\r\n'
const read=(source,ext,keys)=>textResidue(Buffer.from(source),ext,keys)
const field=(report,code)=>report.fields.find(f=>f.code==='residue.'+code)
const keys=report=>report.fields.filter(f=>f.removable).map(f=>f.code)
const text=result=>Buffer.from(result.output).toString()
const safe=result=>{
  const {output,...report}=result
  assert.doesNotMatch(JSON.stringify(report),/ExemploSecreto|example\.invalid|198\.51\.100\.6/)
}
const trace=generate(['Return-Path: <test@example.invalid>','Received: by example.invalid','\twith server; Thu, 1 Jan 2026 12:00:00 +0000','Received: by example.invalid; Thu, 1 Jan 2026 11:59:55 +0000'])
const from='From: Alice <alice@example.invalid>'
const headers=generate([from,'To: bob@example.invalid','Date: Thu, 1 Jan 2026 12:00:00 +0000','Subject: Relatório fictício','Message-ID: <fake@example.invalid>','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: 8bit'])
const extra=generate(['X-Originating-IP: [198.51.100.6]','User-Agent: ExemploSecreto',' 0.9'])
const body='\r\nTexto sintético, sem dados reais.\r\nReceived: texto do corpo\r\nhttps://example.invalid/\r\n'
const mail=trace+headers+extra+body
const card=generate(['BEGIN:VCARD','VERSION:4.0','FN:Nome fictício','N:Fictício;Nome;;;','EMAIL;TYPE=home:contato@example.invalid','TEL;VALUE=uri:tel:+000000000','TEL;TYPE=work:000000','GEO:geo:0,0','NOTE:ExemploSecreto',' continuação da nota','END:VCARD'])
const calendar=generate(['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Exemplo//Produto//PT','BEGIN:VEVENT','UID:teste@example.invalid','DTSTAMP:20260101T120000Z','DTSTART:20261001T140000Z','DTEND:20261001T160000Z','SUMMARY:Evento sintético','LOCATION:ExemploSecreto','GEO:0;0','DESCRIPTION:Sala virtual',' de exemplo','URL:https://example.invalid','END:VEVENT','END:VCALENDAR'])

test('EML preserva os participantes e cada byte do corpo e remove a rota inteira com continuações',()=>{
  const input=Buffer.from(mail)
  const report=textResidue(input,'eml')
  safe(report)
  assert.equal(report.format,'EML')
  assert.deepEqual(keys(report),['residue.eml.trace','residue.eml.x-originating-ip','residue.eml.user-agent'])
  assert.equal(field(report,'eml.links')?.origin,'inferred')
  const clean=textResidue(input,'eml',keys(report))
  safe(clean)
  assert.equal(clean.mime,'message/rfc822')
  assert.equal(text(clean),headers+body)
  assert.equal(input.toString(),mail)
  assert.deepEqual(keys(textResidue(clean.output,'eml')),[])
  assert.equal(text(read(mail,'eml',['residue.eml.trace'])),headers+extra+body)
  assert.equal(text(read(mail,'eml',['residue.eml.user-agent'])),trace+headers+extra.split('User-Agent:')[0]+body)
})
test('EML bloqueia autenticação encadeada, assinaturas, HTML, anexos, codificação e estruturas ambíguas',()=>{
  for(const sample of [
    'DKIM-Signature: ficticio\r\n'+mail,
    'ARC-Seal: exemplo\r\n'+mail,
    'Content-Disposition: attachment\r\n'+mail,
    mail.replace('text/plain','multipart/mixed'),
    mail.replace('text/plain','text/html'),
    mail.replace('text/plain','application/pkcs7-mime'),
    mail.replace('8bit','base64'),
    mail.replace('8bit','quoted-printable'),
    mail+'-----BEGIN PGP SIGNED MESSAGE-----',
    mail+'<img src="https://example.invalid">',
    mail.replace('\r\n','\n'),
    mail.replace(from,from+'\r\n'+from),
    mail.replace('\r\n\r\n','\r\n'),
    mail.replace('X-Originating-IP:', 'X-Originating-IP :'),
    mail.replace('Received:', 'Exemplo:\x00')
  ]){
    const report=read(sample,'eml')
    safe(report)
    assert.deepEqual(keys(report),[])
    assert.throws(()=>read(sample,'eml',['residue.eml.trace']),/Nenhuma cópia/)
  }
})
test('vCard 3.0 e 4.0 preservam identificação, removem todas as ocorrências e continuações',()=>{
  for(const record of [card,card.replace('4.0','3.0'),'\ufeff'+card.replaceAll('\r\n','\n')]){
    const report=read(record,'vcf')
    safe(report)
    assert.ok(field(report,'vcf.geo')?.removable)
    assert.equal(field(report,'vcf.fn')?.removable,undefined)
    const selected=['residue.vcf.tel','residue.vcf.note']
    const copy=read(record,'vcf',selected)
    assert.equal(copy.mime,'text/vcard')
    assert.equal(text(copy),record.replace(/^TEL[^\n]*\n/gm,'').replace(/^NOTE[^\n]*\n [^\n]*\n/m,''))
    const clean=read(record,'vcard',keys(report))
    assert.equal(clean.ext,'vcard')
    assert.deepEqual(keys(textResidue(clean.output,'vcard')),[])
    assert.match(text(clean),/FN:Nome fictício/)
  }
})
test('vCard bloqueia várias fichas juntas, parâmetros complexos, campos obrigatórios ausentes e blocos binários',()=>{
  for(const record of [card+card,card.replace('NOTE:','item1.NOTE:'),card.replace('NOTE:','PHOTO;ENCODING=b:'),card.replace('NOTE:','X-APP:'),card.replace('4.0','2.1'),card.replace('FN:Nome fictício','FN:'),card.replace('VERSION:4.0','VERSION:3.0').replace('N:Fictício;Nome;;;\r\n',''),card.replace('TEL;TYPE','TEL;PID')]){
    assert.deepEqual(keys(read(record,'vcf')),[])
    assert.throws(()=>read(record,'vcf',['residue.vcf.email']))
  }
})
test('iCalendar simples retira local, coordenada e descrição sem alterar identificador ou horário',()=>{
  const report=read(calendar,'ics')
  safe(report)
  assert.equal(report.format,'iCalendar')
  const copy=read(calendar,'ics',['residue.ics.location','residue.ics.geo','residue.ics.description'])
  assert.equal(text(copy),calendar.replace(/LOCATION:[\s\S]*?URL:/,'URL:'))
  assert.equal(copy.mime,'text/calendar')
  assert.deepEqual(keys(textResidue(copy.output,'ics')),['residue.ics.url'])
})
test('iCalendar bloqueia convites, anexos, alarmes, recorrências e eventos incompletos',()=>{
  for(const line of ['ATTENDEE:mailto:test@example.invalid','ATTACH:https://example.invalid','RRULE:FREQ=DAILY','BEGIN:VALARM\r\nACTION:DISPLAY\r\nEND:VALARM','DTSTART:20270101T000000Z','X-APP:desconhecido']){
    const report=read(calendar.replace('END:VEVENT',line+'\r\nEND:VEVENT'),'ics')
    safe(report)
    assert.deepEqual(keys(report),[])
  }
  assert.deepEqual(keys(read(calendar.replace('UID:teste@example.invalid\r\n',''),'ics')),[])
})
test('Leitura isolada reconhece os bytes e rejeita seleções indevidas, divergência, excesso e UTF-8 inválido',()=>{
  const worker=Function('return ('+textResidue.toString()+')')()
  assert.equal(worker(Buffer.from('texto simples'),'vcf'),null)
  const item=worker(Buffer.from(calendar),'eml')
  assert.equal(item.format,'iCalendar')
  assert.deepEqual(keys(item),[])
  for(const invalid of [[],['residue.eml.trace','residue.eml.trace'],['residue.eml.from'],['residue.eml.trace','residue.eml.invalid'],'residue.eml.trace'])assert.throws(()=>read(mail,'eml',invalid),/Nenhuma cópia/)
  for(const input of [Buffer.concat([Buffer.from(card),Buffer.from([255])]),Buffer.from(card+' '.repeat(524288))]){
    assert.deepEqual(keys(worker(input,'vcf')),[])
  }
})
