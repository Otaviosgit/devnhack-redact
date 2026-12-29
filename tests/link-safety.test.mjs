import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {launch,url} from './browser.mjs'
import {channelPaths,firstCheck} from './channel-state.mjs'
import {disposable,signChannel} from '../links/sign.mjs'
import {inspectLink} from '../public/core/link-review.js'
import {assessLink,explainLocally} from '../public/core/assessment.js'
import {compileList,linkFeeds} from '../public/core/link-feeds.js'
import {linkRoot,linkBundle} from '../public/core/link-channel.js'
import {linkSeed} from '../public/assets/links/seed.js'
import {manifestURL,packageURL} from '../public/core/channel.js'

const hour=3600000
const name='alerta-sintetico-46023.com.br'
const secret='amostra-confidencial-78409'
const marker='https://'+name+'/conta?token='+secret
const epoch=Math.max(...linkSeed.map(s=>s.at))+1000
const four=['live','content','phishunt','bcb']
const initial=['manifest',...four]
const endpoints=new Map(initial.map(id=>[linkRoot+id+'.json',id]))
const active='Ameaça conhecida',empty='Nenhum indício identificado',unknown='Análise inconclusiva'
test('As cinco leituras de links não dependem do antivírus e separam abertura de privacidade',()=>{
  const complete={complete:true,eligible:true,sources:linkFeeds.map(f=>({...f,at:epoch,count:500,state:'miss'}))}
  const hit={...complete,hit:true,sources:complete.sources.map((s,i)=>i<2?{...s,state:'hit'}:s)}
  for(const [address,reputation,expected] of [
    [marker,hit,active],['https://pix-premiado.ensaio.test/pagar',null,'Fortes indícios de golpe'],
    ['http://'+name,complete,'Endereço suspeito'],[marker,complete,empty],
    ['https://'+name,{...complete,complete:false},unknown]
  ]){
    const record={...inspectLink(address),reputation}
    const decision=assessLink(record)
    assert.equal(decision.rating,expected)
    assert.doesNotMatch(JSON.stringify(decision)+explainLocally(record,decision),/amostra-confidencial|alerta-sintetico|https?:|ClamAV|YARA/)
    if(address===marker)assert.equal(decision.sensitive,true)
    if(reputation===hit){
      assert.equal(decision.issues.filter(i=>i.level==='danger').length,1)
      assert.equal(decision.checks.filter(c=>c.includes('servidor sinalizado')).length,2)
    }
  }
})

// Somente dados sintéticos. A rota intercepta inclusive as requisições do worker.
const bank='bancoficticio.com.br'
const suspicious='aviso-ficticio-85332.com.br'
function corpus(id){
  const names=Array.from({length:Math.floor(linkSeed.find(s=>s.id===id).count*.7)},(_,i)=>'ensaio-'+i+'.exemplo.com.br')
  if(id==='bcb')return JSON.stringify({value:[bank,...names].map(DOMINIO=>({DOMINIO,TIPO_DE_DOMINIO:'Dominio próprio'}))})
  if(id==='phishunt')return [suspicious,...names].map(host=>'https://'+host+'/conteudo?chave=ficticia').join('\n')
  return [name,...names].join('\n')
}
let fixture
function syntheticEntries(){
  fixture??=Promise.all(linkFeeds.map(async source=>({
    ...await compileList(source,corpus(source.id),{now:epoch}),serial:1
  })))
  return fixture
}
function pin(text,key){
  const patched=text.replace(/const linkPublicKey=(?:'[^']*'|"[^"]*")/,'const linkPublicKey='+JSON.stringify(key))
  assert.ok(patched.includes(key),'A montagem deveria incluir a chave pública descartável')
  return patched
}
function pinnedPortable(t,key,strict){
  const source=new URL(strict?'../Redact.html':'../Redact-Atualizavel.html',import.meta.url)
  const html=pin(readFileSync(source,'utf8').replaceAll('\r\n','\n'),key)
  const script=html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1]
  assert.ok(script&&html.includes("script-src 'sha256-"))
  const hash=createHash('sha256').update(script).digest('base64')
  const local=fileURLToPath(new URL('../.local',import.meta.url))
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  const temp=mkdtempDisposableSync(join(local,'links-'))
  assert.equal(dirname(realpathSync(temp.path)),local)
  t.after(()=>temp.remove())
  const file=join(temp.path,'Redact.html')
  writeFileSync(file,html.replace(/script-src 'sha256-[\w+/=]+'/, "script-src 'sha256-"+hash+"'"),{flag:'wx'})
  return pathToFileURL(file).href
}
async function setup(t,portable){
  const {publicKey,privateKey}=disposable()
  const entries=await syntheticEntries()
  let now=epoch,release=await signChannel({entries,privateKey,now})
  const strict=portable==='strict'
  const file=portable&&pinnedPortable(t,publicKey,strict)
  const trust=pin(readFileSync(new URL('../public/core/link-trust.js',import.meta.url),'utf8'),publicKey)
  const browser=await launch()
  const ctx=await browser.newContext({locale:'pt-BR',reducedMotion:'reduce',viewport:{width:320,height:720},offline:strict})
  const p=await ctx.newPage()
  const calls=[],unexpected=[],errors=[]
  // Canal de arquivos separado do canal de links. Só responda após a
  // escolha explícita e só ao pacote indicado por uma edição mais recente.
  const rules=[]
  let invalid=false,delay=false,unblock,damage
  const gate=new Promise(resolve=>{unblock=resolve})
  t.after(async()=>{
    unblock()
    await browser.close()
    assert.deepEqual(unexpected,[])
    assert.deepEqual(errors,[])
  })
  p.on('pageerror',e=>errors.push(e.name))
  p.setDefaultTimeout(45000)
  await ctx.addCookies([{name:'ficticio',value:'privado',url:linkRoot,secure:true,sameSite:'None'}])
  await ctx.addInitScript(base=>{
    window.basis=base
    Date.now=()=>window.basis
  },epoch)
  await ctx.route('**/*',async route=>{
    const req=route.request()
    if(!portable&&req.url()===url+'core/link-trust.js'&&req.method()==='GET')
      return route.fulfill({contentType:'text/javascript',body:trust})
    if((portable?req.url()===file:req.url().startsWith(url))&&req.method()==='GET')return route.continue()
    const headers=await req.allHeaders()
    const source=endpoints.get(req.url())
    const allowed=source||portable&&req.url()===rules[0]
    if(strict||!allowed||!!req.serviceWorker()===!!portable||req.method()!=='GET'||req.postDataBuffer()||
      headers.cookie||headers.authorization||headers.referer||
      [secret,name,bank,suspicious].some(value=>JSON.stringify(headers).includes(value))){
      unexpected.push('Comunicação não prevista')
      return route.abort()
    }
    const answer={headers:{'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'}}
    if(!source){
      const path=rules.shift()===manifestURL?'manifest.json':'regras.json'
      return route.fulfill({...answer,contentType:'application/json',
        body:readFileSync(new URL('../canal/'+path,import.meta.url))})
    }
    calls.push(source)
    if(delay)await gate
    const body=invalid&&source==='manifest'
      ?JSON.stringify({...release.manifest,signature:release.packets[0].signature})
      :source===damage?JSON.stringify({data:'YQ=='}):release.files[source+'.json']
    return route.fulfill({...answer,contentType:'text/plain',body})
  })
  await p.goto((portable?file:url)+'#downloads')
  if(!portable){
    // A resposta pode estar chegando ao cache enquanto o worker assume a página.
    // Conferir o estado persistido só depois de a aplicação terminar a operação.
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller&&
      document.getElementById('refreshRules').getAttribute('aria-busy')==='false'&&
      document.getElementById('lastCheck').textContent!=='—')
    await firstCheck(p,url)
  }
  await p.click('#byLink')
  const rail=p.locator('#linkLists')
  const options=rail.locator('.feed-actions button')
  const success=()=>p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('com sucesso'))
  const rating=()=>p.textContent('#linkRating')
  async function paste(text){
    if(await p.isVisible('#downloadReport'))await p.click('#forgetResult')
    await p.locator('#candidateLink').evaluate((input,value)=>{
      input.value=value
      input.dispatchEvent(new InputEvent('input',{inputType:'insertFromPaste',bubbles:true}))
    },text)
    await p.waitForSelector('#linkRating')
    assert.equal(await p.inputValue('#candidateLink'),'')
    assert.equal(await p.locator('#downloadReport a').count(),0)
  }
  async function advance(hours,renewFixture=false,omit=null){
    now+=hours*hour
    if(renewFixture){
      // Uma nova coleta assinada pode confirmar os mesmos bytes do índice.
      const previous=release.packets
      const updated=entries.flatMap((entry,i)=>entry.id!==omit&&now-previous[i].at>=linkFeeds[i].interval
        ?[{...entry,at:now,serial:previous[i].serial+1}]:[])
      release=await signChannel({previous,entries:updated,privateKey,now})
    }
    await p.evaluate(ms=>{
      window.basis+=ms
      document.dispatchEvent(new Event('visibilitychange'))
    },hours*hour)
  }
  return {p,ctx,calls,rules,options,rail,success,rating,paste,advance,bundle:()=>linkBundle(release.packets),
    async rotate(){
      const older=release
      const source=linkFeeds.find(f=>f.id==='phishunt')
      const changed=corpus(source.id).replace(suspicious,'novo-ficticio-53811.com.br')
      const next=await compileList(source,changed,{now:now+1})
      release=await signChannel({previous:older.packets,entries:[{...next,serial:2}],privateKey,now:now+1})
      return ()=>{release=older}
    },
    damage(id){damage=id},
    invalid(){invalid=true},delay(){delay=true},unblock}
}

test('Web · atualização consentida, cache, comparação privada, prazos de 6/12/24 h e expiração', {timeout:150000},async t=>{
  const {p,calls,options,rail,success,rating,paste,advance,invalid}=await setup(t,false)
  await paste(marker)
  assert.equal(await rating(),empty)
  assert.equal(await p.evaluate(async()=> (await indexedDB.databases()).some(x=>x.name.startsWith('redact-link'))),false)
  assert.deepEqual(calls,[])
  await rail.locator('.feed-privacy summary').press('Enter')
  await options.first().click()
  await success()
  assert.deepEqual(calls,initial)
  assert.equal(await rating(),active)
  assert.equal(await p.textContent('#verdict'),'Não abra agora')
  assert.doesNotMatch(await p.textContent('body'),new RegExp(secret))
  await paste('https://sub.'+name+'/')
  assert.equal(await rating(),empty)
  await paste(marker)
  assert.equal(await rating(),active)
  assert.deepEqual(calls,initial)
  assert.equal(await p.evaluate(()=>document.querySelector('#downloads').scrollWidth<=innerWidth),true)
  await p.reload()
  await p.click('#byLink')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('ativa'))
  await paste(marker)
  assert.equal(await rating(),active)
  await advance(5)
  assert.deepEqual(calls,initial)
  const expected=[...initial]
  for(const hours of [2,6,13]){
    await advance(hours,true)
    await success()
    expected.push('manifest')
    assert.deepEqual(calls,expected)
  }
  invalid()
  await rail.locator('.feed-privacy summary').click()
  await options.last().click()
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('recusada'))
  assert.equal(await rating(),active)
  await options.first().click()
  await advance(49)
  assert.equal(await rating(),unknown)
  assert.match(await rail.textContent(),/Fora do prazo/)
  assert.deepEqual(calls,[...expected,'manifest'])
  assert.equal(await p.evaluate(text=>JSON.stringify(localStorage).includes(text),secret),false)
})

test('Web · offline estrito interrompe a coleta e a análise continua sem rede', {timeout:90000},async t=>{
  const {p,calls,rail,options,delay,unblock,advance,paste,rating}=await setup(t,false)
  delay()
  await rail.locator('.feed-privacy summary').click()
  const requested=p.context().waitForEvent('request',r=>r.url()===linkRoot+'manifest.json')
  await options.first().click()
  await requested
  await p.click('#settings')
  await p.click('#preference2')
  await p.click('.preference-choices button:first-child')
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('interrompida'))
  unblock()
  await advance(52)
  await paste('https://pix-gratis.ensaio.test/cpf')
  assert.equal(await rating(),'Fortes indícios de golpe')
  assert.match(await rail.textContent(),/Offline estrito/)
  assert.deepEqual(calls,['manifest'])
})

test('Portátil atualizável · CSP, offline de início, consentimento próprio e cópia sem rede', {timeout:145000},async t=>{
  execFileSync(process.execPath,['portable.mjs','--links','--check'])
  const {p,ctx,calls,rules,options,rail,success,paste,rating}=await setup(t,true)
  await rail.locator('.feed-privacy summary').click()
  assert.equal(await options.first().isDisabled(),true)
  assert.deepEqual(calls,[])
  await p.click('#settings')
  await p.click('#preference2')
  rules.push(manifestURL)
  if(channelPaths.length===2)rules.push(packageURL)
  await p.click('.preference-choices button:last-child')
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>document.getElementById('refreshRules').getAttribute('aria-busy')==='false'&&
    document.getElementById('lastCheck').textContent!=='—',null,{timeout:75000})
  assert.deepEqual(rules,[])
  await p.waitForFunction(()=>!document.querySelector('#linkLists .feed-actions button').disabled)
  assert.deepEqual(calls,[])
  await options.first().click()
  await success()
  await paste(marker)
  assert.equal(await rating(),active)
  await options.first().click()
  await ctx.setOffline(true)
  await p.reload()
  await p.click('#byLink')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('pausadas'))
  await paste(marker)
  assert.equal(await rating(),active)
  assert.deepEqual(calls,initial)
})

test('Portátil offline · recusa adulteração, importa e exporta o pacote assinado e reabre sem rede', {timeout:120000},async t=>{
  const {p,calls,rail,bundle,success,paste,rating}=await setup(t,'strict')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-use')?.disabled===false)
  await paste(marker)
  assert.equal(await rating(),empty)
  const section=rail.locator('.feed-bundle')
  await section.locator('summary').click()
  const input=section.locator('input[type="file"]')
  const load=data=>input.setInputFiles({name:'bases.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
  const signed=bundle()
  const corrupt=structuredClone(signed)
  // Altere a última base para confirmar que as anteriores não entram parcialmente.
  const last=corrupt.packets.at(-1)
  last.data=(last.data.startsWith('A')?'B':'A')+last.data.slice(1)
  await load(corrupt)
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('recusada'))
  assert.equal(await rating(),empty)
  await load(signed)
  await success()
  assert.equal(await rating(),active)
  const [saved]=await Promise.all([p.waitForEvent('download'),section.getByRole('button',{name:'Exportar pacote'}).click()])
  const text=readFileSync(await saved.path(),'utf8')
  assert.doesNotMatch(text,/amostra-confidencial|alerta-sintetico|aviso-ficticio|chave=ficticia/)
  const exported=JSON.parse(text)
  assert.equal(exported.format,signed.format)
  assert.deepEqual(exported.packets.map(item=>item.id),four)
  const checksum=data=>createHash('sha256').update(data).digest('hex')
  const compact=({data,...rest})=>({...rest,data:checksum(data)})
  assert.deepEqual(exported.packets.map(compact),signed.packets.map(compact))
  assert.deepEqual(Object.keys(exported).sort(),['format','packets'])
  await p.reload()
  await p.click('#byLink')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-use')?.disabled===false)
  await paste(marker)
  assert.equal(await rating(),active)
  assert.deepEqual(calls,[])
  assert.equal(await p.evaluate(text=>JSON.stringify(localStorage).includes(text),secret),false)
})

test('Central · seleção individual, consentimento antigo, exportação aberta e nenhum envio do caso', {timeout:125000},async t=>{
  const {p,calls,rail,options,success,paste,rating}=await setup(t,false)
  const key='redact-links-v1:redact-rules-policy:/'
  await p.evaluate(key=>localStorage.setItem(key,'auto'),key)
  await p.reload()
  await p.click('#byLink')
  await p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('autorize novamente'))
  assert.deepEqual(calls,[])
  assert.equal(await rail.locator('details.feed-row').count(),4)
  const select=id=>rail.locator('[data-source="'+id+'"]')
  for(const id of ['live','content']){
    const row=select(id)
    await row.locator('summary').press('Enter')
    await row.locator('.feed-use').click()
    assert.equal(await row.locator('.feed-use').getAttribute('aria-pressed'),'false')
  }
  await rail.locator('.feed-privacy summary').click()
  await options.first().click()
  await success()
  assert.deepEqual(calls,['manifest','phishunt','bcb'])
  await paste('https://'+suspicious+'/outra-pagina?token='+secret)
  assert.equal(await rating(),'Endereço suspeito')
  assert.match(await p.textContent('#nextStep'),/Phishunt/)
  assert.doesNotMatch(await p.textContent('#downloadReport'),/conteudo|amostra-confidencial|ficticia/)
  await paste('https://'+bank+'/')
  assert.equal(await rating(),unknown)
  assert.match(await p.textContent('#bankReference'),/Domínio no cadastro/)
  await paste('https://portal.'+bank+'/arquivo.pdf.exe')
  assert.match(await p.textContent('#bankReference'),/subdomínio/)
  assert.equal(await rating(),'Fortes indícios de golpe')
  await paste('https://banc0ficticio.ensaio.com.br/acesso?token='+secret)
  assert.match(await p.textContent('#bankReference'),/bancoficticio\.com\.br/)
  assert.match(await p.textContent('#alerts'),/imitação bancária/)
  assert.equal(await p.locator('#downloadReport a').count(),0)
  await p.click('#settings')
  await p.click('#preference1')
  const block=p.locator('#preferencePanel [data-source="bcb"]')
  await block.locator('summary').click()
  const [saved]=await Promise.all([p.waitForEvent('download'),block.getByRole('button',{name:'Salvar base em JSON'}).click()])
  const data=readFileSync(await saved.path(),'utf8')
  assert.doesNotMatch(data,/amostra-confidencial|banc0ficticio|aviso-ficticio|CNPJ/i)
  const exported=JSON.parse(data)
  assert.equal(exported.dominios.includes(bank),true)
  assert.match(exported.licenca,/odbl/)
  await block.locator('.feed-use').click()
  await p.keyboard.press('Escape')
  assert.equal(await p.textContent('#bankReference'),'')
  assert.doesNotMatch(await p.textContent('#alerts'),/imitação bancária/)
  await select('live').locator('.feed-use').click()
  assert.match(await rail.textContent(),/Reative/)
  assert.deepEqual(calls,['manifest','phishunt','bcb'])
  await p.click('#forgetResult')
  await p.click('#transitDemo')
  assert.match(await p.textContent('#easyText'),/Detran/)
  assert.equal(await p.evaluate(()=>document.querySelector('#downloads').scrollWidth<=innerWidth),true)
  assert.deepEqual(calls,['manifest','phishunt','bcb'])
})

test('Web · baixa só o conteúdo que mudou, recusa inconsistência e bloqueia manifesto antigo assinado', {timeout:80000},async t=>{
  const {p,calls,options,rail,success,paste,rating,rotate,damage}=await setup(t,false)
  await rail.locator('.feed-privacy summary').click()
  await options.first().click()
  await success()
  await paste('https://'+suspicious+'/teste')
  assert.equal(await rating(),'Endereço suspeito')
  const replay=await rotate()
  const rejected=()=>p.waitForFunction(()=>document.querySelector('#linkLists .feed-note').textContent.includes('recusada'))
  damage('phishunt')
  await options.last().click()
  await rejected()
  assert.equal(await rating(),'Endereço suspeito')
  damage(null)
  await options.last().click()
  await success()
  assert.equal(await rating(),empty)
  const proof=rail.locator('[data-source="phishunt"] .feed-origin')
  assert.match(await proof.textContent(),/edição 2 .*reserva 1/)
  replay()
  await options.last().click()
  await rejected()
  assert.equal(await rating(),empty)
  assert.match(await proof.textContent(),/edição 2/)
  assert.deepEqual(calls,[...initial,'manifest','phishunt','manifest','phishunt','manifest'])
})
test('Coleta parcial assinada · Phishunt vence sem herdar frescor das demais fontes e volta após nova coleta', {timeout:90000},async t=>{
  const {p,options,rail,success,paste,advance,bundle,calls}=await setup(t,false)
  await rail.locator('.feed-privacy summary').click()
  await options.first().click()
  await success()
  await paste('https://'+suspicious+'/restrito')
  const source=()=>bundle().packets.find(e=>e.id==='phishunt')
  const first=source()
  assert.match(await p.textContent('#alerts'),/Phishunt/)
  await advance(13,true,'phishunt')
  await p.waitForFunction(()=>document.querySelector('.feed-note').textContent.includes('parcial'))
  assert.deepEqual(source(),first)
  assert.match(await rail.locator('[data-source=phishunt]').textContent(),/já venceu/)
  assert.match(await p.textContent('#scopeLabel'),/3 de 4/)
  assert.match(await p.textContent('#scopeLimit'),/Suspeitas recentes fora do prazo/)
  assert.doesNotMatch(await p.textContent('#alerts'),/Phishunt/)
  await advance(2,true)
  await success()
  assert.equal(source().serial,first.serial+1)
  assert.equal(source().at,first.at+15*hour)
  assert.match(await p.textContent('#scopeLabel'),/4 de 4/)
  assert.match(await p.textContent('#alerts'),/Phishunt/)
  assert.deepEqual(calls,[...initial,'manifest','manifest'])
})
