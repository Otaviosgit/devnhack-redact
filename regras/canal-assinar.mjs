// O job com o segredo só interpreta campos de tamanho limitado do cabeçalho.
// Ele não recebe o catálogo novo nem importa os coletores ou o motor.
import {createPrivateKey,createPublicKey,randomBytes,sign,verify} from 'node:crypto'
import {appendFileSync,readFileSync} from 'node:fs'
import {signedBytes,verifyHeader} from '../public/core/catalog.js'
import {initialPack,pinnedKey} from '../public/assets/rules/initial.js'

const reference='0.7.0'
export const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version

function check(ok){if(!ok)throw Error('Cabeçalho de atualização recusado.')}
function semver(v){
  check(typeof v==='string'&&/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(v))
  return v.split('.').reduce((n,x)=>n*1000000n+BigInt(x),0n)
}
export function checkVersion(before,after){
  check(semver(after)>=semver(before??reference))
  return (before??reference)!==after
}
export function unsigned(pack){
  const {serial,issued,revision,count,sha256,appVersion}=pack
  const header={serial,issued,revision,count,sha256}
  if(appVersion!==undefined)header.appVersion=appVersion
  return header
}

export async function verifyManifest(manifest,key=pinnedKey,seed=initialPack){
  check(manifest&&Object.keys(manifest).length===Object.keys(unsigned(manifest)).length+1)
  check(Object.hasOwn(manifest,'signature')&&manifest.serial>=seed.serial&&manifest.count>=4984)
  await verifyHeader(manifest,key)
  if(manifest.serial===seed.serial){
    check(JSON.stringify(unsigned(manifest))===JSON.stringify(unsigned(seed)))
  }else{
    check(manifest.issued>=seed.issued)
    checkVersion(seed.appVersion,manifest.appVersion)
  }
}

// Uma entrada por execução, subsequente à edição já verificada. Não oferece
// uma operação de assinatura genérica sobre bytes arbitrários.
export function proposal(header,previous,appVersion,now=Date.now()){
  const {serial,issued,revision,count,sha256}=header
  check(Object.keys(header).length===6&&header.appVersion===appVersion)
  check(Number.isSafeInteger(serial)&&serial===previous.serial+1)
  check(typeof issued==='string'&&new Date(issued).toISOString()===issued&&issued>=previous.issued)
  check(Math.abs(Date.parse(issued)-now)<3600000)
  check(Number.isSafeInteger(count)&&count>=4984&&count<=12000&&count>=previous.count*0.95)
  check(typeof revision==='string'&&/^[a-f0-9]{40}$/.test(revision))
  check(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256))
  const appChanged=checkVersion(previous.appVersion,appVersion)
  check(appChanged||sha256!==previous.sha256)
  return unsigned(header)
}
export async function signProposal(candidate,previous,appVersion,key,expectedKey){
  const header=proposal(candidate,previous,appVersion)
  check(key.asymmetricKeyType==='ec'&&key.asymmetricKeyDetails.namedCurve==='prime256v1')
  check(createPublicKey(key).export({type:'spki',format:'der'}).toString('base64')===expectedKey)
  const signature=sign('sha256',signedBytes(header),{key,dsaEncoding:'ieee-p1363'}).toString('base64')
  await verifyHeader({...header,signature},expectedKey)
  return signature
}

// A prova não representa uma edição e não é gravada no canal nem nas saídas do job.
export function testSigner(key,expectedKey){
  const publicKey=createPublicKey({key:Buffer.from(expectedKey,'base64'),type:'spki',format:'der'})
  check(publicKey.asymmetricKeyType==='ec'&&publicKey.asymmetricKeyDetails.namedCurve==='prime256v1')
  const challenge=Buffer.concat([Buffer.from('devnhack-redact/teste-do-assinante/v1\0'),randomBytes(32)])
  const signature=sign('sha256',challenge,key)
  check(verify('sha256',challenge,publicKey,signature))
}

async function run(){
  const testOnly=process.env.REDACT_TEST_ONLY==='true'
  if(!process.env.REDACT_RULES_KEY){
    if(testOnly)throw Error()
    console.log('::warning::Canal inativo. Falta o segredo de Actions REDACT_RULES_KEY. Consulte docs/AUTOMACAO.md. Nenhuma alteração.')
    return
  }
  const previous=JSON.parse(readFileSync(new URL('../canal/manifest.json',import.meta.url),'utf8'))
  await verifyManifest(previous)
  const candidate=testOnly?null:proposal(JSON.parse(process.env.REDACT_PROPOSAL),previous,version)
  const encoded=process.env.REDACT_RULES_KEY
  delete process.env.REDACT_RULES_KEY
  check(encoded.length<=512&&/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded))
  const bytes=Buffer.from(encoded,'base64')
  try{
    const key=createPrivateKey({key:bytes,format:'der',type:'pkcs8'})
    if(testOnly){
      testSigner(key,pinnedKey)
      console.log('Prova de assinatura verificada com a chave pública do Redact. Nenhuma edição foi emitida.')
      return
    }
    const signature=await signProposal(candidate,previous,version,key,pinnedKey)
    appendFileSync(process.env.GITHUB_OUTPUT,'signature='+signature+'\n')
  }finally{bytes.fill(0)}
}

if(import.meta.main){
  try{await run()}
  catch{
    // Uma mensagem de diagnóstico de uma biblioteca pode conter dados da entrada.
    console.error('Assinatura recusada. Confira a identidade do canal, a proposta e o formato do segredo.')
    process.exitCode=1
  }
}
