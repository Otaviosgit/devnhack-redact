import {before,after,test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {launch,url} from './browser.mjs'

let browser
before(async()=>{browser=await launch()})
after(async()=>{await browser?.close()})

async function open(t){
  const context=await browser.newContext({
    serviceWorkers:'block',hasTouch:true,isMobile:true,locale:'pt-BR',
    reducedMotion:'reduce',viewport:{width:360,height:740}
  })
  const unexpected=[]
  let loaded=false
  context.on('request',r=>{
    const dest=new URL(r.url())
    if(dest.protocol==='blob:'&&dest.origin===new URL(url).origin&&r.resourceType()==='script'&&r.method()==='GET')return
    if(loaded||dest.origin!==new URL(url).origin||r.method()!=='GET'||dest.search||dest.pathname.startsWith('/local/'))unexpected.push('rede')
  })
  t.after(async()=>{await context.close();assert.deepEqual(unexpected,[])})
  const p=await context.newPage()
  p.setDefaultTimeout(30000)
  p.on('pageerror',()=>unexpected.push('exceção'))
  p.on('websocket',()=>unexpected.push('socket'))
  await p.goto(url+'#downloads')
  await p.waitForSelector('#yaraDemo')
  await p.evaluate(()=>document.fonts.ready.then(()=>true))
  await context.setOffline(true)
  loaded=true
  return p
}
const sample={name:'exemplo-privado-994.txt',mimeType:'text/plain',buffer:Buffer.from('Texto inerte de ensaio 00513')}
const state=p=>p.getAttribute('#yaraResult','data-state')
async function read(p){
  await p.setInputFiles('#candidate',sample)
  await p.waitForSelector('#yaraResult')
  assert.equal(await p.innerText('#digest'),createHash('sha256').update(sample.buffer).digest('hex'))
  assert.equal(await p.innerText('#verdict'),'Resultado inconclusivo')
  assert.doesNotMatch(await p.innerText('#downloadReport'),/privado-994|00513|Perfil com gerenciamento/)
}
test('YARA-X no navegador · exemplo, varredura real, teclado, descarte e troca sem tráfego',async t=>{
  const p=await open(t)
  await p.tap('#yaraDemo')
  await p.waitForSelector('#yaraResult[data-state="complete"]')
  assert.equal(await p.innerText('#verdict'),'Não abra agora')
  assert.match(await p.innerText('#alerts'),/Perfil com gerenciamento ou certificado raiz · YARA-X/)
  assert.match(await p.innerText('#yaraSummary'),/Essencial · 1\.600 regras/)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.locator('#forgetResult').press('Enter')
  assert.equal(await state(p),null)
  assert.equal(await p.textContent('#alerts'),'')
  assert.equal(await p.textContent('#yaraDetail'),'')
  await read(p)
  assert.equal(await state(p),'complete')
  assert.match(await p.innerText('#yaraDetail'),/Nenhuma regra/)
  await p.tap('#byLink')
  assert.ok(await p.isHidden('#yaraDemo'))
  assert.ok(await p.isHidden('#yaraResult'))
  assert.equal(await state(p),null)
})
test('YARA-X no navegador · ausência do WebAssembly preserva hash e avisos independentes',async t=>{
  const p=await open(t)
  await p.evaluate(()=>{window.WebAssembly=undefined})
  await read(p)
  assert.equal(await state(p),'unsupported')
  assert.match(await p.innerText('#yaraSummary'),/incompleta/)
  await p.click('#forgetResult')
  await p.click('#downloadDemo')
  await p.waitForSelector('#yaraResult')
  assert.equal(await state(p),'unsupported')
  assert.equal(await p.innerText('#verdict'),'Não abra agora')
  assert.match(await p.innerText('#alerts'),/Extensão dupla/)
})
test('YARA-X no navegador · binário alterado é recusado sem expor dados ou gerar falso negativo',async t=>{
  const p=await open(t)
  await p.evaluate(()=>{
    const send=Worker.prototype.postMessage
    Worker.prototype.postMessage=function(payload,transfer){
      // Substituição por um gzip válido do vetor vazio, sem o hash da distribuição.
      return send.call(this,{...payload,packed:'H4sIAAAAAAAAAwMAAAAAAAAAAAA='},transfer)
    }
  })
  await read(p)
  assert.equal(await state(p),'failed')
  assert.match(await p.innerText('#yaraDetail'),/Nenhuma conclusão/)
  assert.doesNotMatch(await p.innerText('#yaraDetail'),/Nenhuma regra/)
})
test('YARA-X no navegador · cancelamento encerra o worker e revoga a URL antes do próximo arquivo',async t=>{
  const p=await open(t)
  await p.evaluate(()=>{
    const Original=window.Worker
    const revoke=URL.revokeObjectURL.bind(URL)
    const cleanup=window.cleanup={sent:false,terminated:false,revoked:false}
    let current
    URL.revokeObjectURL=key=>{if(key===current)cleanup.revoked=true;revoke(key)}
    window.Worker=class extends Original{
      constructor(key,opts){super(key,opts);current=key;window.Worker=Original}
      postMessage(){cleanup.sent=true}
      terminate(){cleanup.terminated=true;super.terminate()}
    }
  })
  await p.click('#yaraDemo')
  await p.waitForFunction(()=>window.cleanup.sent)
  await p.tap('#cancelDownload')
  assert.deepEqual(await p.evaluate(()=>window.cleanup),{sent:true,terminated:true,revoked:true})
  assert.ok(await p.isHidden('#downloadReport'))
  await read(p)
  assert.equal(await state(p),'complete')
})
test('YARA-X no navegador · limite externo de tempo mantém a conclusão parcial',async t=>{
  const p=await open(t)
  await p.evaluate(()=>{
    const delay=window.setTimeout.bind(window)
    window.setTimeout=(fn,ms,...args)=>delay(fn,ms===45000?20:ms,...args)
    Worker.prototype.postMessage=()=>{}
  })
  await read(p)
  assert.equal(await state(p),'timeout')
  assert.match(await p.innerText('#yaraDetail'),/limite de tempo/)
})
