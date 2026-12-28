import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {initialPack,pinnedKey} from '../public/assets/rules/initial.js'
import {openCatalog,describeMatch,ownRules,selectCatalog} from '../public/core/catalog.js'
import {deviceLimit,inspectDownload} from '../public/core/download.js'
import {launch,url} from './browser.mjs'

test('Base assinada · total de identificadores exclusivos, procedência e licença',async()=>{
  const catalog=await openCatalog(initialPack,pinnedKey)
  const readme=await readFile(new URL('../public/assets/rules/LICENSE.txt',import.meta.url),'utf8')
  assert.equal(catalog.license.replaceAll('\r\n','\n'),readme.replaceAll('\r\n','\n'))
  assert.ok(catalog.entries.size>=5000)
  assert.equal(catalog.sources.filter(s=>s.channel==='YARA Forge').length,8)
  const identities=new Set(catalog.sources.map(s=>s.origin))
  assert.ok(identities.has('Bartblaze')&&identities.has('ReversingLabs'))
  assert.equal(catalog.entries.size,initialPack.count+ownRules.length)
  const stats={cert:0,rl:0,redact:0}
  for(const [id,entry] of catalog.entries){
    const issue=describeMatch(entry)
    assert.ok(issue.level==='warning'||issue.level==='danger')
    if(entry.category==='redact')stats.redact++
    else{
      assert.ok(identities.has(entry.origin))
      assert.ok(issue.detail.includes(id)&&issue.detail.includes(entry.author))
      if(entry.category==='tool'){
        assert.equal(issue.level,'warning')
        assert.equal(entry.mode,'deep')
      }
      if(entry.origin!=='ReversingLabs')continue
      if(entry.category==='certificate'){
        assert.equal(issue.level,'warning')
        stats.cert++
      }else stats.rl++
    }
  }
  assert.deepEqual(stats,{cert:931,rl:309,redact:16})
  assert.ok(catalog.sourceDate>='2026-12-03')
})
test('Modos cumulativos · seleção real dos blocos, módulos, fontes e base própria',async()=>{
  const full=await openCatalog(initialPack,pinnedKey)
  const all=full.sources.map(s=>s.origin)
  const deep=selectCatalog(full,'deep')
  const advanced=selectCatalog(full,'advanced')
  const essential=selectCatalog(full,'essential')
  assert.equal(deep.entries.size,full.entries.size)
  assert.equal(advanced.entries.size,3600)
  assert.equal(essential.entries.size,1600)
  for(const [smaller,larger] of [[essential,advanced],[advanced,deep]]){
    for(const id of smaller.entries.keys())assert.ok(larger.entries.has(id))
    const declarations=new Set(Array.from(smaller.extra.matchAll(/^rule (\w+)/gm),m=>m[1]))
    assert.equal(declarations.size,smaller.entries.size-ownRules.length)
    for(const entry of smaller.entries.values())if(entry.origin!=='DevnHack')assert.ok(declarations.has(entry.id))
  }
  const only=selectCatalog(full,'deep',[...all,'DevnHack'])
  assert.equal(only.extra,'')
  assert.equal(only.entries.size,ownRules.length)
  assert.deepEqual(only.used,['DevnHack'])
  const filtered=selectCatalog(full,'deep',['Bartblaze'])
  assert.ok(!filtered.used.includes('Bartblaze'))
  assert.equal(deep.entries.size-filtered.entries.size,117)
  assert.throws(()=>selectCatalog(full,'custom'))
  assert.equal(selectCatalog(null,'deep'),undefined)
})
test('Base assinada · rejeita metadados, chave pública e dados alterados',async()=>{
  for(const patch of [{count:1100},{serial:initialPack.serial+1},{issued:'2030-01-01T00:00:00.000Z'},
    {payload:initialPack.payload.slice(0,-100)},{signature:initialPack.signature.slice(0,12)}]){
    await assert.rejects(openCatalog({...initialPack,...patch},pinnedKey))
  }
  await assert.rejects(openCatalog(initialPack,'AA=='))
})
test('Limites de memória · decisão conservadora e recusa antes da leitura',async()=>{
  const mib=1024*1024
  for(const [mobile,memory,size] of [[false,0,256],[false,4,128],[false,2,64],[true,0,64],[true,4,64],[true,8,128]]){
    const limit=deviceLimit({mobile,memory})
    assert.equal(limit/mib,size)
    class Oversized extends Blob {get size(){return limit+1}}
    await assert.rejects(inspectDownload(new Oversized(),{limit}),new RegExp(size+' MiB'))
  }
  class Huge extends Blob {get size(){return 1024*mib+1}}
  await assert.rejects(inspectDownload(new Huge(),{desktop:true}),/1 GiB/)
})
test('Acima do limite web · hash completo, aviso de extensão e nenhum YARA-X parcial',async()=>{
  const block=Buffer.alloc(1024*1024,32)
  const hash=createHash('sha256')
  for(let i=0;i<65;i++)hash.update(block)
  const file=new File(Array(65).fill(new Blob([block])),'recibo.pdf.js')
  file.arrayBuffer=()=>assert.fail('Leitura integral indevida')
  let progress=0
  const report=await inspectDownload(file,{limit:64*1024*1024,desktop:true,
    scanRules:()=>assert.fail('Varredura parcial'),progress:(_,pct)=>{progress=pct}})
  assert.equal(progress,1)
  assert.equal(report.hash,hash.digest('hex'))
  assert.equal(report.yara.state,'large')
  assert.ok(report.findings.some(issue=>issue.title==='Extensão dupla'))
})
test('Central de proteção · busca local, filtro, navegação por teclado e paginação no celular',async t=>{
  const browser=await launch()
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:360,height:770},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  await p.goto(url+'#downloads')
  await p.waitForSelector('#viewRules:enabled')
  await p.context().setOffline(true)
  await p.tap('#viewRules')
  const query=p.getByRole('searchbox')
  await p.getByLabel('Filtrar por fonte').selectOption('ReversingLabs')
  await query.fill('ransomware')
  assert.match(await p.innerText('.rule-totals'),/249/)
  await p.getByRole('button',{name:'Próximas'}).click()
  assert.match(await p.innerText('.rule-totals'),/^9–16/)
  await query.fill('')
  await p.locator('.rule-search select').selectOption('certificate')
  assert.match(await p.innerText('.rule-totals'),/931/)
  assert.ok(await p.evaluate(()=>document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth))
  await p.keyboard.press('Escape')
  await p.waitForSelector('#modal',{state:'hidden'})
  assert.equal(await p.evaluate(()=>document.activeElement.id),'viewRules')
})
