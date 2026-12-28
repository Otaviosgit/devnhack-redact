import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {checkKey,guard} from '../links/ci.mjs'
import {disposable} from '../links/sign.mjs'
import {pinnedKey} from '../public/assets/rules/initial.js'

const {privateKey,publicKey}=disposable()
const secret=privateKey.export({type:'pkcs8',format:'der'}).toString('base64')
const manual={
  GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'Otaviosgit/devnhack-redact',
  GITHUB_REF:'refs/heads/main',REDACT_PUBLIC:'true',REDACT_PUBLISH:'true'
}
const schedule={...manual,GITHUB_EVENT_NAME:'schedule',REDACT_ENABLED:'true',REDACT_PUBLISH:'false'}
const phases=['--ler','--coletar','--assinar','--publicar']
test('CI · sem opt-in, fora de main, repositório privado e diagnóstico nunca publicam',()=>{
  for(const mode of phases){
    for(const settings of [schedule,manual]){
      guard(settings,mode,publicKey)
      for(const patch of [{GITHUB_ACTIONS:''},{GITHUB_REF:'refs/heads/feature'},{GITHUB_REPOSITORY:'exemplo/fork'},
        {GITHUB_EVENT_NAME:'pull_request'},{REDACT_DIAGNOSTIC:'true'},{REDACT_PUBLIC:'false'}]){
        assert.throws(()=>guard({...settings,...patch},mode,publicKey))
      }
      for(const pin of ['',pinnedKey])assert.throws(()=>guard(settings,mode,pin))
    }
    assert.throws(()=>guard({...manual,REDACT_PUBLISH:'false'},mode,publicKey))
    assert.throws(()=>guard({...schedule,REDACT_ENABLED:'false'},mode,publicKey))
  }
  guard({...manual,REDACT_DIAGNOSTIC:'true'},'--diagnostico',publicKey)
  assert.throws(()=>guard({...schedule,REDACT_DIAGNOSTIC:'true'},'--diagnostico',publicKey))
  assert.throws(()=>guard(manual,'--diagnostico',publicKey))
})
test('CI · chave exclusiva de links em PKCS#8 precisa provar posse e corresponder ao SPKI fixado',()=>{
  assert.equal(checkKey(secret,publicKey).type,'private')
  for(const pin of ['',disposable().publicKey,pinnedKey])assert.throws(()=>checkKey(secret,pin))
  for(const wrong of [undefined,'',secret+' ',secret.slice(0,30),publicKey,'x'.repeat(513)])
    assert.throws(()=>checkKey(wrong,publicKey))
})
test('CI · diagnóstico local fora do Actions falha sem expor o segredo descartável',()=>{
  const result=spawnSync(process.execPath,['--permission','--allow-fs-read=.','links/ci.mjs','--diagnostico'],{
    encoding:'utf8',windowsHide:true,env:{REDACT_LINKS_KEY:secret,REDACT_DIAGNOSTIC:'true'}
  })
  assert.equal(result.status,1)
  assert.match(result.stderr,/Falha no canal de links/)
  assert.equal((result.stdout+result.stderr).includes(secret),false)
})
test('CI · workflow separado, SHA fixo, sem cache, PAT, artefatos, Pages ou credenciais persistidas',()=>{
  const script=readFileSync(new URL('../.github/workflows/links.yml',import.meta.url),'utf8')
  assert.match(script,/cron: '13 4,10,16,22 \* \* \*'/)
  assert.doesNotMatch(script,/REDACT_RULES_KEY|pull_request|upload-artifact|pages:|id-token|\bPAT\b|self-hosted/i)
  assert.match(script,/permissions: \{\}/)
  assert.equal(script.match(/contents: write/g)?.length,1)
  assert.equal(script.match(/persist-credentials: false/g)?.length,3)
  assert.equal(script.match(/package-manager-cache: false/g)?.length,3)
  assert.equal(script.match(/uses: actions\/(checkout|setup-node)@[a-f0-9]{40} /g)?.length,6)
  for(const phase of phases)assert.ok(script.includes('links/ci.mjs '+phase))
  for(const step of script.split(/\n      - /)){
    if(step.includes('secrets.')){
      assert.match(step,/secrets\.REDACT_LINKS_KEY/)
      assert.match(step,/--(assinar|diagnostico)/)
      assert.doesNotMatch(step,/github\.token|GITHUB_TOKEN/)
    }
  }
})
