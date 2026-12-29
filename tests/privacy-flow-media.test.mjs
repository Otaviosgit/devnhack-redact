import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import {launch,url} from './browser.mjs'

let browser
before(async()=>{browser=await launch()})
after(async()=>{await browser?.close()})

const author='Pessoa Ficticia 238'
const title='Edicao 415'
const b=(...parts)=>Buffer.concat(parts.map(v=>typeof v==='string'?Buffer.from(v,'ascii'):v))
const le=(v,n=4)=>{const data=Buffer.alloc(n);data.writeUIntLE(v,0,n);return data}
const chunk=(key,...parts)=>{
  const data=b(...parts)
  return b(key,le(data.length),data,Buffer.alloc(data.length%2))
}
function fixture(ext){
  const info=chunk('LIST','INFO',chunk('IART',author+'\0'),chunk('INAM',title+'\0'))
  if(ext==='wav'){
    const fmt=chunk('fmt ',le(1,2),le(1,2),le(44100),le(88200),le(2,2),le(16,2))
    const data=chunk('data',le(7,2),le(51,2),Buffer.alloc(2048))
    return {buffer:chunk('RIFF','WAVE',fmt,info,data),data,mimeType:'audio/wav'}
  }
  const header=chunk('avih',le(1000000),le(4),le(0),le(0),le(1),le(0),le(1),le(4),le(1),le(1),Buffer.alloc(16))
  const strh=chunk('strh','vids','DIB ',Buffer.alloc(12),le(1),le(1),le(0),le(1),le(4),le(0xffffffff),le(0),le(0),le(1,2),le(1,2))
  const strf=chunk('strf',le(40),le(1),le(1),le(1,2),le(24,2),le(0),le(4),Buffer.alloc(16))
  const hdrl=chunk('LIST','hdrl',header,chunk('LIST','strl',strh,strf))
  const data=chunk('LIST','movi',chunk('00db',Buffer.from([17,231,65,0])))
  return {buffer:chunk('RIFF','AVI ',hdrl,info,data),data,mimeType:'video/x-msvideo'}
}

async function open(t,mobile){
  const context=await browser.newContext({
    viewport:mobile?{width:390,height:844}:{width:1440,height:900},
    isMobile:mobile,hasTouch:mobile,locale:'pt-BR',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:true
  })
  const errors=[]
  t.after(async()=>{
    await context.close()
    assert.deepEqual(errors,[],'Erro de execução, janela ou tentativa de rede inesperada')
  })
  let ready=false
  await context.route('**/*',route=>{
    const req=route.request(),target=new URL(req.url())
    if(ready||req.method()!=='GET'||target.origin!==new URL(url).origin||target.search){
      errors.push(req.method())
      return route.abort()
    }
    return route.continue()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.name))
  for(const event of ['popup','websocket'])page.on(event,()=>errors.push(event))
  await page.goto(url)
  await page.locator('#sheet').waitFor()
  await page.evaluate(async()=>{
    await document.fonts.ready
    document.addEventListener('securitypolicyviolation',()=>{throw new Error('CSP')})
  })
  ready=true
  await context.setOffline(true)
  return page
}

async function download(page,trigger,name){
  const [file]=await Promise.all([page.waitForEvent('download'),trigger.click()])
  try{
    assert.equal(file.suggestedFilename(),name)
    const parts=[]
    for await(const part of await file.createReadStream())parts.push(part)
    return Buffer.concat(parts)
  }finally{await file.delete()}
}

for(const ext of ['wav','avi']){
  test('Mídia offline · '+ext.toUpperCase()+' · proteger, baixar, reler e verificar em lote',async t=>{
    const mobile=ext==='avi'
    const page=await open(t,mobile)
    const {buffer,data,mimeType}=fixture(ext)
    const original={name:'original.'+ext,mimeType,buffer}
    const family=mobile?'video':'audio'
    await page.locator('[data-family="'+family+'"]').click()
    await page.locator('#input').setInputFiles(original)
    const cards=page.locator('#fileDesk .field-card')
    const attr=id=>'[data-field="av.'+ext+'.'+id+'"]'
    const first=page.locator('#fileDesk '+attr('artist'))
    const second=page.locator('#fileDesk '+attr('title')+' input')
    await first.waitFor()
    assert.equal(await cards.locator('input').count(),2)
    assert.ok(await first.locator('input').isChecked())
    assert.ok(await second.isChecked())
    const masked=async()=>assert.ok(await page.evaluate(data=>data.every(text=>!document.documentElement.outerHTML.includes(text)),[author,title]))
    await masked()
    await first.locator('button').click()
    assert.equal(await first.locator('bdi').textContent(),author)
    await first.locator('button').click()
    await masked()
    await second.uncheck()
    await page.locator('#fileDesk [data-remove-all]').click()
    assert.ok(await second.isChecked())
    await second.uncheck()
    await page.locator('#verify').click()
    const review=page.locator('.privacy-review')
    await review.locator('input').waitFor()
    assert.match(await review.locator('[role=status]').textContent(),/Cópia relida/)
    const rows=review.locator('tbody tr')
    assert.match(await rows.filter({hasText:'Artista'}).textContent(),/Retirado/)
    assert.match(await rows.filter({hasText:'Título'}).textContent(),/Presente/)
    await masked()
    const confirm=page.locator('#dialogActions .primary')
    assert.ok(await confirm.isDisabled())
    await review.locator('input').check()
    const name='protegida.'+ext
    const output=await download(page,confirm,name)
    assert.equal(output.length,buffer.length)
    assert.ok(!output.includes(author)&&output.includes(title))
    const start=buffer.indexOf(data)
    assert.ok(start>0)
    assert.deepEqual(output.subarray(start,start+data.length),data)
    await page.locator('[data-mode=downloads]').click()
    await page.locator('#candidate').setInputFiles([original,{name,mimeType,buffer:output}])
    const report=page.locator('#downloadReport .case-sheet')
    await report.waitFor({timeout:60000})
    await report.locator('summary').click()
    const artist='av.'+ext+'.artist',nameCode='av.'+ext+'.title'
    const authorLine=report.locator('.sheet-line').filter({hasText:artist})
    await authorLine.waitFor()
    await masked()
    await authorLine.locator('input').check()
    const txt=await download(page,report.getByRole('button',{name:'Baixar seleção em TXT'}),'relatorio.txt')
    assert.ok(txt.includes(artist)&&!txt.includes(author)&&!txt.includes(title))
    await page.locator('#scanQueue button').last().click()
    await report.waitFor()
    await report.locator('summary').click()
    assert.equal(await authorLine.count(),0)
    assert.equal(await report.locator('.sheet-line').filter({hasText:nameCode}).count(),1)
    await masked()
  })
}
