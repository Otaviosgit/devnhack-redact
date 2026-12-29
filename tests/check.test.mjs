import assert from 'node:assert/strict'
import test from 'node:test'
import {crc32,inflateSync} from 'node:zlib'
import {launch,url} from './browser.mjs'
import {photoPNG} from './photo-fixture.mjs'
import {assessFile,assessLink,explainLocally} from '../public/core/assessment.js'
import {inspectLink} from '../public/core/link-review.js'
import {inspectDownload} from '../public/core/download.js'

const day=86400000
const scannedAt=Date.UTC(2026,11,28)
const issued=new Date(scannedAt-day).toISOString()
const scanRules=()=>({state:'complete',mode:'Essencial',serial:1,count:1,findings:[],sources:['Exemplo'],disabled:[]})
async function synthetic(content='Exemplo',name='ensaio.txt'){
  return {...await inspectDownload(new File([content],name),{scanRules}),issued,scannedAt}
}

test('Decisões de links são independentes de antivírus, dados privados e outros casos',()=>{
  const link=inspectLink('https://interno.exemplo.com.br/conta?token=conteudo-privado')
  const expected=assessLink(link)
  assert.equal(expected.risk,'limit')
  assert.equal(expected.sensitive,true)
  assert.match(expected.share,/Não repasse/)
  assert.match(expected.verdict,/Confirme o endereço/)
  for(const state of ['failed','complete','unsupported','large']){
    for(const antivirus of ['none','detection','incomplete']){
      assert.deepEqual(assessLink({...link,yara:{state},antivirus}),expected)
    }
  }
  for(const address of ['https://marca@host.test/x','https://a.test/%E2%80%AE','https://café.test','http://exemplo.test','https://privado.test/?token=nao-expor']){
    const record=inspectLink(address)
    const outcome=assessLink(record)
    const message=explainLocally(record,outcome)
    assert.doesNotMatch(message,/privado|\.test|nao-expor|ClamAV|YARA|https?:/i)
    assert.doesNotMatch(outcome.reason,/vírus|YARA|ClamAV/)
  }
})

test('Uma varredura sem detecção não elimina lacunas de PDF, ZIP, data da base ou fontes',async()=>{
  const decide=r=>assessFile(r,{antivirus:'none'})
  const good=await synthetic()
  assert.equal(decide(good).verdict,'Sem alertas nesta análise')
  assert.equal(decide({...good,scannedAt:scannedAt+29*day}).partial,false)
  const old=decide({...good,scannedAt:scannedAt+30*day})
  assert.ok(old.partial)
  assert.match(old.omitted,/30 dias/)
  const cases=[
    await synthetic('%PDF-1.7\n/Encrypt 1 0 R\n%%EOF','restrito.pdf'),
    await synthetic('%PDF-1.7\n','cortado.pdf'),
    await synthetic(Buffer.concat([Buffer.from('PK\x05\x06'),Buffer.alloc(18)]),'arquivo.zip'),
    {...good,yara:{...good.yara,disabled:['Exemplo']}},
    {...good,yara:{state:'failed'},issued:undefined},
    {...good,yara:{state:'large'}},
    {...good,issued:undefined}
  ]
  for(const item of cases){
    const result=decide(item)
    assert.equal(result.partial,true)
    assert.notEqual(result.verdict,'Sem alertas nesta análise')
    assert.ok(result.omitted.length>12)
    assert.equal(assessFile(item,{antivirus:'detection'}).risk,'danger')
    assert.equal(assessFile(item,{match:false}).risk,'danger')
  }
  assert.match(explainLocally(cases[0],decide(cases[0])),/senha/)
  assert.match(explainLocally(cases[2],decide(cases[2])),/índice/)
})

async function offline(t,{portable=false,width=320}={}){
  const b=await launch()
  const context=await b.newContext({viewport:{width,height:820},reducedMotion:'reduce',isMobile:width<700,
    hasTouch:width<700,locale:'pt-BR',offline:portable,serviceWorkers:'block'})
  const errors=[]
  t.after(async()=>{await b.close();assert.deepEqual(errors,[])})
  const page=await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>errors.push(e.name))
  page.on('popup',()=>errors.push('janela externa'))
  let loaded=false
  context.on('request',r=>{
    const uri=new URL(r.url())
    if(['data:','blob:'].includes(uri.protocol))return
    if(loaded||(portable?uri.protocol!=='file:':uri.origin!==new URL(url).origin))errors.push('rede')
  })
  await context.route('**/*',r=>{
    const address=new URL(r.request().url())
    if(!loaded&&address.origin===new URL(url).origin||['blob:','data:','file:'].includes(address.protocol))return r.continue()
    return r.abort()
  })
  await page.goto((portable?new URL('../Redact.html',import.meta.url).href:url)+'#downloads')
  await page.waitForSelector('#pickDownload')
  await page.evaluate(async()=>{await document.fonts.ready})
  loaded=true
  await context.setOffline(true)
  return page
}
async function fits(page){
  assert.equal(await page.evaluate(()=>['html','#downloads','dialog[open]'].every(selector=>{
    const node=document.querySelector(selector)
    return !node||node.scrollWidth<=node.clientWidth
  })),true)
}
test('HTML portátil a 320 px · explicação, configurações, descarte e consulta sem rede',async t=>{
  const p=await offline(t,{portable:true})
  await p.click('#byLink')
  await p.fill('#candidateLink','https://empresa@intranet.exemplo.com.br/rota-oculta?token=teste-oculto')
  await p.press('#candidateLink','Enter')
  await p.press('#easyExplanation summary','Space')
  assert.match(await p.innerText('#easyText'),/depois/)
  assert.equal(await p.innerText('.actual-host strong'),'exemplo.com.br')
  assert.equal(await p.locator('#downloadReport a').count(),0)
  const before=await p.innerText('#downloadReport')
  await fits(p)
  await p.press('#settings','Enter')
  for(const index of [0,3,2,1]){
    await p.press('#preference'+index,'Enter')
    await fits(p)
    assert.equal(await p.locator('dialog input[type="password"],dialog textarea').count(),0)
    if(index===2)assert.equal(await p.getByRole('button',{name:'Offline estrito',exact:true}).getAttribute('aria-pressed'),'true')
  }
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'settings')
  assert.equal(await p.innerText('#downloadReport'),before)
  await p.press('#consultDomain','Enter')
  assert.match(await p.innerText('#dialogBody'),/offline/)
  assert.equal(await p.locator('dialog a,dialog input').count(),0)
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(()=>document.activeElement.id),'consultDomain')
  await p.press('#settings','Enter')
  await p.getByRole('button',{name:'Limpar sessão…'}).click()
  await p.click('#dialogActions .primary')
  await p.waitForSelector('#blank')
  assert.equal(await p.textContent('#reportTop'),'')
  assert.equal(await p.textContent('#easyText'),'')
  assert.equal(await p.inputValue('#candidateLink'),'')
  assert.equal(await p.locator('#dialogBody > *').count(),0)
  assert.doesNotMatch(await p.innerText('body'),/rota-oculta|teste-oculto|intranet/)
})

// Leitura independente da aplicação. Somente IHDR, IDAT e IEND são aceitos.
// Verifica CRC, resolução, o fim real do PNG e o tamanho do fluxo de pixels.
function proof(bytes){
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  let pos=8
  const data=[],kinds=[]
  while(pos<bytes.length){
    const length=bytes.readUInt32BE(pos)
    const end=pos+8+length
    const kind=bytes.toString('ascii',pos+4,pos+8)
    kinds.push(kind)
    assert.equal(bytes.readUInt32BE(end),crc32(bytes.subarray(pos+4,end)))
    if(kind==='IDAT')data.push(bytes.subarray(pos+8,end))
    pos=end+4
  }
  assert.equal(pos,bytes.length)
  assert.match(kinds.join(' '),/^IHDR (IDAT )+IEND$/)
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20),bytes[24],bytes[25]],[4,7,8,2])
  assert.equal(inflateSync(Buffer.concat(data),{maxOutputLength:91}).length,91)
  for(const value of ['AutorFicticio','CameraFicticia','2024:04:01','AppFicticio'])assert.ok(!bytes.includes(value))
}
test('Foto com GPS · da triagem ao editor e aos bytes do PNG, sem rede nem exposição',async t=>{
  const p=await offline(t,{width:390})
  const bytes=photoPNG(),before=Buffer.from(bytes)
  await p.setInputFiles('#candidate',{name:'foto-particular.png',mimeType:'image/png',buffer:bytes})
  await p.waitForSelector('#editPhoto')
  assert.match(await p.innerText('#shareAdvice'),/coordenadas GPS/)
  await p.press('#easyExplanation summary','Enter')
  assert.match(await p.innerText('#easyText'),/coordenadas/)
  await p.click('#photoCard summary')
  assert.match(await p.innerText('#photoCard'),/Localização GPS\s+Lido/)
  await fits(p)
  await p.click('#editPhoto')
  await p.waitForSelector('#sheet')
  assert.equal(await p.textContent('#photoCard'),'')
  await p.click('#meta')
  await p.press('#metadata summary','Space')
  await p.press('#metadata summary','Enter')
  assert.equal(await p.locator('#metadata details').evaluate(n=>n.open),true)
  await p.click('#verify')
  await p.click('.review .photo-review summary')
  await fits(p)
  const review=await p.innerText('.review .photo-review')
  for(const field of ['Localização GPS','Data da captura','Fuso da captura','Dispositivo','Autoria ou direitos','Miniatura']){
    assert.match(review,new RegExp(field+'\\s+Lido\\s+Retirado'))
  }
  assert.doesNotMatch(await p.innerText('body'),/AutorFicticio|CameraFicticia|foto-particular|2024:04:01|AppFicticio/)
  await p.locator('#modal').getByRole('checkbox',{name:/Revisei/}).check()
  const [file]=await Promise.all([p.waitForEvent('download'),p.click('#dialogActions .primary')])
  assert.equal(file.suggestedFilename(),'protegida.png')
  const parts=[]
  for await(const chunk of await file.createReadStream())parts.push(chunk)
  proof(Buffer.concat(parts))
  await file.delete()
  assert.ok(bytes.equals(before))
})

test('Falha de leitura, foco, limite e demonstração de GPS em um navegador a 320 px',async t=>{
  const p=await offline(t)
  await p.evaluate(()=>{
    const old=File.prototype.arrayBuffer
    File.prototype.arrayBuffer=function(){
      File.prototype.arrayBuffer=old
      return Promise.reject(Error('nome-privado-999'))
    }
  })
  await p.setInputFiles('#candidate',{name:'teste.txt',mimeType:'text/plain',buffer:Buffer.of(65)})
  await p.waitForSelector('#readingGap')
  assert.match(await p.innerText('#gapReason'),/Cobertura parcial/)
  assert.doesNotMatch(await p.innerText('body'),/nome-privado-999/)
  assert.equal(await p.evaluate(()=>document.activeElement.id),'gapTitle')
  await p.click('#photoDemo')
  await p.waitForSelector('#editPhoto')
  assert.ok(await p.locator('#readingGap').isHidden())
  assert.match(await p.innerText('#shareAdvice'),/localização/)
  await p.click('#forgetResult')
  await fits(p)
  for(const id of ['easyText','photoCard','digest','shareAdvice','scopeLimit','domainHint'])assert.equal(await p.textContent('#'+id),'')
})
