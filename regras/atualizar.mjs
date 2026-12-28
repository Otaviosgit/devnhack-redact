// Canal de manutenção local, sem publicação, sem tarefas do sistema ou serviços.
// A chave fica fora das listas de distribuição e dos repositórios.
import {generateKeyPairSync,createPrivateKey,createPublicKey,createHash,sign} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,lstatSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync,gunzipSync} from 'node:zlib'
import {modes,openCatalog,selectCatalog,signedBytes,verifyHeader} from '../public/core/catalog.js'
import {assemble} from './selecao.mjs'
import {runtime,engineGzip} from '../public/assets/yara-x/engine.js'

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const target=join(root,'public','assets','rules')
const local=join(root,'.local')
const vault=join(local,'assinatura-regras')
const keyFile=join(vault,'assinante.p8')
const bundled=join(target,'initial.js')
const feed=join(target,'feed.json')

export function publicText(key){
  return createPublicKey(key).export({format:'der',type:'spki'}).toString('base64')
}
export function makePack(catalog,key,serial=1,{appVersion,issued=new Date().toISOString()}={}){
  const compressed=gzipSync(JSON.stringify(catalog),{level:9})
  const pack={serial,issued,revision:catalog.revision,count:catalog.rules.length,
    sha256:createHash('sha256').update(compressed).digest('hex')}
  if(appVersion!==undefined)pack.appVersion=appVersion
  pack.signature=sign('sha256',signedBytes(pack),{key,dsaEncoding:'ieee-p1363'}).toString('base64')
  pack.payload=compressed.toString('base64')
  return pack
}
export async function testPack(pack,publicKey){
  const active=await openCatalog(pack,publicKey)
  const {initSync,Compiler}=runtime()
  initSync({module:gunzipSync(Buffer.from(engineGzip,'base64'))})
  const seen=new Set()
  const origins=active.sources.map(s=>s.origin)
  for(const mode of Object.keys(modes)){
    const catalog=selectCatalog(active,mode)
    // Confira cada faixa isolada por origem. Uma dependência de outra
    // coleção não pode passar só porque as duas estão ativas na edição inicial.
    for(const origin of origins){
      const single=selectCatalog(active,mode,origins.filter(s=>s!==origin))
      const id=origin+'/'+single.entries.size
      if(!single.extra||seen.has(id))continue
      const checker=new Compiler()
      try{
        checker.addSource(single.extra)
        if(checker.errors.length)throw Error('Regras dependentes em '+origin+' · '+mode+'.')
      }finally{checker.free()}
      seen.add(id)
    }
    validateMode(Compiler,catalog)
    console.log(modes[mode]+' · '+catalog.entries.size+' regras verificadas no Wasm.')
  }
}
function validateMode(Compiler,catalog){
  const compiler=new Compiler()
  let rules,scanner
  try{
    compiler.addSource(catalog.base)
    compiler.addSource(catalog.extra)
    if(compiler.errors.length)throw Error('Catálogo rejeitado pelo compilador.')
    rules=compiler.build()
    scanner=rules.scanner()
    scanner.setMaxMatchesPerPattern(1)
    scanner.setTimeoutMs(12000)
    for(const [text,expected] of [
      ['Documento fictício. Nenhum conteúdo ativo.',''],
      ['<plist version="1.0"> <key>PayloadType</key> <string>com.apple.mdm</string> <key>PayloadIdentifier</key> </plist>','Perfil_Controle']
    ]){
      const result=scanner.scan(new TextEncoder().encode(text))
      if(!result.valid||result.matches.map(m=>m.identifier).join(',')!==expected)throw Error('Ensaio sintético divergente.')
    }
  }finally{
    scanner?.free()
    rules?.free()
    compiler.free()
  }
}
function safeDir(path){
  mkdirSync(path,{recursive:true,mode:0o700})
  if(realpathSync(path)!==path||!lstatSync(path).isDirectory())throw Error('Diretório inesperado.')
}
function atomic(path,data){
  if(realpathSync(join(path,'..'))!==join(path,'..'))throw Error('Diretório de saída inesperado.')
  const temp=path+'.'+process.pid+'.tmp'
  writeFileSync(temp,data,{flag:'wx'})
  renameSync(temp,path)
}
async function prepare({seed,refresh}){
  safeDir(local)
  safeDir(vault)
  safeDir(target)
  if(!existsSync(keyFile)){
    if(!seed||existsSync(bundled))throw Error('Chave local ausente. A identidade do canal não será trocada.')
    const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
    writeFileSync(keyFile,privateKey.export({type:'pkcs8',format:'der'}),{flag:'wx',mode:0o600})
  }
  if(realpathSync(keyFile)!==keyFile||!lstatSync(keyFile).isFile()||lstatSync(keyFile).nlink!==1)throw Error('Chave local inválida.')
  const key=createPrivateKey({key:readFileSync(keyFile),type:'pkcs8',format:'der'})
  const publicKey=publicText(key)
  const current=existsSync(feed)?JSON.parse(readFileSync(feed,'utf8')):null
  if(current)await verifyHeader(current,publicKey)
  const catalog=await assemble({refresh})
  if(catalog.rules.length<4984||catalog.rules.length<(current?.count||0)*0.95)throw Error('Queda inesperada no total de regras. Revise a fonte.')
  const pack=makePack(catalog,key,(current?.serial||0)+1)
  if(!seed&&pack.sha256===current?.sha256){
    console.log('A base já corresponde à seleção verificada.')
    return
  }
  if(!seed&&current){
    const last=current.payload?current:(await import('../public/assets/rules/initial.js')).initialPack
    const prior=await openCatalog(last,publicKey)
    if(prior.license!==catalog.license)throw Error('Licenças alteradas. Revisão necessária.')
    for(const src of prior.sources){
      const next=catalog.sources.find(s=>s.origin===src.origin)
      const before=[...prior.entries.values()].filter(r=>r.origin===src.origin).length
      const after=catalog.rules.filter(r=>r.origin===src.origin).length
      if(!next||next.sourceDate<src.sourceDate||after<before*0.9)throw Error('Revisão necessária para '+src.origin+'.')
    }
  }
  await testPack(pack,publicKey)
  const notice=join(target,'LICENSE.txt')
  if(seed){
    atomic(notice,catalog.license)
    atomic(bundled,'// Pacote inicial assinado. Gerado por regras/atualizar.mjs.\nexport const pinnedKey='+JSON.stringify(publicKey)+'\nexport const initialPack='+JSON.stringify(pack)+'\n')
    delete pack.payload
  }else{
    if(!current||!existsSync(bundled))throw Error('É preciso preparar a edição inicial.')
    if(readFileSync(notice,'utf8').replaceAll('\r\n','\n')!==catalog.license.replaceAll('\r\n','\n'))throw Error('Licença alterada. Revisão manual necessária.')
  }
  atomic(feed,JSON.stringify(pack)+'\n')
  console.log('Base local nº '+pack.serial+' emitida com '+pack.count+' regras externas. Nenhuma publicação.')
}
if(import.meta.main){
  const mode=process.argv[2]
  if(!['--inicial','--local','--atualizar','--vigiar'].includes(mode)||process.argv.length!==3)throw Error('Uso: node regras/atualizar.mjs --inicial | --local | --atualizar | --vigiar')
  const tick=async()=>{
    try{await prepare({seed:mode==='--inicial',refresh:['--atualizar','--vigiar'].includes(mode)})}
    catch(err){
      console.error('Atualização recusada. A edição anterior foi preservada.',String(err.message).slice(0,140))
      if(mode!=='--vigiar')process.exitCode=1
    }
  }
  await tick()
  if(mode==='--vigiar')setInterval(tick,7*86400000)
}
