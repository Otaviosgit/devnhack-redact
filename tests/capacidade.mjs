// Testes adicionais em perfil descartável. --clamav usa o motor nativo real
// de loopback já configurado, sem atualização das bases. Reserve 3 GiB livres.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readdirSync} from 'node:fs'
import {launch,url} from './browser.mjs'

const desktop=process.argv.includes('--clamav')
const mib=1024*1024
const browser=await launch()
const temps=()=>readdirSync(new URL('../.local/temporarios/',import.meta.url)).filter(n=>n.startsWith('redact-av-')).sort()
const before=desktop?temps():[]
try{
  const ctx=await browser.newContext({serviceWorkers:'block',locale:'pt-BR',reducedMotion:'reduce'})
  let loaded=false
  const calls=[],errors=[]
  const page=await ctx.newPage()
  page.setDefaultTimeout(90000)
  // O buffer de inspeção do Chromium pode descartar a resposta quando o
  // pedido excede centenas de MiB. Confira uma cópia da resposta no perfil
  // efêmero, sem registrar nem ler o corpo enviado.
  if(desktop)await page.addInitScript(()=>{
    const localFetch=window.fetch.bind(window)
    window.fetch=async(...args)=>{
      const res=await localFetch(...args)
      if(new URL(res.url).pathname==='/local/scan')window.scanReply=await res.clone().json()
      return res
    }
  })
  page.on('pageerror',()=>errors.push('erro de página'))
  ctx.on('request',r=>{
    const u=new URL(r.url())
    if(u.protocol==='blob:'&&u.origin===new URL(url).origin)return
    if(u.origin!==new URL(url).origin||u.search)errors.push('destino inesperado')
    if(loaded||u.pathname.startsWith('/local/'))calls.push(r.method()+' '+u.pathname)
  })
  await page.goto(url+'#downloads')
  await page.waitForSelector('#viewRules:enabled')
  await page.evaluate(()=>document.fonts.ready.then(()=>true))
  loaded=true
  if(!desktop)await ctx.setOffline(true)
  for(const size of desktop?[1024]:[128,256]){
    const marker='% /OpenAction /JavaScript\n%%EOF\n'
    const hash=createHash('sha256')
    const chunk=Buffer.alloc(mib,32)
    for(let i=0;i<size;i++){
      if(!desktop&&i===0)chunk.write('%PDF-1.5\n')
      if(!desktop&&i===size-1)chunk.write(marker,mib-marker.length)
      hash.update(chunk)
      chunk.fill(32)
    }
    const expected=hash.digest('hex')
    const start=Date.now()
    await page.evaluate(({size,marker,desktop})=>{
      const block=new Uint8Array(1024*1024).fill(32)
      const piece=new Blob([block])
      const pieces=Array(size).fill(piece)
      if(!desktop){
        const first=block.slice()
        first.set(new TextEncoder().encode('%PDF-1.5\n'))
        pieces[0]=first
        const last=block.slice()
        last.set(new TextEncoder().encode(marker),last.length-marker.length)
        pieces[size-1]=last
      }
      const file=new File(pieces,desktop?'ensaio-inerte.txt':'estrutura-sintetica.pdf')
      const dt=new DataTransfer()
      dt.items.add(file)
      const input=document.getElementById('candidate')
      input.files=dt.files
      input.dispatchEvent(new Event('change'))
    },{size,marker,desktop})
    await page.waitForSelector('#digest')
    assert.equal(await page.innerText('#digest'),expected)
    assert.deepEqual(calls,[])
    if(!desktop){
      assert.equal(await page.getAttribute('#yaraResult','data-state'),'complete')
      assert.match(await page.innerText('#alerts'),/script no PDF · YARA-X/)
      const count=Number((await page.innerText('#activeCount')).replaceAll('.',''))
      assert.ok(count>=1600)
      assert.ok((await page.innerText('#yaraSummary')).includes(count.toLocaleString('pt-BR')))
      console.log(size+' MiB · SHA-256 integral e marcador na última página · '+count+' regras · '+(Date.now()-start)+' ms')
    }else{
      assert.equal(await page.getAttribute('#yaraResult','data-state'),'large')
      assert.match(await page.innerText('#verdict'),/inconclusivo/i)
      const scan=page.waitForResponse(r=>r.url()===url+'local/scan',{timeout:310000})
      await page.click('#runClam')
      const res=await scan
      await page.waitForFunction(()=>!!window.scanReply)
      const answer=await page.evaluate(()=>window.scanReply)
      console.log('1 GiB · resultado do ClamAV real',res.status(),answer.result,'·',Date.now()-start,'ms')
      assert.equal(answer.hash,expected)
      assert.equal(answer.cleanupFailed,false)
      assert.deepEqual(temps(),before)
      assert.equal(answer.result,'none')
      await page.waitForSelector('#clamResult[data-tone=done]')
      assert.deepEqual(calls,['GET /local/antivirus','POST /local/scan'])
    }
    assert.deepEqual(errors,[])
    await page.click('#forgetResult')
  }
}finally{await browser.close()}
