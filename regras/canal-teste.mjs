// Só dados públicos, diretório efêmero do projeto e chaves descartáveis.
// Nenhum push, login, segredo do ambiente ou coleta de rede.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {generateKeyPairSync} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdirSync,mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {initialPack,pinnedKey} from '../public/assets/rules/initial.js'
import {verifyHeader} from '../public/core/catalog.js'
import {publicText,makePack} from './atualizar.mjs'
import {readChannel,prepareCandidate,publishData} from './canal.mjs'
import {checkVersion,proposal,signProposal,testSigner,unsigned,verifyManifest} from './canal-assinar.mjs'

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const dir=join(root,'.local')
mkdirSync(dir,{recursive:true})
assert.equal(realpathSync(dir),dir)
const sample=()=>JSON.parse(gunzipSync(Buffer.from(initialPack.payload,'base64')))
const pair=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey

test('Edição pública legada, manifesto íntegro e versão simples vinculada à assinatura',async()=>{
  const {header,active}=await readChannel()
  assert.equal(active.pack.sha256,header.sha256)
  assert.equal(header.payload,undefined)
  await assert.rejects(verifyManifest({...header,script:'x'}))
  await assert.rejects(verifyHeader({...header,appVersion:'0.7.99'},pinnedKey))
  assert.equal(checkVersion(undefined,'0.7.0'),false)
  assert.equal(checkVersion('0.9.4','0.10.0'),true)
  assert.throws(()=>checkVersion('0.9.1','0.9.0'))
  assert.throws(()=>checkVersion('0.9.1','https://example.test'))
})
test('Recusa de reenvio, hora divergente, campos livres, assinatura alheia e queda de contagem',async()=>{
  const previous=unsigned(initialPack)
  const next={...previous,serial:previous.serial+1,issued:new Date().toISOString(),appVersion:'0.7.1'}
  const key=pair(),pk=publicText(key)
  const signature=await signProposal(next,previous,'0.7.1',key,pk)
  await verifyHeader({...next,signature},pk)
  await assert.rejects(verifyHeader({...next,appVersion:'0.7.2',signature},pk))
  await assert.rejects(signProposal(next,previous,'0.7.1',pair(),pk))
  for(const tamper of [{serial:previous.serial},{serial:previous.serial+2},{issued:'2001-01-01T00:00:00.000Z'},
    {script:'x'},{count:4200},{revision:{toString:()=>previous.revision}},{sha256:'abc'},{appVersion:'0.8.0'}]){
    assert.throws(()=>proposal({...next,...tamper},previous,'0.7.1'))
  }
  assert.throws(()=>proposal({...next,appVersion:'0.7.0'},previous,'0.7.0'))
})
test('Sem configuração, a etapa de assinatura avisa e não produz assinatura',()=>{
  const env=process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}
  const run=spawnSync(process.execPath,['regras/canal-assinar.mjs'],{cwd:root,env,encoding:'utf8'})
  assert.equal(run.status,0)
  assert.match(run.stdout,/Canal inativo/)
  assert.doesNotMatch(run.stdout,/signature=/)
})
test('Diagnóstico manual confere o par, exige configuração e não emite dados',()=>{
  const key=pair()
  assert.equal(testSigner(key,publicText(key)),undefined)
  assert.throws(()=>testSigner(pair(),publicText(key)))
  const env={REDACT_TEST_ONLY:'true'}
  if(process.platform==='win32')env.SystemRoot=process.env.SystemRoot
  for(const value of ['',key.export({format:'der',type:'pkcs8'}).toString('base64')]){
    const result=spawnSync(process.execPath,['regras/canal-assinar.mjs'],{
      cwd:root,encoding:'utf8',env:{...env,REDACT_RULES_KEY:value}})
    assert.equal(result.status,1)
    assert.equal(result.stdout,'')
    assert.match(result.stderr,/Assinatura recusada/)
    if(value)assert.ok(!result.stderr.includes(value))
  }
})
test('Gatilhos e fronteiras do fluxo de manutenção',()=>{
  const yaml=readFileSync(join(root,'.github','workflows','regras.yml'),'utf8')
  assert.match(yaml,/^  schedule:$/m)
  assert.match(yaml,/^  workflow_dispatch:$/m)
  assert.doesNotMatch(yaml,/^  (?:push|pull_request|pull_request_target|workflow_run):/m)
  assert.match(yaml,/repository\.visibility == 'public'/)
  assert.match(yaml,/github\.repository == 'Otaviosgit\/devnhack-redact'/)
  assert.match(yaml,/github\.ref == 'refs\/heads\/main'/)
  assert.match(yaml,/REDACT_TEST_ONLY: .*workflow_dispatch.*inputs\.testar_chave == true/)
  assert.match(yaml,/needs\.assinar\.outputs\.signature != '' && inputs\.testar_chave != true/)
  assert.equal(yaml.match(/contents: write/g)?.length,1)
  assert.equal(yaml.match(/secrets\.REDACT_RULES_KEY/g)?.length,1)
  assert.equal(yaml.match(/persist-credentials: false/g)?.length,3)
  assert.doesNotMatch(yaml,/--force|actions\/(?:upload-artifact|cache)/)
  for(const line of yaml.split('\n').filter(s=>s.includes('uses:')))assert.match(line,/@[a-f0-9]{40} /)
})
test('Canal offline · dois ciclos, reprodução da assinatura, recusa de divergência e estabilidade', {timeout:180000},async()=>{
  using temp=mkdtempDisposableSync(join(dir,'canal-'))
  const catalog=sample()
  const privateKey=pair()
  const key=publicText(privateKey)
  const seed=makePack(catalog,privateKey,5)
  const {payload,...header}=seed
  const where={dir:temp.path,seed,key}
  const manifest=join(temp.path,'manifest.json')
  const rules=join(temp.path,'regras.json')
  writeFileSync(manifest,JSON.stringify(header))
  writeFileSync(rules,JSON.stringify(seed))
  const prior=await readChannel(where)
  assert.equal(await prepareCandidate(prior,catalog,'0.7.0'),null)
  const reissued=structuredClone(catalog)
  for(const s of reissued.sources)if(s.channel==='YARA Forge')s.release='20990101'
  reissued.revision='b'.repeat(40)
  assert.equal(await prepareCandidate(prior,reissued,'0.7.0'),null)
  const altered=structuredClone(catalog)
  altered.sources[0].sourceDate='2000-01-01'
  await assert.rejects(prepareCandidate(prior,altered,'0.7.0'),/regressão/)
  await assert.rejects(prepareCandidate(prior,{...catalog,license:'x'},'0.7.0'),/licenças/)
  catalog.rules[0].title='Teste local de metadados'
  catalog.revision='c'.repeat(40)
  const first=await prepareCandidate(prior,catalog,'0.7.1')
  assert.equal(first.candidate.serial,6)
  const signature=await signProposal(first.candidate,header,'0.7.1',privateKey,key)
  const reproduced=makePack(catalog,pair(),6,{appVersion:'0.7.1',issued:first.candidate.issued})
  const second={candidate:unsigned(reproduced),payload:reproduced.payload}
  const save=data=>publishData(prior,data,first.candidate,signature,'0.7.1',temp.path)
  await assert.rejects(save({...second,payload}),/Integridade/)
  await assert.rejects(save({...second,candidate:{...second.candidate,revision:'b'.repeat(40)}}),/divergiu/)
  assert.equal((await readChannel(where)).header.serial,5)
  await save(second)
  const after=await readChannel(where)
  assert.equal(after.header.serial,6)
  assert.equal(after.active.pack.appVersion,'0.7.1')
  assert.equal(after.active.entries.get(catalog.rules[0].id).title,'Teste local de metadados')
  assert.equal(await prepareCandidate(after,catalog,'0.7.1'),null)
  writeFileSync(manifest,JSON.stringify(header))
  await assert.rejects(readChannel(where),/diverge/)
})
