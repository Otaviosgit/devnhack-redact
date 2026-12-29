// Perfil local opcional. Não monta o HTML, não precisa de servidor nem usa
// amostras do dispositivo. Execute a partir da raiz com node tests/perfil.mjs.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {gzipSync} from 'node:zlib'
import {tiff} from './photo-fixture.mjs'
import {launch} from './browser.mjs'
import {mediaFields} from '../public/core/media-fields.js'
import {documentFields} from '../public/core/document-fields.js'
import {messageFields} from '../public/core/message-fields.js'
import {decodeQr} from '../public/assets/qr/decoder.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const peakOnly=process.argv.includes('--pico')
const runs=peakOnly?1:5
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:128*1024**2})
const base=git('rev-parse','HEAD').toString().trim()
const head=git('show',base+':Redact.html')
const current=readFileSync(join(root,'Redact.html'))
const versions=[['HEAD',head],['atual',current]]
const desktop={viewport:{width:1440,height:900},deviceScaleFactor:1,isMobile:false,hasTouch:false}
const mobile={viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true}
const samples=new Map()
const record=(key,values)=>{
  if(!samples.has(key))samples.set(key,[])
  for(const value of Object.values(values))assert.ok(Number.isFinite(value))
  samples.get(key).push(values)
}
function summary(rows){
  assert.equal(rows.length,runs)
  return Object.fromEntries(Object.keys(rows[0]).map(key=>{
    const sorted=rows.map(r=>r[key]).sort((a,b)=>a-b)
    const round=x=>+x.toFixed(3)
    return [key,[sorted[Math.floor(runs/2)],sorted[0],sorted.at(-1)].map(round)]
  }))
}

// Bloquear qualquer acesso fora do HTML ensaiado, inclusive em caso de erro.
async function inPage(browser,device,job,uri){
  const context=await browser.newContext({...device,locale:'pt-BR',offline:true,serviceWorkers:'block',reducedMotion:'reduce'})
  const events=[]
  function allowed(raw){
    const url=new URL(raw)
    return ['blob:','data:'].includes(url.protocol)||raw===uri
  }
  context.on('request',r=>{if(!allowed(r.url()))events.push('requisição externa')})
  try{
    await context.route('**/*',route=>allowed(route.request().url())?route.continue():route.abort())
    await context.routeWebSocket('**/*',socket=>{events.push('WebSocket');socket.close()})
    const page=await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror',err=>events.push(err.name))
    page.on('popup',()=>events.push('outra janela'))
    const cdp=await context.newCDPSession(page)
    const heap=async(gc=false)=>{
      if(gc)await cdp.send('HeapProfiler.collectGarbage')
      const {usedSize,backingStorageSize}=await cdp.send('Runtime.getHeapUsage')
      return {js:usedSize,backing:backingStorageSize}
    }
    await job(page,heap)
  }finally{
    await context.close()
    assert.deepEqual(events,[])
  }
}

async function peak(browser,device,label,uri){
  await inPage(browser,device,async(page,heap)=>{
    let running=true,js=0,backing=0,n=0
    const observe=async()=>{
      while(running){
        const sample=await heap()
        n++
        js=Math.max(js,sample.js)
        backing=Math.max(backing,sample.backing)
        await new Promise(resolve=>setTimeout(resolve,20))
      }
    }
    const task=observe()
    try{
      await page.goto(uri+'#downloads')
      await page.click('#photoDemo')
      await page.waitForSelector('#editPhoto',{timeout:65000})
      assert.match(await page.innerText('#shareAdvice'),/coordenadas GPS/)
      assert.equal(await page.getAttribute('#yaraResult','data-state'),'complete')
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    }finally{running=false;await task}
    record(label,{samples:n,peakJsMiB:js/1048576,peakBackingMiB:backing/1048576})
  },uri)
}

async function opening(browser,device,label,uri){
  await inPage(browser,device,async(page,heap)=>{
    await page.addInitScript(()=>{
      document.addEventListener('DOMContentLoaded',async()=>{
        await document.fonts.ready
        const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        for(;;){
          const sheet=document.getElementById('sheet')
          if(sheet?.getBoundingClientRect().width>0&&document.querySelector('#metaTotal')?.textContent==='2'&&
            document.querySelector('#ocr:enabled'))break
          await frame()
        }
        await document.fonts.ready
        await frame()
        await frame()
        window.__redactProfileReady=performance.now()
      },{once:true})
    })
    const blank=await heap(true)
    await page.goto(uri)
    await page.waitForFunction(()=>window.__redactProfileReady>0)
    const ready=await heap()
    const ms=await page.evaluate(()=>window.__redactProfileReady)
    const retained=await heap(true)
    record(label,{ms,blankMiB:blank.js/2**20,readyMiB:ready.js/2**20,retainedMiB:retained.js/2**20,
      backingMiB:retained.backing/2**20})
    // A prova funcional vem depois da coleta para não misturar os tempos.
    await page.locator('[data-mode=downloads]').click()
    await page.locator('#pickDownload').waitFor({state:'visible'})
  },uri)
}

// Fixture QR sintética do teste de mensagens, sem abrir ou resolver o destino.
function frame(){
  const rows=[
    '111111100100101111111','100000100111001000001','101110101100101011101',
    '101110100100001011101','101110100011001011101','100000100000001000001',
    '111111101010101111111','000000001100100000000','111011111110111000100',
    '011100011010101110001','011010100101110010111','100100000100000010010',
    '011101100001110101000','000000001111110110011','111111101011111010111',
    '100000101101000110001','101110101111110001010','101110100100110011010',
    '101110101101100010101','100000101001110010010','111111101101000011011'
  ]
  const width=174,height=174,data=new Uint8ClampedArray(width*height*4).fill(255)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const pos=(y*width+x)*4
    if(rows[Math.floor(y/6)-4]?.[Math.floor(x/6)-4]==='1')data.fill(0,pos,pos+3)
  }
  return {data,width,height}
}

const cases=[
  ['media.TIFF',mediaFields,'tiff','media.gps'],
  ['document.PDF',documentFields,'pdf','pdf.author'],
  ['message.EML',messageFields,'eml','eml.host'],
  ['message.QR',messageFields,'png','qr.host']
]
async function standalone(browser,[label,reader,ext,field]){
  await inPage(browser,desktop,async(page,heap)=>{
    // Contexto isolado. As funções são as mesmas que o worker incorpora por toString.
    const code='globalThis.readFixture='+reader.toString()+';\n'+
      (ext==='png'?'globalThis.decode='+decodeQr.toString()+';\n globalThis.pixels=('+frame.toString()+')()':'')
    await page.addScriptTag({content:code})
    const inputBytes=await page.evaluate(({ext,photo,field})=>{
      const enc=new TextEncoder()
      let bytes
      if(ext==='tiff')bytes=Uint8Array.from(photo)
      if(ext==='pdf'){
        bytes=new Uint8Array(4*1024*1024).fill(32)
        bytes.set(enc.encode('%PDF-1.7\n2 0 obj\n<< /Author (Pessoa Ficticia) /CreationDate (D:20261229) >>\nendobj\n'))
        const end=enc.encode('\ntrailer\n<< /Size 3 /Root 1 0 R /Info 2 0 R >>\nstartxref\n10\n%%EOF\n')
        bytes.set(end,bytes.length-end.length)
      }
      if(ext==='eml'){
        const mail='From: Pessoa <pessoa@origem.test>\r\nTo: destino@exemplo.test\r\nSubject: Exemplo\r\n'+
          'Date: ficticia\r\nContent-Type: text/plain\r\n\r\nhttps://exemplo.test/\r\n'
        bytes=enc.encode(mail.padEnd(128*1024,' '))
      }
      if(ext==='png')bytes=Uint8Array.of(137,80,78,71,13,10,26,10)
      const args=[bytes,bytes.length,ext,new Uint8Array(),globalThis.pixels,globalThis.decode]
      globalThis.measure=async n=>{
        const begin=performance.now()
        for(let i=0;i<n;i++)globalThis.result=await globalThis.readFixture(...args)
        const ms=(performance.now()-begin)/n
        if(!globalThis.result?.fields.some(f=>f.code===field&&f.state==='found'))throw Error('Fixture incompatível')
        return ms
      }
      return bytes.length+(globalThis.pixels?.data.byteLength||0)
    },{ext,field,photo:ext==='tiff'?[...tiff()]:[]})
    const prepared=await heap(true)
    const coldMs=await page.evaluate(()=>globalThis.measure(1))
    const after=await heap()
    const retained=await heap(true)
    const repeatMs=await page.evaluate(()=>globalThis.measure(10))
    record(label,{inputBytes,coldMs,repeatMs,preparedKiB:prepared.js/1024,afterKiB:after.js/1024,
      deltaKiB:(after.js-prepared.js)/1024,retainedDeltaKiB:(retained.js-prepared.js)/1024,
      backingDeltaKiB:(after.backing-prepared.backing)/1024})
  })
}

const dir=join(root,'.local')
mkdirSync(dir,{recursive:true})
const tmp=mkdtempSync(join(dir,'perfil-'))
const paths=[]
let browser
try{
  const files={}
  for(const [version,bytes] of versions){
    const path=join(tmp,version+'.html')
    writeFileSync(path,bytes,{flag:'wx'})
    paths.push(path)
    files[version]={bytes:bytes.length,gzip:gzipSync(bytes,{level:9}).length,
      sha256:createHash('sha256').update(bytes).digest('hex').slice(0,16)}
  }
  browser=await launch()
  for(let round=0;round<runs;round++){
    for(const [kind,device] of [['desktop',desktop],['mobile',mobile]]){
      for(const index of round%2?[1,0]:[0,1]){
        await (peakOnly?peak:opening)(browser,device,kind+'.'+versions[index][0],pathToFileURL(paths[index]).href)
      }
    }
    if(!peakOnly)for(const item of cases)await standalone(browser,item)
  }
  const info={base,node:process.version,platform:process.platform,arch:process.arch,chromium:browser.version(),
    runs,files,currentUnchanged:readFileSync(join(root,'Redact.html')).equals(current),
    columns:['mediana','mínimo','máximo'],results:Object.fromEntries([...samples].map(([k,rows])=>[k,summary(rows)]))}
  console.log(JSON.stringify(info,null,2))
}finally{
  await browser?.close()
  for(const path of paths)unlinkSync(path)
  rmdirSync(tmp)
}
