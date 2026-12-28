import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {mkdtempDisposableSync, mkdirSync, readFileSync, readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {createAntivirusAPI} from '../local/api.mjs'
import {scanStream} from '../proximas/cli/antivirus.mjs'
import {launch} from './browser.mjs'

// Teste isolado de ponta a ponta do painel. Nenhuma base oficial ou amostra.
// Para conferir o teto, execute esta suíte com REDACT_TEST_GIB=1 e 3 GiB livres.
const amount = process.env.REDACT_TEST_GIB === '1' ? 1024 : 65
const mib = 1024 * 1024
const scratch = fileURLToPath(new URL('../.local/', import.meta.url))
const mock = [
  'import {createReadStream} from "node:fs"',
  'import {createHash} from "node:crypto"',
  'const copy=process.argv[1], checksum=createHash("sha256")',
  'let size=0',
  'for await(const part of createReadStream(copy)){size+=part.length;checksum.update(part)}',
  'const label=size===1073741824?"1.00 GiB":(size/1048576).toFixed(2)+" MiB"',
  'console.log(copy+": OK")',
  'console.log(copy+" FileHash: "+checksum.digest("hex")+" (sha2-256)")',
  'console.log("----------- SCAN SUMMARY -----------")',
  'console.log("Known viruses: 1")',
  'console.log("Engine version: 1.5.5")',
  'console.log("Scanned directories: 0")',
  'console.log("Scanned files: 1")',
  'console.log("Infected files: 0")',
  'console.log("Data scanned: "+label)',
  'console.log("Data read: "+label+" (ratio 1.00:1)")',
  'console.log("Time: 0.500 sec (0 m 0 s)")',
  'console.log("Start Date: 2026:01:01 00:00:00")',
  'console.log("End Date:   2026:01:01 00:00:01")'
].join('\n')

test('ClamAV simulado · '+amount+' MiB em blocos, Blob em loopback, resumo e limpeza', {timeout:180000}, async t => {
  mkdirSync(scratch,{recursive:true})
  const temp = mkdtempDisposableSync(join(scratch,'teste-transporte-'))
  t.after(()=>temp.remove())
  const staticFiles = new Set(['/ui/clamav.js','/core/large.js','/assets/sha256/noble.js'])
  const calls = [], issues = []
  let api, scanned, launches = 0
  const server = createServer((req,res)=>{
    if(req.url.startsWith('/local/')){
      calls.push(req.method+' '+req.url)
      if(req.headers['content-disposition'] || req.headers.cookie || req.headers.authorization ||
        JSON.stringify(req.headers).includes('ficticio-005')) issues.push('metadados')
      return api(req,res)
    }
    if(req.method==='GET' && req.url==='/'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end('<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">'+
        '<details id="clamSettings"></details>'+
        ['runClam','cancelClam','clamFix','updateClam','refreshClam'].map(id=>'<button id="'+id+'">'+id+'</button>').join('')+
        ['clamNotice','clamStatus','clamPanel','clamProgress','clamMaintenance','clamResult'].map(id=>'<div id="'+id+'"></div>').join(''))
    }
    if(req.method!=='GET'||!staticFiles.has(req.url)){
      issues.push('recurso')
      return res.writeHead(404).end()
    }
    res.writeHead(200,{'Content-Type':'text/javascript'})
    res.end(readFileSync(new URL('../public'+req.url,import.meta.url)))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  const origin='http://127.0.0.1:'+server.address().port
  api=createAntivirusAPI({
    origin, status:()=>({state:'ready',version:'1.5.5',serial:1000,database:'2026-01-01'}),
    update:()=>{issues.push('atualização');throw Error()},
    scan:async(chunks,options)=>{
      scanned=await scanStream(chunks,options,process.execPath,temp.path,(exe,args,params)=>{
        launches++
        assert.equal(options.length,amount*mib)
        assert.equal(params.shell,false)
        assert.ok(args.includes('--max-filesize=1025M'))
        assert.ok(args.includes('--max-scansize=1536M'))
        assert.ok(args.includes('--max-scantime=180000'))
        assert.match(args.at(-1),/input-[a-z0-9-]+\.bin$/)
        return spawn(exe,['--input-type=module','-e',mock,'--',args.at(-1)],params)
      })
      return scanned
    }
  })
  const hash=createHash('sha256')
  const block=Buffer.alloc(mib,65)
  for(let i=0;i<amount;i++)hash.update(block)
  const digest=hash.digest('hex')
  const browser=await launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({serviceWorkers:'block'})
  page.on('pageerror',()=>issues.push('script'))
  page.on('request',req=>{if(new URL(req.url()).origin!==origin)issues.push('rede')})
  await page.goto(origin+'/')
  await page.evaluate(async({amount,digest})=>{
    const {antivirusPanel}=await import('/ui/clamav.js')
    const panel=antivirusPanel(()=>{})
    const block=new Blob([new Uint8Array(1024*1024).fill(65)])
    const file=new File(Array(amount).fill(block),'ficticio-005.bin')
    file.arrayBuffer=()=>{throw Error('leitura integral')}
    panel.attach(file,digest)
  },{amount,digest})
  assert.deepEqual(calls,[])
  assert.match(await page.innerText('#clamNotice'),/1 GiB/)
  await page.click('#runClam')
  await page.locator('#clamResult[data-tone=done],#clamResult[data-tone=warning],#clamResult[data-tone=danger]').waitFor({timeout:160000})
  assert.deepEqual(issues,[])
  assert.deepEqual(calls,['GET /local/antivirus','POST /local/scan'])
  assert.equal(launches,1)
  assert.deepEqual(scanned,{result:'none',cleanupFailed:false,hash:digest})
  assert.deepEqual(readdirSync(temp.path),[])
  assert.equal(await page.getAttribute('#clamResult','data-tone'),'done')
})
