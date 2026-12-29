import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deflateSync,inflateSync} from 'node:zlib'
import {launch,url} from './browser.mjs'
import {chunks,block} from '../public/core/png.js'
import {imageFields} from '../public/core/image-fields.js'
import {signatureGroup,textFacts} from '../public/core/privacy.js'
import {transparentRGB,pixelReview} from '../public/core/pixel-review.js'
import {svgPrivacy} from '../public/core/svg-privacy.js'

const binary=s=>new TextEncoder().encode(s)
const name='Pessoa Ficticia'
function raster(filter=0){
  const header=Buffer.alloc(13)
  header.writeUInt32BE(2)
  header.writeUInt32BE(2,4)
  header[8]=8
  header[9]=6
  const lines=[[201,43,42,0,131,42,251,255],[1,2,3,0,0,0,0,0]]
  const raw=[]
  for(const [y,line] of lines.entries()){
    raw.push(filter)
    for(const [x,b] of line.entries()){
      const a=line[x-4]||0,u=lines[y-1]?.[x]||0,d=lines[y-1]?.[x-4]||0
      const p=a+u-d
      const paeth=[a,u,d].reduce((m,n)=>Math.abs(p-m)<=Math.abs(p-n)?m:n)
      raw.push(b-[0,a,u,Math.floor((a+u)/2),paeth][filter])
    }
  }
  return Buffer.concat([Buffer.of(137,80,78,71,13,10,26,10),block('IHDR',header),
    block('tEXt',binary('Author\0'+name)),block('tEXt',binary('Software\0Programa Teste')),
    block('IDAT',deflateSync(Buffer.from(raw))),block('IEND',Buffer.alloc(0))])
}

test('Transparência · os cinco filtros de linha recuperam apenas a contagem de cores ocultas',async()=>{
  for(let filter=0;filter<5;filter++){
    const field=await transparentRGB(raster(filter))
    assert.equal(field.code,'pixel.alpha')
    assert.match(field.value,/^2 com cor diferente de zero em 3 pixels/)
    assert.equal(field.risk,'privacy')
    const invalid=raster(filter)
    invalid[24]=16
    assert.equal(await transparentRGB(invalid),null)
  }
})

test('Sinal de bits exige amostra suficiente e é rotulado como inferência',()=>{
  const data=new Uint8ClampedArray(256*256*4)
  assert.equal(pixelReview({data,width:4,height:4}).state,'unsupported')
  assert.equal(pixelReview({data,width:256,height:256}).risk,'')
  for(let i=0;i<data.length;i++)data[i]=(i>>2)%2
  const score=pixelReview({data,width:256,height:256})
  assert.equal(score.origin,'inferred')
  assert.equal(score.risk,'warning')
  assert.match(score.action,/não confirma nem exclui/)
})

test('SVG · reconhecimento da raiz e cópia restrita. HTML, referências e XML inválido não viram saídas',()=>{
  const base='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">'
  const svg=x=>binary(base+x+'<rect fill="lime" width="12" height="12"/></svg>')
  const src=svg('<!--Teste--><title>Crédito</title><desc>Descrição</desc>')
  const copy=svgPrivacy(src,'svg',['svg.comment','svg.title'])
  assert.equal(copy.ext,'svg')
  assert.doesNotMatch(new TextDecoder().decode(copy.output),/Teste|Crédito/)
  assert.deepEqual(svgPrivacy(copy.output,'svg').fields.map(f=>f.code),['svg.description'])
  for(const invalid of ['<use href="#x"/>','<g onload="inativo"></g>','<style/>','<title>a]]>b</title>','<desc>\u000c</desc>','<g/> <g attr="x"/>','<g>']){
    const bytes=svg('<!--Teste-->'+invalid)
    assert.ok(svgPrivacy(bytes,'svg').fields.every(f=>!f.removable))
    assert.throws(()=>svgPrivacy(bytes,'svg',['svg.comment']))
  }
  const html=binary('<html><svg xmlns="http://www.w3.org/2000/svg"></svg></html>')
  assert.equal(svgPrivacy(html,'html'),null)
  assert.equal(signatureGroup(binary('<!--texto-->'.repeat(300)+'texto')),'')
  assert.equal(signatureGroup(src),'images')
})

test('Texto · indicadores sem dados originais, tipos especializados e limites',async()=>{
  const file=new File(['ficticio@exemplo.test,=2+3\nOutro\u202etexto'],'exemplo.csv',{type:'text/csv'})
  const result=await textFacts(file)
  assert.deepEqual(result.fields.map(f=>f.code),['text.email','text.controls','text.formula'])
  assert.doesNotMatch(JSON.stringify(result),/ficticio|exemplo|Outro/)
  const code=await textFacts(new File(['Nota de revisão sobre Get-Clipboard e Invoke-WebRequest.'],'notas.txt'))
  assert.deepEqual(code.fields.map(f=>f.code),['text.network','text.clipboard'])
  assert.ok(code.fields.every(f=>f.origin==='inferred'))
  assert.equal(await textFacts(new File(['BEGIN:VCARD'],'teste.vcf',{type:'text/vcard'})),null)
  assert.ok((await textFacts(new File(['a'.repeat(250001)],'grande.txt'))).failed)
})

async function open(t,width=390){
  const browser=await launch()
  const context=await browser.newContext({viewport:{width,height:width<500?830:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await context.newPage()
  const errors=[]
  t.after(async()=>{await browser.close();assert.deepEqual(errors,[])})
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url)
  await page.waitForSelector('#sheet')
  await page.evaluate(()=>document.fonts.ready)
  await context.route('**/*',r=>{errors.push(r.request().method());return r.abort()})
  await context.setOffline(true)
  return page
}
const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
  [...document.querySelectorAll('dialog[open],#fileDesk,#downloads,#panel,.categories')].every(el=>el.scrollWidth<=el.clientWidth+1)))
const input={name:'privado.png',mimeType:'image/png',buffer:raster(4)}

test('PNG · selecionar, desfazer, conferir campos, reler bytes, recusar adulteração e reduzir bits a 320 px',async t=>{
  const p=await open(t,320)
  await p.setInputFiles('#input',input)
  await p.waitForSelector('#pixels canvas[width="2"]')
  await p.click('#meta')
  const author=p.locator('[data-field="img.png.author"]')
  await author.waitFor()
  await fits(p)
  assert.doesNotMatch(await p.textContent('#metadata'),/Pessoa Ficticia/)
  await author.locator('button').click()
  assert.match(await p.textContent('#metadata'),/Pessoa Ficticia/)
  await author.locator('button').click()
  assert.match(await p.innerText('.pixel-panel'),/2 com cor diferente/)
  await author.locator('input').uncheck()
  await p.click('#undo')
  assert.ok(await author.locator('input').isChecked())
  await p.click('#redo')
  assert.ok(!await author.locator('input').isChecked())
  await p.click('#metadata [data-remove-all]')
  assert.ok(await author.locator('input').isChecked())
  await author.locator('input').uncheck()
  await p.check('#reduceBits')
  await p.click('#verify')
  await p.waitForSelector('.field-diff tr')
  assert.match(await p.innerText('.field-diff'),/Texto mantido/)
  assert.match(await p.innerText('.field-diff'),/Retirado/)
  await fits(p)
  await p.check('.review input[type=checkbox]')
  const [download]=await Promise.all([p.waitForEvent('download'),p.click('#dialogActions .primary')])
  const parts=[]
  for await(const part of await download.createReadStream())parts.push(part)
  const result=Buffer.concat(parts)
  await download.delete()
  assert.deepEqual(imageFields(result).fields.map(f=>f.value),[name])
  assert.ok(!result.includes('Programa Teste'))
  const png=[...chunks(result)]
  assert.deepEqual(png.map(c=>c.type),['IHDR','iTXt','IDAT','IEND'])
  const pixels=inflateSync(png[2].data)
  assert.deepEqual([...pixels.subarray(1,7)],[252,252,252,128,40,248])
  assert.deepEqual(input.buffer,raster(4))
  await p.click('#compareCopies')
  await p.setInputFiles('#compareOriginal',input)
  await p.setInputFiles('#compareCopy',{...input,buffer:result})
  await p.click('#compareRun')
  await p.waitForSelector('#compareStatus[data-kind="warning"]')
  assert.match(await p.innerText('#compareStatus'),/mantém campos de texto/)
  await fits(p)
  await p.click('#close')
  const blocked=await p.evaluate(async data=>{
    const {verifyPNG}=await import('./core/png.js')
    const copy=new Blob([Uint8Array.from(data)])
    return Promise.all([[],[{code:'img.png.author',value:'Outro',retain:true}]].map(fields=>
      verifyPNG(copy,2,2,()=>{},fields).then(()=>false,()=>true)))
  },[...result])
  assert.deepEqual(blocked,[true,true])
})

test('Cancelar a leitura de um lote não incorpora itens parciais',async t=>{
  const p=await open(t,1440)
  await p.click('[data-mode=batch]')
  await p.evaluate(()=>{
    const read=Blob.prototype.arrayBuffer
    const files=new DataTransfer()
    const target=document.getElementById('input')
    files.items.add(new File(['primeiro'],'a.txt'))
    files.items.add(new File(['segundo'],'b.txt'))
    Blob.prototype.arrayBuffer=function(){
      if(this.name==='b.txt')return new Promise(resolve=>{window.release=()=>resolve(read.call(this))})
      return read.call(this)
    }
    target.files=files.files
    target.dispatchEvent(new Event('change'))
  })
  await p.waitForFunction(()=>!!window.release)
  await p.click('#stopReading')
  await p.evaluate(()=>window.release())
  await p.click('[data-mode=batch]')
  assert.equal(await p.locator('#queue .find').count(),0)
  assert.ok(await p.isDisabled('#verify'))
})

test('Verificar texto colado, visualizar sem executar, proteger no editor e limpar',async t=>{
  const p=await open(t,390)
  assert.equal(await p.locator('header nav button').count(),2)
  for(const area of ['image','downloads']){
    await p.click('[data-mode='+area+']')
    for(const key of ['images','video','documents','audio','other','text']){
      await p.click('[data-family='+key+']')
      assert.equal(await p.getAttribute('[data-family='+key+']','aria-pressed'),'true')
      await fits(p)
    }
  }
  await p.fill('#checkText','Nome fictício <b>Contato</b> pessoa@exemplo.test')
  await p.click('#checkPasted')
  await p.waitForSelector('#protectFile',{timeout:60000})
  assert.equal(await p.inputValue('#checkText'),'')
  await p.click('#passivePreview')
  await p.waitForSelector('#previewContent pre')
  assert.match(await p.innerText('#previewContent'),/<b>Contato<\/b> \[EMAIL_01\]/)
  assert.equal(await p.locator('#previewContent b').count(),0)
  assert.doesNotMatch(await p.innerText('#downloadReport'),/pessoa@/)
  await p.click('#protectFile')
  await p.waitForSelector('#original')
  assert.match(await p.inputValue('#original'),/pessoa@/)
  assert.match(await p.textContent('#result'),/EMAIL_01/)
  await p.click('#clear')
  await p.click('#dialogActions .primary')
  assert.doesNotMatch(await p.textContent('body'),/pessoa@|Nome fictício/)
  assert.equal(await p.inputValue('#original'),'')
  assert.equal(await p.inputValue('#checkText'),'')
})
