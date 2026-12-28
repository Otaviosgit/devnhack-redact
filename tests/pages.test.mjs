// Constrói uma cópia isolada do gerador com código fixo e dois canais
// fictícios. O gerador não aceita parâmetros para substituir a chave.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {generateKeyPairSync} from 'node:crypto'
import {mkdirSync,mkdtempDisposableSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {assets,channelFiles,staticFiles} from '../resources.mjs'
import {initialPack} from '../public/assets/rules/initial.js'
import {makePack,publicText} from '../regras/atualizar.mjs'

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const local=join(root,'.local')
const env=process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}
const manifest=({payload,...header})=>header
const json=value=>JSON.stringify(value)+'\n'

test('Pages · somente código aprovado e par público, rejeição antes de escrever e renovação só dos dados',{timeout:150000},()=>{
  mkdirSync(local,{recursive:true})
  assert.equal(realpathSync(local),local)
  using temp=mkdtempDisposableSync(join(local,'teste-pages-'))
  const cwd=temp.path
  assert.equal(dirname(realpathSync(cwd)),local)
  mkdirSync(join(cwd,'.local'))
  const write=(name,bytes)=>{
    mkdirSync(dirname(join(cwd,name)),{recursive:true})
    writeFileSync(join(cwd,name),bytes)
  }
  // Sem assinante, coletores, conta, configuração de CI ou outros arquivos locais.
  for(const name of ['static.mjs','resources.mjs','regras/testar-pacote.mjs','LICENSE','public/sw.js',
    ...assets.filter(name=>name!=='assets/rules/initial.js').map(name=>'public/'+name)]){
    write(name,readFileSync(join(root,name)))
  }
  const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const base=JSON.parse(gunzipSync(Buffer.from(initialPack.payload,'base64')))
  const first=makePack(base,privateKey,5)
  write('public/assets/rules/initial.js','export const pinnedKey='+json(publicText(privateKey))+'export const initialPack='+json(first))
  write('public/extra.txt','Marcador fictício que deve ficar fora da distribuição.')
  write('public/assets/rules/feed.json','Antigo cabeçalho inválido. Deve ser ignorado.')
  const install=(pack,header=manifest(pack))=>{
    write('canal/manifest.json',json(header))
    write('canal/regras.json',json(pack))
  }
  const run=(...args)=>spawnSync(process.execPath,[
    '--permission','--allow-fs-read=.','--allow-fs-write=.local','static.mjs',...args
  ],{cwd,env,encoding:'utf8',windowsHide:true,timeout:90000})
  const build=(...args)=>{
    const result=run(...args)
    assert.ifError(result.error)
    assert.equal(result.status,0,result.stderr.slice(0,350))
    const folder=/\.local\/(web|pages-[A-Za-z0-9]+)\//.exec(result.stdout)?.[1]
    assert.ok(folder)
    return join(cwd,'.local',folder)
  }
  install(first)
  const original=build()
  const version={appVersion:'0.7.0'}
  const next=makePack({...base,revision:'a'.repeat(40)},privateKey,6,version)
  const reject=(pack,header)=>{
    install(pack,header)
    const result=run('--pages')
    assert.ifError(result.error)
    assert.equal(result.status,1)
    assert.deepEqual(readdirSync(join(cwd,'.local')),['web'])
    assert.equal(readFileSync(join(original,'assets/rules/feed.json'),'utf8'),json(manifest(first)))
  }
  reject(first,manifest(next))
  reject({...next,payload:next.payload.slice(0,-8)})
  reject(next,{...manifest(next),signature:'AA=='})
  reject(next,{...manifest(next),extra:'x'.repeat(4096)})
  reject(next,{...manifest(next),payload:''})
  reject(makePack(base,privateKey,4,version))
  reject(makePack(base,privateKey,5,version))
  reject(makePack(base,privateKey,6,{appVersion:'0.6.0'}))
  reject(makePack(base,privateKey,6))
  const changed=structuredClone(base)
  changed.sources.find(s=>s.channel==='YARA Forge').release='20000101'
  reject(makePack(changed,privateKey,6,version))
  write('public/assets/rules/LICENSE.txt','Licença divergente.')
  reject(next)
  write('public/assets/rules/LICENSE.txt',readFileSync(join(root,'public/assets/rules/LICENSE.txt')))
  install(next)
  const fresh=build('--pages')
  assert.notEqual(original,fresh)
  const output=readdirSync(fresh,{recursive:true,withFileTypes:true}).filter(x=>x.isFile())
    .map(x=>join(x.parentPath,x.name).slice(fresh.length+1).replaceAll('\\','/')).sort()
  assert.deepEqual(output,[...staticFiles].sort())
  for(const name of output){
    const ref=Object.hasOwn(channelFiles,name)?join(cwd,channelFiles[name]):join(original,name)
    assert.ok(readFileSync(join(fresh,name)).equals(readFileSync(ref)),name)
  }
})

test('O antigo processo de emissão não abre chave, busca dados ou grava outra edição',()=>{
  for(const flag of ['--local','--atualizar','--inicial','--vigiar']){
    const out=spawnSync(process.execPath,['--permission','--allow-fs-read=public','--allow-fs-read=regras',
      'regras/atualizar.mjs',flag],{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:6000})
    assert.ifError(out.error)
    assert.equal(out.status,1)
    assert.match(out.stderr,/Emissão local desativada/)
  }
})
