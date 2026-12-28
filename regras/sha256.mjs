// Manutenção opcional. O Redact distribuído já contém este módulo e a licença.
// Extrai somente os arquivos da lista após validar o pacote. Não executa npm,
// scripts de terceiros, código baixado ou instaladores.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const output=join(root,'public/assets/sha256')
const cache=join(root,'.local/sha256-2.5.1')
const archive=join(cache,'noble.tgz')
const source='https://registry.npmjs.org/@noble/hashes/-/hashes-2.5.1.tgz'
const integrity='mhnBGOEFngMqupzVZ3fN0kiDrb5SMM9mXnG3FE4FlUSR+wRlaUr1P5GGvTc7aaiZfW5ZtDwPMILuy7IyNpIE4g=='
const hashes={
  'LICENSE':'4f221aee6e072336700c408c68ab3b96a3fc09f6aebe6f48f1bd99e5ef13faec',
  'utils.js':'5b3845842f4fb7c85cf33eb1071ed1d8db73a7405a72e17223c1d74b6e78f212',
  '_u64.js':'7d77cd3ac53dff972d8b1287c179a704c073f1699c9b9ecb701bec6d37d29c04',
  '_md.js':'42e514786ef8c7f68c07c9c421a3163541106fd1bec17b97ca3237335cce1807',
  'sha2.js':'795faf0867cf58ba80587d2b0e717228c75522b45fed04859745e0e5dec69ee6'
}
async function obtain(){
  const response=await fetch(source,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)})
  if(!response.ok)throw Error('Pacote oficial do SHA-256 indisponível.')
  return Buffer.from(await response.arrayBuffer())
}
mkdirSync(cache,{recursive:true})
const cached=existsSync(archive)
const raw=cached?readFileSync(archive):await obtain()
if(createHash('sha512').update(raw).digest('base64')!==integrity)throw Error('Pacote do SHA-256 divergente.')
if(!cached)writeFileSync(archive,raw,{flag:'wx'})
function read(name){
  const bytes=execFileSync('tar',['-xOf',archive,'package/'+name],{windowsHide:true})
  if(createHash('sha256').update(bytes).digest('hex')!==hashes[name])throw Error('Componente divergente. '+name)
  return bytes.toString('utf8')
}

// Somente os imports e exports são adaptados para o empacotador offline.
// Cada módulo conserva seu escopo próprio. Não há geração de código em runtime.
const names={utils:'utils',_u64:'u64',_md:'md',sha2:'sha2'}
function moduleBody(file,symbols){
  const src=read(file+'.js')
    .replace(/^import \{ ([\w, ]+) \} from '\.\/(\w+)\.js';$/gm,(_,refs,key)=>{
      if(!Object.hasOwn(names,key))throw Error('Dependência inesperada.')
      return 'const { '+refs+' } = '+names[key]+';'
    })
    .replace(/^export \{ [\w, ]+ \};$/gm,'')
    .replace(/^export /gm,'')
    .replace(/[ \t]+$/gm,'')
  if(/^(?:export|import)\b|<\/script|import\.meta|\bfetch\(/im.test(src))throw Error('Módulo não reconhecido.')
  return 'const '+names[file]+'=(()=>{\n'+src+'\nreturn {'+symbols+'}\n})();\n'
}
const bundle='/* @noble/hashes 2.5.1 · MIT · LICENSE.txt · Empacotado por regras/sha256.mjs */\n'+
  moduleBody('utils','abool,abytes,aexists,anumber,aoutput,createView,_createHasher,_wrapShortHash,clean,oidNist,bytesToHex')+
  moduleBody('_u64','setU64FromNum')+
  moduleBody('_md','_primeRoots,HashMD,SHA224_IV,SHA256_IV,SHA384_IV,SHA512_IV')+
  moduleBody('sha2','sha256')+
  'export const sha256=sha2.sha256\nexport const bytesToHex=utils.bytesToHex\n'
const license=read('LICENSE')
mkdirSync(output,{recursive:true})
writeFileSync(join(output,'noble.js'),bundle)
writeFileSync(join(output,'LICENSE.txt'),license)
console.log('SHA-256 incremental preparado com @noble/hashes 2.5.1. '+Buffer.byteLength(bundle)+' bytes.')
